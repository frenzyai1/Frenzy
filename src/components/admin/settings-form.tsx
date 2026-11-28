"use client";

import { useState } from "react";
import type { PlatformSettings } from "@/lib/settings";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

type NumKey = { [K in keyof PlatformSettings]: PlatformSettings[K] extends number ? K : never }[keyof PlatformSettings];

const GROUPS: { title: string; description: string; fields: { key: NumKey; label: string; unit: string }[] }[] = [
  {
    title: "Upload safeguards",
    description: "Protect storage bandwidth and block automated abuse. Identical for every account.",
    fields: [
      { key: "maxUploadMb", label: "Max file size", unit: "MB (≤ 1024)" },
      { key: "maxConcurrentUploadsPerUser", label: "Simultaneous uploads per account", unit: "uploads" },
      { key: "uploadRateLimitPerMinute", label: "New uploads per account per minute", unit: "per min" },
    ],
  },
  {
    title: "Processing safeguards",
    description: "Protect FFmpeg workers from resource exhaustion. These cap concurrency — never total usage.",
    fields: [
      { key: "maxActiveJobsPerUser", label: "Queued/processing jobs per account at once", unit: "jobs" },
      { key: "maxVideoDurationSec", label: "Max input duration", unit: "seconds" },
      { key: "maxInputDimension", label: "Max input width/height", unit: "pixels" },
      { key: "apiRateLimitPerMinute", label: "API requests per account per minute", unit: "per min" },
    ],
  },
  {
    title: "Retention",
    description: "Automatic deletion keeps storage costs predictable. 0 = keep until the user deletes it.",
    fields: [
      { key: "originalRetentionDays", label: "Keep original uploads for", unit: "days" },
      { key: "processedRetentionDays", label: "Keep optimized outputs for", unit: "days" },
    ],
  },
];

export function SettingsForm({ initial, descriptions }: { initial: PlatformSettings; descriptions: Record<string, string> }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  async function save(patch: Partial<PlatformSettings>) {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/admin/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "danger", text: data?.error?.message ?? "Save failed" });
    setV(data.settings);
    setMsg({ tone: "success", text: "Settings saved and applied." });
  }

  return (
    <div className="space-y-6">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Card className={cn(v.maintenanceMode && "border-warning/50")}>
        <CardHeader title="Maintenance mode" description="Temporarily pause new uploads and new jobs. Jobs already queued keep processing." />
        <div className="space-y-4">
          <label className="flex items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={v.maintenanceMode}
              data-testid="maintenance-toggle"
              onClick={() => setV({ ...v, maintenanceMode: !v.maintenanceMode })}
              className={cn("relative h-7 w-12 rounded-full border transition-colors", v.maintenanceMode ? "border-warning bg-warning/30" : "border-line-bright bg-night")}
            >
              <span className={cn("absolute top-0.5 size-5.5 rounded-full transition-all", v.maintenanceMode ? "left-[22px] bg-warning" : "left-0.5 bg-silver-dim")} />
            </button>
            <span className="text-sm font-medium text-silver-bright">{v.maintenanceMode ? "Maintenance mode is ON" : "Maintenance mode is off"}</span>
          </label>
          <Field label="Message shown to users" htmlFor="m-msg">
            <Input id="m-msg" value={v.maintenanceMessage} maxLength={500} placeholder="e.g. Upgrading workers — back in 10 minutes." onChange={(e) => setV({ ...v, maintenanceMessage: e.target.value })} />
          </Field>
          <Field label="Announcement banner (optional, shown on dashboard & status page)" htmlFor="m-ann">
            <Input id="m-ann" value={v.announcement} maxLength={500} onChange={(e) => setV({ ...v, announcement: e.target.value })} />
          </Field>
          <Button loading={busy} onClick={() => save({ maintenanceMode: v.maintenanceMode, maintenanceMessage: v.maintenanceMessage, announcement: v.announcement })} data-testid="save-maintenance">
            Save maintenance & announcement
          </Button>
        </div>
      </Card>

      {GROUPS.map((g) => (
        <Card key={g.title}>
          <CardHeader title={g.title} description={g.description} />
          <div className="grid gap-4 sm:grid-cols-2">
            {g.fields.map((f) => (
              <Field key={f.key} label={`${f.label} (${f.unit})`} htmlFor={`s-${f.key}`} hint={descriptions[f.key]}>
                <Input id={`s-${f.key}`} type="number" value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: Number(e.target.value) })} />
              </Field>
            ))}
          </div>
          <Button className="mt-5" variant="secondary" loading={busy} onClick={() => save(Object.fromEntries(g.fields.map((f) => [f.key, v[f.key]])))}>
            Save {g.title.toLowerCase()}
          </Button>
        </Card>
      ))}
    </div>
  );
}
