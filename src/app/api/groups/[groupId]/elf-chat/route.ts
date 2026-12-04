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

  const limit = checkRateLimit(`elf:${user.id}`, 30, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const parsed = await parseJsonBody<{
    perspective?: "santa" | "giftee";
    message?: string;
  }>(req, 8 * 1024);
  if (!parsed.ok) return parsed.error;

  const { groupId } = await context.params;
  const body = parsed.data;
  const text = (body.message ?? "").trim();

  if (!text || text.length > 500) {
    return noStoreJson(
      { error: "Message must be between 1 and 500 characters." },
      { status: 400 }
    );
  }

  const perspective = body.perspective;
  if (perspective !== "santa" && perspective !== "giftee") {
    return noStoreJson({ error: "Invalid chat channel" }, { status: 400 });
  }

  const db = await getDb();
  const query =
    perspective === "santa"
      ? "SELECT id FROM assignments WHERE group_id = $1 AND santa_user_id = $2"
      : "SELECT id FROM assignments WHERE group_id = $1 AND recipient_user_id = $2";

  const assignment = await db.queryOne<{ id: string }>(query, [
    groupId,
    user.id,
  ]);

  if (!assignment) {
    return noStoreJson(
      { error: "Secret Santa draw has not happened yet." },
      { status: 404 }
    );
  }

  await db.execute(
    `INSERT INTO elf_messages (id, group_id, assignment_id, sender_role, body, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      crypto.randomUUID(),
      groupId,
      assignment.id,
      perspective,
      text,
      new Date().toISOString(),
    ]
  );

  return noStoreJson({ ok: true });
}
