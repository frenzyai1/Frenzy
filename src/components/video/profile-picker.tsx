"use client";

import { Check, Film, Gem, ShieldCheck, SlidersHorizontal } from "lucide-react";
import type { BuiltInProfile, CustomSettingsInput, ProfileKey } from "@/lib/video/profiles";
import { PRESETS } from "@/lib/video/profiles";
import { Field, Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const ICONS: Record<ProfileKey, typeof Film> = {
  "quality-preservation": ShieldCheck,
  "tiktok-standard": Film,
  "high-quality": Gem,
  custom: SlidersHorizontal,
};

export function ProfilePicker({ profiles, value, onChange, recommended }: { profiles: BuiltInProfile[]; value: ProfileKey; onChange: (k: ProfileKey) => void; recommended?: ProfileKey }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Optimization profile">
      {profiles.map((p) => {
        const Icon = ICONS[p.key];
        const active = p.key === value;
        return (
          <button
            key={p.key}
            type="button"
            role="radio"
            aria-checked={active}
            data-testid={`profile-${p.key}`}
            onClick={() => onChange(p.key)}
            className={cn(
              "relative rounded-xl border p-4 text-left transition-all duration-200",
              active ? "border-volt bg-volt/10 shadow-[0_0_0_1px_rgba(31,139,255,0.5),0_12px_40px_-20px_rgba(31,139,255,0.8)]" : "border-line bg-night hover:border-line-bright",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className={cn("grid size-8 place-items-center rounded-lg border", active ? "border-volt/50 bg-volt/20 text-volt-bright" : "border-line-bright text-silver-dim")}>
                <Icon className="size-4" />
              </div>
              {active ? (
                <span className="grid size-5 place-items-center rounded-full bg-volt text-white">
                  <Check className="size-3" />
                </span>
              ) : recommended === p.key ? (
                <span className="rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-success">Recommended</span>
              ) : null}
            </div>
            <p className="mt-3 font-display text-sm font-semibold text-silver-bright">{p.name}</p>
            <p className="mt-0.5 text-xs text-volt-bright">{p.tagline}</p>
            <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-silver-dim">{p.description}</p>
          </button>
        );
      })}
    </div>
  );
}

const RESOLUTIONS = [
  { v: "source", label: "Keep source size" },
  { v: "1080x1920", label: "1080×1920 (TikTok 9:16)" },
  { v: "720x1280", label: "720×1280 (9:16)" },
  { v: "1440x2560", label: "1440×2560 (9:16 QHD)" },
  { v: "2160x3840", label: "2160×3840 (9:16 4K)" },
  { v: "1080x1350", label: "1080×1350 (4:5)" },
  { v: "1080x1080", label: "1080×1080 (1:1)" },
  { v: "1920x1080", label: "1920×1080 (16:9)" },
  { v: "custom", label: "Custom…" },
];

export type CustomForm = Required<Omit<CustomSettingsInput, "width" | "height">> & { width: number | null; height: number | null };

export function CustomSettingsForm({ value, onChange }: { value: CustomForm; onChange: (v: CustomForm) => void }) {
  const set = <K extends keyof CustomForm>(k: K, v: CustomForm[K]) => onChange({ ...value, [k]: v });
  const resKey = value.width === null ? "source" : RESOLUTIONS.find((r) => r.v === `${value.width}x${value.height}`)?.v ?? "custom";
  return (
    <div className="grid gap-4 rounded-xl border border-line bg-night p-4 sm:grid-cols-2" data-testid="custom-settings">
      <Field label="Video codec" htmlFor="c-codec">
        <Select id="c-codec" value={value.videoCodec} onChange={(e) => set("videoCodec", e.target.value as CustomForm["videoCodec"])}>
          <option value="h264">H.264 (most compatible)</option>
          <option value="hevc">H.265 / HEVC (smaller files)</option>
        </Select>
      </Field>
      <Field label="Resolution" htmlFor="c-res">
        <Select
          id="c-res"
          value={resKey}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "source") onChange({ ...value, width: null, height: null });
            else if (v === "custom") onChange({ ...value, width: value.width ?? 1080, height: value.height ?? 1920 });
            else {
              const [w, h] = v.split("x").map(Number);
              onChange({ ...value, width: w!, height: h! });
            }
          }}
        >
          {RESOLUTIONS.map((r) => (
            <option key={r.v} value={r.v}>
              {r.label}
            </option>
          ))}
        </Select>
      </Field>
      {resKey === "custom" && (
        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <Field label="Width (even, 144–3840)" htmlFor="c-w">
            <Input id="c-w" type="number" min={144} max={3840} step={2} value={value.width ?? ""} onChange={(e) => set("width", Number(e.target.value) || null)} />
          </Field>
          <Field label="Height (even, 144–3840)" htmlFor="c-h">
            <Input id="c-h" type="number" min={144} max={3840} step={2} value={value.height ?? ""} onChange={(e) => set("height", Number(e.target.value) || null)} />
          </Field>
        </div>
      )}
      <Field label="Fit" htmlFor="c-fit" hint="Contain adds bars, cover fills and crops.">
        <Select id="c-fit" value={value.fit} onChange={(e) => set("fit", e.target.value as CustomForm["fit"])} disabled={value.width === null}>
          <option value="contain">Contain (letterbox)</option>
          <option value="cover">Cover (fill & crop)</option>
          <option value="keep">Keep aspect (no bars)</option>
        </Select>
      </Field>
      <Field label="Max frame rate" htmlFor="c-fps">
        <Select id="c-fps" value={String(value.maxFps ?? "")} onChange={(e) => set("maxFps", e.target.value ? Number(e.target.value) : null)}>
          <option value="60">Keep source (up to 60)</option>
          <option value="50">50 fps</option>
          <option value="30">30 fps</option>
          <option value="25">25 fps</option>
          <option value="24">24 fps</option>
        </Select>
      </Field>
      <Field label={`Quality (CRF ${value.crf})`} htmlFor="c-crf" hint="Lower = higher quality, bigger file. 17–20 is visually lossless.">
        <input id="c-crf" type="range" min={12} max={30} value={value.crf} onChange={(e) => set("crf", Number(e.target.value))} className="h-11 w-full accent-[#1f8bff]" />
      </Field>
      <Field label="Encoder speed" htmlFor="c-preset" hint="Slower presets compress better.">
        <Select id="c-preset" value={value.preset} onChange={(e) => set("preset", e.target.value as CustomForm["preset"])}>
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Bitrate cap (kbps)" htmlFor="c-br" hint="Leave empty for pure quality-based encoding.">
        <Input id="c-br" type="number" min={500} max={80000} step={500} placeholder="No cap" value={value.maxBitrateKbps ?? ""} onChange={(e) => set("maxBitrateKbps", e.target.value ? Number(e.target.value) : null)} />
      </Field>
      <Field label="Audio" htmlFor="c-ab">
        <div className="grid grid-cols-2 gap-2">
          <Select id="c-ab" value={value.audioBitrateKbps} onChange={(e) => set("audioBitrateKbps", Number(e.target.value))}>
            {[96, 128, 160, 192, 256, 320].map((b) => (
              <option key={b} value={b}>
                AAC {b}k
              </option>
            ))}
          </Select>
          <Select aria-label="Sample rate" value={value.audioSampleRate} onChange={(e) => set("audioSampleRate", Number(e.target.value) as 44100 | 48000)}>
            <option value={44100}>44.1 kHz</option>
            <option value={48000}>48 kHz</option>
          </Select>
        </div>
      </Field>
      <label className="flex items-center gap-3 text-sm text-silver sm:col-span-2">
        <input type="checkbox" checked={value.allowUpscale} onChange={(e) => set("allowUpscale", e.target.checked)} className="size-4 accent-[#1f8bff]" />
        Allow upscaling smaller sources to the target size
      </label>
      <label className="flex items-center gap-3 text-sm text-silver sm:col-span-2">
        <input type="checkbox" checked={value.normalizeAudio} onChange={(e) => set("normalizeAudio", e.target.checked)} className="size-4 accent-[#1f8bff]" />
        Normalize loudness to −14 LUFS (consistent volume on TikTok)
      </label>
    </div>
  );
}
