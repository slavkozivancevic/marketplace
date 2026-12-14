import { SUPPORTED_LOCALES } from "@/i18n/config";

/**
 * Where-clause for "this slug in ANY locale" on a table whose slug index is
 * `@@unique([locale, slug])` (ProductTranslation, CategoryTranslation,
 * BrandTranslation, and SlugHistory's `(entityType, locale, slug)`).
 *
 * Filtering on `slug` alone cannot SEEK that index: slug is its second column,
 * so Postgres 17 falls back to a sequential scan of the whole table (measured
 * 2026-12-13 on 20k ProductTranslation rows: Seq Scan, 257 buffers, 1.25 ms,
 * growing with the catalogue). Naming every locale turns the same lookup into
 * an Index Scan on the existing index - one descent per locale, 8 buffers,
 * 0.03 ms - with no extra index to maintain. That holds for the proxy's
 * relation filter (`translations: { some: ... }`) too; the integration test
 * explains the SQL Prisma actually sends for each shape.
 *
 * Used on every storefront detail request by the proxy's existence check, so a
 * bot probing junk slugs costs an index probe, not a table scan.
 *
 * It matches only rows whose locale is in SUPPORTED_LOCALES. The `locale`
 * columns are plain strings, so that is an invariant of the app, not of the
 * schema: every writer validates the locale today. If a locale is ever REMOVED
 * from SUPPORTED_LOCALES, its rows - including its SlugHistory, which keeps old
 * links 308ing - stop resolving here; migrate or delete them in the same PR.
 *
 * When two entities share a slug string in different locales, this returns
 * whichever the index reaches first. Callers that know the locale the slug was
 * meant in try that locale first and fall back to this.
 */
export function anyLocaleSlug(slug: string) {
  return { locale: { in: [...SUPPORTED_LOCALES] }, slug };
}
