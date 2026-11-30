"use client";

import { useParams } from "next/navigation";
import { SkeletonProductForm } from "@/components/ui/skeleton";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { productDetailsHint } from "@/features/products/productDetailsHint";

/**
 * The product edit form's skeleton (admin and dashboard). When the list row
 * that was clicked recorded the product, a translation's slug row shows
 * "Available" only for the locales that have a slug - as the loaded form does.
 */
export function ProductEditFormLoading() {
  const params = useParams<{ id?: string }>();
  const hint = productDetailsHint(params?.id);
  const slugs = hint?.translations.filter((tr) => tr.locale !== DEFAULT_LOCALE && tr.slug).map((tr) => tr.locale);
  const descriptions = hint && Object.fromEntries(hint.translations.map((tr) => [tr.locale, tr.description]));
  return <SkeletonProductForm mode="edit" translationSlugs={slugs} descriptions={descriptions} />;
}
