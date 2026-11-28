import { spawn } from "node:child_process";

export interface NormalizedMetadata {
  container: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  displayWidth: number | null;
  displayHeight: number | null;
  rotation: number;
  fps: number | null;
  frameCount: number | null;
  videoCodec: string | null;
  videoProfile: string | null;
  pixelFormat: string | null;
  bitDepth: number | null;
  colorSpace: string | null;
  colorTransfer: string | null;
  colorPrimaries: string | null;
  videoBitrate: number | null;
  overallBitrate: number | null;
  hasAudio: boolean;
  audioCodec: string | null;
  audioBitrate: number | null;
  audioSampleRate: number | null;
  audioChannels: number | null;
  hasVideo: boolean;
}

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  profile?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  bits_per_raw_sample?: string;
  color_space?: string;
  color_transfer?: string;
  color_primaries?: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  nb_frames?: string;
  bit_rate?: string;
  sample_rate?: string;
  channels?: number;
  disposition?: { attached_pic?: number };
  tags?: Record<string, string>;
  side_data_list?: { side_data_type?: string; rotation?: number }[];
}

export interface ProbeJson {
  streams?: ProbeStream[];
  format?: { format_name?: string; duration?: string; bit_rate?: string; size?: string };
}

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

export function parseRate(rate: string | undefined): number | null {
  if (!rate) return null;
  const [a, b] = rate.split("/").map(Number);
  if (!a || !Number.isFinite(a)) return null;
  const v = b ? a / b : a;
  return Number.isFinite(v) && v > 0 && v < 1000 ? Math.round(v * 1000) / 1000 : null;
}

function bitDepthFromPixFmt(pixFmt: string | undefined, raw: string | undefined): number | null {
  const fromRaw = num(raw);
  if (fromRaw) return fromRaw;
  if (!pixFmt) return null;
  const m = /p(9|10|12|14|16)(le|be)?$/.exec(pixFmt);
  return m ? Number(m[1]) : 8;
}

export function normalizeProbe(data: ProbeJson): NormalizedMetadata {
  const streams = data.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const audio = streams.find((s) => s.codec_type === "audio");
  let rotation = 0;
  const sideRotation = video?.side_data_list?.find((d) => typeof d.rotation === "number")?.rotation;
  if (typeof sideRotation === "number") rotation = sideRotation;
  else if (video?.tags?.rotate) rotation = Number(video.tags.rotate) || 0;
  rotation = ((Math.round(rotation) % 360) + 360) % 360;
  const swap = rotation === 90 || rotation === 270;
  const width = num(video?.width);
  const height = num(video?.height);
  return {
    container: data.format?.format_name ?? null,
    durationSec: num(data.format?.duration),
    width,
    height,
    displayWidth: swap ? height : width,
    displayHeight: swap ? width : height,
    rotation,
    fps: parseRate(video?.avg_frame_rate) ?? parseRate(video?.r_frame_rate),
    frameCount: num(video?.nb_frames),
    videoCodec: video?.codec_name ?? null,
    videoProfile: video?.profile ?? null,
    pixelFormat: video?.pix_fmt ?? null,
    bitDepth: video ? bitDepthFromPixFmt(video.pix_fmt, video.bits_per_raw_sample) : null,
    colorSpace: video?.color_space ?? null,
    colorTransfer: video?.color_transfer ?? null,
    colorPrimaries: video?.color_primaries ?? null,
    videoBitrate: num(video?.bit_rate),
    overallBitrate: num(data.format?.bit_rate),
    hasAudio: !!audio,
    audioCodec: audio?.codec_name ?? null,
    audioBitrate: num(audio?.bit_rate),
    audioSampleRate: num(audio?.sample_rate),
    audioChannels: num(audio?.channels),
    hasVideo: !!video,
  };
}

export class ProbeError extends Error {}

/** Runs ffprobe against a local path or (signed) URL. Never uses a shell. */
export function ffprobe(input: string, timeoutMs = 60_000): Promise<ProbeJson> {
  return new Promise((resolve, reject) => {
    const args = ["-v", "error", "-print_format", "json", "-show_format", "-show_streams"];
    if (/^https?:/i.test(input)) args.push("-rw_timeout", String(30_000_000));
    args.push("-i", input);
    const child = spawn(process.env.FFPROBE_PATH || "ffprobe", args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new ProbeError("ffprobe timed out"));
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      out += d;
      if (out.length > 5_000_000) child.kill("SIGKILL");
    });
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new ProbeError(`ffprobe failed to start: ${e.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new ProbeError(err.trim().split("\n").slice(-3).join(" ") || `ffprobe exited with ${code}`));
      try {
        resolve(JSON.parse(out) as ProbeJson);
      } catch {
        reject(new ProbeError("ffprobe returned invalid JSON"));
      }
    });
  });
}
