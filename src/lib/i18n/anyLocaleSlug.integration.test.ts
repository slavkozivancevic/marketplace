import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import {
  prisma,
  resetDb,
  createOrganization,
  createProduct,
} from "../../../test/integration/helpers";
import { anyLocaleSlug } from "./anyLocaleSlug";

/**
 * A second client on the same test database that reports the SQL it sends, so
 * the plans below are of what Prisma actually generates from `anyLocaleSlug` -
 * not of a hand-written approximation of it.
 */
const captured: { query: string; params: string }[] = [];
const logging = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  log: [{ emit: "event", level: "query" }],
});
logging.$on("query", (e) => captured.push({ query: e.query, params: e.params }));

afterAll(async () => {
  await logging.$disconnect();
});

beforeEach(async () => {
  await resetDb();
  captured.length = 0;
});

function suffix() {
  return Math.random().toString(36).slice(2, 10);
}

/** Runs `run` on the logging client and returns the one statement it sent. */
async function sqlOf(run: (db: PrismaClient) => Promise<unknown>) {
  captured.length = 0;
  await run(logging);
  const selects = captured.filter((c) => /^\s*SELECT/i.test(c.query));
  expect(selects).toHaveLength(1);
  return { query: selects[0].query, params: JSON.parse(selects[0].params) as unknown[] };
}

const CATALOGUE_SIZE = 2000;

/**
 * A catalogue big enough for the planner to choose the way it does in
 * production, with fresh statistics. On empty tables every plan costs about
 * the same, and which one Postgres picks then depends on whatever statistics
 * earlier test files left behind: the product-page lookup passed locally and
 * on its own PR, then drove from `Product` instead on the next CI run. Seeding
 * rows and running ANALYZE makes the plan the one a real catalogue gets.
 */
async function seedCatalogue() {
  const org = await createOrganization();
  const template = await createProduct({ organizationId: org.id });
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Product"
    SELECT (jsonb_populate_record(NULL::"Product",
      to_jsonb(p) || jsonb_build_object('id', 'seed-p-' || g))).*
    FROM "Product" p, generate_series(1, ${CATALOGUE_SIZE}) g
    WHERE p.id = '${template.id}'`);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "ProductTranslation" (id, "productId", locale, title, slug, description)
    SELECT 'seed-pt-' || l || '-' || g, 'seed-p-' || g, l, 'T' || g, 'seed-' || l || '-' || g, 'd'
    FROM generate_series(1, ${CATALOGUE_SIZE}) g, unnest(ARRAY['en', 'sr', 'de', 'es']) l`);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Brand" (id, "updatedAt")
    SELECT 'seed-b-' || g, now() FROM generate_series(1, ${CATALOGUE_SIZE}) g`);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "BrandTranslation" (id, "brandId", locale, name, slug)
    SELECT 'seed-bt-' || l || '-' || g, 'seed-b-' || g, l, 'B' || g, 'seed-' || l || '-' || g
    FROM generate_series(1, ${CATALOGUE_SIZE}) g, unnest(ARRAY['en', 'sr', 'de', 'es']) l`);
  await prisma.$executeRawUnsafe(
    `ANALYZE "Product", "ProductTranslation", "Brand", "BrandTranslation"`,
  );
}

/**
 * The plan Postgres actually chooses for a captured statement. The question is
 * whether it SEEKS the `(locale, slug)` index, which needs a condition on the
 * index's leading column: slug alone can at best walk the whole index.
 */
async function planOf({ query, params }: { query: string; params: unknown[] }) {
  const rows = await prisma.$queryRawUnsafe<{ "QUERY PLAN": string }[]>(`EXPLAIN ${query}`, ...params);
  return rows.map((r) => r["QUERY PLAN"]).join("\n");
}

const SEEK = /Index Cond: \(\(?(?:\w+\.)?"?locale"? = ANY/;

describe("anyLocaleSlug", () => {
  it("finds a slug that exists only in another locale", async () => {
    const base = suffix();
    const brand = await prisma.brand.create({
      data: {
        translations: {
          create: [
            { locale: "en", name: "River", slug: `river-${base}` },
            { locale: "sr", name: "Reka", slug: `reka-${base}` },
          ],
        },
      },
    });

    const row = await prisma.brandTranslation.findFirst({
      where: anyLocaleSlug(`reka-${base}`),
      select: { brandId: true },
    });
    expect(row?.brandId).toBe(brand.id);

    const missing = await prisma.brandTranslation.findFirst({
      where: anyLocaleSlug(`no-such-${base}`),
      select: { brandId: true },
    });
    expect(missing).toBeNull();
  });

  describe("on a seeded catalogue", () => {
    beforeEach(seedCatalogue, 60_000);

    it("lets the brand/category lookup seek the (locale, slug) index", async () => {
      const plan = await planOf(
        await sqlOf((db) =>
          db.brandTranslation.findFirst({ where: anyLocaleSlug("x"), select: { brandId: true } }),
        ),
      );
      expect(plan).toContain("BrandTranslation_locale_slug_key");
      expect(plan).toMatch(SEEK);

      // Control: the same lookup on slug alone, on the same data, does not
      // seek - so the assertion above can fail, and is not true of any plan.
      const slugOnly = await planOf(
        await sqlOf((db) =>
          db.brandTranslation.findFirst({ where: { slug: "x" }, select: { brandId: true } }),
        ),
      );
      expect(slugOnly).not.toMatch(SEEK);
    });

    it("lets the proxy's product lookup (a relation filter) seek it too", async () => {
      const plan = await planOf(
        await sqlOf((db) =>
          db.product.findFirst({
            where: { status: "PUBLISHED", deletedAt: null, translations: { some: anyLocaleSlug("x") } },
            select: { id: true },
          }),
        ),
      );
      expect(plan).toContain("ProductTranslation_locale_slug_key");
      expect(plan).toMatch(SEEK);
    });

    it("lets the product page's published-only lookup seek it too", async () => {
      const plan = await planOf(
        await sqlOf((db) =>
          db.productTranslation.findFirst({
            where: { ...anyLocaleSlug("x"), product: { status: "PUBLISHED", deletedAt: null } },
            select: { productId: true },
          }),
        ),
      );
      expect(plan).toContain("ProductTranslation_locale_slug_key");
      expect(plan).toMatch(SEEK);
    });
  });
});
