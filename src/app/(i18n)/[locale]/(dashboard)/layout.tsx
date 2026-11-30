import { safeAuth } from "@/lib/auth/safeAuth";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { cacheTag } from "next/cache";

import { Header } from "@/components/layout/header";
import { DashboardSidebar } from "@/components/layout/dashboard-sidebar";
import { UnsavedChangesGuard } from "@/components/forms/UnsavedChangesGuard";
import { ActiveOrgProvider } from "@/features/organizations/components/ActiveOrgContext";
import { DashboardViewerProvider } from "@/features/users/components/DashboardViewerContext";
import { canManageOrgPayouts } from "@/lib/auth/permissions";
import { pickActiveMembership } from "@/features/organizations/db/activeOrg";
import { CacheTags } from "@/lib/cache/tags";
import { prisma } from "@/core/db/prisma";
import { MembershipRole } from "@/generated/prisma/client";
import { parseMoney } from "@/lib/money";
import { getOrgCodBalances } from "@/features/payments/db/payouts";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userId } = await safeAuth();

  if (!userId) {
    const locale = await getLocale();
    redirect(`/${locale}/sign-in`);
  }

  const user = await fetchLayoutUser(userId);

  const userRole = user?.role ?? "USER";
  const organizations = user?.memberships.map((m) => m.organization) ?? [];

  // Resolved through the memberships, never straight off `user.activeOrgId`:
  // that column can name an org the membership no longer backs, and the shell
  // would then show a switcher parked on an org with no rights in it.
  const activeMembership = pickActiveMembership(
    user?.activeOrgId,
    user?.memberships ?? [],
  );
  const currentOrgId = activeMembership?.orgId ?? "";

  // Gate the payouts nav entry on the active-org membership role, matching the
  // payouts page guard - so we never show a link that would just bounce.
  const canManagePayouts = activeMembership
    ? canManageOrgPayouts(activeMembership.role)
    : false;

  const [orgSettings, codBalances] = currentOrgId
    ? await Promise.all([
        fetchOrgSettingsShape(currentOrgId),
        // Uncached on purpose: balances move with webhooks and settlements,
        // which carry no cache tag. A small indexed read, only for viewers
        // who see payouts.
        canManagePayouts ? getOrgCodBalances(currentOrgId) : [],
      ])
    : [null, []];

  return (
    <ActiveOrgProvider orgId={currentOrgId}>
      {/* What a route skeleton needs to draw the page this viewer will get -
          the dashboard home's cards and greeting. Already loaded for the
          sidebar, so it costs nothing. */}
      <DashboardViewerProvider
        viewer={{
          role: userRole,
          name: user?.name ?? null,
          hasActiveOrg: Boolean(currentOrgId),
          canManagePayouts: canManagePayouts,
          orgSettings:
            orgSettings && activeMembership
              ? {
                  ...orgSettings,
                  canEdit:
                    activeMembership.role === MembershipRole.OWNER ||
                    activeMembership.role === MembershipRole.ADMIN,
                }
              : null,
          // The payouts page shows them only for a verified org.
          codBalances: orgSettings?.verified ? codBalances : [],
        }}
      >
        {/* `overflow-clip`, not `overflow-hidden` - see admin/layout.tsx: the
            shell must never be a scroll container, or a sideways overflow can
            park the whole page in a blank void beside the content. */}
        <div className="flex h-dvh flex-col overflow-clip">
          <Header />
          <div className="flex flex-1 min-h-0">
            <DashboardSidebar
              userRole={userRole}
              organizations={organizations}
              currentOrgId={currentOrgId}
              canManagePayouts={canManagePayouts}
            />
            {/* `min-w-0` is required next to `overflow-clip` - see
                admin/layout.tsx: clip is not a scroll container, so without it
                main takes the min-content width of the widest table inside and
                pushes the whole row past the viewport. */}
            <main className="flex-1 min-w-0 flex flex-col min-h-0 overflow-clip">
              {children}
            </main>
          </div>
          <UnsavedChangesGuard />
        </div>
      </DashboardViewerProvider>
    </ActiveOrgProvider>
  );
}

/**
 * The organization settings page's layout-deciding fields (see
 * `OrgSettingsShape`), so its skeleton draws this org's rows - a seller with
 * free delivery on used to watch the whole page drop by the threshold field
 * when it loaded. Same tags as the page's own read, so a save refreshes both.
 */
async function fetchOrgSettingsShape(orgId: string) {
  "use cache";
  cacheTag(CacheTags.organizations.byId(orgId));
  cacheTag(CacheTags.organizations.members(orgId));
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: {
      verified: true,
      shippingFlatRateMoney: true,
      shippingFreeThresholdMoney: true,
      leadTimeMinDays: true,
      leadTimeMaxDays: true,
      _count: { select: { members: true } },
    },
  });
  if (!org) return null;
  return {
    verified: org.verified,
    flatRate: parseMoney(org.shippingFlatRateMoney),
    freeThreshold: parseMoney(org.shippingFreeThresholdMoney),
    leadTime: org.leadTimeMinDays != null || org.leadTimeMaxDays != null,
    memberCount: org._count.members,
  };
}

async function fetchLayoutUser(clerkUserId: string) {
  "use cache";
  cacheTag(CacheTags.users.all());
  cacheTag(CacheTags.users.byClerkId(clerkUserId));
  // We join each membership's organization name below, so this cache must also
  // react to org mutations (e.g. a rename). Without the org tag the sidebar
  // switcher keeps showing the stale name until the user cache happens to bust.
  cacheTag(CacheTags.organizations.all());
  return prisma.user.findUnique({
    where: { clerkUserId },
    select: {
      role: true,
      name: true,
      activeOrgId: true,
      memberships: {
        select: {
          orgId: true,
          role: true,
          createdAt: true,
          organization: { select: { id: true, name: true } },
        },
      },
    },
  });
}
