import { getTranslations } from "next-intl/server";
import { ProductPageLoadingHeader } from "@/features/products/components/ProductPageLoadingHeader";
import { Footer } from "@/components/layout/footer";
import { ProductGallerySkeleton } from "@/features/products/components/ProductGallerySkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductPurchaseLoadingCard } from "@/features/products/components/ProductPurchaseLoadingCard";

/**
 * Mirrors the real product detail page box for box, measured against a
 * typical catalogue product (brand, tags, warranty, one option, in stock):
 *   header  - Breadcrumbs + PageHeader with the short description under the
 *             title and the "Back to products" outline button on the right
 *   left    - ProductImageCarousel: the h-96 main frame and, for two or more
 *             items, the 64px thumbnail strip (ProductGallerySkeleton - the
 *             count comes from the link that started the navigation)
 *   right   - ProductPurchaseLoadingCard: ProductPurchaseSection's Card,
 *             drawing only the rows the clicked card says this product has
 *   below   - description / specifications tabs (space-y-10 under the grid),
 *             then the reviews section (mt-12). The related / recently-viewed
 *             carousels are data-dependent, so no skeleton - promising content
 *             that may never come is worse than none.
 * Change the real page and this file together, and re-measure.
 */
export default async function ProductDetailLoading() {
  const t = await getTranslations("products");
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ProductPageLoadingHeader />
      <div className="flex-1 overflow-y-auto min-h-0 flex flex-col">
        <div className="flex-1 px-6 pb-6">
          <div className="space-y-10">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Gallery: main frame + thumbnail strip */}
              <div className="space-y-4">
                <ProductGallerySkeleton />
              </div>

              {/* Purchase card */}
              <ProductPurchaseLoadingCard />
            </div>

            {/* Description / specifications tabs */}
            {/* Tabs root is flex-col gap-2; TabsContent is text-sm pt-4. */}
            <div className="flex flex-col gap-2">
              {/* <TabsList> (`h-8 p-[3px] bg-muted`) with both triggers, their
                  real labels transparent. The specifications tab shows for
                  any product with a brand, warranty, origin or attribute -
                  nearly all of them. */}
              <div className="inline-flex h-8 w-fit items-center justify-center rounded-lg bg-muted p-0.75">
                {[t("tabDescription"), t("tabSpecifications")].map((label) => (
                  <div
                    key={label}
                    data-slot="skeleton"
                    className="flex h-[calc(100%-1px)] flex-1 animate-pulse items-center justify-center rounded-md border border-transparent bg-background/60 px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-transparent select-none"
                  >
                    {label}
                  </div>
                ))}
              </div>
              {/* The description paragraph: three lines on a desktop, six on a
                  phone; each row is one line box of the same type (h-lh). */}
              <div className="pt-4 text-sm max-w-3xl">
                <div className="flex h-lh items-center"><Skeleton className="h-3 w-full" /></div>
                <div className="flex h-lh items-center"><Skeleton className="h-3 w-full" /></div>
                <div className="flex h-lh items-center sm:hidden"><Skeleton className="h-3 w-full" /></div>
                <div className="flex h-lh items-center sm:hidden"><Skeleton className="h-3 w-full" /></div>
                <div className="flex h-lh items-center sm:hidden"><Skeleton className="h-3 w-full" /></div>
                <div className="flex h-lh items-center"><Skeleton className="h-3 w-2/3" /></div>
              </div>
            </div>
          </div>

          {/* Reviews section (always present under the grid): its title and
              the one-line empty state most products show. */}
          <div className="mt-12 space-y-6">
            <Skeleton className="h-7 w-44" />
            <div className="flex h-5 items-center">
              <Skeleton className="h-4 w-48" />
            </div>
          </div>
        </div>
        <Footer />
      </div>
    </div>
  );
}
