"use client";

import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { PageHeader } from "@/components/PageHeader";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { SkeletonButton, SkeletonPageHeader, SkeletonTrail } from "@/components/ui/skeleton";
import { productHeaderHint } from "@/features/products/productPageHint";

/**
 * The storefront product page's header while it loads. When the card that was
 * clicked recorded the product (`productHeaderHint`), it is the loaded header:
 * the trail ending in the title, the title, the short description and the
 * "Back to products" button at its real width. Opened any other way (a hard
 * load, a shared link) the title and description are placeholders.
 */
export function ProductPageLoadingHeader() {
  const params = useParams<{ slug?: string }>();
  const locale = useLocale() as (typeof routing.locales)[number];
  const t = useTranslations("products");
  const tCrumbs = useTranslations("breadcrumbs");
  const header = productHeaderHint(params?.slug);
  const back = <SkeletonButton label={t("backToProducts")} />;

  return (
    <div className="shrink-0 px-6 pt-2 sticky-header-bg">
      {header ? (
        <>
          <Breadcrumbs
            items={[
              { name: tCrumbs("home"), href: getPathname({ href: "/", locale }) },
              { name: tCrumbs("products"), href: getPathname({ href: "/products", locale }) },
              { name: header.title, href: "" },
            ]}
            seo={false}
          />
          <PageHeader title={header.title} description={header.shortDescription ?? undefined}>
            {back}
          </PageHeader>
        </>
      ) : (
        <>
          <SkeletonTrail items={[tCrumbs("home"), tCrumbs("products"), { pending: tCrumbs("productDetails") }]} />
          <SkeletonPageHeader
            titleWidth="w-64"
            descriptionWidth="w-[36rem] max-w-full"
            descriptionLinesOnPhone={2}
            actions={back}
          />
        </>
      )}
    </div>
  );
}
