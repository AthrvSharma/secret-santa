import { getCurrentUser } from "@/lib/auth";
import { getGroupWorkspace, getUserGroups } from "@/lib/queries";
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

  const groups = await getUserGroups(user.id);
  const { group: requestedGroupId, tab } = await searchParams;

  const activeGroupId =
    groups.find((g) => g.id === requestedGroupId)?.id ?? groups[0]?.id ?? null;

  const initialWorkspace = activeGroupId
    ? await getGroupWorkspace(activeGroupId, user.id)
    : null;

  const validTab =
    tab === "circle" || tab === "wishlist" || tab === "reveal"
      ? tab
      : undefined;

  return (
    <WorkspaceClient
      user={user}
      initialGroups={groups}
      initialActiveGroupId={activeGroupId}
      initialWorkspace={initialWorkspace}
      initialTab={validTab}
    />
  );
}
