"use client";

import { createContext, useContext } from "react";
import type { UserRole } from "@/generated/prisma/enums";
import type { MoneySet } from "@/lib/money";

/**
 * What the dashboard shell already knows about who is looking: the facts that
 * decide which home cards the dashboard page draws, and the name it greets.
 * Provided by the dashboard layout, which loads them anyway for the sidebar.
 *
 * It exists so a route skeleton - which renders inside the layout but gets no
 * data of its own - can draw the page the viewer is about to get, card for
 * card, instead of a guessed count that jumps when the page lands.
 */
export type DashboardViewer = {
  role: UserRole;
  name: string | null;
  hasActiveOrg: boolean;
  canManagePayouts: boolean;
  /** What decides the organization settings page's rows, for its skeleton. */
  orgSettings: OrgSettingsShape | null;
  /**
   * The active org's open COD balances, when the viewer may see payouts and
   * the org is verified: the payouts page shows a banner per direction above
   * its table, so its skeleton draws the same banners with the same amounts.
   */
  codBalances: { currency: string; owedAmount: number }[];
};

/**
 * The active org's settings page, reduced to what changes its layout: the
 * verification badge (and the pending notice under it), whether the viewer may
 * edit (save bars or the "restricted" line), the saved delivery fee and free
 * delivery threshold (the threshold's whole field block appears only when one
 * is set), whether a lead time is set (its two inputs) and the member count.
 */
export type OrgSettingsShape = {
  verified: boolean;
  canEdit: boolean;
  flatRate: MoneySet | null;
  freeThreshold: MoneySet | null;
  leadTime: boolean;
  memberCount: number;
};

const DashboardViewerContext = createContext<DashboardViewer | null>(null);

export function DashboardViewerProvider({
  viewer,
  children,
}: {
  viewer: DashboardViewer;
  children: React.ReactNode;
}) {
  return <DashboardViewerContext.Provider value={viewer}>{children}</DashboardViewerContext.Provider>;
}

/** The viewer, or null outside the dashboard layout. */
export function useDashboardViewer(): DashboardViewer | null {
  return useContext(DashboardViewerContext);
}

const AdminViewerNameContext = createContext<string | null>(null);

/**
 * The admin shell's counterpart: the name the admin home greets, provided by
 * the admin layout so the home's skeleton greets the same name - the line
 * wraps on a phone exactly where the loaded one does.
 */
export function AdminViewerNameProvider({ name, children }: { name: string | null; children: React.ReactNode }) {
  return <AdminViewerNameContext.Provider value={name}>{children}</AdminViewerNameContext.Provider>;
}

/** The admin's name, or null outside the admin layout or when it has none. */
export function useAdminViewerName(): string | null {
  return useContext(AdminViewerNameContext);
}
