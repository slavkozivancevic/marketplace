import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const read = (rel: string) => readFileSync(join(__dirname, "..", "..", rel), "utf8");

/**
 * An image's loading shimmer covers the photograph and nothing else. A card
 * draws its brand chip, sale ribbon and wishlist button OVER the frame; a
 * shimmer that escaped above them made all three vanish until the photo
 * arrived, so a card that had just shown them in its skeleton lost them again.
 */
describe("image loading shimmer", () => {
  it("HoverImageCycler keeps its z-10 shimmer inside its own stacking context", () => {
    const src = read("components/product/HoverImageCycler.tsx");
    expect(src).toMatch(/"relative isolate overflow-hidden"/);
  });

  it("RetryImage draws its shimmer after the image with no z-index", () => {
    const src = read("components/RetryImage.tsx");
    const shimmer = src.match(/className="[^"]*skeleton-shimmer[^"]*"/g) ?? [];
    expect(shimmer).toHaveLength(1);
    expect(shimmer[0]).not.toMatch(/\bz-\d/);
    expect(src.indexOf(shimmer[0] ?? "")).toBeGreaterThan(src.lastIndexOf("<Image"));
  });

  // A gallery's arrows and its "1 of 4" counter sit over the slides. Before
  // embla moves the track there is no transform, so nothing contains a z-10
  // slide shimmer and it covered the arrows; on a thumbnail it hid the play
  // icon. Painted right after its image with no z-index, it stays under both.
  it.each([
    "components/product/ProductImageCarousel.tsx",
    "components/product/MediaLightbox.tsx",
    "features/products/components/QuickViewModal.tsx",
  ])("%s paints each shimmer right after its image, with no z-index", (file) => {
    const src = read(file);
    const shimmers = [...src.matchAll(/className="[^"]*skeleton-shimmer[^"]*"/g)];
    expect(shimmers.length).toBeGreaterThan(0);
    for (const m of shimmers) {
      expect(m[0]).not.toMatch(/\bz-\d/);
      const before = src.slice(0, m.index);
      expect(before.lastIndexOf("<RetryImage")).toBeGreaterThan(before.lastIndexOf("</CarouselItem>"));
      expect(before.lastIndexOf("<RetryImage")).toBeGreaterThan(before.lastIndexOf("</button>"));
    }
  });
});
