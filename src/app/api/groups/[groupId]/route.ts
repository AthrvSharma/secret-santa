import { getCurrentUser } from "@/lib/auth";
import { getGroupWorkspace } from "@/lib/queries";
import { noStoreJson } from "@/lib/security";

export async function GET(
  _req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }

  const { groupId } = await context.params;
  const workspace = await getGroupWorkspace(groupId, user.id);
  if (!workspace) {
    return noStoreJson({ error: "Group not found" }, { status: 404 });
  }

  return noStoreJson(workspace);
}
