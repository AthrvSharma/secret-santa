import dns from "node:dns/promises";
import net from "node:net";
import { deriveReadableGiftTitle, isLikelyLogoOrIconUrl } from "./types.ts";

export type PreviewImageKind = "direct" | "product" | "og" | "none";

export interface LinkPreviewResult {
  valid: boolean;
  normalizedUrl: string | null;
  domain: string | null;
  title: string | null;
  image: string | null;
  imageKind?: PreviewImageKind;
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

const ALLOWED_WEB_PORTS = new Set(["", "80", "443", "8080", "8443"]);
const MAX_HTML_BYTES = 850 * 1024; // Cap HTML read to protect serverless RAM while catching SSR heads/hydration
const MAX_REDIRECT_HOPS = 4;

const RASTER_IMAGE_CONTENT_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
];

function isRasterImageContentType(ct: string): boolean {
  const lower = ct.split(";")[0]?.trim().toLowerCase() ?? "";
  return RASTER_IMAGE_CONTENT_TYPES.includes(lower);
}

function isDirectImagePath(url: URL): boolean {
  return /\.(?:jpe?g|png|webp|avif|gif)$/i.test(url.pathname);
}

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
    if (ip.startsWith("ff")) return true; // Multicast ff00::/8
    if (ip.startsWith("64:ff9b:")) return true; // NAT64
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
  if (!ALLOWED_WEB_PORTS.has(parsed.port)) {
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
    .replace(/\\u002F/gi, "/")
    .replace(/\\u0026/gi, "&")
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

function resolveHttpImage(rawImage: string | null, base: URL): string | null {
  if (!rawImage) return null;
  const cleaned = decodeHtmlEntities(rawImage).replace(/\\+/g, (m) =>
    m.length >= 1 ? "" : m
  );
  if (!cleaned || cleaned.startsWith("data:") || cleaned.startsWith("blob:")) {
    return null;
  }
  try {
    const imgUrl = new URL(cleaned.trim(), base);
    if (imgUrl.protocol !== "http:" && imgUrl.protocol !== "https:") {
      return null;
    }
    if (imgUrl.username || imgUrl.password) return null;
    if (!ALLOWED_WEB_PORTS.has(imgUrl.port)) return null;
    const host = imgUrl.hostname.replace(/^\[|\]$/g, "");
    if (!host || PRIVATE_HOST_PATTERNS.some((re) => re.test(host))) {
      return null;
    }
    if (net.isIP(host) && isPrivateOrReservedIp(host)) {
      return null;
    }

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

function extractImageUrlFromJsonValue(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === "string") return val;
  if (Array.isArray(val)) {
    for (const entry of val) {
      const found = extractImageUrlFromJsonValue(entry);
      if (found) return found;
    }
    return null;
  }
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    for (const k of ["url", "contentUrl", "src", "imageUrl", "image_url"]) {
      if (typeof obj[k] === "string" && obj[k]) {
        return String(obj[k]);
      }
    }
  }
  return null;
}

function extractJsonLdProduct(
  html: string
): { title: string | null; image: string | null } {
  const scripts = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const m of scripts) {
    const raw = m[1]?.trim();
    if (!raw || raw.length > 120_000) continue;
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
        if (obj.mainEntity && typeof obj.mainEntity === "object") {
          queue.push(obj.mainEntity);
        }
        if (Array.isArray(obj.hasVariant)) {
          queue.push(...(obj.hasVariant as unknown[]));
        }
        const type = String(obj["@type"] ?? "").toLowerCase();
        if (
          (type.includes("product") || type.includes("offer")) &&
          typeof obj.name === "string" &&
          obj.name.trim()
        ) {
          const image = extractImageUrlFromJsonValue(obj.image);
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

function extractSiteIconUrls(html: string, base: URL): Set<string> {
  const icons = new Set<string>();
  const iconTags = html.matchAll(/<link\b[^>]*>/gi);
  for (const m of iconTags) {
    const tag = m[0];
    const rel = tag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? "";
    if (!rel.includes("icon")) continue;
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1]?.trim();
    const resolved = resolveHttpImage(href ?? null, base);
    if (resolved) icons.add(resolved);
  }
  return icons;
}

function scoreImageCandidate(
  url: string,
  baseScore: number,
  siteIcons: Set<string>,
  slugTokens: string[]
): number {
  if (!url || siteIcons.has(url) || isLikelyLogoOrIconUrl(url)) {
    return -1;
  }
  let score = baseScore;
  const lower = url.toLowerCase();

  if (
    /cdn\.zeptonow\.com\/production\/.*(?:product|cms|inventory|tr:)/i.test(lower) ||
    /m\.media-amazon\.com\/images\/i\//i.test(lower) ||
    /rukminim\d+\.flixcart\.com\/image\//i.test(lower) ||
    /assets\.myntassets\.com\//i.test(lower) ||
    /cdn\.shopify\.com\/s\/files\//i.test(lower)
  ) {
    score += 20;
  }

  for (const tok of slugTokens) {
    if (tok.length >= 4 && lower.includes(tok)) {
      score += 8;
    }
  }

  if (/(?:og_default|social[_-]?share|placeholder|banner|hero-bg)/i.test(lower)) {
    score -= 25;
  }
  return score;
}

function extractSmartProductImages(
  html: string,
  base: URL,
  ldImage: string | null
): { image: string | null; kind: PreviewImageKind } {
  const siteIcons = extractSiteIconUrls(html, base);
  const slugTokens = base.pathname
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4);

  const candidates: Array<{ url: string; score: number; kind: PreviewImageKind }> = [];

  const pushCandidate = (
    raw: string | null | undefined,
    baseScore: number,
    kind: PreviewImageKind
  ) => {
    const resolved = resolveHttpImage(raw ?? null, base);
    if (!resolved) return;
    const score = scoreImageCandidate(resolved, baseScore, siteIcons, slugTokens);
    if (score > 0) {
      candidates.push({ url: resolved, score, kind });
    }
  };

  // 1. JSON-LD Product schema
  pushCandidate(ldImage, 105, "product");

  // 2. Hydration / retailer JSON patterns (__NEXT_DATA__, Amazon hiRes, Flipkart, Zepto CDN, etc.)
  const hydrationPatterns: Array<[RegExp, number]> = [
    [/"hiRes"\s*:\s*"(https?:[^"]+)"/gi, 98],
    [/"large"\s*:\s*"(https?:[^"]+)"/gi, 92],
    [/"(?:productImage|mainImage|primaryImage|imageUrl|image_url)"\s*:\s*"(https?:[^"]+)"/gi, 90],
    [/(https:\/\/cdn\.zeptonow\.com\/production\/[^"'\s<>]+\.(?:jpe?g|png|webp|avif))/gi, 96],
    [/(https:\/\/rukminim\d+\.flixcart\.com\/image\/[^"'\s<>]+\.(?:jpe?g|png|webp))/gi, 96],
    [/(https:\/\/m\.media-amazon\.com\/images\/I\/[^"'\s<>]+\.(?:jpe?g|png|webp))/gi, 96],
    [/(https:\/\/assets\.myntassets\.com\/[^"'\s<>]+\.(?:jpe?g|png|webp))/gi, 92],
  ];
  for (const [re, weight] of hydrationPatterns) {
    let count = 0;
    for (const m of html.matchAll(re)) {
      if (m[1]) {
        pushCandidate(m[1], weight, "product");
        count++;
        if (count >= 4) break;
      }
    }
  }

  // 3. Explicit OpenGraph / Twitter / Schema meta tags
  pushCandidate(extractMeta(html, "og:image:secure_url"), 82, "og");
  pushCandidate(extractMeta(html, "og:image:url"), 81, "og");
  pushCandidate(extractMeta(html, "og:image"), 80, "og");
  pushCandidate(extractMeta(html, "twitter:image:src"), 78, "og");
  pushCandidate(extractMeta(html, "twitter:image"), 77, "og");
  pushCandidate(
    html.match(/<meta[^>]+itemprop=["']image["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+itemprop=["']image["']/i)?.[1],
    84,
    "product"
  );
  pushCandidate(
    html.match(/<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i)?.[1],
    74,
    "og"
  );

  // 4. Body <img> tags with strong product attributes (capped scan for performance)
  let imgMatches = 0;
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    if (++imgMatches > 50) break;
    const tag = m[0];
    const src =
      tag.match(/\bdata-old-hires\s*=\s*["']([^"']+)["']/i)?.[1] ??
      tag.match(/\bdata-src\s*=\s*["']([^"']+)["']/i)?.[1] ??
      tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!src) continue;
    const lowerTag = tag.toLowerCase();
    let imgWeight = 52;
    if (lowerTag.includes("landingimage") || lowerTag.includes("product")) {
      imgWeight += 24;
    }
    if (lowerTag.includes("alt=") && slugTokens.some((t) => lowerTag.includes(t))) {
      imgWeight += 18;
    }
    pushCandidate(src, imgWeight, "product");
  }

  if (candidates.length === 0) {
    return { image: null, kind: "none" };
  }
  candidates.sort((a, b) => b.score - a.score);
  return { image: candidates[0].url, kind: candidates[0].kind };
}

async function tryShopifyJsonFallback(
  parsed: URL,
  domain: string
): Promise<{ title: string | null; image: string | null } | null> {
  const productMatch = parsed.pathname.match(/^(\/products\/[^/?#]+)\/?$/i);
  const collectionMatch = parsed.pathname.match(/^(\/collections\/[^/?#]+)\/?$/i);
  let jsonEndpoint: string | null = null;
  if (productMatch) {
    jsonEndpoint = `${parsed.origin}${productMatch[1].replace(/\.json$/i, "")}.json`;
  } else if (collectionMatch) {
    jsonEndpoint = `${parsed.origin}${collectionMatch[1]}/products.json?limit=1`;
  }
  if (!jsonEndpoint) return null;

  let endpointUrl: URL;
  try {
    endpointUrl = new URL(jsonEndpoint);
  } catch {
    return null;
  }
  if (!(await isPublicTarget(endpointUrl))) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2400);
  try {
    const res = await fetch(endpointUrl.toString(), {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
    });
    const ct = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!res.ok || !ct.includes("json")) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    const text = await readBoundedText(res, 128 * 1024);
    const data = JSON.parse(text) as {
      product?: { title?: string; image?: { src?: string }; images?: Array<{ src?: string }> };
      products?: Array<{ title?: string; image?: { src?: string }; images?: Array<{ src?: string }> }>;
    };
    const product = data.product ?? data.products?.[0];
    if (!product) return null;

    const rawImg = product.images?.[0]?.src ?? product.image?.src ?? null;
    const validImg = resolveHttpImage(rawImg, parsed);
    const cleanImg = validImg && !isLikelyLogoOrIconUrl(validImg) ? validImg : null;
    const cleanTitle =
      product.title && !isGenericOrBlockedTitle(product.title, domain)
        ? decodeHtmlEntities(product.title).slice(0, 160)
        : null;

    if (!cleanImg && !cleanTitle) return null;
    return { title: cleanTitle, image: cleanImg };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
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

    // Never pass brand logo as a product photo
    const productImg =
      validImg &&
      validImg !== validLogo &&
      !isLikelyLogoOrIconUrl(validImg)
        ? validImg
        : null;

    const rawTitle = payload.data.title ?? null;
    const cleanTitle =
      rawTitle && !isGenericOrBlockedTitle(rawTitle, domain)
        ? decodeHtmlEntities(rawTitle).slice(0, 160)
        : null;

    return {
      title: cleanTitle,
      image: productImg,
    };
  } catch {
    return { title: null, image: null };
  } finally {
    clearTimeout(timeout);
  }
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
    if (!ALLOWED_WEB_PORTS.has(parsed.port)) {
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

/**
 * Validates an explicit direct image URL provided by a user (ensuring SSRF-safe public target).
 */
export async function validateDirectImageUrl(
  rawImageUrl: string
): Promise<string | null> {
  const parsed = sanitizeExternalUrl(rawImageUrl);
  if (!parsed) return null;
  if (!(await isPublicTarget(parsed))) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3200);
  try {
    const res = await fetch(parsed.toString(), {
      method: "HEAD",
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
      },
    });
    const finalParsed = sanitizeExternalUrl(res.url || parsed.toString());
    if (!finalParsed || !(await isPublicTarget(finalParsed))) {
      return null;
    }
    const ct = (res.headers.get("content-type") ?? "").toLowerCase();
    if (res.ok && isRasterImageContentType(ct)) {
      return finalParsed.toString();
    }
  } catch {
    // Fall back to extension check if CDN rejects HEAD requests
  } finally {
    clearTimeout(timeout);
  }

  return isDirectImagePath(parsed) ? parsed.toString() : null;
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
      imageKind: "none",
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
      imageKind: "none",
    };
  }

  try {
    let currentUrl = initial;
    let res: Response | null = null;

    const fallbackTitle = deriveReadableGiftTitle(normalizedUrl);
    let cleanTitle: string | null = null;
    let resolvedImage: string | null = null;
    let imageKind: PreviewImageKind = "none";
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
              "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
          },
        });
      } finally {
        clearTimeout(timeout);
      }

      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => undefined);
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

    const contentType = (res?.headers.get("content-type") ?? "").toLowerCase();

    // Tier 0: Direct image link (either by HTTP Content-Type or verified raster image response)
    if (res && res.ok && isRasterImageContentType(contentType)) {
      await res.body?.cancel().catch(() => undefined);
      return {
        valid: true,
        normalizedUrl: currentUrl.toString(),
        domain,
        title: fallbackTitle,
        image: currentUrl.toString(),
        imageKind: "direct",
      };
    }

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

      const extracted = extractSmartProductImages(html, currentUrl, ld.image);
      resolvedImage = extracted.image;
      imageKind = extracted.kind;

      if (html.length < 3500 && !resolvedImage) {
        blockedOrSparse = true;
      }
    } else {
      await res?.body?.cancel().catch(() => undefined);
      blockedOrSparse = true;
    }

    // Tier 1.5: Shopify JSON storefront endpoint (catches real product image when OG is a store logo)
    if (!resolvedImage || !cleanTitle) {
      const shopify = await tryShopifyJsonFallback(currentUrl, domain);
      if (shopify) {
        if (!cleanTitle && shopify.title) cleanTitle = shopify.title;
        if (!resolvedImage && shopify.image) {
          resolvedImage = shopify.image;
          imageKind = "product";
        }
      }
    }

    // Tier 2: Enrich missing title or non-logo product photo via Microlink
    if (blockedOrSparse || !resolvedImage || !cleanTitle) {
      const ml = await fetchMicrolinkFallback(normalizedUrl, domain);
      if (!cleanTitle && ml.title) cleanTitle = ml.title;
      if (!resolvedImage && ml.image) {
        resolvedImage = ml.image;
        imageKind = "og";
      }
    }

    // Tier 2.5: If URL explicitly ends in a raster image extension and wasn't flagged as a logo
    if (!resolvedImage && isDirectImagePath(currentUrl) && !isLikelyLogoOrIconUrl(currentUrl.toString())) {
      resolvedImage = currentUrl.toString();
      imageKind = "direct";
    }

    return {
      valid: true,
      normalizedUrl,
      domain,
      title: cleanTitle ?? fallbackTitle,
      image: resolvedImage,
      imageKind,
    };
  } catch {
    const directImgFallback =
      isDirectImagePath(initial) && !isLikelyLogoOrIconUrl(normalizedUrl)
        ? normalizedUrl
        : null;
    return {
      valid: true,
      normalizedUrl,
      domain,
      title: deriveReadableGiftTitle(normalizedUrl),
      image: directImgFallback,
      imageKind: directImgFallback ? "direct" : "none",
    };
  }
}
