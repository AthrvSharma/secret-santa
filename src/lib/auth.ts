import crypto from "node:crypto";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { getDb } from "./db.ts";
import { EMPTY_PREFERENCES, parsePreferences } from "./types.ts";
import type { BioPreferences, PublicUser } from "./types.ts";

const SESSION_COOKIE = "santa_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SEC * 1000;

declare global {
  // eslint-disable-next-line no-var
  var __santaSessionSecret: string | undefined;
}

export function hasConfiguredSessionSecret(): boolean {
  return Boolean(
    process.env.SANTA_SESSION_SECRET?.trim() ||
      process.env.SESSION_SECRET?.trim() ||
      process.env.AUTH_SECRET?.trim()
  );
}

/**
 * Resolves the HMAC session signing key without writing to ephemeral disks:
 * 1) Explicit env var (`SANTA_SESSION_SECRET` / `SESSION_SECRET` / `AUTH_SECRET`)
 * 2) Shared secret row stored atomically in `app_kv` (Postgres / SQLite) so
 *    even multi-instance serverless containers share one stable key.
 */
async function getSessionSecret(): Promise<string> {
  const envSecret =
    process.env.SANTA_SESSION_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim();

  if (envSecret) {
    global.__santaSessionSecret = envSecret;
    return envSecret;
  }

  if (global.__santaSessionSecret) {
    return global.__santaSessionSecret;
  }

  const db = await getDb();
  const generated = crypto.randomBytes(32).toString("hex");
  await db.execute(
    `INSERT INTO app_kv (k, v, created_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (k) DO NOTHING`,
    ["session_secret", generated, new Date().toISOString()]
  );

  const row = await db.queryOne<{ v: string }>(
    "SELECT v FROM app_kv WHERE k = $1",
    ["session_secret"]
  );
  const resolved = row?.v || generated;
  global.__santaSessionSecret = resolved;
  return resolved;
}

async function signToken(payload: string): Promise<string> {
  const secret = await getSessionSecret();
  const sig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

async function verifyToken(token: string): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const secret = await getSessionSecret();
  const expected = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return payload;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

function isSecureCookieRequest(req?: Request): boolean {
  if (process.env.SANTA_COOKIE_SECURE === "true") return true;
  if (process.env.SANTA_COOKIE_SECURE === "false") return false;
  if (!req) {
    return Boolean(process.env.VERCEL || process.env.HTTPS === "true");
  }
  const forwardedProto = req.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  return req.url.startsWith("https://");
}

export async function setSessionCookie(
  userId: string,
  tokenVersion = 1,
  req?: Request
) {
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({
      uid: userId,
      v: tokenVersion,
      iat: now,
      exp: now + SESSION_MAX_AGE_MS,
    })
  ).toString("base64url");

  const token = await signToken(payload);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureCookieRequest(req),
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export { parsePreferences };

export function isAdminUser(
  user: Pick<PublicUser, "id" | "role" | "isAdmin"> | null | undefined
): boolean {
  if (!user) return false;
  return Boolean(user.isAdmin || user.role === "admin" || user.id === "admin");
}

export async function getCurrentUser(): Promise<PublicUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const payload = await verifyToken(token);
  if (!payload) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { uid?: string; exp?: number; v?: number };

    if (!parsed.uid) return null;
    if (typeof parsed.exp === "number" && Date.now() > parsed.exp) {
      return null;
    }

    const db = await getDb();
    const row = await db.queryOne<{
      id: string;
      name: string;
      email: string;
      avatar_color: string;
      bio_preferences: string;
      token_version: number;
      role: string | null;
    }>(
      "SELECT id, name, email, avatar_color, bio_preferences, token_version, role FROM users WHERE id = $1",
      [parsed.uid]
    );

    if (!row) return null;
    if (
      typeof parsed.v === "number" &&
      typeof row.token_version === "number" &&
      parsed.v !== row.token_version
    ) {
      return null;
    }

    const isAdmin = row.role === "admin" || row.id === "admin";
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      avatarColor: row.avatar_color,
      preferences: parsePreferences(row.bio_preferences),
      role: isAdmin ? "admin" : "member",
      isAdmin,
    };
  } catch {
    return null;
  }
}

const AVATAR_PALETTE = [
  "#e11d48",
  "#10b981",
  "#f59e0b",
  "#38bdf8",
  "#a855f7",
  "#ec4899",
  "#14b8a6",
  "#f97316",
];

export function pickAvatarColor(): string {
  return AVATAR_PALETTE[crypto.randomInt(0, AVATAR_PALETTE.length)];
}
