"use client";

import { useParams } from "next/navigation";
import { Skeleton, SkeletonCopy } from "@/components/ui/skeleton";
import { productHeaderHint } from "@/features/products/productPageHint";

/**
 * The description tab's paragraph while the product page loads. With the text
 * the clicked card recorded it is <ProductDetailLayout>'s own paragraph
 * (`max-w-3xl whitespace-pre-line`) holding that text transparent, so it is as
 * many lines as the loaded one at every width - a short description used to
 * leave the reviews below it jumping up by the skeleton's extra lines. Opened
 * any other way it draws a typical paragraph: three lines on a desktop, six on
 * a phone, each one line box of the same type (h-lh).
 */
export function ProductDescriptionLoading() {
  const params = useParams<{ slug?: string }>();
  const description = productHeaderHint(params?.slug)?.description;

  if (description !== undefined) {
    return (
      <div className="pt-4 text-sm">
        <p className="max-w-3xl whitespace-pre-line">
          <SkeletonCopy>{description}</SkeletonCopy>
        </p>
      </div>
    );
  }
  return (
    <div className="pt-4 text-sm max-w-3xl">
      <div className="flex h-lh items-center"><Skeleton className="h-3 w-full" /></div>
      <div className="flex h-lh items-center"><Skeleton className="h-3 w-full" /></div>
      <div className="flex h-lh items-center sm:hidden"><Skeleton className="h-3 w-full" /></div>
      <div className="flex h-lh items-center sm:hidden"><Skeleton className="h-3 w-full" /></div>
      <div className="flex h-lh items-center sm:hidden"><Skeleton className="h-3 w-full" /></div>
      <div className="flex h-lh items-center"><Skeleton className="h-3 w-2/3" /></div>
    </div>
  );
}
