import type { NormalizedMetadata } from "@/lib/video/ffprobe";
import type { EncodeSettings } from "@/lib/video/profiles";

export interface EncodePlan {
  mode: "copy" | "encode";
  copyAudio: boolean;
  outputWidth: number | null;
  outputHeight: number | null;
  outputFps: number | null;
  filters: string[];
  args: string[];
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Can the source be delivered without touching the video stream? */
export function isStreamCopyable(m: NormalizedMetadata, s: EncodeSettings): boolean {
  if (s.mode !== "auto" || s.width !== null || s.height !== null) return false;
  if (m.videoCodec !== "h264" && m.videoCodec !== "hevc") return false;
  if (!m.pixelFormat || !/^yuvj?420p$/.test(m.pixelFormat)) return false;
  if ((m.bitDepth ?? 8) > 8) return false;
  if (m.fps && m.fps > (s.maxFps ?? 60) + 0.01) return false;
  if (!m.displayWidth || !m.displayHeight) return false;
  return true;
}

function computeGeometry(m: NormalizedMetadata, s: EncodeSettings): { filters: string[]; width: number; height: number } {
  const sw = m.displayWidth ?? 0;
  const sh = m.displayHeight ?? 0;
  if (!sw || !sh) throw new Error("Source dimensions are unknown");
  if (s.width === null || s.height === null) {
    // Keep source size (only enforce even dimensions required by 4:2:0 encoders).
    const w = even(sw - (sw % 2));
    const h = even(sh - (sh % 2));
    return { filters: w !== sw || h !== sh ? [`scale=${w}:${h}:flags=lanczos`] : [], width: w, height: h };
  }
  const W = s.width;
  const H = s.height;
  if (s.fit === "cover") {
    const scale = Math.max(W / sw, H / sh);
    const w = Math.max(W, even(sw * scale));
    const h = Math.max(H, even(sh * scale));
    return { filters: [`scale=${w}:${h}:flags=lanczos`, `crop=${W}:${H}`], width: W, height: H };
  }
  let scale = Math.min(W / sw, H / sh);
  if (!s.allowUpscale) scale = Math.min(1, scale);
  const w = Math.min(W, even(sw * scale));
  const h = Math.min(H, even(sh * scale));
  const filters = w !== sw || h !== sh ? [`scale=${w}:${h}:flags=lanczos`] : [];
  if (s.fit === "contain") {
    if (w !== W || h !== H) filters.push(`pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black`);
    return { filters, width: W, height: H };
  }
  return { filters, width: w, height: h };
}

/**
 * Builds the ffmpeg argument vector for a job. Pure and deterministic: every value comes
 * from validated settings or probed metadata — no user strings are ever interpolated.
 */
export function buildFfmpegArgs(opts: {
  input: string;
  output: string;
  meta: NormalizedMetadata;
  settings: EncodeSettings;
  threads?: number;
}): EncodePlan {
  const { input, output, meta, settings: s } = opts;
  const args = ["-hide_banner", "-nostdin", "-y", "-loglevel", "error", "-progress", "pipe:1", "-nostats", "-i", input];
  args.push("-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "-1", "-map_chapters", "-1");

  const copyVideo = isStreamCopyable(meta, s);
  const copyAudio = meta.hasAudio && meta.audioCodec === "aac" && !s.normalizeAudio && copyVideo;
  let filters: string[] = [];
  let outputWidth = meta.displayWidth;
  let outputHeight = meta.displayHeight;
  let outputFps = meta.fps;

  if (copyVideo) {
    args.push("-c:v", "copy");
    if (meta.videoCodec === "hevc") args.push("-tag:v", "hvc1");
  } else {
    const geo = computeGeometry(meta, s);
    filters = [...geo.filters];
    outputWidth = geo.width;
    outputHeight = geo.height;
    if (s.maxFps && meta.fps && meta.fps > s.maxFps + 0.01) {
      filters.push(`fps=${s.maxFps}`);
      outputFps = s.maxFps;
    }
    filters.push("setsar=1", "format=yuv420p");
    args.push("-vf", filters.join(","));
    if (s.videoCodec === "hevc") {
      args.push("-c:v", "libx265", "-preset", s.preset, "-crf", String(s.crf), "-tag:v", "hvc1", "-x265-params", "log-level=error");
    } else {
      args.push("-c:v", "libx264", "-preset", s.preset, "-crf", String(s.crf), "-profile:v", "high");
    }
    if (s.maxBitrateKbps) args.push("-maxrate", `${s.maxBitrateKbps}k`, "-bufsize", `${s.maxBitrateKbps * 2}k`);
    const gopFps = outputFps && outputFps > 0 ? outputFps : 30;
    args.push("-g", String(Math.round(gopFps * 2)), "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709");
  }

  if (!meta.hasAudio) {
    args.push("-an");
  } else if (copyAudio) {
    args.push("-c:a", "copy");
  } else {
    args.push("-c:a", "aac", "-b:a", `${s.audioBitrateKbps}k`, "-ar", String(s.audioSampleRate), "-ac", "2");
    if (s.normalizeAudio) args.push("-af", "loudnorm=I=-14:TP=-1.5:LRA=11");
  }

  if (opts.threads && opts.threads > 0) args.push("-threads", String(opts.threads));
  args.push("-movflags", "+faststart", "-f", "mp4", output);

  return { mode: copyVideo ? "copy" : "encode", copyAudio, outputWidth, outputHeight, outputFps, filters, args };
}
