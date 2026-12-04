import crypto from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  checkRateLimit,
  noStoreJson,
  parseJsonBody,
  rateLimitResponse,
  verifySameOrigin,
} from "@/lib/security";

const MAX_GROUP_MEMBERS = 500;

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = checkRateLimit(`group:join:${user.id}`, 30, 10 * 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const parsed = await parseJsonBody<{ inviteCode?: string; groupId?: string }>(
    req,
    8 * 1024
  );
  if (!parsed.ok) return parsed.error;

  try {
    const code = (parsed.data.inviteCode ?? "")
      .trim()
      .toUpperCase()
      .slice(0, 32);
    const requestedGroupId = (parsed.data.groupId ?? "").trim().slice(0, 80);

    if (!code && !requestedGroupId) {
      return noStoreJson(
        { error: "Please enter an invite code or select an open circle." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const result = await db.transaction(async (tx) => {
      const group = code
        ? await tx.queryOne<{
            id: string;
            name: string;
            draw_status: string;
          }>(
            `SELECT id, name, draw_status FROM groups WHERE invite_code = $1 ${tx.forUpdateSuffix()}`,
            [code]
          )
        : await tx.queryOne<{
            id: string;
            name: string;
            draw_status: string;
          }>(
            `SELECT g.id, g.name, g.draw_status
             FROM groups g
             INNER JOIN users host ON host.id = g.host_user_id
             WHERE g.id = $1 AND (host.role = 'admin' OR host.id = 'admin')
             ${tx.forUpdateSuffix()}`,
            [requestedGroupId]
          );

      if (!group) {
        return {
          status: 404 as const,
          payload: {
            error: code
              ? `No circle found with invite code "${code}".`
              : "Open circle not found.",
          },
        };
      }

      const already = await tx.queryOne<{ id: string }>(
        "SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2",
        [group.id, user.id]
      );

      if (already) {
        return {
          status: 200 as const,
          payload: { ok: true, groupId: group.id, alreadyMember: true },
        };
      }

      if (group.draw_status === "drawn") {
        return {
          status: 409 as const,
          payload: {
            error:
              "This circle has already drawn names! Ask the host to reset the draw before you join.",
          },
        };
      }

      const countRow = await tx.queryOne<{ cnt: number | string }>(
        "SELECT COUNT(*) AS cnt FROM group_members WHERE group_id = $1",
        [group.id]
      );
      if (Number(countRow?.cnt ?? 0) >= MAX_GROUP_MEMBERS) {
        return {
          status: 409 as const,
          payload: {
            error: `This circle has reached its ${MAX_GROUP_MEMBERS}-player capacity.`,
          },
        };
      }

      await tx.execute(
        `INSERT INTO group_members (id, group_id, user_id, joined_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (group_id, user_id) DO NOTHING`,
        [crypto.randomUUID(), group.id, user.id, new Date().toISOString()]
      );

      return {
        status: 200 as const,
        payload: { ok: true, groupId: group.id },
      };
    });

    return noStoreJson(result.payload, { status: result.status });
  } catch (err) {
    console.error("Join group error:", err);
    return noStoreJson(
      { error: "Could not join group." },
      { status: 500 }
    );
  }
}
