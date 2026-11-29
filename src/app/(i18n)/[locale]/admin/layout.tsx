import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { AdminHeader } from "@/components/layout/admin-header";
import { AdminSidebar } from "@/components/layout/admin-sidebar";
import { UnsavedChangesGuard } from "@/components/forms/UnsavedChangesGuard";
import { cacheTag } from "next/cache";
import { requireRole } from "@/lib/auth/requireRole";
import { safeAuth } from "@/lib/auth/safeAuth";
import { CacheTags } from "@/lib/cache/tags";
import { prisma } from "@/core/db/prisma";
import { AdminViewerNameProvider } from "@/features/users/components/DashboardViewerContext";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  try {
    await requireRole("ADMIN");
  } catch {
    const locale = await getLocale();
    redirect(`/${locale}/dashboard`);
  }
  const { userId } = await safeAuth();
  const viewerName = userId ? await fetchAdminName(userId) : null;

  // `overflow-clip` rather than `overflow-hidden` on the shell and <main>: the
  // shell must never be a scroll container. `hidden` still scrolls
  // programmatically (and to touch, on iOS Safari), so anything overflowing
  // sideways - a full-bleed header decoration, an over-wide child - could park
  // the whole page in a blank void beside the content. Wide content owns its
  // own scroller (tables, carousels); the shell only clips.
  //
  // `min-w-0` on <main> is REQUIRED alongside that: it's a flex item on the
  // horizontal axis here, so `min-width: auto` applies. A scroll container
  // (`overflow: hidden`) has an automatic minimum size of zero, which is what
  // used to let main shrink; `overflow: clip` is not a scroll container, so
  // without this main inherits the min-content width of the widest thing
  // inside it (an admin table is ~1050px) and shoves the whole row past the
  // viewport instead of letting the table scroll inside itself.
  return (
    <div className="flex h-dvh flex-col overflow-clip">
      <AdminHeader />
      <div className="flex flex-1 min-h-0">
        <AdminSidebar />
        <main className="flex-1 min-w-0 flex flex-col min-h-0 overflow-clip">
          {/* The name the admin home greets, for that page's route skeleton. */}
          <AdminViewerNameProvider name={viewerName}>{children}</AdminViewerNameProvider>
        </main>
      </div>
      <UnsavedChangesGuard />
    </div>
  );
}

async function fetchAdminName(clerkUserId: string) {
  "use cache";
  cacheTag(CacheTags.users.byClerkId(clerkUserId));
  const user = await prisma.user.findUnique({ where: { clerkUserId }, select: { name: true } });
  return user?.name ?? null;
}
