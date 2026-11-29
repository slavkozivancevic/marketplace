import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Link, getPathname } from "@/i18n/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { TagFormSkeleton } from "@/features/tags/components/TagFormSkeleton";

/** Name-less title - see the note in ../../../brands/[id]/edit/loading.tsx. */
export default async function EditTagLoadingPage() {
  const tCrumbs = await getTranslations("breadcrumbs");
  const locale = await getLocale();
  const t = await getTranslations();
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 px-6 pt-2 sticky-header-bg">
        {/* The trail is static copy, so it is the real one: bars of guessed
            widths put every chevron in the wrong place and never wrapped. */}
        <Breadcrumbs
          items={[
            { name: tCrumbs("admin"), href: getPathname({ href: "/admin", locale }) },
            { name: tCrumbs("adminTags"), href: getPathname({ href: "/admin/tags", locale }) },
            { name: tCrumbs("editTag"), href: getPathname({ href: "/admin/tags", locale }) },
          ]}
          seo={false}
        />
        <PageHeader
          title={t("admin.editTagLoading")}
          description={t("admin.editTagDesc")}
        >
          <Button asChild variant="outline">
            <Link href="/admin/tags">{t("admin.backToTags")}</Link>
          </Button>
        </PageHeader>
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-6">
        <TagFormSkeleton mode="edit" />
      </div>
    </div>
  );
}
