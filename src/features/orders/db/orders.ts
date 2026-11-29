import { logger } from "@/lib/logger";
import { prisma } from "@/core/db/prisma";
import { moneyIn, requireMoney } from "@/lib/money";
import type { Currency } from "@/lib/currency-config";
import {
  Prisma,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  FulfillmentStatus,
  PaymentTransactionType,
  PaymentTransactionStatus,
  ReturnStatus,
} from "@/generated/prisma/client";
import { deriveOrderStatus } from "@/features/orders/status";
import { recordAudit, SYSTEM_ACTOR } from "@/features/audit/db/audit";
import { recordCouponUsage } from "@/features/coupons/db/coupons";
import { buildSellerParts, createSellerParts } from "@/features/orders/db/sellerParts";
import { refundedToBuyer, refundableFromBuyer } from "@/features/orders/db/refundState";
import { cacheTag } from "next/cache";
import { CacheTags } from "@/lib/cache/tags";
import { revalidateOrderCache } from "./cache";
import {
  revalidateProductCache,
  revalidateProductCacheFromRoute,
} from "@/features/products/db/cache";
import { recordPurchaseEvents } from "@/features/interactions/db/interactions";
import { InsufficientStockError } from "@/features/common/errors/domainErrors";
import { reverseSellerPayoutsForOrder } from "@/features/payments/db/payouts";
import { buildOrderDetailShape } from "@/features/orders/orderDetailShape";
import { inStockLockOrder } from "./stockLockOrder";

export async function getUserOrders(userId: string) {
  "use cache";
  cacheTag(CacheTags.orders.byUser(userId));

  const orders = await prisma.order.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: {
      items: {
        // Deterministic item order so the "Items" column is stable across
        // reloads and matches the org-orders list (which sorts the same way)
        // for the shared items of a given order.
        orderBy: { id: "asc" },
        include: {
          product: { select: { translations: { select: { locale: true, title: true } } } },
          variant: {
            select: {
              sku: true,
              // The row names the variant the way every other surface does -
              // the option labels, with the SKU only as a last resort when a
              // variant has no options to name it by.
              attributeValues: {
                select: {
                  option: { select: { translations: { select: { locale: true, label: true } } } },
                },
              },
            },
          },
        },
      },
    },
  });

  return orders.map((order) => ({
    ...order,
    total: Number(order.total),
    exchangeRate: order.exchangeRate != null ? Number(order.exchangeRate) : null,
    items: order.items.map((item) => ({
      ...item,
      price: Number(item.price),
    })),
  }));
}

/**
 * Cursor-paginated variant of {@link getUserOrders}.
 *
 * Not cached via "use cache" - TanStack Query owns the client cache,
 * and Next.js cache for paginated endpoints causes unbounded growth.
 */
export async function getUserOrdersPage({
  userId,
  take,
  cursor,
  search,
  status,
  sortBy = "createdAt",
  sortOrder = "desc",
}: {
  userId: string;
  take: number;
  cursor?: string;
  search?: string;
  status?: string[];
  sortBy?: "createdAt" | "total";
  sortOrder?: "asc" | "desc";
}) {
  const where: Prisma.OrderWhereInput = {
    userId,
  };

  if (status && status.length > 0) {
    where.status = { in: status as OrderStatus[] };
  }

  if (search) {
    where.OR = [
      { id: { contains: search, mode: "insensitive" } },
      {
        items: {
          some: {
            product: {
              translations: {
                some: { title: { contains: search, mode: "insensitive" } },
              },
            },
          },
        },
      },
    ];
  }

  const sortField: Prisma.OrderOrderByWithRelationInput = sortBy === "createdAt" ? { createdAt: sortOrder } : { total: sortOrder };
  const orderBy: Prisma.OrderOrderByWithRelationInput[] = [sortField, { id: "asc" }];

  const rows = await prisma.order.findMany({
    where,
    orderBy,
    take: take + 1,
    cursor: cursor ? { id: cursor } : undefined,
    skip: cursor ? 1 : 0,
    include: {
      // For `detailShape` only: the page's shipping card, one row per seller.
      sellerParts: {
        select: {
          organizationId: true,
          shippedAt: true,
          deliveredAt: true,
          cancelledAt: true,
          carrier: true,
          trackingNumber: true,
        },
      },
      items: {
        // Deterministic item order so the "Items" column is stable across
        // reloads and matches the org-orders list (which sorts the same way)
        // for the shared items of a given order.
        orderBy: { id: "asc" },
        include: {
          product: {
            select: {
              translations: { select: { locale: true, title: true } },
              // For `detailShape`: which seller each line belongs to.
              organizationId: true,
              organization: { select: { name: true, returnWindowDays: true } },
            },
          },
          variant: {
            select: {
              sku: true,
              // The row names the variant the way every other surface does -
              // the option labels, with the SKU only as a last resort when a
              // variant has no options to name it by.
              attributeValues: {
                select: {
                  option: { select: { translations: { select: { locale: true, label: true } } } },
                },
              },
            },
          },
        },
      },
    },
  });

  let nextCursor: string | undefined;
  if (rows.length > take) {
    const next = rows.pop();
    nextCursor = next?.id;
  }

  // Flag orders with an in-flight return (REQUESTED/APPROVED/SHIPPED - i.e. not
  // yet REFUNDED or REJECTED) so the list can show a "return in progress" hint
  // without changing the order's own status.
  const pageOrderIds = rows.map((o) => o.id);
  // Every return on the page, in the page's own order (newest first): the
  // active ones flag the row, and `detailShape` draws them all.
  const pageReturns = pageOrderIds.length
    ? await prisma.return.findMany({
        where: { orderId: { in: pageOrderIds } },
        orderBy: { createdAt: "desc" },
        select: {
          orderId: true,
          organizationId: true,
          status: true,
          reason: true,
          resolutionNote: true,
          refundAmount: true,
          items: { orderBy: { id: "asc" }, select: { orderItemId: true, quantity: true } },
        },
      })
    : [];
  const activeReturnStatuses: ReturnStatus[] = [
    ReturnStatus.REQUESTED,
    ReturnStatus.APPROVED,
    ReturnStatus.SHIPPED,
  ];
  const ordersWithActiveReturn = new Set(
    pageReturns.filter((r) => activeReturnStatuses.includes(r.status)).map((r) => r.orderId),
  );
  // External (Stripe dashboard) refunds per order - `getExternalRefundedTotal`
  // for the whole page in one query.
  const externalRefunds = pageOrderIds.length
    ? await prisma.paymentTransaction.groupBy({
        by: ["orderId"],
        where: {
          orderId: { in: pageOrderIds },
          type: PaymentTransactionType.REFUND,
          status: PaymentTransactionStatus.SUCCEEDED,
          organizationId: null,
        },
        _sum: { amount: true },
      })
    : [];
  const externalByOrder = new Map(externalRefunds.map((r) => [r.orderId, r._sum.amount ?? 0]));

  const items = rows.map(({ sellerParts, ...order }) => {
    const hasActiveReturn = ordersWithActiveReturn.has(order.id);
    const orderItems = order.items.map((item) => ({ ...item, price: Number(item.price) }));
    return {
      ...order,
      total: Number(order.total),
      exchangeRate: order.exchangeRate != null ? Number(order.exchangeRate) : null,
      hasActiveReturn,
      items: orderItems,
      detailShape: buildOrderDetailShape({
        order: { ...order, total: Number(order.total), items: orderItems },
        parts: sellerParts,
        returns: pageReturns.filter((r) => r.orderId === order.id),
        externalRefunded: externalByOrder.get(order.id) ?? 0,
        hasActiveReturn,
      }),
    };
  });

  return { items, nextCursor };
}
export type UserOrderListItem = Awaited<
  ReturnType<typeof getUserOrdersPage>
>["items"][number];

/**
 * Disjunctive status counts for the buyer's order list sidebar. Ignores the
 * status selection itself (so every status stays countable while one is
 * checked) but applies the active search, matching the list query.
 */
export async function getUserOrderStatusCounts({
  userId,
  search,
}: {
  userId: string;
  search?: string;
}): Promise<Record<string, number>> {
  const where: Prisma.OrderWhereInput = { userId };

  if (search) {
    where.OR = [
      { id: { contains: search, mode: "insensitive" } },
      {
        items: {
          some: {
            product: {
              translations: {
                some: { title: { contains: search, mode: "insensitive" } },
              },
            },
          },
        },
      },
    ];
  }

  const groups = await prisma.order.groupBy({
    by: ["status"],
    where,
    _count: { _all: true },
  });

  const counts: Record<string, number> = {};
  for (const g of groups) counts[g.status] = g._count._all;
  return counts;
}

export async function getOrderByStripeSessionId(stripeSessionId: string) {
  const order = await prisma.order.findUnique({
    where: { stripeSessionId },
    select: {
      id: true,
      locale: true,
      currency: true,
      total: true,
      discountAmount: true,
      couponCode: true,
      shippingTotal: true,
      shippingName: true,
      shippingLine1: true,
      shippingLine2: true,
      shippingCity: true,
      shippingState: true,
      shippingPostalCode: true,
      shippingCountry: true,
      items: {
        select: {
          id: true,
          quantity: true,
          price: true,
          product: {
            select: {
              translations: { select: { locale: true, title: true } },
              media: {
                orderBy: { order: "asc" },
                take: 1,
                where: { mediaType: "IMAGE" },
                select: { url: true, thumbUrl: true },
              },
            },
          },
          variant: {
            select: {
              sku: true,
              // The confirmation names the variant the way the order page does,
              // which needs the option labels - not the SKU it used to print.
              attributeValues: {
                select: {
                  option: {
                    select: { translations: { select: { locale: true, label: true } } },
                  },
                },
              },
              media: {
                orderBy: { order: "asc" },
                take: 1,
                select: { media: { select: { url: true, thumbUrl: true, mediaType: true } } },
              },
            },
          },
        },
      },
    },
  });
  if (!order) return null;
  return {
    ...order,
    total: Number(order.total),
    items: order.items.map((item) => ({ ...item, price: Number(item.price) })),
  };
}

// Not cached: a buyer's order detail reflects live status (returns, refunds)
// and must update on the next navigation without depending on tag revalidation
// reaching the client Router Cache. Mirrors the (uncached) seller-side
// getOrgOrderById so both order detail pages refresh consistently.
export async function getOrderById(id: string, userId: string) {
  const order = await prisma.order.findFirst({
    where: { id, userId },
    include: {
      items: {
        // The list's order (id asc), so the page draws its lines in the order
        // the list row handed to the skeleton - and the same order every load.
        orderBy: { id: "asc" },
        include: {
          product: {
            select: {
              id: true,
              organizationId: true,
              // `returnWindowDays` rides along so the order page can tell the
              // buyer how long they have left - computed from the same column
              // `createReturn` enforces, so the button and the server agree.
              organization: { select: { name: true, returnWindowDays: true } },
              translations: { select: { locale: true, title: true } },
              media: {
                orderBy: { order: "asc" },
                take: 1,
                // Order line items show a still thumbnail - keep videos out
                // so the order page doesn't try to play a video inline.
                where: { mediaType: "IMAGE" },
              },
            },
          },
          variant: {
            select: {
              sku: true,
              attributeValues: {
                // Pull each axis option's per-locale label so the order page can
                // localize the variant label (controlled attribute vocabulary).
                select: {
                  option: {
                    select: {
                      value: true,
                      translations: { select: { locale: true, label: true } },
                    },
                  },
                },
              },
              media: {
                orderBy: { order: "asc" },
                take: 1,
                select: { media: { select: { url: true, thumbUrl: true, mediaType: true } } },
              },
            },
          },
        },
      },
    },
  });

  if (!order) return null;

  return {
    ...order,
    total: Number(order.total),
    exchangeRate: order.exchangeRate != null ? Number(order.exchangeRate) : null,
    items: order.items.map((item) => ({
      ...item,
      price: Number(item.price),
    })),
  };
}

/**
 * Sum of external (Stripe dashboard) refunds on this order - the buyer-facing
 * amount, straight from Stripe, recorded by reconcileStripeRefund with
 * `organizationId: null`. Kept separate from Return.refundAmount (the app's
 * own return flow), which is already coupon-adjusted and summed elsewhere -
 * the two are additive, not alternatives.
 */
export async function getExternalRefundedTotal(orderId: string): Promise<number> {
  const agg = await prisma.paymentTransaction.aggregate({
    where: {
      orderId,
      type: PaymentTransactionType.REFUND,
      status: PaymentTransactionStatus.SUCCEEDED,
      organizationId: null,
    },
    _sum: { amount: true },
  });
  return agg._sum.amount ?? 0;
}

export type FulfillOrderItem = {
  productId: string;
  variantId: string | null;
  quantity: number;
  /**
   * The unit price the buyer was CHARGED, in the order currency's minor unit,
   * when the caller knows it: Stripe's line item `unit_amount`, or the cart the
   * COD checkout just resolved. With dynamic pricing the catalogue can move
   * between checkout and the webhook, so a known charged price always wins
   * over a fresh read.
   */
  unitPrice?: number;
  /** The price rule behind `unitPrice`, when known (null = base price). */
  priceRuleId?: string | null;
  priceRuleLabel?: string | null;
  /** The market rule applied on top of it for the buyer's country (null = none). */
  marketRuleId?: string | null;
  marketRuleLabel?: string | null;
};

/**
 * The order lines with the price each one is recorded at, plus the products'
 * stock (the Stripe path decrements it).
 *
 * A line that carries its charged `unitPrice` keeps it. A line without one - a
 * Stripe session created before line items carried their price - falls back to
 * the CURRENT effective price, the same number the storefront shows: the
 * exact amount stored for the order currency, never a conversion of the USD
 * mirror. Rule labels missing from a caller (Stripe metadata holds only the id)
 * are looked up once; a rule deleted in the meantime simply leaves it null.
 */
async function priceOrderItems(items: FulfillOrderItem[], currency: Currency, rate: number) {
  const variantIds = items.filter((i) => i.variantId).map((i) => i.variantId!);
  const productOnlyIds = items.filter((i) => !i.variantId).map((i) => i.productId);
  const effective = {
    id: true,
    effectivePriceMoney: true,
    effectiveRuleId: true,
    effectiveRuleLabel: true,
  } as const;
  const missingLabels = [
    ...new Set([
      ...items.filter((i) => i.priceRuleId && i.priceRuleLabel === undefined).map((i) => i.priceRuleId!),
      ...items.filter((i) => i.marketRuleId && i.marketRuleLabel === undefined).map((i) => i.marketRuleId!),
    ]),
  ];

  const [variants, products, rules] = await Promise.all([
    variantIds.length
      ? prisma.productVariant.findMany({ where: { id: { in: variantIds } }, select: effective })
      : [],
    productOnlyIds.length
      ? prisma.product.findMany({
          where: { id: { in: productOnlyIds } },
          select: { ...effective, stock: true },
        })
      : [],
    missingLabels.length
      ? prisma.priceRule.findMany({
          where: { id: { in: missingLabels } },
          select: { id: true, name: true },
        })
      : [],
  ]);

  const variantMap = new Map(variants.map((v) => [v.id, v]));
  const productMap = new Map(products.map((p) => [p.id, p]));
  const labelOf = new Map(rules.map((r) => [r.id, r.name]));

  const itemsWithPrice = items.map((item) => {
    const row = item.variantId ? variantMap.get(item.variantId) : productMap.get(item.productId);
    if (!row) {
      throw new Error(
        item.variantId ? `Variant ${item.variantId} not found` : `Product ${item.productId} not found`,
      );
    }
    if (item.unitPrice !== undefined) {
      const ruleId = item.priceRuleId ?? null;
      const marketRuleId = item.marketRuleId ?? null;
      return {
        ...item,
        price: item.unitPrice,
        priceRuleId: ruleId,
        priceRuleLabel: item.priceRuleLabel ?? (ruleId ? (labelOf.get(ruleId) ?? null) : null),
        marketRuleId,
        marketRuleLabel:
          item.marketRuleLabel ?? (marketRuleId ? (labelOf.get(marketRuleId) ?? null) : null),
      };
    }
    // No charged price known: the neutral current price. No market rule can be
    // claimed for it - nothing here knows whose country the buyer priced in.
    const unit = moneyIn(
      requireMoney(row.effectivePriceMoney, `effectivePriceMoney on ${row.id}`),
      currency,
      { [currency]: rate },
    );
    return {
      ...item,
      price: unit,
      priceRuleId: row.effectiveRuleId,
      priceRuleLabel: row.effectiveRuleLabel,
      marketRuleId: null,
      marketRuleLabel: null,
    };
  });

  return { itemsWithPrice, productMap };
}

export type ShippingAddress = {
  name: string | null;
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
};

export async function fulfillOrder({
  userId,
  stripeSessionId,
  paymentIntentId,
  totalCents,
  currency,
  exchangeRate,
  items,
  shipping,
  locale = "en",
  couponId,
  couponCode,
  shippingTotal = 0,
  shippingByOrg,
  pricingCountry = null,
}: {
  userId: string;
  stripeSessionId: string;
  // Stripe PaymentIntent id (pi_...), recorded as the CHARGE ledger row's
  // provider id - also doubles as an idempotency key.
  paymentIntentId?: string;
  totalCents: number;
  currency?: string;
  exchangeRate?: number;
  items: FulfillOrderItem[];
  shipping?: ShippingAddress;
  locale?: string;
  couponId?: string;
  couponCode?: string;
  // Delivery charged at checkout (order currency): whole-order total + the
  // per-seller split (orgId -> amount) snapshotted for payouts.
  shippingTotal?: number;
  shippingByOrg?: Record<string, number>;
  // The country the buyer was priced in (NEXT_COUNTRY), which chose the
  // market rules on the lines; null = default market.
  pricingCountry?: string | null;
}) {
  const existing = await prisma.order.findUnique({
    where: { stripeSessionId },
  });

  if (existing) {
    logger.info(
      `Order for session ${stripeSessionId} already exists, skipping`,
    );
    return existing;
  }

  const { itemsWithPrice, productMap } = await priceOrderItems(
    items,
    (currency ?? "usd") as Currency,
    exchangeRate ?? 1,
  );

  // `totalCents` (Stripe amount_total) = (subtotal - coupon discount) + shipping.
  // Recover the items discount net of shipping (shipping is added on top and is
  // never discounted).
  const subtotalCents = itemsWithPrice.reduce((s, i) => s + i.price * i.quantity, 0);
  const discountAmount = Math.max(0, subtotalCents - (totalCents - shippingTotal));

  // Which seller each line belongs to. Needed twice: to build the order's seller
  // parts inside the transaction, and to invalidate the right product caches
  // after it.
  const uniqueProductIds = [...new Set(items.map((i) => i.productId))];
  const allProducts = await prisma.product.findMany({
    where: { id: { in: uniqueProductIds } },
    select: { id: true, organizationId: true },
  });
  const orgByProduct = new Map(allProducts.map((p) => [p.id, p.organizationId]));

  const sellerParts = buildSellerParts({
    items: itemsWithPrice.map((item) => {
      const organizationId = orgByProduct.get(item.productId);
      if (!organizationId) throw new Error(`Product ${item.productId} not found`);
      return { organizationId, price: item.price, quantity: item.quantity };
    }),
    shippingByOrg,
    discountAmount,
  });

  const order = await prisma.$transaction(async (tx) => {
    // Atomic stock decrement - raw SQL WHERE stock >= quantity prevents overselling.
    // If affected rows = 0, another concurrent transaction already took the last unit.
    // In lock order, not cart order - see stockLockOrder.ts.
    for (const item of inStockLockOrder(itemsWithPrice)) {
      if (item.variantId) {
        const affected = await tx.$executeRaw`
          UPDATE "ProductVariant"
          SET stock = stock - ${item.quantity}
          WHERE id = ${item.variantId} AND stock >= ${item.quantity}
        `;
        if (affected === 0) {
          throw new InsufficientStockError(`Insufficient stock for variant ${item.variantId}`);
        }
      } else {
        const prod = productMap.get(item.productId)!;
        if (prod.stock !== null) {
          const affected = await tx.$executeRaw`
            UPDATE "Product"
            SET stock = stock - ${item.quantity}
            WHERE id = ${item.productId} AND stock >= ${item.quantity}
          `;
          if (affected === 0) {
            throw new InsufficientStockError(`Insufficient stock for product ${item.productId}`);
          }
        }
      }
    }

    const order = await tx.order.create({
      data: {
        userId,
        stripeSessionId,
        // Card captured: paid, but nothing shipped yet -> derived PROCESSING
        // (NOT "completed"; that only happens once it is delivered).
        paymentStatus: PaymentStatus.PAID,
        fulfillmentStatus: FulfillmentStatus.UNFULFILLED,
        status: deriveOrderStatus({
          paymentStatus: PaymentStatus.PAID,
          fulfillmentStatus: FulfillmentStatus.UNFULFILLED,
          cancelledAt: null,
        }),
        total: totalCents,
        couponId: couponId ?? null,
        couponCode: couponCode ?? null,
        discountAmount,
        shippingTotal,
        shippingByOrg: shippingByOrg ?? undefined,
        pricingCountry,
        locale,
        currency: currency ?? "usd",
        exchangeRate: exchangeRate ?? 1,
        shippingName: shipping?.name,
        shippingLine1: shipping?.line1,
        shippingLine2: shipping?.line2,
        shippingCity: shipping?.city,
        shippingState: shipping?.state,
        shippingPostalCode: shipping?.postalCode,
        shippingCountry: shipping?.country,
        items: {
          create: itemsWithPrice.map((item) => ({
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
            price: item.price,
            priceRuleId: item.priceRuleId,
            priceRuleLabel: item.priceRuleLabel,
            marketRuleId: item.marketRuleId,
            marketRuleLabel: item.marketRuleLabel,
          })),
        },
      },
    });

    // One sub-order per seller, created with the order: the order's own axes are
    // aggregated from these, so it must never exist without them.
    await createSellerParts(tx, order.id, sellerParts);

    // Ledger: card payment was captured by Stripe before this webhook fired.
    await tx.paymentTransaction.create({
      data: {
        orderId: order.id,
        type: PaymentTransactionType.CHARGE,
        status: PaymentTransactionStatus.SUCCEEDED,
        provider: PaymentMethod.STRIPE,
        providerId: paymentIntentId ?? null,
        amount: totalCents,
        currency: currency ?? "usd",
      },
    });

    revalidateOrderCache(userId, order.id);
    return order;
  });

  // Accounting before cache invalidation, deliberately. Both calls below
  // swallow their own errors, but they used to run *after* the invalidation,
  // which threw on every Stripe webhook (updateTag outside a Server Action -
  // see products/db/cache.ts). The order was already committed by then, so
  // Stripe's retry hit the `existing` early return at the top of this function
  // and these never ran on either attempt: every card order silently lost its
  // coupon count and its purchase events. Nothing that cannot be recomputed
  // may sit behind an invalidation call again.
  if (couponId) await recordCouponUsage(couponId);

  // Engagement log: one PURCHASE event per product (best-effort, post-commit).
  await recordPurchaseEvents({
    userId,
    orderId: order.id,
    productIds: items.map((i) => i.productId),
  });

  // Route Handler variant: this path is reached only from the Stripe webhook.
  allProducts.forEach((p) =>
    revalidateProductCacheFromRoute(p.organizationId, p.id),
  );

  // NOTE: sellers are NOT paid here. The platform holds the captured funds and
  // releases each seller's transfer when that seller ships (releaseSellerPayout),
  // so an order refunded before fulfillment never pays out.
  return order;
}

export async function createCodOrder({
  userId,
  totalInCurrency,
  currency = "usd",
  exchangeRate = 1,
  items,
  shipping,
  locale,
  couponId,
  couponCode,
  shippingTotal = 0,
  shippingByOrg,
  pricingCountry = null,
}: {
  userId: string;
  totalInCurrency: number;
  currency?: string;
  exchangeRate?: number;
  items: FulfillOrderItem[];
  shipping: ShippingAddress;
  locale?: string;
  couponId?: string;
  couponCode?: string;
  // Delivery charged at checkout (order currency): whole-order total + the
  // per-seller split (orgId -> amount) snapshotted for payouts.
  shippingTotal?: number;
  shippingByOrg?: Record<string, number>;
  // The country the buyer was priced in (NEXT_COUNTRY), which chose the
  // market rules on the lines; null = default market.
  pricingCountry?: string | null;
}) {
  // Same rule as the Stripe path above: the stored per-currency amount wins.
  const { itemsWithPrice, productMap } = await priceOrderItems(
    items,
    currency as Currency,
    exchangeRate,
  );

  // `totalInCurrency` = (subtotal - coupon discount) + shipping. Recover the
  // items discount net of shipping (shipping is added on top, never discounted).
  const subtotalCents = itemsWithPrice.reduce((s, i) => s + i.price * i.quantity, 0);
  const discountAmount = Math.max(0, subtotalCents - (totalInCurrency - shippingTotal));

  // Which seller each line belongs to - same two uses as in the card path above.
  const uniqueProductIds = [...new Set(items.map((i) => i.productId))];
  const allProducts = await prisma.product.findMany({
    where: { id: { in: uniqueProductIds } },
    select: { id: true, organizationId: true },
  });
  const orgByProduct = new Map(allProducts.map((p) => [p.id, p.organizationId]));

  const sellerParts = buildSellerParts({
    items: itemsWithPrice.map((item) => {
      const organizationId = orgByProduct.get(item.productId);
      if (!organizationId) throw new Error(`Product ${item.productId} not found`);
      return { organizationId, price: item.price, quantity: item.quantity };
    }),
    shippingByOrg,
    discountAmount,
  });

  const order = await prisma.$transaction(async (tx) => {
    // In lock order, not cart order - see stockLockOrder.ts.
    for (const item of inStockLockOrder(itemsWithPrice)) {
      if (item.variantId) {
        const affected = await tx.$executeRaw`
          UPDATE "ProductVariant"
          SET stock = stock - ${item.quantity}
          WHERE id = ${item.variantId} AND stock >= ${item.quantity}
        `;
        if (affected === 0) {
          throw new InsufficientStockError(`Insufficient stock for variant ${item.variantId}`);
        }
      } else {
        const prod = productMap.get(item.productId)!;
        if (prod.stock !== null) {
          const affected = await tx.$executeRaw`
            UPDATE "Product"
            SET stock = stock - ${item.quantity}
            WHERE id = ${item.productId} AND stock >= ${item.quantity}
          `;
          if (affected === 0) {
            throw new InsufficientStockError(`Insufficient stock for product ${item.productId}`);
          }
        }
      }
    }

    const created = await tx.order.create({
      data: {
        userId,
        paymentMethod: PaymentMethod.COD,
        // COD: cash collected on delivery, so unpaid + unfulfilled -> PENDING.
        paymentStatus: PaymentStatus.UNPAID,
        fulfillmentStatus: FulfillmentStatus.UNFULFILLED,
        status: deriveOrderStatus({
          paymentStatus: PaymentStatus.UNPAID,
          fulfillmentStatus: FulfillmentStatus.UNFULFILLED,
          cancelledAt: null,
        }),
        total: totalInCurrency,
        couponId: couponId ?? null,
        couponCode: couponCode ?? null,
        discountAmount,
        shippingTotal,
        shippingByOrg: shippingByOrg ?? undefined,
        pricingCountry,
        locale: locale ?? "en",
        currency,
        exchangeRate,
        shippingName: shipping.name,
        shippingLine1: shipping.line1,
        shippingLine2: shipping.line2,
        shippingCity: shipping.city,
        shippingState: shipping.state,
        shippingPostalCode: shipping.postalCode,
        shippingCountry: shipping.country,
        items: {
          create: itemsWithPrice.map((item) => ({
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
            price: item.price,
            priceRuleId: item.priceRuleId,
            priceRuleLabel: item.priceRuleLabel,
            marketRuleId: item.marketRuleId,
            marketRuleLabel: item.marketRuleLabel,
          })),
        },
      },
    });

    // One sub-order per seller, created with the order: the order's own axes are
    // aggregated from these, so it must never exist without them.
    await createSellerParts(tx, created.id, sellerParts);

    // Ledger: COD cash is collected on delivery, so the charge starts PENDING
    // (no provider id - there is no PSP transaction for cash).
    await tx.paymentTransaction.create({
      data: {
        orderId: created.id,
        type: PaymentTransactionType.CHARGE,
        status: PaymentTransactionStatus.PENDING,
        provider: PaymentMethod.COD,
        amount: totalInCurrency,
        currency,
      },
    });

    return created;
  });

  revalidateOrderCache(userId, order.id);
  if (couponId) await recordCouponUsage(couponId);

  // Engagement log: one PURCHASE event per product (best-effort, post-commit).
  // Ahead of the cache invalidation below, like the coupon count above it and
  // like fulfillOrder: nothing irrecoverable may sit behind an invalidation
  // call. `updateTag` is legal here (this runs in a Server Action, via
  // codCheckout.ts) so there is no live bug to fix - this keeps the two order
  // paths identical so the next reader does not have to work out which is safe.
  await recordPurchaseEvents({
    userId,
    orderId: order.id,
    productIds: items.map((i) => i.productId),
  });

  allProducts.forEach((p) => revalidateProductCache(p.organizationId, p.id));

  return order;
}

/**
 * Reconciles Stripe refunds reported by a `charge.refunded` webhook against our
 * ledger. Refunds the app itself created (the Return flow) are already recorded
 * by their refund id and are skipped here, so they are never double-counted.
 * Only EXTERNAL refunds - i.e. someone clicking Refund in the Stripe dashboard -
 * are recorded. When cumulative refunds cover the order total the order is
 * marked REFUNDED; stock is restocked only when no app return already did so
 * (a return restocks the specific items it returned).
 *
 * Returns the order plus what happened so the caller can email the right
 * party: `kind: "full"` once cumulative refunds cover the order total,
 * `kind: "partial"` for a partial external refund (amount is this call's new
 * external total, not the cumulative one), or null when there was nothing new
 * to reconcile.
 */
export async function reconcileStripeRefund(
  stripeSessionId: string,
  refunds: { id: string; amount: number }[],
) {
  const order = await prisma.order.findUnique({
    where: { stripeSessionId },
    include: {
      items: { select: { productId: true, variantId: true, quantity: true } },
    },
  });
  if (!order) {
    logger.info(`No order found for session ${stripeSessionId}, skipping refund`);
    return null;
  }

  // Drop refunds already in our ledger (created by the app's own refund calls).
  const ids = refunds.map((r) => r.id);
  const known = ids.length
    ? await prisma.paymentTransaction.findMany({
        where: { providerId: { in: ids } },
        select: { providerId: true },
      })
    : [];
  const knownSet = new Set(known.map((k) => k.providerId));
  const external = refunds.filter((r) => !knownSet.has(r.id));
  if (external.length === 0) {
    logger.info(`charge.refunded for ${stripeSessionId} already recorded by app, skipping`);
    return null;
  }

  // If a return already refunded part of this order, it restocked its own items;
  // don't restock again on a manual refund. Return refunds are org-scoped.
  const returnRefunds = await prisma.paymentTransaction.count({
    where: {
      orderId: order.id,
      type: PaymentTransactionType.REFUND,
      organizationId: { not: null },
    },
  });

  let becameRefunded = false;
  await prisma.$transaction(async (tx) => {
    for (const r of external) {
      await tx.paymentTransaction.create({
        data: {
          orderId: order.id,
          type: PaymentTransactionType.REFUND,
          status: PaymentTransactionStatus.SUCCEEDED,
          provider: PaymentMethod.STRIPE,
          providerId: r.id,
          amount: r.amount,
          currency: order.currency,
        },
      });
    }

    // Measured in what the BUYER got back, against what they paid for goods -
    // the same question the app's own return flow asks, so the two can share an
    // order without disagreeing about whether it is done (see `refundState.ts`).
    // This used to compare the raw sum of REFUND rows against `order.total`, a
    // bar that carries delivery: refunding the goods alone from the Stripe
    // dashboard could never reach it, so the order stayed PARTIALLY_REFUNDED and
    // `reverseSellerPayoutsForOrder` below - which only runs on the crossing -
    // never clawed back a transfer for goods the buyer no longer had.
    const refundedTotal = await refundedToBuyer(tx, order.id);
    if (
      refundedTotal >= refundableFromBuyer(order) &&
      order.paymentStatus !== PaymentStatus.REFUNDED
    ) {
      await tx.order.update({
        where: { id: order.id },
        data: { paymentStatus: PaymentStatus.REFUNDED, status: OrderStatus.REFUNDED },
      });
      becameRefunded = true;

      if (returnRefunds === 0) {
        // In lock order, like the checkout that took this stock - see stockLockOrder.ts.
        for (const item of inStockLockOrder(order.items)) {
          if (item.variantId) {
            await tx.productVariant.update({
              where: { id: item.variantId },
              data: { stock: { increment: item.quantity } },
            });
          } else {
            const product = await tx.product.findUnique({
              where: { id: item.productId },
              select: { stock: true },
            });
            if (product?.stock !== null && product?.stock !== undefined) {
              await tx.product.update({
                where: { id: item.productId },
                data: { stock: { increment: item.quantity } },
              });
            }
          }
        }
      }
    } else if (
      refundedTotal > 0 &&
      order.paymentStatus !== PaymentStatus.REFUNDED &&
      order.paymentStatus !== PaymentStatus.PARTIALLY_REFUNDED
    ) {
      // External partial refund (Stripe dashboard): mark the payment axis but
      // don't restock - we don't know which line items the manual refund covered.
      await tx.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: PaymentStatus.PARTIALLY_REFUNDED,
          status: deriveOrderStatus({
            paymentStatus: PaymentStatus.PARTIALLY_REFUNDED,
            fulfillmentStatus: order.fulfillmentStatus,
            cancelledAt: order.cancelledAt,
          }),
        },
      });
    }
  });

  revalidateOrderCache(order.userId, order.id);

  // External (Stripe dashboard) refund - no signed-in actor, attribute to system.
  const externalTotal = external.reduce((s, r) => s + r.amount, 0);
  await recordAudit({
    action: becameRefunded ? "order.refunded" : "order.partially_refunded",
    entityType: "Order",
    entityId: order.id,
    diff: { external: true, amount: externalTotal, currency: order.currency },
    actor: SYSTEM_ACTOR,
  });

  // The whole order was refunded outside the app - any seller already paid out
  // on it needs their transfer clawed back too, or they simply keep money for a
  // refunded order. Best-effort and after the ledger/audit writes above so a
  // Stripe hiccup here never blocks the refund itself from being recorded.
  if (becameRefunded) {
    await reverseSellerPayoutsForOrder(order.id).catch((err) =>
      logger.error("[reconcileStripeRefund] reverseSellerPayoutsForOrder failed", err),
    );
  }

  // Restocking changed what the storefront shows, so bust the product caches -
  // last, and with the Route Handler variant. This is reached only from the
  // Stripe webhook, where the updateTag variant throws; it used to sit above
  // the audit write and the payout clawback, which meant a fully refunded order
  // could permanently skip both (the retry returns early once the refund is in
  // the ledger). See products/db/cache.ts.
  const productIds = [...new Set(order.items.map((i) => i.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, organizationId: true },
  });
  products.forEach((p) =>
    revalidateProductCacheFromRoute(p.organizationId, p.id),
  );

  if (becameRefunded) {
    return { order, kind: "full" as const, amount: externalTotal };
  }
  // A second (or later) manual refund on an already-PARTIALLY_REFUNDED order
  // skips the status transition above (it's idempotent, one-time), but the
  // buyer still needs telling about THIS increment - so "partial" is keyed off
  // externalTotal, not the status transition.
  if (externalTotal > 0) {
    return { order, kind: "partial" as const, amount: externalTotal };
  }
  return null;
}
