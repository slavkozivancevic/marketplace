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
import type { CurrencyRates, MoneySet } from "@/lib/money";
import { toMoneyInput } from "@/lib/money-input";
import { useCurrencyStore } from "@/store/currency";

/**
 * The organization settings page while it loads: the same <Card>s, headers
 * and form rows as the page, every label, title and hint its real copy drawn
 * transparent - so each wraps where the loaded one does - and bars only for
 * the values. It draws the usual state: a verified org whose owner is looking
 * (the forms are editable and saved), a saved flat delivery fee, free delivery
 * and lead time off, one member. The invite cards are an owner's extra and
 * sit below every screen's fold.
 */
export function OrganizationSettingsSkeleton() {
  const t = useTranslations("organization");
  const { currency } = useCurrencyStore();
  // A fee the seller entered in the currency on screen: the field opens on it
  // untouched, so its block reads "saved amounts", as the loaded one does.
  const stored: MoneySet = { primary: currency, amounts: { [currency]: 500 }, authored: [currency], rates: {} as CurrencyRates };

  return (
    <div aria-hidden className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>
            <SkeletonCopy>{t("general")}</SkeletonCopy>
          </CardTitle>
          <Badge className="animate-pulse bg-muted text-transparent">{t("verified")}</Badge>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <RequiredFieldsNoteSkeleton />
            <div className="space-y-2">
              <SkeletonLabel label={t("orgName")} required />
              <Skeleton className="h-8 w-full rounded-lg" />
            </div>
            <SkeletonFormFooter mode="edit" />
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
            <div className="space-y-1.5">
              <SkeletonLabel label={t("shippingFlatRate")} />
              <SkeletonMoneyField value={toMoneyInput(stored)} stored={stored} display={currency} />
              <p className="text-xs">
                <SkeletonCopy>{t("shippingFlatRateHint")}</SkeletonCopy>
              </p>
            </div>
            <SwitchRow label={t("shippingFreeEnabled")} hint={t("shippingFreeEnabledHint")} />
            <SkeletonFormFooter mode="edit" />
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
            <div className="space-y-1.5">
              <SkeletonLabel label={t("returnWindowDays")} required />
              <Skeleton className="h-8 w-full rounded-lg" />
            </div>
            <SkeletonFormFooter mode="edit" />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <SkeletonCopy>{t("members", { count: 1 })}</SkeletonCopy>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <div className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-3 w-52" />
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                <Skeleton className="h-8 w-28 rounded-lg" />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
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
