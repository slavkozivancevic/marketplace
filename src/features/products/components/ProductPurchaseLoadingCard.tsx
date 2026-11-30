"use client";

import type { ReactNode } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton, SkeletonCopy } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  productPurchaseHint,
  type ProductPurchaseHint,
  type PurchaseVariantsHint,
} from "@/features/products/productPageHint";

/**
 * <ProductPurchaseSection>'s card while the product page loads: the same
 * <Card> and `CardContent` (`space-y-4`, `pt-6`, or `pt-4` under the
 * bestseller pill), row for row. When the card that was clicked recorded the
 * product (`productPurchaseHint`) only the rows that product has are drawn -
 * brand, warranty, free delivery and lead time exist for some products only -
 * with their real copy transparent, so every line wraps where the loaded one
 * does. Opened any other way it draws a typical product: brand, warranty, the
 * seller's delivery lines, one option row. A hinted variant product draws its
 * picker as the page opens it - option names, every pill, the selected values
 * and the stock line (`variantPicker` on the card). Tags are not on a card, so
 * a hinted product draws no tags row.
 */
export function ProductPurchaseLoadingCard() {
  const params = useParams<{ slug?: string }>();
  const hint = productPurchaseHint(params?.slug);
  return <PurchaseCard hint={hint ?? DEFAULT_HINT} hinted={!!hint} />;
}

const DEFAULT_HINT: ProductPurchaseHint = {
  brandName: null,
  isBestseller: false,
  price: "$00.00",
  compareAt: null,
  discountPct: null,
  warrantyMonths: 24,
  freeDelivery: null,
  leadTime: { min: 2, max: 5 },
  hasVariants: true,
  stock: null,
};

/** A trust line: the 16px icon and its text (`font-medium` for the warranty, as the page sets it). */
function Line({ children, medium = false }: { children: ReactNode; medium?: boolean }) {
  return (
    <p className="flex items-center gap-1.5 text-sm">
      <Skeleton className="size-4 shrink-0 rounded-sm" />
      <span className={cn(medium && "font-medium")}>
        <SkeletonCopy>{children}</SkeletonCopy>
      </span>
    </p>
  );
}

/**
 * <AddToCart>'s pill mode as the page opens it: per option its name (with
 * "- {selected}" when a variant is in stock) over a wrapping row of pills, the
 * axis-less variants' pills, then the opening variant's stock line. Real
 * labels, transparent, so every pill is as wide as the loaded one and the row
 * wraps where it does.
 */
function VariantPills({ variants }: { variants: PurchaseVariantsHint }) {
  const tCart = useTranslations("cart");
  const stock = variants.activeStock;
  return (
    <>
      {variants.options.map((option, i) => (
        <div key={i}>
          <p className="text-sm font-medium mb-2.5">
            <SkeletonCopy>{option.name}</SkeletonCopy>
            {option.selected && (
              <span className="font-normal ml-1.5">
                <SkeletonCopy>- {option.selected}</SkeletonCopy>
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            {option.values.map((value, j) => (
              <Pill key={j}>{value}</Pill>
            ))}
          </div>
        </div>
      ))}
      {variants.manualLabels.length > 0 && (
        <div>
          {variants.options.length > 0 && (
            <p className="text-sm font-medium mb-2.5">
              <SkeletonCopy>{tCart("otherVariants")}</SkeletonCopy>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {variants.manualLabels.map((label, j) => (
              <Pill key={j}>{label}</Pill>
            ))}
          </div>
        </div>
      )}
      {stock !== null && (
        <p className="text-sm">
          <SkeletonCopy>
            {stock > 5
              ? tCart("inStock", { count: stock })
              : stock > 0
                ? tCart("onlyLeft", { count: stock })
                : tCart("outOfStock")}
          </SkeletonCopy>
        </p>
      )}
    </>
  );
}

/** One option pill: <AddToCart>'s button box, its label transparent. */
function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="relative animate-pulse rounded-md border border-transparent bg-muted px-3 py-1.5 text-sm text-transparent select-none">
      {children}
    </span>
  );
}

function PurchaseCard({ hint, hinted }: { hint: ProductPurchaseHint; hinted: boolean }) {
  const t = useTranslations("products");
  const tCart = useTranslations("cart");

  const priceRow = (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-baseline gap-3 flex-wrap">
        {hinted ? (
          <>
            <span className="text-3xl font-bold">
              <SkeletonCopy>{hint.price}</SkeletonCopy>
            </span>
            {hint.compareAt && (
              <span className="text-xl">
                <SkeletonCopy>{hint.compareAt}</SkeletonCopy>
              </span>
            )}
            {hint.discountPct != null && (
              <Badge className="animate-pulse bg-muted text-transparent">-{hint.discountPct}%</Badge>
            )}
          </>
        ) : (
          <div className="flex h-9 items-center">
            <Skeleton className="h-8 w-40" />
          </div>
        )}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="size-8 rounded-full" />
      </div>
    </div>
  );

  const showBrand = hinted ? hint.brandName != null : true;

  return (
    <div className="space-y-6">
      <Card aria-hidden>
        <CardContent className={cn("space-y-4", hint.isBestseller ? "pt-4" : "pt-6")}>
          {hint.isBestseller ? (
            <div className="space-y-2">
              <Badge className="w-fit gap-1 animate-pulse bg-muted text-transparent">
                <span className="size-3.5" />
                {t("bestsellerBadge")}
              </Badge>
              {priceRow}
            </div>
          ) : (
            priceRow
          )}
          {/* <MarketPriceNote className="-mt-2">: the 12px pin and "Price for {country}". */}
          {hint.marketNote && (
            <p className="-mt-2 flex items-center gap-1 text-xs">
              <Skeleton className="size-3 shrink-0 rounded-sm" />
              <span className="truncate">
                <SkeletonCopy>{hint.marketNote}</SkeletonCopy>
              </span>
            </p>
          )}
          {/* "Variants from X to Y", when the variants' prices differ. */}
          {hint.variants?.priceRange && (
            <p className="text-sm">
              <SkeletonCopy>{t("variantPriceRange", hint.variants.priceRange)}</SkeletonCopy>
            </p>
          )}
          {showBrand && (
            <div className="flex items-center gap-2 text-sm">
              <span className="font-medium">
                <SkeletonCopy>{t("brandLabel")}</SkeletonCopy>
              </span>
              <Skeleton className="size-5 shrink-0 rounded-sm" />
              {hint.brandName ? (
                <span className="font-medium">
                  <SkeletonCopy>{hint.brandName}</SkeletonCopy>
                </span>
              ) : (
                <Skeleton className="h-3.5 w-24" />
              )}
            </div>
          )}
          {/* The "Tags" row: a label and one secondary <Badge> per tag. */}
          {hint.tags && hint.tags.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap text-sm">
              <span className="font-medium">
                <SkeletonCopy>{t("tagsLabel")}</SkeletonCopy>
              </span>
              {hint.tags.map((tag, i) => (
                <Badge key={i} variant="secondary" className="animate-pulse bg-muted text-transparent">
                  {tag}
                </Badge>
              ))}
            </div>
          )}
          <div className="space-y-1.5">
            {hint.warrantyMonths != null && hint.warrantyMonths > 0 && (
              <Line medium>{t("warrantyValue", { count: hint.warrantyMonths })}</Line>
            )}
            <div className="space-y-1.5">
              {hint.freeDelivery && <Line>{hint.freeDelivery}</Line>}
              {hint.leadTime && (
                <Line>
                  {hint.leadTime.min === hint.leadTime.max
                    ? t("deliveryEstimateExact", { count: hint.leadTime.min })
                    : t("deliveryEstimate", hint.leadTime)}
                </Line>
              )}
              <Line>{t("returnWindowValue", { count: 14 })}</Line>
            </div>
          </div>
          {/* AddToCart: option pills for a variant product, the stock line for
              a tracked variant-less one, then quantity + the add button. */}
          <div className="space-y-4">
            {hint.variants ? (
              <VariantPills variants={hint.variants} />
            ) : hint.hasVariants && (
              <div>
                <div className="mb-2.5 flex h-5 items-center">
                  <Skeleton className="h-3.5 w-24" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Skeleton className="h-8.5 w-20 rounded-md" />
                </div>
              </div>
            )}
            {!hint.hasVariants && hint.stock !== null && (
              <p className="text-sm">
                <SkeletonCopy>
                  {hint.stock > 5
                    ? tCart("inStock", { count: hint.stock })
                    : hint.stock > 0
                      ? tCart("onlyLeft", { count: hint.stock })
                      : tCart("outOfStock")}
                </SkeletonCopy>
              </p>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              {/* The stepper shows once a variant is picked and in stock - so
                  for a variant product, only when one is in stock. */}
              {(hint.variants
                ? (hint.variants.activeStock ?? 0) > 0
                : hint.stock === null || hint.stock > 0) && (
                <Skeleton className="h-9 w-28 rounded-md self-start sm:self-auto" />
              )}
              <Skeleton className="h-9 w-full sm:flex-1 rounded-lg" />
            </div>
          </div>
          <Skeleton className="h-8 w-full rounded-lg" />
        </CardContent>
      </Card>
      {/* A product sold without variants: the page's notice under the card. */}
      {hinted && !hint.hasVariants && (
        <Alert aria-hidden>
          <AlertTitle>
            <SkeletonCopy>{t("noVariants")}</SkeletonCopy>
          </AlertTitle>
          <AlertDescription>
            <SkeletonCopy>{t("noVariantsDesc")}</SkeletonCopy>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
