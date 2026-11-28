import type { Metadata } from "next";
import { HardDrive } from "lucide-react";
import { storageStats } from "@/lib/admin";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardHeader } from "@/components/ui/card";
import { SystemLive } from "@/components/admin/system-live";
import { formatBytes } from "@/lib/utils";

export const metadata: Metadata = { title: "Queue & workers · Admin" };

export default async function SystemPage() {
  const storage = await storageStats();
  const total = Math.max(1, storage.totalBytes);
  return (
    <div className="space-y-6">
      <PageHeader title="Queue & workers" description="Redis/BullMQ queues, FFmpeg worker performance and storage consumption." />
      <SystemLive />
      <Card>
        <CardHeader title="Storage consumption" description="S3-compatible object storage (originals and processed outputs are stored separately)" icon={<HardDrive className="size-4" />} />
        <div className="grid gap-3 sm:grid-cols-3" data-testid="storage-stats">
          {[
            { label: "Original uploads", bytes: storage.originalsBytes, count: storage.originalsCount },
            { label: "Optimized outputs", bytes: storage.processedBytes, count: storage.processedCount },
            { label: "Uploads in progress", bytes: storage.pendingBytes, count: storage.pendingCount },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-line bg-night p-4">
              <p className="text-xs uppercase tracking-wider text-silver-mute">{s.label}</p>
              <p className="mt-1 font-display text-2xl font-semibold text-silver-bright">{formatBytes(s.bytes)}</p>
              <p className="text-xs text-silver-dim">{s.count} files</p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="bg-volt" style={{ width: `${(storage.originalsBytes / total) * 100}%` }} />
          <div className="bg-volt-glow" style={{ width: `${(storage.processedBytes / total) * 100}%` }} />
        </div>
        <div className="mt-2 flex gap-4 text-xs text-silver-dim">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-volt" /> Originals</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-volt-glow" /> Optimized</span>
        </div>
        <h3 className="mt-6 text-sm font-semibold text-silver-bright">Largest accounts by storage</h3>
        <ul className="mt-2 divide-y divide-line/60 text-sm">
          {storage.topUsers.map((u) => (
            <li key={u.userId} className="flex justify-between gap-3 py-2">
              <a href={`/admin/users/${u.userId}`} className="truncate text-silver hover:text-volt-bright">{u.email}</a>
              <span className="shrink-0 text-silver-dim">{formatBytes(u.bytes)} · {u.files} files</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
