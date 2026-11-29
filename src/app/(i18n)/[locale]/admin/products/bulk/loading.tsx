import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Link, getPathname } from "@/i18n/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { PageHeader } from "@/components/PageHeader";
import { Button, buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton, SkeletonButton, SkeletonCopy } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * The page awaits brands, categories and tags together before it renders
 * anything, so without this the products list stayed frozen on screen for the
 * whole round-trip after clicking "Bulk operations".
 *
 * Mirrors <BulkProductsManager>: a four-tab TabsList over a
 * `rounded-lg border bg-card p-6` panel. TabsTrigger carries `flex-1` in its
 * base and the list is `w-full`, so all four tabs are the same width.
 *
 * The panel shows <ConditionalBulkPanel> in its INITIAL state, which is what
 * loads here - a `max-w-3xl` column of three `gap-3` sections (conditions,
 * action, preview), each headed by a `text-sm font-semibold` h3. There are no
 * condition rows yet, only the empty-state hint and the `size="sm"` add button;
 * the action is the default "Change status to" with its "Draft" value.
 */
export default async function BulkProductsLoadingPage() {
  const tCrumbs = await getTranslations("breadcrumbs");
  const locale = await getLocale();
  const t = await getTranslations();
  const tBulk = await getTranslations("bulkProducts");
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 px-6 pt-2 sticky-header-bg">
        {/* The trail is static copy, so it is the real one: bars of guessed
            widths put every chevron in the wrong place and never wrapped. */}
        <Breadcrumbs
          items={[
            { name: tCrumbs("admin"), href: getPathname({ href: "/admin", locale }) },
            { name: tCrumbs("adminProducts"), href: getPathname({ href: "/admin/products", locale }) },
            { name: tCrumbs("bulkOperations"), href: getPathname({ href: "/admin/products", locale }) },
          ]}
          seo={false}
        />
        <PageHeader title={t("admin.bulkTitle")} description={t("admin.bulkDesc")}>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/products">{t("admin.backToProducts")}</Link>
          </Button>
        </PageHeader>
      </div>

      {/* `gap-2`: the real <Tabs> root is `flex flex-col gap-2`, so the panel
          sits 8px + its own `mt-3` under the tab list. */}
      <div className="flex-1 flex flex-col min-h-0 gap-2 px-6 pb-6">
        {/* Each pill holds its real label (transparent): a pill is never
            narrower than its label, which is what wraps the list on a phone. */}
        <div className="shrink-0 flex w-full flex-wrap items-center gap-1 rounded-lg bg-muted p-0.75">
          {[tBulk("filterExecute"), tBulk("selectManage"), tBulk("importCsv"), tBulk("importTranslations")].map((label) => (
            <div
              key={label}
              data-slot="skeleton"
              className="flex h-7.75 flex-1 animate-pulse items-center justify-center rounded-md border border-transparent bg-background/60 px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-transparent select-none"
            >
              {label}
            </div>
          ))}
        </div>

        {/* <ConditionalBulkPanel> in its initial state, every heading, hint and
            label its real copy drawn transparent, so each wraps where the
            loaded one does. */}
        <div className="flex-1 min-h-0 mt-3 overflow-y-auto rounded-lg border bg-card p-6">
          <div aria-hidden className="flex flex-col gap-6 max-w-3xl">
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">
                <SkeletonCopy>{tBulk("defineConditions")}</SkeletonCopy>{" "}
                <span className="font-normal">
                  <SkeletonCopy>{tBulk("andLogic")}</SkeletonCopy>
                </span>
              </h3>
              <p className="text-sm">
                <SkeletonCopy>{tBulk("noConditions")}</SkeletonCopy>
              </p>
              {/* "Add condition": outline, size="sm", a plus before the label
                  and a chevron after it. */}
              <div
                className={cn(
                  buttonVariants({ variant: "secondary", size: "sm" }),
                  "pointer-events-none w-fit gap-1.5 animate-pulse bg-muted text-transparent",
                )}
              >
                <span className="size-3.5 shrink-0" />
                {tBulk("addCondition")}
                <span className="size-3.5 shrink-0" />
              </div>
            </div>

            <Separator />

            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">
                <SkeletonCopy>{tBulk("chooseAction")}</SkeletonCopy>
              </h3>
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <div className="flex h-4 items-center text-xs font-medium">
                    <SkeletonCopy>{tBulk("actionLabel")}</SkeletonCopy>
                  </div>
                  <Skeleton className="h-8 w-60 rounded-lg" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex h-4 items-center text-xs font-medium">
                    <SkeletonCopy>{tBulk("newStatus")}</SkeletonCopy>
                  </div>
                  <Skeleton className="h-8 w-44 rounded-lg" />
                </div>
              </div>
            </div>

            <Separator />

            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">
                <SkeletonCopy>{tBulk("previewExecute")}</SkeletonCopy>
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                <SkeletonButton size="sm" withIcon label={tBulk("previewBtn")} className="w-fit gap-2" />
                {/* <SaveBlockedNotice>: no conditions yet. */}
                <span className="flex items-start gap-2 text-sm font-medium">
                  <Skeleton className="size-4 shrink-0 translate-y-0.5" />
                  <span className="min-w-0">
                    <SkeletonCopy>{tBulk("addConditionFirst")}</SkeletonCopy>
                  </span>
                </span>
              </div>
              <p className="text-xs">
                <SkeletonCopy>{tBulk("previewFirst")}</SkeletonCopy>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
