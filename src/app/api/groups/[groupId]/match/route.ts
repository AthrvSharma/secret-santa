import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { GiftStatus } from "@/lib/types";
import {
  checkRateLimit,
  noStoreJson,
  parseJsonBody,
  rateLimitResponse,
  verifySameOrigin,
} from "@/lib/security";

const VALID_STATUSES: GiftStatus[] = [
  "planning",
  "purchased",
  "wrapped",
  "shipped",
];

export async function PATCH(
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

  const limit = checkRateLimit(`match:${user.id}`, 40, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const parsed = await parseJsonBody<{
    revealed?: boolean;
    giftStatus?: GiftStatus;
  }>(req, 8 * 1024);
  if (!parsed.ok) return parsed.error;

  const { groupId } = await context.params;
  const body = parsed.data;

  const db = await getDb();
  const assignment = await db.queryOne<{
    id: string;
    revealed_at: string | null;
    gift_status: GiftStatus;
  }>(
    "SELECT id, revealed_at, gift_status FROM assignments WHERE group_id = $1 AND santa_user_id = $2",
    [groupId, user.id]
  );

  if (!assignment) {
    return noStoreJson(
      { error: "No assignment found for you in this circle yet." },
      { status: 404 }
    );
  }

  if (body.revealed && !assignment.revealed_at) {
    await db.execute("UPDATE assignments SET revealed_at = $1 WHERE id = $2", [
      new Date().toISOString(),
      assignment.id,
    ]);
  }

  if (body.giftStatus && VALID_STATUSES.includes(body.giftStatus)) {
    await db.execute("UPDATE assignments SET gift_status = $1 WHERE id = $2", [
      body.giftStatus,
      assignment.id,
    ]);
  }

  return noStoreJson({ ok: true });
}
