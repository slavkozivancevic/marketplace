"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { productMediaCountHint } from "@/features/products/productPageHint";

/**
 * Gallery items drawn when nothing recorded the real count (a hard load, a
 * link from the cart or an order). Measured on the staging catalogue
 * (2026-11-13): 61% of products have two or more items, and two is the most
 * common count, so the strip is drawn with two thumbnails.
 */
const DEFAULT_MEDIA_COUNT = 2;

/** <CarouselPrevious> / <CarouselNext>'s look: a 36px round dark button, vertically centered. */
const ARROW =
  "pointer-events-none absolute top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/30 bg-black/55 text-white shadow-[0_4px_14px_rgba(0,0,0,0.4)]";

/**
 * <ProductImageCarousel> box for box: a `space-y-3` root holding the h-96 main
 * frame and, for two or more items, the `flex gap-2 flex-wrap` strip of 64px
 * thumbnails (one per item, so it wraps where the real one wraps). The count
 * comes from `productPageHint`, recorded by the link that started the
 * navigation.
 */
export function ProductGallerySkeleton({
  param = "slug",
  defaultCount = DEFAULT_MEDIA_COUNT,
}: {
  /** The route param the hint is keyed by: the storefront's `slug`, the
   *  dashboard and admin detail pages' product `id`. */
  param?: "slug" | "id";
  defaultCount?: number;
} = {}) {
  const t = useTranslations("products");
  const params = useParams<{ slug?: string; id?: string }>();
  const hinted = productMediaCountHint(params?.[param]);
  const count = hinted ?? defaultCount;

  return (
    <div className="space-y-3">
      {/* Over the frame, for two or more items, the gallery's own chrome: the
          arrows (the first slide's "previous" disabled) and the "1 of N" pill
          (<MediaCounter>). Without them both appeared on top of the photo the
          moment the page landed. The pill's text is real when the count was
          handed over, and held transparent when it is only the default guess. */}
      <div className="relative">
        <Skeleton className="h-96 w-full rounded-lg" />
        {count > 1 && (
          <>
            <span aria-hidden className={cn(ARROW, "left-2 opacity-40")}>
              <ChevronLeftIcon className="size-5" />
            </span>
            <span aria-hidden className={cn(ARROW, "right-2")}>
              <ChevronRightIcon className="size-5" />
            </span>
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums shadow-sm",
                hinted ? "text-white" : "text-transparent",
              )}
            >
              {t("mediaCounter", { current: 1, total: count })}
            </span>
          </>
        )}
      </div>
      {count > 1 && (
        <div className="flex gap-2 flex-wrap">
          {Array.from({ length: count }, (_, i) => (
            <Skeleton key={i} className="h-16 w-16 shrink-0 rounded" />
          ))}
        </div>
      )}
    </div>
  );
}
