import { Queue, type JobsOptions } from "bullmq";
import { createAppConnection, getRedis } from "@/lib/redis";
import { withTimeout } from "@/lib/timeout";
import { throttledErrorLog } from "@/lib/logger";

/** BullMQ waits for a `ready` event that never comes while Redis is down, so every producer call is time-boxed. */
const QUEUE_TIMEOUT_MS = 5_000;

export const QUEUE_NAMES = {
  analyze: "frenzy-analyze",
  process: "frenzy-process",
  maintenance: "frenzy-maintenance",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

/** Jobs are retained (never silently dropped): completed for 7 days, failed for 30 days. */
export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 30_000 },
  removeOnComplete: { age: 7 * 24 * 3600, count: 10_000 },
  removeOnFail: { age: 30 * 24 * 3600 },
};

const globalForQueues = globalThis as unknown as { frenzyQueues?: Map<string, Queue> };

export function getQueue(name: QueueName): Queue {
  globalForQueues.frenzyQueues ??= new Map();
  let q = globalForQueues.frenzyQueues.get(name);
  if (!q) {
    q = new Queue(name, { connection: createAppConnection(`queue:${name}`), defaultJobOptions: DEFAULT_JOB_OPTIONS });
    q.on("error", throttledErrorLog(`queue:${name}`));
    globalForQueues.frenzyQueues.set(name, q);
  }
  return q;
}

export async function enqueueAnalyze(assetId: string) {
  await withTimeout(getQueue(QUEUE_NAMES.analyze).add("analyze", { assetId }, { jobId: `analyze-${assetId}`, attempts: 4 }), QUEUE_TIMEOUT_MS, "enqueue analyze");
}

/** Adds (or re-adds) a processing job. The BullMQ job id is derived from the DB id + attempt round. */
export async function enqueueProcess(jobId: string, round = 0) {
  const queue = getQueue(QUEUE_NAMES.process);
  const bullId = round > 0 ? `${jobId}-r${round}` : jobId;
  await withTimeout(queue.add("transcode", { jobId }, { jobId: bullId }), QUEUE_TIMEOUT_MS, "enqueue transcode");
  return bullId;
}

export const cancelKey = (jobId: string) => `frenzy:cancel:${jobId}`;

export async function requestCancel(jobId: string) {
  await withTimeout(getRedis().set(cancelKey(jobId), "1", "EX", 24 * 3600), QUEUE_TIMEOUT_MS, "cancel flag");
}

/** Looks up a BullMQ job, or undefined when it does not exist or Redis is unavailable. */
export async function findQueueJob(name: QueueName, id: string) {
  return withTimeout(getQueue(name).getJob(id), QUEUE_TIMEOUT_MS, "queue lookup").catch(() => undefined);
}

export async function closeQueues() {
  for (const q of globalForQueues.frenzyQueues?.values() ?? []) await q.close();
  globalForQueues.frenzyQueues?.clear();
}
