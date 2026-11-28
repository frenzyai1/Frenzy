/**
 * FRENZY METHOD — FFmpeg worker process.
 *
 * Run as many of these as you need (horizontal scaling): each one pulls from the shared
 * Redis/BullMQ queues. WORKER_CONCURRENCY controls simultaneous FFmpeg processes per worker.
 */
import os from "node:os";
import { randomUUID } from "node:crypto";
import { UnrecoverableError, Worker, type Job } from "bullmq";
import { prisma } from "@/lib/db";
import { createWorkerConnection, getRedis } from "@/lib/redis";
import { closeQueues, getQueue, QUEUE_NAMES } from "@/lib/queue";
import { HEARTBEAT_TTL_SEC, WORKER_KEY_PREFIX, type WorkerHeartbeat } from "@/lib/monitoring";
import { logEvent } from "@/lib/events";
import { throttledErrorLog } from "@/lib/logger";
import { ffmpegVersion } from "@/lib/video/ffmpeg";
import { analyzeAsset, markAnalysisFailed } from "@/worker/analyze";
import { transcodeJob } from "@/worker/transcode";
import { runMaintenance } from "@/worker/maintenance";
import { PermanentError } from "@/worker/errors";
import { cleanupTmpDir, freeDiskBytes } from "@/worker/workdir";

const WORKER_ID = process.env.WORKER_ID || `${os.hostname()}-${process.pid}-${randomUUID().slice(0, 6)}`;
const CONCURRENCY = Math.max(1, Number(process.env.WORKER_CONCURRENCY || 1));
const ANALYZE_CONCURRENCY = Math.max(1, Number(process.env.ANALYZE_CONCURRENCY || 4));
const ROLE = (process.env.WORKER_ROLE || "all").toLowerCase(); // all | process | analyze

const stats = { processed: 0, failed: 0, active: 0, totalMs: 0, startedAt: new Date().toISOString() };
let version = "unknown";
let shuttingDown = false;

const workers: Worker[] = [];

if (ROLE === "all" || ROLE === "analyze") {
  workers.push(
    new Worker(
      QUEUE_NAMES.analyze,
      async (job: Job<{ assetId: string }>) => {
        try {
          return await analyzeAsset(job.data.assetId);
        } catch (err) {
          if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) await markAnalysisFailed(job.data.assetId, err as Error);
          throw err;
        }
      },
      { connection: createWorkerConnection(), concurrency: ANALYZE_CONCURRENCY },
    ),
  );
}

if (ROLE === "all" || ROLE === "process") {
  const processWorker = new Worker(
    QUEUE_NAMES.process,
    async (job: Job<{ jobId: string }>) => {
      stats.active++;
      const t0 = Date.now();
      try {
        const result = await transcodeJob(job.data.jobId, {
          workerId: WORKER_ID,
          attempt: job.attemptsMade + 1,
          maxAttempts: job.opts.attempts ?? 1,
          onProgress: (pct) => job.updateProgress(Math.round(pct)),
        });
        if (result === "completed") {
          stats.processed++;
          stats.totalMs += Date.now() - t0;
        }
        return result;
      } catch (err) {
        stats.failed++;
        if (err instanceof PermanentError || (err as { permanent?: boolean }).permanent) throw new UnrecoverableError((err as Error).message);
        throw err;
      } finally {
        stats.active--;
      }
    },
    {
      connection: createWorkerConnection(),
      concurrency: CONCURRENCY,
      lockDuration: 120_000, // renewed automatically while ffmpeg runs; a crashed worker's job is re-queued as "stalled"
      stalledInterval: 60_000,
      maxStalledCount: 2,
    },
  );
  workers.push(processWorker);
}

// Maintenance runs on every worker but BullMQ guarantees each repeatable tick executes once.
workers.push(
  new Worker(QUEUE_NAMES.maintenance, async (job: Job<{ task: string }>) => runMaintenance(job.data.task), {
    connection: createWorkerConnection(),
    concurrency: 1,
  }),
);

for (const w of workers) {
  w.on("failed", (job, err) => console.warn(`[${w.name}] job ${job?.id} failed: ${err.message}`));
  w.on("error", throttledErrorLog(w.name));
}

async function heartbeat() {
  if (shuttingDown) return;
  const beat: WorkerHeartbeat = {
    id: WORKER_ID,
    hostname: os.hostname(),
    pid: process.pid,
    startedAt: stats.startedAt,
    lastSeen: new Date().toISOString(),
    concurrency: ROLE === "analyze" ? 0 : CONCURRENCY,
    active: stats.active,
    processed: stats.processed,
    failed: stats.failed,
    avgProcessingMs: stats.processed ? Math.round(stats.totalMs / stats.processed) : null,
    loadAvg: os.loadavg().map((n) => Math.round(n * 100) / 100),
    cpuCount: os.cpus().length,
    memoryRssBytes: process.memoryUsage().rss,
    freeMemBytes: os.freemem(),
    freeDiskBytes: await freeDiskBytes().catch(() => 0),
    ffmpegVersion: version,
    paused: workers.some((w) => w.isPaused()),
  };
  await getRedis().set(`${WORKER_KEY_PREFIX}${WORKER_ID}`, JSON.stringify(beat), "EX", HEARTBEAT_TTL_SEC).catch(() => undefined);
}

async function scheduleMaintenance() {
  const q = getQueue(QUEUE_NAMES.maintenance);
  await q.upsertJobScheduler("retention", { every: 15 * 60_000 }, { name: "retention", data: { task: "retention" } });
  await q.upsertJobScheduler("reconcile", { every: 5 * 60_000 }, { name: "reconcile", data: { task: "reconcile" } });
  await q.upsertJobScheduler("prune", { every: 24 * 3600_000 }, { name: "prune", data: { task: "prune" } });
}

async function main() {
  version = await ffmpegVersion();
  if (version === "unavailable") {
    console.error("ffmpeg was not found on PATH (set FFMPEG_PATH). Refusing to start.");
    process.exit(1);
  }
  // Remove leftovers from crashed runs (older than the 6h max job time, so other workers sharing the dir are safe).
  await cleanupTmpDir(7 * 3600 * 1000).catch(() => 0);
  await scheduleMaintenance();
  await heartbeat();
  setInterval(() => void heartbeat(), 10_000).unref();
  await logEvent({ level: "INFO", category: "WORKER", message: `Worker ${WORKER_ID} started (role=${ROLE}, concurrency=${CONCURRENCY}, ffmpeg ${version})` });
  console.log(`[worker] ${WORKER_ID} ready — role=${ROLE} concurrency=${CONCURRENCY} ffmpeg=${version}`);
}

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[worker] ${signal} received — finishing active jobs...`);
  // close() waits for in-flight jobs; anything not finished is re-queued by BullMQ's stall detection.
  await Promise.allSettled(workers.map((w) => w.close()));
  await getRedis().del(`${WORKER_KEY_PREFIX}${WORKER_ID}`).catch(() => undefined);
  await closeQueues();
  await prisma.$disconnect();
  getRedis().disconnect();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

main().catch((err) => {
  console.error("[worker] fatal", err);
  process.exit(1);
});
