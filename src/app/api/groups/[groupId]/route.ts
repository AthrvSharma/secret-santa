import { getCurrentUser, isAdminUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getGroupWorkspace } from "@/lib/queries";
import { noStoreJson, verifySameOrigin } from "@/lib/security";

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

export async function DELETE(
  req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminUser(user)) {
    return noStoreJson({ error: "Admin access required." }, { status: 403 });
  }

  const { groupId } = await context.params;
  const db = await getDb();
  const res = await db.execute("DELETE FROM groups WHERE id = $1", [groupId]);
  if (res.rowCount === 0) {
    return noStoreJson({ error: "Circle not found." }, { status: 404 });
  }

  return noStoreJson({ ok: true });
}
