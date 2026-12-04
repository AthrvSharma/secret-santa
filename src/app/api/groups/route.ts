import crypto from "node:crypto";
import { getCurrentUser, isAdminUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getAvailableAdminCircles, getUserGroups } from "@/lib/queries";
import {
  checkRateLimit,
  noStoreJson,
  parseJsonBody,
  rateLimitResponse,
  verifySameOrigin,
} from "@/lib/security";

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += chars[crypto.randomInt(0, chars.length)];
  }
  return `SANTA-${suffix}`;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }
  const [groups, availableAdminCircles] = await Promise.all([
    getUserGroups(user.id),
    getAvailableAdminCircles(user.id),
  ]);
  return noStoreJson({ groups, availableAdminCircles });
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminUser(user)) {
    return noStoreJson(
      { error: "Only the Atelier Admin can create Secret Santa circles." },
      { status: 403 }
    );
  }

  const limit = checkRateLimit(`group:create:${user.id}`, 20, 60 * 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const parsed = await parseJsonBody<{
    name?: string;
    budgetCap?: string;
    exchangeDate?: string;
    description?: string;
  }>(req);
  if (!parsed.ok) return parsed.error;

  try {
    const body = parsed.data;
    const name = (body.name ?? "").trim();
    if (name.length < 2) {
      return noStoreJson(
        { error: "Please enter a group name (at least 2 characters)." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const now = new Date().toISOString();

    const created = await db.transaction(async (tx) => {
      let inviteCode = "";
      for (let attempt = 0; attempt < 8; attempt++) {
        const candidate = generateInviteCode();
        const exists = await tx.queryOne<{ id: string }>(
          "SELECT id FROM groups WHERE invite_code = $1",
          [candidate]
        );
        if (!exists) {
          inviteCode = candidate;
          break;
        }
      }
      if (!inviteCode) {
        throw new Error("Could not reserve unique invite code.");
      }

      const groupId = crypto.randomUUID();
      await tx.execute(
        `INSERT INTO groups (id, name, invite_code, budget_cap, exchange_date, description, host_user_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          groupId,
          name.slice(0, 80),
          inviteCode,
          (body.budgetCap ?? "$35").trim().slice(0, 30) || "$35",
          (body.exchangeDate ?? "2026-12-24").trim().slice(0, 20) || "2026-12-24",
          (body.description ?? "").trim().slice(0, 280),
          user.id,
          now,
        ]
      );

      await tx.execute(
        `INSERT INTO group_members (id, group_id, user_id, joined_at)
         VALUES ($1, $2, $3, $4)`,
        [crypto.randomUUID(), groupId, user.id, now]
      );

      return { groupId, inviteCode };
    });

    return noStoreJson({ ok: true, ...created });
  } catch (err) {
    console.error("Create group error:", err);
    return noStoreJson(
      { error: "Could not create Secret Santa group." },
      { status: 500 }
    );
  }
}
