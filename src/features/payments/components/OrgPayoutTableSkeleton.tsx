import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Skeleton, SKELETON_FILL_ROWS } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Payout table layout + loading state.
 *
 * Status is 400px (not 180px) because it can hold up to three pills on one
 * line - refund state + COD-debt marker + paid/pending/failed. The old
 * hand-copied skeleton in `ui/skeleton.tsx` still had the retired 180px value,
 * which shortened the placeholder row inside this horizontally scrolling table
 * and put the status bar in the wrong place. `OrgPayoutTableRow.tsx` now
 * imports the template from here.
 */
export const PAYOUT_COL =
  "grid-cols-[minmax(120px,1fr)_120px_90px_150px_400px]";

/**
 * One placeholder row. `h-14` matches OrgPayoutTableRow's FIXED height - rows
 * stay even whether or not a payout shows its second refund/COD line - and the
 * real row uses `px-3` (not `p-3`) because of that fixed height. The status is
 * the usual one - "Paid" - its real label drawn transparent, so the pill is
 * its loaded width; refund and COD pills beside it are the payout's data.
 */
export function OrgPayoutSkeletonRow() {
  const t = useTranslations("payouts");
  return (
    <div
      role="row"
      className={cn("grid items-center gap-4 border-b h-14 px-3 min-w-fit", PAYOUT_COL)}
    >
      {/* Order id is `font-mono text-xs`: a 16px line. */}
      <div className="flex h-4 items-center">
        <Skeleton className="h-3 w-16" />
      </div>
      <div className="flex h-5 items-center">
        <Skeleton className="h-3.5 w-20" />
      </div>
      <div className="flex h-5 items-center">
        <Skeleton className="h-3.5 w-14" />
      </div>
      <div className="flex h-5 items-center justify-end">
        <Skeleton className="h-3.5 w-20" />
      </div>
      <div className="flex items-center justify-center gap-1.5">
        <Badge className="animate-pulse bg-muted text-transparent">{t("paid")}</Badge>
      </div>
    </div>
  );
}

/**
 * The table's header row - the real one, also rendered by <OrgPayoutsList>,
 * so the loading table's header IS the loaded one.
 */
export function OrgPayoutTableHeader() {
  const t = useTranslations("payouts");
  return (
    <div
      role="row"
      className={cn(
        "grid items-center gap-4 border-b p-3 text-sm font-medium text-muted-foreground shrink-0 bg-background rounded-t-lg sticky top-0 z-10 min-w-fit",
        PAYOUT_COL,
      )}
    >
      <div role="columnheader">{t("orderShort")}</div>
      <div role="columnheader">{t("date")}</div>
      <div role="columnheader">{t("time")}</div>
      <div role="columnheader" className="text-right">{t("amount")}</div>
      <div role="columnheader" className="text-center">{t("status")}</div>
    </div>
  );
}

/** Full payouts table placeholder, its rows filling the table (see SKELETON_FILL_ROWS). */
export function OrgPayoutTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  return (
    <TableScroll>
      <OrgPayoutTableHeader />
      {Array.from({ length: rows }, (_, i) => (
        <OrgPayoutSkeletonRow key={i} />
      ))}
    </TableScroll>
  );
}
