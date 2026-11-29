import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, it, expect } from "vitest";

const SRC = join(__dirname, "..", "..");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "generated" ? [] : files(p);
    return p.endsWith(".tsx") ? [p] : [];
  });
}

const loadings = files(SRC)
  .filter((f) => f.endsWith(`${sep}loading.tsx`))
  .map((file) => ({ rel: relative(SRC, file).split(sep).join("/"), text: readFileSync(file, "utf8") }));

describe("skeleton breadcrumbs", () => {
  // A trail of fixed-width bars put every chevron after the first in the wrong
  // place and never wrapped, so on a phone the whole page below it moved by a
  // line when the real trail arrived. Known crumbs are real text.
  it("draws no breadcrumb as a bar of a guessed width", () => {
    const offenders = files(SRC)
      .filter((f) => !f.endsWith(".test.ts"))
      .filter((f) => readFileSync(f, "utf8").includes("SkeletonBreadcrumbs"))
      .map((f) => relative(SRC, f).split(sep).join("/"));

    expect(
      offenders,
      "Render the real <Breadcrumbs seo={false}> with the translated crumbs, or <SkeletonTrail> for a crumb the route cannot know",
    ).toEqual([]);
  });

  it("gives no loading.tsx a hand-built bar trail", () => {
    const offenders = loadings
      .filter(({ text }) => /aria-label="Breadcrumb"/.test(text))
      .map(({ rel }) => rel);

    expect(offenders, "Use <Breadcrumbs seo={false}> or <SkeletonTrail>").toEqual([]);
  });
});
