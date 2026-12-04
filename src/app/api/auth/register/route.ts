import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import {
  hashPassword,
  pickAvatarColor,
  setSessionCookie,
} from "@/lib/auth";
import { EMPTY_PREFERENCES } from "@/lib/types";
import {
  checkRateLimit,
  getClientIp,
  noStoreJson,
  parseJsonBody,
  rateLimitResponse,
  verifySameOrigin,
} from "@/lib/security";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_GROUP_MEMBERS = 500;

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`register:ip:${ip}`, 15, 10 * 60_000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(ipLimit.retryAfterSec);
  }

  const parsed = await parseJsonBody<{
    name?: string;
    email?: string;
    password?: string;
    inviteCode?: string;
  }>(req);
  if (!parsed.ok) return parsed.error;

  try {
    const name = (parsed.data.name ?? "").trim().slice(0, 80);
    const email = (parsed.data.email ?? "").trim().toLowerCase().slice(0, 140);
    const password = parsed.data.password ?? "";
    const inviteCode = (parsed.data.inviteCode ?? "")
      .trim()
      .toUpperCase()
      .slice(0, 32);

    if (name.length < 2) {
      return noStoreJson(
        { error: "Please enter your full name (at least 2 characters)." },
        { status: 400 }
      );
    }
    if (!EMAIL_RE.test(email)) {
      return noStoreJson(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }
    if (password.length < 6 || password.length > 128) {
      return noStoreJson(
        { error: "Password must be between 6 and 128 characters." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const avatarColor = pickAvatarColor();
    const now = new Date().toISOString();

    const outcome = await db.transaction(async (tx) => {
      const existing = await tx.queryOne<{ id: string }>(
        "SELECT id FROM users WHERE LOWER(email) = $1",
        [email]
      );
      if (existing) {
        return { status: 409 as const, error: "An account with this email already exists. Please log in." };
      }

      let targetGroupIds: string[] = [];
      if (inviteCode) {
        const group = await tx.queryOne<{ id: string; draw_status: string }>(
          `SELECT id, draw_status FROM groups WHERE invite_code = $1 ${tx.forUpdateSuffix()}`,
          [inviteCode]
        );
        if (!group) {
          return {
            status: 404 as const,
            error: `No Secret Santa circle found for code "${inviteCode}".`,
          };
        }
        if (group.draw_status === "drawn") {
          return {
            status: 409 as const,
            error:
              "This circle has already drawn names! Ask the admin to reset the draw before you join.",
          };
        }
        const countRow = await tx.queryOne<{ cnt: number | string }>(
          "SELECT COUNT(*) AS cnt FROM group_members WHERE group_id = $1",
          [group.id]
        );
        if (Number(countRow?.cnt ?? 0) >= MAX_GROUP_MEMBERS) {
          return {
            status: 409 as const,
            error: `This circle has reached its ${MAX_GROUP_MEMBERS}-player capacity.`,
          };
        }
        targetGroupIds = [group.id];
      } else {
        // Automatically attach newly registered accounts to open Admin-hosted circles
        const openAdminGroups = await tx.query<{
          id: string;
          member_count: number | string;
        }>(
          `SELECT
             g.id,
             (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) AS member_count
           FROM groups g
           INNER JOIN users host ON host.id = g.host_user_id
           WHERE (host.role = 'admin' OR host.id = 'admin')
             AND g.draw_status = 'open'
           ORDER BY g.created_at DESC`
        );
        targetGroupIds = openAdminGroups
          .filter((g) => Number(g.member_count) < MAX_GROUP_MEMBERS)
          .map((g) => g.id);
      }

      await tx.execute(
        `INSERT INTO users (id, name, email, password_hash, avatar_color, bio_preferences, token_version, role, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 1, 'member', $7)`,
        [
          userId,
          name,
          email,
          passwordHash,
          avatarColor,
          JSON.stringify(EMPTY_PREFERENCES),
          now,
        ]
      );

      for (const gid of targetGroupIds) {
        await tx.execute(
          `INSERT INTO group_members (id, group_id, user_id, joined_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (group_id, user_id) DO NOTHING`,
          [crypto.randomUUID(), gid, userId, now]
        );
      }

      return { status: 200 as const, joinedGroupId: targetGroupIds[0] ?? null };
    });

    if (outcome.status !== 200) {
      return noStoreJson({ error: outcome.error }, { status: outcome.status });
    }

    await setSessionCookie(userId, 1, req);
    return noStoreJson({
      ok: true,
      joinedGroupId: outcome.joinedGroupId,
    });
  } catch (err) {
    console.error("Register error:", err);
    return noStoreJson(
      { error: "Unable to create account. Please try again." },
      { status: 500 }
    );
  }
}
