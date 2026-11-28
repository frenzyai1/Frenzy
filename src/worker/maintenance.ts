import { prisma } from "@/lib/db";
import { logEvent } from "@/lib/events";
import { deleteObject } from "@/lib/storage";
import { enqueueAnalyze, enqueueProcess, getQueue, QUEUE_NAMES } from "@/lib/queue";
import { cleanupTmpDir } from "@/worker/workdir";

/** Deletes files whose retention period expired (configurable in admin settings). */
export async function runRetentionCleanup(now = new Date()) {
  let deleted = 0;
  for (;;) {
    const batch = await prisma.videoAsset.findMany({
      where: { expiresAt: { lt: now }, status: { notIn: ["DELETED"] } },
      take: 100,
      select: { id: true, storageKey: true, thumbnailKey: true },
    });
    if (!batch.length) break;
    for (const a of batch) {
      await deleteObject(a.storageKey).catch(() => undefined);
      await deleteObject(a.thumbnailKey).catch(() => undefined);
      await prisma.videoAsset.update({ where: { id: a.id }, data: { status: "DELETED", deletedAt: now, thumbnailKey: null } });
      deleted++;
    }
  }
  if (deleted) await logEvent({ level: "INFO", category: "STORAGE", message: `Retention cleanup removed ${deleted} expired file(s)` });
  return deleted;
}

/** Uploads that were started but never completed (closed tab, network loss). */
export async function cleanupStaleUploads(olderThanMs = 6 * 3600 * 1000) {
  const stale = await prisma.videoAsset.findMany({
    where: { status: "PENDING_UPLOAD", createdAt: { lt: new Date(Date.now() - olderThanMs) } },
    take: 500,
  });
  for (const a of stale) {
    await deleteObject(a.storageKey).catch(() => undefined);
    await prisma.videoAsset.update({ where: { id: a.id }, data: { status: "FAILED", failureReason: "Upload was never completed." } });
    await logEvent({ level: "WARN", category: "UPLOAD", message: "Abandoned upload cleaned up", userId: a.userId, assetId: a.id });
  }
  return stale.length;
}

/**
 * Safety net so accepted work is never silently lost: any job/asset the database says is
 * waiting, but which has no live BullMQ job (e.g. Redis was flushed or unreachable when it
 * was created), is put back on the queue.
 */
export async function reconcileQueues(staleMs = 5 * 60 * 1000) {
  const cutoff = new Date(Date.now() - staleMs);
  const processQueue = getQueue(QUEUE_NAMES.process);
  let requeued = 0;

  const jobs = await prisma.processingJob.findMany({ where: { status: { in: ["QUEUED", "PROCESSING"] }, updatedAt: { lt: cutoff } }, take: 500 });
  for (const job of jobs) {
    const candidates = await processQueue.getJobs(["waiting", "active", "delayed", "prioritized", "paused"]);
    const live = candidates.some((j) => j?.data?.jobId === job.id);
    if (live) continue;
    await prisma.processingJob.update({ where: { id: job.id }, data: { status: "QUEUED", stage: "requeued", progress: 0 } });
    await enqueueProcess(job.id, Date.now());
    await logEvent({ level: "WARN", category: "WORKER", message: "Re-queued a job that had lost its queue entry", jobId: job.id, userId: job.userId });
    requeued++;
  }

  const assets = await prisma.videoAsset.findMany({ where: { status: { in: ["UPLOADED", "ANALYZING"] }, updatedAt: { lt: cutoff } }, take: 500 });
  const analyzeQueue = getQueue(QUEUE_NAMES.analyze);
  for (const a of assets) {
    const existing = await analyzeQueue.getJob(`analyze-${a.id}`);
    const state = existing ? await existing.getState() : null;
    if (state && state !== "completed" && state !== "failed") continue;
    if (state === "failed") {
      const { markAnalysisFailed } = await import("@/worker/analyze");
      await markAnalysisFailed(a.id, new Error(existing?.failedReason ?? "analysis failed"));
      continue;
    }
    await existing?.remove().catch(() => undefined);
    await prisma.videoAsset.update({ where: { id: a.id }, data: { status: "UPLOADED" } });
    await enqueueAnalyze(a.id);
    requeued++;
  }
  return requeued;
}

export async function pruneOldRecords() {
  const ninety = new Date(Date.now() - 90 * 86400_000);
  const [n, e] = await Promise.all([
    prisma.notification.deleteMany({ where: { createdAt: { lt: ninety }, readAt: { not: null } } }),
    prisma.systemEvent.deleteMany({ where: { createdAt: { lt: ninety } } }),
  ]);
  return n.count + e.count;
}

export async function runMaintenance(task: string) {
  switch (task) {
    case "retention":
      return { deleted: await runRetentionCleanup(), staleUploads: await cleanupStaleUploads(), tmp: await cleanupTmpDir() };
    case "reconcile":
      return { requeued: await reconcileQueues() };
    case "prune":
      return { pruned: await pruneOldRecords() };
    default:
      return { unknown: task };
  }
}
