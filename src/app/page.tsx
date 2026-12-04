import { getCurrentUser, isAdminUser } from "@/lib/auth";
import {
  getAdminOverview,
  getAvailableAdminCircles,
  getGroupWorkspace,
  getUserGroups,
} from "@/lib/queries";
import { LandingScreen } from "@/components/LandingScreen";
import { WorkspaceClient } from "@/components/WorkspaceClient";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string; tab?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    return <LandingScreen isAuthenticated={false} />;
  }

  const isAdmin = isAdminUser(user);
  const [groups, availableAdminCircles, adminOverview] = await Promise.all([
    getUserGroups(user.id),
    getAvailableAdminCircles(user.id),
    isAdmin ? getAdminOverview(user.id) : Promise.resolve(null),
  ]);
  const { group: requestedGroupId, tab } = await searchParams;

  const activeGroupId =
    groups.find((g) => g.id === requestedGroupId)?.id ?? groups[0]?.id ?? null;

  const initialWorkspace = activeGroupId
    ? await getGroupWorkspace(activeGroupId, user.id)
    : null;

  const validTab =
    tab === "circle" ||
    tab === "wishlist" ||
    tab === "reveal" ||
    (isAdmin && tab === "admin")
      ? tab
      : undefined;

  return (
    <WorkspaceClient
      user={user}
      initialGroups={groups}
      initialAvailableAdminCircles={availableAdminCircles}
      initialAdminOverview={adminOverview}
      initialActiveGroupId={activeGroupId}
      initialWorkspace={initialWorkspace}
      initialTab={validTab}
    />
  );
}
