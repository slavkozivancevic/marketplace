"use client";

import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { getPathname, Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { PageHeader } from "@/components/PageHeader";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Button } from "@/components/ui/button";
import { SkeletonPageHeader, SkeletonTrail } from "@/components/ui/skeleton";
import { productDetailsHint, productTitleHint } from "@/features/products/productDetailsHint";
import { getProductTitle } from "@/features/products/utils/translations";
import type { PricingScope } from "./PriceRulesScreens";

type Locale = (typeof routing.locales)[number];

const PATHS = {
  admin: { product: "/admin/products/[id]", list: "/admin/products/[id]/pricing" },
  dashboard: { product: "/dashboard/my-products/[id]", list: "/dashboard/my-products/[id]/pricing" },
} as const;

/**
 * The header of the price-rules list and the price-rule form while they load,
 * as <PriceRulesScreen> and <PriceRuleFormScreen> draw it. The product's title
 * (a crumb, and the description) comes from the page that linked here -
 * `knownTitle` (the list's handed-over view) or the recorded title hint;
 * without one it is a placeholder. The id is in the URL, so the back button is
 * the real link.
 */
export function PricingLoadingHeader({
  scope,
  page,
  knownTitle,
  actions,
}: {
  scope: PricingScope;
  page: "list" | "create" | "edit";
  knownTitle?: string;
  /** The list's extra actions ("Add rule"), drawn after the back button. */
  actions?: React.ReactNode;
}) {
  const t = useTranslations("priceRules");
  const tCrumbs = useTranslations("breadcrumbs");
  const locale = useLocale() as Locale;
  const params = useParams<{ id?: string }>();
  const id = params?.id ?? "";
  const hinted = productDetailsHint(id);
  const title = knownTitle ?? (hinted ? getProductTitle(hinted, locale) : productTitleHint(id));
  const p = PATHS[scope];

  const root =
    scope === "dashboard"
      ? [
          { name: tCrumbs("dashboard"), href: getPathname({ href: "/dashboard", locale }) },
          { name: tCrumbs("myProducts"), href: getPathname({ href: "/dashboard/my-products", locale }) },
        ]
      : [
          { name: tCrumbs("admin"), href: getPathname({ href: "/admin", locale }) },
          { name: tCrumbs("adminProducts"), href: getPathname({ href: "/admin/products", locale }) },
        ];
  const here = page === "edit" ? [tCrumbs("editPriceRule")] : page === "create" ? [tCrumbs("newPriceRule")] : [];
  const heading = page === "edit" ? t("editTitle") : page === "create" ? t("newTitle") : t("title");
  const description = title ? (page === "list" ? t("description", { title }) : title) : undefined;

  const back =
    page === "list" ? (
      <Button asChild variant="outline">
        <Link href={{ pathname: p.product, params: { id } }}>{t("backToProduct")}</Link>
      </Button>
    ) : (
      <Button asChild variant="outline">
        <Link href={{ pathname: p.list, params: { id } }}>{t("backToRules")}</Link>
      </Button>
    );

  return (
    <div className="shrink-0 px-6 pt-2 sticky-header-bg">
      {title ? (
        <Breadcrumbs
          items={[
            ...root,
            { name: title, href: getPathname({ href: { pathname: p.product, params: { id } }, locale }) },
            { name: tCrumbs("priceRules"), href: getPathname({ href: { pathname: p.list, params: { id } }, locale }) },
            // The last crumb is plain text (BreadcrumbNav), so its href is unused.
            ...here.map((name) => ({ name, href: "" })),
          ]}
          seo={false}
        />
      ) : (
        <SkeletonTrail items={[...root.map((c) => c.name), { pending: tCrumbs("productDetails") }, tCrumbs("priceRules"), ...here]} />
      )}
      {description ? (
        <PageHeader title={heading} description={description}>
          {back}
          {actions}
        </PageHeader>
      ) : (
        <SkeletonPageHeader
          title={heading}
          descriptionWidth={page === "list" ? "w-80 max-w-full" : "w-32"}
          actions={
            <>
              {back}
              {actions}
            </>
          }
        />
      )}
    </div>
  );
}
