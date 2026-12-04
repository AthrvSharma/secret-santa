import dns from "node:dns/promises";
import net from "node:net";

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

const MAX_HTML_BYTES = 256 * 1024; // Cap HTML read to protect serverless RAM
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
    .trim();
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

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      try {
        res = await fetch(currentUrl.toString(), {
          signal: controller.signal,
          redirect: "manual",
          headers: {
            "User-Agent":
              "Mozilla/5.0 (compatible; SecretSantaAtelier/1.0; +https://example.invalid)",
            Accept: "text/html,application/xhtml+xml",
          },
        });
      } finally {
        clearTimeout(timeout);
      }

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location || hop === MAX_REDIRECT_HOPS) {
          return { valid: true, normalizedUrl, domain, title: null, image: null };
        }
        const nextUrl = sanitizeExternalUrl(
          new URL(location, currentUrl).toString()
        );
        if (!nextUrl || !(await isPublicTarget(nextUrl))) {
          return { valid: true, normalizedUrl, domain, title: null, image: null };
        }
        currentUrl = nextUrl;
        continue;
      }

      break;
    }

    if (!res || !res.ok) {
      return { valid: true, normalizedUrl, domain, title: null, image: null };
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html")) {
      return { valid: true, normalizedUrl, domain, title: null, image: null };
    }

    const html = await readBoundedText(res, MAX_HTML_BYTES);
    const ogTitle =
      extractMeta(html, "og:title") ||
      extractMeta(html, "twitter:title") ||
      html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() ||
      null;

    const rawImage =
      extractMeta(html, "og:image") || extractMeta(html, "twitter:image");
    let resolvedImage: string | null = null;
    if (rawImage) {
      try {
        const imgUrl = new URL(rawImage, currentUrl);
        if (imgUrl.protocol === "http:" || imgUrl.protocol === "https:") {
          resolvedImage = imgUrl.toString();
        }
      } catch {
        resolvedImage = null;
      }
    }

    return {
      valid: true,
      normalizedUrl,
      domain,
      title: ogTitle ? decodeHtmlEntities(ogTitle).slice(0, 160) : null,
      image: resolvedImage,
    };
  } catch {
    return { valid: true, normalizedUrl, domain, title: null, image: null };
  }
}
