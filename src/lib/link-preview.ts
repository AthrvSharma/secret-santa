import dns from "node:dns/promises";
import net from "node:net";
import { deriveReadableGiftTitle } from "./types.ts";

export interface LinkPreviewResult {
  valid: boolean;
  normalizedUrl: string | null;
  domain: string | null;
  title: string | null;
  image: string | null;
}

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^169\.254\./,
  /^0\./,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
  /\.local$/i,
  /\.internal$/i,
];

const MAX_HTML_BYTES = 768 * 1024; // Cap HTML read to protect serverless RAM while catching large SSR store heads/JSON-LD
const MAX_REDIRECT_HOPS = 3;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // IETF protocol assignments
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const ver = net.isIP(ip);
  if (ver === 4) return isPrivateIpv4(ip);
  if (ver === 6) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("::ffff:")) {
      return isPrivateIpv4(ip.slice("::ffff:".length));
    }
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // ULA fc00::/7
    if (
      ip.startsWith("fe8") ||
      ip.startsWith("fe9") ||
      ip.startsWith("fea") ||
      ip.startsWith("feb")
    ) {
      return true; // Link-local fe80::/10
    }
    return false;
  }
  return true;
}

async function isPublicTarget(parsed: URL): Promise<boolean> {
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!host || PRIVATE_HOST_PATTERNS.some((re) => re.test(host))) {
    return false;
  }
  if (net.isIP(host)) {
    return !isPrivateOrReservedIp(host);
  }
  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (records.length === 0) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
    })
    .trim();
}

function extractJsonLdProduct(
  html: string
): { title: string | null; image: string | null } {
  const scripts = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const m of scripts) {
    const raw = m[1]?.trim();
    if (!raw || raw.length > 80_000) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (queue.length > 0) {
        const node = queue.shift();
        if (!node || typeof node !== "object") continue;
        const obj = node as Record<string, unknown>;
        if (Array.isArray(obj["@graph"])) {
          queue.push(...(obj["@graph"] as unknown[]));
        }
        const type = String(obj["@type"] ?? "").toLowerCase();
        if (type.includes("product") && typeof obj.name === "string" && obj.name.trim()) {
          let image: string | null = null;
          if (typeof obj.image === "string") {
            image = obj.image;
          } else if (Array.isArray(obj.image) && typeof obj.image[0] === "string") {
            image = obj.image[0];
          } else if (
            obj.image &&
            typeof obj.image === "object" &&
            typeof (obj.image as Record<string, unknown>).url === "string"
          ) {
            image = String((obj.image as Record<string, unknown>).url);
          }
          return {
            title: decodeHtmlEntities(obj.name).slice(0, 160),
            image,
          };
        }
      }
    } catch {
      // ignore invalid JSON-LD block
    }
  }
  return { title: null, image: null };
}

function resolveHttpImage(rawImage: string | null, base: URL): string | null {
  if (!rawImage) return null;
  try {
    const imgUrl = new URL(rawImage.trim(), base);
    if (imgUrl.protocol !== "http:" && imgUrl.protocol !== "https:") {
      return null;
    }
    // Avoid mixed-content image blocking on HTTPS deployments for same-site assets
    const baseRoot = base.hostname.replace(/^www\./i, "");
    if (
      imgUrl.protocol === "http:" &&
      base.protocol === "https:" &&
      (imgUrl.hostname === base.hostname ||
        imgUrl.hostname === baseRoot ||
        imgUrl.hostname.endsWith(`.${baseRoot}`) ||
        imgUrl.hostname.endsWith("cdn.shopify.com"))
    ) {
      imgUrl.protocol = "https:";
    }
    return imgUrl.toString();
  } catch {
    return null;
  }
}

const GENERIC_TITLE_PHRASES = [
  "buy products online",
  "online shopping site",
  "online shopping india",
  "robot check",
  "sorry! something went wrong",
  "just a moment",
  "attention required",
  "access denied",
  "human verification",
  "security check",
  "pardon our interruption",
  "verify you are human",
  "403 forbidden",
  "page not found",
  "are you a robot",
  "site maintenance",
  "temporarily unavailable",
];

/**
 * Rejects generic storefront homepage titles and anti-bot challenge pages
 * so callers can fall back cleanly to the human-readable URL slug title.
 */
export function isGenericOrBlockedTitle(
  rawTitle: string | null | undefined,
  domain: string
): boolean {
  if (!rawTitle) return true;
  const cleaned = decodeHtmlEntities(rawTitle).replace(/\s+/g, " ").trim();
  if (cleaned.length < 3) return true;
  const lower = cleaned.toLowerCase();
  const bareDomain = domain.replace(/^www\./i, "").toLowerCase();
  const bareLower = lower.replace(/^www\./i, "");
  const rootName = bareDomain.split(".")[0] ?? "";
  if (
    bareLower === bareDomain ||
    lower === domain.toLowerCase() ||
    (rootName && lower === rootName) ||
    /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|co\.in|org|net|io|shop|store)$/i.test(
      lower
    )
  ) {
    return true;
  }
  return GENERIC_TITLE_PHRASES.some((phrase) => lower.includes(phrase));
}

async function fetchMicrolinkFallback(
  normalizedUrl: string,
  domain: string
): Promise<{ title: string | null; image: string | null }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3200);
  try {
    const endpoint = `https://api.microlink.io/?url=${encodeURIComponent(normalizedUrl)}`;
    const res = await fetch(endpoint, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return { title: null, image: null };
    const payload = (await res.json()) as {
      status?: string;
      data?: {
        title?: string | null;
        image?: { url?: string | null } | null;
        logo?: { url?: string | null } | null;
      };
    };
    if (payload.status !== "success" || !payload.data) {
      return { title: null, image: null };
    }
    const base = new URL(normalizedUrl);
    const candidateImg = payload.data.image?.url ?? null;
    const candidateLogo = payload.data.logo?.url ?? null;
    const validImg =
      candidateImg && !candidateImg.startsWith("data:")
        ? resolveHttpImage(candidateImg, base)
        : null;
    const validLogo =
      candidateLogo && !candidateLogo.startsWith("data:")
        ? resolveHttpImage(candidateLogo, base)
        : null;

    const rawTitle = payload.data.title ?? null;
    const cleanTitle =
      rawTitle && !isGenericOrBlockedTitle(rawTitle, domain)
        ? decodeHtmlEntities(rawTitle).slice(0, 160)
        : null;

    return {
      title: cleanTitle,
      image: validImg || validLogo,
    };
  } catch {
    return { title: null, image: null };
  } finally {
    clearTimeout(timeout);
  }
}

async function resolveVerifiedStoreFavicon(domain: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1800);
  const faviconUrl = `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(`https://${domain}`)}&size=128`;
  try {
    const res = await fetch(faviconUrl, { signal: controller.signal });
    const ct = (res.headers.get("content-type") ?? "").toLowerCase();
    await res.body?.cancel().catch(() => undefined);
    if (res.ok && ct.startsWith("image/")) {
      return faviconUrl;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function extractFallbackStoreImage(html: string): string | null {
  const inlineProductImage =
    html.match(/<meta[^>]+itemprop=["']image["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+itemprop=["']image["']/i)?.[1] ??
    html.match(/<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i)?.[1] ??
    html.match(/"hiRes"\s*:\s*"(https?:[^"]+)"/i)?.[1] ??
    html.match(/"large"\s*:\s*"(https?:[^"]+)"/i)?.[1] ??
    html.match(/(https:\/\/rukminim\d+\.flixcart\.com\/image\/[^"'\s<>]+\.(?:jpe?g|png|webp))/i)?.[1];
  if (inlineProductImage) return decodeHtmlEntities(inlineProductImage);

  // Extract highest-signal touch icon / site icon when retailer shell hides product photo
  const iconTags = html.matchAll(/<link\b[^>]*>/gi);
  let fallbackIcon: string | null = null;
  for (const m of iconTags) {
    const tag = m[0];
    const rel = tag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? "";
    if (!rel.includes("icon")) continue;
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1]?.trim();
    if (!href) continue;
    if (rel.includes("apple-touch-icon")) {
      return decodeHtmlEntities(href);
    }
    if (!fallbackIcon || (!href.endsWith(".svg") && fallbackIcon.endsWith(".svg"))) {
      fallbackIcon = decodeHtmlEntities(href);
    }
  }
  return fallbackIcon;
}
function extractMeta(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      "i"
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      "i"
    ),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) return decodeHtmlEntities(match[1]);
  }
  return null;
}

export function sanitizeExternalUrl(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2000) return null;

  // Reject any explicit non-HTTP(S) scheme (`javascript:`, `file:`, `data:`, etc.)
  if (/^[a-zA-Z][a-zA-Z0-9+-]*:/.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    const host = parsed.hostname.replace(/^\[|\]$/g, "");
    if (!host || PRIVATE_HOST_PATTERNS.some((re) => re.test(host))) {
      return null;
    }
    if (net.isIP(host) && isPrivateOrReservedIp(host)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const slice =
        total + value.byteLength > maxBytes
          ? value.subarray(0, maxBytes - total)
          : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (total >= maxBytes) break;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

export async function fetchLinkPreview(rawUrl: string): Promise<LinkPreviewResult> {
  const initial = sanitizeExternalUrl(rawUrl);
  if (!initial) {
    return {
      valid: false,
      normalizedUrl: null,
      domain: null,
      title: null,
      image: null,
    };
  }

  const domain = initial.hostname.replace(/^www\./i, "");
  const normalizedUrl = initial.toString();

  if (!(await isPublicTarget(initial))) {
    return {
      valid: false,
      normalizedUrl: null,
      domain: null,
      title: null,
      image: null,
    };
  }

  try {
    let currentUrl = initial;
    let res: Response | null = null;

    const fallbackTitle = deriveReadableGiftTitle(normalizedUrl);
    let cleanTitle: string | null = null;
    let resolvedImage: string | null = null;
    let blockedOrSparse = false;

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      try {
        res = await fetch(currentUrl.toString(), {
          signal: controller.signal,
          redirect: "manual",
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
          },
        });
      } finally {
        clearTimeout(timeout);
      }

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location || hop === MAX_REDIRECT_HOPS) {
          blockedOrSparse = true;
          break;
        }
        const nextUrl = sanitizeExternalUrl(
          new URL(location, currentUrl).toString()
        );
        if (!nextUrl || !(await isPublicTarget(nextUrl))) {
          blockedOrSparse = true;
          break;
        }
        currentUrl = nextUrl;
        continue;
      }

      break;
    }

    const contentType = res?.headers.get("content-type") ?? "";
    const isChallengeStatus =
      !res ||
      !res.ok ||
      res.status === 202 ||
      res.status === 403 ||
      res.status === 429 ||
      res.status === 503;

    if (
      res &&
      !blockedOrSparse &&
      !isChallengeStatus &&
      contentType.includes("text/html")
    ) {
      const html = await readBoundedText(res, MAX_HTML_BYTES);
      const ld = extractJsonLdProduct(html);
      const candidateTitle =
        ld.title ||
        extractMeta(html, "og:title") ||
        extractMeta(html, "twitter:title") ||
        extractMeta(html, "title") ||
        html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() ||
        null;

      if (candidateTitle && !isGenericOrBlockedTitle(candidateTitle, domain)) {
        cleanTitle = decodeHtmlEntities(candidateTitle).slice(0, 160);
      }

      const rawImage =
        extractMeta(html, "og:image:secure_url") ||
        extractMeta(html, "og:image:url") ||
        extractMeta(html, "og:image") ||
        extractMeta(html, "twitter:image:src") ||
        extractMeta(html, "twitter:image") ||
        ld.image ||
        extractFallbackStoreImage(html);
      resolvedImage = resolveHttpImage(rawImage, currentUrl);

      if (html.length < 3500 && !resolvedImage) {
        blockedOrSparse = true;
      }
    } else {
      blockedOrSparse = true;
    }

    // Tier 2: Enrich missing title or photo on WAF-protected retailers (Amazon, Zepto, etc.)
    if (blockedOrSparse || !resolvedImage || !cleanTitle) {
      const ml = await fetchMicrolinkFallback(normalizedUrl, domain);
      if (!cleanTitle && ml.title) cleanTitle = ml.title;
      if (!resolvedImage && ml.image) resolvedImage = ml.image;
    }

    // Tier 3: Verified high-res storefront icon when page hides image metadata cleanly
    if (!resolvedImage) {
      resolvedImage = await resolveVerifiedStoreFavicon(domain);
    }

    return {
      valid: true,
      normalizedUrl,
      domain,
      title: cleanTitle ?? fallbackTitle,
      image: resolvedImage,
    };
  } catch {
    const fallbackImg = await resolveVerifiedStoreFavicon(domain).catch(() => null);
    return {
      valid: true,
      normalizedUrl,
      domain,
      title: deriveReadableGiftTitle(normalizedUrl),
      image: fallbackImg,
    };
  }
}
