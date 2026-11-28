import { prisma } from "@/lib/db";
import { getRedis } from "@/lib/redis";
import { storageHealthy } from "@/lib/storage";
import { json } from "@/lib/api";
import { withTimeout } from "@/lib/timeout";

export const dynamic = "force-dynamic";

/** Liveness/readiness probe for load balancers and orchestrators. */
export async function GET() {
  const [db, redis, storage] = await Promise.all([
    withTimeout(prisma.$queryRaw`SELECT 1`, 3_000, "db health").then(() => true).catch(() => false),
    withTimeout(getRedis().ping(), 3_000, "redis health").then((r) => r === "PONG").catch(() => false),
    withTimeout(storageHealthy(), 3_000, "storage health").catch(() => false),
  ]);
  const ok = db && redis && storage;
  return json({ ok, db, redis, storage, time: new Date().toISOString() }, { status: ok ? 200 : 503 });
}
