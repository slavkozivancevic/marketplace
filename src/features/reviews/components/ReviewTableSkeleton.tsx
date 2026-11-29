import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { Skeleton, SKELETON_FILL_ROWS } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Review moderation table layout + loading state. `ReviewsView.tsx` imports the
 * template from here so a `loading.tsx` can render the same table without
 * pulling the interactive view into its chunk.
 *
 * 7 columns: product, author, rating, comment, status, date, actions.
 */
export const REVIEW_COLS =
  "grid grid-cols-[minmax(140px,1.3fr)_minmax(110px,1fr)_110px_minmax(180px,2fr)_110px_140px_110px] items-center gap-4";

/**
 * One placeholder row. The real row is `px-3 py-2.5`; its tallest cell is the
 * actions group - two `size="icon"` buttons (h-8) - so a row is 52px.
 */
export function ReviewSkeletonRow() {
  return (
    <div role="row" className={cn(REVIEW_COLS, "border-b px-3 py-2.5 min-w-fit")}>
      <Skeleton className="h-3.5 w-32" />
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="h-3.5 w-20" />
      <Skeleton className="h-3.5 w-40" />
      <Skeleton className="h-5 w-16 rounded-4xl mx-auto" />
      <Skeleton className="h-3.5 w-20" />
      <div className="flex items-center justify-end gap-1">
        <Skeleton className="h-8 w-8 rounded-lg" />
        <Skeleton className="h-8 w-8 rounded-lg" />
      </div>
    </div>
  );
}

/** Full reviews table placeholder, header included. The rows fill the table. */
export function ReviewTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  return (
    <TableScroll>
      <ReviewTableHeader />
      {Array.from({ length: rows }, (_, i) => (
        <ReviewSkeletonRow key={i} />
      ))}
    </TableScroll>
  );
}

/**
 * The table's header row - the real one, also rendered by <ReviewsView>, so
 * the loading table's header IS the loaded one. It is `p-3` where the rows
 * are `px-3 py-2.5` - they really do differ.
 */
export function ReviewTableHeader() {
  const t = useTranslations("admin.reviews");
  return (
    <div role="row" className={cn(REVIEW_COLS, "border-b p-3 text-sm font-medium text-muted-foreground shrink-0 bg-background rounded-t-lg sticky top-0 z-10 min-w-fit")}>
      <div role="columnheader">{t("colProduct")}</div>
      <div role="columnheader">{t("colAuthor")}</div>
      <div role="columnheader">{t("colRating")}</div>
      <div role="columnheader">{t("colComment")}</div>
      <div role="columnheader" className="text-center">{t("colStatus")}</div>
      <div role="columnheader">{t("colDate")}</div>
      <div role="columnheader" className="text-right pr-2">{t("colActions")}</div>
    </div>
  );
}
