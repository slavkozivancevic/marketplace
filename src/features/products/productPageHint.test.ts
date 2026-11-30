import { describe, expect, it } from "vitest";
import {
  productMediaCountHint,
  productPurchaseHint,
  rememberProductMediaCount,
  rememberProductPurchase,
  type ProductPurchaseHint,
} from "./productPageHint";

describe("productPageHint", () => {
  it("returns the count recorded for a slug", () => {
    rememberProductMediaCount("leather-backpack", 3);
    expect(productMediaCountHint("leather-backpack")).toBe(3);
  });

  it("matches an encoded route param to the raw slug", () => {
    rememberProductMediaCount("kožni-ranac", 1);
    expect(productMediaCountHint(encodeURIComponent("kožni-ranac"))).toBe(1);
  });

  it("has no hint for an unknown slug, a missing slug or a missing count", () => {
    rememberProductMediaCount("no-count", undefined);
    expect(productMediaCountHint("no-count")).toBeUndefined();
    expect(productMediaCountHint("never-seen")).toBeUndefined();
    expect(productMediaCountHint(undefined)).toBeUndefined();
  });

  it("keeps the purchase-card facts per slug, decoded", () => {
    const hint: ProductPurchaseHint = {
      brandName: null,
      isBestseller: true,
      price: "$15.07",
      compareAt: null,
      discountPct: null,
      warrantyMonths: 12,
      freeDelivery: null,
      leadTime: null,
      hasVariants: false,
      stock: 7,
    };
    rememberProductPurchase("termos-boca", hint);
    expect(productPurchaseHint(encodeURIComponent("termos-boca"))).toEqual(hint);
    expect(productPurchaseHint("never-seen")).toBeUndefined();
    expect(productPurchaseHint(undefined)).toBeUndefined();
  });

  it("keeps a variant product's picker with the purchase facts", () => {
    const hint: ProductPurchaseHint = {
      brandName: "Nokia",
      isBestseller: false,
      price: "$899.00",
      compareAt: "$999.00",
      discountPct: 10,
      warrantyMonths: 24,
      freeDelivery: null,
      leadTime: { min: 2, max: 5 },
      hasVariants: true,
      stock: null,
      tags: ["new", "staff-pick"],
      variants: {
        priceRange: { min: "$214.06", max: "$250.00" },
        options: [{ name: "Color", selected: "Black", values: ["Black", "White", "Blue"] }],
        manualLabels: [],
        activeStock: 34,
      },
    };
    rememberProductPurchase("aurora-x1", hint);
    expect(productPurchaseHint("aurora-x1")).toEqual(hint);
  });
});
