import { getRedis } from "@/lib/redis";

export interface RateLimitResult {
  ok: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Fixed-window rate limiter backed by Redis. Used purely as an anti-abuse / anti-automation
 * safeguard (bursts per minute). It is never used as a usage quota.
 */
export async function rateLimit(bucket: string, key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
  const window = Math.floor(Date.now() / 1000 / windowSec);
  const redisKey = `rl:${bucket}:${key}:${window}`;
  try {
    const redis = getRedis();
    const [[, count]] = (await redis.multi().incr(redisKey).expire(redisKey, windowSec + 1).exec()) as [[Error | null, number]];
    const retryAfterSec = windowSec - (Math.floor(Date.now() / 1000) % windowSec);
    return { ok: count <= limit, limit, remaining: Math.max(0, limit - count), retryAfterSec };
  } catch (err) {
    // Fail open: an unavailable Redis must not lock every user out of the platform.
    console.error("[rate-limit] redis unavailable, allowing request", (err as Error).message);
    return { ok: true, limit, remaining: limit, retryAfterSec: 0 };
  }
}

export async function resetRateLimit(bucket: string, key: string, windowSec: number) {
  const window = Math.floor(Date.now() / 1000 / windowSec);
  await getRedis().del(`rl:${bucket}:${key}:${window}`).catch(() => undefined);
}
