import fs from "node:fs";
import { spawn, type ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { getRedis } from "@/lib/redis";
import { closeQueues, requestCancel } from "@/lib/queue";
import { completeUpload, createJob, createUpload, deleteAsset, deleteJob, deleteUserData, retryJob } from "@/lib/media";
import { ensureBucket, headObject, presignDownload } from "@/lib/storage";
import { analyzeAsset } from "@/worker/analyze";
import { transcodeJob } from "@/worker/transcode";
import { runRetentionCleanup } from "@/worker/maintenance";
import { updateSettings } from "@/lib/settings";
import { fixture } from "../fixtures";
import { uniqueEmail } from "../helpers";

const ctx = { workerId: "test-worker", attempt: 1, maxAttempts: 3 };
let userId: string;

async function upload(file: string, name = file.split("/").pop()!, type?: string) {
  const size = fs.statSync(file).size;
  const contentType = type ?? (name.endsWith(".mov") ? "video/quicktime" : "video/mp4");
  const { assetId, upload } = await createUpload(userId, { filename: name, size, contentType });
  const res = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: fs.readFileSync(file) });
  expect(res.status).toBe(200);
  await completeUpload(userId, assetId);
  return assetId;
}

async function uploadAndAnalyze(file: string) {
  const assetId = await upload(file);
  expect(await analyzeAsset(assetId)).toBe("ready");
  return assetId;
}

async function runJob(assetId: string, profileKey: "quality-preservation" | "tiktok-standard" | "high-quality" | "custom", custom?: object) {
  const job = await createJob(userId, { assetId, profileKey, custom: custom as never });
  expect(await transcodeJob(job.id, ctx)).toBe("completed");
  return prisma.processingJob.findUniqueOrThrow({ where: { id: job.id }, include: { outputAsset: { include: { metadata: true } } } });
}

beforeAll(async () => {
  await ensureBucket(["http://localhost:3000"]);
  await getRedis().flushdb();
  const user = await prisma.user.create({ data: { email: uniqueEmail("pipe"), name: "Pipe", emailVerified: new Date() } });
  userId = user.id;
});

afterAll(async () => {
  await closeQueues();
  await prisma.$disconnect();
  getRedis().disconnect();
});

describe("upload + analyzer", () => {
  it("accepts a real MP4, verifies it in storage and produces a TikTok report", async () => {
    const assetId = await uploadAndAnalyze(fixture("landscape.mp4"));
    const asset = await prisma.videoAsset.findUniqueOrThrow({ where: { id: assetId }, include: { metadata: true } });
    expect(asset.status).toBe("READY");
    expect(asset.storageKey).toMatch(new RegExp(`^originals/${userId}/${assetId}/source\\.mp4$`));
    expect(asset.thumbnailKey).toBeTruthy();
    expect(asset.metadata).toMatchObject({ width: 1280, height: 720, videoCodec: "h264", hasAudio: true, audioCodec: "aac" });
    expect(asset.metadata!.fps).toBeCloseTo(60, 0);
    const report = asset.analysis as { score: number; checks: { id: string; status: string }[] };
    expect(report.checks.find((c) => c.id === "aspect")?.status).toBe("warn");
    expect(asset.expiresAt).not.toBeNull();
  });

  it("rejects a non-video file disguised as .mp4 (magic-byte check)", async () => {
    const assetId = await upload(fixture("fake.mp4"));
    expect(await analyzeAsset(assetId)).toBe("rejected");
    const asset = await prisma.videoAsset.findUniqueOrThrow({ where: { id: assetId } });
    expect(asset.failureReason).toMatch(/not a valid MP4 or MOV/);
    expect(await prisma.systemEvent.count({ where: { assetId, category: "UPLOAD" } })).toBeGreaterThan(0);
  });

  it("refuses unsupported types and files above the 1 GB limit before any upload", async () => {
    await expect(createUpload(userId, { filename: "a.webm", size: 100, contentType: "video/webm" })).rejects.toThrow(/Only MP4 and MOV/);
    await expect(createUpload(userId, { filename: "a.mp4", size: 1024 * 1024 * 1024 + 1, contentType: "video/mp4" })).rejects.toThrow(/up to 1024 MB/);
    // Exactly 1 GB is allowed (URL is issued; the asset stays pending until uploaded).
    const ok = await createUpload(userId, { filename: "big.mp4", size: 1024 * 1024 * 1024, contentType: "video/mp4" });
    expect(ok.upload.url).toContain("X-Amz-Signature");
    await prisma.videoAsset.update({ where: { id: ok.assetId }, data: { status: "FAILED" } });
  });

  it("detects a size mismatch between the declared and stored object", async () => {
    const file = fixture("tiny.mp4");
    const { assetId, upload: u } = await createUpload(userId, { filename: "tiny.mp4", size: fs.statSync(file).size + 10, contentType: "video/mp4" });
    await fetch(u.url, { method: "PUT", headers: u.headers, body: fs.readFileSync(file) });
    await expect(completeUpload(userId, assetId)).rejects.toThrow(/size/);
    expect((await prisma.videoAsset.findUniqueOrThrow({ where: { id: assetId } })).status).toBe("REJECTED");
  });
});

describe("FFmpeg optimization profiles (real encodes)", () => {
  it("TikTok Standard: landscape 60fps -> 1080x1920 30fps H.264 + AAC, faststart", async () => {
    const assetId = await uploadAndAnalyze(fixture("landscape.mp4"));
    const job = await runJob(assetId, "tiktok-standard");
    const m = job.outputAsset!.metadata!;
    expect(job.status).toBe("COMPLETED");
    expect([m.width, m.height, m.videoCodec, m.audioCodec, m.pixelFormat]).toEqual([1080, 1920, "h264", "aac", "yuv420p"]);
    expect(m.fps).toBeCloseTo(30, 0);
    expect(m.audioSampleRate).toBe(44100);
    expect(job.outputAsset!.storageKey).toMatch(/^processed\//);
    expect(await headObject(job.outputAsset!.storageKey)).not.toBeNull();
    const url = await presignDownload(job.outputAsset!.storageKey, job.outputAsset!.originalFilename, { internal: true });
    const res = await fetch(url);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("attachment");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes.length).toBe(Number(job.outputAsset!.sizeBytes));
    // moov before mdat
    const txt = Buffer.from(bytes.slice(0, 4096)).toString("latin1");
    expect(txt.indexOf("moov")).toBeGreaterThan(-1);
  });

  it("High Quality keeps 60fps at 1080x1920", async () => {
    const assetId = await uploadAndAnalyze(fixture("landscape.mp4"));
    const m = (await runJob(assetId, "high-quality")).outputAsset!.metadata!;
    expect([m.width, m.height]).toEqual([1080, 1920]);
    expect(m.fps).toBeCloseTo(60, 0);
  });

  it("Quality Preservation stream-copies an already compatible MOV into MP4", async () => {
    const assetId = await uploadAndAnalyze(fixture("portrait.mov"));
    const job = await runJob(assetId, "quality-preservation");
    expect(job.stage).toBe("completed-stream-copy");
    expect(job.outputAsset!.metadata).toMatchObject({ width: 1080, height: 1920, videoCodec: "h264" });
    expect(job.outputAsset!.metadata!.container).toContain("mp4");
  });

  it("Quality Preservation re-encodes ProRes/PCM MOV at source size with AAC", async () => {
    const assetId = await uploadAndAnalyze(fixture("prores.mov"));
    const job = await runJob(assetId, "quality-preservation");
    expect(job.stage).toBe("completed");
    expect(job.outputAsset!.metadata).toMatchObject({ width: 720, height: 1280, videoCodec: "h264", audioCodec: "aac" });
  });

  it("Custom: HEVC, square cover-crop, loudness normalization", async () => {
    const assetId = await uploadAndAnalyze(fixture("landscape.mp4"));
    const job = await runJob(assetId, "custom", { videoCodec: "hevc", width: 720, height: 720, fit: "cover", preset: "ultrafast", crf: 28, maxFps: 30, normalizeAudio: true });
    expect(job.outputAsset!.metadata).toMatchObject({ width: 720, height: 720, videoCodec: "hevc" });
  });

  it("handles videos without audio", async () => {
    const assetId = await uploadAndAnalyze(fixture("silent.mp4"));
    const job = await runJob(assetId, "tiktok-standard");
    expect(job.outputAsset!.metadata!.hasAudio).toBe(false);
  });
});

describe("unlimited usage, safeguards and lifecycle", () => {
  it("processes more videos than any plan-style quota would allow (no per-account limit)", async () => {
    const assetId = await uploadAndAnalyze(fixture("tiny.mp4"));
    for (let i = 0; i < 12; i++) {
      const job = await runJob(assetId, "custom", { preset: "ultrafast", width: 360, height: 640 });
      expect(job.status).toBe("COMPLETED");
    }
    expect(await prisma.processingJob.count({ where: { userId, status: "COMPLETED" } })).toBeGreaterThanOrEqual(18);
  });

  it("limits only simultaneous in-flight jobs and explains why", async () => {
    await updateSettings({ maxActiveJobsPerUser: 2 }, null);
    const assetId = await uploadAndAnalyze(fixture("tiny.mp4"));
    const a = await createJob(userId, { assetId, profileKey: "tiktok-standard" });
    const b = await createJob(userId, { assetId, profileKey: "tiktok-standard" });
    await expect(createJob(userId, { assetId, profileKey: "tiktok-standard" })).rejects.toThrow(/Finished jobs never count/);
    await transcodeJob(a.id, ctx);
    await transcodeJob(b.id, ctx);
    const c = await createJob(userId, { assetId, profileKey: "tiktok-standard" });
    expect(c.status).toBe("QUEUED");
    await transcodeJob(c.id, ctx);
    await updateSettings({ maxActiveJobsPerUser: 10 }, null);
  });

  it("pauses new work during maintenance mode with a clear message", async () => {
    await updateSettings({ maintenanceMode: true, maintenanceMessage: "Upgrading workers — back in 10 minutes." }, null);
    await expect(createUpload(userId, { filename: "a.mp4", size: 100, contentType: "video/mp4" })).rejects.toThrow(/Upgrading workers/);
    await updateSettings({ maintenanceMode: false, maintenanceMessage: "" }, null);
  });

  it("cancels a job and supports retry", async () => {
    const assetId = await uploadAndAnalyze(fixture("tiny.mp4"));
    const job = await createJob(userId, { assetId, profileKey: "tiktok-standard" });
    await requestCancel(job.id);
    expect(await transcodeJob(job.id, ctx)).toBe("canceled");
    expect((await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("CANCELED");
    const retried = await retryJob(userId, job.id);
    expect(retried.status).toBe("QUEUED");
    expect(await transcodeJob(job.id, ctx)).toBe("completed");
  });

  it("marks unrecoverable FFmpeg failures as FAILED with a reason", async () => {
    const assetId = await uploadAndAnalyze(fixture("tiny.mp4"));
    const job = await createJob(userId, { assetId, profileKey: "tiktok-standard" });
    // Corrupt the stored original after analysis to force an ffmpeg failure.
    const asset = await prisma.videoAsset.findUniqueOrThrow({ where: { id: assetId } });
    const { putBuffer } = await import("@/lib/storage");
    await putBuffer(asset.storageKey, new Uint8Array(4096).fill(7), "video/mp4");
    await expect(transcodeJob(job.id, ctx)).rejects.toThrow();
    const failed = await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(failed.status).toBe("FAILED");
    expect(failed.errorMessage).toBeTruthy();
    expect(await prisma.notification.count({ where: { userId, type: "job.failed" } })).toBeGreaterThan(0);
  });

  it("deletes jobs and originals from storage on request", async () => {
    const assetId = await uploadAndAnalyze(fixture("tiny.mp4"));
    const job = await runJob(assetId, "custom", { preset: "ultrafast", width: 360, height: 640 });
    const outKey = job.outputAsset!.storageKey;
    await deleteJob(userId, job.id);
    expect(await headObject(outKey)).toBeNull();
    const original = await prisma.videoAsset.findUniqueOrThrow({ where: { id: assetId } });
    await deleteAsset(userId, assetId);
    expect(await headObject(original.storageKey)).toBeNull();
    expect(await prisma.videoAsset.findUnique({ where: { id: assetId } })).toBeNull();
  });

  it("applies retention: expired files are removed from storage", async () => {
    const assetId = await uploadAndAnalyze(fixture("tiny.mp4"));
    await prisma.videoAsset.update({ where: { id: assetId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const before = await prisma.videoAsset.findUniqueOrThrow({ where: { id: assetId } });
    expect(await runRetentionCleanup()).toBeGreaterThanOrEqual(1);
    const after = await prisma.videoAsset.findUniqueOrThrow({ where: { id: assetId } });
    expect(after.status).toBe("DELETED");
    expect(await headObject(before.storageKey)).toBeNull();
  });
});

describe("BullMQ worker process", () => {
  let worker: ChildProcess;
  afterAll(() => worker?.kill("SIGTERM"));

  it("a real worker picks jobs from Redis and completes them; heartbeats are visible", async () => {
    worker = spawn("npx", ["tsx", "worker/index.ts"], { env: { ...process.env, WORKER_ID: "it-worker" }, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    worker.stdout!.on("data", (d) => (log += d));
    worker.stderr!.on("data", (d) => (log += d));
    const assetId = await upload(fixture("landscape.mp4"));
    // Analysis is done by the worker via the analyze queue.
    const deadline = Date.now() + 90_000;
    while ((await prisma.videoAsset.findUniqueOrThrow({ where: { id: assetId } })).status !== "READY") {
      if (Date.now() > deadline) throw new Error(`analysis timed out\n${log}`);
      await new Promise((r) => setTimeout(r, 500));
    }
    const job = await createJob(userId, { assetId, profileKey: "tiktok-standard" });
    let status = "QUEUED";
    while (status !== "COMPLETED") {
      if (Date.now() > deadline) throw new Error(`processing timed out (${status})\n${log}`);
      await new Promise((r) => setTimeout(r, 500));
      status = (await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } })).status;
      expect(status).not.toBe("FAILED");
    }
    const { listWorkers } = await import("@/lib/monitoring");
    const workers = await listWorkers();
    expect(workers.find((w) => w.id === "it-worker")).toMatchObject({ concurrency: 1 });
    const done = await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(done.workerId).toBe("it-worker");
  });
});

describe("account deletion", () => {
  it("removes every stored file and row for the user", async () => {
    const assetId = await uploadAndAnalyze(fixture("tiny.mp4"));
    const asset = await prisma.videoAsset.findUniqueOrThrow({ where: { id: assetId } });
    await deleteUserData(userId);
    expect(await prisma.user.findUnique({ where: { id: userId } })).toBeNull();
    expect(await prisma.videoAsset.count({ where: { userId } })).toBe(0);
    expect(await headObject(asset.storageKey)).toBeNull();
  });
});

describe("large-file robustness", () => {
  it("stores bitrates above 2^31 bps (very high-bitrate sources)", async () => {
    const { metadataRow } = await import("@/worker/analyze");
    const u = await prisma.user.create({ data: { email: uniqueEmail("bitrate"), emailVerified: new Date() } });
    const asset = await prisma.videoAsset.create({ data: { userId: u.id, kind: "ORIGINAL", status: "ANALYZING", originalFilename: "x.mov", contentType: "video/quicktime", sizeBytes: BigInt(1024 ** 3), storageKey: `test/${Date.now()}` } });
    const meta = { container: "mov,mp4", durationSec: 2, width: 3840, height: 2160, displayWidth: 3840, displayHeight: 2160, rotation: 0, fps: 60, frameCount: 120, videoCodec: "rawvideo", videoProfile: null, pixelFormat: "yuv422p10le", bitDepth: 10, colorSpace: null, colorTransfer: null, colorPrimaries: null, videoBitrate: 4_294_967_296, overallBitrate: 4_294_967_296, hasAudio: false, audioCodec: null, audioBitrate: null, audioSampleRate: null, audioChannels: null, hasVideo: true };
    const row = await prisma.videoMetadata.create({ data: { assetId: asset.id, ...metadataRow(meta, {}, false) } });
    expect(row.overallBitrate).toBe(4_294_967_296);
  });

  it("marks an upload FAILED (not stuck analyzing) when analysis keeps failing", async () => {
    const { markAnalysisFailed } = await import("@/worker/analyze");
    const u = await prisma.user.create({ data: { email: uniqueEmail("stuck"), emailVerified: new Date() } });
    const asset = await prisma.videoAsset.create({ data: { userId: u.id, kind: "ORIGINAL", status: "ANALYZING", originalFilename: "x.mp4", contentType: "video/mp4", sizeBytes: BigInt(10), storageKey: `test/${Date.now()}-b` } });
    await markAnalysisFailed(asset.id, new Error("storage unavailable"));
    const after = await prisma.videoAsset.findUniqueOrThrow({ where: { id: asset.id } });
    expect(after.status).toBe("FAILED");
    expect(after.failureReason).toMatch(/temporary server problem/);
    expect(await prisma.systemEvent.count({ where: { assetId: asset.id, level: "ERROR" } })).toBe(1);
  });
});
