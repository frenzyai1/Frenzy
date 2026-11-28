"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudUpload, Film, Loader2, Play, Trash2, Wand2, X } from "lucide-react";
import type { AssetDTO } from "@/lib/serializers";
import type { BuiltInProfile, ProfileKey } from "@/lib/video/profiles";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { AssetStatusBadge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/ui/empty-state";
import { AnalysisReportView } from "@/components/video/analysis-report";
import { MetadataTable } from "@/components/video/metadata-table";
import { CustomSettingsForm, ProfilePicker, type CustomForm } from "@/components/video/profile-picker";
import { cn, formatBytes, timeAgo } from "@/lib/utils";

type UploadItem = {
  localId: string;
  file: File;
  assetId?: string;
  progress: number;
  state: "waiting" | "uploading" | "finalizing" | "error";
  error?: string;
  xhr?: XMLHttpRequest;
};

const EXT_TYPES: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime" };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? `Request failed (${res.status})`);
  return data as T;
}

export function Optimizer({
  profiles,
  maxUploadBytes,
  maxConcurrentUploads,
  defaultProfile,
  initialAssets,
}: {
  profiles: BuiltInProfile[];
  maxUploadBytes: number;
  maxConcurrentUploads: number;
  defaultProfile: ProfileKey | null;
  initialAssets: AssetDTO[];
}) {
  const router = useRouter();
  const [assets, setAssets] = useState<AssetDTO[]>(initialAssets);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialAssets.find((a) => a.status === "READY")?.id ?? null);
  const [dragging, setDragging] = useState(false);
  const [profileKey, setProfileKey] = useState<ProfileKey>(defaultProfile ?? "tiktok-standard");
  const [userPickedProfile, setUserPickedProfile] = useState(!!defaultProfile);
  const customDefaults = profiles.find((p) => p.key === "custom")!.settings;
  const [custom, setCustom] = useState<CustomForm>(() => {
    const { mode: _m, ...rest } = customDefaults;
    return rest as CustomForm;
  });
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const waitingUploads = useRef<UploadItem[]>([]);
  const activeUploads = useRef(0);
  const panelRef = useRef<HTMLDivElement>(null);

  const selected = assets.find((a) => a.id === selectedId) ?? null;

  const refresh = useCallback(async () => {
    const data = await api<{ assets: AssetDTO[] }>("/api/assets?limit=50").catch(() => null);
    if (data) setAssets(data.assets);
  }, []);

  const needsPolling = useMemo(() => assets.some((a) => a.status === "UPLOADED" || a.status === "ANALYZING"), [assets]);
  useEffect(() => {
    if (!needsPolling) return;
    const t = setInterval(refresh, 1500);
    return () => clearInterval(t);
  }, [needsPolling, refresh]);

  // Until the user picks a profile, follow the analyzer's recommendation for the selected video.
  const effectiveProfile: ProfileKey = userPickedProfile ? profileKey : (selected?.analysis?.recommendedProfile ?? profileKey);

  const patch = (localId: string, p: Partial<UploadItem>) => setUploads((u) => u.map((x) => (x.localId === localId ? { ...x, ...p } : x)));

  async function startUpload(item: UploadItem) {
    patch(item.localId, { state: "uploading", progress: 0 });
    const ext = item.file.name.split(".").pop()?.toLowerCase() ?? "";
    try {
      const { assetId, upload } = await api<{ assetId: string; upload: { url: string; headers: Record<string, string> } }>("/api/uploads", {
        method: "POST",
        body: JSON.stringify({ filename: item.file.name, size: item.file.size, contentType: EXT_TYPES[ext] ?? item.file.type }),
      });
      patch(item.localId, { assetId });
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        patch(item.localId, { xhr });
        xhr.open("PUT", upload.url);
        for (const [k, v] of Object.entries(upload.headers)) xhr.setRequestHeader(k, v);
        xhr.upload.onprogress = (e) => e.lengthComputable && patch(item.localId, { progress: (e.loaded / e.total) * 100 });
        xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Storage rejected the upload (${xhr.status})`)));
        xhr.onerror = () => reject(new Error("Network error during upload"));
        xhr.onabort = () => reject(new Error("Upload canceled"));
        xhr.send(item.file);
      }).catch(async (err) => {
        await api(`/api/uploads/${assetId}/fail`, { method: "POST", body: JSON.stringify({ reason: (err as Error).message }) }).catch(() => undefined);
        throw err;
      });
      patch(item.localId, { state: "finalizing", progress: 100 });
      await api(`/api/uploads/${assetId}/complete`, { method: "POST", body: "{}" });
      setUploads((u) => u.filter((x) => x.localId !== item.localId));
      await refresh();
      setSelectedId(assetId);
    } catch (err) {
      patch(item.localId, { state: "error", error: (err as Error).message });
    }
  }

  // Upload scheduler: at most `maxConcurrentUploads` run at once; the rest wait their turn.
  function pump() {
    while (activeUploads.current < maxConcurrentUploads) {
      const next = waitingUploads.current.shift();
      if (!next) break;
      activeUploads.current++;
      void startUpload(next).finally(() => {
        activeUploads.current--;
        pump();
      });
    }
  }

  function addFiles(files: FileList | File[]) {
    setError(null);
    const items: UploadItem[] = [];
    for (const file of Array.from(files)) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (!EXT_TYPES[ext]) {
        items.push({ localId: crypto.randomUUID(), file, progress: 0, state: "error", error: "Only MP4 and MOV files are supported." });
      } else if (file.size > maxUploadBytes) {
        items.push({ localId: crypto.randomUUID(), file, progress: 0, state: "error", error: `File is larger than ${formatBytes(maxUploadBytes, 0)}.` });
      } else {
        items.push({ localId: crypto.randomUUID(), file, progress: 0, state: "waiting" });
      }
    }
    setUploads((u) => [...items, ...u]);
    waitingUploads.current.push(...items.filter((i) => i.state === "waiting"));
    pump();
  }

  async function startJob() {
    if (!selected) return;
    setStarting(true);
    setError(null);
    try {
      const body = { assetId: selected.id, profileKey: effectiveProfile, custom: effectiveProfile === "custom" ? custom : undefined };
      const { job } = await api<{ job: { id: string } }>("/api/jobs", { method: "POST", body: JSON.stringify(body) });
      router.push(`/dashboard/jobs/${job.id}`);
    } catch (err) {
      setError((err as Error).message);
      setStarting(false);
    }
  }

  async function removeAsset(id: string) {
    if (!confirm("Delete this video and every optimized version made from it? This can't be undone.")) return;
    await api(`/api/assets/${id}`, { method: "DELETE" }).catch((e) => setError((e as Error).message));
    if (selectedId === id) setSelectedId(null);
    await refresh();
  }

  function select(id: string) {
    setSelectedId(id);
    setUserPickedProfile(!!defaultProfile);
    if (window.innerWidth < 1280) setTimeout(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      {/* Left: upload + library */}
      <div className="space-y-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          data-testid="dropzone"
          className={cn(
            "group relative cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all duration-300",
            dragging ? "scale-[1.01] border-volt bg-volt/10 shadow-[0_0_60px_-10px_rgba(31,139,255,0.7)]" : "border-line-bright bg-panel hover:border-volt/60 hover:bg-volt/[0.04]",
          )}
        >
          <div className="pointer-events-none absolute inset-x-0 -top-20 mx-auto h-40 w-64 rounded-full bg-volt/20 opacity-0 blur-3xl transition-opacity group-hover:opacity-100" />
          <div className="relative mx-auto grid size-14 place-items-center rounded-2xl border border-volt/40 bg-volt/10 text-volt-bright transition-transform duration-300 group-hover:-translate-y-1">
            <CloudUpload className="size-7" />
          </div>
          <p className="relative mt-4 font-display font-semibold text-silver-bright">Drop videos here or click to browse</p>
          <p className="relative mt-1 text-sm text-silver-dim">MP4 or MOV · up to {formatBytes(maxUploadBytes, 0)} each · as many as you like</p>
          <input
            ref={inputRef}
            type="file"
            accept="video/mp4,video/quicktime,.mp4,.mov,.m4v"
            multiple
            hidden
            data-testid="file-input"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {uploads.length > 0 && (
          <Card className="space-y-3 p-4">
            {uploads.map((u) => (
              <div key={u.localId} className="rounded-xl border border-line bg-night p-3" data-testid="upload-item">
                <div className="flex items-center justify-between gap-3">
                  <p className="truncate text-sm font-medium text-silver-bright">{u.file.name}</p>
                  {u.state === "error" || u.state === "waiting" ? (
                    <button type="button" aria-label="Dismiss" onClick={() => {
                        waitingUploads.current = waitingUploads.current.filter((i) => i.localId !== u.localId);
                        setUploads((x) => x.filter((i) => i.localId !== u.localId));
                      }} className="text-silver-mute hover:text-silver-bright">
                      <X className="size-4" />
                    </button>
                  ) : u.state === "uploading" ? (
                    <button type="button" aria-label="Cancel upload" onClick={() => u.xhr?.abort()} className="text-silver-mute hover:text-danger">
                      <X className="size-4" />
                    </button>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs text-silver-mute">
                  {formatBytes(u.file.size)} ·{" "}
                  {u.state === "waiting" ? "Waiting for a free upload slot…" : u.state === "uploading" ? `Uploading ${Math.round(u.progress)}%` : u.state === "finalizing" ? "Verifying…" : ""}
                </p>
                {u.state === "error" ? <p className="mt-1 text-xs text-danger">{u.error}</p> : <Progress value={u.progress} indeterminate={u.state === "finalizing" || u.state === "waiting"} className="mt-2" />}
              </div>
            ))}
          </Card>
        )}

        <Card className="p-4 sm:p-5">
          <CardHeader title="Your videos" description="Select a video to analyze and optimize" icon={<Film className="size-4" />} />
          {assets.length === 0 ? (
            <EmptyState icon={<Film className="size-5" />} title="No uploads yet" description="Your uploaded originals appear here." />
          ) : (
            <ul className="-mx-1 space-y-1" data-testid="asset-list">
              {assets.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => select(a.id)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl border px-2 py-2 text-left transition-all",
                      a.id === selectedId ? "border-volt/60 bg-volt/10" : "border-transparent hover:border-line hover:bg-white/[0.02]",
                    )}
                  >
                    <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-line bg-panel-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {a.thumbnailUrl ? <img src={a.thumbnailUrl} alt="" className="size-full object-cover" /> : <div className="grid size-full place-items-center text-silver-mute">{a.status === "ANALYZING" || a.status === "UPLOADED" ? <Loader2 className="size-4 animate-spin" /> : <Film className="size-4" />}</div>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-silver-bright">{a.filename}</p>
                      <p className="mt-0.5 truncate text-xs text-silver-mute">
                        {formatBytes(a.sizeBytes)} · {timeAgo(a.createdAt)}
                        {a.analysis ? ` · score ${a.analysis.score}` : ""}
                      </p>
                    </div>
                    <AssetStatusBadge status={a.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Right: selected video */}
      <div ref={panelRef} className="scroll-mt-28 space-y-6">
        {!selected ? (
          <Card className="grid min-h-[420px] place-items-center">
            <EmptyState icon={<Wand2 className="size-5" />} title="Select or upload a video" description="We'll inspect it with FFprobe, score it for TikTok and recommend the best profile." />
          </Card>
        ) : selected.status === "UPLOADED" || selected.status === "ANALYZING" ? (
          <Card className="grid min-h-[420px] place-items-center text-center">
            <div>
              <Loader2 className="mx-auto size-8 animate-spin text-volt-bright" />
              <p className="mt-4 font-display font-semibold text-silver-bright">Analyzing {selected.filename}</p>
              <p className="mt-1 text-sm text-silver-dim">Validating the file and inspecting every stream with FFprobe…</p>
            </div>
          </Card>
        ) : selected.status !== "READY" ? (
          <Card>
            <Alert tone="danger" title={selected.status === "REJECTED" ? "This file was rejected" : "Upload failed"}>
              {selected.failureReason ?? "The file could not be processed."}
            </Alert>
            <Button variant="danger" size="sm" className="mt-4" onClick={() => removeAsset(selected.id)}>
              <Trash2 className="size-4" /> Remove
            </Button>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader
                title={<span className="break-all">{selected.filename}</span>}
                description={`Uploaded ${timeAgo(selected.createdAt)}${selected.expiresAt ? ` · kept until ${new Date(selected.expiresAt).toLocaleDateString()}` : ""}`}
                icon={<Play className="size-4" />}
                action={
                  <Button variant="ghost" size="sm" onClick={() => removeAsset(selected.id)} aria-label="Delete video">
                    <Trash2 className="size-4" />
                  </Button>
                }
              />
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
                <div className="mx-auto w-full max-w-[260px] overflow-hidden rounded-xl border border-line bg-black">
                  <video key={selected.id} src={selected.streamUrl ?? undefined} poster={selected.thumbnailUrl ?? undefined} controls playsInline preload="metadata" className="aspect-[9/16] w-full bg-black object-contain" data-testid="preview-video" />
                </div>
                <div className="min-w-0 space-y-5">
                  {selected.analysis && <AnalysisReportView report={selected.analysis} compact />}
                  {selected.metadata && <MetadataTable metadata={selected.metadata} sizeBytes={selected.sizeBytes} dense />}
                </div>
              </div>
            </Card>

            {selected.analysis && (
              <Card>
                <CardHeader title="TikTok analyzer" description="Every check performed on your video" />
                <AnalysisReportView report={selected.analysis} />
              </Card>
            )}

            <Card>
              <CardHeader title="Choose an optimization profile" description="All profiles are free and available to everyone." icon={<Wand2 className="size-4" />} />
              <ProfilePicker
                profiles={profiles}
                value={effectiveProfile}
                recommended={selected.analysis?.recommendedProfile}
                onChange={(k) => {
                  setProfileKey(k);
                  setUserPickedProfile(true);
                }}
              />
              {effectiveProfile === "custom" && (
                <div className="mt-4">
                  <CustomSettingsForm value={custom} onChange={setCustom} />
                </div>
              )}
              {error && (
                <Alert tone="danger" className="mt-4">
                  {error}
                </Alert>
              )}
              <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-silver-mute">No credits are used. Run as many optimizations as you want.</p>
                <Button size="lg" onClick={startJob} loading={starting} data-testid="start-job">
                  <Wand2 className="size-4" /> Start optimization
                </Button>
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
