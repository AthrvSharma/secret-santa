import { clearSessionCookie } from "@/lib/auth";
import { noStoreJson, verifySameOrigin } from "@/lib/security";

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }
  await clearSessionCookie();
  return noStoreJson({ ok: true });
}
