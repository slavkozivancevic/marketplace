"use client";

import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton, SkeletonCopy } from "@/components/ui/skeleton";
import { formatRating } from "@/lib/i18n/numbers";
import { productHeaderHint } from "@/features/products/productPageHint";

/** More than any screen shows below the purchase card; the rest is below the fold. */
const MAX_CARDS = 10;

/**
 * <ProductReviewsSection> while the product page loads. With the rating the
 * clicked card recorded it is that product's section: the heading with its
 * stars and "4.5 (3 reviews)", then one <ReviewList> card per approved review
 * (the list is every approved review, counted for the card on the server). A
 * card's comment is not on the product card, so each is drawn with a
 * one-line comment, the common case. With no reviews, or opened any other way,
 * it is the heading over the "No reviews yet." line.
 */
export function ProductReviewsLoading() {
  const t = useTranslations("reviews");
  const locale = useLocale();
  const params = useParams<{ slug?: string }>();
  const rating = productHeaderHint(params?.slug)?.rating;
  const count = rating?.count ?? 0;
  const cards = rating?.cards ?? 0;

  return (
    <div aria-hidden className="space-y-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-xl font-semibold">
          <SkeletonCopy>{t("heading")}</SkeletonCopy>
        </h2>
        {rating && count > 0 && (
          <div className="flex items-center gap-2">
            <Stars size={18} />
            <span className="whitespace-nowrap text-sm">
              <SkeletonCopy>
                {formatRating(rating.avg, locale)} ({t("countLabel", { count })})
              </SkeletonCopy>
            </span>
          </div>
        )}
      </div>

      {cards > 0 ? (
        <div className="space-y-3">
          {Array.from({ length: Math.min(cards, MAX_CARDS) }, (_, i) => (
            <Card key={i}>
              <CardContent className="pt-4">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Stars size={14} />
                    <span className="flex h-5 items-center">
                      <Skeleton className="h-3.5 w-28" />
                    </span>
                  </div>
                  <span className="flex h-4 items-center">
                    <Skeleton className="h-3 w-20" />
                  </span>
                  <p className="flex h-5 items-center">
                    <Skeleton className="h-3.5 w-40" />
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <p className="text-sm">
          <SkeletonCopy>{t("noReviews")}</SkeletonCopy>
        </p>
      )}
    </div>
  );
}

/** <StarRating>'s row: five `size` stars, `gap-0.5`. */
function Stars({ size }: { size: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="shrink-0 rounded-sm" style={{ width: size, height: size }} />
      ))}
    </div>
  );
}
