import { getRedis, isRedisReady } from "@/lib/redis";
import { withTimeout } from "@/lib/timeout";

const MONITORING_TIMEOUT_MS = 3_000;
import { getQueue, QUEUE_NAMES } from "@/lib/queue";

export const WORKER_KEY_PREFIX = "frenzy:worker:";
export const HEARTBEAT_TTL_SEC = 30;

export interface WorkerHeartbeat {
  id: string;
  hostname: string;
  pid: number;
  startedAt: string;
  lastSeen: string;
  concurrency: number;
  active: number;
  processed: number;
  failed: number;
  avgProcessingMs: number | null;
  loadAvg: number[];
  cpuCount: number;
  memoryRssBytes: number;
  freeMemBytes: number;
  freeDiskBytes: number;
  ffmpegVersion: string;
  paused: boolean;
}

export async function listWorkers(): Promise<WorkerHeartbeat[]> {
  if (!isRedisReady()) throw new Error(`Redis is ${getRedis().status}`);
  return withTimeout(readHeartbeats(), MONITORING_TIMEOUT_MS, "worker heartbeats");
}

async function readHeartbeats(): Promise<WorkerHeartbeat[]> {
  const redis = getRedis();
  const keys: string[] = [];
  let cursor = "0";
  do {
    const [next, batch] = await redis.scan(cursor, "MATCH", `${WORKER_KEY_PREFIX}*`, "COUNT", 200);
    keys.push(...batch);
    cursor = next;
  } while (cursor !== "0");
  if (!keys.length) return [];
  const values = await redis.mget(keys);
  return values
    .filter((v): v is string => !!v)
    .map((v) => JSON.parse(v) as WorkerHeartbeat)
    .sort((a, b) => a.hostname.localeCompare(b.hostname) || a.id.localeCompare(b.id));
}

export async function queueSnapshot() {
  if (!isRedisReady()) throw new Error(`Redis is ${getRedis().status}`);
  return withTimeout(readQueueCounts(), MONITORING_TIMEOUT_MS, "queue snapshot");
}

async function readQueueCounts() {
  const out: Record<string, { waiting: number; active: number; delayed: number; failed: number; completed: number; paused: boolean }> = {};
  for (const [label, name] of Object.entries(QUEUE_NAMES)) {
    const q = getQueue(name);
    const counts = await q.getJobCounts("waiting", "active", "delayed", "failed", "completed", "paused", "prioritized", "waiting-children");
    out[label] = {
      waiting: (counts.waiting ?? 0) + (counts.prioritized ?? 0) + (counts.paused ?? 0),
      active: counts.active ?? 0,
      delayed: counts.delayed ?? 0,
      failed: counts.failed ?? 0,
      completed: counts.completed ?? 0,
      paused: await q.isPaused(),
    };
  }
  return out;
}

/**
 * Public, honest capacity snapshot: how busy the FFmpeg workers are and roughly how long a
 * new job will wait. Used by /status and the optimizer.
 */
export async function capacitySnapshot() {
  try {
    const [workers, queues] = await Promise.all([listWorkers(), queueSnapshot()]);
    const online = workers.filter((w) => !w.paused);
    const slots = online.reduce((a, w) => a + w.concurrency, 0);
    const busy = online.reduce((a, w) => a + w.active, 0);
    const waiting = queues.process!.waiting + queues.process!.delayed;
    const avgMs = online.map((w) => w.avgProcessingMs).filter((v): v is number => !!v);
    const avgJobMs = avgMs.length ? avgMs.reduce((a, b) => a + b, 0) / avgMs.length : 90_000;
    const estimatedWaitSec = slots > 0 ? Math.round(((waiting + Math.max(0, busy - slots + 1)) / slots) * (avgJobMs / 1000)) : null;
    let state: "operational" | "busy" | "degraded" | "offline" = "operational";
    if (slots === 0) state = "offline";
    else if (queues.process!.paused) state = "degraded";
    else if (waiting > slots * 3) state = "busy";
    return { ok: true as const, state, workersOnline: online.length, slots, busy, waiting, estimatedWaitSec, queuePaused: queues.process!.paused };
  } catch {
    return { ok: false as const, state: "degraded" as const, workersOnline: 0, slots: 0, busy: 0, waiting: 0, estimatedWaitSec: null, queuePaused: false };
  }
}
