import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve(import.meta.dirname, "../tmp/fixtures");

/** Generates small synthetic test videos with ffmpeg's lavfi sources (cached). */
export function fixture(name: "landscape.mp4" | "portrait.mov" | "prores.mov" | "tiny.mp4" | "fake.mp4" | "silent.mp4"): string {
  fs.mkdirSync(DIR, { recursive: true });
  const out = path.join(DIR, name);
  if (fs.existsSync(out)) return out;
  const base = ["-hide_banner", "-loglevel", "error", "-y"];
  const tone = (d: number) => ["-f", "lavfi", "-i", `sine=frequency=440:duration=${d}:sample_rate=48000`];
  switch (name) {
    case "landscape.mp4":
      execFileSync("ffmpeg", [...base, "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=60:duration=2", ...tone(2), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", out]);
      break;
    case "portrait.mov":
      execFileSync("ffmpeg", [...base, "-f", "lavfi", "-i", "testsrc2=size=1080x1920:rate=30:duration=2", ...tone(2), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-f", "mov", out]);
      break;
    case "prores.mov":
      execFileSync("ffmpeg", [...base, "-f", "lavfi", "-i", "testsrc2=size=720x1280:rate=25:duration=1", ...tone(1), "-c:v", "prores_ks", "-profile:v", "0", "-c:a", "pcm_s16le", "-shortest", "-f", "mov", out]);
      break;
    case "tiny.mp4":
      execFileSync("ffmpeg", [...base, "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=1", ...tone(1), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", out]);
      break;
    case "silent.mp4":
      execFileSync("ffmpeg", [...base, "-f", "lavfi", "-i", "testsrc2=size=720x1280:rate=30:duration=1", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", out]);
      break;
    case "fake.mp4":
      fs.writeFileSync(out, "#!/bin/sh\necho this is not a video\n".repeat(50));
      break;
  }
  return out;
}
