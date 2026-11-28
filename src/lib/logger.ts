/**
 * Stage timer for request flows that call external services (DB, Redis, SMTP).
 * It logs at most a few lines per request and only when something is slow or fails, naming the
 * exact stage — e.g. `[register] still waiting at "send_email" after 10000ms`. Never pass
 * passwords, tokens or other secrets to it: only stage names and durations are logged.
 */
const SLOW_STAGE_MS = 10_000;
const SLOW_TOTAL_MS = 3_000;

export interface StageTimer {
  step<T>(stage: string, fn: () => Promise<T>): Promise<T>;
  done(): void;
  fail(err: unknown): void;
}

export function stageTimer(flow: string): StageTimer {
  const started = Date.now();
  const durations: string[] = [];
  let current: string | null = null;
  const debug = process.env.LOG_LEVEL === "debug";
  const quiet = process.env.NODE_ENV === "test";

  return {
    async step(stage, fn) {
      current = stage;
      const t0 = Date.now();
      const watchdog = quiet ? undefined : setTimeout(() => console.warn(`[${flow}] still waiting at "${stage}" after ${SLOW_STAGE_MS}ms`), SLOW_STAGE_MS);
      watchdog?.unref?.();
      try {
        return await fn();
      } finally {
        clearTimeout(watchdog);
        durations.push(`${stage} ${Date.now() - t0}ms`);
        current = null;
      }
    },
    done() {
      const total = Date.now() - started;
      if (!quiet && (debug || total > SLOW_TOTAL_MS)) console.info(`[${flow}] completed in ${total}ms (${durations.join(", ")})`);
    },
    fail(err) {
      if (quiet) return;
      const e = err as { name?: string; code?: string; status?: number; message?: string };
      // Expected client errors (validation, rate limit) are not worth a log line.
      if (typeof e.status === "number" && e.status < 500) return;
      if (e.name === "ZodError") return;
      console.error(`[${flow}] failed${current ? ` at "${current}"` : ""} after ${Date.now() - started}ms: ${e.name ?? "Error"}${e.code ? ` (${e.code})` : ""} ${e.message ?? ""}`.trim());
    },
  };
}

/**
 * Error-event handler that prints each distinct message at most once per interval. BullMQ
 * re-emits the same connection error on every reconnect attempt; the listener must exist
 * (an unhandled "error" event crashes Node) but should not flood the terminal.
 */
export function throttledErrorLog(prefix: string, intervalMs = 60_000) {
  const lastLogged = new Map<string, number>();
  return (err: Error) => {
    if (process.env.NODE_ENV === "test") return;
    const now = Date.now();
    if (now - (lastLogged.get(err.message) ?? 0) < intervalMs) return;
    lastLogged.set(err.message, now);
    console.error(`[${prefix}] ${err.message}`);
  };
}
