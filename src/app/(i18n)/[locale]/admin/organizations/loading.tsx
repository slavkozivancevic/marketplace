import { getPathname } from "@/i18n/navigation";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { getTranslations, getLocale } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import {
  SkeletonActiveFiltersSpacer,
  SkeletonArray,
  SkeletonFilterSidebar,
  SkeletonOrganizationCard,
  SkeletonSearchCountToolbar,
} from "@/components/ui/skeleton";

/**
 * Body mirrors <AdminOrganizationsPage> exactly. Three things this file used to
 * get wrong and that are easy to reintroduce:
 *  - the content column is `gap-3`, not `gap-4`;
 *  - the collapsed <ActiveFilters> box sits between toolbar and list and still
 *    eats one 12px gap even at zero height;
 *  - the card grid lives inside its own `flex-1 min-h-0 overflow-y-auto pb-6`
 *    scroller, so the cards - not the page - are what scrolls.
 */
export default async function AdminOrganizationsLoading() {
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
            { name: tCrumbs("adminOrganizations"), href: getPathname({ href: "/admin/organizations", locale }) },
          ]}
          seo={false}
        />
        <PageHeader
          title={t("admin.manageOrgs")}
          description={t("admin.manageOrgsDesc")}
        />
      </div>
      <div className="flex-1 flex flex-col min-h-0 px-6">
        <div className="flex gap-6 flex-1 min-h-0">
          {/* One facet: verification (verified / unverified). */}
          <SkeletonFilterSidebar
            groups={[2]}
            labels={[t("admin.verification")]}
            options={[[t("organization.verified"), t("organization.unverified")]]}
          />
          <div className="flex-1 min-w-0 flex flex-col min-h-0 gap-3">
            <SkeletonSearchCountToolbar count={t("admin.orgsListCount", { count: 75 })} />
            <SkeletonActiveFiltersSpacer />
            <div className="flex-1 min-h-0 overflow-y-auto pb-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SkeletonArray amount={4}>
                  <SkeletonOrganizationCard />
                </SkeletonArray>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
