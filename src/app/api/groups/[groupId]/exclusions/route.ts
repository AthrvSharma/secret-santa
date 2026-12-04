import crypto from "node:crypto";
import { getCurrentUser, isAdminUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  checkRateLimit,
  noStoreJson,
  parseJsonBody,
  rateLimitResponse,
  verifySameOrigin,
} from "@/lib/security";

export async function POST(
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
    return noStoreJson(
      { error: "Only the Atelier Admin can manage exclusion rules." },
      { status: 403 }
    );
  }

  const limit = checkRateLimit(`exclusion:${user.id}`, 60, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const parsed = await parseJsonBody<{ userAId?: string; userBId?: string }>(
    req,
    8 * 1024
  );
  if (!parsed.ok) return parsed.error;

  const { groupId } = await context.params;
  const userAId = parsed.data.userAId ?? "";
  const userBId = parsed.data.userBId ?? "";

  if (!userAId || !userBId || userAId === userBId) {
    return noStoreJson(
      { error: "Select two different participants to exclude." },
      { status: 400 }
    );
  }

  const [first, second] = userAId < userBId ? [userAId, userBId] : [userBId, userAId];
  const db = await getDb();

  const result = await db.transaction(async (tx) => {
    const group = await tx.queryOne<{
      id: string;
      host_user_id: string;
      draw_status: string;
    }>(
      `SELECT id, host_user_id, draw_status FROM groups WHERE id = $1 ${tx.forUpdateSuffix()}`,
      [groupId]
    );

    if (!group) {
      return { status: 404 as const, payload: { error: "Group not found" } };
    }
    if (group.draw_status === "drawn") {
      return {
        status: 409 as const,
        payload: { error: "Reset the draw before editing exclusion rules." },
      };
    }

    const memberCheck = await tx.queryOne<{ c: number | string }>(
      "SELECT COUNT(*) AS c FROM group_members WHERE group_id = $1 AND user_id IN ($2, $3)",
      [groupId, first, second]
    );

    if (Number(memberCheck?.c ?? 0) !== 2) {
      return {
        status: 400 as const,
        payload: { error: "Both users must belong to this Secret Santa circle." },
      };
    }

    await tx.execute(
      `INSERT INTO exclusions (id, group_id, user_a_id, user_b_id, bidirectional)
       VALUES ($1, $2, $3, $4, 1)
       ON CONFLICT (group_id, user_a_id, user_b_id) DO NOTHING`,
      [crypto.randomUUID(), groupId, first, second]
    );

    return { status: 200 as const, payload: { ok: true } };
  });

  return noStoreJson(result.payload, { status: result.status });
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
    return noStoreJson({ error: "Forbidden" }, { status: 403 });
  }

  const limit = checkRateLimit(`exclusion-del:${user.id}`, 60, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const { groupId } = await context.params;
  const { searchParams } = new URL(req.url);
  const ruleId = searchParams.get("ruleId");
  if (!ruleId) {
    return noStoreJson({ error: "Missing ruleId" }, { status: 400 });
  }

  const db = await getDb();
  const group = await db.queryOne<{ id: string; host_user_id: string; draw_status: string }>(
    "SELECT id, host_user_id, draw_status FROM groups WHERE id = $1",
    [groupId]
  );

  if (!group) {
    return noStoreJson({ error: "Group not found" }, { status: 404 });
  }
  if (group.draw_status === "drawn") {
    return noStoreJson(
      { error: "Reset the draw before removing exclusion rules." },
      { status: 409 }
    );
  }

  await db.execute("DELETE FROM exclusions WHERE id = $1 AND group_id = $2", [
    ruleId,
    groupId,
  ]);

  return noStoreJson({ ok: true });
}
