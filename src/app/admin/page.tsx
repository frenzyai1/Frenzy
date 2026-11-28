import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Cpu, Database, HardDrive, Layers, Timer, UploadCloud, Users, XCircle } from "lucide-react";
import { prisma } from "@/lib/db";
import { platformStats, storageStats } from "@/lib/admin";
import { capacitySnapshot, queueSnapshot } from "@/lib/monitoring";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { formatBytes, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminOverview() {
  const [stats, storage, capacity, queues, settings, recentErrors] = await Promise.all([
    platformStats(),
    storageStats(),
    capacitySnapshot(),
    queueSnapshot().catch(() => null),
    getSettings(),
    prisma.systemEvent.findMany({ where: { level: { in: ["ERROR", "WARN"] } }, orderBy: { createdAt: "desc" }, take: 6 }),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="Admin overview" description="Platform health, processing and storage at a glance." />
      {settings.maintenanceMode && <Alert tone="warning" title="Maintenance mode is ON">New uploads and jobs are paused. <Link href="/admin/settings" className="underline">Change</Link></Alert>}
      {capacity.state === "offline" && <Alert tone="danger" title="No FFmpeg workers online">Jobs are accumulating in the queue. Start or scale workers (see Queue & workers).</Alert>}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="admin-stats">
        <StatCard label="Users" value={stats.users} hint={`+${stats.newUsers7d} in 7 days · ${stats.disabledUsers} disabled`} icon={<Users className="size-4" />} />
        <StatCard label="Jobs (all time)" value={stats.jobsTotal} hint={`${stats.completed} completed · ${stats.failed} failed`} icon={<Layers className="size-4" />} />
        <StatCard label="Completed 24h" value={stats.completed24} hint={stats.successRate24 !== null ? `${stats.successRate24}% success rate` : "No finished jobs yet"} icon={<CheckCircle2 className="size-4" />} tone="success" />
        <StatCard label="Failed 24h" value={stats.failed24} hint={`${stats.errors24} system errors logged`} icon={<XCircle className="size-4" />} tone="danger" />
        <StatCard label="Queued / processing" value={`${stats.queued} / ${stats.processing}`} hint={capacity.estimatedWaitSec !== null ? `Est. wait ${Math.round((capacity.estimatedWaitSec ?? 0) / 60)} min` : "No capacity"} icon={<Timer className="size-4" />} />
        <StatCard label="Workers online" value={capacity.workersOnline} hint={`${capacity.slots} encoding slots · ${capacity.busy} busy`} icon={<Cpu className="size-4" />} tone={capacity.workersOnline ? "volt" : "danger"} />
        <StatCard label="Storage used" value={formatBytes(storage.totalBytes)} hint={`${storage.originalsCount + storage.processedCount} files`} icon={<HardDrive className="size-4" />} />
        <StatCard label="Upload failures 24h" value={stats.uploadFailures24} hint="Rejected or abandoned uploads" icon={<UploadCloud className="size-4" />} tone="warning" />
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Queue health" description="BullMQ queues on Redis" icon={<Database className="size-4" />} action={<Link href="/admin/system" className="text-sm text-volt-bright hover:underline">Details</Link>} />
          {queues ? (
            <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
              {Object.entries(queues).map(([name, q]) => (
                <div key={name} className="rounded-xl border border-line bg-night p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display text-sm font-semibold capitalize text-silver-bright">{name}</p>
                    {q.paused ? <Badge tone="warning">Paused</Badge> : <Badge tone="success">Running</Badge>}
                  </div>
                  <dl className="mt-3 space-y-1 text-xs">
                    {(["waiting", "active", "delayed", "failed"] as const).map((k) => (
                      <div key={k} className="flex justify-between">
                        <dt className="capitalize text-silver-dim">{k}</dt>
                        <dd className="tabular-nums text-silver-bright">{q[k]}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          ) : (
            <Alert tone="danger">Redis is unreachable — queue state unavailable.</Alert>
          )}
        </Card>
        <Card>
          <CardHeader title="Recent warnings & errors" icon={<AlertTriangle className="size-4" />} action={<Link href="/admin/errors" className="text-sm text-volt-bright hover:underline">All events</Link>} />
          {recentErrors.length === 0 ? (
            <p className="text-sm text-silver-dim">Nothing to report.</p>
          ) : (
            <ul className="space-y-2">
              {recentErrors.map((e) => (
                <li key={e.id} className="rounded-xl border border-line bg-night px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={e.level === "ERROR" ? "danger" : "warning"}>{e.category}</Badge>
                    <span className="text-xs text-silver-mute">{timeAgo(e.createdAt)}</span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-sm text-silver">{e.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
