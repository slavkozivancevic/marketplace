import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Link, getPathname } from "@/i18n/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { PriceMarketFormSkeleton } from "@/features/priceMarkets/components/PriceMarketFormSkeleton";

export default async function NewPriceMarketLoading() {
  const tCrumbs = await getTranslations("breadcrumbs");
  const locale = await getLocale();
  const t = await getTranslations();
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 px-6 pt-2 sticky-header-bg">
        {/* admin / price markets / new */}
        {/* The trail is static copy, so it is the real one: bars of guessed
            widths put every chevron in the wrong place and never wrapped. */}
        <Breadcrumbs
          items={[
            { name: tCrumbs("admin"), href: getPathname({ href: "/admin", locale }) },
            { name: tCrumbs("adminPriceMarkets"), href: getPathname({ href: "/admin/price-markets", locale }) },
            { name: tCrumbs("newPriceMarket"), href: getPathname({ href: "/admin/price-markets", locale }) },
          ]}
          seo={false}
        />
        <PageHeader title={t("admin.createPriceMarket")} description={t("admin.createPriceMarketDesc")}>
          <Button asChild variant="outline">
            <Link href="/admin/price-markets">{t("admin.backToPriceMarkets")}</Link>
          </Button>
        </PageHeader>
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-6">
        <PriceMarketFormSkeleton />
      </div>
    </div>
  );
}
