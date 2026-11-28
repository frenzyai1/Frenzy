"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Ban, Clock, Download, Gauge, Hourglass, Layers, RefreshCcw, SplitSquareHorizontal, Trash2 } from "lucide-react";
import type { JobDTO } from "@/lib/serializers";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { JobStatusBadge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Alert } from "@/components/ui/alert";
import { ComparePlayer } from "@/components/video/compare-player";
import { MetadataDiff, MetadataTable } from "@/components/video/metadata-table";
import { ScoreRing } from "@/components/video/analysis-report";
import { formatBytes, formatDate } from "@/lib/utils";

const STAGES: Record<string, string> = {
  downloading: "Fetching your original from storage",
  encoding: "Encoding with FFmpeg",
  verifying: "Verifying the optimized file with FFprobe",
  uploading: "Saving the result to secure storage",
  canceling: "Stopping…",
  "retry-scheduled": "A temporary problem occurred — retrying automatically",
  "waiting-for-queue": "Waiting for the processing queue to come back",
  requeued: "Re-queued after a worker interruption",
};

function settingSummary(s: Record<string, unknown>) {
  const parts = [
    s.mode === "auto" ? "Stream copy when compatible" : null,
    `${String(s.videoCodec).toUpperCase()} · CRF ${s.crf} · ${s.preset}`,
    s.width ? `${s.width}×${s.height} (${s.fit})` : "Source size",
    s.maxFps ? `≤ ${s.maxFps} fps` : "Source fps",
    s.maxBitrateKbps ? `cap ${(Number(s.maxBitrateKbps) / 1000).toFixed(1)} Mbps` : "no bitrate cap",
    `AAC ${s.audioBitrateKbps}k @ ${Number(s.audioSampleRate) / 1000} kHz`,
    s.normalizeAudio ? "Loudness −14 LUFS" : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

export function JobView({ initial }: { initial: JobDTO }) {
  const router = useRouter();
  const [job, setJob] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = job.status === "QUEUED" || job.status === "PROCESSING";

  const load = useCallback(async () => {
    const res = await fetch(`/api/jobs/${job.id}`, { cache: "no-store" }).catch(() => null);
    if (res?.ok) setJob((await res.json()).job);
  }, [job.id]);

  useEffect(() => {
    if (!active) return;
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [active, load]);

  async function action(name: "cancel" | "retry" | "delete") {
    setBusy(name);
    setError(null);
    const res = await fetch(name === "delete" ? `/api/jobs/${job.id}` : `/api/jobs/${job.id}/${name}`, { method: name === "delete" ? "DELETE" : "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setError(data?.error?.message ?? "Action failed");
    if (name === "delete") return router.push("/dashboard/history");
    await load();
  }

  const stageText = job.stage ? STAGES[job.stage] : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <Link href="/dashboard/history" className="inline-flex items-center gap-1.5 text-sm text-silver-dim hover:text-silver-bright">
            <ArrowLeft className="size-4" /> History
          </Link>
          <h1 className="mt-2 break-all font-display text-2xl font-bold text-silver-bright">{job.input.filename}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-silver-dim">
            <JobStatusBadge status={job.status} />
            <span>{job.profileName}</span>
            <span className="text-silver-mute">·</span>
            <span>{formatDate(job.createdAt)}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {job.downloadUrl && (
            <a href={job.downloadUrl} data-testid="download-button" className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-volt px-6 font-medium text-white shadow-[0_8px_30px_-8px_rgba(31,139,255,0.7)] transition-all hover:bg-volt-bright active:scale-[0.98]">
              <Download className="size-4" /> Download
            </a>
          )}
          {active && (
            <Button variant="secondary" size="lg" onClick={() => action("cancel")} loading={busy === "cancel"} disabled={job.stage === "canceling"}>
              <Ban className="size-4" /> Cancel
            </Button>
          )}
          {(job.status === "FAILED" || job.status === "CANCELED") && (
            <Button variant="outline" size="lg" onClick={() => action("retry")} loading={busy === "retry"}>
              <RefreshCcw className="size-4" /> Retry
            </Button>
          )}
          {!active && (
            <Button variant="ghost" size="lg" onClick={() => confirm("Delete this job and its optimized file?") && action("delete")} loading={busy === "delete"} aria-label="Delete job">
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {active && (
        <Card data-testid="job-progress">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-silver-mute">{job.status === "QUEUED" ? "In queue" : "Processing"}</p>
              <p className="mt-1 font-display text-4xl font-bold tabular-nums text-silver-bright">{job.status === "QUEUED" ? `#${job.queuePosition ?? "…"}` : `${Math.round(job.progress)}%`}</p>
            </div>
            <p className="max-w-md text-right text-sm text-silver-dim">
              {job.status === "QUEUED"
                ? (stageText ?? "Your job is safely queued. Workers process jobs in order — it will start automatically. You can leave this page.")
                : (stageText ?? "Working…")}
            </p>
          </div>
          <Progress value={job.status === "QUEUED" ? 0 : job.progress} indeterminate={job.status === "QUEUED"} className="mt-5 h-2.5" />
          {job.errorMessage && job.stage === "retry-scheduled" && <p className="mt-3 text-xs text-warning">Last attempt: {job.errorMessage}</p>}
        </Card>
      )}

      {job.status === "FAILED" && (
        <Alert tone="danger" title="Optimization failed">
          {job.errorMessage ?? "An unknown error occurred."} You can retry for free — or try a different profile.
        </Alert>
      )}
      {job.status === "CANCELED" && <Alert tone="warning" title="Canceled">This job was canceled. Retry it whenever you like.</Alert>}

      {job.status === "COMPLETED" && job.output?.streamUrl && job.input.streamUrl && (
        <Card>
          <CardHeader title="Before / after" description="Synchronized playback of your original and the optimized result" icon={<SplitSquareHorizontal className="size-4" />} />
          <div className="mx-auto max-w-2xl">
            <ComparePlayer beforeUrl={job.input.streamUrl} afterUrl={job.output.streamUrl} beforePoster={job.input.thumbnailUrl} afterPoster={job.output.thumbnailUrl} />
          </div>
        </Card>
      )}
      {job.status === "COMPLETED" && (!job.output || job.output.status !== "READY") && (
        <Alert tone="info" title="File no longer stored">This result was removed by the retention policy or deleted. Run the optimization again any time.</Alert>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader title={job.output?.metadata ? "Metadata comparison" : "Original metadata"} description="Inspected with FFprobe" icon={<Layers className="size-4" />} />
          {job.output?.metadata && job.input.metadata ? (
            <MetadataDiff before={job.input.metadata} after={job.output.metadata} beforeSize={job.input.sizeBytes} afterSize={job.output.sizeBytes} />
          ) : job.input.metadata ? (
            <MetadataTable metadata={job.input.metadata} sizeBytes={job.input.sizeBytes} />
          ) : (
            <p className="text-sm text-silver-dim">The original is no longer stored.</p>
          )}
        </Card>
        <div className="space-y-6">
          {(job.input.analysis || job.output?.analysis) && (
            <Card>
              <CardHeader title="TikTok readiness" icon={<Gauge className="size-4" />} />
              <div className="flex items-center justify-around gap-4">
                {job.input.analysis && (
                  <div className="text-center">
                    <ScoreRing score={job.input.analysis.score} />
                    <p className="mt-2 text-xs uppercase tracking-wider text-silver-mute">Original</p>
                  </div>
                )}
                {job.output?.analysis && (
                  <div className="text-center">
                    <ScoreRing score={job.output.analysis.score} />
                    <p className="mt-2 text-xs uppercase tracking-wider text-volt-bright">Optimized</p>
                  </div>
                )}
              </div>
            </Card>
          )}
          <Card>
            <CardHeader title="Job details" icon={<Clock className="size-4" />} />
            <dl className="space-y-2.5 text-sm">
              {[
                ["Profile", job.profileName],
                ["Settings", settingSummary(job.settings as Record<string, unknown>)],
                ["Queued", formatDate(job.queuedAt)],
                ["Started", formatDate(job.startedAt)],
                ["Finished", formatDate(job.completedAt)],
                ["Processing time", job.processingMs ? `${(job.processingMs / 1000).toFixed(1)}s` : "—"],
                ["Attempts", String(job.attempts || (active ? 0 : 1))],
                ["Output size", job.output ? formatBytes(job.output.sizeBytes) : "—"],
                ["Kept until", job.output?.expiresAt ? formatDate(job.output.expiresAt) : job.output ? "Until you delete it" : "—"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-line/60 pb-2.5 last:border-0">
                  <dt className="shrink-0 text-silver-dim">{k}</dt>
                  <dd className="text-right text-silver-bright">{v}</dd>
                </div>
              ))}
            </dl>
            {job.stage === "completed-stream-copy" && (
              <p className="mt-4 flex gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-xs text-silver">
                <Hourglass className="size-4 shrink-0 text-success" /> Your source was already TikTok-compatible, so the streams were copied bit-for-bit — zero quality loss.
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
