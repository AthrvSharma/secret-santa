import { handleSchedule } from "@vercel/schedules";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export const POST = handleSchedule(async (metadata) => {
  const db = await getDb();
  const probe = await db.ping();

  if (!probe.ok) {
    throw new Error(`Keep-alive database ping failed (${probe.engine})`);
  }

  console.info("[schedule:keepalive]", {
    schedule: metadata.name,
    executionId: metadata.executionId,
    scheduledAt: metadata.scheduledAt.toISOString(),
    engine: probe.engine,
    latencyMs: probe.latencyMs,
  });
});
