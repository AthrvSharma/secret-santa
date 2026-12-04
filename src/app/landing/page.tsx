import { getCurrentUser } from "@/lib/auth";
import { LandingScreen } from "@/components/LandingScreen";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const user = await getCurrentUser();
  return <LandingScreen isAuthenticated={Boolean(user)} />;
}
