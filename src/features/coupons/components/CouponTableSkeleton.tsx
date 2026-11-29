import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { Skeleton, SKELETON_FILL_ROWS, SkeletonSortTrigger } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Coupon table layout + loading state. `CouponsView.tsx` imports the template
 * from here so a `loading.tsx` can render the same table without pulling the
 * interactive view (react-query, dialogs, server actions) into its chunk.
 *
 * 8 columns: code, discount, minOrder, usage, perUser, expires, status, actions.
 */
export const COUPON_COLS =
  "grid grid-cols-[minmax(120px,1.2fr)_minmax(90px,0.9fr)_minmax(100px,1fr)_minmax(130px,1.1fr)_minmax(100px,0.9fr)_minmax(110px,1fr)_minmax(90px,0.8fr)_120px] items-center gap-4";

/**
 * One placeholder row. The real row is `px-3 py-2.5` and its tallest cell is
 * the actions group - three `size="icon"` buttons (h-8) - so a row is
 * 10 + 32 + 10 = 52px.
 */
export function CouponSkeletonRow() {
  return (
    <div role="row" className={cn(COUPON_COLS, "border-b px-3 py-2.5 min-w-fit")}>
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="h-3.5 w-12" />
      <Skeleton className="h-3.5 w-16" />
      <Skeleton className="h-3.5 w-10" />
      <Skeleton className="h-3.5 w-8" />
      <Skeleton className="h-3.5 w-20" />
      <Skeleton className="h-5 w-16 rounded-4xl" />
      <div className="flex items-center justify-end gap-1">
        <Skeleton className="h-8 w-8 rounded-lg" />
        <Skeleton className="h-8 w-8 rounded-lg" />
        <Skeleton className="h-8 w-8 rounded-lg" />
      </div>
    </div>
  );
}

/**
 * The table's header row - the real one, also rendered by <CouponsView>, so
 * the loading table's header IS the loaded one. The header is `p-3` while the
 * rows are `px-3 py-2.5`: the two genuinely differ.
 */
export function CouponTableHeader() {
  const t = useTranslations("coupons");
  return (
    <div
      role="row"
      className={cn(
        COUPON_COLS,
        "border-b p-3 text-sm font-medium text-muted-foreground shrink-0 bg-background rounded-t-lg sticky top-0 z-10 min-w-fit",
      )}
    >
      <div role="columnheader">{t("table.code")}</div>
      <div role="columnheader">{t("table.discount")}</div>
      <div role="columnheader">{t("table.minOrder")}</div>
      <div role="columnheader">{t("table.usage")}</div>
      <div role="columnheader">{t("table.perUser")}</div>
      <div role="columnheader">{t("table.expires")}</div>
      <div role="columnheader">{t("table.status")}</div>
      <div role="columnheader" className="text-right pr-2">{t("table.actions")}</div>
    </div>
  );
}

/**
 * <CouponsView>'s filter row while it loads: the search, the status select
 * showing "All" and the sort trigger showing the default order - each the real
 * control's box with its real label, so the row wraps where the loaded one does.
 */
export function CouponFiltersSkeleton() {
  const t = useTranslations("coupons");
  const tSearch = useTranslations("search");
  return (
    <div className="flex flex-wrap items-center gap-3 mb-4">
      <div className="relative flex-1 min-w-40 max-w-sm">
        <Skeleton className="h-8 w-full rounded-lg" />
      </div>
      {/* The trigger's `h-9` loses to the select's own `data-[size=default]:h-8`. */}
      <SkeletonSortTrigger
        label={t("filterAll")}
        className="min-w-0 max-w-[45vw] justify-between sm:max-w-none sm:min-w-36"
        noIcon
      />
      <SkeletonSortTrigger
        label={`${t("sortCreated")}: ${tSearch("newestFirst")}`}
        className="max-w-[45vw] sm:max-w-none"
      />
    </div>
  );
}

/** Full coupons table placeholder, header included. The rows fill the table. */
export function CouponTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  return (
    <TableScroll>
      <CouponTableHeader />
      {Array.from({ length: rows }, (_, i) => (
        <CouponSkeletonRow key={i} />
      ))}
    </TableScroll>
  );
}
