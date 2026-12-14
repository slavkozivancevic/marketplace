import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { prisma, resetDb } from "../../../test/integration/helpers";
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

/**
 * The plan for a captured statement, with sequential scans priced out so the
 * answer does not depend on how few rows a test table holds: the question is
 * whether the `(locale, slug)` index can SEEK, which needs a condition on its
 * leading column. Slug alone can at best walk the whole index.
 */
async function planOf({ query, params }: { query: string; params: unknown[] }) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET LOCAL enable_seqscan = off");
    const rows = await tx.$queryRawUnsafe<{ "QUERY PLAN": string }[]>(`EXPLAIN ${query}`, ...params);
    return rows.map((r) => r["QUERY PLAN"]).join("\n");
  });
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

  it("lets the brand/category lookup seek the (locale, slug) index", async () => {
    const plan = await planOf(
      await sqlOf((db) =>
        db.brandTranslation.findFirst({ where: anyLocaleSlug("x"), select: { brandId: true } }),
      ),
    );
    expect(plan).toContain("BrandTranslation_locale_slug_key");
    expect(plan).toMatch(SEEK);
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
