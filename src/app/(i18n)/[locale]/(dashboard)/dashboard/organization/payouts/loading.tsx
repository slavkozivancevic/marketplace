import { getLocale, getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import { PageHeader } from "@/components/PageHeader";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton, SkeletonCopy } from "@/components/ui/skeleton";
import { FilterListPageSkeleton } from "@/components/search/FilterListPageSkeleton";
import { OrgPayoutTableSkeleton } from "@/features/payments/components/OrgPayoutTableSkeleton";
import { HandedCodBalanceAlert } from "@/features/payments/components/HandedCodBalanceAlert";

/**
 * This is the slowest route in the dashboard: `syncConnectStatus()` is a live
 * Stripe round-trip that runs before anything renders, so without a fallback
 * the previous page stays on screen for the whole call.
 *
 * Two things this placeholder cannot know, both deliberate:
 *  - Whether the org is verified. Unverified orgs get a short Alert instead of
 *    this whole layout; they are the rare case and they reach the page once.
 *  - Whether <ConnectPayouts> renders collapsed. It starts OPEN while onboarding
 *    is incomplete and collapsed once payouts are fully enabled, so the card is
 *    modelled at its collapsed height - the steady state for a seller who
 *    actually visits this page repeatedly.
 *
 * Filter groups match OrgPayoutsPage: status (3) and refund state (3).
 */
export default async function OrgPayoutsLoading() {
  const t = await getTranslations("payouts");
  const tCrumbs = await getTranslations("breadcrumbs");
  const tSearch = await getTranslations("search");
  const locale = await getLocale();
  const breadcrumbItems = [
    { name: tCrumbs("dashboard"), href: getPathname({ href: "/dashboard", locale }) },
    { name: t("pageTitle"), href: getPathname({ href: "/dashboard/organization/payouts", locale }) },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 px-6 pt-2 sticky-header-bg">
        <Breadcrumbs items={breadcrumbItems} seo={false} />
        <PageHeader title={t("pageTitle")} description={t("pageDescription")} />
      </div>

      <div className="flex-1 flex flex-col min-h-0 px-6 pb-6 gap-5">
        {/* <ConnectPayouts>, collapsed: its own <Card className="gap-0">, whose
            header row is 28px tall (the h-7 collapse toggle, taller than the
            22px title and the h-5 status badge). */}
        <div className="shrink-0">
          <Card className="gap-0">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-0">
              <CardTitle className="text-base flex items-center gap-2 min-w-0">
                <Skeleton className="h-4 w-4 rounded shrink-0" />
                <span className="truncate">
                  <SkeletonCopy>{t("title")}</SkeletonCopy>
                </span>
              </CardTitle>
              <div className="flex items-center gap-1 shrink-0">
                {/* The steady state: payouts fully enabled - "Active" with its icon. */}
                <Badge className="gap-1 animate-pulse bg-muted text-transparent">
                  <span className="size-3" />
                  {t("statusActive")}
                </Badge>
                <Skeleton className="h-7 w-7 -mr-1.5 rounded-lg" />
              </div>
            </CardHeader>
          </Card>
        </div>

        <HandedCodBalanceAlert />

        <FilterListPageSkeleton
          groups={[3, 3]}
          labels={[t("status"), t("refund")]}
          options={[
            [t("paid"), t("pendingPayout"), t("failed")],
            [t("refunded"), t("partiallyRefunded"), t("notRefunded")],
          ]}
          sortLabel={`${t("date")}: ${tSearch("newestFirst")}`}>
          <OrgPayoutTableSkeleton />
        </FilterListPageSkeleton>
      </div>
    </div>
  );
}
