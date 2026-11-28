import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { logEvent } from "@/lib/events";
import { downloadToFile, keys, presignInternalRead, putBuffer, readRange } from "@/lib/storage";
import { detectContainer, scanFaststart } from "@/lib/video/signature";
import { ffprobe, normalizeProbe, type NormalizedMetadata, type ProbeJson } from "@/lib/video/ffprobe";
import { analyzeForTikTok } from "@/lib/video/analyzer";
import { extractThumbnail } from "@/lib/video/ffmpeg";
import { makeWorkDir } from "@/worker/workdir";

export function metadataRow(m: NormalizedMetadata, raw: ProbeJson, isFaststart: boolean | null) {
  const { hasVideo: _hv, ...rest } = m;
  return {
    ...rest,
    durationSec: m.durationSec,
    videoBitrate: m.videoBitrate ? Math.round(m.videoBitrate) : null,
    overallBitrate: m.overallBitrate ? Math.round(m.overallBitrate) : null,
    audioBitrate: m.audioBitrate ? Math.round(m.audioBitrate) : null,
    audioSampleRate: m.audioSampleRate ? Math.round(m.audioSampleRate) : null,
    frameCount: m.frameCount ? Math.round(m.frameCount) : null,
    isFaststart,
    raw: raw as unknown as Prisma.InputJsonValue,
  };
}

async function reject(assetId: string, userId: string, reason: string, details?: Prisma.InputJsonValue) {
  await prisma.videoAsset.update({ where: { id: assetId }, data: { status: "REJECTED", failureReason: reason } });
  await logEvent({ level: "WARN", category: "UPLOAD", message: `Upload rejected: ${reason}`, userId, assetId, details });
  return "rejected" as const;
}

/** Final-attempt failure for reasons other than invalid media (storage/database outage, ...). */
export async function markAnalysisFailed(assetId: string, err: Error) {
  const asset = await prisma.videoAsset.findUnique({ where: { id: assetId } });
  if (!asset || (asset.status !== "UPLOADED" && asset.status !== "ANALYZING")) return;
  await prisma.videoAsset.update({ where: { id: assetId }, data: { status: "FAILED", failureReason: "We couldn't analyze this file because of a temporary server problem. Please upload it again." } });
  await logEvent({ level: "ERROR", category: "UPLOAD", message: `Analysis failed after all retries: ${err.message.slice(0, 500)}`, userId: asset.userId, assetId });
}

/**
 * Validates an uploaded original (magic bytes + ffprobe), stores its metadata and TikTok
 * readiness report, and makes it available for optimization.
 */
export async function analyzeAsset(assetId: string): Promise<"ready" | "rejected" | "skipped"> {
  const asset = await prisma.videoAsset.findUnique({ where: { id: assetId } });
  if (!asset || (asset.status !== "UPLOADED" && asset.status !== "ANALYZING")) return "skipped";
  await prisma.videoAsset.update({ where: { id: asset.id }, data: { status: "ANALYZING" } });
  const settings = await getSettings({ fresh: true });
  const size = Number(asset.sizeBytes);

  // 1. Magic bytes: must be an ISO-BMFF / QuickTime container.
  const head = await readRange(asset.storageKey, 0, 64);
  if (!detectContainer(head)) return reject(asset.id, asset.userId, "This file is not a valid MP4 or MOV video.");

  // 2. FFprobe — straight from storage via a signed URL; fall back to a local copy.
  let raw: ProbeJson;
  let workDir: string | null = null;
  try {
    try {
      raw = await ffprobe(await presignInternalRead(asset.storageKey));
    } catch {
      workDir = await makeWorkDir(`probe-${asset.id}`);
      const local = path.join(workDir, "input");
      await downloadToFile(asset.storageKey, local);
      try {
        raw = await ffprobe(local);
      } catch (err) {
        return await reject(asset.id, asset.userId, "We couldn't read any video streams from this file.", { error: (err as Error).message });
      }
    }

    const meta = normalizeProbe(raw);
    if (!meta.container || !/mov|mp4/.test(meta.container)) return await reject(asset.id, asset.userId, "Unsupported container format.");
    if (!meta.hasVideo) return await reject(asset.id, asset.userId, "The file contains no video stream.");
    if (!meta.durationSec || meta.durationSec <= 0) return await reject(asset.id, asset.userId, "The video has no playable duration.");
    if (meta.durationSec > settings.maxVideoDurationSec) {
      return await reject(asset.id, asset.userId, `Videos can be up to ${Math.round(settings.maxVideoDurationSec / 60)} minutes long (worker capacity safeguard).`);
    }
    if ((meta.width ?? 0) > settings.maxInputDimension || (meta.height ?? 0) > settings.maxInputDimension) {
      return await reject(asset.id, asset.userId, `Frame size ${meta.width}×${meta.height} exceeds the ${settings.maxInputDimension}px limit.`);
    }

    // 3. Fast-start layout + TikTok readiness report.
    const isFaststart = await scanFaststart((o, l) => readRange(asset.storageKey, o, l), size).catch(() => null);
    const analysis = analyzeForTikTok(meta, { isFaststart });

    // 4. Thumbnail (best effort).
    let thumbnailKey: string | null = null;
    try {
      workDir ??= await makeWorkDir(`probe-${asset.id}`);
      const thumb = path.join(workDir, "thumb.jpg");
      await extractThumbnail(await presignInternalRead(asset.storageKey), thumb, Math.min(1, meta.durationSec / 2));
      thumbnailKey = keys.thumbnail(asset.userId, asset.id);
      await putBuffer(thumbnailKey, await fs.readFile(thumb), "image/jpeg");
    } catch {
      thumbnailKey = null;
    }

    const expiresAt = settings.originalRetentionDays > 0 ? new Date(Date.now() + settings.originalRetentionDays * 86400_000) : null;
    await prisma.$transaction([
      prisma.videoMetadata.upsert({
        where: { assetId: asset.id },
        create: { assetId: asset.id, ...metadataRow(meta, raw, isFaststart) },
        update: metadataRow(meta, raw, isFaststart),
      }),
      prisma.videoAsset.update({
        where: { id: asset.id },
        data: { status: "READY", analysis: analysis as unknown as Prisma.InputJsonValue, thumbnailKey, expiresAt, failureReason: null },
      }),
    ]);
    return "ready";
  } finally {
    if (workDir) await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
