import { describe, it, expect, beforeEach, vi } from "vitest";
import { prisma, resetDb } from "../../../../test/integration/helpers";

vi.mock("./cache", () => ({ revalidateCategoryCache: vi.fn() }));

const { updateCategory } = await import("./categories");
const { CategoryParentCycleError } = await import("@/features/common/errors/domainErrors");

beforeEach(async () => {
  await resetDb();
});

/** Short unique fragment, so `@@unique([locale, slug])` never collides. */
function suffix() {
  return Math.random().toString(36).slice(2, 10);
}

async function category(name: string, parentId: string | null = null) {
  return prisma.category.create({
    data: {
      parentId,
      translations: { create: [{ locale: "en", name, slug: `${name.toLowerCase()}-${suffix()}` }] },
    },
  });
}

/** Re-saves the category exactly as it is, except for the new parent. */
async function move(id: string, parentId: string | null) {
  const current = await prisma.category.findUniqueOrThrow({
    where: { id },
    include: { translations: true },
  });
  const en = current.translations.find((t) => t.locale === "en")!;
  return updateCategory(id, { name: en.name, slug: en.slug, parentId, translations: null });
}

async function parentOf(id: string) {
  return (await prisma.category.findUniqueOrThrow({ where: { id } })).parentId;
}

/** Shoes > Sneakers > Running, and a second department, Fashion. */
async function tree() {
  const shoes = await category("Shoes");
  const sneakers = await category("Sneakers", shoes.id);
  const running = await category("Running", sneakers.id);
  const fashion = await category("Fashion");
  return { shoes, sneakers, running, fashion };
}

describe("updateCategory - parent cycle guard", () => {
  it("refuses the category as its own parent", async () => {
    const { shoes } = await tree();
    await expect(move(shoes.id, shoes.id)).rejects.toBeInstanceOf(CategoryParentCycleError);
    expect(await parentOf(shoes.id)).toBeNull();
  });

  it("refuses a direct child as the parent", async () => {
    const { shoes, sneakers } = await tree();
    await expect(move(shoes.id, sneakers.id)).rejects.toBeInstanceOf(CategoryParentCycleError);
    expect(await parentOf(shoes.id)).toBeNull();
  });

  it("refuses a grandchild as the parent", async () => {
    const { shoes, running } = await tree();
    await expect(move(shoes.id, running.id)).rejects.toBeInstanceOf(CategoryParentCycleError);
    expect(await parentOf(shoes.id)).toBeNull();
  });

  it("allows a move into another department and back to the root", async () => {
    const { sneakers, fashion } = await tree();
    await move(sneakers.id, fashion.id);
    expect(await parentOf(sneakers.id)).toBe(fashion.id);
    await move(sneakers.id, null);
    expect(await parentOf(sneakers.id)).toBeNull();
  });

  it("still saves a category whose parent did not change", async () => {
    const { sneakers, shoes } = await tree();
    await move(sneakers.id, shoes.id);
    expect(await parentOf(sneakers.id)).toBe(shoes.id);
  });

  it("lets only one of two crossing moves through when they run at the same time", async () => {
    const a = await category("Alpha");
    const b = await category("Beta");

    const results = await Promise.allSettled([move(a.id, b.id), move(b.id, a.id)]);

    const rejected = results.filter((r) => r.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(CategoryParentCycleError);

    // Exactly one of them moved, so the pair is a chain under a root, not a loop.
    const parents = [await parentOf(a.id), await parentOf(b.id)];
    expect(parents.filter((p) => p === null)).toHaveLength(1);
  });
});
