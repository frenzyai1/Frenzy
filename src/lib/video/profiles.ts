import { z } from "zod";

export const PRESETS = ["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow", "slower", "veryslow"] as const;

/** Resolved encoder settings. Every job stores a snapshot of these. */
export const encodeSettingsSchema = z.object({
  /** "auto" = stream-copy when the source is already TikTok compatible, otherwise encode. */
  mode: z.enum(["auto", "encode"]),
  videoCodec: z.enum(["h264", "hevc"]),
  crf: z.number().int().min(10).max(35),
  preset: z.enum(PRESETS),
  /** Peak bitrate cap (VBV). null = uncapped (pure CRF). */
  maxBitrateKbps: z.number().int().min(500).max(80_000).nullable(),
  /** Output frame size. null = keep source size. */
  width: z.number().int().min(144).max(3840).nullable(),
  height: z.number().int().min(144).max(3840).nullable(),
  /** contain = letterbox/pillarbox to exact size, cover = fill and crop, keep = preserve aspect within bounds. */
  fit: z.enum(["contain", "cover", "keep"]),
  allowUpscale: z.boolean(),
  /** Frame rate ceiling. null = keep source frame rate (capped at 60 for TikTok). */
  maxFps: z.number().int().min(15).max(60).nullable(),
  audioBitrateKbps: z.number().int().min(64).max(320),
  audioSampleRate: z.union([z.literal(44100), z.literal(48000)]),
  normalizeAudio: z.boolean(),
});

export type EncodeSettings = z.infer<typeof encodeSettingsSchema>;

export type ProfileKey = "quality-preservation" | "tiktok-standard" | "high-quality" | "custom";

export interface BuiltInProfile {
  key: ProfileKey;
  name: string;
  tagline: string;
  description: string;
  settings: EncodeSettings;
  sortOrder: number;
}

export const BUILT_IN_PROFILES: BuiltInProfile[] = [
  {
    key: "quality-preservation",
    name: "Quality Preservation",
    tagline: "Keep every pixel",
    description:
      "Keeps source resolution and frame rate. Copies streams untouched when they are already TikTok-compatible (H.264/H.265 + AAC) and only re-encodes at near-lossless settings when required. Always moves metadata to the front of the file for instant playback.",
    sortOrder: 1,
    settings: {
      mode: "auto",
      videoCodec: "h264",
      crf: 16,
      preset: "slow",
      maxBitrateKbps: null,
      width: null,
      height: null,
      fit: "keep",
      allowUpscale: false,
      maxFps: 60,
      audioBitrateKbps: 256,
      audioSampleRate: 48000,
      normalizeAudio: false,
    },
  },
  {
    key: "tiktok-standard",
    name: "TikTok Standard",
    tagline: "1080×1920 · 30 fps · H.264",
    description:
      "TikTok's recommended vertical format: 1080×1920, up to 30 fps, H.264 High profile with a capped bitrate and AAC audio. Landscape or square sources are letterboxed onto a 9:16 canvas.",
    sortOrder: 2,
    settings: {
      mode: "encode",
      videoCodec: "h264",
      crf: 20,
      preset: "medium",
      maxBitrateKbps: 8000,
      width: 1080,
      height: 1920,
      fit: "contain",
      allowUpscale: true,
      maxFps: 30,
      audioBitrateKbps: 128,
      audioSampleRate: 44100,
      normalizeAudio: false,
    },
  },
  {
    key: "high-quality",
    name: "High Quality",
    tagline: "1080×1920 · up to 60 fps · CRF 17",
    description:
      "Maximum visual fidelity for TikTok: 1080×1920, keeps up to 60 fps, low CRF with a slow preset and a generous bitrate ceiling so detail and gradients survive TikTok's own re-compression.",
    sortOrder: 3,
    settings: {
      mode: "encode",
      videoCodec: "h264",
      crf: 17,
      preset: "slow",
      maxBitrateKbps: 16000,
      width: 1080,
      height: 1920,
      fit: "contain",
      allowUpscale: true,
      maxFps: 60,
      audioBitrateKbps: 192,
      audioSampleRate: 48000,
      normalizeAudio: false,
    },
  },
  {
    key: "custom",
    name: "Custom",
    tagline: "Your exact settings",
    description:
      "Full control over codec, CRF, preset, resolution, fit mode, frame rate, bitrate cap, audio bitrate and loudness normalization.",
    sortOrder: 4,
    settings: {
      mode: "encode",
      videoCodec: "h264",
      crf: 18,
      preset: "medium",
      maxBitrateKbps: null,
      width: 1080,
      height: 1920,
      fit: "contain",
      allowUpscale: true,
      maxFps: 60,
      audioBitrateKbps: 192,
      audioSampleRate: 48000,
      normalizeAudio: false,
    },
  },
];

export function getBuiltInProfile(key: string): BuiltInProfile | undefined {
  return BUILT_IN_PROFILES.find((p) => p.key === key);
}

/** User-editable custom settings (validated, then merged over the Custom defaults). */
export const customSettingsSchema = encodeSettingsSchema
  .omit({ mode: true })
  .partial()
  .superRefine((v, ctx) => {
    if ((v.width == null) !== (v.height == null)) {
      ctx.addIssue({ code: "custom", message: "Width and height must both be set or both be empty", path: ["width"] });
    }
    if (v.width != null && v.width % 2 !== 0) ctx.addIssue({ code: "custom", message: "Width must be even", path: ["width"] });
    if (v.height != null && v.height % 2 !== 0) ctx.addIssue({ code: "custom", message: "Height must be even", path: ["height"] });
  });

export type CustomSettingsInput = z.infer<typeof customSettingsSchema>;

export function resolveSettings(profileKey: string, custom?: CustomSettingsInput | null): EncodeSettings {
  const profile = getBuiltInProfile(profileKey);
  if (!profile) throw new Error(`Unknown profile: ${profileKey}`);
  if (profile.key !== "custom") return { ...profile.settings };
  const merged = { ...profile.settings, ...(custom ?? {}), mode: "encode" as const };
  return encodeSettingsSchema.parse(merged);
}
