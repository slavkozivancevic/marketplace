import { Suspense } from "react";
import type { Metadata } from "next";
import { cacheTag } from "next/cache";
import { notFound, permanentRedirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { safeAuth } from "@/lib/auth/safeAuth";

import { prisma } from "@/core/db/prisma";
import { ensurePricesCurrent } from "@/features/pricing/db/roll";
import { expireAtNextPriceChange } from "@/features/pricing/db/projection";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { CacheTags } from "@/lib/cache/tags";
import { anyLocaleSlug } from "@/lib/i18n/anyLocaleSlug";
import { SerializedPublicProduct } from "@/types/types";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { absoluteUrl, productJsonLd } from "@/lib/seo/jsonLd";
import { SEO_MERCHANT_POLICY } from "@/lib/seo/config";
import { DEFAULT_RETURN_WINDOW_DAYS } from "@/features/returns/returnWindow";
import type { SellerPolicy } from "@/features/organizations/components/SellerPromises";
import { parseMoney } from "@/lib/money";
import { PublishLocalePaths, type LocalePaths } from "@/i18n/LocalePathsContext";
import type { Locale } from "@/i18n/config";
import { ProductDetailLayout } from "@/features/products/components/ProductDetailLayout";
import { BackToCatalogLink } from "@/features/products/components/BackToCatalogLink";
import {
  publicProductInclude,
  serializePublicProduct,
} from "@/features/products/db/variantCompat";
import {
  getProductTitle,
  getProductShortDescription,
  getProductMetaTitle,
  getProductMetaDescription,
} from "@/features/products/utils/translations";
import { getBrandName } from "@/features/brands/utils/translations";
import { ProductReviewsSection } from "@/features/reviews/components/ProductReviewsSection";
import { RelatedProductsCarousel } from "@/features/products/components/RelatedProductsCarousel";
import {
  listItemInclude,
  serializeListItem,
  tagSellerTerms,
} from "@/features/products/db/publicProducts";
import type { SerializedProductListItem } from "@/types/types";
import { getFrequentlyBoughtTogether } from "@/features/interactions/db/interactions";
import { RecordProductView } from "@/features/interactions/components/RecordProductView";
import { RecentlyViewedCarousel } from "@/features/interactions/components/RecentlyViewedCarousel";
import { Footer } from "@/components/layout/footer";

// Matches a v4 UUID (the canonical product.id format). Used to detect
// legacy URLs where the [slug] segment is actually a product UUID and
// redirect them to the locale-correct slug URL.
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PublicProductPageProps {
  params: Promise<{ locale: string; slug: string }>;
}

/**
 * Per-product SEO metadata. Crucially this advertises ALL locale variants
 * via hreflang `alternates.languages` so Google can serve the matching
 * language to each visitor and avoid duplicate-content penalties between
 * the four URL forms (`/en/products/...`, `/sr/proizvodi/...`, etc.).
 *
 * The canonical URL is the current locale's URL - keeping each language's
 * URL as its own canonical is the Google-recommended pattern for
 * multilingual sites where every locale serves substantively translated
 * content (which we do via ProductTranslation rows).
 */
export async function generateMetadata({
  params,
}: PublicProductPageProps): Promise<Metadata> {
  const { locale, slug } = await params;

  // Mirror the locale-agnostic resolution in `fetchPublicProductBySlug` so the
  // metadata (title, hreflang) is populated even when the URL carries another
  // locale's slug (a product with no translation in the active locale).
  const translationRow = await findPublishedTranslation(locale, slug);
  if (!translationRow) return {};

  const product = await prisma.product.findFirst({
    where: { id: translationRow.productId, status: "PUBLISHED", deletedAt: null },
    select: {
      translations: true,
      media: {
        take: 1,
        orderBy: { order: "asc" },
        where: { mediaType: "IMAGE" },
        select: { url: true },
      },
    },
  });
  if (!product) return {};

  const localTitle = getProductTitle(product, locale);
  const localMetaTitle = getProductMetaTitle(product, locale);
  const localMetaDescription =
    getProductMetaDescription(product, locale) ??
    getProductShortDescription(product, locale);

  const languages: Record<string, string> = {};
  for (const tr of product.translations) {
    // Absolute URLs are Google's recommendation for hreflang. Some
    // crawlers tolerate relative paths but the structured-data validator
    // gets noisy about them on multi-domain previews.
    languages[tr.locale] = absoluteUrl(
      getPathname({
        href: { pathname: "/products/[slug]", params: { slug: tr.slug } },
        locale: tr.locale as (typeof routing.locales)[number],
      }),
    );
  }
  // Canonical = current locale's URL when available, falling back to
  // the default-locale translation.
  const canonical = languages[locale] ?? languages[routing.defaultLocale];
  // x-default points crawlers at the default-locale URL when no language fits.
  languages["x-default"] = languages[routing.defaultLocale] ?? canonical;

  // First product image, served as the OG/Twitter share thumbnail. Drives
  // how the product looks when pasted into Facebook, Slack, iMessage,
  // WhatsApp, Twitter, etc. - by far the most visible SEO surface for
  // social distribution. Falling back to undefined keeps the metadata
  // valid when a product has no image yet.
  const ogImage = product.media[0]?.url;

  return {
    title: localMetaTitle ?? localTitle,
    description: localMetaDescription ?? undefined,
    alternates: {
      canonical,
      languages,
    },
    openGraph: {
      title: localMetaTitle ?? localTitle,
      description: localMetaDescription ?? undefined,
      locale,
      type: "website",
      images: ogImage ? [{ url: ogImage, alt: localTitle }] : undefined,
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title: localMetaTitle ?? localTitle,
      description: localMetaDescription ?? undefined,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

export default async function PublicProductPage({
  params,
}: PublicProductPageProps) {
  const { slug } = await params;
  const locale = await getLocale();

  // Legacy `/products/<uuid>` URLs (the pre-slug-routing format we shipped
  // earlier) get a 308 permanent redirect to the slug URL in the visitor's
  // active locale. Returning a 308 - not just notFound - preserves any
  // existing inbound links (email, chat, external sites) and keeps SEO
  // value flowing to the new canonical URL.
  if (UUID_RE.test(slug)) {
    const slugRow = await prisma.productTranslation.findFirst({
      where: { productId: slug, locale },
      select: { slug: true },
    });
    const fallback = slugRow
      ? slugRow
      : await prisma.productTranslation.findFirst({
          where: { productId: slug, locale: routing.defaultLocale },
          select: { slug: true },
        });
    if (fallback) {
      const target = getPathname({
        href: { pathname: "/products/[slug]", params: { slug: fallback.slug } },
        locale,
      });
      permanentRedirect(target);
    }
    notFound();
  }

  const product = await fetchPublicProductBySlug(locale, slug);
  if (!product) notFound();

  // Slug came from another locale (e.g. a listing card linked this product
  // using its default-locale slug because it has no translation in the active
  // locale). When this locale DOES have its own translation with a different
  // slug, 308 to that canonical slug - keeping the visitor in their language,
  // just correcting the URL. When it doesn't, we render in the active locale
  // with field-level fallback rather than switching the whole app's locale.
  const localTranslation = product.translations.find((tr) => tr.locale === locale);
  if (localTranslation && localTranslation.slug !== slug) {
    permanentRedirect(
      getPathname({
        href: { pathname: "/products/[slug]", params: { slug: localTranslation.slug } },
        locale,
      }),
    );
  }

  const [relatedProducts, frequentlyBoughtTogether, sellerPolicy, isOwnProduct] =
    await Promise.all([
      fetchRelatedProducts(product.id),
      getFrequentlyBoughtTogether(product.id),
      fetchSellerPolicy(product.id),
      isOrgMember(product.organizationId),
    ]);

  const localTitle = getProductTitle(product, locale);
  // PageHeader gets the short description (one-liner); the full description is
  // rendered inside ProductPurchaseSection on the right card.
  const localShortDescription = getProductShortDescription(product, locale);
  const localBrandName = product.brand ? getBrandName(product.brand, locale) : null;
  const t = await getTranslations("products");
  const tCrumbs = await getTranslations("breadcrumbs");
  const tInteractions = await getTranslations("interactions");

  // Page URL in the active locale - used as `Product.url`, the breadcrumb
  // terminal, and the canonical inside structured data.
  const productPath = getPathname({
    href: { pathname: "/products/[slug]", params: { slug } },
    locale,
  });
  const productsListPath = getPathname({ href: "/products", locale });

  // Per-locale URLs of THIS product, so the language switcher can hop
  // straight to e.g. `/sr/proizvodi/muski-vuneni-odelo` instead of
  // re-using the English slug and 404'ing. Locales the product has no
  // translation for are omitted; the switcher then falls back to next-intl's
  // pattern-only swap, which the locale-agnostic slug lookup still resolves.
  const localePaths: LocalePaths = {};
  for (const tr of product.translations) {
    localePaths[tr.locale as Locale] = getPathname({
      href: { pathname: "/products/[slug]", params: { slug: tr.slug } },
      locale: tr.locale as (typeof routing.locales)[number],
    });
  }

  // ----- JSON-LD payloads (rendered as inline <script> below) -----
  // Product schema powers Google Rich Results for product listings -
  // shows price, rating, availability directly in SERP. Falls back to
  // undefined fields on missing data so the structured-data validator
  // doesn't complain.
  const inStock = (product.stock ?? 0) > 0 ||
    product.variants.some((v) => v.stock > 0);
  const productSchema = productJsonLd({
    name: localTitle,
    description:
      localShortDescription ??
      getProductMetaDescription(product, locale) ??
      undefined,
    image: product.media.map((m) => m.url).slice(0, 8),
    url: absoluteUrl(productPath),
    brand: localBrandName,
    offers: {
      url: absoluteUrl(productPath),
      price: product.price,
      priceCurrency: "USD",
      availability: inStock ? "InStock" : "OutOfStock",
    },
    aggregateRating:
      product.ratingCount > 0
        ? {
            ratingValue: product.avgRating,
            reviewCount: product.ratingCount,
          }
        : null,
    // Merchant listing fields (clears Search Console's shipping/returns
    // recommendations). Shipping rate is this seller's flat rate in USD base
    // cents (0 = free), and the return window is this seller's own column - the
    // same number the page shows the buyer and `createReturn` enforces. It used
    // to be a flat platform constant, which advertised 30 days to Google for a
    // seller who would refuse a return on day 15.
    shipping: {
      rate: sellerPolicy.shippingFlatRate,
      currency: "USD",
      country: SEO_MERCHANT_POLICY.country,
    },
    returnPolicy: {
      country: SEO_MERCHANT_POLICY.country,
      days: sellerPolicy.returnWindowDays,
    },
  });

  const homePath = getPathname({ href: "/", locale });
  const breadcrumbItems = [
    { name: tCrumbs("home"), href: homePath },
    { name: tCrumbs("products"), href: productsListPath },
    { name: localTitle, href: productPath },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <PublishLocalePaths paths={localePaths} />
      <RecordProductView productId={product.id} />
      <JsonLdScript data={productSchema} />
      <div className="shrink-0 px-6 pt-2 sticky-header-bg">
        <Breadcrumbs items={breadcrumbItems} />
        <PageHeader title={localTitle} description={localShortDescription ?? undefined}>
          <Button asChild variant="outline">
            {/* Returns to the catalog the buyer came from, filters and all -
                see `catalogReturn`. Falls back to the plain catalog. */}
            <BackToCatalogLink>{t("backToProducts")}</BackToCatalogLink>
          </Button>
        </PageHeader>
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 flex flex-col">
        <div className="flex-1 px-6 pb-6">
          <ProductDetailLayout
            product={product}
            isOwnProduct={isOwnProduct}
            sellerPolicy={sellerPolicy}
          />

          <div className="mt-12">
            <ProductReviewsSection
              productId={product.id}
              avgRating={product.avgRating}
              ratingCount={product.ratingCount}
            />
          </div>
        </div>

        {/*
          Strip order is deliberate, narrowest relevance first: what people buy
          WITH this exact product, then what this visitor already looked at,
          then the broad catch-all that closes the page.

          "You may also like" is also the only strip that autoplays. One moving
          element on a page reads as a deliberate accent; three read as noise,
          and each one steals the click target from under whoever is reading.
          Anything added here should default to `autoplay={false}`.
        */}
        <RelatedProductsCarousel
          products={frequentlyBoughtTogether}
          eyebrow={tInteractions("frequentlyBoughtTogetherEyebrow")}
          title={tInteractions("frequentlyBoughtTogether")}
          showViewAll={false}
          autoplay={false}
        />

        <Suspense fallback={null}>
          <RecentlyViewedCarousel excludeProductId={product.id} />
        </Suspense>

        <RelatedProductsCarousel products={relatedProducts} />

        <Footer />
      </div>
    </div>
  );
}

/**
 * Resolves a product by its locale-specific slug. The unique `(locale, slug)`
 * index on ProductTranslation lets us look up the product without scanning,
 * regardless of which locale the URL was generated in. Once the product is
 * found, we still return ALL its translations so the page can localize
 * fields independently of the lookup locale (e.g. brand badge shown in the
 * UI locale even if the URL slug came from a different one - though in
 * practice next-intl's `pathnames` keeps them in lockstep).
 */
/**
 * The translation row a product URL resolves to: the URL's own locale first,
 * then the slug in any locale - and only among published, live products, the
 * same rule the proxy's existence check applies. A slug is unique per locale
 * only, so a draft may hold in one locale the string a published product holds
 * in another; picking the draft's row would make the page `notFound()` (a soft
 * 404 with status 200) on a URL the proxy has already let through.
 */
async function findPublishedTranslation(locale: string, slug: string) {
  const product = { status: "PUBLISHED" as const, deletedAt: null };
  return (
    (await prisma.productTranslation.findFirst({
      where: { locale, slug, product },
      select: { productId: true },
    })) ??
    (await prisma.productTranslation.findFirst({
      where: { ...anyLocaleSlug(slug), product },
      select: { productId: true },
    }))
  );
}

async function fetchPublicProductBySlug(
  locale: string,
  slug: string,
): Promise<SerializedPublicProduct | null> {
  "use cache";
  cacheTag(CacheTags.products.publicAll());

  // Resolve by the active locale's slug first, then fall back to the slug in
  // ANY locale. The fallback covers products that have no translation in the
  // active locale: listing cards (and wishlist/related/quick-view) link those
  // using the default-locale slug while keeping the active locale's path
  // prefix (e.g. `/sr/proizvodi/<en-slug>`). Rather than 404 - or switch the
  // whole app's locale - we render the product in the visitor's locale and let
  // the `getProduct*` helpers fall back per field to the default-locale text.
  const translationRow = await findPublishedTranslation(locale, slug);
  if (!translationRow) return null;

  cacheTag(CacheTags.products.publicById(translationRow.productId));

  await ensurePricesCurrent();
  const product = await prisma.product.findFirst({
    where: { id: translationRow.productId, status: "PUBLISHED", deletedAt: null },
    include: publicProductInclude,
  });

  if (!product) return null;

  // Expire this entry when the product's or any variant's price next changes.
  expireAtNextPriceChange([product, ...product.variants]);
  return serializePublicProduct(product);
}

/**
 * What the selling org promises a buyer: the shipping rule (merchant-listing
 * JSON-LD), the delivery estimate and the return window (both shown on the
 * page, and the return window is the one `createReturn` enforces).
 *
 * Tagged with the ORGANIZATION as well as the product. Without that second tag
 * a seller could change their return window and every product page would keep
 * quoting the old one until the product itself was next edited - the page is
 * cached forever (`cacheLife("max")`) and nothing about the product changed.
 *
 * Defaults keep the structured data well-formed if the org row has gone
 * missing: free shipping, and the column default for the window.
 */
async function fetchSellerPolicy(productId: string): Promise<
  SellerPolicy & { shippingFlatRate: number }
> {
  "use cache";
  cacheTag(CacheTags.products.publicById(productId));

  const row = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      organizationId: true,
      organization: {
        select: {
          shippingFlatRate: true,
          shippingFreeThresholdMoney: true,
          returnWindowDays: true,
          leadTimeMinDays: true,
          leadTimeMaxDays: true,
        },
      },
    },
  });
  if (row) cacheTag(CacheTags.organizations.byId(row.organizationId));
  const org = row?.organization;

  return {
    shippingFlatRate: org?.shippingFlatRate ?? 0,
    freeShippingAlways: (org?.shippingFlatRate ?? 0) === 0,
    freeShippingThresholdMoney: parseMoney(org?.shippingFreeThresholdMoney),
    returnWindowDays: org?.returnWindowDays ?? DEFAULT_RETURN_WINDOW_DAYS,
    leadTimeMinDays: org?.leadTimeMinDays ?? null,
    leadTimeMaxDays: org?.leadTimeMaxDays ?? null,
  };
}

/**
 * Whether the signed-in visitor belongs to the org selling this product - any
 * member, not just the OWNER, since routing "Message seller" now targets
 * whoever created the listing. Mirrors the membership check in
 * /api/chat/start-with-seller so the button can be disabled up front instead
 * of round-tripping a 400. Deliberately NOT `"use cache"`: it's per-visitor,
 * unlike the rest of this page's data.
 */
async function isOrgMember(organizationId: string): Promise<boolean> {
  const { userId: clerkUserId } = await safeAuth();
  if (!clerkUserId) return false;

  const membership = await prisma.membership.findFirst({
    where: { orgId: organizationId, user: { clerkUserId } },
    select: { id: true },
  });
  return !!membership;
}

async function fetchRelatedProducts(
  productId: string,
): Promise<SerializedProductListItem[]> {
  "use cache";
  cacheTag(CacheTags.products.publicAll());
  cacheTag(CacheTags.products.publicById(productId));

  // Resolve current product's signals for relatedness
  const current = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      brandId: true,
      organizationId: true,
      categories: { select: { categoryId: true } },
    },
  });

  if (!current) return [];

  await ensurePricesCurrent();
  const categoryIds = current.categories.map((c) => c.categoryId);

  const products = await prisma.product.findMany({
    where: {
      id: { not: productId },
      status: "PUBLISHED",
      deletedAt: null,
      OR: [
        ...(categoryIds.length > 0
          ? [{ categories: { some: { categoryId: { in: categoryIds } } } }]
          : []),
        ...(current.brandId ? [{ brandId: current.brandId }] : []),
        { organizationId: current.organizationId },
      ],
    },
    orderBy: [
      { featuredAt: { sort: "desc", nulls: "last" } },
      { createdAt: "desc" },
    ],
    take: 12,
    include: { ...listItemInclude, media: { orderBy: { order: "asc" }, take: 1 } },
  });
  tagSellerTerms(products);
  expireAtNextPriceChange(products);

  return products.map(serializeListItem);
}
