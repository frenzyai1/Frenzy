import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getRedis } from "@/lib/redis";
import { getSettings } from "@/lib/settings";
import { logEvent } from "@/lib/events";
import { notify } from "@/lib/notifications";
import { cancelKey } from "@/lib/queue";
import { downloadToFile, keys, putBuffer, uploadFile } from "@/lib/storage";
import { encodeSettingsSchema } from "@/lib/video/profiles";
import { buildFfmpegArgs } from "@/lib/video/ffmpeg-args";
import { ffprobe, normalizeProbe, type NormalizedMetadata } from "@/lib/video/ffprobe";
import { analyzeForTikTok } from "@/lib/video/analyzer";
import { extractThumbnail, FfmpegError, runFfmpeg } from "@/lib/video/ffmpeg";
import { metadataRow } from "@/worker/analyze";
import { CapacityError, PermanentError } from "@/worker/errors";
import { freeDiskBytes, makeWorkDir } from "@/worker/workdir";

export interface TranscodeContext {
  workerId: string;
  attempt: number; // 1-based
  maxAttempts: number;
  onProgress?: (pct: number) => Promise<void> | void;
}

function outputFilename(original: string, profileKey: string) {
  const base = original.replace(/\.[^.]+$/, "").slice(0, 120) || "video";
  return `${base}-frenzy-${profileKey}.mp4`;
}

function metaFromRow(row: Prisma.VideoMetadataGetPayload<object>): NormalizedMetadata {
  return {
    container: row.container,
    durationSec: row.durationSec,
    width: row.width,
    height: row.height,
    displayWidth: row.displayWidth,
    displayHeight: row.displayHeight,
    rotation: row.rotation ?? 0,
    fps: row.fps,
    frameCount: row.frameCount,
    videoCodec: row.videoCodec,
    videoProfile: row.videoProfile,
    pixelFormat: row.pixelFormat,
    bitDepth: row.bitDepth,
    colorSpace: row.colorSpace,
    colorTransfer: row.colorTransfer,
    colorPrimaries: row.colorPrimaries,
    videoBitrate: row.videoBitrate,
    overallBitrate: row.overallBitrate,
    hasAudio: row.hasAudio,
    audioCodec: row.audioCodec,
    audioBitrate: row.audioBitrate,
    audioSampleRate: row.audioSampleRate,
    audioChannels: row.audioChannels,
    hasVideo: true,
  };
}

function timeoutFor(durationSec: number) {
  const factor = Number(process.env.FFMPEG_TIMEOUT_FACTOR || 20);
  return Math.min(6 * 3600_000, Math.max(10 * 60_000, durationSec * factor * 1000));
}

/** Runs one optimization job end to end. Idempotent: safe to re-run after a crash. */
export async function transcodeJob(jobId: string, ctx: TranscodeContext): Promise<"completed" | "canceled" | "skipped"> {
  const job = await prisma.processingJob.findUnique({
    where: { id: jobId },
    include: { inputAsset: { include: { metadata: true } }, user: { include: { profile: true } } },
  });
  if (!job || job.status === "COMPLETED" || job.status === "CANCELED") return "skipped";

  const redis = getRedis();
  // A Redis hiccup must not crash the worker (this runs in a fire-and-forget progress callback).
  const isCanceled = async () => (await redis.get(cancelKey(job.id)).catch(() => null)) === "1";
  const started = Date.now();
  let workDir: string | null = null;
  let outputAssetId: string | null = null;

  try {
    if (await isCanceled()) throw new PermanentError("Canceled by user", "canceled");
    const input = job.inputAsset;
    if (input.status !== "READY" || !input.metadata) throw new PermanentError("The original video is no longer available.", "input_missing");
    const settings = encodeSettingsSchema.parse(job.settings);
    const meta = metaFromRow(input.metadata);
    const size = Number(input.sizeBytes);

    await prisma.processingJob.update({
      where: { id: job.id },
      data: { status: "PROCESSING", stage: "downloading", progress: 0, workerId: ctx.workerId, attempts: ctx.attempt, startedAt: job.startedAt ?? new Date(), errorCode: null, errorMessage: null },
    });

    // Resource guard: input + output + headroom must fit on this worker's disk.
    const needed = size * 3 + 512 * 1024 * 1024;
    const free = await freeDiskBytes();
    if (free < needed) throw new CapacityError(`Worker disk is temporarily full (${Math.round(free / 1e9)} GB free). The job will retry automatically.`, "disk_full");

    workDir = await makeWorkDir(`job-${job.id}`);
    const inPath = path.join(workDir, `input${input.contentType === "video/quicktime" ? ".mov" : ".mp4"}`);
    const outPath = path.join(workDir, "output.mp4");
    await downloadToFile(input.storageKey, inPath);

    await prisma.processingJob.update({ where: { id: job.id }, data: { stage: "encoding", progress: 1 } });
    const plan = buildFfmpegArgs({ input: inPath, output: outPath, meta, settings, threads: Number(process.env.FFMPEG_THREADS || 0) });

    let lastWrite = 0;
    await runFfmpeg(plan.args, {
      durationSec: meta.durationSec,
      timeoutMs: timeoutFor(meta.durationSec ?? 60),
      shouldCancel: isCanceled,
      onProgress: async (pct) => {
        const scaled = 1 + pct * 0.9; // encoding = 1–91 %
        await ctx.onProgress?.(scaled);
        if (Date.now() - lastWrite > 1500) {
          lastWrite = Date.now();
          await prisma.processingJob.update({ where: { id: job.id }, data: { progress: Math.round(scaled * 10) / 10 } }).catch(() => undefined);
        }
      },
    });

    await prisma.processingJob.update({ where: { id: job.id }, data: { stage: "verifying", progress: 92 } });
    const outRaw = await ffprobe(outPath);
    const outMeta = normalizeProbe(outRaw);
    if (!outMeta.hasVideo || !outMeta.durationSec) throw new PermanentError("The optimized file failed verification.", "verify_failed");
    const outStat = await fs.stat(outPath);

    await prisma.processingJob.update({ where: { id: job.id }, data: { stage: "uploading", progress: 94 } });
    const appSettings = await getSettings({ fresh: true });
    const outputAsset = await prisma.videoAsset.create({
      data: {
        userId: job.userId,
        kind: "PROCESSED",
        status: "UPLOADED",
        originalFilename: outputFilename(input.originalFilename, job.profileKey),
        contentType: "video/mp4",
        sizeBytes: BigInt(outStat.size),
        storageKey: `pending/${crypto.randomUUID()}`,
      },
    });
    outputAssetId = outputAsset.id;
    const storageKey = keys.processed(job.userId, outputAsset.id);
    await uploadFile(outPath, storageKey, "video/mp4");

    let thumbnailKey: string | null = null;
    try {
      const thumbPath = path.join(workDir, "thumb.jpg");
      await extractThumbnail(outPath, thumbPath, Math.min(1, outMeta.durationSec / 2));
      thumbnailKey = keys.thumbnail(job.userId, outputAsset.id);
      await putBuffer(thumbnailKey, await fs.readFile(thumbPath), "image/jpeg");
    } catch {
      thumbnailKey = null;
    }

    const analysis = analyzeForTikTok(outMeta, { isFaststart: true });
    const expiresAt = appSettings.processedRetentionDays > 0 ? new Date(Date.now() + appSettings.processedRetentionDays * 86400_000) : null;
    await prisma.$transaction([
      prisma.videoMetadata.create({ data: { assetId: outputAsset.id, ...metadataRow(outMeta, outRaw, true) } }),
      prisma.videoAsset.update({
        where: { id: outputAsset.id },
        data: { storageKey, thumbnailKey, status: "READY", expiresAt, analysis: analysis as unknown as Prisma.InputJsonValue },
      }),
      prisma.processingJob.update({
        where: { id: job.id },
        data: {
          status: "COMPLETED",
          stage: plan.mode === "copy" ? "completed-stream-copy" : "completed",
          progress: 100,
          outputAssetId: outputAsset.id,
          completedAt: new Date(),
          processingMs: Date.now() - started,
        },
      }),
    ]);
    outputAssetId = null;

    if (job.user.profile?.notifyOnComplete ?? true) {
      await notify(job.userId, {
        type: "job.completed",
        title: "Your video is ready",
        body: `${input.originalFilename} was optimized with ${job.profileKey.replace(/-/g, " ")}.`,
        link: `/dashboard/jobs/${job.id}`,
      });
    }
    return "completed";
  } catch (err) {
    // Clean up a partially created output.
    if (outputAssetId) await prisma.videoAsset.delete({ where: { id: outputAssetId } }).catch(() => undefined);

    const canceled = (err instanceof FfmpegError && err.kind === "canceled") || (err instanceof PermanentError && err.code === "canceled");
    if (canceled) {
      await prisma.processingJob.update({ where: { id: job.id }, data: { status: "CANCELED", stage: null, completedAt: new Date() } });
      await redis.del(cancelKey(job.id)).catch(() => undefined);
      return "canceled";
    }

    const permanent = err instanceof PermanentError || (err instanceof FfmpegError && err.kind !== "spawn");
    const finalAttempt = permanent || ctx.attempt >= ctx.maxAttempts;
    const code = err instanceof PermanentError || err instanceof CapacityError ? err.code : err instanceof FfmpegError ? `ffmpeg_${err.kind}` : "worker_error";
    const message = (err as Error).message?.slice(0, 1000) || "Unknown error";

    if (finalAttempt) {
      await prisma.processingJob.update({ where: { id: job.id }, data: { status: "FAILED", stage: null, errorCode: code, errorMessage: message, completedAt: new Date(), processingMs: Date.now() - started } });
      await logEvent({ level: "ERROR", category: "PROCESSING", message: `Job failed: ${message}`, userId: job.userId, jobId: job.id, details: { code, attempt: ctx.attempt, worker: ctx.workerId } });
      await notify(job.userId, { type: "job.failed", title: "Optimization failed", body: `${job.inputAsset.originalFilename}: ${message.slice(0, 160)}`, link: `/dashboard/jobs/${job.id}` });
    } else {
      // Recoverable: keep the job visibly queued while BullMQ schedules a retry with backoff.
      await prisma.processingJob.update({ where: { id: job.id }, data: { status: "QUEUED", stage: "retry-scheduled", progress: 0, errorCode: code, errorMessage: message } });
      await logEvent({ level: "WARN", category: "PROCESSING", message: `Job attempt ${ctx.attempt}/${ctx.maxAttempts} failed, retrying: ${message}`, userId: job.userId, jobId: job.id, details: { code } });
    }
    throw Object.assign(err instanceof Error ? err : new Error(String(err)), { permanent: finalAttempt && permanent });
  } finally {
    if (workDir) await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
