import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Skeleton, SKELETON_FILL_ROWS } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";
import { orderStatusKey } from "../statusBadge";

/**
 * Order table layouts + loading states for BOTH order lists, kept in one place
 * because they are near-identical and used to be served by a single shared
 * skeleton whose defaults silently belonged to the buyer table - the org list's
 * load-more sentinel rendered a 6-column, buyer-less row inside its 7-column
 * table.
 *
 * `OrdersList.tsx` (buyer) and `OrgOrdersList.tsx` (seller) import their
 * template from here.
 */

/** Buyer's own orders: id | date | time | items | total | status. */
export const ORDER_COLS =
  "grid-cols-[100px_100px_80px_minmax(200px,2fr)_120px_230px]";

/** Seller org orders: adds a buyer column between items and subtotal. */
export const ORG_ORDER_COLS =
  "grid-cols-[100px_100px_80px_minmax(180px,2fr)_140px_120px_230px]";

/**
 * One placeholder row. The tallest cell is the status <Badge> (h-5), so the row
 * is 20 + `p-3` = 44px, matching the real row.
 */
export function OrderSkeletonRow({
  cols = ORDER_COLS,
  withBuyer = false,
}: {
  cols?: string;
  withBuyer?: boolean;
} = {}) {
  const t = useTranslations(withBuyer ? "orgOrders" : "orders");
  return (
    <div
      role="row"
      className={cn("grid items-center gap-4 border-b p-3 min-w-fit", cols)}
    >
      <Skeleton className="h-4 w-16" />
      <Skeleton className="h-4 w-20" />
      <Skeleton className="h-4 w-12" />
      <Skeleton className="h-4 w-40" />
      {withBuyer && <Skeleton className="h-4 w-24" />}
      <Skeleton className="h-4 w-16 ml-auto" />
      {/* Status: the payment-method icon (14px) beside the status <Badge>,
          centred together, `gap-1.5`. The badge is the steady state - a
          completed order - its real label transparent, so it is that width. */}
      <div className="flex items-center justify-center gap-1.5">
        <Skeleton className="size-3.5 shrink-0" />
        <Badge className="animate-pulse bg-muted text-transparent">{t(orderStatusKey("COMPLETED"))}</Badge>
      </div>
    </div>
  );
}

/**
 * The buyer list's header row - the real one, also rendered by <OrdersList>,
 * so the loading table's header IS the loaded one.
 */
export function OrderTableHeader() {
  const t = useTranslations();
  return (
    <div
      role="row"
      className={cn(
        "grid items-center gap-4 border-b p-3 text-sm font-medium text-muted-foreground shrink-0 bg-background rounded-t-lg sticky top-0 z-10 min-w-fit",
        ORDER_COLS,
      )}
    >
      <div role="columnheader">{t("orders.orderId")}</div>
      <div role="columnheader">{t("orders.date")}</div>
      <div role="columnheader">{t("orders.time")}</div>
      <div role="columnheader">{t("orders.items")}</div>
      <div role="columnheader" className="text-right">{t("orders.yourTotal")}</div>
      <div role="columnheader" className="text-center">{t("orders.status")}</div>
    </div>
  );
}

/** The seller list's header row - the real one, also rendered by <OrgOrdersList>. */
export function OrgOrderTableHeader() {
  const t = useTranslations("orgOrders");
  return (
    <div
      role="row"
      className={`grid ${ORG_ORDER_COLS} items-center gap-4 border-b p-3 text-sm font-medium text-muted-foreground shrink-0 bg-background rounded-t-lg sticky top-0 z-10 min-w-fit`}
    >
      <div role="columnheader">{t("orderId")}</div>
      <div role="columnheader">{t("date")}</div>
      <div role="columnheader">{t("time")}</div>
      <div role="columnheader">{t("items")}</div>
      <div role="columnheader">{t("buyer")}</div>
      <div role="columnheader" className="text-right">{t("subtotal")}</div>
      <div role="columnheader" className="text-center">{t("status")}</div>
    </div>
  );
}

/** Full buyer-orders table placeholder. The rows fill the table. */
export function OrderTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  return (
    <TableScroll>
      <OrderTableHeader />
      {Array.from({ length: rows }, (_, i) => (
        <OrderSkeletonRow key={i} />
      ))}
    </TableScroll>
  );
}

/** Full seller-org-orders table placeholder. The rows fill the table. */
export function OrgOrderTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  return (
    <TableScroll>
      <OrgOrderTableHeader />
      {Array.from({ length: rows }, (_, i) => (
        <OrderSkeletonRow key={i} cols={ORG_ORDER_COLS} withBuyer />
      ))}
    </TableScroll>
  );
}
