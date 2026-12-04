import { getCurrentUser } from "@/lib/auth";
import { fetchLinkPreview } from "@/lib/link-preview";
import {
  checkRateLimit,
  noStoreJson,
  parseJsonBody,
  rateLimitResponse,
  verifySameOrigin,
} from "@/lib/security";

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = checkRateLimit(`link-preview:${user.id}`, 25, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const parsed = await parseJsonBody<{ url?: string }>(req, 8 * 1024);
  if (!parsed.ok) return parsed.error;

  try {
    const result = await fetchLinkPreview(parsed.data.url ?? "");
    if (!result.valid) {
      return noStoreJson(
        { error: "Please enter a valid external http/https product URL." },
        { status: 400 }
      );
    }
    return noStoreJson(result);
  } catch {
    return noStoreJson(
      { error: "Could not inspect product link." },
      { status: 400 }
    );
  }
}
