import { NextResponse } from "next/server";

interface RateBucket {
  count: number;
  resetAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __santaRateBuckets: Map<string, RateBucket> | undefined;
}

const MAX_RATE_BUCKETS = 10_000;

function getBuckets(): Map<string, RateBucket> {
  if (!global.__santaRateBuckets) {
    global.__santaRateBuckets = new Map<string, RateBucket>();
  }
  return global.__santaRateBuckets;
}

export function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp =
    req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip");
  return realIp ? realIp.trim().slice(0, 64) : "local";
}

/**
 * Bounded fixed-window rate limiter to protect auth endpoints, link-preview
 * fetches, and draw mutations under free-tier serverless/VPS quotas.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const buckets = getBuckets();
  const now = Date.now();

  if (buckets.size >= MAX_RATE_BUCKETS) {
    for (const [k, b] of buckets.entries()) {
      if (now >= b.resetAt) buckets.delete(k);
      if (buckets.size < MAX_RATE_BUCKETS * 0.75) break;
    }
    if (buckets.size >= MAX_RATE_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey) buckets.delete(oldestKey);
    }
  }

  const existing = buckets.get(key);
  if (!existing || now >= existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSec: Math.ceil(windowMs / 1000),
    };
  }

  existing.count += 1;
  const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  if (existing.count > limit) {
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSec,
  };
}

/**
 * Blocks cross-site state-changing requests sent by browsers while allowing
 * same-origin fetches across proxies (Vercel, Netlify, Render, localhost).
 */
export function verifySameOrigin(req: Request): boolean {
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") return false;

  const hostHeader =
    req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!hostHeader) return true;
  const expectedHost = hostHeader.split(",")[0].trim().toLowerCase();

  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = req.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  return true;
}

export async function parseJsonBody<T>(
  req: Request,
  maxBytes = 64 * 1024
): Promise<{ ok: true; data: T } | { ok: false; error: NextResponse }> {
  try {
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (contentLength > maxBytes) {
      return {
        ok: false,
        error: noStoreJson(
          { error: "Request payload exceeds allowed size limit." },
          { status: 413 }
        ),
      };
    }

    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > maxBytes) {
      return {
        ok: false,
        error: noStoreJson(
          { error: "Request payload exceeds allowed size limit." },
          { status: 413 }
        ),
      };
    }

    if (!raw.trim()) {
      return { ok: true, data: {} as T };
    }

    return { ok: true, data: JSON.parse(raw) as T };
  } catch {
    return {
      ok: false,
      error: noStoreJson({ error: "Invalid JSON request body." }, { status: 400 }),
    };
  }
}

export function noStoreJson(data: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store, max-age=0");
  }
  return NextResponse.json(data, { ...init, headers });
}

export function rateLimitResponse(
  retryAfterSec: number,
  message = "Too many requests. Please wait a moment before trying again."
) {
  return noStoreJson(
    { error: message, retryAfterSec },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSec),
      },
    }
  );
}
