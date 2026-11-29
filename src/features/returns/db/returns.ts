import { logger } from "@/lib/logger";
import { prisma } from "@/core/db/prisma";
import { stripe } from "@/services/stripe";
import {
  ReturnStatus,
  PaymentStatus,
  PaymentMethod,
  PaymentTransactionType,
  PaymentTransactionStatus,
} from "@/generated/prisma/client";
import { NotFoundError, ForbiddenError } from "@/features/common/errors/domainErrors";
import { isWithinReturnWindow } from "../returnWindow";
import { MOCK_CONNECT } from "@/features/payments/mock";
import { sellerNetAmount, sellerNetSlice } from "@/features/payments/config";
import { couponSliceAt, codCommissionBack } from "@/features/orders/db/sellerParts";
import { refundedToBuyer, refundableFromBuyer } from "@/features/orders/db/refundState";
import { deriveOrderStatus } from "@/features/orders/status";
import { recordAudit } from "@/features/audit/db/audit";
import { revalidateOrderCache } from "@/features/orders/db/cache";
import { revalidateProductCache } from "@/features/products/db/cache";
import { getVariantLabel } from "@/features/attributes/utils/translations";
import { getProductTitle } from "@/features/products/utils/translations";
import { getEmailThumbUrl } from "@/services/emailThumb";
import { inStockLockOrder } from "@/features/orders/db/stockLockOrder";
import {
  publishReturnRequested,
  publishReturnApproved,
  publishReturnRejected,
  publishReturnShipped,
  publishReturnRefunded,
} from "@/services/notifications";

export type ReturnActor = "buyer" | "seller";

/** Allowed status transitions and which side may perform each. */
const TRANSITIONS: Record<ReturnStatus, { to: ReturnStatus; by: ReturnActor }[]> = {
  REQUESTED: [
    { to: ReturnStatus.APPROVED, by: "seller" },
    { to: ReturnStatus.REJECTED, by: "seller" },
  ],
  APPROVED: [{ to: ReturnStatus.SHIPPED, by: "buyer" }],
  SHIPPED: [{ to: ReturnStatus.REFUNDED, by: "seller" }],
  REJECTED: [],
  REFUNDED: [],
};

export type ReturnItemSelection = { orderItemId: string; quantity: number };

/**
 * Resolves a return's lines to `{ name, variantLabel, quantity, imageUrl }` for
 * email notifications. Names are localized in the order's locale (a snapshot,
 * matching how order emails render item names), with the variant kept as its own
 * field so the email can print it on a second line. The image is an
 * email-renderable JPEG (variant image, else product image).
 */
async function getReturnLines(
  returnId: string,
  locale: string,
): Promise<
  {
    name: string;
    variantLabel: string | null;
    quantity: number;
    price: number;
    imageUrl: string | null;
  }[]
> {
  const mediaSelect = { url: true, thumbUrl: true, key: true, thumbKey: true } as const;
  const items = await prisma.returnItem.findMany({
    where: { returnId },
    select: {
      quantity: true,
      orderItem: {
        select: {
          price: true,
          product: {
            select: {
              translations: { select: { locale: true, title: true } },
              media: {
                orderBy: { order: "asc" },
                take: 1,
                where: { mediaType: "IMAGE" },
                select: mediaSelect,
              },
            },
          },
          variant: {
            select: {
              media: {
                orderBy: { order: "asc" },
                take: 1,
                select: { media: { select: mediaSelect } },
              },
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
  return Promise.all(
    items.map(async (ri) => {
      // `getProductTitle` (not a raw `find(locale)?.title ?? ...`) - a locale
      // can HAVE a translation row whose title was left blank, and `??` would
      // then hand back that empty string instead of falling back to English.
      const title = getProductTitle(ri.orderItem.product, locale);
      const variantLabel = getVariantLabel(ri.orderItem.variant, locale);
      const src = ri.orderItem.variant?.media[0]?.media ?? ri.orderItem.product.media[0] ?? null;
      const imageUrl = src
        ? await getEmailThumbUrl(src.key, src.thumbKey, src.thumbUrl ?? src.url)
        : null;
      return {
        // Name and variant travel apart - the email puts the variant on its own
        // line under the name, the way every screen in the app does.
        name: title,
        variantLabel,
        quantity: ri.quantity,
        price: ri.orderItem.price,
        imageUrl,
      };
    }),
  );
}

/** Returns the org's gross subtotal + line items within an order (fallback). */
async function orgPortionOfOrder(orderId: string, organizationId: string) {
  const items = await prisma.orderItem.findMany({
    where: { orderId, product: { organizationId } },
    select: { productId: true, variantId: true, quantity: true, price: true },
  });
  const subtotal = items.reduce((s, it) => s + it.price * it.quantity, 0);
  return { items, subtotal };
}

/**
 * Units already returned per order item, across every non-rejected return. A
 * rejected return frees its units back up. `ordered - returned` is the quantity
 * still eligible for a new return.
 */
export async function getReturnedQuantities(
  orderId: string,
): Promise<Record<string, number>> {
  const rows = await prisma.returnItem.findMany({
    where: { return: { orderId, status: { not: ReturnStatus.REJECTED } } },
    select: { orderItemId: true, quantity: true },
  });
  const out: Record<string, number> = {};
  for (const r of rows) out[r.orderItemId] = (out[r.orderItemId] ?? 0) + r.quantity;
  return out;
}

/**
 * Buyer opens a partial return for selected items/quantities from one seller's
 * share of an order. Guards: order is the buyer's, paid by card and COMPLETED;
 * each selected item belongs to that seller in the order; and no quantity may
 * exceed what is still returnable (ordered minus already-returned).
 */
export async function createReturn({
  orderId,
  organizationId,
  userId,
  reason,
  items,
}: {
  orderId: string;
  organizationId: string;
  userId: string;
  reason?: string;
  items: ReturnItemSelection[];
}) {
  if (items.length === 0) throw new ForbiddenError({ key: "returnNoItems" });

  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    select: { id: true, paymentStatus: true, paymentMethod: true, locale: true },
  });
  if (!order) throw new NotFoundError("Order not found");
  // The order must have collected money that can be returned. (Card is paid at
  // capture; COD only once the seller confirms cash received.) A partially
  // refunded order still has returnable items left.
  if (
    order.paymentStatus !== PaymentStatus.PAID &&
    order.paymentStatus !== PaymentStatus.PARTIALLY_REFUNDED
  ) {
    throw new ForbiddenError({ key: "returnNotEligible" });
  }
  // An external (Stripe dashboard) refund isn't scoped to specific order items -
  // reconcileStripeRefund records it as a plain order-level REFUND, not a
  // ReturnItem. getReturnedQuantities below can't see it, so without this guard
  // a buyer could open an app return for units already refunded manually and
  // get paid twice (plus a second, unwarranted payout clawback on the seller).
  // Conservative: block all new returns on this order once any external refund
  // exists, since we can't tell which units it covered.
  const hasExternalRefund = await prisma.paymentTransaction.count({
    where: {
      orderId,
      type: PaymentTransactionType.REFUND,
      organizationId: null,
    },
  });
  if (hasExternalRefund > 0) {
    throw new ForbiddenError({ key: "returnBlockedExternalRefund" });
  }
  // ...and the buyer can only return goods they have actually received. So this
  // seller's part must be marked delivered - shipped-but-in-transit is not yet
  // returnable (the buyer doesn't have the items), and a part the seller
  // cancelled was never delivered at all.
  const part = await prisma.orderSellerPart.findUnique({
    where: { orderId_organizationId: { orderId, organizationId } },
    select: { deliveredAt: true, cancelledAt: true },
  });
  if (!part?.deliveredAt || part.cancelledAt) {
    throw new ForbiddenError({ key: "returnNotShipped" });
  }

  // ...and only inside the window this seller publishes. The buyer's return
  // button is disabled past the deadline, but that is a convenience: the
  // deadline is only real if it is checked here, where the row gets written.
  // Both sides compute it with `returnDeadline`, from the same column, so the
  // date the product page promised is the date the server honours.
  const seller = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { returnWindowDays: true },
  });
  if (!seller) throw new NotFoundError(`Organization ${organizationId} not found`);
  if (!isWithinReturnWindow(part.deliveredAt, seller.returnWindowDays)) {
    throw new ForbiddenError({ key: "returnWindowExpired" });
  }

  // The seller's order items (id -> ordered quantity) - bounds the selection.
  const orgItems = await prisma.orderItem.findMany({
    where: { orderId, product: { organizationId } },
    select: { id: true, quantity: true },
  });
  const orderedById = new Map(orgItems.map((i) => [i.id, i.quantity]));
  const returned = await getReturnedQuantities(orderId);

  for (const sel of items) {
    const ordered = orderedById.get(sel.orderItemId);
    if (ordered === undefined) throw new ForbiddenError({ key: "returnInvalidItem" });
    if (!Number.isInteger(sel.quantity) || sel.quantity < 1) {
      throw new ForbiddenError({ key: "returnInvalidQuantity" });
    }
    const remaining = ordered - (returned[sel.orderItemId] ?? 0);
    if (sel.quantity > remaining) throw new ForbiddenError({ key: "returnExceedsQuantity" });
  }

  const created = await prisma.$transaction(async (tx) => {
    const r = await tx.return.create({
      data: { orderId, organizationId, userId, reason: reason || null },
      select: { id: true },
    });
    await tx.returnItem.createMany({
      data: items.map((i) => ({
        returnId: r.id,
        orderItemId: i.orderItemId,
        quantity: i.quantity,
      })),
    });
    return r;
  });
  revalidateOrderCache(userId, orderId);
  await recordAudit({
    action: "return.requested",
    entityType: "Return",
    entityId: created.id,
    diff: { orderId, seller: organizationId },
  });

  // Notify the seller (fire-and-forget - email failure must not block the return).
  const lines = await getReturnLines(created.id, order.locale);
  publishReturnRequested({
    returnId: created.id,
    orderId,
    organizationId,
    locale: order.locale,
    reason: reason || undefined,
    items: lines,
  }).catch((err) => logger.error("[returns] publishReturnRequested failed", err));

  return created;
}

/**
 * Money side of a refunded return: partial Stripe refund to the buyer for the
 * seller's subtotal, restock that seller's items, reverse the seller's transfer
 * (clawback), and write a REFUND ledger row. Mock mode skips every Stripe call.
 * Runs inside the REFUNDED transition.
 */
async function settleReturnRefund(
  returnId: string,
  organizationId: string,
  orderId: string,
): Promise<number> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      currency: true,
      total: true,
      shippingTotal: true,
      paymentMethod: true,
      fulfillmentStatus: true,
      cancelledAt: true,
    },
  });
  if (!order) throw new NotFoundError("Order not found");
  const isStripe = order.paymentMethod === PaymentMethod.STRIPE;

  // Can't refund money that was never collected. The order's CHARGE must be
  // settled (SUCCEEDED) first: for card that's true at capture; for COD the
  // seller must confirm "payment received" before a refund. Keeps the ledger
  // consistent - a REFUND always follows a SUCCEEDED CHARGE.
  const paidCharge = await prisma.paymentTransaction.findFirst({
    where: {
      orderId,
      type: PaymentTransactionType.CHARGE,
      status: PaymentTransactionStatus.SUCCEEDED,
    },
    select: { id: true },
  });
  if (!paidCharge) {
    throw new ForbiddenError({ key: "returnRefundBeforePayment" });
  }

  // Refund exactly the units on this return. Legacy returns (created before the
  // per-item model) have no ReturnItem rows - fall back to the whole org portion.
  const retItems = await prisma.returnItem.findMany({
    where: { returnId },
    select: {
      quantity: true,
      orderItem: { select: { productId: true, variantId: true, price: true } },
    },
  });
  const lines =
    retItems.length > 0
      ? retItems.map((ri) => ({
          productId: ri.orderItem.productId,
          variantId: ri.orderItem.variantId,
          quantity: ri.quantity,
          price: ri.orderItem.price,
        }))
      : (await orgPortionOfOrder(orderId, organizationId)).items;

  // Gross subtotal of the returned units. The seller was paid on the full gross
  // (platform-funded coupon model), so the clawback and the REFUND ledger row
  // stay on this number - that's what the payout/payment-history views net.
  const refundAmount = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  if (refundAmount <= 0) throw new NotFoundError("Nothing to refund");

  // How much of the buyer's coupon rode on the units coming back - read off
  // THIS SELLER'S PART, and cumulative so a line returned unit by unit still
  // adds up (see `couponSliceAt`). `priorOrgGross` is the running total of this
  // seller's returns on this order, and every figure below slices against it.
  const part = await prisma.orderSellerPart.findUnique({
    where: { orderId_organizationId: { orderId, organizationId } },
    select: { itemsSubtotal: true, discountShare: true },
  });
  const priorOrgAgg = await prisma.paymentTransaction.aggregate({
    where: { orderId, organizationId, type: PaymentTransactionType.REFUND },
    _sum: { amount: true },
  });
  const priorOrgGross = priorOrgAgg._sum.amount ?? 0;
  const couponBack =
    couponSliceAt(priorOrgGross + refundAmount, part) - couponSliceAt(priorOrgGross, part);

  // What the BUYER actually gets back: the gross of the returned units, less the
  // coupon that was riding on them. Refunding the full gross would hand back
  // money they never paid (and Stripe would reject it as over the captured
  // amount). Delivery is not in here and never is.
  const buyerRefund = Math.max(0, refundAmount - couponBack);

  // Refund handling differs by payment method: card refunds go back through
  // Stripe; COD "refunds" are cash returned out of band, recorded for audit.
  let refundProvider: PaymentMethod = PaymentMethod.COD;
  let refundProviderId: string | null = null;
  // Stripe-only: set below when this org's payout couldn't fully absorb the
  // reversal because it had already been reduced by COD-debt netting - see
  // the `payout` block. Re-credited to OrgBalance in the transaction below.
  let codDebtShortfall = 0;

  if (isStripe) {
    refundProvider = PaymentMethod.STRIPE;

    const charge = await prisma.paymentTransaction.findFirst({
      where: { orderId, type: PaymentTransactionType.CHARGE, provider: PaymentMethod.STRIPE },
      select: { providerId: true },
    });
    const payout = await prisma.paymentTransaction.findFirst({
      where: {
        orderId,
        organizationId,
        type: PaymentTransactionType.PAYOUT,
        status: PaymentTransactionStatus.SUCCEEDED,
      },
      select: { providerId: true, amount: true },
    });

    const mock = MOCK_CONNECT || !charge?.providerId || charge.providerId.startsWith("seed_pi_");

    // Refund the buyer what they paid for the returned units (gross less their
    // share of the platform-funded discount).
    if (!mock && charge?.providerId && buyerRefund > 0) {
      const refund = await stripe.refunds.create({
        payment_intent: charge.providerId,
        amount: buyerRefund,
      });
      refundProviderId = refund.id;
    } else {
      refundProviderId = `re_mock_${returnId}`;
    }

    // Reverse the seller's NET share of the refunded amount (they only ever
    // received subtotal minus the platform fee) - but never more than what
    // this org's payout actually transferred. `payout.amount` can be smaller
    // than the theoretical net when it was reduced to net a COD commission
    // balance against it (see releaseSellerPayout) - Stripe hard-rejects a
    // reversal larger than the original transfer, so reversalAmount must be
    // capped at whatever of that transfer hasn't already been reversed by an
    // earlier return on this same order.
    if (payout) {
      const priorClawback = sellerNetAmount(priorOrgGross);
      // Sliced off the same running total as the coupon and the COD commission,
      // not computed on this return alone: `sellerNetAmount` rounds, so two
      // returns of 5 would reverse 4 + 4 where one return of 10 reverses 9, and
      // the seller would quietly keep the odd unit. It also has to agree with
      // `priorClawback` right above - that one IS cumulative, so a per-return
      // figure would be measured against a bar of a different shape.
      const thisClawback = sellerNetSlice(priorOrgGross, refundAmount);
      const alreadyReversed = Math.min(priorClawback, payout.amount);
      const remainingReversible = Math.max(0, payout.amount - alreadyReversed);
      const reversalAmount = Math.min(thisClawback, remainingReversible);
      // The part of this org's owed clawback that the (COD-netted) transfer
      // can't cover was never actually cash in the seller's hands - it was
      // credited earlier as debt relief when the payout was netted. Refunding
      // this order undoes that credit, so it goes right back on the balance
      // as debt owed, same as if it had never been netted. Recorded in the
      // transaction below (needs order.currency, out of this Stripe-only
      // block's scope).
      codDebtShortfall = thisClawback - reversalAmount;

      const realTransfer =
        payout.providerId && !MOCK_CONNECT && !payout.providerId.startsWith("tr_mock_");
      if (realTransfer && payout.providerId && reversalAmount > 0) {
        try {
          await stripe.transfers.createReversal(payout.providerId, {
            amount: reversalAmount,
          });
        } catch (err) {
          logger.error("[settleReturnRefund] transfer reversal failed", err);
        }
      }
    }
  }

  await prisma.$transaction(async (tx) => {
    // Restock the returned units, in lock order - see orders/db/stockLockOrder.ts.
    for (const it of inStockLockOrder(lines)) {
      if (it.variantId) {
        await tx.productVariant.update({
          where: { id: it.variantId },
          data: { stock: { increment: it.quantity } },
        });
      } else {
        const prod = await tx.product.findUnique({
          where: { id: it.productId },
          select: { stock: true },
        });
        if (prod?.stock !== null && prod?.stock !== undefined) {
          await tx.product.update({
            where: { id: it.productId },
            data: { stock: { increment: it.quantity } },
          });
        }
      }
    }

    // Ledger: buyer-facing REFUND, scoped to the seller org.
    await tx.paymentTransaction.create({
      data: {
        orderId,
        organizationId,
        type: PaymentTransactionType.REFUND,
        status: PaymentTransactionStatus.SUCCEEDED,
        provider: refundProvider,
        providerId: refundProviderId,
        amount: refundAmount,
        currency: order.currency,
      },
    });

    await tx.return.update({
      where: { id: returnId },
      // Buyer-facing: store what the buyer actually got back (discounted), so the
      // order page / email match the money returned, not the gross.
      data: { status: ReturnStatus.REFUNDED, refundAmount: buyerRefund },
    });

    // Stripe only: the payout couldn't fully cover the clawback because part
    // of it had already been withheld to net an old COD debt (see the
    // `payout` block above) - that withheld slice was never real cash in the
    // seller's hands, it was credited as debt relief. Refunding this order
    // undoes that credit, so it comes back as owed debt.
    if (codDebtShortfall > 0) {
      await tx.orgBalance.upsert({
        where: { organizationId_currency: { organizationId, currency: order.currency } },
        create: { organizationId, currency: order.currency, owedAmount: codDebtShortfall },
        update: { owedAmount: { increment: codDebtShortfall } },
      });
    }

    // COD only: the seller collected the cash directly and owes the platform's
    // commission share of the refunded gross back through the running balance
    // (see markCodPaymentReceived, where it was accrued). Stripe orders never
    // touch this - their fee is simply withheld from the transfer, so nothing
    // was ever accrued to reverse.
    //
    // Reversed NET of the coupon, exactly as it was accrued: what went onto the
    // balance was `commission - coupon share`, so what comes off has to be the
    // same shape or the seller is left owing a commission on goods they no
    // longer hold. `refundAmount` is the gross and `buyerRefund` what the buyer
    // actually got back, so the difference IS this slice's share of the coupon.
    //
    // No cap at the current balance: a negative balance is a real state now (the
    // platform owing the seller, see markCodPaymentReceived), so clamping here
    // would silently keep money that isn't the platform's. The accrual always
    // precedes the refund - a COD return is only eligible once the cash has been
    // confirmed - so this reverses something that was really booked.
    if (!isStripe) {
      // Cumulative on both halves, for the same reason the coupon slice is:
      // `platformFeeAmount` rounds, so summing it over three separate returns
      // need not equal charging it once on the whole. `codCommissionBack` takes
      // the difference at the new running total against the old one, which
      // telescopes to exactly what was accrued, however the units came back -
      // and it is the same function the seller's order page reads the credit
      // off, so the number on screen is the number on the balance.
      const feeBack = codCommissionBack(priorOrgGross, refundAmount, part);
      if (feeBack !== 0) {
        await tx.orgBalance.upsert({
          where: { organizationId_currency: { organizationId, currency: order.currency } },
          create: {
            organizationId,
            currency: order.currency,
            owedAmount: -feeBack,
          },
          update: { owedAmount: { decrement: feeBack } },
        });
      }
    }

    // Move the payment axis: fully REFUNDED once the buyer has had back
    // everything they paid for goods. Asked in buyer-paid money rather than off
    // this function's own gross ledger rows, because a manual Stripe refund can
    // sit in the same order and is recorded in the buyer's money - see
    // `refundState.ts`. Delivery is on neither side: it is never given back.
    const refundedTotal = await refundedToBuyer(tx, orderId);
    const nextPayment =
      refundedTotal >= refundableFromBuyer(order)
        ? PaymentStatus.REFUNDED
        : PaymentStatus.PARTIALLY_REFUNDED;
    await tx.order.update({
      where: { id: orderId },
      data: {
        paymentStatus: nextPayment,
        status: deriveOrderStatus({
          paymentStatus: nextPayment,
          fulfillmentStatus: order.fulfillmentStatus,
          cancelledAt: order.cancelledAt,
        }),
      },
    });
  });

  revalidateOrderCache(order.userId, orderId);
  const productIds = [...new Set(lines.map((i) => i.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, organizationId: true },
  });
  products.forEach((p) => revalidateProductCache(p.organizationId, p.id));

  // Return the buyer-facing amount so the "return refunded" email shows what the
  // buyer actually received.
  return buyerRefund;
}

/**
 * Advances a return to `to`, enforcing the status machine and which side may do
 * it. `actorOrgId` is required for seller actions (must own the return's org);
 * `actorUserId` for buyer actions (must own the return's order).
 */
export async function transitionReturn({
  returnId,
  to,
  actor,
  actorUserId,
  actorOrgId,
  note,
}: {
  returnId: string;
  to: ReturnStatus;
  actor: ReturnActor;
  actorUserId: string;
  actorOrgId?: string;
  note?: string;
}) {
  const ret = await prisma.return.findUnique({
    where: { id: returnId },
    select: {
      id: true,
      orderId: true,
      organizationId: true,
      userId: true,
      status: true,
      order: { select: { locale: true, paymentMethod: true } },
    },
  });
  if (!ret) throw new NotFoundError("Return not found");

  if (actor === "buyer" && ret.userId !== actorUserId) throw new ForbiddenError();
  if (actor === "seller" && ret.organizationId !== actorOrgId) throw new ForbiddenError();

  const allowed = TRANSITIONS[ret.status].some((t) => t.to === to && t.by === actor);
  if (!allowed) throw new ForbiddenError({ key: "returnInvalidTransition" });

  const locale = ret.order.locale;
  // Returned lines for the email body - fetched before refund deletes nothing
  // (ReturnItems persist) so it is safe to read at any transition.
  const lines = await getReturnLines(returnId, locale);
  const base = {
    returnId,
    orderId: ret.orderId,
    organizationId: ret.organizationId,
    locale,
    items: lines,
  };

  if (to === ReturnStatus.REFUNDED) {
    const refundAmount = await settleReturnRefund(returnId, ret.organizationId, ret.orderId);
    if (note) {
      await prisma.return.update({ where: { id: returnId }, data: { resolutionNote: note } });
    }
    publishReturnRefunded({
      ...base,
      refundAmount,
      cod: ret.order.paymentMethod === PaymentMethod.COD,
    }).catch((err) => logger.error("[returns] publishReturnRefunded failed", err));
  } else {
    await prisma.return.update({
      where: { id: returnId },
      data: { status: to, ...(note !== undefined ? { resolutionNote: note } : {}) },
    });

    // Fire-and-forget notifications - email failure must not block the action.
    if (to === ReturnStatus.APPROVED) {
      publishReturnApproved(base).catch((err) =>
        logger.error("[returns] publishReturnApproved failed", err),
      );
    } else if (to === ReturnStatus.REJECTED) {
      publishReturnRejected({ ...base, note }).catch((err) =>
        logger.error("[returns] publishReturnRejected failed", err),
      );
    } else if (to === ReturnStatus.SHIPPED) {
      publishReturnShipped(base).catch((err) =>
        logger.error("[returns] publishReturnShipped failed", err),
      );
    }
  }

  revalidateOrderCache(ret.userId, ret.orderId);
  await recordAudit({
    action: `return.${to.toLowerCase()}`,
    entityType: "Return",
    entityId: returnId,
    diff: { orderId: ret.orderId, status: { from: ret.status, to } },
  });
  return { id: returnId, status: to };
}

/** Returns for an order, for the buyer's order page (all sellers, with lines). */
export function getOrderReturns(orderId: string) {
  return prisma.return.findMany({
    where: { orderId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      organizationId: true,
      status: true,
      reason: true,
      resolutionNote: true,
      refundAmount: true,
      createdAt: true,
      // Fixed line order - the list hands the same order to the detail skeleton.
      items: { orderBy: { id: "asc" }, select: { orderItemId: true, quantity: true } },
    },
  });
}

/** Returns for one seller within an order (for the org order page, with lines). */
export function getOrgOrderReturns(orderId: string, organizationId: string) {
  return prisma.return.findMany({
    where: { orderId, organizationId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      reason: true,
      resolutionNote: true,
      refundAmount: true,
      createdAt: true,
      // Fixed line order - the list hands the same order to the detail skeleton.
      items: { orderBy: { id: "asc" }, select: { orderItemId: true, quantity: true } },
    },
  });
}
