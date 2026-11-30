"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  RequiredFieldsNoteSkeleton,
  Skeleton,
  SkeletonCopy,
  SkeletonFormFooter,
  SkeletonLabel,
  SkeletonMoneyField,
} from "@/components/ui/skeleton";
import type { Currency } from "@/lib/currency-config";
import type { CurrencyRates, MoneySet } from "@/lib/money";
import { toMoneyInput } from "@/lib/money-input";
import { useCurrencyStore } from "@/store/currency";
import { useDashboardViewer } from "@/features/users/components/DashboardViewerContext";

/**
 * The organization settings page while it loads: the same <Card>s, headers
 * and form rows as the page, every label, title and hint its real copy drawn
 * transparent - so each wraps where the loaded one does - and bars only for
 * the values.
 *
 * Which rows the page has depends on the org: verified or not, whether the
 * viewer may edit, free delivery and a lead time on or off, how many members.
 * The dashboard layout hands those over (`OrgSettingsShape` on the viewer), so
 * this draws THIS org's page - a seller with free delivery on used to watch
 * everything below the delivery fee drop by the threshold field. Without them
 * it draws the usual state: a verified org whose owner is looking, a saved
 * flat fee, free delivery and lead time off, one member. The invite cards are
 * an editor's extra and sit below every screen's fold.
 */
export function OrganizationSettingsSkeleton() {
  const t = useTranslations("organization");
  const { currency } = useCurrencyStore();
  const shape = useDashboardViewer()?.orgSettings;
  const verified = shape?.verified ?? true;
  const canEdit = shape?.canEdit ?? true;
  const memberCount = Math.max(1, Math.min(shape?.memberCount ?? 1, 20));
  // The saved fee: the field opens on it untouched, so its block reads "saved
  // amounts", as the loaded one does.
  const flatRate = shape?.flatRate ?? enteredIn(currency);
  const freeThreshold = shape?.freeThreshold ?? null;

  return (
    <div aria-hidden className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>
            <SkeletonCopy>{t("general")}</SkeletonCopy>
          </CardTitle>
          <Badge
            variant={verified ? "default" : "secondary"}
            className="animate-pulse bg-muted text-transparent"
          >
            {verified ? t("verified") : t("unverified")}
          </Badge>
        </CardHeader>
        <CardContent>
          {!verified && (
            <p className="text-sm mb-4">
              <SkeletonCopy>{t("pendingVerification")}</SkeletonCopy>
            </p>
          )}
          <div className="space-y-4">
            <RequiredFieldsNoteSkeleton />
            <div className="space-y-2">
              <SkeletonLabel label={t("orgName")} required />
              <Skeleton className="h-8 w-full rounded-lg" />
              {!canEdit && <Restricted />}
            </div>
            {canEdit && <SkeletonFormFooter mode="edit" />}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <SkeletonCopy>{t("shippingTitle")}</SkeletonCopy>
          </CardTitle>
          <p className="text-sm">
            <SkeletonCopy>{t("shippingDesc")}</SkeletonCopy>
          </p>
        </CardHeader>
        <CardContent>
          <div className="space-y-4 max-w-md">
            <MoneyRow
              label={t("shippingFlatRate")}
              hint={t("shippingFlatRateHint")}
              stored={flatRate}
              display={currency}
            />
            <SwitchRow label={t("shippingFreeEnabled")} hint={t("shippingFreeEnabledHint")} />
            {freeThreshold && (
              <MoneyRow
                label={t("shippingFreeThreshold")}
                hint={t("shippingFreeThresholdHint")}
                stored={freeThreshold}
                display={currency}
              />
            )}
            {canEdit ? <SkeletonFormFooter mode="edit" /> : <Restricted />}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <SkeletonCopy>{t("policyTitle")}</SkeletonCopy>
          </CardTitle>
          <p className="text-sm">
            <SkeletonCopy>{t("policyDesc")}</SkeletonCopy>
          </p>
        </CardHeader>
        <CardContent>
          <div className="space-y-4 max-w-md">
            <SwitchRow label={t("leadTimeEnabled")} hint={t("leadTimeEnabledHint")} />
            {shape?.leadTime && (
              <div className="flex gap-3">
                <div className="space-y-1.5 flex-1 min-w-0">
                  <SkeletonLabel label={t("leadTimeMinDays")} />
                  <Skeleton className="h-8 w-full rounded-lg" />
                </div>
                <div className="space-y-1.5 flex-1 min-w-0">
                  <SkeletonLabel label={t("leadTimeMaxDays")} />
                  <Skeleton className="h-8 w-full rounded-lg" />
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <SkeletonLabel label={t("returnWindowDays")} required />
              <Skeleton className="h-8 w-full rounded-lg" />
              <p className="text-xs">
                <SkeletonCopy>{t("returnWindowDaysHint")}</SkeletonCopy>
              </p>
            </div>
            {canEdit ? (
              <>
                <RequiredFieldsNoteSkeleton />
                <SkeletonFormFooter mode="edit" />
              </>
            ) : (
              <Restricted />
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <SkeletonCopy>{t("members", { count: memberCount })}</SkeletonCopy>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {Array.from({ length: memberCount }, (_, i) => (
              <div
                key={i}
                className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-52" />
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <Skeleton className="h-8 w-28 rounded-lg" />
                </div>
              </div>
            ))}
            {!canEdit && (
              <p className="pt-1 text-xs">
                <SkeletonCopy>{t("membersManageRestricted")}</SkeletonCopy>
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/** A fee entered in the currency on screen - the default when nothing was handed over. */
function enteredIn(currency: Currency): MoneySet {
  return {
    primary: currency,
    amounts: { [currency]: 500 },
    authored: [currency],
    rates: {} as CurrencyRates,
  };
}

/** A label over <MoneyField> (opened untouched on the saved set) and its `text-xs` hint. */
function MoneyRow({
  label,
  hint,
  stored,
  display,
}: {
  label: string;
  hint: string;
  stored: MoneySet;
  display: Currency;
}) {
  return (
    <div className="space-y-1.5">
      <SkeletonLabel label={label} />
      <SkeletonMoneyField value={toMoneyInput(stored)} stored={stored} display={display} />
      <p className="text-xs">
        <SkeletonCopy>{hint}</SkeletonCopy>
      </p>
    </div>
  );
}

/** The `text-xs` "only owners and admins" line a member sees in place of a save bar. */
function Restricted() {
  const t = useTranslations("organization");
  return (
    <p className="text-xs">
      <SkeletonCopy>{t("editRestricted")}</SkeletonCopy>
    </p>
  );
}

/** A bordered switch row: the `text-sm leading-none` label over its `text-sm` hint, the switch at the right. */
function SwitchRow({ label, hint }: { label: string; hint: ReactNode }) {
  return (
    <div className="flex items-center justify-between rounded-lg border p-4">
      <div className="space-y-0.5 pr-4">
        <SkeletonLabel label={label} />
        <p className="text-sm">
          <SkeletonCopy>{hint}</SkeletonCopy>
        </p>
      </div>
      <Skeleton className="h-[18.4px] w-8 shrink-0 rounded-full" />
    </div>
  );
}
