import crypto from "node:crypto";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { AuthScreen } from "@/components/AuthScreen";

export const dynamic = "force-dynamic";

const MAX_GROUP_MEMBERS = 500;

export default async function JoinByCodePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const normalizedCode = decodeURIComponent(code).trim().toUpperCase().slice(0, 32);
  const user = await getCurrentUser();

  if (!user) {
    return <AuthScreen initialInviteCode={normalizedCode} />;
  }

  const db = await getDb();
  const groupId = await db.transaction(async (tx) => {
    const group = await tx.queryOne<{ id: string; draw_status: string }>(
      `SELECT id, draw_status FROM groups WHERE invite_code = $1 ${tx.forUpdateSuffix()}`,
      [normalizedCode]
    );

    if (!group) return null;

    const already = await tx.queryOne<{ id: string }>(
      "SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2",
      [group.id, user.id]
    );

    if (!already && group.draw_status === "open") {
      const countRow = await tx.queryOne<{ cnt: number | string }>(
        "SELECT COUNT(*) AS cnt FROM group_members WHERE group_id = $1",
        [group.id]
      );
      if (Number(countRow?.cnt ?? 0) < MAX_GROUP_MEMBERS) {
        await tx.execute(
          `INSERT INTO group_members (id, group_id, user_id, joined_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (group_id, user_id) DO NOTHING`,
          [crypto.randomUUID(), group.id, user.id, new Date().toISOString()]
        );
      }
    }

    return group.id;
  });

  if (!groupId) {
    redirect("/");
  }

  redirect(`/?group=${encodeURIComponent(groupId)}`);
}
