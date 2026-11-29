import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Link, getPathname } from "@/i18n/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { AttributeFormSkeleton } from "@/features/attributes/components/AttributeFormSkeleton";

/** Label-less title - see the note in ../../../brands/[id]/edit/loading.tsx. */
export default async function EditAttributeLoadingPage() {
  const tCrumbs = await getTranslations("breadcrumbs");
  const locale = await getLocale();
  const t = await getTranslations("adminAttributes");
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 px-6 pt-2 sticky-header-bg">
        {/* The trail is static copy, so it is the real one: bars of guessed
            widths put every chevron in the wrong place and never wrapped. */}
        <Breadcrumbs
          items={[
            { name: tCrumbs("admin"), href: getPathname({ href: "/admin", locale }) },
            { name: tCrumbs("adminAttributes"), href: getPathname({ href: "/admin/attributes", locale }) },
            { name: tCrumbs("editAttribute"), href: getPathname({ href: "/admin/attributes", locale }) },
          ]}
          seo={false}
        />
        <PageHeader title={t("editTitleLoading")}>
          <Button asChild variant="outline">
            <Link href="/admin/attributes">{t("back")}</Link>
          </Button>
        </PageHeader>
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-6">
        <AttributeFormSkeleton mode="edit" />
      </div>
    </div>
  );
}
