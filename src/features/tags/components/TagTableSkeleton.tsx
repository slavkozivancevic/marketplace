import { useTranslations } from "next-intl";
import { Skeleton, SKELETON_FILL_ROWS, SkeletonSearchCount } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Tag table layout + loading state. `AdminTagsPage.tsx` imports the template
 * from here so the two can never describe different columns.
 *
 * 4 columns: name | slug | products | actions.
 */
export const TAG_COLS = "minmax(120px,1fr) 160px 90px 116px";

/**
 * One placeholder row. Unlike brands there is no logo cell, so the tallest
 * element is the icon-button group (h-8) - a row is 32 + `p-3` = 56px.
 */
export function TagSkeletonRow() {
  return (
    <div
      role="row"
      className="grid items-center gap-4 border-b p-3 min-w-fit"
      style={{ gridTemplateColumns: TAG_COLS }}
    >
      {/* Name is `font-medium` at the inherited 16px body size. */}
      <Skeleton className="h-4 w-32" />
      {/* Slug is `font-mono text-xs`. */}
      <Skeleton className="h-3 w-24" />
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
 * The table's header row - the real one, used by <AdminTagsPage> too, so the
 * loading table's header IS the loaded one.
 */
export function TagTableHeader() {
  const t = useTranslations();
  return (
    <div
      role="row"
      className="grid items-center gap-4 border-b p-3 text-sm font-medium text-muted-foreground bg-background rounded-t-lg sticky top-0 z-10 min-w-fit"
      style={{ gridTemplateColumns: TAG_COLS }}
    >
      <div role="columnheader">{t("tags.name")}</div>
      <div role="columnheader">{t("tags.slug")}</div>
      <div role="columnheader" className="text-right">{t("tags.products")}</div>
      <div role="columnheader" className="text-right pr-2.5">{t("tags.actions")}</div>
    </div>
  );
}

/**
 * Full tags surface placeholder: the search row above the table plus the table,
 * matching <AdminTagsPage>'s `flex flex-col gap-4` wrapper. The rows fill the
 * table: how many there are is the data's, and a list that turns out shorter
 * only loses rows at the bottom - never a row the eye was reading.
 */
export function TagTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  const t = useTranslations();
  return (
    <div className="flex flex-col gap-4 flex-1 min-h-0">
      <SkeletonSearchCount count={t("tags.listCount", { count: 20 })} />
      <TableScroll>
        <TagTableHeader />
        {Array.from({ length: rows }, (_, i) => (
          <TagSkeletonRow key={i} />
        ))}
      </TableScroll>
    </div>
  );
}
