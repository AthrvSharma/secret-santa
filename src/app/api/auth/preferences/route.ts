import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { BioPreferences } from "@/lib/types";
import {
  checkRateLimit,
  noStoreJson,
  parseJsonBody,
  rateLimitResponse,
  verifySameOrigin,
} from "@/lib/security";

export async function PATCH(req: Request) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = checkRateLimit(`prefs:${user.id}`, 30, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const parsed = await parseJsonBody<Partial<BioPreferences>>(req);
  if (!parsed.ok) return parsed.error;

  try {
    const body = parsed.data;
    const nextPrefs: BioPreferences = {
      shirtSize: String(body.shirtSize ?? "").slice(0, 60),
      shoeSize: String(body.shoeSize ?? "").slice(0, 40),
      favoriteTreats: String(body.favoriteTreats ?? "").slice(0, 200),
      allergies: String(body.allergies ?? "").slice(0, 200),
      dislikes: String(body.dislikes ?? "").slice(0, 200),
      deliveryNote: String(body.deliveryNote ?? "").slice(0, 240),
    };

    const db = await getDb();
    await db.execute("UPDATE users SET bio_preferences = $1 WHERE id = $2", [
      JSON.stringify(nextPrefs),
      user.id,
    ]);

    return noStoreJson({ ok: true, preferences: nextPrefs });
  } catch {
    return noStoreJson(
      { error: "Could not save preferences." },
      { status: 400 }
    );
  }
}
