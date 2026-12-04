import { getDb, resolveDbEngine } from "@/lib/db";
import { hasConfiguredSessionSecret } from "@/lib/auth";
import { noStoreJson } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    const probe = await db.ping();
    return noStoreJson({
      ok: probe.ok,
      engine: probe.engine,
      dbLatencyMs: probe.latencyMs,
      sessionSecretFromEnv: hasConfiguredSessionSecret(),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Healthcheck failed:", err);
    return noStoreJson(
      {
        ok: false,
        engine: resolveDbEngine(),
        error: "Database unreachable",
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
