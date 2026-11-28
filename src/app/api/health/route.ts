import { prisma } from "@/lib/db";
import { getRedis } from "@/lib/redis";
import { storageHealthy } from "@/lib/storage";
import { json } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Liveness/readiness probe for load balancers and orchestrators. */
export async function GET() {
  const withTimeout = <T,>(p: Promise<T>, ms = 3000) => Promise.race([p, new Promise<never>((_, r) => setTimeout(() => r(new Error("timeout")), ms))]);
  const [db, redis, storage] = await Promise.all([
    withTimeout(prisma.$queryRaw`SELECT 1`).then(() => true).catch(() => false),
    withTimeout(getRedis().ping()).then((r) => r === "PONG").catch(() => false),
    withTimeout(storageHealthy()).catch(() => false),
  ]);
  const ok = db && redis && storage;
  return json({ ok, db, redis, storage, time: new Date().toISOString() }, { status: ok ? 200 : 503 });
}
