import { describe, expect, it } from "vitest";
import type { MoneySet } from "@/lib/money";
import { buildVariantPicker } from "./variantPicker";

const label = (en: string) => [{ locale: "en", label: en }];
const color = { key: "color", order: 0, translations: label("Color") };
const size = { key: "size", order: 1, translations: label("Size") };
const opt = (value: string, order: number) => ({ value, order, translations: label(value[0].toUpperCase() + value.slice(1)) });
const usd = (cents: number): MoneySet => ({ primary: "usd", amounts: { usd: cents }, authored: ["usd"], rates: {} as MoneySet["rates"] });

const PRODUCT = { effectiveRuleId: null, effectiveCompareAtPriceMoney: usd(30000), compareAtPriceMoney: usd(30000) };

let n = 0;
const variant = (
  stock: number,
  axes: [string, typeof color, ReturnType<typeof opt>][],
  { sku = null, price = 20000, compareAt = null }: { sku?: string | null; price?: number; compareAt?: number | null } = {},
) => ({
  id: `variant-${++n}`,
  sku,
  stock,
  effectivePrice: price,
  effectivePriceMoney: usd(price),
  effectiveCompareAtPrice: compareAt,
  effectiveCompareAtPriceMoney: compareAt == null ? null : usd(compareAt),
  effectiveRuleId: null,
  effectiveRuleLabel: null,
  effectiveUntil: null,
  attributeValues: axes.map(([attributeId, attribute, option]) => ({ id: `av-${++n}`, attributeId, attribute, option })),
});

describe("buildVariantPicker", () => {
  it("is null for a product without variants", () => {
    expect(buildVariantPicker([], PRODUCT)).toBeNull();
  });

  it("orders axes and pills by the attribute library and opens on the first in-stock variant", () => {
    // Stored out of pill order, the first one sold out: the picker still opens
    // on black (the first pill), as AddToCart does.
    const picker = buildVariantPicker(
      [
        variant(5, [["c", color, opt("blue", 2)]]),
        variant(0, [["c", color, opt("white", 1)]]),
        variant(34, [["c", color, opt("black", 0)]]),
      ],
      PRODUCT,
    );
    expect(picker?.options.map((o) => o.values.map((v) => v.value))).toEqual([["black", "white", "blue"]]);
    expect(picker?.selected).toEqual({ c: "black" });
    expect(picker?.activeStock).toBe(34);
    expect(picker?.manualLabels).toEqual([]);
  });

  it("selects across axes in pill order", () => {
    const picker = buildVariantPicker(
      [
        variant(3, [["s", size, opt("m", 1)], ["c", color, opt("red", 0)]]),
        variant(0, [["s", size, opt("s", 0)], ["c", color, opt("red", 0)]]),
      ],
      PRODUCT,
    );
    expect(picker?.options.map((o) => o.id)).toEqual(["c", "s"]);
    expect(picker?.selected).toEqual({ c: "red", s: "m" });
    expect(picker?.activeStock).toBe(3);
  });

  it("selects nothing and draws no stock line or variant price when every variant is sold out", () => {
    const picker = buildVariantPicker([variant(0, [["c", color, opt("black", 0)]])], PRODUCT);
    expect(picker?.selected).toEqual({});
    expect(picker?.activeStock).toBeNull();
    expect(picker?.active).toBeNull();
  });

  it("prices the opening variant, with the product's was-price when it has none of its own", () => {
    const own = buildVariantPicker([variant(2, [["c", color, opt("black", 0)]], { price: 22411, compareAt: 30150 })], PRODUCT);
    expect(own?.active).toEqual({ priceMoney: usd(22411), compareAtPriceMoney: usd(30150) });
    const inherited = buildVariantPicker([variant(2, [["c", color, opt("black", 0)]], { price: 22411 })], PRODUCT);
    expect(inherited?.active?.priceMoney).toEqual(usd(22411));
    expect(inherited?.active?.compareAtPriceMoney).toEqual(usd(30000));
  });

  it("gives the price range only when the variants' prices differ", () => {
    const same = buildVariantPicker(
      [variant(1, [["c", color, opt("black", 0)]]), variant(1, [["c", color, opt("white", 1)]])],
      PRODUCT,
    );
    expect(same?.priceRange).toBeNull();
    const ranged = buildVariantPicker(
      [
        variant(1, [["c", color, opt("black", 0)]], { price: 22411 }),
        variant(1, [["c", color, opt("white", 1)]], { price: 21406 }),
        variant(1, [["c", color, opt("blue", 2)]], { price: 25000 }),
      ],
      PRODUCT,
    );
    expect(ranged?.priceRange).toEqual({ min: usd(21406), max: usd(25000) });
  });

  it("labels axis-less variants as AddToCart does and selects none of them", () => {
    const manual = variant(9, [], { sku: "BUNDLE-2" });
    const unnamed = variant(4, []);
    const picker = buildVariantPicker([manual, unnamed], PRODUCT);
    expect(picker?.options).toEqual([]);
    expect(picker?.manualLabels).toEqual(["BUNDLE-2", `Variant ${unnamed.id.slice(-4)}`]);
    expect(picker?.activeStock).toBeNull();
  });
});
