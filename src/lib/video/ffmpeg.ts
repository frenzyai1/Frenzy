import { spawn } from "node:child_process";

export class FfmpegError extends Error {
  constructor(message: string, public kind: "failed" | "timeout" | "canceled" | "spawn", public stderr = "") {
    super(message);
  }
}

export interface RunOptions {
  durationSec: number | null;
  timeoutMs: number;
  onProgress?: (pct: number) => void | Promise<void>;
  shouldCancel?: () => Promise<boolean>;
}

/** Runs ffmpeg (no shell), parsing `-progress pipe:1` output into 0–100 progress. */
export function runFfmpeg(args: string[], opts: RunOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.FFMPEG_PATH || "ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let settled = false;
    let lastCancelCheck = 0;
    const finish = (err?: FfmpegError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve();
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new FfmpegError("Processing exceeded the maximum allowed time for this video", "timeout"));
    }, opts.timeoutMs);

    let buffer = "";
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const [k, v] = line.trim().split("=");
        if ((k === "out_time_us" || k === "out_time_ms") && opts.durationSec && v && v !== "N/A") {
          const pct = Math.min(99, (Number(v) / 1e6 / opts.durationSec) * 100);
          if (Number.isFinite(pct) && pct >= 0) void opts.onProgress?.(pct);
        }
      }
      const now = Date.now();
      if (opts.shouldCancel && now - lastCancelCheck > 2000) {
        lastCancelCheck = now;
        void opts.shouldCancel().then((cancel) => {
          if (cancel) {
            child.kill("SIGKILL");
            finish(new FfmpegError("Canceled by user", "canceled"));
          }
        });
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-8000);
    });
    child.on("error", (e) => finish(new FfmpegError(`Could not start ffmpeg: ${e.message}`, "spawn")));
    child.on("close", (code, signal) => {
      if (code === 0) return finish();
      const tail = stderr.trim().split("\n").slice(-4).join(" ").slice(0, 600);
      finish(new FfmpegError(tail || `ffmpeg exited with code ${code ?? signal}`, "failed", stderr));
    });
  });
}

export async function ffmpegVersion(): Promise<string> {
  return new Promise((resolve) => {
    const child = spawn(process.env.FFMPEG_PATH || "ffmpeg", ["-version"], { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("error", () => resolve("unavailable"));
    child.on("close", () => resolve(out.split("\n")[0]?.replace("ffmpeg version ", "").split(" ")[0] ?? "unknown"));
  });
}

/** Extracts a single JPEG frame for thumbnails/previews. */
export function extractThumbnail(input: string, output: string, atSec: number): Promise<void> {
  const args = ["-hide_banner", "-nostdin", "-y", "-loglevel", "error", "-ss", String(Math.max(0, atSec)), "-i", input, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", output];
  return runFfmpeg(args, { durationSec: null, timeoutMs: 60_000 });
}
