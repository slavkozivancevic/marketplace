import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { Skeleton, SKELETON_FILL_ROWS, SkeletonSortTrigger } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Audit log table layout + loading state. `AuditLogView.tsx` imports the
 * template from here so a `loading.tsx` can render the same table without
 * pulling the interactive view into its chunk.
 *
 * 6 columns: date, time, actor, action, entity, details.
 */
export const AUDIT_COLS =
  "grid grid-cols-[100px_80px_minmax(160px,1.2fr)_minmax(230px,1.3fr)_minmax(150px,1fr)_minmax(180px,2fr)] gap-4";

/**
 * One placeholder row. The real row is `items-start px-3 py-2.5 text-sm` and
 * its tallest cell is the action <Badge> (h-5), so a single-line row is
 * 10 + 20 + 10 = 40px. `items-start` matters: the details column can wrap to
 * several lines and the other cells must stay pinned to the top.
 */
export function AuditSkeletonRow() {
  return (
    <div role="row" className={cn(AUDIT_COLS, "items-start border-b px-3 py-2.5 min-w-fit")}>
      {/* Date/time cells are `text-xs`, so their bars sit in a 16px line box. */}
      <div className="flex h-4 items-center">
        <Skeleton className="h-3 w-20" />
      </div>
      <div className="flex h-4 items-center">
        <Skeleton className="h-3 w-14" />
      </div>
      <div className="flex h-5 items-center">
        <Skeleton className="h-3.5 w-36" />
      </div>
      <Skeleton className="h-5 w-32 rounded-4xl" />
      <div className="flex h-5 items-center">
        <Skeleton className="h-3 w-24" />
      </div>
      <div className="flex h-5 items-center">
        <Skeleton className="h-3 w-40" />
      </div>
    </div>
  );
}

/**
 * The table's header row - the real one, also rendered by <AuditLogView>, so
 * the loading table's header IS the loaded one. It is `items-center p-3`
 * where the rows are `items-start px-3 py-2.5`.
 */
export function AuditTableHeader() {
  const t = useTranslations("admin.audit");
  return (
    <div
      role="row"
      className={cn(
        AUDIT_COLS,
        "items-center border-b p-3 text-sm font-medium text-muted-foreground shrink-0 bg-background rounded-t-lg sticky top-0 z-10 min-w-fit",
      )}
    >
      <div role="columnheader">{t("colDate")}</div>
      <div role="columnheader">{t("colTime")}</div>
      <div role="columnheader">{t("colActor")}</div>
      <div role="columnheader">{t("colAction")}</div>
      <div role="columnheader">{t("colEntity")}</div>
      <div role="columnheader">{t("colDetails")}</div>
    </div>
  );
}

/**
 * <AuditLogView>'s filter row while it loads: the search, the two selects on
 * "All", the sort on its default and the two date pickers - each the real
 * control's box around its real label, so the row is as wide and wraps where
 * the loaded one does.
 */
export function AuditFiltersSkeleton() {
  const t = useTranslations("admin.audit");
  const tSearch = useTranslations("search");
  return (
    <div className="flex flex-wrap items-center gap-3 mb-4">
      <div className="relative flex-1 min-w-40 max-w-sm">
        <Skeleton className="h-8 w-full rounded-lg" />
      </div>
      {/* The triggers' `h-9` loses to the select's own `data-[size=default]:h-8`. */}
      <SkeletonSortTrigger
        label={t("allActions")}
        noIcon
        className="min-w-0 max-w-[45vw] justify-between sm:max-w-none sm:min-w-44"
      />
      <SkeletonSortTrigger
        label={t("allEntities")}
        noIcon
        className="min-w-0 max-w-[45vw] justify-between sm:max-w-none sm:min-w-40"
      />
      <SkeletonSortTrigger
        label={`${t("colTime")}: ${tSearch("newestFirst")}`}
        className="max-w-[45vw] sm:max-w-none"
      />
      {/* <DatePicker>'s trigger: h-9, a 16px calendar icon, the placeholder. */}
      {[t("dateFrom"), t("dateTo")].map((label) => (
        <div
          key={label}
          className="flex h-9 w-32 items-center gap-2 rounded-lg bg-muted px-3 text-sm animate-pulse sm:w-40"
        >
          <span className="size-4 shrink-0" />
          <span className="flex-1 truncate text-transparent select-none">{label}</span>
        </div>
      ))}
    </div>
  );
}

/** Full audit table placeholder, header included. The rows fill the table. */
export function AuditTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  return (
    <TableScroll>
      <AuditTableHeader />
      {Array.from({ length: rows }, (_, i) => (
        <AuditSkeletonRow key={i} />
      ))}
    </TableScroll>
  );
}
