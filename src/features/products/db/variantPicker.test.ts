import { describe, expect, it } from "vitest";
import type { MoneySet } from "@/lib/money";
import { buildVariantPicker } from "./variantPicker";

const label = (en: string) => [{ locale: "en", label: en }];
const color = { key: "color", order: 0, translations: label("Color") };
const size = { key: "size", order: 1, translations: label("Size") };
const opt = (value: string, order: number) => ({ value, order, translations: label(value[0].toUpperCase() + value.slice(1)) });
const usd = (cents: number): MoneySet => ({ primary: "usd", amounts: { usd: cents }, authored: ["usd"], rates: {} as MoneySet["rates"] });

const PRODUCT = { effectiveRuleId: null, effectiveCompareAtPriceMoney: usd(30000) };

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
  effectiveSince: null,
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

  it("selects nothing and draws no stock line when every variant is sold out", () => {
    const picker = buildVariantPicker([variant(0, [["c", color, opt("black", 0)]])], PRODUCT);
    expect(picker?.selected).toEqual({});
    expect(picker?.activeId).toBeNull();
    expect(picker?.activeStock).toBeNull();
  });

  it("names the opening variant and carries every variant's neutral price, as the page's payload does", () => {
    const black = variant(2, [["c", color, opt("black", 0)]], { price: 22411, compareAt: 30150 });
    const white = variant(0, [["c", color, opt("white", 1)]], { price: 21406 });
    const picker = buildVariantPicker([white, black], PRODUCT);
    expect(picker?.activeId).toBe(black.id);
    expect(picker?.prices).toEqual([
      { id: white.id, price: 21406, priceMoney: usd(21406), compareAtPrice: null, compareAtPriceMoney: null, schedule: { ruleId: null, since: null } },
      { id: black.id, price: 22411, priceMoney: usd(22411), compareAtPrice: 30150, compareAtPriceMoney: usd(30150), schedule: { ruleId: null, since: null } },
    ]);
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
