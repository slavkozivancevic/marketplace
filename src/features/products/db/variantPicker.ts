import { firstInStockVariant } from "@/features/cart/utils/defaultVariant";
import { publicVariantMoneyFields, type EffectiveColumns } from "@/features/pricing/db/projection";
import type { MoneySet } from "@/lib/money";
import type { VariantPicker } from "@/types/types";
import { buildCompatOptions, buildCompatVariantOptionValues, type AxisVariant } from "./variantCompat";

type PickerVariant = AxisVariant &
  EffectiveColumns & { id: string; sku: string | null; stock: number };

/** What a variant's "was" price falls back to: the product's, as the page reads it. */
type PickerProduct = {
  effectiveRuleId: string | null;
  effectiveCompareAtPriceMoney: unknown;
  /** The product's public compare-at set (`publicMoneyFields`). */
  compareAtPriceMoney: MoneySet | null;
};

/**
 * What `AddToCart`'s picker and the purchase card's price show when the
 * product page first renders, from a card row's variants. The same steps the
 * page takes, with the same helpers, so the skeleton and the page cannot
 * disagree: the axes in library order, the first in-stock variant in pill
 * order selected, that variant's stock and price (with the product's "was"
 * price when it has none of its own), the "variants from X to Y" range when
 * their prices differ, and the axis-less ("manual") variants' labels. Null for
 * a product without variants.
 */
export function buildVariantPicker(
  variants: readonly PickerVariant[],
  product: PickerProduct,
): VariantPicker | null {
  if (variants.length === 0) return null;
  const priced = variants.map((v) => ({ v, money: publicVariantMoneyFields({ ...v, costPrice: null }, product) }));
  const options = buildCompatOptions(variants);
  const optionVariants = priced
    .filter(({ v }) => v.attributeValues.length > 0)
    .map((p) => ({ ...p, stock: p.v.stock, optionValues: buildCompatVariantOptionValues(p.v) }));
  const first = options.length > 0 ? firstInStockVariant(options, optionVariants) : undefined;

  // The page compares the shown amounts; the USD mirror orders them the same way.
  const byPrice = [...priced].sort((a, b) => a.money.price - b.money.price);
  const min = byPrice[0];
  const max = byPrice[byPrice.length - 1];

  return {
    options,
    selected: Object.fromEntries((first?.optionValues ?? []).map((ov) => [ov.optionId, ov.value])),
    activeStock: first ? first.stock : null,
    active: first
      ? {
          priceMoney: first.money.priceMoney,
          compareAtPriceMoney:
            first.money.compareAtPrice == null ? product.compareAtPriceMoney : first.money.compareAtPriceMoney,
        }
      : null,
    priceRange: max.money.price > min.money.price ? { min: min.money.priceMoney, max: max.money.priceMoney } : null,
    manualLabels: variants
      .filter((v) => v.attributeValues.length === 0)
      .map((v) => v.sku ?? `Variant ${v.id.slice(-4)}`),
  };
}
