"use client";

import axios from "axios";
import React, { useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@/i18n/navigation";
import { Eye, ImageOff, ShoppingCart, ChevronDown, X, Video as VideoIcon, Award } from "lucide-react";

import { HoverImageCycler } from "@/components/product/HoverImageCycler";
import { BrandLogo } from "@/features/brands/components/BrandLogo";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { TruncatedTooltip } from "@/components/TruncatedTooltip";
import { Button } from "@/components/ui/button";
import { SerializedProductListItem } from "@/types/types";
import {
  getProductTitle,
  getProductDescription,
  getProductShortDescription,
} from "@/features/products/utils/translations";
import { getBrandName } from "@/features/brands/utils/translations";
import { getOptionName, getOptionValue } from "@/features/products/utils/optionTranslations";
import { getTagName } from "@/features/tags/utils/translations";
import { StarRating } from "@/features/reviews/components/StarRating";
import { WishlistButton } from "@/features/wishlist/components/WishlistButton";
import { useMoney } from "@/lib/useMoney";
import { useMarketListItem, useViewerMarket } from "@/providers/MarketProvider";
import { variantPricesForViewer } from "@/features/priceMarkets/utils/viewerPrices";
import { countryName } from "@/lib/i18n/countries";
import { MarketPriceNote } from "@/features/priceMarkets/components/MarketPriceNote";
import { cn } from "@/lib/utils";
import { rememberProductHeader, rememberProductMediaCount, rememberProductPurchase } from "@/features/products/productPageHint";
import { formatNumber, formatRating } from "@/lib/i18n/numbers";
import { FreeShippingBadge } from "@/features/shipping/components/FreeShippingBadge";
import { LinkPendingMark, pressCard, pressText } from "@/components/ui/pressable";

// ---------- Rating breakdown popover ----------

type RatingBreakdown = Record<number, number>;

function RatingBreakdownPopover({
  productId,
  productSlug,
  avgRating,
  ratingCount,
}: {
  productId: string;
  productSlug: string;
  avgRating: number;
  ratingCount: number;
}) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const t = useTranslations("products");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const { data } = useQuery<RatingBreakdown>({
    queryKey: ["product", "rating-breakdown", productId],
    queryFn: async () => {
      const { data } = await axios.get(`/api/products/${productId}`);
      return data.ratingBreakdown as RatingBreakdown;
    },
    enabled: open,
    staleTime: 1000 * 60 * 10,
  });

  const total = data ? Object.values(data).reduce((a, b) => a + b, 0) : ratingCount;

  const scheduleClose = () => {
    closeTimer.current = setTimeout(() => setOpen(false), 120);
  };
  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="flex items-center gap-0.5 cursor-pointer group/rating"
          onClick={(e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setOpen((p) => !p); }}
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          aria-label={t("showRatingBreakdown")}
        >
          <StarRating rating={avgRating} size={14} />
          <span className="text-xs text-muted-foreground ml-1">
            {formatRating(avgRating, locale)}
          </span>
          <span className="text-xs text-muted-foreground">
            ({formatNumber(ratingCount, locale)})
          </span>
          <ChevronDown className="h-3 w-3 text-muted-foreground ml-0.5 cursor-pointer group-hover/rating:text-foreground transition-colors" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-64 p-3 space-y-2"
        align="start"
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={cancelClose}
        onMouseLeave={scheduleClose}
      >
        {/* Close button */}
        <button
          className={`absolute top-2 right-2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer ${pressText}`}
          onClick={(e) => { e.stopPropagation(); setOpen(false); }}
          aria-label={tCommon("close")}
        >
          <X className="h-3.5 w-3.5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-2">
          <StarRating rating={avgRating} size={15} />
          <span className="text-sm font-semibold">{formatRating(avgRating, locale)} {t("outOf5")}</span>
        </div>
        <p className="text-xs text-muted-foreground">{formatNumber(ratingCount, locale)} {t("globalRatings")}</p>

        {/* Breakdown bars */}
        <div className="space-y-1">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = data?.[star] ?? 0;
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <div key={star} className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground w-8 shrink-0">{star} ★</span>
                <div className="flex-1 h-2.5 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-yellow-400 rounded-full transition-all duration-500"
                    style={{ width: open ? `${pct}%` : "0%" }}
                  />
                </div>
                <span className="text-xs text-muted-foreground w-10 text-right shrink-0 tabular-nums">{formatNumber(pct / 100, locale, { style: "percent" })}</span>
              </div>
            );
          })}
        </div>

        {/* Link to reviews */}
        <Link
          href={{
            pathname: "/products/[slug]",
            params: { slug: productSlug },
            hash: "reviews",
          }}
          className={`text-xs text-primary hover:underline block pt-1 ${pressText}`}
          onClick={(e: React.MouseEvent) => e.stopPropagation()}
        >
          {t("seeCustomerReviews")} &rsaquo;
        </Link>
      </PopoverContent>
    </Popover>
  );
}

// ---------- Product card ----------

/**
 * The single storefront product card, shared by the products grid, the
 * wishlist, and the related / frequently-bought / recently-viewed carousels.
 *
 * - Hover image cycling is data-driven: feed multiple `media` (grid) to cycle
 *   on hover, or a single one (carousels) for a static still - no extra prop.
 * - The add-to-cart button only renders when `onQuickView` is supplied. The
 *   grid passes it; the wishlist and carousels omit it (Amazon-style browse
 *   strips are click-through only).
 */
export function ProductCard({
  product: neutralProduct,
  onQuickView,
}: {
  product: SerializedProductListItem;
  onQuickView?: (id: string) => void;
}) {
  // The payload is viewer-neutral; this is the price for the viewer's market.
  const product = useMarketListItem(neutralProduct);
  const viewer = useViewerMarket();
  const tMarkets = useTranslations("priceMarkets");
  // Stored per-currency amounts. No rate on the display path.
  const { format, formatOf, amount: moneyAmount } = useMoney();
  const locale = useLocale();
  const tCart = useTranslations("cart");
  const tProducts = useTranslations("products");
  const localTitle = getProductTitle(product, locale);
  const localShortDescription = getProductShortDescription(product, locale);
  const localDescription = getProductDescription(product, locale);
  const localBrandName = product.brand ? getBrandName(product.brand, locale) : "";
  // Prefer shortDescription on the card; fall back to full description.
  const cardDescription = localShortDescription ?? localDescription;
  // Resolved on the server from the product column AND its variants: a
  // variant product keeps its stock on the variants and leaves the column
  // null, so reading the column here called a sold-out product "untracked".
  // "untracked" is a real answer - the seller never entered a number - and the
  // card says nothing rather than guessing either way.
  const soldOut = product.availability === "out_of_stock";
  const showsAvailability = product.availability !== "untracked";
  const isOnSale =
    product.compareAtPrice != null && product.compareAtPrice > product.price;
  const productSlug =
    product.translations.find((tr) => tr.locale === locale)?.slug ??
    product.translations.find((tr) => tr.locale === "en")?.slug ??
    "";

  return (
    <div className="relative h-full">
      <Link
        href={{ pathname: "/products/[slug]", params: { slug: productSlug } }}
        className="block h-full"
        onClick={() => {
          rememberProductMediaCount(productSlug, product.mediaCount);
          rememberProductHeader(productSlug, {
            title: localTitle,
            shortDescription: localShortDescription ?? null,
            description: localDescription,
            // A payload cached before `reviewCount` existed lacks it: no cards then.
            rating: { avg: product.avgRating, count: product.ratingCount, cards: product.reviewCount ?? 0 },
          });
          // What the purchase card's price row will show, as the page decides
          // it (ProductPurchaseSection): the variant it opens on, priced for
          // this viewer's market, with the product's "was" price when that
          // variant has none; the product itself when there is no such variant.
          const picker = neutralProduct.variantPicker;
          const variantPrices = picker
            ? variantPricesForViewer(neutralProduct, picker.prices, viewer)
            : [];
          const active = variantPrices.find((v) => v.id === picker?.activeId);
          const priceSource = active ?? product;
          const compareAtSource = active && active.compareAtPrice == null ? product : priceSource;
          const shownMoney = priceSource.priceMoney;
          const wasMoney =
            compareAtSource.compareAtPrice != null ? compareAtSource.compareAtPriceMoney : null;
          const now = moneyAmount(shownMoney);
          const was = wasMoney ? moneyAmount(wasMoney) : 0;
          const onSale = wasMoney != null && was > now;
          const amounts = variantPrices.map((v) => ({ money: v.priceMoney, amount: moneyAmount(v.priceMoney) }));
          const cheapest = amounts.reduce<(typeof amounts)[number] | null>((m, v) => (!m || v.amount < m.amount ? v : m), null);
          const dearest = amounts.reduce<(typeof amounts)[number] | null>((m, v) => (!m || v.amount > m.amount ? v : m), null);
          const shipping = product.sellerShipping;
          rememberProductPurchase(productSlug, {
            brandName: product.brand ? localBrandName : null,
            isBestseller: product.isBestseller,
            price: format(shownMoney),
            compareAt: onSale && wasMoney ? format(wasMoney) : null,
            discountPct: onSale && was > 0 ? Math.round(((was - now) / was) * 100) : null,
            warrantyMonths: product.warrantyMonths,
            freeDelivery: shipping.freeAlways
              ? tProducts("freeDelivery")
              : shipping.freeThresholdMoney
                ? tProducts("freeDeliveryOver", { amount: formatOf(shipping.freeThresholdMoney) })
                : null,
            leadTime:
              shipping.leadTimeMinDays != null && shipping.leadTimeMaxDays != null
                ? { min: shipping.leadTimeMinDays, max: shipping.leadTimeMaxDays }
                : null,
            // A payload cached before `variantCount` existed lacks it; then the
            // stock column decides (null with tracked availability = variants).
            hasVariants:
              typeof product.variantCount === "number"
                ? product.variantCount > 0
                : product.stock === null && product.availability !== "untracked",
            stock: product.stock,
            tags: product.tags?.map((pt) => getTagName(pt.tag, locale)),
            // <MarketPriceNote> under the price row, when a market rule set it.
            marketNote: priceSource.marketRule
              ? viewer.country
                ? tMarkets("priceFor", { country: countryName(viewer.country, locale) })
                : tMarkets("priceForRegion")
              : null,
            variants: picker && {
              priceRange:
                cheapest && dearest && dearest.amount > cheapest.amount
                  ? { min: format(cheapest.money), max: format(dearest.money) }
                  : null,
              options: picker.options.map((option) => {
                const selected = picker.selected[option.id];
                return {
                  name: getOptionName(option, locale),
                  selected: selected ? getOptionValue(option, selected, locale) : null,
                  values: option.values.map((v) => getOptionValue(option, v.value, locale)),
                };
              }),
              manualLabels: picker.manualLabels,
              activeStock: picker.activeStock,
            },
          });
        }}
      >
        <Card className={`h-full cursor-pointer transition-all duration-300 hover:shadow-lg hover:shadow-primary/5 hover:-translate-y-0.5 border-border/50 pt-0 pb-0 gap-0 flex flex-col ${pressCard}`}>
          <LinkPendingMark />
          <CardHeader className="p-0 relative">
            {(() => {
              // Card hero cycles through every media item: images use their
              // url, videos use their poster (thumbUrl). Slots backed by a
              // video are tracked so the cycler can overlay a play icon when
              // the cycle lands on them - making the video discoverable on
              // hover without auto-playing on every tile.
              const hoverUrls: string[] = [];
              const videoIndexes = new Set<number>();
              product.media.forEach(
                (m: { url: string; thumbUrl: string | null; mediaType: "IMAGE" | "VIDEO" }) => {
                  if (m.mediaType === "VIDEO") {
                    const poster = m.thumbUrl ?? m.url;
                    videoIndexes.add(hoverUrls.length);
                    hoverUrls.push(poster);
                  } else {
                    hoverUrls.push(m.url);
                  }
                },
              );
              const hasVideo = videoIndexes.size > 0;

              if (hoverUrls.length === 0) {
                return (
                  <div className="w-full h-48 rounded-t flex flex-col items-center justify-center gap-2 bg-muted/50">
                    <ImageOff className="h-8 w-8 text-muted-foreground/40" />
                    <span className="text-xs text-muted-foreground/40">No image</span>
                  </div>
                );
              }
              return (
                <div className="relative w-full h-48">
                  <HoverImageCycler
                    images={hoverUrls}
                    videoIndexes={videoIndexes}
                    alt={localTitle}
                    className="w-full h-48 rounded-t"
                  />
                  {hasVideo && (
                    <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white shadow">
                      <VideoIcon className="h-3 w-3" />
                      Video
                    </div>
                  )}
                </div>
              );
            })()}
            {(isOnSale || product.isBestseller) && (
              <div className="absolute top-3 left-0 flex flex-col items-start gap-1 pointer-events-none">
                {isOnSale && (
                  <span className="bg-linear-to-r from-red-500 to-rose-600 text-white text-sm font-black px-4 py-1.5 rounded-r-full shadow-lg shadow-red-500/50 tracking-wider uppercase">
                    -{(() => {
                      const was = moneyAmount(product.compareAtPriceMoney);
                      const now = moneyAmount(product.priceMoney);
                      return was > 0 ? Math.round(((was - now) / was) * 100) : 0;
                    })()}%
                  </span>
                )}
                {product.isBestseller && (
                  <span className="flex items-center gap-1 bg-linear-to-r from-amber-500 to-orange-500 text-white text-xs font-black px-3 py-1 rounded-r-full shadow-lg shadow-amber-500/50 tracking-wider uppercase">
                    <Award className="h-3 w-3" />
                    {tProducts("bestsellerBadge")}
                  </span>
                )}
              </div>
            )}
            {product.brand && (
              <div className="absolute top-2 right-2 pointer-events-none">
                <div className="flex items-center gap-2 bg-background/85 backdrop-blur-xs border border-border/60 rounded-full px-2.5 py-1.5 shadow-sm">
                  <BrandLogo
                    src={product.brand.logoUrl}
                    srcDark={product.brand.logoUrlDark}
                    backdrop={product.brand.logoBackdrop}
                    backdropDark={product.brand.logoBackdropDark}
                    name={localBrandName}
                    size={20}
                    shape="circle"
                  />
                  <span className="text-xs font-semibold leading-none">{localBrandName}</span>
                </div>
              </div>
            )}
            <WishlistButton
              productId={product.id}
              size={16}
              className="absolute bottom-2 right-2"
            />
          </CardHeader>
          <CardContent className="pt-3 pb-3 flex flex-col flex-1">
            <div className="flex-1">
              <TruncatedTooltip content={localTitle}>
                <CardTitle className="text-sm leading-snug line-clamp-2">{localTitle}</CardTitle>
              </TruncatedTooltip>
              {cardDescription && (
                <TruncatedTooltip content={cardDescription}>
                  <CardDescription className="line-clamp-2 mt-0.5">{cardDescription}</CardDescription>
                </TruncatedTooltip>
              )}
              {/* The rating row is on every card, reviewed or not: a row that
                  only some cards have stretched each grid row to its tallest
                  card, so rows came out 375 or 397px depending on the products
                  in them, and no skeleton could know which. Unreviewed, it is
                  the same 16px line - empty stars and "No reviews yet". */}
              {product.ratingCount > 0 ? (
                <div className="mt-1.5" onClick={(e) => e.preventDefault()}>
                  <RatingBreakdownPopover
                    productId={product.id}
                    productSlug={productSlug}
                    avgRating={product.avgRating}
                    ratingCount={product.ratingCount}
                  />
                </div>
              ) : (
                <div className="mt-1.5 flex items-center gap-0.5">
                  <StarRating rating={0} size={14} />
                  <span className="text-xs text-muted-foreground ml-1">
                    {tProducts("cardNoReviews")}
                  </span>
                </div>
              )}
              {isOnSale ? (
                <div className="flex items-baseline gap-2 mt-2">
                  <p className="text-lg font-semibold text-red-500">
                    {format(product.priceMoney)}
                  </p>
                  <p className="text-sm text-muted-foreground line-through">
                    {format(product.compareAtPriceMoney)}
                  </p>
                </div>
              ) : (
                <p className="text-lg font-semibold mt-2">
                  {format(product.priceMoney)}
                </p>
              )}
              <MarketPriceNote rule={product.marketRule} className="mt-0.5" />
              {/* Delivery, under the price where the buyer is already looking.
                  Only what holds without a caveat: free for everyone from this
                  seller, and availability. A conditional "free over X" belongs
                  on the product page, which has the room to say over what. */}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <FreeShippingBadge
                  freeAlways={product.sellerShipping.freeAlways}
                  freeThresholdMoney={product.sellerShipping.freeThresholdMoney}
                  variant="badge"
                />
                {/* `stock === null` is untracked, not sold out - it says
                    nothing rather than guessing either way. */}
                {showsAvailability && (
                  <span
                    className={cn(
                      "text-[11px] font-medium",
                      soldOut ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {soldOut ? tProducts("outOfStockLabel") : tProducts("inStock")}
                  </span>
                )}
              </div>
            </div>
            {onQuickView && (
              /* The button opens the quick view either way - but for an item
                 nobody can buy it stops SAYING "add to cart". The modal it
                 opens has the same promise disabled, and a card that invites a
                 purchase it cannot honour is the exact thing this whole strip
                 of work is against. It also steps back to `outline`, so the
                 loud call to action belongs to the cards that can serve it. */
              <Button
                size="sm"
                variant={soldOut ? "outline" : "default"}
                className="w-full gap-1.5 mt-3"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onQuickView(product.id);
                }}
              >
                {soldOut ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <ShoppingCart className="h-3.5 w-3.5" />
                )}
                {soldOut ? tProducts("quickView") : tCart("addToCartShort")}
              </Button>
            )}
          </CardContent>
        </Card>
      </Link>
    </div>
  );
}
