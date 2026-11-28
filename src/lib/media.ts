import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { getSettings, maxUploadBytes } from "@/lib/settings";
import { rateLimit } from "@/lib/rate-limit";
import { canonicalContentType, extensionOf, isAllowedUpload, sanitizeFilename } from "@/lib/video/signature";
import { customSettingsSchema, getBuiltInProfile, resolveSettings } from "@/lib/video/profiles";
import { deleteObject, deletePrefix, headObject, keys, presignUpload } from "@/lib/storage";
import { enqueueAnalyze, enqueueProcess, findQueueJob, QUEUE_NAMES, requestCancel } from "@/lib/queue";
import { withTimeout } from "@/lib/timeout";
import { logEvent } from "@/lib/events";

export const ACTIVE_JOB_STATUSES = ["QUEUED", "PROCESSING"] as const;

function maintenanceError(message: string) {
  return new ApiError(
    503,
    "maintenance",
    message || "FRENZY METHOD is in maintenance mode. New uploads and jobs are paused for a short time; queued jobs keep processing.",
    undefined,
    { "retry-after": "300" },
  );
}

export const createUploadSchema = z.object({
  filename: z.string().min(1).max(255),
  size: z.number().int().positive(),
  contentType: z.string().min(1).max(100),
});

/** Step 1: validate and issue a signed upload URL straight to private storage. */
export async function createUpload(userId: string, input: unknown) {
  const { filename, size, contentType } = createUploadSchema.parse(input);
  const settings = await getSettings();
  if (settings.maintenanceMode) throw maintenanceError(settings.maintenanceMessage);

  const safeName = sanitizeFilename(filename);
  if (!isAllowedUpload(safeName, contentType)) {
    throw new ApiError(415, "unsupported_type", "Only MP4 and MOV videos are supported.");
  }
  const limit = maxUploadBytes(settings);
  if (size > limit) {
    throw new ApiError(413, "file_too_large", `Files can be up to ${Math.round(limit / 1024 / 1024)} MB each. This safeguard applies to every account.`);
  }

  const rl = await rateLimit("upload", userId, settings.uploadRateLimitPerMinute, 60);
  if (!rl.ok) {
    throw new ApiError(429, "rate_limited", `You're starting uploads very quickly. Please wait ${rl.retryAfterSec}s (anti-automation safeguard, same for everyone).`, undefined, { "retry-after": String(rl.retryAfterSec) });
  }

  const inFlight = await prisma.videoAsset.count({
    where: { userId, kind: "ORIGINAL", status: "PENDING_UPLOAD", createdAt: { gt: new Date(Date.now() - 3 * 3600 * 1000) } },
  });
  if (inFlight >= settings.maxConcurrentUploadsPerUser) {
    throw new ApiError(
      429,
      "too_many_concurrent_uploads",
      `You already have ${inFlight} uploads in progress. Let one finish first — up to ${settings.maxConcurrentUploadsPerUser} can upload at the same time.`,
    );
  }

  const ext = extensionOf(safeName) === "mov" ? "mov" : "mp4";
  const type = canonicalContentType(safeName);
  const asset = await prisma.videoAsset.create({
    data: { userId, kind: "ORIGINAL", status: "PENDING_UPLOAD", originalFilename: safeName, contentType: type, sizeBytes: BigInt(size), storageKey: `pending/${crypto.randomUUID()}` },
  });
  const storageKey = keys.original(userId, asset.id, ext);
  await prisma.videoAsset.update({ where: { id: asset.id }, data: { storageKey } });
  const upload = await presignUpload(storageKey, type, size);
  return { assetId: asset.id, upload };
}

/** Step 2: browser finished the PUT — verify the object really exists with the declared size, then analyze. */
export async function completeUpload(userId: string, assetId: string) {
  const asset = await prisma.videoAsset.findFirst({ where: { id: assetId, userId, kind: "ORIGINAL" } });
  if (!asset) throw new ApiError(404, "not_found", "Upload not found.");
  if (asset.status !== "PENDING_UPLOAD") return asset;

  const head = await headObject(asset.storageKey);
  if (!head) {
    await prisma.videoAsset.update({ where: { id: asset.id }, data: { status: "FAILED", failureReason: "The file never reached storage." } });
    await logEvent({ level: "WARN", category: "UPLOAD", message: "Upload completion reported but object missing", userId, assetId });
    throw new ApiError(400, "upload_missing", "We couldn't find the uploaded file. Please try uploading again.");
  }
  const settings = await getSettings();
  if (head.size !== Number(asset.sizeBytes) || head.size > maxUploadBytes(settings)) {
    await deleteObject(asset.storageKey).catch(() => undefined);
    await prisma.videoAsset.update({ where: { id: asset.id }, data: { status: "REJECTED", failureReason: "Uploaded size didn't match the declared size." } });
    await logEvent({ level: "WARN", category: "UPLOAD", message: "Upload size mismatch", userId, assetId, details: { declared: Number(asset.sizeBytes), actual: head.size } });
    throw new ApiError(400, "size_mismatch", "The uploaded file size doesn't match. Please try again.");
  }
  const updated = await prisma.videoAsset.update({ where: { id: asset.id }, data: { status: "UPLOADED" } });
  try {
    await enqueueAnalyze(asset.id);
  } catch (err) {
    // The upload itself succeeded. The asset stays UPLOADED and the maintenance reconciler
    // queues the analysis as soon as Redis is reachable again.
    await logEvent({ level: "ERROR", category: "SYSTEM", message: `Queue unavailable when enqueueing analysis: ${(err as Error).message}`, userId, assetId: asset.id });
  }
  return updated;
}

export async function failUpload(userId: string, assetId: string, reason: string) {
  const asset = await prisma.videoAsset.findFirst({ where: { id: assetId, userId, status: "PENDING_UPLOAD" } });
  if (!asset) return;
  await prisma.videoAsset.update({ where: { id: asset.id }, data: { status: "FAILED", failureReason: reason.slice(0, 300) } });
  await deleteObject(asset.storageKey).catch(() => undefined);
  await logEvent({ level: "WARN", category: "UPLOAD", message: `Upload failed in browser: ${reason.slice(0, 200)}`, userId, assetId });
}

export const createJobSchema = z.object({
  assetId: z.string().min(1),
  profileKey: z.enum(["quality-preservation", "tiktok-standard", "high-quality", "custom"]),
  custom: customSettingsSchema.nullish(),
});

export async function createJob(userId: string, input: unknown) {
  const { assetId, profileKey, custom } = createJobSchema.parse(input);
  const settings = await getSettings();
  if (settings.maintenanceMode) throw maintenanceError(settings.maintenanceMessage);

  const asset = await prisma.videoAsset.findFirst({ where: { id: assetId, userId, kind: "ORIGINAL" } });
  if (!asset) throw new ApiError(404, "not_found", "Video not found.");
  if (asset.status !== "READY") throw new ApiError(409, "asset_not_ready", "This video isn't ready yet — wait for the analysis to finish.");

  const active = await prisma.processingJob.count({ where: { userId, status: { in: [...ACTIVE_JOB_STATUSES] } } });
  if (active >= settings.maxActiveJobsPerUser) {
    throw new ApiError(
      429,
      "too_many_active_jobs",
      `You have ${active} jobs queued or processing. Start more as soon as one finishes — this fairness safeguard (max ${settings.maxActiveJobsPerUser} at once) keeps the queue fast for everyone. Finished jobs never count.`,
    );
  }

  const profile = await prisma.processingProfile.findUnique({ where: { key: profileKey } });
  if (!profile || !profile.isActive || !getBuiltInProfile(profileKey)) throw new ApiError(400, "invalid_profile", "Unknown optimization profile.");
  const resolved = resolveSettings(profileKey, custom ?? null);

  const job = await prisma.processingJob.create({
    data: { userId, inputAssetId: asset.id, profileId: profile.id, profileKey, settings: resolved as unknown as Prisma.InputJsonValue },
  });
  try {
    await enqueueProcess(job.id);
  } catch (err) {
    // Queue temporarily unreachable: the job stays QUEUED in the database and the
    // maintenance reconciler re-enqueues it — it is never silently dropped.
    await prisma.processingJob.update({ where: { id: job.id }, data: { stage: "waiting-for-queue" } });
    await logEvent({ level: "ERROR", category: "SYSTEM", message: `Queue unavailable when enqueueing job: ${(err as Error).message}`, userId, jobId: job.id });
  }
  return job;
}

export async function cancelJob(userId: string | null, jobId: string) {
  const job = await prisma.processingJob.findFirst({ where: { id: jobId, ...(userId ? { userId } : {}) } });
  if (!job) throw new ApiError(404, "not_found", "Job not found.");
  if (job.status !== "QUEUED" && job.status !== "PROCESSING") throw new ApiError(409, "not_cancelable", "Only queued or processing jobs can be canceled.");
  const flagged = await requestCancel(job.id).then(
    () => true,
    () => false,
  );
  const bull = await findQueueJob(QUEUE_NAMES.process, job.id);
  if (bull) {
    const removeIfPending = async () => {
      if ((await bull.isWaiting()) || (await bull.isDelayed())) await bull.remove();
    };
    await withTimeout(removeIfPending(), 5_000, "queue remove").catch(() => undefined);
  }
  if (job.status === "QUEUED") {
    // Workers skip CANCELED jobs, so this is safe even if the queue entry could not be removed.
    return prisma.processingJob.update({ where: { id: job.id }, data: { status: "CANCELED", stage: null, completedAt: new Date() } });
  }
  // PROCESSING: the worker sees the cancel flag within ~2s and stops ffmpeg.
  if (!flagged) throw new ApiError(503, "queue_unavailable", "We couldn't reach the processing workers to stop this job. Please try again in a moment.");
  return prisma.processingJob.update({ where: { id: job.id }, data: { stage: "canceling" } });
}

export async function retryJob(userId: string | null, jobId: string) {
  const job = await prisma.processingJob.findFirst({ where: { id: jobId, ...(userId ? { userId } : {}) }, include: { inputAsset: true } });
  if (!job) throw new ApiError(404, "not_found", "Job not found.");
  if (job.status !== "FAILED" && job.status !== "CANCELED") throw new ApiError(409, "not_retryable", "Only failed or canceled jobs can be retried.");
  if (job.inputAsset.status !== "READY") throw new ApiError(409, "asset_gone", "The original video is no longer available. Upload it again.");
  const settings = await getSettings();
  if (settings.maintenanceMode) throw maintenanceError(settings.maintenanceMessage);
  const updated = await prisma.processingJob.update({
    where: { id: job.id },
    data: { status: "QUEUED", progress: 0, stage: null, errorCode: null, errorMessage: null, attempts: 0, queuedAt: new Date(), startedAt: null, completedAt: null, workerId: null },
  });
  try {
    await enqueueProcess(job.id, Date.now());
  } catch (err) {
    await prisma.processingJob.update({ where: { id: job.id }, data: { stage: "waiting-for-queue" } });
    await logEvent({ level: "ERROR", category: "SYSTEM", message: `Queue unavailable when re-enqueueing job: ${(err as Error).message}`, userId: job.userId, jobId: job.id });
  }
  return updated;
}

async function removeAssetObjects(asset: { storageKey: string; thumbnailKey: string | null }) {
  await deleteObject(asset.storageKey).catch(() => undefined);
  await deleteObject(asset.thumbnailKey).catch(() => undefined);
}

/** Deletes a job and its optimized output (the original stays in the library). */
export async function deleteJob(userId: string, jobId: string) {
  const job = await prisma.processingJob.findFirst({ where: { id: jobId, userId }, include: { outputAsset: true } });
  if (!job) throw new ApiError(404, "not_found", "Job not found.");
  if (job.status === "QUEUED" || job.status === "PROCESSING") await cancelJob(userId, job.id).catch(() => undefined);
  if (job.outputAsset) {
    await removeAssetObjects(job.outputAsset);
    await prisma.videoAsset.delete({ where: { id: job.outputAsset.id } });
  }
  await prisma.processingJob.delete({ where: { id: job.id } });
}

/** Deletes an original upload, every job created from it and their outputs. */
export async function deleteAsset(userId: string, assetId: string) {
  const asset = await prisma.videoAsset.findFirst({
    where: { id: assetId, userId, kind: "ORIGINAL" },
    include: { inputJobs: { include: { outputAsset: true } } },
  });
  if (!asset) throw new ApiError(404, "not_found", "Video not found.");
  for (const job of asset.inputJobs) {
    if (job.status === "QUEUED" || job.status === "PROCESSING") await cancelJob(userId, job.id).catch(() => undefined);
    if (job.outputAsset) {
      await removeAssetObjects(job.outputAsset);
      await prisma.videoAsset.delete({ where: { id: job.outputAsset.id } });
    }
  }
  await removeAssetObjects(asset);
  await prisma.videoAsset.delete({ where: { id: asset.id } }); // cascades jobs
}

/** Permanently removes every stored file and row for a user (account deletion). */
export async function deleteUserData(userId: string) {
  const active = await prisma.processingJob.findMany({ where: { userId, status: { in: [...ACTIVE_JOB_STATUSES] } }, select: { id: true } });
  for (const j of active) await cancelJob(userId, j.id).catch(() => undefined);
  for (const prefix of keys.userPrefixes(userId)) await deletePrefix(prefix).catch(() => 0);
  await prisma.user.delete({ where: { id: userId } });
}
