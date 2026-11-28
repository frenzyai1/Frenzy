import { getRedis, isRedisReady } from "@/lib/redis";
import { withTimeout } from "@/lib/timeout";

export interface RateLimitResult {
  ok: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
  /** "memory" while Redis is unavailable (limit enforced per app instance). */
  store: "redis" | "memory";
}

const MAX_MEMORY_KEYS = 50_000;
const FALLBACK_WARN_INTERVAL_MS = 60_000;

// Shared through globalThis: Next.js can load separate module instances per route bundle,
// and every bundle must count against the same fallback window.
const state = globalThis as unknown as {
  frenzyRateLimitMemory?: Map<string, { count: number; expiresAt: number }>;
  frenzyRateLimitWarnedAt?: number;
};

function memoryStore() {
  return (state.frenzyRateLimitMemory ??= new Map());
}

function memoryIncrement(id: string, windowSec: number): number {
  const store = memoryStore();
  const now = Date.now();
  if (store.size >= MAX_MEMORY_KEYS) {
    for (const [k, v] of store) if (v.expiresAt <= now) store.delete(k);
    // Still full of live windows: drop the oldest entries rather than grow without bound.
    for (const k of store.keys()) {
      if (store.size < MAX_MEMORY_KEYS) break;
      store.delete(k);
    }
  }
  const entry = store.get(id);
  if (!entry || entry.expiresAt <= now) {
    store.set(id, { count: 1, expiresAt: now + windowSec * 1000 });
    return 1;
  }
  entry.count += 1;
  return entry.count;
}

function warnFallback(reason: string) {
  const now = Date.now();
  if (process.env.NODE_ENV === "test" || now - (state.frenzyRateLimitWarnedAt ?? 0) < FALLBACK_WARN_INTERVAL_MS) return;
  state.frenzyRateLimitWarnedAt = now;
  console.warn(`[rate-limit] Redis unavailable (${reason}); enforcing limits in memory on this instance until it returns.`);
}

function redisTimeoutMs() {
  return Number(process.env.RATE_LIMIT_REDIS_TIMEOUT_MS || 1_500);
}

/**
 * Fixed-window rate limiter backed by Redis. Used purely as an anti-abuse / anti-automation
 * safeguard (bursts per window). It is never used as a usage quota.
 *
 * It never hangs and never fails open: when Redis is down or slow, the same limit is enforced
 * with an in-memory window on this instance (with N instances the effective limit during an
 * outage is at most N × limit).
 */
export async function rateLimit(bucket: string, key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
  const nowSec = Math.floor(Date.now() / 1000);
  const id = `rl:${bucket}:${key}:${Math.floor(nowSec / windowSec)}`;
  const retryAfterSec = windowSec - (nowSec % windowSec);
  const result = (count: number, store: RateLimitResult["store"]): RateLimitResult => ({
    ok: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfterSec,
    store,
  });

  if (!isRedisReady()) {
    warnFallback(`connection ${getRedis().status}`);
    return result(memoryIncrement(id, windowSec), "memory");
  }
  try {
    const replies = await withTimeout(getRedis().multi().incr(id).expire(id, windowSec + 1).exec(), redisTimeoutMs(), "rate limiter");
    const [incrError, count] = replies?.[0] ?? [new Error("empty MULTI reply"), null];
    if (incrError || typeof count !== "number") throw incrError ?? new Error("unexpected INCR reply");
    return result(count, "redis");
  } catch (err) {
    warnFallback((err as Error).message);
    return result(memoryIncrement(id, windowSec), "memory");
  }
}

export async function resetRateLimit(bucket: string, key: string, windowSec: number) {
  const id = `rl:${bucket}:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
  memoryStore().delete(id);
  if (isRedisReady()) await withTimeout(getRedis().del(id), redisTimeoutMs(), "rate limiter reset").catch(() => undefined);
}
