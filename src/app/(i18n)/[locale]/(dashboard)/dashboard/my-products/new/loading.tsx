import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Link, getPathname } from "@/i18n/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { SkeletonProductForm } from "@/components/ui/skeleton";

export default async function NewMyProductLoadingPage() {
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
            { name: tCrumbs("myProducts"), href: getPathname({ href: "/dashboard/my-products", locale }) },
            { name: tCrumbs("newProduct"), href: getPathname({ href: "/dashboard/my-products", locale }) },
          ]}
          seo={false}
        />
        <PageHeader
          title={t("myProducts.createNew")}
          description={t("myProducts.createNewDesc")}
        >
          <Button asChild variant="outline">
            <Link href="/dashboard/my-products">{t("myProducts.backTo")}</Link>
          </Button>
        </PageHeader>
      </div>
      <div className="flex-1 flex flex-col min-h-0 px-6">
        <SkeletonProductForm />
      </div>
    </div>
  );
}