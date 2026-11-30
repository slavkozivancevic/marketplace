"use client";

import { useDashboardViewer } from "@/features/users/components/DashboardViewerContext";
import { CodBalanceAlert } from "./CodBalanceAlert";

/**
 * The payouts page's COD balance banners while it loads, drawn from the
 * balances the dashboard layout already handed over (`codBalances` on the
 * viewer): the real component with the real amounts, so a seller who owes
 * commission no longer watches the filters and the table drop by a banner when
 * the page lands. Nothing when there is no open balance, as on the page.
 * `inert`: a skeleton takes no clicks and no focus.
 */
export function HandedCodBalanceAlert() {
  const balances = useDashboardViewer()?.codBalances ?? [];
  if (balances.length === 0) return null;
  return (
    <div className="contents" inert>
      <CodBalanceAlert balances={balances} />
    </div>
  );
}
