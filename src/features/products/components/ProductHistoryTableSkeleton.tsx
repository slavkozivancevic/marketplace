import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Skeleton, SKELETON_FILL_ROWS, SkeletonButton } from "@/components/ui/skeleton";
import { TruncatedTooltip } from "@/components/TruncatedTooltip";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Product history table layout + loading state. As with the product table, the
 * grid template lives here and `ProductHistoryTable.tsx` imports it - the old
 * hand-copied duplicate in `ui/skeleton.tsx` had fallen a whole column behind
 * (the single `createdAt` column was split into date + time), so every cell
 * from `updatedBy` rightwards rendered under the wrong header.
 *
 * 10 columns: version, "current" badge, title, description, price, status,
 * updatedBy, date, time, rollback button.
 */
export const HISTORY_COLS =
  "grid-cols-[60px_64px_minmax(140px,1fr)_minmax(200px,2fr)_120px_100px_minmax(120px,1fr)_100px_80px_100px]";

/**
 * The table's header row - the real one, also rendered by
 * <ProductHistoryTable>, so the loading table's header IS the loaded one.
 */
export function HistoryTableHeader() {
  const t = useTranslations("products");
  return (
    <div
      role="row"
      className={`grid ${HISTORY_COLS} items-center gap-2 border-b p-3 text-sm font-medium text-muted-foreground shrink-0 bg-background rounded-t-lg sticky top-0 z-10 min-w-fit`}
    >
      <TruncatedTooltip content={t("historyVersion")}>
        <div role="columnheader" className="truncate">{t("historyVersion")}</div>
      </TruncatedTooltip>
      {/* "Current" badge column is centered (it's a badge cell), so the header
          placeholder badge - rendered invisible to keep header height aligned -
          is also centered. */}
      <div role="columnheader" className="flex justify-center">
        <Badge variant="outline" className="text-xs invisible">{t("historyCurrent")}</Badge>
      </div>
      <TruncatedTooltip content={t("historyTitle")}>
        <div role="columnheader" className="truncate">{t("historyTitle")}</div>
      </TruncatedTooltip>
      <TruncatedTooltip content={t("historyDescription")}>
        <div role="columnheader" className="truncate">{t("historyDescription")}</div>
      </TruncatedTooltip>
      <TruncatedTooltip content={t("historyPrice")}>
        <div role="columnheader" className="truncate text-right">{t("historyPrice")}</div>
      </TruncatedTooltip>
      <TruncatedTooltip content={t("historyStatus")}>
        <div role="columnheader" className="truncate text-center">{t("historyStatus")}</div>
      </TruncatedTooltip>
      <TruncatedTooltip content={t("historyUpdatedBy")}>
        <div role="columnheader" className="truncate">{t("historyUpdatedBy")}</div>
      </TruncatedTooltip>
      <TruncatedTooltip content={t("historyDate")}>
        <div role="columnheader" className="truncate">{t("historyDate")}</div>
      </TruncatedTooltip>
      <TruncatedTooltip content={t("historyTime")}>
        <div role="columnheader" className="truncate">{t("historyTime")}</div>
      </TruncatedTooltip>
      {/* Rollback is a labeled button (not an icon row) - keeping the column
          LEFT-aligned reads more naturally than right-anchoring a wide button. */}
      <TruncatedTooltip content={t("historyActions")}>
        <div role="columnheader" className="truncate">{t("historyActions")}</div>
      </TruncatedTooltip>
    </div>
  );
}

/**
 * Rows, cell for cell with <ProductHistoryTable>'s. The first is the current
 * version: its outline "current" badge shows and it has no rollback button, so
 * it is as tall as its 24px text line. Every older version keeps the badge
 * invisible and carries the `size="sm"` rollback button (h-7): 28 + `p-3`.
 * The rows fill the table (see SKELETON_FILL_ROWS).
 */
export function ProductHistoryTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  const t = useTranslations("products");
  return (
    <TableScroll>
      <HistoryTableHeader />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} role="row" className={cn("grid items-center gap-2 border-b p-3 min-w-fit", HISTORY_COLS)}>
          <Line className="w-6" />
          <div className="flex justify-center">
            <Badge
              variant="outline"
              className={cn("text-xs animate-pulse border-transparent bg-muted text-transparent", i > 0 && "invisible")}
            >
              {t("historyCurrent")}
            </Badge>
          </div>
          <Line className="w-28" />
          <Line className="w-full" />
          <Line className="w-14 ml-auto" />
          <div className="flex justify-center">
            <Badge className="animate-pulse bg-muted text-transparent">{t("published")}</Badge>
          </div>
          <Line className="w-24" />
          <Line className="w-20" />
          <Line className="w-14" />
          <div>{i > 0 && <SkeletonButton size="sm" label={t("historyRollback")} />}</div>
        </div>
      ))}
    </TableScroll>
  );
}

/** A cell's text: the inherited 16px body size, a 24px line box. */
function Line({ className }: { className?: string }) {
  return (
    <div className="flex h-6 items-center">
      <Skeleton className={cn("h-4", className)} />
    </div>
  );
}
