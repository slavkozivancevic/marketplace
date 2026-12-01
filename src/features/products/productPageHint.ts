/**
 * What the product page's loading skeleton cannot know on its own: how many
 * gallery items the product has. The thumbnail strip under the main frame
 * exists only for two or more items, and its height (64px + the 12px gap)
 * moves everything below it on a one-column layout, so a skeleton that guesses
 * wrong makes the page jump the moment it arrives.
 *
 * Whoever links to a product page and already holds the product (the product
 * card, quick view) records the count on click; the skeleton reads it by the
 * slug of the route it is standing in for. Module state only - never storage -
 * so a server-rendered skeleton (empty map) and its hydration always agree, and
 * a hint lives exactly as long as the tab's client-side navigation does.
 */
const mediaCountBySlug = new Map<string, number>();

function normalize(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

export function rememberProductMediaCount(slug: string, count: number | undefined): void {
  // A card payload cached before `mediaCount` existed carries no count; the
  // skeleton then falls back to its default rather than to a wrong number.
  if (!slug || typeof count !== "number") return;
  mediaCountBySlug.set(normalize(slug), count);
}

/** The recorded count for this slug, or `undefined` when nothing recorded it. */
export function productMediaCountHint(slug: string | undefined): number | undefined {
  if (!slug) return undefined;
  return mediaCountBySlug.get(normalize(slug));
}

/**
 * The page's own texts: the header's title and short description, and the
 * description tab's full text (its paragraph is as tall as the text).
 */
export type ProductHeaderHint = {
  title: string;
  shortDescription: string | null;
  description?: string;
  /**
   * The reviews section: the rating summary beside its heading (`avg`,
   * `count`) and how many review cards it lists (`cards`, the approved reviews).
   */
  rating?: { avg: number; count: number; cards: number };
};

const headerBySlug = new Map<string, ProductHeaderHint>();

/**
 * The product page's header - its title (also the last crumb) and the short
 * description under it - recorded by the card that was clicked, so the page's
 * skeleton draws the loaded header: the title and description wrap where the
 * page's will, at every width.
 */
export function rememberProductHeader(slug: string, header: ProductHeaderHint): void {
  if (slug && header.title) headerBySlug.set(normalize(slug), header);
}

/** The recorded header for this slug, or `undefined`. */
export function productHeaderHint(slug: string | undefined): ProductHeaderHint | undefined {
  return slug ? headerBySlug.get(normalize(slug)) : undefined;
}

/**
 * What the clicked card knows about the product page's purchase card - the
 * rows that exist only for some products. The brand row, the bestseller pill
 * (it also moves the card's top padding), the warranty line, the seller's
 * free-delivery and lead-time lines, the sale price, and whether the product
 * has variants (option pills) or a stock line. Tags, option labels and the
 * return window are not on a card; those stay the skeleton's defaults.
 */
export type ProductPurchaseHint = {
  /** The brand's name in the page locale, or null for a product without one. */
  brandName: string | null;
  isBestseller: boolean;
  /** The price as the card shows it, and the struck-through one when on sale. */
  price: string;
  compareAt: string | null;
  discountPct: number | null;
  warrantyMonths: number | null;
  /** Free-delivery line text, or null when the seller never delivers free. */
  freeDelivery: string | null;
  leadTime: { min: number; max: number } | null;
  /** True for a product sold through variants (option pills, no stock line). */
  hasVariants: boolean;
  /** `Product.stock` of a variant-less product: a stock line when not null. */
  stock: number | null;
  /**
   * The variant picker as the page first renders it, in the card's locale:
   * each option's name, its selected value and every value (the pills), the
   * axis-less variants' labels and the opening variant's stock. Absent from a
   * card whose payload predates it; `hasVariants` then draws the generic row.
   */
  variants?: PurchaseVariantsHint | null;
  /** The product's tag names in the page locale: the card's "Tags" row. Absent from an older payload. */
  tags?: string[];
  /** "Price for {country}" under the price row when a market rule set the shown price. */
  marketNote?: string | null;
};

export type PurchaseVariantsHint = {
  /** "Variants from {min} to {max}", formatted, when the variants' prices differ. */
  priceRange: { min: string; max: string } | null;
  options: { name: string; selected: string | null; values: string[] }[];
  manualLabels: string[];
  /** The opening variant's stock: a stock line when not null. */
  activeStock: number | null;
};

const purchaseBySlug = new Map<string, ProductPurchaseHint>();

export function rememberProductPurchase(slug: string, hint: ProductPurchaseHint): void {
  if (slug) purchaseBySlug.set(normalize(slug), hint);
}

/** The recorded purchase-card facts for this slug, or `undefined`. */
export function productPurchaseHint(slug: string | undefined): ProductPurchaseHint | undefined {
  return slug ? purchaseBySlug.get(normalize(slug)) : undefined;
}
