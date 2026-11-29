import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Skeleton, SKELETON_FILL_ROWS, SkeletonSearchCount } from "@/components/ui/skeleton";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * Market table layout + loading state. `AdminPriceMarketsPage.tsx` imports the
 * template and the header from here so the two can never describe different
 * columns.
 *
 * 4 columns: name (with the default badge) | countries | rules | actions. No
 * status column: a market is never inactive. The actions column fits three
 * 32px icon buttons (edit, duplicate, delete), the same 116px as tags and
 * brands.
 */
export const PRICE_MARKET_COLS = "minmax(180px,1fr) minmax(160px,2fr) 80px 116px";

/**
 * One placeholder row. The list always opens on the default market (sorted
 * first), whose name carries the secondary "Default" <Badge> - drawn with its
 * real label, transparent, so it is its loaded width.
 */
export function PriceMarketSkeletonRow({ isDefault = false }: { isDefault?: boolean }) {
  const t = useTranslations("priceMarkets");
  return (
    <div
      role="row"
      className="grid items-center gap-4 border-b p-3 min-w-fit"
      style={{ gridTemplateColumns: PRICE_MARKET_COLS }}
    >
      <div className="flex min-w-0 items-center gap-2">
        {/* `font-medium` at the inherited 16px: a 24px line box. */}
        <div className="flex h-6 items-center">
          <Skeleton className="h-4 w-32" />
        </div>
        {isDefault && (
          <Badge variant="secondary" className="shrink-0 animate-pulse bg-muted text-transparent">
            {t("default")}
          </Badge>
        )}
      </div>
      <div className="flex h-5 items-center">
        <Skeleton className="h-3 w-44" />
      </div>
      <div className="flex h-5 items-center justify-end">
        <Skeleton className="h-3.5 w-6" />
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
 * <AdminPriceMarketsPage>, so the loading table's header IS the loaded one.
 */
export function PriceMarketTableHeader() {
  const t = useTranslations("priceMarkets");
  return (
    <div
      role="row"
      className="grid items-center gap-4 border-b p-3 text-sm font-medium text-muted-foreground bg-background rounded-t-lg sticky top-0 z-10 min-w-fit"
      style={{ gridTemplateColumns: PRICE_MARKET_COLS }}
    >
      <div role="columnheader">{t("name")}</div>
      <div role="columnheader">{t("countries")}</div>
      <div role="columnheader" className="text-right">{t("rules")}</div>
      <div role="columnheader" className="text-right pr-2.5">{t("actions")}</div>
    </div>
  );
}

/** Full surface placeholder: the search row plus the table, its rows filling it. */
export function PriceMarketTableSkeleton({ rows = SKELETON_FILL_ROWS }: { rows?: number }) {
  const t = useTranslations("priceMarkets");
  return (
    <div className="flex flex-col gap-4 flex-1 min-h-0">
      <SkeletonSearchCount count={t("count", { count: 6 })} />
      <TableScroll>
        <PriceMarketTableHeader />
        {Array.from({ length: rows }, (_, i) => (
          <PriceMarketSkeletonRow key={i} isDefault={i === 0} />
        ))}
      </TableScroll>
    </div>
  );
}
