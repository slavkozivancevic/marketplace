"use client";

import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton, SkeletonButton, SkeletonCopy } from "@/components/ui/skeleton";
import { readRouteShape } from "@/lib/navigation/routeShape";
import { cn } from "@/lib/utils";

/**
 * What the checkout knows about the order it just placed, handed to the
 * confirmation page's skeleton (`setRouteShape` right before the push): every
 * line's title, variant label, "price x qty" and line total, the totals, and
 * the address lines - formatted exactly as the page formats them, so the
 * skeleton draws them transparent and each wraps where the loaded one does.
 */
export type CheckoutSuccessShape = {
  items: { title: string; variant: string | null; unitLine: string; lineTotal: string }[];
  subtotal: string;
  /** Null when the order has no discount / no delivery charge. */
  discount: string | null;
  couponCode: string | null;
  shipping: string | null;
  total: string;
  /** Name, line 1, (line 2), "city, region, postal code", country. */
  address: string[];
};

export const checkoutSuccessShapeKey = (orderId: string) => `checkout-success:${orderId}`;

/**
 * A hard load (the Stripe redirect, a reload) has no hand-over: one line with
 * flat-rate delivery and a four-line address, values as bars.
 */
const DEFAULT_SHAPE = null;

/**
 * The order-confirmation page while it loads: the page's own <Card>s and
 * rows, every static label its real copy drawn transparent. A card payment
 * (`?session_id=`) reads "payment successful" over one line; cash on delivery
 * (`?order_id=`) "order placed" over two. `useSearchParams` needs a Suspense
 * boundary in the prerendered shell; its fallback draws the COD page.
 */
export function CheckoutSuccessSkeleton() {
  return (
    <Suspense fallback={<SuccessBody card={false} shape={DEFAULT_SHAPE} />}>
      <SuccessFromUrl />
    </Suspense>
  );
}

function SuccessFromUrl() {
  const params = useSearchParams();
  const orderId = params.get("order_id");
  const card = !!params.get("session_id");
  const shape = orderId ? readRouteShape<CheckoutSuccessShape>(checkoutSuccessShapeKey(orderId)) : null;
  return <SuccessBody card={card} shape={shape ?? DEFAULT_SHAPE} />;
}

/** One line box with a bar in it: `h` is the line's height class. */
function Bar({ h, w }: { h: string; w: string }) {
  return (
    <div className={cn("flex items-center", h)}>
      <Skeleton className={cn("h-3", w)} />
    </div>
  );
}

/** The handed-over text, transparent; a bar of `w` in an `h` line without it. */
function Value({ text, as: Tag = "p", className, h, w }: {
  text: string | undefined;
  as?: "p" | "span";
  className?: string;
  h: string;
  w: string;
}) {
  if (text === undefined) return <Bar h={h} w={w} />;
  return (
    <Tag className={className}>
      <SkeletonCopy>{text}</SkeletonCopy>
    </Tag>
  );
}

function TotalRow({ label, value, className, width }: {
  label: ReactNode;
  value: string | undefined;
  className?: string;
  width: string;
}) {
  return (
    <div className={cn("flex justify-between text-sm", className)}>
      <span>
        <SkeletonCopy>{label}</SkeletonCopy>
      </span>
      <Value as="span" text={value} h="h-5" w={width} />
    </div>
  );
}

function SuccessBody({ card, shape }: { card: boolean; shape: CheckoutSuccessShape | null }) {
  const t = useTranslations("checkout");
  const items = shape?.items ?? [undefined];
  const discount = shape ? shape.discount : null;
  const shipping = shape ? shape.shipping : "";
  const address: (string | undefined)[] = shape?.address ?? [undefined, undefined, undefined, undefined];
  const addressWidths = ["w-28", "w-36", "w-28", "w-16"];

  return (
    <div aria-hidden className="flex-1 px-6 py-12 max-w-xl mx-auto w-full space-y-8">
      <div className="text-center space-y-3">
        <div className="flex justify-center">
          <Skeleton className="size-16 rounded-full" />
        </div>
        <h1 className="text-2xl font-bold">
          <SkeletonCopy>{card ? t("paymentSuccessful") : t("codOrderPlaced")}</SkeletonCopy>
        </h1>
        <p className="text-sm">
          <SkeletonCopy>{card ? t("thankYou") : t("codThankYou")}</SkeletonCopy>
        </p>
        {!card && (
          <p className="text-xs">
            <SkeletonCopy>{t("codOrderNote")}</SkeletonCopy>
          </p>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Skeleton className="size-4 rounded-sm" />
            <SkeletonCopy>{t("orderSummary")}</SkeletonCopy>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-0">
          {items.map((item, index) => (
            <div key={index}>
              {index > 0 && <Separator className="my-3" />}
              <div className="flex gap-4 items-center text-sm">
                <Skeleton className="size-14 shrink-0 rounded border" />
                <div className="flex-1 min-w-0">
                  <Value text={item?.title} className="font-medium" h="h-5" w="w-40" />
                  {item?.variant && <Value text={item.variant} className="text-xs" h="h-4" w="w-20" />}
                  <Value text={item?.unitLine} className="text-xs" h="h-4" w="w-16" />
                </div>
                <Value text={item?.lineTotal} className="font-semibold" h="h-5" w="w-14" />
              </div>
            </div>
          ))}
          <Separator className="my-4" />
          {(discount != null || shipping != null) && (
            <>
              <TotalRow label={t("subtotal")} value={shape?.subtotal} width="w-14" />
              {discount != null && (
                <TotalRow label={`${t("discount")}${shape?.couponCode ? ` (${shape.couponCode})` : ""}`} value={shape ? `-${discount}` : undefined} className="mt-1.5" width="w-12" />
              )}
              {shipping != null && (
                <TotalRow label={t("shipping")} value={shape ? shipping : undefined} className="mt-1.5" width="w-12" />
              )}
              <Separator className="my-3" />
            </>
          )}
          <TotalRow label={t("total")} value={shape?.total} className="font-semibold" width="w-14" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Skeleton className="size-4 rounded-sm" />
            <SkeletonCopy>{t("shippingAddress")}</SkeletonCopy>
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm space-y-0.5">
          {address.map((line, i) => (
            <Value key={i} text={line} className={i === 0 ? "font-medium" : undefined} h="h-5" w={addressWidths[i] ?? "w-28"} />
          ))}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3">
        <SkeletonButton className="w-full" label={t("viewMyOrders")} />
        <SkeletonButton className="w-full" label={t("continueShopping")} />
      </div>
    </div>
  );
}
