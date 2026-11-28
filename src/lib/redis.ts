import IORedis, { type Redis } from "ioredis";
import { env } from "@/lib/env";

const globalForRedis = globalThis as unknown as { frenzyRedis?: Redis };

/**
 * Logs one line when a connection goes down and one when it comes back, instead of an error
 * on every reconnect attempt (which floods the terminal while Redis is unavailable).
 */
function logStateChanges(client: Redis, name: string): Redis {
  let down = false;
  client.on("error", (err: Error) => {
    if (down || process.env.NODE_ENV === "test") return;
    down = true;
    console.error(`[redis:${name}] unavailable: ${err.message}. Reconnecting in the background; repeated errors are suppressed until it is back.`);
  });
  client.on("ready", () => {
    if (down && process.env.NODE_ENV !== "test") console.info(`[redis:${name}] reconnected`);
    down = false;
  });
  return client;
}

/**
 * Connection for BullMQ *Workers* only. BullMQ requires `maxRetriesPerRequest: null` so blocking
 * commands wait for Redis to return. Never use it on an HTTP request path: with this setting a
 * command issued while Redis is down waits forever.
 */
export function createWorkerConnection(): Redis {
  return logStateChanges(new IORedis(env.redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true }), "worker");
}

/**
 * Connection for code that runs while handling requests (rate limiting, queue producers, cancel
 * flags, monitoring). Commands are retried at most once and callers add explicit timeouts, so an
 * unreachable Redis produces a quick error instead of a request that never finishes.
 */
export function createAppConnection(name = "app"): Redis {
  return logStateChanges(
    new IORedis(env.redisUrl, {
      maxRetriesPerRequest: 1,
      connectTimeout: 5_000,
      enableReadyCheck: true,
      retryStrategy: (times: number) => Math.min(times * 500, 5_000),
    }),
    name,
  );
}

/** Shared fail-fast connection for app-level commands. */
export function getRedis(): Redis {
  globalForRedis.frenzyRedis ??= createAppConnection("app");
  return globalForRedis.frenzyRedis;
}

/** True only when the shared connection can execute commands right now. */
export function isRedisReady(): boolean {
  return getRedis().status === "ready";
}
