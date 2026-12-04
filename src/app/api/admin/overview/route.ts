import { getCurrentUser, isAdminUser } from "@/lib/auth";
import { getAdminOverview } from "@/lib/queries";
import { noStoreJson } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminUser(user)) {
    return noStoreJson({ error: "Admin access required." }, { status: 403 });
  }

  const overview = await getAdminOverview(user.id);
  if (!overview) {
    return noStoreJson({ error: "Admin access required." }, { status: 403 });
  }

  return noStoreJson(overview);
}
