import type { NormalizedMetadata } from "@/lib/video/ffprobe";
import type { ProfileKey } from "@/lib/video/profiles";

export type CheckStatus = "pass" | "warn" | "fail" | "info";

export interface AnalysisCheck {
  id: string;
  label: string;
  status: CheckStatus;
  value: string;
  detail: string;
}

export interface AnalysisReport {
  version: 1;
  score: number;
  grade: "Excellent" | "Good" | "Needs work" | "Poor";
  summary: string;
  recommendedProfile: ProfileKey;
  checks: AnalysisCheck[];
}

const HDR_TRANSFERS = new Set(["smpte2084", "arib-std-b67"]);

/**
 * Scores a video against TikTok's published upload recommendations
 * (vertical 9:16, 1080×1920, 24–60 fps, H.264/H.265, AAC audio).
 * These are guidelines, not hard platform limits; the report says so.
 */
export function analyzeForTikTok(m: NormalizedMetadata, input: { isFaststart?: boolean | null } = {}): AnalysisReport {
  const checks: AnalysisCheck[] = [];
  const w = m.displayWidth ?? 0;
  const h = m.displayHeight ?? 0;
  const shortSide = Math.min(w, h);
  const ratio = w && h ? w / h : 0;

  // Aspect ratio
  const ratioLabel = w && h ? `${w}×${h} (${ratio.toFixed(3)})` : "unknown";
  if (Math.abs(ratio - 9 / 16) <= 0.02) {
    checks.push({ id: "aspect", label: "Aspect ratio", status: "pass", value: "9:16 vertical", detail: "Fills the full TikTok screen." });
  } else if (ratio > 0 && ratio < 1) {
    checks.push({ id: "aspect", label: "Aspect ratio", status: "warn", value: ratioLabel, detail: "Vertical but not 9:16 — TikTok will add bars or crop. TikTok Standard/High Quality place it on a 1080×1920 canvas." });
  } else if (ratio >= 1) {
    checks.push({ id: "aspect", label: "Aspect ratio", status: "warn", value: ratio === 1 ? "1:1 square" : `${ratioLabel} landscape`, detail: "Horizontal/square video shows with large black bars in the For You feed. Consider a vertical edit." });
  } else {
    checks.push({ id: "aspect", label: "Aspect ratio", status: "fail", value: "unknown", detail: "Could not determine frame size." });
  }

  // Resolution
  if (shortSide >= 1080) {
    checks.push({ id: "resolution", label: "Resolution", status: "pass", value: `${w}×${h}`, detail: shortSide > 1080 ? "Above 1080p — TikTok will downscale; optimizing to 1080×1920 gives you control over the scaler." : "Matches TikTok's recommended 1080p." });
  } else if (shortSide >= 720) {
    checks.push({ id: "resolution", label: "Resolution", status: "warn", value: `${w}×${h}`, detail: "TikTok recommends 1080×1920. 720p works but looks softer on modern phones." });
  } else {
    checks.push({ id: "resolution", label: "Resolution", status: "fail", value: w && h ? `${w}×${h}` : "unknown", detail: "Below 720p. Expect visibly blurry playback — re-export from your editor at 1080p if possible." });
  }

  // Frame rate
  const fps = m.fps ?? 0;
  if (fps >= 23.9 && fps <= 60.01) {
    checks.push({ id: "fps", label: "Frame rate", status: "pass", value: `${fps.toFixed(2).replace(/\.00$/, "")} fps`, detail: "Within TikTok's supported 24–60 fps range." });
  } else if (fps > 60.01) {
    checks.push({ id: "fps", label: "Frame rate", status: "warn", value: `${fps.toFixed(2)} fps`, detail: "Above 60 fps. TikTok plays at most 60 fps; the optimizer will convert it." });
  } else {
    checks.push({ id: "fps", label: "Frame rate", status: "warn", value: fps ? `${fps.toFixed(2)} fps` : "unknown", detail: "Below 24 fps can look choppy." });
  }

  // Video codec
  const vc = m.videoCodec ?? "unknown";
  if (vc === "h264") checks.push({ id: "codec", label: "Video codec", status: "pass", value: "H.264", detail: "Universally compatible with TikTok." });
  else if (vc === "hevc") checks.push({ id: "codec", label: "Video codec", status: "pass", value: "H.265 / HEVC", detail: "Accepted by TikTok. H.264 is the safest choice for older devices." });
  else checks.push({ id: "codec", label: "Video codec", status: "warn", value: vc.toUpperCase(), detail: "Not a typical TikTok delivery codec. Optimize to H.264 for the best result." });

  // Bit depth / chroma
  const pix = m.pixelFormat ?? "";
  const is420 = /^yuvj?420p$/.test(pix);
  if (is420 && (m.bitDepth ?? 8) <= 8) {
    checks.push({ id: "pixfmt", label: "Color format", status: "pass", value: "8-bit 4:2:0", detail: "Standard delivery format." });
  } else {
    checks.push({ id: "pixfmt", label: "Color format", status: "warn", value: `${m.bitDepth ?? "?"}-bit ${pix || "unknown"}`, detail: "Professional/high bit-depth format. TikTok converts to 8-bit 4:2:0 — doing it yourself avoids banding surprises." });
  }

  // HDR
  if (m.colorTransfer && HDR_TRANSFERS.has(m.colorTransfer)) {
    checks.push({ id: "hdr", label: "Dynamic range", status: "warn", value: "HDR", detail: "HDR uploads can look washed out or too bright for some viewers. Export an SDR (Rec.709) version for consistent results." });
  } else {
    checks.push({ id: "hdr", label: "Dynamic range", status: "pass", value: "SDR", detail: "Standard dynamic range displays consistently everywhere." });
  }

  // Bitrate
  const vbr = m.videoBitrate ?? m.overallBitrate ?? 0;
  if (!vbr) {
    checks.push({ id: "bitrate", label: "Video bitrate", status: "info", value: "unknown", detail: "Bitrate is not reported by the container." });
  } else if (shortSide >= 1080 && vbr < 3_000_000) {
    checks.push({ id: "bitrate", label: "Video bitrate", status: "warn", value: `${(vbr / 1e6).toFixed(1)} Mbps`, detail: "Low for 1080p — the source may already contain compression artifacts." });
  } else if (vbr > 60_000_000) {
    checks.push({ id: "bitrate", label: "Video bitrate", status: "info", value: `${(vbr / 1e6).toFixed(1)} Mbps`, detail: "Very high. TikTok re-compresses heavily; an optimized file uploads much faster with no visible loss." });
  } else {
    checks.push({ id: "bitrate", label: "Video bitrate", status: "pass", value: `${(vbr / 1e6).toFixed(1)} Mbps`, detail: "Healthy bitrate for the resolution." });
  }

  // Audio
  if (!m.hasAudio) {
    checks.push({ id: "audio", label: "Audio", status: "warn", value: "No audio track", detail: "Fine if you'll add a TikTok sound — otherwise the video will be silent." });
  } else if (m.audioCodec === "aac") {
    const sr = m.audioSampleRate ?? 0;
    checks.push({ id: "audio", label: "Audio", status: sr === 44100 || sr === 48000 ? "pass" : "warn", value: `AAC ${sr ? `${sr / 1000} kHz` : ""}`.trim(), detail: sr === 44100 || sr === 48000 ? "AAC at a standard sample rate." : "Unusual sample rate; the optimizer resamples to 44.1/48 kHz." });
  } else {
    checks.push({ id: "audio", label: "Audio", status: "warn", value: (m.audioCodec ?? "unknown").toUpperCase(), detail: "Not AAC. The optimizer converts audio to AAC for maximum compatibility." });
  }

  // Duration
  const d = m.durationSec ?? 0;
  if (d > 0 && d <= 600) checks.push({ id: "duration", label: "Duration", status: "pass", value: `${Math.round(d)}s`, detail: "Within TikTok's in-app upload length (up to 10 minutes)." });
  else if (d > 600 && d <= 3600) checks.push({ id: "duration", label: "Duration", status: "warn", value: `${Math.round(d / 60)} min`, detail: "Longer than 10 minutes — TikTok only accepts this length via desktop/web upload." });
  else checks.push({ id: "duration", label: "Duration", status: d > 3600 ? "fail" : "warn", value: d ? `${Math.round(d / 60)} min` : "unknown", detail: d > 3600 ? "Longer than TikTok's 60-minute maximum." : "Duration could not be determined." });

  // Fast start
  if (input.isFaststart === true) checks.push({ id: "faststart", label: "Fast start", status: "pass", value: "moov first", detail: "Playback can start before the whole file downloads." });
  else if (input.isFaststart === false) checks.push({ id: "faststart", label: "Fast start", status: "warn", value: "moov at end", detail: "Metadata is at the end of the file. Every FRENZY profile fixes this." });

  // Rotation
  if (m.rotation) checks.push({ id: "rotation", label: "Rotation flag", status: "info", value: `${m.rotation}°`, detail: "Video relies on a rotation flag. Encoding profiles bake the rotation into the pixels." });

  const weights: Record<CheckStatus, number | null> = { pass: 1, warn: 0.5, fail: 0, info: null };
  const scored = checks.map((c) => weights[c.status]).filter((v): v is number => v !== null);
  const score = scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 100) : 0;
  const grade = score >= 90 ? "Excellent" : score >= 75 ? "Good" : score >= 50 ? "Needs work" : "Poor";

  const ready = checks.find((c) => c.id === "aspect")?.status === "pass" && shortSide >= 1080 && (vc === "h264" || vc === "hevc") && is420;
  const recommendedProfile: ProfileKey = ready ? "quality-preservation" : fps > 31 || vbr > 12_000_000 ? "high-quality" : "tiktok-standard";
  const issues = checks.filter((c) => c.status === "warn" || c.status === "fail").length;
  const summary =
    issues === 0
      ? "This video already meets TikTok's recommendations. Quality Preservation will keep it pristine."
      : `${issues} item${issues === 1 ? "" : "s"} to improve for TikTok. Recommended profile: ${recommendedProfile.replace(/-/g, " ")}.`;

  return { version: 1, score, grade, summary, recommendedProfile, checks };
}
