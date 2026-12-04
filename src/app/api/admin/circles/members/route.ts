import crypto from "node:crypto";
import { getCurrentUser, isAdminUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { noStoreJson, parseJsonBody, verifySameOrigin } from "@/lib/security";

const MAX_GROUP_MEMBERS = 500;

export async function POST(req: Request) {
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

  const parsed = await parseJsonBody<{ groupId?: string; userId?: string }>(
    req,
    8 * 1024
  );
  if (!parsed.ok) return parsed.error;

  const groupId = (parsed.data.groupId ?? "").trim();
  const targetUserId = (parsed.data.userId ?? "").trim();
  if (!groupId || !targetUserId) {
    return noStoreJson(
      { error: "groupId and userId are required." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const outcome = await db.transaction(async (tx) => {
    const group = await tx.queryOne<{ id: string; draw_status: string }>(
      `SELECT id, draw_status FROM groups WHERE id = $1 ${tx.forUpdateSuffix()}`,
      [groupId]
    );
    if (!group) {
      return { status: 404 as const, payload: { error: "Circle not found." } };
    }
    if (group.draw_status === "drawn") {
      return {
        status: 409 as const,
        payload: {
          error: "Reset the circle draw before adding or removing participants.",
        },
      };
    }

    const memberUser = await tx.queryOne<{ id: string }>(
      "SELECT id FROM users WHERE id = $1",
      [targetUserId]
    );
    if (!memberUser) {
      return { status: 404 as const, payload: { error: "User not found." } };
    }

    const countRow = await tx.queryOne<{ cnt: number | string }>(
      "SELECT COUNT(*) AS cnt FROM group_members WHERE group_id = $1",
      [groupId]
    );
    if (Number(countRow?.cnt ?? 0) >= MAX_GROUP_MEMBERS) {
      return {
        status: 409 as const,
        payload: { error: `Circle has reached ${MAX_GROUP_MEMBERS} members.` },
      };
    }

    await tx.execute(
      `INSERT INTO group_members (id, group_id, user_id, joined_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (group_id, user_id) DO NOTHING`,
      [crypto.randomUUID(), groupId, targetUserId, new Date().toISOString()]
    );
    return { status: 200 as const, payload: { ok: true } };
  });

  return noStoreJson(outcome.payload, { status: outcome.status });
}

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
  const groupId = (searchParams.get("groupId") ?? "").trim();
  const targetUserId = (searchParams.get("userId") ?? "").trim();
  if (!groupId || !targetUserId) {
    return noStoreJson(
      { error: "groupId and userId are required." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const group = await db.queryOne<{ id: string; draw_status: string }>(
    "SELECT id, draw_status FROM groups WHERE id = $1",
    [groupId]
  );
  if (!group) {
    return noStoreJson({ error: "Circle not found." }, { status: 404 });
  }
  if (group.draw_status === "drawn") {
    return noStoreJson(
      { error: "Reset the circle draw before removing participants." },
      { status: 409 }
    );
  }

  await db.execute(
    "DELETE FROM group_members WHERE group_id = $1 AND user_id = $2",
    [groupId, targetUserId]
  );
  return noStoreJson({ ok: true });
}
