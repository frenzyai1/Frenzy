import { describe, expect, it } from "vitest";
import { BUILT_IN_PROFILES, customSettingsSchema, encodeSettingsSchema, resolveSettings } from "@/lib/video/profiles";
import { DEFAULT_SETTINGS, HARD_MAX_UPLOAD_BYTES, maxUploadBytes, platformSettingsSchema } from "@/lib/settings";

describe("processing profiles", () => {
  it("ships the four required profiles, all valid", () => {
    expect(BUILT_IN_PROFILES.map((p) => p.key)).toEqual(["quality-preservation", "tiktok-standard", "high-quality", "custom"]);
    for (const p of BUILT_IN_PROFILES) expect(() => encodeSettingsSchema.parse(p.settings)).not.toThrow();
  });

  it("TikTok Standard targets 1080x1920 @ <=30fps H.264", () => {
    const s = resolveSettings("tiktok-standard");
    expect([s.width, s.height, s.maxFps, s.videoCodec]).toEqual([1080, 1920, 30, "h264"]);
  });

  it("Quality Preservation keeps source size and may stream-copy", () => {
    const s = resolveSettings("quality-preservation");
    expect(s.mode).toBe("auto");
    expect(s.width).toBeNull();
    expect(s.allowUpscale).toBe(false);
  });

  it("merges validated custom settings and forces encode mode", () => {
    const custom = customSettingsSchema.parse({ crf: 22, preset: "fast", width: 720, height: 1280, maxFps: 30 });
    const s = resolveSettings("custom", custom);
    expect(s).toMatchObject({ mode: "encode", crf: 22, preset: "fast", width: 720, height: 1280, maxFps: 30 });
  });

  it("rejects unsafe custom values", () => {
    expect(customSettingsSchema.safeParse({ crf: 99 }).success).toBe(false);
    expect(customSettingsSchema.safeParse({ width: 721, height: 1280 }).success).toBe(false);
    expect(customSettingsSchema.safeParse({ width: 720 }).success).toBe(false);
    expect(customSettingsSchema.safeParse({ preset: "placebo" }).success).toBe(false);
    expect(customSettingsSchema.safeParse({ maxBitrateKbps: 10 }).success).toBe(false);
  });

  it("ignores custom overrides for built-in profiles", () => {
    expect(resolveSettings("tiktok-standard", { crf: 30 }).crf).toBe(20);
  });

  it("throws on unknown profiles", () => {
    expect(() => resolveSettings("premium-plus")).toThrow();
  });
});

describe("platform settings", () => {
  it("defaults are valid and allow 1 GB uploads", () => {
    expect(platformSettingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(maxUploadBytes(DEFAULT_SETTINGS)).toBe(HARD_MAX_UPLOAD_BYTES);
  });

  it("never allows uploads above the 1 GiB hard ceiling", () => {
    expect(platformSettingsSchema.safeParse({ ...DEFAULT_SETTINGS, maxUploadMb: 4096 }).success).toBe(false);
  });

  it("contains no credit, plan or subscription settings", () => {
    const keys = Object.keys(DEFAULT_SETTINGS).join(" ").toLowerCase();
    for (const banned of ["credit", "plan", "subscription", "premium", "price", "payment", "quota"]) {
      expect(keys).not.toContain(banned);
    }
  });
});
