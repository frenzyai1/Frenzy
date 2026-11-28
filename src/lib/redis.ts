import IORedis, { type Redis, type RedisOptions } from "ioredis";
import { env } from "@/lib/env";

const globalForRedis = globalThis as unknown as { frenzyRedis?: Redis };

/** BullMQ requires maxRetriesPerRequest: null on its connections. */
export function createRedisConnection(overrides: RedisOptions = {}): Redis {
  return new IORedis(env.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: false,
    ...overrides,
  });
}

/** Shared connection for app-level commands (rate limiting, heartbeats, cancel flags). */
export function getRedis(): Redis {
  if (!globalForRedis.frenzyRedis) {
    globalForRedis.frenzyRedis = createRedisConnection();
    globalForRedis.frenzyRedis.on("error", (err) => {
      if (process.env.NODE_ENV !== "test") console.error("[redis]", err.message);
    });
  }
  return globalForRedis.frenzyRedis;
}
