import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Link, getPathname } from "@/i18n/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { BrandFormSkeleton } from "@/features/brands/components/BrandFormSkeleton";

/**
 * The real header reads "Edit: {name}", which this state cannot know yet, so it
 * uses the name-less `editBrandLoading` title - the same trick the product edit
 * skeleton uses. A placeholder bar here would swap to text on hydration and
 * flash; a stable title does not.
 */
export default async function EditBrandLoadingPage() {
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
            { name: tCrumbs("adminBrands"), href: getPathname({ href: "/admin/brands", locale }) },
            { name: tCrumbs("editBrand"), href: getPathname({ href: "/admin/brands", locale }) },
          ]}
          seo={false}
        />
        <PageHeader
          title={t("admin.editBrandLoading")}
          description={t("admin.editBrandDesc")}
        >
          <Button asChild variant="outline">
            <Link href="/admin/brands">{t("admin.backToBrands")}</Link>
          </Button>
        </PageHeader>
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-6">
        <BrandFormSkeleton mode="edit" />
      </div>
    </div>
  );
}
