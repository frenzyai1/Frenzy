import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);

/**
 * Regression test for "POST /api/account/register stays Pending": with Redis unreachable,
 * request-path Redis work must finish quickly instead of waiting forever. Uses the real
 * ioredis + BullMQ clients in a child process pointed at a closed port.
 */
describe("Redis outage (real clients, nothing listening)", () => {
  it("rate limiting, enqueueing and monitoring all settle within seconds", async () => {
    const { stdout } = await run("npx", ["tsx", "tests/integration/redis-outage.child.ts"], {
      env: { ...process.env, REDIS_URL: "redis://127.0.0.1:6399", NODE_ENV: "test" },
      timeout: 60_000,
    });
    const result = JSON.parse(stdout.trim().split("\n").pop()!);
    // Rate limiter: immediate, still enforcing the limit (4th call blocked), never failing open.
    expect(result.limits.map((l: { ok: boolean }) => l.ok)).toEqual([true, true, true, false]);
    expect(result.limits.every((l: { ms: number; store: string }) => l.ms < 2_000 && l.store === "memory")).toBe(true);
    // Queue producer: rejects after its timeout instead of hanging (caller keeps the job in the DB).
    expect(result.enqueue.error).toBe("TimeoutError");
    expect(result.enqueue.ms).toBeLessThan(7_000);
    // Monitoring: reports a degraded state quickly.
    expect(result.capacity.state).toBe("degraded");
    expect(result.capacity.ms).toBeLessThan(5_000);
  });
});
