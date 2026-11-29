import { useTranslations } from "next-intl";
import { Skeleton, SKELETON_FILL_ROWS, SkeletonSearchCount } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Brand table layout + loading state. `AdminBrandsPage.tsx` imports the
 * template from here so the two can never describe different columns.
 *
 * 6 columns: logo | name | slug | description | products | actions.
 */
export const BRAND_COLS = "48px minmax(120px,1fr) 140px minmax(120px,2fr) 80px 116px";

/**
 * One placeholder row. The tallest cell is the 40px <BrandLogo> (`rounded-sm`
 * square), so a row is 40 + `p-3` = 64px - taller than the 32px icon buttons
 * next to it.
 */
export function BrandSkeletonRow() {
  return (
    <div
      role="row"
      className="grid items-center gap-4 border-b p-3 min-w-fit"
      style={{ gridTemplateColumns: BRAND_COLS }}
    >
      <Skeleton className="h-10 w-10 rounded-sm" />
      {/* Name is `font-medium` at the inherited 16px body size. */}
      <Skeleton className="h-4 w-32" />
      {/* Slug is `font-mono text-xs`. */}
      <Skeleton className="h-3 w-24" />
      {/* Description is `text-sm`. */}
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-8 ml-auto" />
      <div className="flex items-center justify-end gap-1">
        <Skeleton className="h-8 w-8 rounded-lg" />
        <Skeleton className="h-8 w-8 rounded-lg" />
        <Skeleton className="h-8 w-8 rounded-lg" />
      </div>
    </div>
  );
}

/**
 * The table's header row - the real one, also rendered by <AdminBrandsPage>,
 * so the loading table's header IS the loaded one.
 */
export function BrandTableHeader() {
  const t = useTranslations();
  return (
    <div
      role="row"
      className="grid items-center gap-4 border-b p-3 text-sm font-medium text-muted-foreground bg-background rounded-t-lg sticky top-0 z-10 min-w-fit"
      style={{ gridTemplateColumns: BRAND_COLS }}
    >
      <div role="columnheader">{t("brands.logo")}</div>
      <div role="columnheader">{t("brands.name")}</div>
      <div role="columnheader">{t("brands.slug")}</div>
      <div role="columnheader">{t("brands.description")}</div>
      <div role="columnheader" className="text-right">{t("brands.products")}</div>
      {/* pr-2.5 (10px) aligns the label with the trash icon's visible right
          edge - the icon Button is 36px with a 16px glyph, so the rightmost
          icon stops 10px before the cell's right border. */}
      <div role="columnheader" className="text-right pr-2.5">{t("brands.actions")}</div>
    </div>
  );
}

/**
 * Full brands surface placeholder: the search row above the table plus the
 * table itself, matching <AdminBrandsPage>'s `flex flex-col gap-4` wrapper.
 * The rows fill the table (see SKELETON_FILL_ROWS).
 */
export function BrandTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  const t = useTranslations();
  return (
    <div className="flex flex-col gap-4 flex-1 min-h-0">
      <SkeletonSearchCount count={t("brands.listCount", { count: 20 })} />
      <TableScroll>
        <BrandTableHeader />
        {Array.from({ length: rows }, (_, i) => (
          <BrandSkeletonRow key={i} />
        ))}
      </TableScroll>
    </div>
  );
}
