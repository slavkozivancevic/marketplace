"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { X, ImageOff, ExternalLink, ShoppingCart, Award } from "lucide-react";
import { RetryImage } from "@/components/RetryImage";
import { MediaCounter } from "@/components/product/MediaCounter";

import { formatNumber, formatRating } from "@/lib/i18n/numbers";
import { useLocale } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getProductTitle,
  getProductShortDescription,
} from "@/features/products/utils/translations";
import { getBrandName } from "@/features/brands/utils/translations";
import { getTagName } from "@/features/tags/utils/translations";
import { BrandLogo } from "@/features/brands/components/BrandLogo";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from "@/components/ui/carousel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton, SkeletonArray } from "@/components/ui/skeleton";
import { StarRating } from "@/features/reviews/components/StarRating";
import {
  ProductSpecifications,
  buildSpecRows,
} from "./ProductSpecifications";
import { AddToCart } from "@/features/cart/components/AddToCart";
import { QuantityStepper } from "@/features/cart/components/QuantityStepper";
import { buildCartVariantOptions, buildLocalizedText } from "@/features/cart/utils/variantOptions";
import { useCartStore } from "@/features/cart/store/cartStore";
import { SerializedPublicProduct } from "@/types/types";
import { useMarketProduct } from "@/providers/MarketProvider";
import { MarketPriceNote } from "@/features/priceMarkets/components/MarketPriceNote";
import { useMoney } from "@/lib/useMoney";
import { formatPrice } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { settleOnLoad } from "@/lib/imageSettle";
import {
  SellerPromises,
  type SellerPolicy,
} from "@/features/organizations/components/SellerPromises";
import { DemoBuyerOnlyNotice } from "@/features/demo/components/DemoBuyerOnlyNotice";
import { useDemoReadOnly } from "@/features/demo/useDemoReadOnly";
import { pressText } from "@/components/ui/pressable";
import { rememberProductMediaCount } from "@/features/products/productPageHint";

type QuickViewProduct = SerializedPublicProduct & {
  ratingBreakdown: Record<number, number>;
  /** Delivery estimate and return window of the org selling this, from the
   *  same route that serves the product. */
  sellerPolicy: SellerPolicy;
};

// How many specification rows the popup shows before deferring to the product
// page. Enough to answer "is this the right thing?", without turning the popup
// into a second product page.
const QUICK_VIEW_SPEC_ROWS = 5;

async function fetchProduct(id: string): Promise<QuickViewProduct> {
  const { data } = await axios.get(`/api/products/${id}`);
  return data;
}

interface QuickViewModalProps {
  productId: string | null;
  onClose: () => void;
}

export function QuickViewModal({ productId, onClose }: QuickViewModalProps) {
  const t = useTranslations("products");
  const tCart = useTranslations("cart");
  const locale = useLocale();
  // Stored per-currency amounts, resolved once. No rate on this path.
  const { amount: moneyAmount, currency } = useMoney();
  const { addItem, openCart, items } = useCartStore();
  const demoReadOnly = useDemoReadOnly();

  // Set for the one close that hands the screen over to the cart drawer, so
  // the dialog's focus restore does not pull focus back out of it. See
  // `handleAdd`.
  const handingOffToCart = useRef(false);

  const [carouselApi, setCarouselApi] = useState<CarouselApi>();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [activeVariantId, setActiveVariantId] = useState<string | null>(null);

  // The product the dialog shows, which outlives `productId` by the length of
  // the close animation. The caller clears `productId` the moment the dialog
  // closes (Add to Cart, Cancel, Esc), and the dialog is still on screen while
  // it fades out: keyed on `productId`, the query switched to an empty key and
  // dropped its data, so the closing frames drew an empty panel with a broken
  // image. The per-product state resets when the NEXT product opens, for the
  // same reason - not on close, where it would change what is still fading.
  const [shownId, setShownId] = useState(productId);
  const [openedId, setOpenedId] = useState(productId);
  if (productId !== openedId) {
    setOpenedId(productId);
    if (productId != null) {
      setShownId(productId);
      setCurrentSlide(0);
      setActiveVariantId(null);
    }
  }

  // Shimmer-until-loaded tracking for slides and thumbs, keyed by media id so
  // entries never collide when the modal is reused across products. The ref
  // callback catches cached images that complete before React attaches onLoad
  // (same pattern as ProductImageCarousel / HoverImageCycler).
  const [loadedSlides, setLoadedSlides] = useState<Set<string>>(new Set());
  const markSlideLoaded = useCallback((id: string) => {
    setLoadedSlides((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);
  const [loadedThumbs, setLoadedThumbs] = useState<Set<string>>(new Set());
  const markThumbLoaded = useCallback((id: string) => {
    setLoadedThumbs((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);

  const { data: neutralProduct, isLoading, error, refetch } = useQuery({
    queryKey: ["product", "quick-view", shownId],
    queryFn: () => fetchProduct(shownId!),
    enabled: shownId != null,
    // Always refetch when the popup opens so admin edits to variant-image
    // links show up immediately instead of being served from cache.
    staleTime: 0,
    refetchOnMount: "always",
    retry: (failureCount, err) =>
      axios.isAxiosError(err) && err.response?.status === 404 ? false : failureCount < 3,
  });

  // The fetched payload is viewer-neutral (and so is its query key); the
  // viewer's market is applied here, the same way the product page does it.
  const product = useMarketProduct(neutralProduct);

  const isGone =
    axios.isAxiosError(error) && error.response?.status === 404;

  const media = product?.media ?? [];
  const fullDetailsSlug =
    product?.translations.find((tr) => tr.locale === locale)?.slug ??
    product?.translations.find((tr) => tr.locale === "en")?.slug ??
    "";
  const activeVariant = product?.variants.find((v) => v.id === activeVariantId);
  const specRows = product ? buildSpecRows(product, locale, t) : [];
  const localTitle = product ? getProductTitle(product, locale) : "";
  const localShortDescription = product ? getProductShortDescription(product, locale) : null;
  const localBrandName = product?.brand ? getBrandName(product.brand, locale) : "";

  const handleSetApi = useCallback((api: CarouselApi) => {
    setCarouselApi(api);
    if (!api) return;
    setCurrentSlide(api.selectedScrollSnap());
    api.on("select", () => setCurrentSlide(api.selectedScrollSnap()));
  }, []);

  // The modal stays mounted (productId just toggles it open), so
  // refetchOnMount fires only once on the grid's initial render. Refetch
  // explicitly each time it opens so freshly-added variants/options show up
  // without a hard reload (matters most for a product that had no variants
  // until the seller added them - its stale payload would otherwise win).
  useEffect(() => {
    if (productId != null) refetch();
  }, [productId, refetch]);

  // Jump to this variant's first media item when the selection changes - and
  // again when that item moves. The popup opens on the cached payload and
  // refetches straight away, so after a seller reorders the gallery the first
  // render can carry the OLD order: keyed on the variant alone, the carousel
  // stayed on the old index, which the fresh payload fills with another
  // variant's image (black picked, white shown - first open only).
  const variantMediaId = activeVariant?.media?.[0]?.mediaId;
  const jumpIndex = variantMediaId ? media.findIndex((m) => m.id === variantMediaId) : -1;
  useEffect(() => {
    if (!carouselApi || jumpIndex < 0) return;
    carouselApi.scrollTo(jumpIndex);
  }, [carouselApi, jumpIndex, activeVariantId]);

  // Resolved into display-currency minor units before anything compares them,
  // so the sale badge can never disagree with the two prices beside it.
  const priceSource = activeVariant ?? product ?? null;
  const displayPrice = priceSource
    ? moneyAmount(priceSource.priceMoney)
    : 0;
  const compareAtSource =
    activeVariant && activeVariant.compareAtPrice == null ? product : priceSource;
  const displayCompareAt =
    compareAtSource && compareAtSource.compareAtPrice != null
      ? moneyAmount(compareAtSource.compareAtPriceMoney)
      : null;
  const isOnSale = displayCompareAt != null && displayCompareAt > displayPrice;
  const salePct = isOnSale ? Math.round(((displayCompareAt! - displayPrice) / displayCompareAt!) * 100) : 0;

  const variantPrices =
    product?.variants.map((v) => moneyAmount(v.priceMoney)) ?? [];
  const minVariantPrice = variantPrices.length ? Math.min(...variantPrices) : null;
  const maxVariantPrice = variantPrices.length ? Math.max(...variantPrices) : null;
  const showPriceRange =
    minVariantPrice != null && maxVariantPrice != null && maxVariantPrice > minVariantPrice;

  const hasVariants = (product?.variants?.length ?? 0) > 0;
  const isAllSelected = !hasVariants || activeVariantId !== null;

  const cartQuantity =
    items.find((i) => i.productId === (product?.id ?? "") && i.variantId === (activeVariantId ?? null))?.quantity ?? 0;

  const isOutOfStock = product
    ? hasVariants
      ? !isAllSelected || !activeVariant || activeVariant.stock === 0 || cartQuantity >= activeVariant.stock
      : product.stock !== null && (product.stock === 0 || cartQuantity >= product.stock)
    : true;

  // Requested quantity for the next add - reset per product/variant. Capped at
  // what stock still allows on top of what's already in the cart.
  const [quantity, setQuantity] = useState(1);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a reset keyed on the product/variant, same as AddToCart's quantity reset
    setQuantity(1);
  }, [productId, activeVariantId]);
  const stockLimit = product
    ? hasVariants
      ? (activeVariant?.stock ?? 0)
      : product.stock
    : 0;
  const availableToAdd =
    stockLimit === null ? null : Math.max(0, stockLimit - cartQuantity);
  const qty =
    availableToAdd === null
      ? quantity
      : Math.min(quantity, Math.max(1, availableToAdd));

  function handleAdd() {
    if (!product) return;
    // Cart preview is a still - pick the first IMAGE-type media from variant
    // → fall back to product's first IMAGE-type media. Videos are skipped
    // since the cart drawer doesn't play them.
    const variantImageRef = activeVariant?.media.find((vm) => {
      const m = media.find((mm) => mm.id === vm.mediaId);
      return m?.mediaType === "IMAGE";
    });
    const variantFirstImageUrl = variantImageRef
      ? (media.find((m) => m.id === variantImageRef.mediaId)?.url ?? null)
      : null;
    const firstProductImage = media.find((m) => m.mediaType === "IMAGE");
    const firstImage =
      variantFirstImageUrl ?? (firstProductImage?.url ?? null);
    // Snapshot selected options translated for every locale (see AddToCart);
    // SKU is the non-translatable fallback for manual / option-less variants.
    const variantOptions =
      activeVariant && activeVariant.optionValues.length > 0
        ? buildCartVariantOptions(activeVariant.optionValues, product.options)
        : null;
    const variantLabel = activeVariant?.sku ?? null;
    const source = activeVariant ?? product;
    const maxStock = activeVariant ? activeVariant.stock : (product.stock ?? null);
    addItem(
      {
        productId: product.id,
        productTitleI18n: buildLocalizedText((loc) => getProductTitle(product, loc)),
        productTitle: localTitle,
        productImage: firstImage,
        variantId: activeVariant?.id ?? null,
        variantSku: activeVariant?.sku ?? null,
        variantOptions,
        variantLabel,
        // USD mirror for the server's cart math, plus the exact per-currency
        // amount for display. See the same note in AddToCart.
        price: source.price,
        priceMoney: source.priceMoney,
        // Same rule as AddToCart: carried only while it is a real saving, which
        // is exactly when this modal draws the sale badge.
        compareAtPriceMoney: isOnSale ? compareAtSource!.compareAtPriceMoney : null,
        maxStock,
        requiresShipping: product.requiresShipping,
      },
      qty,
    );
    setQuantity(1);
    // Hand the screen over to the drawer instead of stacking on top of it.
    // Quick view is a modal dialog, the drawer is a non-modal sheet, so two
    // live overlays fight: the dialog's dismissable layer counts every click
    // inside the drawer as "outside", which meant the first click there only
    // closed this modal (a quantity change or Checkout needed a second one),
    // and its focus trap kept the drawer off the tab order entirely. One
    // surface at a time: this closes, the drawer confirms the add.
    handingOffToCart.current = true;
    handleClose();
    openCart();
  }

  const handleClose = () => {
    onClose();
  };

  // "View full details": tell the product page skeleton how many gallery items
  // to draw, then close.
  const handleOpenFullDetails = () => {
    if (product) rememberProductMediaCount(fullDetailsSlug, media.length);
    handleClose();
  };

  if (isGone) {
    return (
      <Dialog open={productId != null} onOpenChange={(open) => { if (!open) handleClose(); }}>
        <DialogContent
          className="px-6 pt-10 pb-6 w-[calc(100vw-2rem)] max-w-none sm:max-w-md"
          showCloseButton={false}
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">{t("noLongerAvailable")}</DialogTitle>
          <button
            onClick={handleClose}
            className={`absolute top-2.5 right-2.5 z-10 rounded-full bg-background/80 backdrop-blur-xs border border-border/50 p-1 text-muted-foreground hover:text-foreground transition-colors shadow-sm cursor-pointer ${pressText}`}
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          <Alert>
            <AlertTitle>{t("noLongerAvailable")}</AlertTitle>
            <AlertDescription>{t("noLongerAvailableDesc")}</AlertDescription>
          </Alert>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={handleClose}>
              {t("cancel")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={productId != null} onOpenChange={(open) => { if (!open) handleClose(); }}>
      <DialogContent
        className="p-0 gap-0 overflow-hidden w-[calc(100vw-2rem)] max-w-none sm:max-w-2xl max-h-[90svh]"
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={(e) => {
          // Radix restores focus to the card that opened the dialog when the
          // content unmounts - which happens after the exit animation, so on a
          // hand-off it would land last and yank focus out of the drawer that
          // just opened. Every other close keeps the default restore.
          if (handingOffToCart.current) {
            handingOffToCart.current = false;
            e.preventDefault();
          }
        }}
      >
        <DialogTitle className="sr-only">
          {localTitle || t("quickView")}
        </DialogTitle>

        {/* Close */}
        <button
          onClick={handleClose}
          className={`absolute top-2.5 right-2.5 z-10 rounded-full bg-background/80 backdrop-blur-xs border border-border/50 p-1 text-muted-foreground hover:text-foreground transition-colors shadow-sm cursor-pointer ${pressText}`}
          aria-label="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>

        {/*
          Two-column layout on sm+.
          Left panel height = image + thumbnails + bottom-actions - this is the
          "source of truth" for the dialog height on desktop.
          Right panel stretches (items-stretch) to match and its variants
          section fills whatever space is left between header and footer.

          The `max-h` matters on mobile, where there is no fixed row height:
          without it the stacked content grows past the dialog and
          `DialogContent`'s `overflow-hidden` CLIPS the tail (observed: the
          footer row under the Add-to-cart button was cut off). With it, this
          flex container has a definite main size, so the one section marked
          shrinkable - the selectors/specs scroller - absorbs the overflow and
          everything else stays on screen. The popup itself never scrolls, at
          any width.
        */}
        <div className="flex flex-col max-h-[90svh] overflow-hidden sm:flex-row sm:h-[min(85svh,520px)]">

          {/* ── Left: images ── */}
          <div className="shrink-0 sm:w-[44%] flex flex-col border-b sm:border-b-0 sm:border-r border-border/50 bg-muted/10">

            {/* Embla carousel. The media box is viewport-relative on mobile
                (capped at the old fixed 11rem) so a short phone spends its
                height on the selectors rather than on a picture the popup can
                no longer scroll past. */}
            {isLoading ? (
              <div className="shrink-0">
                <Skeleton className="w-full h-[22svh] max-h-44 sm:h-72 sm:max-h-none rounded-none" />
                {/* Thumbnail strip placeholder - same box as the real strip
                    (h-9 thumbs + px-1.5 py-1 + border-t) so the left panel
                    doesn't grow when the thumbs stream in. */}
                <div className="flex gap-1 px-1.5 py-1 border-t border-border/50">
                  <SkeletonArray amount={4}>
                    <Skeleton className="h-9 w-9 rounded shrink-0" />
                  </SkeletonArray>
                </div>
              </div>
            ) : media.length > 0 ? (
              <div className="shrink-0">
                <Carousel
                  setApi={handleSetApi}
                  className="w-full"
                  opts={{ loop: media.length > 1 }}
                >
                  <CarouselContent className="ml-0">
                    {media.map((m, idx) => (
                      <CarouselItem key={m.id} className="pl-0">
                        {/* cursor-pointer - purely a swipe affordance hint (this
                            slide has no click handler), matching the drag-to-
                            navigate carousel it sits in. */}
                        <div className="relative w-full h-[22svh] max-h-44 sm:h-72 sm:max-h-none bg-muted/10 cursor-pointer">
                          {m.mediaType === "VIDEO" ? (
                            <video
                              src={m.url}
                              poster={m.thumbUrl ?? undefined}
                              controls
                              playsInline
                              preload="metadata"
                              className="absolute inset-0 w-full h-full bg-black object-contain"
                            />
                          ) : (
                            <>
                              <RetryImage
                                src={m.url}
                                alt={`${localTitle} ${idx + 1}`}
                                fill
                                sizes="(max-width:640px) calc(100vw-2rem), 44vw"
                                className="object-contain"
                                priority={idx === 0}
                                showShimmer={false}
                                ref={(img) => settleOnLoad(img, () => markSlideLoaded(m.id))}
                                onLoad={() => markSlideLoaded(m.id)}
                                onError={(_e, willRetry) => {
                                  if (!willRetry) markSlideLoaded(m.id);
                                }}
                              />
                              {!loadedSlides.has(m.id) && (
                                <div className="pointer-events-none absolute inset-0 skeleton-shimmer" />
                              )}
                            </>
                          )}
                        </div>
                      </CarouselItem>
                    ))}
                  </CarouselContent>
                  {media.length > 1 && (
                    <>
                      <CarouselPrevious className="left-2 h-7 w-7 active:translate-y-[calc(-50%+1px)] disabled:pointer-events-auto disabled:cursor-default" />
                      <CarouselNext className="right-2 h-7 w-7 active:translate-y-[calc(-50%+1px)] disabled:pointer-events-auto disabled:cursor-default" />
                    </>
                  )}
                  <MediaCounter
                    index={currentSlide}
                    total={media.length}
                    overVideo={media[currentSlide]?.mediaType === "VIDEO"}
                  />
                </Carousel>
              </div>
            ) : (
              <div className="shrink-0 w-full h-[22svh] max-h-44 sm:h-72 sm:max-h-none flex items-center justify-center text-muted-foreground/40">
                <ImageOff className="h-8 w-8" />
              </div>
            )}

            {/* Thumbnail strip - uses image thumb or video poster URL. */}
            {!isLoading && media.length > 1 && (
              <div className="flex gap-1 px-1.5 py-1 overflow-x-auto shrink-0 border-t border-border/50">
                {media.map((m, i) => {
                  const thumbSrc = m.thumbUrl ?? m.url;
                  return (
                    <button
                      key={m.id}
                      onClick={() => carouselApi?.scrollTo(i)}
                      className={cn(
                        "relative h-9 w-9 shrink-0 overflow-hidden rounded border-2 transition-all cursor-pointer",
                        i === currentSlide ? "border-primary" : "border-transparent hover:border-border",
                      )}
                    >
                      <RetryImage
                        src={thumbSrc}
                        alt={`${localTitle} ${i + 1}`}
                        fill
                        sizes="36px"
                        className="object-cover"
                        showShimmer={false}
                        ref={(img) => settleOnLoad(img, () => markThumbLoaded(m.id))}
                        onLoad={() => markThumbLoaded(m.id)}
                        onError={(_e, willRetry) => {
                          if (!willRetry) markThumbLoaded(m.id);
                        }}
                      />
                      {!loadedThumbs.has(m.id) && (
                        <div className="pointer-events-none absolute inset-0 skeleton-shimmer" />
                      )}
                      {m.mediaType === "VIDEO" && (
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 text-white text-[8px] font-bold">
                          ▶
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Bottom actions - desktop only, pushed to bottom via mt-auto */}
            <div className="mt-auto hidden sm:flex flex-col gap-1.5 px-3 py-2.5 border-t border-border/50">
              {product && (
                <Link
                  href={{
                    pathname: "/products/[slug]",
                    params: {
                      slug: fullDetailsSlug,
                    },
                  }}
                  onClick={handleOpenFullDetails}
                  className={`flex items-center gap-1 text-xs text-primary hover:underline ${pressText}`}
                >
                  <ExternalLink className="h-3 w-3" />
                  {t("viewFullDetails")}
                </Link>
              )}
              <Button variant="ghost" size="sm" className="h-7 text-xs w-full justify-start px-0 text-muted-foreground pointer-fine:hover:bg-transparent dark:pointer-fine:hover:bg-transparent" onClick={handleClose}>
                {t("cancel")}
              </Button>
            </div>
          </div>

          {/* ── Right: product info ── */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col">

            {/* Fixed header: title, brand, rating, price */}
            <div className="px-3.5 pt-3 pb-2.5 border-b border-border/50 space-y-1 shrink-0">
              {isLoading ? (
                <div className="space-y-1.5 pr-5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-2/5" />
                  <Skeleton className="h-5 w-1/3 mt-0.5" />
                </div>
              ) : product ? (
                <>
                  <h2 className="text-sm font-semibold leading-snug pr-5 line-clamp-2">{localTitle}</h2>
                  {product.isBestseller && (
                    <Badge className="w-fit gap-1 bg-amber-500 text-white text-[10px] py-0 h-4">
                      <Award className="h-2.5 w-2.5" />
                      {t("bestsellerBadge")}
                    </Badge>
                  )}
                  {localShortDescription && (
                    <p className="text-[11px] text-muted-foreground leading-snug line-clamp-2">{localShortDescription}</p>
                  )}
                  {product.brand && (
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span>{t("brandLabel")}</span>
                      <BrandLogo
                        src={product.brand.logoUrl}
                        srcDark={product.brand.logoUrlDark}
                        backdrop={product.brand.logoBackdrop}
                        backdropDark={product.brand.logoBackdropDark}
                        name={localBrandName}
                        size={18}
                      />
                      <span className="font-medium text-foreground">{localBrandName}</span>
                    </div>
                  )}
                  {product.tags.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-muted-foreground">
                      <span>{t("tagsLabel")}</span>
                      {product.tags.map((pt) => (
                        <Badge key={pt.tagId} variant="secondary" className="text-[10px] py-0 h-4">
                          {getTagName(pt.tag, locale)}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {product.ratingCount > 0 && (
                    <div className="flex items-center gap-1">
                      <StarRating rating={product.avgRating} size={11} />
                      <span className="text-[11px] text-muted-foreground">
                        {formatRating(product.avgRating, locale)} ({formatNumber(product.ratingCount, locale)})
                      </span>
                    </div>
                  )}
                  {/* flex-wrap: on a narrow dialog the sale price, the struck
                      original and the -N% badge do not fit on one line, and the
                      dialog clips rather than scrolls - the badge lost its right
                      edge. Wrapping keeps all three readable. */}
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    {isOnSale ? (
                      <>
                        <span className="text-lg font-bold text-red-500">
                          {formatPrice(displayPrice, currency, locale)}
                        </span>
                        <span className="text-xs text-muted-foreground line-through">
                          {formatPrice(displayCompareAt!, currency, locale)}
                        </span>
                        <Badge className="bg-red-500 text-white text-[10px] py-0 h-4">
                          -{salePct}%
                        </Badge>
                      </>
                    ) : (
                      <span className="text-lg font-bold">
                        {formatPrice(displayPrice, currency, locale)}
                      </span>
                    )}
                  </div>
                  <MarketPriceNote rule={priceSource?.marketRule} />
                  {showPriceRange && (
                    <p className="text-[11px] text-muted-foreground">
                      {t("variantPriceRange", {
                        min: formatPrice(minVariantPrice!, currency, locale),
                        max: formatPrice(maxVariantPrice!, currency, locale),
                      })}
                    </p>
                  )}
                </>
              ) : null}
            </div>

            {/* Variant selectors + stock indicator + key specs. The only
                scrolling region in the dialog, at every width: it takes the
                space left between the fixed header and footer and gives the
                rest back by scrolling. `min-h-0` is what lets it shrink below
                its content - a flex item defaults to `min-height:auto`, which
                would push the footer out of the dialog instead. */}
            <div className="overflow-y-auto flex-1 min-h-0 sm:min-h-36 px-4 py-2.5">
              {isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-7 w-full" />
                  <Skeleton className="h-7 w-full" />
                </div>
              ) : product ? (
                <>
                  <AddToCart
                    product={product}
                    onActiveVariantChange={setActiveVariantId}
                    selectMode
                    hideButton
                  />
                  {/* The footer button stays, disabled, for the demo seller
                      and admin; this says why, above the fold of the body. */}
                  {demoReadOnly && <DemoBuyerOnlyNotice className="mt-3" />}
                  {/* Key facts, not a second product page: the first few rows
                      of the same specification list the product page renders,
                      in the same order, with a link out for the rest. A modal
                      opened to add something to the cart should not hide
                      content behind its own tabs. */}
                  {/* The seller's delivery estimate and return window, the same
                      two the product page shows. A buyer deciding inside the
                      modal is making the same decision, so they get the same
                      facts rather than having to open the full page for them. */}
                  <SellerPromises
                    policy={product.sellerPolicy}
                    className="mt-3 border-t border-border/50 pt-2 [&_p]:text-xs"
                  />
                  {specRows.length > 0 && (
                    <div className="mt-3 border-t border-border/50 pt-2">
                      {/* No "view all details" link here: the modal already
                          renders one per breakpoint - desktop under the media
                          column, mobile in the footer next to Cancel. */}
                      <ProductSpecifications
                        rows={specRows}
                        limit={QUICK_VIEW_SPEC_ROWS}
                        dense
                        className="text-xs"
                      />
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {/* Footer: Add to Cart (always) + mobile-only actions */}
            <div className="px-3.5 pt-2.5 pb-3 border-t border-border/50 space-y-1.5 shrink-0">
              {isLoading ? (
                <Skeleton className="h-8 w-full" />
              ) : product ? (
                <>
                  {/* Quantity on its own row - sharing a row with the button
                      squeezes the label out of the dialog on narrow widths. */}
                  {!isOutOfStock && isAllSelected && !demoReadOnly && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">
                        {tCart("quantity")}
                      </span>
                      <QuantityStepper
                        value={qty}
                        onChange={setQuantity}
                        max={availableToAdd}
                        size="sm"
                      />
                    </div>
                  )}
                  {/*
                    The label carries a formatted price, so the button's content
                    width is not known up front. The button centres its content
                    and the dialog clips the overflow, so on a narrow dialog the
                    icon lost its left half and the badge its right half.

                    Nothing is hidden to fix that - the width is recovered
                    instead. The button's own size class already supplies
                    `gap-1.5` and `px-2.5`, so the icon's `mr-1.5` and the
                    badge's `ml-1.5` were doubling the spacing (12px wasted),
                    and a smaller type size on mobile frees ~30px more. That is
                    more than the overflow was. `flex-wrap` plus a `min-h` is
                    the graceful floor: on a truly tiny width the badge drops to
                    a second line inside the button rather than being cut, and
                    the label wraps instead of truncating a price.
                  */}
                  <Button
                    className="w-full min-h-8 h-auto py-1 flex-wrap gap-y-0.5 text-xs sm:text-sm relative min-w-0"
                    onClick={handleAdd}
                    disabled={isOutOfStock || !isAllSelected || demoReadOnly}
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    <span className="min-w-0 whitespace-normal">
                      {!isAllSelected
                        ? tCart("selectAllOptions")
                        : isOutOfStock
                          ? tCart("outOfStockBtn")
                          : tCart("addToCart", {
                              price: formatPrice(displayPrice * qty, currency, locale),
                            })}
                    </span>
                    {isOnSale && !isOutOfStock && isAllSelected && (
                      <span className="shrink-0 bg-primary-foreground/20 text-primary-foreground text-[10px] font-bold px-1 py-0.5 rounded-full">
                        -{salePct}%
                      </span>
                    )}
                  </Button>

                  {/* Mobile-only: View Details + Cancel */}
                  <div className="flex sm:hidden items-center justify-between">
                    <Link
                      href={{
                        pathname: "/products/[slug]",
                        params: {
                          slug: fullDetailsSlug,
                        },
                      }}
                      onClick={handleOpenFullDetails}
                      className={`flex items-center gap-1 text-xs text-primary hover:underline ${pressText}`}
                    >
                      <ExternalLink className="h-3 w-3" />
                      {t("viewFullDetails")}
                    </Link>
                    <button
                      onClick={handleClose}
                      className={`text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer ${pressText}`}
                    >
                      {t("cancel")}
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}