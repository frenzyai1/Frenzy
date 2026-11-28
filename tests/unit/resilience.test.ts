import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimeoutError, withTimeout } from "@/lib/timeout";

// A controllable stand-in for the shared ioredis client.
const fake = vi.hoisted(() => ({
  status: "ready" as string,
  exec: (): Promise<unknown> => Promise.resolve([[null, 1], [null, 1]]),
}));

vi.mock("@/lib/redis", () => ({
  getRedis: () => ({
    get status() {
      return fake.status;
    },
    multi: () => ({ incr: () => ({ expire: () => ({ exec: () => fake.exec() }) }) }),
    del: () => Promise.resolve(1),
  }),
  isRedisReady: () => fake.status === "ready",
}));

const { rateLimit } = await import("@/lib/rate-limit");
let n = 0;
const uniqueKey = () => `k${Date.now()}-${n++}`;

describe("withTimeout", () => {
  it("passes through a value that arrives in time", async () => {
    await expect(withTimeout(Promise.resolve(42), 50, "x")).resolves.toBe(42);
  });
  it("rejects a promise that never settles", async () => {
    await expect(withTimeout(new Promise(() => undefined), 30, "redis")).rejects.toBeInstanceOf(TimeoutError);
  });
});

describe("rate limiter never hangs and never fails open", () => {
  beforeEach(() => {
    process.env.RATE_LIMIT_REDIS_TIMEOUT_MS = "100";
    fake.status = "ready";
  });
  afterEach(() => {
    delete process.env.RATE_LIMIT_REDIS_TIMEOUT_MS;
  });

  it("uses Redis when it is healthy", async () => {
    let count = 0;
    fake.exec = () => Promise.resolve([[null, ++count], [null, 1]]);
    const key = uniqueKey();
    const results = [await rateLimit("t", key, 2, 60), await rateLimit("t", key, 2, 60), await rateLimit("t", key, 2, 60)];
    expect(results.map((r) => [r.ok, r.store])).toEqual([[true, "redis"], [true, "redis"], [false, "redis"]]);
  });

  it("answers immediately and still enforces the limit while Redis is reconnecting", async () => {
    fake.status = "reconnecting";
    fake.exec = () => new Promise(() => undefined); // would hang forever if called
    const key = uniqueKey();
    const t0 = Date.now();
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await rateLimit("t", key, 3, 60));
    expect(Date.now() - t0).toBeLessThan(50);
    expect(results.map((r) => r.ok)).toEqual([true, true, true, false]);
    expect(results.every((r) => r.store === "memory")).toBe(true);
  });

  it("times out a Redis command that never answers and falls back to memory", async () => {
    fake.exec = () => new Promise(() => undefined);
    const t0 = Date.now();
    const r = await rateLimit("t", uniqueKey(), 5, 60);
    const elapsed = Date.now() - t0;
    expect(r).toMatchObject({ ok: true, store: "memory", remaining: 4 });
    expect(elapsed).toBeGreaterThanOrEqual(90);
    expect(elapsed).toBeLessThan(1000);
  });

  it("treats an aborted MULTI (null reply) as an outage instead of crashing", async () => {
    fake.exec = () => Promise.resolve(null);
    expect((await rateLimit("t", uniqueKey(), 1, 60)).store).toBe("memory");
  });
});

describe("requestJson (browser helper)", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  const load = () => import("@/lib/http-client").then((m) => m.requestJson);

  it("turns a network failure ('Failed to fetch') into a result instead of throwing", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const res = await (await load())("/api/account/register", { method: "POST", body: {} });
    expect(res).toMatchObject({ ok: false, code: "network_error" });
  });

  it("gives up on a request that never finishes", async () => {
    globalThis.fetch = vi.fn((_url: string, init?: RequestInit) => new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))) as typeof fetch;
    const res = await (await load())("/slow", { timeoutMs: 50 });
    expect(res).toMatchObject({ ok: false, code: "timeout" });
  });

  it("surfaces the API error message and handles non-JSON error pages", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: "rate_limited", message: "Slow down" } }), { status: 429 }));
    expect(await (await load())("/x")).toMatchObject({ ok: false, status: 429, code: "rate_limited", message: "Slow down" });
    globalThis.fetch = vi.fn().mockResolvedValue(new Response("<html>Bad gateway</html>", { status: 502 }));
    expect(await (await load())("/x")).toMatchObject({ ok: false, status: 502, code: "http_502" });
  });
});
