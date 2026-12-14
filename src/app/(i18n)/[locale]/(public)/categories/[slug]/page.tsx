import type { Metadata } from "next";
import { cacheTag } from "next/cache";
import { cookies } from "next/headers";
import { notFound, permanentRedirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { VALID_CURRENCIES } from "@/lib/currency-config";

import { prisma } from "@/core/db/prisma";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { getCategoryName } from "@/features/categories/utils/translations";
import { CacheTags } from "@/lib/cache/tags";
import { anyLocaleSlug } from "@/lib/i18n/anyLocaleSlug";
import { absoluteUrl } from "@/lib/seo/jsonLd";
import { Footer } from "@/components/layout/footer";
import { PublicProductsPage } from "@/features/products/components/PublicProductsPage";
import { PublishLocalePaths, type LocalePaths } from "@/i18n/LocalePathsContext";
import type { Locale } from "@/i18n/config";
import { getQueryClient } from "@/lib/query/getQueryClient";
import { getAllBrands } from "@/features/brands/db/brands";
import { getAllTags } from "@/features/tags/db/tags";
import {
  getDescendantIds,
  getStorefrontCategoryTree,
} from "@/features/categories/db/categories";
import { getPublicProductsPage } from "@/features/products/db/publicProducts";
import { getViewerCountry } from "@/features/priceMarkets/db/viewer";
import { GRID_PAGE_SIZE } from "@/constants/queryConstants";
import {
  CategoryPageHeader,
  categoryHeaderProps,
} from "@/features/categories/components/CategoryPageHeader";
import { findCategoryBySlug } from "@/features/categories/utils/findBySlug";

// Matches a v4 UUID - used to redirect legacy `/categories/<uuid>` URLs to
// the locale-correct slug form.
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface CategoryPageProps {
  params: Promise<{ locale: string; slug: string }>;
}

/**
 * Looks up a category by slug WITHOUT requiring a locale match. The
 * `CategoryTranslation` table is unique on `(locale, slug)`, but a
 * visitor on `/sr/kategorije/<en-slug>` (typed URL, stale share link,
 * cross-language crawler) should land on the category page, not a 404.
 * The page layer then redirects to the locale-correct canonical URL or
 * falls back to the default-locale translation.
 *
 * The URL's own locale is tried first, like the product page: a slug is
 * unique per locale only, so another category may hold the same string in
 * another locale, and the visitor on `/sr/...` means the `sr` one.
 */
async function fetchCategoryBySlugAnyLocale(locale: string, slug: string) {
  "use cache";
  cacheTag(CacheTags.categories.all());

  const translationRow =
    (await prisma.categoryTranslation.findUnique({
      where: { locale_slug: { locale, slug } },
      select: { categoryId: true },
    })) ??
    (await prisma.categoryTranslation.findFirst({
      where: anyLocaleSlug(slug),
      select: { categoryId: true },
    }));
  if (!translationRow) return null;

  cacheTag(CacheTags.categories.byId(translationRow.categoryId));

  return prisma.category.findUnique({
    where: { id: translationRow.categoryId },
    include: {
      translations: true,
      parent: { select: { id: true, translations: true } },
    },
  });
}

/**
 * Picks the first published product image under this category branch to
 * use as the OG share thumbnail. Runs as its own cached fetch keyed on
 * the category id so the parent metadata function stays cache-eligible.
 */
async function fetchCategoryShareImage(categoryId: string) {
  "use cache";
  cacheTag(CacheTags.categories.byId(categoryId));
  cacheTag(CacheTags.products.publicAll());
  const product = await prisma.product.findFirst({
    where: {
      status: "PUBLISHED",
      deletedAt: null,
      categories: { some: { categoryId } },
    },
    orderBy: [
      { featuredAt: { sort: "desc", nulls: "last" } },
      { createdAt: "desc" },
    ],
    select: {
      media: {
        take: 1,
        orderBy: { order: "asc" },
        where: { mediaType: "IMAGE" },
        select: { url: true },
      },
    },
  });
  return product?.media[0]?.url ?? null;
}

async function fetchBrands() {
  "use cache";
  cacheTag(CacheTags.brands.all());
  return getAllBrands();
}

/**
 * The browsable tree, with THIS category kept in it even if it is empty.
 *
 * Two things depend on that. The department selector would otherwise claim the
 * visitor is browsing everything while the URL says otherwise, and
 * `getDescendantIds` below resolves this page's product filter out of the same
 * tree - a pruned node would widen an empty category into the whole catalogue.
 */
async function fetchCategoryTree(keepSlug: string) {
  "use cache";
  cacheTag(CacheTags.categories.all());
  // The tree now hides categories with nothing to buy in them, so a catalogue
  // change can add or remove an entry - see getStorefrontCategoryTree.
  cacheTag(CacheTags.products.publicAll());
  return getStorefrontCategoryTree({ keepSlug });
}

async function fetchTags() {
  "use cache";
  cacheTag(CacheTags.tags.all());
  return getAllTags();
}

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const category = await fetchCategoryBySlugAnyLocale(locale, slug);
  if (!category) return {};

  const localT =
    category.translations.find((tr) => tr.locale === locale) ??
    category.translations.find((tr) => tr.locale === routing.defaultLocale);
  // Name goes through `getCategoryName`, not `localT.name`: this locale can
  // HAVE a translation row whose name was left blank (the row is kept alive
  // by its slug/description), and reading the row directly would title the
  // page with an empty string instead of falling back to English.
  const categoryName = getCategoryName(category, locale);

  const languages: Record<string, string> = {};
  for (const tr of category.translations) {
    languages[tr.locale] = absoluteUrl(
      getPathname({
        href: { pathname: "/categories/[slug]", params: { slug: tr.slug } },
        locale: tr.locale as (typeof routing.locales)[number],
      }),
    );
  }
  // x-default points crawlers at the default-locale URL when no language fits.
  languages["x-default"] = languages[routing.defaultLocale] ?? languages[locale];

  const ogImage = category.imageUrl ?? (await fetchCategoryShareImage(category.id));

  // Most categories have no curated description; fall back to a templated one
  // so the SERP snippet and social cards aren't blank.
  const t = await getTranslations({ locale, namespace: "categories" });
  const description =
    localT?.description ??
    (categoryName ? t("metaDescriptionFallback", { name: categoryName }) : undefined);

  return {
    title: categoryName,
    description,
    alternates: {
      canonical: languages[locale] ?? languages[routing.defaultLocale],
      languages,
    },
    openGraph: {
      title: categoryName,
      description,
      locale,
      type: "website",
      images: ogImage ? [{ url: ogImage, alt: categoryName }] : undefined,
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title: categoryName,
      description,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

export default async function CategoryDetailPage({ params }: CategoryPageProps) {
  const { slug } = await params;
  const locale = await getLocale();

  if (UUID_RE.test(slug)) {
    const slugRow = await prisma.categoryTranslation.findFirst({
      where: { categoryId: slug, locale },
      select: { slug: true },
    });
    const fallback =
      slugRow ??
      (await prisma.categoryTranslation.findFirst({
        where: { categoryId: slug, locale: routing.defaultLocale },
        select: { slug: true },
      }));
    if (fallback) {
      permanentRedirect(
        getPathname({
          href: { pathname: "/categories/[slug]", params: { slug: fallback.slug } },
          locale,
        }),
      );
    }
    notFound();
  }

  const category = await fetchCategoryBySlugAnyLocale(locale, slug);
  if (!category) notFound();

  const localTranslation = category.translations.find((tr) => tr.locale === locale);
  if (localTranslation && localTranslation.slug !== slug) {
    permanentRedirect(
      getPathname({
        href: { pathname: "/categories/[slug]", params: { slug: localTranslation.slug } },
        locale,
      }),
    );
  }

  const localT =
    localTranslation ??
    category.translations.find((tr) => tr.locale === routing.defaultLocale) ??
    category.translations[0];
  const t = await getTranslations("categories");
  const tCrumbs = await getTranslations("breadcrumbs");

  const localePaths: LocalePaths = {};
  for (const tr of category.translations) {
    localePaths[tr.locale as Locale] = getPathname({
      href: { pathname: "/categories/[slug]", params: { slug: tr.slug } },
      locale: tr.locale as (typeof routing.locales)[number],
    });
  }

  // Prefetch the first page so server-rendered HTML already contains
  // products (SEO + perceived speed). Locked dept pins the category
  // branch in the catalog grid; the API resolves the slug to the same
  // descendant ID set we'd compute manually for the closure walk.
  const [queryClient, brands, categoryTree, tags] = await Promise.all([
    Promise.resolve(getQueryClient()),
    fetchBrands(),
    fetchCategoryTree(localT?.slug ?? slug),
    fetchTags(),
  ]);

  const deptSlug = localT?.slug ?? slug;
  const deptCategoryIds = getDescendantIds(categoryTree, deptSlug);

  const lockedFilters = {
    search: "",
    sortBy: "createdAt" as const,
    sortOrder: "desc" as const,
    minPrice: null,
    maxPrice: null,
    onSale: null,
    bestseller: null,
    isDigital: null,
    minWarranty: null,
    origin: [] as string[],
    brandId: [] as string[],
    tagId: [] as string[],
    minRating: null,
    dept: deptSlug,
    attrs: "",
  };

  // Currency must be in the key so the SSR prefetch matches the client grid's
  // query key (which includes it) - otherwise hydration seeds a different cache
  // entry and the list stays stale until a full reload.
  const rawCurrency = (await cookies()).get("NEXT_CURRENCY")?.value;
  const currency = VALID_CURRENCIES.includes(rawCurrency as never)
    ? rawCurrency!
    : "usd";

  await queryClient.prefetchInfiniteQuery({
    // The viewer's country too: "on sale" is per market (see marketSaleExclusions).
    queryKey: ["products", "public", lockedFilters, currency, locale, await getViewerCountry()],
    queryFn: () =>
      getPublicProductsPage({
        take: GRID_PAGE_SIZE,
        searchLocale: locale,
        sortBy: lockedFilters.sortBy,
        sortOrder: lockedFilters.sortOrder,
        categoryId: deptCategoryIds.length ? deptCategoryIds : undefined,
      }),
    initialPageParam: undefined as string | undefined,
  });

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <PublishLocalePaths paths={localePaths} />

      <CategoryPageHeader
        {...categoryHeaderProps({
          category: {
            translations: category.translations,
            // The chips come from the storefront tree, not the row's own
            // children: that tree is what the mega menu and this page's
            // loading state draw, it is in the admin's order and it drops
            // subcategories with nothing to buy.
            children: findCategoryBySlug(categoryTree, deptSlug)?.node.children ?? [],
          },
          parent: category.parent,
          slug,
          locale: locale as Locale,
          labels: { home: tCrumbs("home"), products: tCrumbs("products"), back: t("publicBackToShop") },
        })}
      />

      {/* Identical to /products - same grid, sidebar and department selector -
          only pre-scoped to this category. The dept selector stays usable so
          visitors can jump to another department from here. */}
      <div className="flex-1 flex flex-col min-h-0">
        <HydrationBoundary state={dehydrate(queryClient)}>
          <PublicProductsPage
            brands={brands}
            categoryTree={categoryTree}
            tags={tags}
            footer={<Footer />}
            currentDept={deptSlug}
          />
        </HydrationBoundary>
      </div>
    </div>
  );
}
