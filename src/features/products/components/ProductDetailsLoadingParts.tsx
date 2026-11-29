"use client";

import type { ReactNode } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { PageHeader } from "@/components/PageHeader";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/seo/Breadcrumbs";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { SkeletonButton } from "@/components/ui/skeleton";
import { productDetailsHint, productTitleHint } from "@/features/products/productDetailsHint";
import { getProductTitle } from "@/features/products/utils/translations";
import { ProductBasicInfoCard, type BasicInfoSource } from "./ProductBasicInfoCard";

type Locale = (typeof routing.locales)[number];

function useHintedProduct(): { id: string | undefined; product: BasicInfoSource | undefined } {
  const params = useParams<{ id?: string }>();
  return { id: params?.id, product: productDetailsHint(params?.id) };
}

/**
 * <ProductStatusActions>' buttons as placeholders - the same labels for the
 * same status, so the card header wraps exactly where the loaded one will.
 */
export function ProductStatusActionsPlaceholder({ status }: { status: BasicInfoSource["status"] }) {
  const t = useTranslations("products");
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {status === "DRAFT" && <SkeletonButton size="sm" label={t("publish")} />}
      {status === "PUBLISHED" && (
        <>
          <SkeletonButton size="sm" label={t("unpublish")} />
          <SkeletonButton size="sm" label={t("archive")} />
        </>
      )}
      {status === "ARCHIVED" && <SkeletonButton size="sm" label={t("restoreToDraft")} />}
      <SkeletonButton size="sm" label={t("deleteProduct")} />
    </div>
  );
}

/**
 * The detail page's "Basic information" card while it loads: the real card,
 * drawn from the list row that was clicked, or `children` (the generic
 * placeholder) when nothing recorded the product.
 */
export function HintedBasicInfo({
  showActions,
  children,
}: {
  showActions: boolean;
  children: ReactNode;
}) {
  const { product } = useHintedProduct();
  if (!product) return children;
  return (
    <ProductBasicInfoCard
      product={product}
      actions={showActions ? <ProductStatusActionsPlaceholder status={product.status} /> : null}
    />
  );
}

/**
 * The detail page's header while it loads. With the clicked row's product it
 * is the loaded header: the product's title as the heading and the last crumb.
 * Without one it is the page's generic title over the generic crumb - real
 * text, so the trail wraps like the loaded one on a phone.
 */
export function ProductDetailLoadingHeader({
  area,
  baseCrumbs,
  genericTitle,
  genericCrumb,
  description,
  children,
}: {
  area: "admin" | "dashboard";
  baseCrumbs: BreadcrumbItem[];
  genericTitle: string;
  genericCrumb: string;
  description: string;
  children?: ReactNode;
}) {
  const locale = useLocale() as Locale;
  const { id, product } = useHintedProduct();
  const title = product ? getProductTitle(product, locale) : "";
  const detailHref = id
    ? getPathname({
        href:
          area === "admin"
            ? { pathname: "/admin/products/[id]", params: { id } }
            : { pathname: "/dashboard/my-products/[id]", params: { id } },
        locale,
      })
    : "";

  return (
    <div className="shrink-0 px-6 pt-2 sticky-header-bg">
      <Breadcrumbs items={[...baseCrumbs, { name: title || genericCrumb, href: detailHref }]} seo={false} />
      <PageHeader title={product ? title : genericTitle} description={description}>
        {children}
      </PageHeader>
    </div>
  );
}

/**
 * The header of a product's edit or history page while it loads. A loading.tsx
 * gets no params, but this client part reads the id from the URL and the title
 * from the list row that recorded the product, so the trail, the heading and
 * the "Back to product" button are the loaded ones - with the generic crumb
 * and the title-less wording when nothing recorded the product.
 */
export function ProductSubpageLoadingHeader({
  area,
  page,
}: {
  area: "admin" | "dashboard";
  page: "edit" | "history";
}) {
  const t = useTranslations();
  const tCrumbs = useTranslations("breadcrumbs");
  const locale = useLocale() as Locale;
  const { id = "", product } = useHintedProduct();
  const title = (product ? getProductTitle(product, locale) : productTitleHint(id)) ?? "";
  const admin = area === "admin";
  const detail = admin
    ? ({ pathname: "/admin/products/[id]", params: { id } } as const)
    : ({ pathname: "/dashboard/my-products/[id]", params: { id } } as const);
  const self =
    page === "history"
      ? ({ pathname: "/admin/products/[id]/history", params: { id } } as const)
      : admin
        ? ({ pathname: "/admin/products/[id]/edit", params: { id } } as const)
        : ({ pathname: "/dashboard/my-products/[id]/edit", params: { id } } as const);
  const items: BreadcrumbItem[] = [
    admin
      ? { name: tCrumbs("admin"), href: getPathname({ href: "/admin", locale }) }
      : { name: tCrumbs("dashboard"), href: getPathname({ href: "/dashboard", locale }) },
    admin
      ? { name: tCrumbs("adminProducts"), href: getPathname({ href: "/admin/products", locale }) }
      : { name: tCrumbs("myProducts"), href: getPathname({ href: "/dashboard/my-products", locale }) },
    { name: title || tCrumbs("productDetails"), href: getPathname({ href: detail, locale }) },
    { name: tCrumbs(page === "history" ? "history" : "editProduct"), href: getPathname({ href: self, locale }) },
  ];
  const heading =
    page === "history"
      ? t("admin.productHistory")
      : admin
        ? title
          ? t("admin.editProduct", { title })
          : t("admin.editProductLoading")
        : t("myProducts.edit");
  const description =
    page === "history"
      ? title
        ? t("admin.productHistoryDesc", { title })
        : t("admin.loadingHistory")
      : admin
        ? t("admin.editProductDesc")
        : t("myProducts.editDesc");

  return (
    <div className="shrink-0 px-6 pt-2 sticky-header-bg">
      <Breadcrumbs items={items} seo={false} />
      <PageHeader title={heading} description={description}>
        <Button asChild variant="outline">
          <Link href={detail}>{admin ? t("admin.backToProduct") : t("myProducts.backToProduct")}</Link>
        </Button>
      </PageHeader>
    </div>
  );
}
