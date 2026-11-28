"use client";

import { useCallback, useEffect, useState } from "react";
import { Cpu, Pause, Play, RefreshCcw } from "lucide-react";
import type { WorkerHeartbeat } from "@/lib/monitoring";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { formatBytes, timeAgo } from "@/lib/utils";

type QueueStats = { waiting: number; active: number; delayed: number; failed: number; completed: number; paused: boolean };
type Snapshot = {
  workers: WorkerHeartbeat[];
  queues: Record<string, QueueStats>;
  capacity: { state: string; workersOnline: number; slots: number; busy: number; waiting: number; estimatedWaitSec: number | null };
  at: string;
};

async function fetchSnapshot(): Promise<Snapshot | null> {
  const res = await fetch("/api/admin/system", { cache: "no-store" }).catch(() => null);
  return res?.ok ? res.json() : null;
}

export function SystemLive() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await fetchSnapshot();
    if (!result) return setError("Could not reach the queue backend (Redis).");
    setError(null);
    setData(result);
  }, []);

  useEffect(() => {
    let alive = true;
    const tick = () =>
      fetchSnapshot().then((result) => {
        if (!alive) return;
        if (!result) return setError("Could not reach the queue backend (Redis).");
        setError(null);
        setData(result);
      });
    void tick();
    const t = setInterval(tick, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  async function post(url: string, body: unknown, key: string) {
    setBusy(key);
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    setBusy(null);
    if (!res.ok) alert((await res.json().catch(() => ({})))?.error?.message ?? "Action failed");
    await load();
  }

  return (
    <div className="space-y-6">
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        <CardHeader
          title="Queue health"
          description={data ? `Live · refreshed ${timeAgo(data.at)}` : "Loading…"}
          action={
            <Button variant="ghost" size="sm" onClick={load} aria-label="Refresh">
              <RefreshCcw className="size-4" />
            </Button>
          }
        />
        <div className="grid gap-3 md:grid-cols-3" data-testid="queue-cards">
          {data &&
            Object.entries(data.queues).map(([name, q]) => (
              <div key={name} className="rounded-xl border border-line bg-night p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display font-semibold capitalize text-silver-bright">{name}</p>
                  {q.paused ? <Badge tone="warning">Paused</Badge> : <Badge tone="success">Running</Badge>}
                </div>
                <dl className="mt-3 grid grid-cols-5 gap-1 text-center">
                  {(["waiting", "active", "delayed", "failed", "completed"] as const).map((k) => (
                    <div key={k}>
                      <dd className="font-display text-lg font-semibold tabular-nums text-silver-bright">{q[k]}</dd>
                      <dt className="text-[10px] uppercase tracking-wider text-silver-mute">{k}</dt>
                    </div>
                  ))}
                </dl>
                {name !== "maintenance" && (
                  <Button
                    className="mt-4 w-full"
                    size="sm"
                    variant={q.paused ? "outline" : "secondary"}
                    loading={busy === name}
                    data-testid={`queue-${name}-toggle`}
                    onClick={() => post(`/api/admin/queues/${name}`, { action: q.paused ? "resume" : "pause" }, name)}
                  >
                    {q.paused ? <Play className="size-4" /> : <Pause className="size-4" />} {q.paused ? "Resume queue" : "Pause queue"}
                  </Button>
                )}
              </div>
            ))}
        </div>
        <p className="mt-3 text-xs text-silver-mute">Pausing a queue stops workers from starting new jobs. Accepted jobs stay queued and users see their status — nothing is dropped.</p>
      </Card>

      <Card>
        <CardHeader title="FFmpeg workers" description={data ? `${data.capacity.workersOnline} online · ${data.capacity.slots} slots · ${data.capacity.busy} busy` : ""} icon={<Cpu className="size-4" />} />
        {data && data.workers.length === 0 ? (
          <Alert tone="warning" title="No workers are sending heartbeats">
            Start one with <code className="rounded bg-black/40 px-1">npm run worker</code> or scale with{" "}
            <code className="rounded bg-black/40 px-1">docker compose up -d --scale worker=4</code>. Queued jobs will start automatically.
          </Alert>
        ) : (
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[860px] text-sm" data-testid="workers-table">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-silver-mute">
                  {["Worker", "Active / slots", "Processed", "Failed", "Avg job", "Load (1m)", "Memory (RSS)", "Free disk", "FFmpeg", "Last heartbeat"].map((h) => (
                    <th key={h} className="px-2 py-3 font-medium first:pl-0">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data?.workers.map((w) => {
                  const loadPct = w.cpuCount ? (w.loadAvg[0]! / w.cpuCount) * 100 : 0;
                  return (
                    <tr key={w.id} className="border-b border-line/60">
                      <td className="py-3 pr-2">
                        <p className="max-w-[200px] truncate font-medium text-silver-bright">{w.id}</p>
                        <p className="text-xs text-silver-mute">up since {timeAgo(w.startedAt)}</p>
                      </td>
                      <td className="px-2 tabular-nums text-silver">
                        {w.active} / {w.concurrency}
                      </td>
                      <td className="px-2 tabular-nums text-silver">{w.processed}</td>
                      <td className="px-2 tabular-nums text-silver">{w.failed}</td>
                      <td className="px-2 tabular-nums text-silver">{w.avgProcessingMs ? `${(w.avgProcessingMs / 1000).toFixed(1)}s` : "—"}</td>
                      <td className="px-2">
                        <Badge tone={loadPct > 100 ? "danger" : loadPct > 75 ? "warning" : "success"}>
                          {w.loadAvg[0]} / {w.cpuCount} cpu
                        </Badge>
                      </td>
                      <td className="px-2 text-silver">{formatBytes(w.memoryRssBytes)}</td>
                      <td className="px-2">
                        <span className={w.freeDiskBytes < 5e9 ? "text-warning" : "text-silver"}>{formatBytes(w.freeDiskBytes)}</span>
                      </td>
                      <td className="px-2 text-xs text-silver-dim">{w.ffmpegVersion}</td>
                      <td className="px-2 text-silver-dim">{timeAgo(w.lastSeen)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Run maintenance now" description="Normally scheduled automatically by the workers." />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" loading={busy === "retention"} onClick={() => post("/api/admin/maintenance", { task: "retention" }, "retention")}>
            Retention cleanup (every 15 min)
          </Button>
          <Button variant="secondary" size="sm" loading={busy === "reconcile"} onClick={() => post("/api/admin/maintenance", { task: "reconcile" }, "reconcile")}>
            Reconcile lost jobs (every 5 min)
          </Button>
          <Button variant="secondary" size="sm" loading={busy === "prune"} onClick={() => post("/api/admin/maintenance", { task: "prune" }, "prune")}>
            Prune old events (daily)
          </Button>
        </div>
      </Card>
    </div>
  );
}
