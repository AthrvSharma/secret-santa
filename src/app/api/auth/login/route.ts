import { getDb } from "@/lib/db";
import { setSessionCookie, verifyPassword } from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  noStoreJson,
  parseJsonBody,
  rateLimitResponse,
  verifySameOrigin,
} from "@/lib/security";

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`login:ip:${ip}`, 25, 60_000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(ipLimit.retryAfterSec);
  }

  const parsed = await parseJsonBody<{ email?: string; password?: string }>(req);
  if (!parsed.ok) return parsed.error;

  try {
    const email = (parsed.data.email ?? "").trim().toLowerCase();
    const password = parsed.data.password ?? "";

    if (!email || !password) {
      return noStoreJson(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const accountLimit = checkRateLimit(`login:acct:${ip}:${email}`, 10, 60_000);
    if (!accountLimit.allowed) {
      return rateLimitResponse(
        accountLimit.retryAfterSec,
        "Too many sign-in attempts for this account. Please wait a minute."
      );
    }

    const db = await getDb();
    const user = await db.queryOne<{
      id: string;
      password_hash: string;
      token_version: number;
    }>("SELECT id, password_hash, token_version FROM users WHERE email = $1", [
      email,
    ]);

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return noStoreJson(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    await setSessionCookie(user.id, Number(user.token_version ?? 1), req);
    return noStoreJson({ ok: true });
  } catch (err) {
    console.error("Login error:", err);
    return noStoreJson(
      { error: "Unable to sign in right now." },
      { status: 500 }
    );
  }
}
