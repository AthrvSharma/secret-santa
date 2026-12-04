import { getCurrentUser, isAdminUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { noStoreJson, verifySameOrigin } from "@/lib/security";

export async function DELETE(req: Request) {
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

  const { searchParams } = new URL(req.url);
  const targetUserId = (searchParams.get("userId") ?? "").trim();
  if (!targetUserId) {
    return noStoreJson({ error: "Missing userId." }, { status: 400 });
  }
  if (targetUserId === "admin" || targetUserId === user.id) {
    return noStoreJson(
      { error: "Cannot delete the Atelier Admin account." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const target = await db.queryOne<{ id: string; role: string | null }>(
    "SELECT id, role FROM users WHERE id = $1",
    [targetUserId]
  );
  if (!target) {
    return noStoreJson({ error: "User not found." }, { status: 404 });
  }
  if (target.role === "admin" || target.id === "admin") {
    return noStoreJson({ error: "Cannot delete an admin user." }, { status: 400 });
  }

  await db.execute("DELETE FROM users WHERE id = $1", [targetUserId]);
  return noStoreJson({ ok: true });
}
