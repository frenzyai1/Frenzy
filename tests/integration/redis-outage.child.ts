// Runs with REDIS_URL pointing at a port where nothing listens (see redis-outage.test.ts).
import { rateLimit } from "@/lib/rate-limit";
import { enqueueAnalyze, closeQueues } from "@/lib/queue";
import { capacitySnapshot } from "@/lib/monitoring";
import { getRedis } from "@/lib/redis";

async function timed<T>(fn: () => Promise<T>) {
  const t0 = Date.now();
  try {
    return { ms: Date.now() - t0, value: await fn(), ms2: Date.now() - t0 };
  } catch (err) {
    return { ms: 0, ms2: Date.now() - t0, error: (err as Error).name };
  }
}

async function main() {
  const limits = [];
  for (let i = 0; i < 4; i++) limits.push(await timed(() => rateLimit("outage", "1.2.3.4", 3, 60)));
  const enqueue = await timed(() => enqueueAnalyze("does-not-matter"));
  const capacity = await timed(() => capacitySnapshot());
  console.log(JSON.stringify({ limits: limits.map((l) => ({ ms: l.ms2, ok: (l.value as { ok: boolean }).ok, store: (l.value as { store: string }).store })), enqueue: { ms: enqueue.ms2, error: enqueue.error }, capacity: { ms: capacity.ms2, state: (capacity.value as { state: string }).state } }));
  getRedis().disconnect();
  await closeQueues().catch(() => undefined);
  process.exit(0);
}
void main();
