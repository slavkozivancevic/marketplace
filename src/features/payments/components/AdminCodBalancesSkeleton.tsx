import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Skeleton, SKELETON_FILL_ROWS, SkeletonButton } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Admin COD-balances table layout + loading state. `AdminCodBalances.tsx`
 * imports the template and the header from here so the two can never describe
 * different columns.
 *
 * 4 columns: organization | currency | owed | actions. This route's query is
 * a live DB aggregate (not `"use cache"`), so it is the slowest of the
 * server-rendered admin tables and the one that most needs a placeholder.
 */
export const COD_BALANCES_COLS =
  "grid grid-cols-[minmax(160px,2fr)_100px_150px_140px] items-center gap-4";

/**
 * The table's header row - the real one, also rendered by <AdminCodBalances>.
 * Unlike the other admin tables its sticky header has NO `rounded-t-lg`.
 */
export function AdminCodBalancesHeader() {
  const t = useTranslations("adminCodBalances");
  return (
    <div
      role="row"
      className={cn(COD_BALANCES_COLS, "border-b p-3 text-sm font-medium text-muted-foreground sticky top-0 z-10 bg-background min-w-fit")}
    >
      <div role="columnheader">{t("organization")}</div>
      <div role="columnheader">{t("currency")}</div>
      <div role="columnheader" className="text-right">{t("owed")}</div>
      <div role="columnheader">{t("actions")}</div>
    </div>
  );
}

/**
 * Full COD-balances table placeholder. A row is the usual balance - the seller
 * owes the commission it collected in cash - so it carries the "Settle" button
 * (its real label, `size="sm"`, h-7) and no credit note: 28 + `p-3` = 52px.
 * A credit row (the platform owes the seller) adds a note that wraps the
 * actions cell; that is the data's, not knowable here.
 */
export function AdminCodBalancesSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  const t = useTranslations("adminCodBalances");
  return (
    <TableScroll>
      <AdminCodBalancesHeader />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} role="row" className={cn(COD_BALANCES_COLS, "border-b p-3 text-sm min-w-fit")}>
          <div className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-32" />
          </div>
          <div className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-8" />
          </div>
          <div className="flex h-5 items-center justify-end">
            <Skeleton className="h-3.5 w-16" />
          </div>
          <div className="flex items-center gap-2">
            <SkeletonButton size="sm" label={t("settle")} />
          </div>
        </div>
      ))}
    </TableScroll>
  );
}
