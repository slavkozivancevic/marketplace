import type { ReactNode } from "react";
import {
  SkeletonActiveFiltersSpacer,
  SkeletonFilterSidebar,
  SkeletonSearchToolbar,
} from "@/components/ui/skeleton";

/**
 * The shared body layout of every filterable list page - admin products,
 * my-products, buyer orders, org orders, payouts. All of them render exactly:
 *
 *   <div className="flex gap-6 flex-1 min-h-0">
 *     <FilterSidebar />
 *     <div className="flex-1 min-w-0 flex flex-col gap-4 min-h-0">
 *       <SearchToolbar />
 *       <ActiveFilters wrapper />   // collapsed to 0fr until a filter is set
 *       <List />
 *     </div>
 *   </div>
 *
 * Reproducing it in one place keeps every `loading.tsx` on the same geometry -
 * in particular the collapsed ActiveFilters box, which is invisible but still
 * eats a 16px flex gap, and is easy to forget when hand-writing a placeholder.
 *
 * Note the sidebar's option counts are a best guess: they come from live facet
 * data (which brands still have products, how many org members exist). That is
 * harmless - the sidebar is its own `overflow-y-auto` column, so being a row
 * out never moves the table next to it.
 */
export function FilterListPageSkeleton({
  groups,
  labels,
  options,
  more,
  sortLabel,
  children,
}: {
  /** Filter groups in page order - see <SkeletonFilterSidebar>. */
  groups: (number | "range")[];
  /** Each group's real label - see <SkeletonFilterSidebar>. */
  labels?: (string | undefined)[];
  /** A fixed option set's labels per group - see <SkeletonFilterSidebar>. */
  options?: (string[] | undefined)[];
  /** Each group's "See N more" count - see <SkeletonFilterSidebar>. */
  more?: (number | undefined)[];
  /**
   * The sort label the page opens with ("Date added: Newest first"), so the
   * sort placeholder is exactly as wide as the loaded control.
   */
  sortLabel?: string;
  /** The table (or grid) placeholder for this page. */
  children: ReactNode;
}) {
  return (
    <div className="flex gap-6 flex-1 min-h-0">
      <SkeletonFilterSidebar groups={groups} labels={labels} options={options} more={more} />
      <div className="flex-1 min-w-0 flex flex-col gap-4 min-h-0">
        {/* These pages use <SearchToolbar>, not the storefront's bar. */}
        <SkeletonSearchToolbar variant="list" sortLabel={sortLabel} />
        <SkeletonActiveFiltersSpacer />
        {children}
      </div>
    </div>
  );
}
