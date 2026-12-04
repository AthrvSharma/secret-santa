import crypto from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { generateSecretSantaAssignments } from "@/lib/assigner";
import {
  checkRateLimit,
  noStoreJson,
  rateLimitResponse,
  verifySameOrigin,
} from "@/lib/security";

const INSERT_CHUNK_SIZE = 100;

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

  const limit = checkRateLimit(`draw:${user.id}`, 30, 60 * 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const { groupId } = await context.params;
  const db = await getDb();

  try {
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
      if (group.host_user_id !== user.id) {
        return {
          status: 403 as const,
          payload: {
            error: "Only the circle host can trigger the random Secret Santa draw.",
          },
        };
      }
      if (group.draw_status === "drawn") {
        return {
          status: 409 as const,
          payload: {
            error: "Names are already drawn. Reset the draw first to shuffle again.",
          },
        };
      }

      const [members, exclusions] = await Promise.all([
        tx.query<{ user_id: string }>(
          "SELECT user_id FROM group_members WHERE group_id = $1",
          [groupId]
        ),
        tx.query<{
          user_a_id: string;
          user_b_id: string;
          bidirectional: number | boolean;
        }>(
          "SELECT user_a_id, user_b_id, bidirectional FROM exclusions WHERE group_id = $1",
          [groupId]
        ),
      ]);

      const pairs = generateSecretSantaAssignments(
        members.map((m) => m.user_id),
        exclusions.map((e) => ({
          userAId: e.user_a_id,
          userBId: e.user_b_id,
          bidirectional: Boolean(Number(e.bidirectional)),
        }))
      );

      await tx.execute("DELETE FROM assignments WHERE group_id = $1", [groupId]);

      // Batch insert pairs in 100-row multi-value statements so 100+ user draws
      // complete in 1-3 roundtrips cleanly inside the same transaction.
      for (let i = 0; i < pairs.length; i += INSERT_CHUNK_SIZE) {
        const chunk = pairs.slice(i, i + INSERT_CHUNK_SIZE);
        const params: unknown[] = [];
        const placeholders = chunk.map((pair, idx) => {
          const offset = idx * 4;
          params.push(
            crypto.randomUUID(),
            groupId,
            pair.santaUserId,
            pair.recipientUserId
          );
          return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`;
        });
        await tx.execute(
          `INSERT INTO assignments (id, group_id, santa_user_id, recipient_user_id)
           VALUES ${placeholders.join(", ")}`,
          params
        );
      }

      await tx.execute(
        `UPDATE groups SET draw_status = 'drawn', drawn_at = $1 WHERE id = $2`,
        [new Date().toISOString(), groupId]
      );

      return {
        status: 200 as const,
        payload: { ok: true, assignedCount: pairs.length },
      };
    });

    return noStoreJson(result.payload, { status: result.status });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unable to run Secret Santa draw.";
    return noStoreJson({ error: message }, { status: 400 });
  }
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

  const limit = checkRateLimit(`draw-reset:${user.id}`, 30, 60 * 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const { groupId } = await context.params;
  const db = await getDb();

  const result = await db.transaction(async (tx) => {
    const group = await tx.queryOne<{ id: string; host_user_id: string }>(
      `SELECT id, host_user_id FROM groups WHERE id = $1 ${tx.forUpdateSuffix()}`,
      [groupId]
    );

    if (!group) {
      return { status: 404 as const, payload: { error: "Group not found" } };
    }
    if (group.host_user_id !== user.id) {
      return {
        status: 403 as const,
        payload: { error: "Only the circle host can reset the draw." },
      };
    }

    await tx.execute("DELETE FROM assignments WHERE group_id = $1", [groupId]);
    await tx.execute(
      "UPDATE wishlist_items SET claimed_by_santa = 0 WHERE group_id = $1",
      [groupId]
    );
    await tx.execute(
      "UPDATE groups SET draw_status = 'open', drawn_at = NULL WHERE id = $1",
      [groupId]
    );

    return { status: 200 as const, payload: { ok: true } };
  });

  return noStoreJson(result.payload, { status: result.status });
}
