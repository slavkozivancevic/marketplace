"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { SkeletonAdminForm, SkeletonLocaleSections } from "@/components/ui/skeleton";
import { readRouteShape } from "@/lib/navigation/routeShape";

/**
 * What the tags list hands an edit's skeleton: the translations that have a
 * name - only those open with a slug, and so with its "Available" line.
 */
export type TagFormShape = { translated: string[] };

export function tagShapeKey(tagId: string): string {
  return `tag:${tagId}`;
}

/**
 * Placeholder for <TagForm>, shared by the create and edit loading states -
 * they render the same fields and differ only in the footer.
 *
 * The simplest of the translatable forms: one bordered box per locale holding
 * a name and a slug (the input, then the description / availability row
 * underneath).
 */
export function TagFormSkeleton({
  mode = "create",
}: {
  mode?: "create" | "edit";
} = {}) {
  const t = useTranslations("tags");
  const params = useParams<{ id?: string }>();
  const shape = mode === "edit" && params.id ? readRouteShape<TagFormShape>(tagShapeKey(params.id)) : null;
  return (
    <SkeletonAdminForm mode={mode} submitLabel={t("create")}>
      <SkeletonLocaleSections
        radius="lg"
        fields={["input", "slug"]}
        labels={[t("tagName"), t("slug")]}
        required={[true, false]}
        descriptions={[undefined, t("slugDesc")]}
        translationSlugAvailable={shape ? shape.translated : true}
        mode={mode}
      />
    </SkeletonAdminForm>
  );
}
