import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Link, getPathname } from "@/i18n/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { TrustPointFormSkeleton } from "@/features/trustPoints/components/TrustPointFormSkeleton";

export default async function NewTrustPointLoading() {
  const tCrumbs = await getTranslations("breadcrumbs");
  const locale = await getLocale();
  const t = await getTranslations();
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 px-6 pt-2 sticky-header-bg">
        {/* admin / trust points / new */}
        {/* The trail is static copy, so it is the real one: bars of guessed
            widths put every chevron in the wrong place and never wrapped. */}
        <Breadcrumbs
          items={[
            { name: tCrumbs("admin"), href: getPathname({ href: "/admin", locale }) },
            { name: tCrumbs("adminTrustPoints"), href: getPathname({ href: "/admin/trust-points", locale }) },
            { name: tCrumbs("newTrustPoint"), href: getPathname({ href: "/admin/trust-points", locale }) },
          ]}
          seo={false}
        />
        <PageHeader
          title={t("admin.createTrustPoint")}
          description={t("admin.createTrustPointDesc")}
        >
          <Button asChild variant="outline">
            <Link href="/admin/trust-points">{t("admin.backToTrustPoints")}</Link>
          </Button>
        </PageHeader>
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-6">
        <TrustPointFormSkeleton />
      </div>
    </div>
  );
}
