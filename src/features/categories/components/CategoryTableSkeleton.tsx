import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Skeleton, SKELETON_FILL_ROWS, SkeletonSearchCount } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Category table layout + loading state. `AdminCategoriesPage.tsx` imports the
 * template and the header from here so the two can never describe different
 * columns.
 *
 * 5 columns: name | slug | products | status | actions.
 */
export const CATEGORY_COLS = "minmax(200px,1fr) 140px 90px 70px 116px";

/**
 * One placeholder row, the real row's cells: a department (depth 0) is
 * `bg-muted/20` with the open-folder icon and a `font-semibold` name; a child
 * is indented 20px a level, then the chevron, the folder and a `text-sm` name.
 * The tallest cell is the icon-button group, so a row is 32 + `p-3` = 56px.
 */
export function CategorySkeletonRow({ depth = 0 }: { depth?: number }) {
  const isRoot = depth === 0;
  return (
    <div
      role="row"
      className={cn("grid items-center gap-3 border-b p-3 min-w-fit", isRoot && "bg-muted/20")}
      style={{ gridTemplateColumns: CATEGORY_COLS }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <div className="shrink-0" style={{ width: `${depth * 20}px` }} />
        {!isRoot && <Skeleton className="h-3.5 w-3.5 shrink-0" />}
        <Skeleton className="h-4 w-4 shrink-0" />
        {/* The name's line box: 24px semibold for a department, 20px text-sm below. */}
        <div className={cn("flex items-center", isRoot ? "h-6" : "h-5")}>
          <Skeleton className={cn(isRoot ? "h-4 w-28" : "h-3.5 w-36")} />
        </div>
      </div>
      {/* Slug is `font-mono text-xs`. */}
      <div className="flex h-4 items-center">
        <Skeleton className="h-3 w-24" />
      </div>
      {/* Products count is right-aligned `text-sm tabular-nums`. */}
      <div className="flex h-5 items-center justify-end">
        <Skeleton className="h-3.5 w-6" />
      </div>
      {/* Status is a centered <Badge>. */}
      <div className="flex justify-center">
        <Skeleton className="h-5 w-13 rounded-full" />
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
 * The table's header row - the real one, also rendered by
 * <AdminCategoriesPage>, so the loading table's header IS the loaded one.
 */
export function CategoryTableHeader() {
  const t = useTranslations("adminCategories");
  return (
    <div
      className="grid items-center gap-3 border-b p-3 text-xs font-medium text-muted-foreground bg-background sticky top-0 z-10 min-w-fit"
      style={{ gridTemplateColumns: CATEGORY_COLS }}
    >
      <div>{t("name")}</div>
      <div>{t("slug")}</div>
      <div className="text-right">{t("products")}</div>
      <div className="text-center">{t("status")}</div>
      {/* pr-2.5 (10px) matches the trash icon's visible right edge -
          36px icon Button with 16px glyph leaves 10px on each side. */}
      <div className="text-right pr-2.5">{t("actions")}</div>
    </div>
  );
}

/**
 * Full categories surface placeholder: the search row above the table plus the
 * table, matching <AdminCategoriesPage>'s `flex flex-col gap-4` wrapper.
 *
 * The rows read as the tree the list renders - a department, then its
 * subcategories - and fill the table (see SKELETON_FILL_ROWS).
 */
export function CategoryTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  const t = useTranslations("adminCategories");
  return (
    <div className="flex flex-col gap-4 flex-1 min-h-0">
      <SkeletonSearchCount count={`55 ${t("total")}`} />
      <TableScroll>
        <CategoryTableHeader />
        {Array.from({ length: rows }, (_, i) => (
          <CategorySkeletonRow key={i} depth={i % 7 === 0 ? 0 : 1} />
        ))}
      </TableScroll>
    </div>
  );
}
