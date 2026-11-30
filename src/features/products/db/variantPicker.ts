import { firstInStockVariant } from "@/features/cart/utils/defaultVariant";
import {
  publicVariantMoneyFields,
  schedulePricing,
  type EffectiveColumns,
} from "@/features/pricing/db/projection";
import type { VariantPicker } from "@/types/types";
import { buildCompatOptions, buildCompatVariantOptionValues, type AxisVariant } from "./variantCompat";

type PickerVariant = AxisVariant &
  EffectiveColumns & { id: string; sku: string | null; stock: number; effectiveSince: Date | null };

/** What a variant's "was" price falls back to under a price rule: the product's, as the page reads it. */
type PickerProduct = { effectiveRuleId: string | null; effectiveCompareAtPriceMoney: unknown };

/**
 * What `AddToCart`'s picker shows when the product page first renders, from a
 * card row's variants. The same steps the page takes, with the same helpers,
 * so the skeleton and the page cannot disagree: the axes in library order, the
 * first in-stock variant in pill order selected, its stock, and the axis-less
 * ("manual") variants' labels. Each variant's viewer-neutral price rides along
 * (as `serializePublicProduct` writes it): the card puts them through the
 * viewer's market exactly as the page does, for the price row, the "price for
 * {country}" note and the "variants from X to Y" line. Null without variants.
 */
export function buildVariantPicker(
  variants: readonly PickerVariant[],
  product: PickerProduct,
): VariantPicker | null {
  if (variants.length === 0) return null;
  const options = buildCompatOptions(variants);
  const optionVariants = variants
    .filter((v) => v.attributeValues.length > 0)
    .map((v) => ({ id: v.id, stock: v.stock, optionValues: buildCompatVariantOptionValues(v) }));
  const first = options.length > 0 ? firstInStockVariant(options, optionVariants) : undefined;

  return {
    options,
    selected: Object.fromEntries((first?.optionValues ?? []).map((ov) => [ov.optionId, ov.value])),
    activeId: first?.id ?? null,
    activeStock: first ? first.stock : null,
    prices: variants.map((v) => {
      const money = publicVariantMoneyFields({ ...v, costPrice: null }, product);
      return {
        id: v.id,
        price: money.price,
        priceMoney: money.priceMoney,
        compareAtPrice: money.compareAtPrice,
        compareAtPriceMoney: money.compareAtPriceMoney,
        schedule: schedulePricing(v),
      };
    }),
    manualLabels: variants
      .filter((v) => v.attributeValues.length === 0)
      .map((v) => v.sku ?? `Variant ${v.id.slice(-4)}`),
  };
}
