import { getPathname } from "@/i18n/navigation";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { getTranslations, getLocale } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import { OrganizationSettingsSkeleton } from "@/features/organizations/components/OrganizationSettingsSkeleton";

/** The page's own cards and form rows - see <OrganizationSettingsSkeleton>. */
export default async function OrganizationSettingsLoading() {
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
            { name: tCrumbs("dashboard"), href: getPathname({ href: "/dashboard", locale }) },
            { name: tCrumbs("organization"), href: getPathname({ href: "/dashboard/organization", locale }) },
          ]}
          seo={false}
        />
        <PageHeader
          title={t("organization.title")}
          description={t("organization.manage")}
        />
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-6">
        <OrganizationSettingsSkeleton />
      </div>
    </div>
  );
}
