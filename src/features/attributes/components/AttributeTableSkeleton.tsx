import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Skeleton, SKELETON_FILL_ROWS, SkeletonCopy, SkeletonSearchCount } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Attribute table layout + loading state. `AdminAttributesPage.tsx` imports the
 * template and the header from here so the two can never describe different
 * columns.
 *
 * 5 columns: label | key | type | usage | actions.
 */
export const ATTRIBUTE_COLS = "minmax(140px,1fr) 130px 80px 90px 116px";

/**
 * One placeholder row, cell for cell with the real one. The type badge and the
 * usage line are the typical attribute's real copy (a single select used by a
 * few categories), drawn transparent, so they are their loaded widths. The
 * tallest element is the icon-button group (h-8): a row is 32 + `p-3` = 56px.
 */
export function AttributeSkeletonRow() {
  const t = useTranslations("adminAttributes");
  return (
    <div
      role="row"
      className="grid items-center gap-3 border-b p-3 min-w-fit"
      style={{ gridTemplateColumns: ATTRIBUTE_COLS }}
    >
      {/* Label is `font-medium` at the inherited 16px body size (a 24px line). */}
      <div className="flex h-6 items-center">
        <Skeleton className="h-4 w-28" />
      </div>
      {/* Key is `font-mono text-xs`. */}
      <div className="flex h-4 items-center">
        <Skeleton className="h-3 w-20" />
      </div>
      <div className="flex justify-center">
        <Badge variant="secondary" className="text-xs animate-pulse bg-muted text-transparent">
          {t("type_SELECT")}
        </Badge>
      </div>
      <div className="text-right text-sm tabular-nums">
        <SkeletonCopy>{t("usageSummary", { categories: 3, options: 6 })}</SkeletonCopy>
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
 * <AdminAttributesPage>, so the loading table's header IS the loaded one.
 */
export function AttributeTableHeader() {
  const t = useTranslations("adminAttributes");
  return (
    <div
      className="grid items-center gap-3 border-b p-3 text-xs font-medium text-muted-foreground bg-background sticky top-0 z-10 min-w-fit"
      style={{ gridTemplateColumns: ATTRIBUTE_COLS }}
    >
      <div>{t("label")}</div>
      <div>{t("key")}</div>
      <div className="text-center">{t("type")}</div>
      <div className="text-right">{t("usage")}</div>
      <div className="text-right pr-2.5">{t("actions")}</div>
    </div>
  );
}

/**
 * Full attributes surface placeholder: the search row above the table plus the
 * table, matching <AdminAttributesPage>'s `flex flex-col gap-4` wrapper. The
 * rows fill the table (see SKELETON_FILL_ROWS).
 */
export function AttributeTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  const t = useTranslations("adminAttributes");
  return (
    <div className="flex flex-col gap-4 flex-1 min-h-0">
      <SkeletonSearchCount count={`12 ${t("total")}`} />
      <TableScroll>
        <AttributeTableHeader />
        {Array.from({ length: rows }, (_, i) => (
          <AttributeSkeletonRow key={i} />
        ))}
      </TableScroll>
    </div>
  );
}
