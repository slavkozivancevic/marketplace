import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, it, expect } from "vitest";
import { SUPPORTED_LOCALES } from "@/i18n/config";
import { anyLocaleSlug } from "./anyLocaleSlug";

const SRC = join(__dirname, "..", "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "generated" ? [] : sourceFiles(p);
    return /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
}

const sources = sourceFiles(SRC).map((file) => ({
  rel: relative(SRC, file).split(sep).join("/"),
  text: readFileSync(file, "utf8"),
}));

/**
 * A Prisma filter whose object STARTS with `slug` names no locale before it:
 * `where: { slug }`, `some: { slug: x, ... }`, `isId ? {...} : { slug }`. On
 * the translation tables and SlugHistory that walks the whole table, because
 * the slug index is `(locale, slug)` - see anyLocaleSlug.ts. Link params
 * (`params: { slug }`) are not filters and do not match.
 */
const SLUG_ONLY_FILTER = /(?:where|some):\s*\{\s*slug\b|\?\s*\{[^{}]*\}\s*:\s*\{\s*slug\s*\}/;

describe("anyLocaleSlug", () => {
  it("names every supported locale", () => {
    expect(anyLocaleSlug("x")).toEqual({ locale: { in: [...SUPPORTED_LOCALES] }, slug: "x" });
  });

  it("is used instead of a slug-only filter everywhere in src", () => {
    const offenders = sources
      .filter(({ text }) => SLUG_ONLY_FILTER.test(text))
      .map(({ rel }) => rel);

    expect(
      offenders,
      "Filter a slug in any locale with anyLocaleSlug(slug) from @/lib/i18n/anyLocaleSlug, or name the locale",
    ).toEqual([]);
  });

  it("recognises the shapes it guards against", () => {
    expect(SLUG_ONLY_FILTER.test("findFirst({ where: { slug }, select")).toBe(true);
    expect(SLUG_ONLY_FILTER.test("where: { slug: ref, product: {} }")).toBe(true);
    expect(SLUG_ONLY_FILTER.test("translations: { some: { slug } }")).toBe(true);
    expect(SLUG_ONLY_FILTER.test("where: isId ? { brandId: slug, locale: byId } : { slug },")).toBe(true);
    expect(SLUG_ONLY_FILTER.test("where: { locale, slug, product }")).toBe(false);
    expect(SLUG_ONLY_FILTER.test('href={{ pathname: "/brands/[slug]", params: { slug } }}')).toBe(false);
  });
});
