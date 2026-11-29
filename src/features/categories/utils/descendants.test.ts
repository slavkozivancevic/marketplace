import { describe, it, expect } from "vitest";
import { collectDescendantIds } from "./descendants";

const rows = [
  { id: "shoes", parentId: null },
  { id: "sneakers", parentId: "shoes" },
  { id: "running", parentId: "sneakers" },
  { id: "boots", parentId: "shoes" },
  { id: "fashion", parentId: null },
  { id: "shirts", parentId: "fashion" },
];

describe("collectDescendantIds", () => {
  it("returns children and grandchildren, not the category itself", () => {
    expect([...collectDescendantIds("shoes", rows)].sort()).toEqual(["boots", "running", "sneakers"]);
  });

  it("leaves other departments alone", () => {
    expect(collectDescendantIds("shoes", rows).has("shirts")).toBe(false);
  });

  it("is empty for a leaf", () => {
    expect(collectDescendantIds("running", rows).size).toBe(0);
  });

  it("terminates on a loop that is already in the data", () => {
    const looped = [
      { id: "a", parentId: "b" },
      { id: "b", parentId: "a" },
      { id: "c", parentId: "b" },
    ];
    expect([...collectDescendantIds("a", looped)].sort()).toEqual(["b", "c"]);
  });
});
