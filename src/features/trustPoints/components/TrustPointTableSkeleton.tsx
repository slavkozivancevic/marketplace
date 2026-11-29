import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Skeleton, SKELETON_FILL_ROWS, SkeletonSearchCount } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Trust-point table layout + loading state. `AdminTrustPointsPage.tsx` imports
 * the template and the header from here so the two can never describe
 * different columns.
 *
 * 5 columns: label | icon | order | status | actions. The actions column fits
 * three 32px icon buttons (edit, duplicate, delete) - the same 116px as tags,
 * brands and price markets. It was 80px, sized for two, so the delete button
 * hung past the row's edge once duplicate was added.
 */
export const TRUST_POINT_COLS = "minmax(140px,1fr) 110px 80px 110px 116px";

/**
 * The table's header row - the real one, also rendered by
 * <AdminTrustPointsPage>, so the loading table's header IS the loaded one.
 */
export function TrustPointTableHeader() {
  const t = useTranslations("trustPoints");
  return (
    <div
      role="row"
      className="grid items-center gap-4 border-b p-3 text-sm font-medium text-muted-foreground bg-background rounded-t-lg sticky top-0 z-10 min-w-fit"
      style={{ gridTemplateColumns: TRUST_POINT_COLS }}
    >
      <div role="columnheader">{t("label")}</div>
      <div role="columnheader">{t("icon")}</div>
      <div role="columnheader" className="text-right">{t("order")}</div>
      <div role="columnheader" className="text-center">{t("status")}</div>
      <div role="columnheader" className="text-right pr-2.5">{t("actions")}</div>
    </div>
  );
}

/**
 * One placeholder row, the real row's cells and line boxes. The tallest
 * element is the icon-button group (h-8), so a row is 32 + `p-3` = 56px. The
 * status <Badge> carries its real "Active" label, transparent, so it is the
 * loaded pill's width.
 */
export function TrustPointSkeletonRow() {
  const t = useTranslations("trustPoints");
  return (
    <div
      role="row"
      className="grid items-center gap-4 border-b p-3 min-w-fit"
      style={{ gridTemplateColumns: TRUST_POINT_COLS }}
    >
      {/* Label is `font-medium` at the inherited 16px: a 24px line box. */}
      <div className="flex h-6 items-center">
        <Skeleton className="h-4 w-36" />
      </div>
      {/* Icon cell: the 16px glyph plus its name in `text-xs`. */}
      <div className="flex items-center gap-2">
        <Skeleton className="h-4 w-4 rounded" />
        <div className="flex h-4 items-center">
          <Skeleton className="h-3 w-14" />
        </div>
      </div>
      <div className="flex h-5 items-center justify-end">
        <Skeleton className="h-3.5 w-6" />
      </div>
      <div className="flex justify-center">
        <Badge className="animate-pulse bg-muted text-transparent">{t("active")}</Badge>
      </div>
      <div className="flex items-center justify-end gap-1">
        <Skeleton className="h-8 w-8 rounded-lg" />
        <Skeleton className="h-8 w-8 rounded-lg" />
        <Skeleton className="h-8 w-8 rounded-lg" />
      </div>
    </div>
  );
}

/**
 * Full surface placeholder: the search row (its count in real words) above the
 * table, matching <AdminTrustPointsPage>'s `flex flex-col gap-4` wrapper, the
 * rows filling the table.
 */
export function TrustPointTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  const t = useTranslations("trustPoints");
  return (
    <div className="flex flex-col gap-4 flex-1 min-h-0">
      <SkeletonSearchCount count={t("listCount", { count: 6 })} />
      <TableScroll>
        <TrustPointTableHeader />
        {Array.from({ length: rows }, (_, i) => (
          <TrustPointSkeletonRow key={i} />
        ))}
      </TableScroll>
    </div>
  );
}
