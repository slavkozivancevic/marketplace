import { getPathname } from "@/i18n/navigation";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { getTranslations, getLocale } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import {
  SkeletonActiveFiltersSpacer,
  SkeletonArray,
  SkeletonFilterSidebar,
  SkeletonSearchCountToolbar,
  SkeletonUserRow,
} from "@/components/ui/skeleton";

/** Same body shape as ../organizations/loading.tsx - see the note there. */
export default async function AdminUsersLoading() {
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
            { name: tCrumbs("adminUsers"), href: getPathname({ href: "/admin/users", locale }) },
          ]}
          seo={false}
        />
        <PageHeader
          title={t("admin.manageUsers")}
          description={t("admin.manageUsersDesc")}
        />
      </div>
      <div className="flex-1 flex flex-col min-h-0 px-6">
        <div className="flex gap-6 flex-1 min-h-0">
          {/* One facet: role (user / seller / admin). */}
          <SkeletonFilterSidebar
            groups={[3]}
            labels={[t("users.role")]}
            options={[[t("users.user"), t("users.seller"), t("users.admin")]]}
          />
          <div className="flex-1 min-w-0 flex flex-col min-h-0 gap-3">
            <SkeletonSearchCountToolbar count={t("users.listCount", { count: 80 })} />
            <SkeletonActiveFiltersSpacer />
            <div className="flex-1 min-h-0 overflow-y-auto pb-6">
              <div className="space-y-4">
                <SkeletonArray amount={6}>
                  <SkeletonUserRow roleLabel={t("users.user")} />
                </SkeletonArray>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
