import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Skeleton, SkeletonSortTrigger } from "@/components/ui/skeleton";
import { getPathname } from "@/i18n/navigation";
import { ReviewTableSkeleton } from "@/features/reviews/components/ReviewTableSkeleton";

/** See ../coupons/(list)/loading.tsx - same shape, `sm:min-w-44` status select. */
export default async function AdminReviewsLoading() {
  const t = await getTranslations("admin.reviews");
  const tCrumbs = await getTranslations("breadcrumbs");
  const tSearch = await getTranslations("search");
  const locale = await getLocale();
  const breadcrumbItems = [
    { name: tCrumbs("admin"), href: getPathname({ href: "/admin", locale }) },
    { name: tCrumbs("reviews"), href: getPathname({ href: "/admin/reviews", locale }) },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 px-6 pt-2 sticky-header-bg">
        <Breadcrumbs items={breadcrumbItems} seo={false} />
        <PageHeader title={t("title")} description={t("description")} />
      </div>
      <div className="flex-1 flex flex-col min-h-0 px-6 pb-6">
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <Skeleton className="h-8 flex-1 min-w-40 max-w-sm rounded-lg" />
            {/* The status SelectTrigger asks for h-9, but the trigger's own
                data-[size=default]:h-8 wins: it measures 32px. It opens on
                the pending queue, "Pending (n)": the real label, transparent,
                with a two-digit count, so it is the loaded trigger's width. */}
            <SkeletonSortTrigger
              noIcon
              label={`${t("status.pending")} (99)`}
              className="justify-between max-w-[45vw] sm:max-w-none sm:min-w-44"
            />
            <SkeletonSortTrigger
              label={`${t("colDate")}: ${tSearch("newestFirst")}`}
              className="max-w-[45vw] sm:max-w-none"
            />
          </div>
          <ReviewTableSkeleton />
        </div>
      </div>
    </div>
  );
}
