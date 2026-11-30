import {
  marketRulesInclude,
  marketRulesOf,
  publicMoneyFields,
  publicVariantMoneyFields,
  schedulePricing,
  withoutEffective,
} from "@/features/pricing/db/projection";
import { Prisma } from "@/generated/prisma/client";
import { SUPPORTED_LOCALES } from "@/i18n/config";
import { getLabel } from "@/features/attributes/utils/translations";
import type {
  PublicProductRaw,
  SerializedPublicProduct,
  CompatProductOption,
  CompatVariantOptionValue,
} from "@/types/types";

/**
 * Shared Prisma include for fetching a public product under the unified variant
 * model. Variant axis values live on `variants[].attributeValues` (controlled
 * AttributeOption vocabulary).
 */
export const publicProductInclude = {
  translations: true,
  // Product-level attribute values (the specification table), as opposed to
  // the variant axis values below. Labels come along so the storefront can
  // render without a second lookup; `attribute.order` drives row order,
  // `option.order` the order of the labels joined inside a MULTI_SELECT row,
  // and `unit` the suffix on RANGE values.
  attributeValues: {
    include: {
      attribute: {
        select: {
          id: true,
          key: true,
          type: true,
          unit: true,
          order: true,
          translations: true,
        },
      },
      option: { select: { id: true, value: true, order: true, translations: true } },
    },
  },
  // `id` breaks ties so equal `order` values sort deterministically (legacy
  // rows written before the insert-order fix could share an `order`).
  media: { orderBy: [{ order: "asc" }, { id: "asc" }] },
  variants: {
    orderBy: { order: "asc" },
    include: {
      attributeValues: {
        include: {
          // `order` on both sides drives the axis and chip order in
          // `buildCompatOptions`. Without it the storefront has nothing to sort
          // by and falls back to the order variants happen to be stored in.
          attribute: { select: { id: true, key: true, order: true, translations: true } },
          option: { select: { id: true, value: true, order: true, translations: true } },
        },
      },
      media: { orderBy: { order: "asc" }, include: { media: true } },
    },
  },
  brand: { select: { id: true, logoUrl: true, logoUrlDark: true, logoBackdrop: true, logoBackdropDark: true, translations: true } },
  tags: { include: { tag: { select: { id: true, translations: true } } } },
  // Viewer-neutral; the product page applies the viewer's market.
  ...marketRulesInclude,
} satisfies Prisma.ProductInclude;

type LabelRow = { locale: string; label: string };

/**
 * The least of a variant these builders read: its axis values with their
 * attribute and option labels. A full public product's variant has it, and so
 * does the slim card row (`listItemInclude`), which builds the variant picker
 * the product page skeleton draws.
 */
export type AxisVariant = {
  attributeValues: readonly {
    id: string;
    attributeId: string;
    attribute: { key: string; order: number; translations: readonly LabelRow[] };
    option: { value: string; order: number; translations: readonly LabelRow[] };
  }[];
};
type AxisValue = AxisVariant["attributeValues"][number];

/**
 * Synthesizes the legacy `product.options` shape from the distinct
 * variant-defining attributes used across a product's variants, so the existing
 * storefront UI (purchase section, cart, quick view) renders unchanged.
 */
export function buildCompatOptions(
  variants: readonly AxisVariant[],
): CompatProductOption[] {
  const attrs = new Map<
    string,
    { id: string; attr: AxisValue["attribute"]; options: Map<string, AxisValue["option"]> }
  >();

  for (const v of variants) {
    for (const av of v.attributeValues) {
      let entry = attrs.get(av.attributeId);
      if (!entry) {
        entry = { id: av.attributeId, attr: av.attribute, options: new Map() };
        attrs.set(av.attributeId, entry);
      }
      if (!entry.options.has(av.option.value)) {
        entry.options.set(av.option.value, av.option);
      }
    }
  }

  // Display order comes from the attribute library (`Attribute.order` for the
  // axes, `AttributeOption.order` for the chips), never from the order the
  // variants were collected in above. Variant rows carry whatever order they
  // were created in - seeded and script-written products get an arbitrary
  // permutation - which is how sizes ended up rendering as "XL, L, M".
  // `key` / `value` break ties so equal `order` values still sort
  // deterministically instead of drifting between requests.
  const result: CompatProductOption[] = [];
  const sortedAttrs = [...attrs.values()].sort(
    (a, b) => a.attr.order - b.attr.order || a.attr.key.localeCompare(b.attr.key),
  );
  for (const { id, attr, options } of sortedAttrs) {
    const sortedOptions = [...options.values()].sort(
      (a, b) => a.order - b.order || a.value.localeCompare(b.value),
    );
    const translations = SUPPORTED_LOCALES.map((loc) => {
      const values: Record<string, string> = {};
      for (const opt of sortedOptions) values[opt.value] = getLabel(opt.translations, loc);
      return { locale: loc, name: getLabel(attr.translations, loc), values };
    });
    result.push({
      id,
      translations,
      values: sortedOptions.map((opt) => ({ value: opt.value })),
    });
  }
  return result;
}

export function buildCompatVariantOptionValues(
  v: AxisVariant,
): CompatVariantOptionValue[] {
  return v.attributeValues.map((av) => ({
    id: av.id,
    optionId: av.attributeId,
    value: av.option.value,
  }));
}

/** Serializes a raw public product into the back-compat storefront shape. */
export function serializePublicProduct(
  product: PublicProductRaw,
): SerializedPublicProduct {
  // Storefront payload: the price shown and charged right now (dynamic pricing
  // folded in), under the names the product page and cart already read.
  const { priceRules, marketRuleClocks, ...productRest } = product;
  return {
    ...withoutEffective(productRest),
    ...publicMoneyFields(product),
    marketRules: marketRulesOf({ priceRules, marketRuleClocks }),
    schedule: schedulePricing(product),
    options: buildCompatOptions(product.variants),
    variants: product.variants.map((v) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { attributeValues, ...rest } = v;
      return {
        ...withoutEffective(rest),
        ...publicVariantMoneyFields(v, product),
        schedule: schedulePricing(v),
        optionValues: buildCompatVariantOptionValues(v),
      };
    }),
  };
}
