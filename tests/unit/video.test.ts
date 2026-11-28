import { describe, expect, it } from "vitest";
import { detectContainer, isAllowedUpload, sanitizeFilename, scanFaststart, canonicalContentType } from "@/lib/video/signature";
import { normalizeProbe, parseRate, type NormalizedMetadata } from "@/lib/video/ffprobe";
import { analyzeForTikTok } from "@/lib/video/analyzer";
import { buildFfmpegArgs, isStreamCopyable } from "@/lib/video/ffmpeg-args";
import { resolveSettings } from "@/lib/video/profiles";

const atom = (type: string, size = 24, brand = "isom") => {
  const b = new Uint8Array(size);
  new DataView(b.buffer).setUint32(0, size);
  b.set([...type].map((c) => c.charCodeAt(0)), 4);
  if (type === "ftyp") b.set([...brand].map((c) => c.charCodeAt(0)), 8);
  return b;
};

const meta = (over: Partial<NormalizedMetadata> = {}): NormalizedMetadata => ({
  container: "mov,mp4,m4a,3gp,3g2,mj2",
  durationSec: 30,
  width: 1080,
  height: 1920,
  displayWidth: 1080,
  displayHeight: 1920,
  rotation: 0,
  fps: 30,
  frameCount: 900,
  videoCodec: "h264",
  videoProfile: "High",
  pixelFormat: "yuv420p",
  bitDepth: 8,
  colorSpace: "bt709",
  colorTransfer: "bt709",
  colorPrimaries: "bt709",
  videoBitrate: 10_000_000,
  overallBitrate: 10_200_000,
  hasAudio: true,
  audioCodec: "aac",
  audioBitrate: 192_000,
  audioSampleRate: 48_000,
  audioChannels: 2,
  hasVideo: true,
  ...over,
});

describe("upload signature validation", () => {
  it("detects MP4 and MOV containers from magic bytes", () => {
    expect(detectContainer(atom("ftyp", 24, "isom"))).toBe("mp4");
    expect(detectContainer(atom("ftyp", 24, "qt  "))).toBe("mov");
    expect(detectContainer(atom("moov"))).toBe("mov");
  });

  it("rejects non-video payloads disguised as .mp4", () => {
    expect(detectContainer(new TextEncoder().encode("<?php system($_GET['x']); ?>"))).toBeNull();
    expect(detectContainer(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(detectContainer(new Uint8Array(4))).toBeNull();
  });

  it("allows only MP4/MOV extension + MIME combinations", () => {
    expect(isAllowedUpload("clip.mp4", "video/mp4")).toBe(true);
    expect(isAllowedUpload("clip.MOV", "video/quicktime")).toBe(true);
    expect(isAllowedUpload("clip.exe", "video/mp4")).toBe(false);
    expect(isAllowedUpload("clip.mp4", "application/octet-stream")).toBe(false);
    expect(isAllowedUpload("clip.webm", "video/webm")).toBe(false);
    expect(canonicalContentType("a.mov")).toBe("video/quicktime");
  });

  it("sanitizes filenames", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename('my "clip"<1>.mp4')).toBe("my _clip_1_.mp4");
    expect(sanitizeFilename("")).toBe("video");
  });

  it("detects fast-start layout by walking atoms", async () => {
    const file = new Uint8Array([...atom("ftyp", 24), ...atom("moov", 32), ...atom("mdat", 64)]);
    const read = async (o: number, l: number) => file.slice(o, o + l);
    expect(await scanFaststart(read, file.length)).toBe(true);
    const late = new Uint8Array([...atom("ftyp", 24), ...atom("mdat", 64), ...atom("moov", 32)]);
    expect(await scanFaststart(async (o, l) => late.slice(o, o + l), late.length)).toBe(false);
  });
});

describe("ffprobe normalization", () => {
  it("parses rates and applies rotation to display size", () => {
    expect(parseRate("30000/1001")).toBeCloseTo(29.97, 2);
    expect(parseRate("0/0")).toBeNull();
    const m = normalizeProbe({
      format: { format_name: "mov,mp4", duration: "12.5", bit_rate: "8000000" },
      streams: [
        { codec_type: "video", codec_name: "h264", width: 1920, height: 1080, pix_fmt: "yuv420p", avg_frame_rate: "60/1", side_data_list: [{ rotation: -90 }] },
        { codec_type: "audio", codec_name: "aac", sample_rate: "44100", channels: 2 },
      ],
    });
    expect(m).toMatchObject({ rotation: 270, displayWidth: 1080, displayHeight: 1920, fps: 60, hasAudio: true, bitDepth: 8 });
  });

  it("ignores cover-art pictures as the video stream", () => {
    const m = normalizeProbe({ streams: [{ codec_type: "video", codec_name: "mjpeg", disposition: { attached_pic: 1 } }] });
    expect(m.hasVideo).toBe(false);
  });
});

describe("TikTok analyzer", () => {
  it("rates a perfect 1080x1920 H.264 video as Excellent and recommends preservation", () => {
    const r = analyzeForTikTok(meta(), { isFaststart: true });
    expect(r.score).toBe(100);
    expect(r.grade).toBe("Excellent");
    expect(r.recommendedProfile).toBe("quality-preservation");
  });

  it("flags landscape 720p ProRes with no audio", () => {
    const r = analyzeForTikTok(meta({ displayWidth: 1280, displayHeight: 720, videoCodec: "prores", pixelFormat: "yuv422p10le", bitDepth: 10, hasAudio: false }), { isFaststart: false });
    const byId = Object.fromEntries(r.checks.map((c) => [c.id, c.status]));
    expect(byId).toMatchObject({ aspect: "warn", resolution: "warn", codec: "warn", pixfmt: "warn", audio: "warn", faststart: "warn" });
    expect(r.score).toBeLessThan(75);
    expect(r.recommendedProfile).toBe("tiktok-standard");
  });

  it("fails sub-720p and over-60-minute videos", () => {
    const r = analyzeForTikTok(meta({ displayWidth: 360, displayHeight: 640, durationSec: 4000 }));
    expect(r.checks.find((c) => c.id === "resolution")?.status).toBe("fail");
    expect(r.checks.find((c) => c.id === "duration")?.status).toBe("fail");
  });
});

describe("ffmpeg argument planner", () => {
  it("stream-copies compatible sources under Quality Preservation", () => {
    const plan = buildFfmpegArgs({ input: "in.mov", output: "out.mp4", meta: meta(), settings: resolveSettings("quality-preservation") });
    expect(plan.mode).toBe("copy");
    expect(plan.args).toEqual(expect.arrayContaining(["-c:v", "copy", "-c:a", "copy", "-movflags", "+faststart"]));
  });

  it("re-encodes 10-bit sources even under Quality Preservation, keeping size", () => {
    const m = meta({ pixelFormat: "yuv420p10le", bitDepth: 10, displayWidth: 2160, displayHeight: 3840 });
    expect(isStreamCopyable(m, resolveSettings("quality-preservation"))).toBe(false);
    const plan = buildFfmpegArgs({ input: "in", output: "out", meta: m, settings: resolveSettings("quality-preservation") });
    expect(plan.mode).toBe("encode");
    expect([plan.outputWidth, plan.outputHeight]).toEqual([2160, 3840]);
    expect(plan.args).toEqual(expect.arrayContaining(["-crf", "16", "-preset", "slow"]));
  });

  it("letterboxes landscape 4K/60 into 1080x1920 @30 for TikTok Standard", () => {
    const plan = buildFfmpegArgs({ input: "in", output: "out", meta: meta({ displayWidth: 3840, displayHeight: 2160, fps: 59.94 }), settings: resolveSettings("tiktok-standard") });
    expect(plan.filters).toEqual(["scale=1080:608:flags=lanczos", "pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=black", "fps=30", "setsar=1", "format=yuv420p"]);
    expect([plan.outputWidth, plan.outputHeight, plan.outputFps]).toEqual([1080, 1920, 30]);
    expect(plan.args).toEqual(expect.arrayContaining(["-maxrate", "8000k", "-bufsize", "16000k", "-c:a", "aac", "-b:a", "128k", "-ar", "44100"]));
  });

  it("upscales 720x1280 to 1080x1920 and keeps 60fps for High Quality", () => {
    const plan = buildFfmpegArgs({ input: "in", output: "out", meta: meta({ displayWidth: 720, displayHeight: 1280, fps: 60 }), settings: resolveSettings("high-quality") });
    expect(plan.filters[0]).toBe("scale=1080:1920:flags=lanczos");
    expect(plan.outputFps).toBe(60);
    expect(plan.args).toEqual(expect.arrayContaining(["-crf", "17"]));
  });

  it("supports cover-crop, HEVC, loudness normalization and silent sources in Custom", () => {
    const s = resolveSettings("custom", { fit: "cover", videoCodec: "hevc", normalizeAudio: true, width: 1080, height: 1080 });
    const plan = buildFfmpegArgs({ input: "in", output: "out", meta: meta(), settings: s });
    expect(plan.filters.slice(0, 2)).toEqual(["scale=1080:1920:flags=lanczos", "crop=1080:1080"]);
    expect(plan.args).toEqual(expect.arrayContaining(["-c:v", "libx265", "-tag:v", "hvc1", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11"]));
    const silent = buildFfmpegArgs({ input: "in", output: "out", meta: meta({ hasAudio: false, audioCodec: null }), settings: s });
    expect(silent.args).toContain("-an");
  });

  it("never interpolates the filename into anything but the input/output slots", () => {
    const evil = "in; rm -rf / #.mp4";
    const plan = buildFfmpegArgs({ input: evil, output: "out", meta: meta(), settings: resolveSettings("tiktok-standard") });
    expect(plan.args.filter((a) => a.includes("rm -rf"))).toEqual([evil]);
  });
});
