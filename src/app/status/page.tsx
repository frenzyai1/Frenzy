import type { Metadata } from "next";
import { Activity, Clock, Cpu, Database, HardDrive, Layers, ShieldCheck, Wrench } from "lucide-react";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { capacitySnapshot } from "@/lib/monitoring";
import { formatWait } from "@/components/dashboard/capacity-card";
import { getSettings, maxUploadBytes } from "@/lib/settings";
import { getSessionUser } from "@/lib/session";
import { formatBytes } from "@/lib/utils";

export const metadata: Metadata = { title: "System status" };
export const dynamic = "force-dynamic";

const LABEL = {
  operational: { tone: "success", text: "All systems operational" },
  busy: { tone: "warning", text: "High demand — jobs are queued" },
  degraded: { tone: "warning", text: "Processing degraded" },
  offline: { tone: "danger", text: "Processing workers offline" },
} as const;

export default async function StatusPage() {
  const [c, settings, user] = await Promise.all([capacitySnapshot(), getSettings(), getSessionUser().catch(() => null)]);
  const l = LABEL[c.state];
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader signedIn={!!user} />
      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-4 py-12 sm:px-6">
        <div className="text-center">
          <h1 className="font-display text-3xl font-bold text-silver-bright sm:text-4xl">System status</h1>
          <p className="mt-2 text-silver-dim">Live, honest capacity information. Your account is unlimited; hardware is shared fairly.</p>
          <div className="mt-5 flex justify-center">
            <Badge tone={l.tone} className="px-4 py-1.5 text-sm">
              <Activity className="size-4" /> {l.text}
            </Badge>
          </div>
        </div>
        {settings.maintenanceMode && (
          <Alert tone="warning" title="Maintenance in progress">
            {settings.maintenanceMessage || "New uploads and jobs are briefly paused. Jobs already in the queue keep processing."}
          </Alert>
        )}
        {settings.announcement && <Alert tone="info">{settings.announcement}</Alert>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { icon: Cpu, label: "Workers online", value: c.workersOnline },
            { icon: Layers, label: "Encoding slots", value: c.slots },
            { icon: Database, label: "Jobs waiting", value: c.waiting },
            { icon: Clock, label: "Estimated wait", value: formatWait(c.estimatedWaitSec) },
          ].map((s) => (
            <div key={s.label} className="panel p-5 text-center">
              <s.icon className="mx-auto size-5 text-volt-bright" />
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-silver-bright">{s.value}</p>
              <p className="text-xs uppercase tracking-wider text-silver-mute">{s.label}</p>
            </div>
          ))}
        </div>
        <Card>
          <CardHeader title="How capacity works" icon={<Wrench className="size-4" />} />
          <ul className="space-y-3 text-sm text-silver-dim">
            <li>• There are no per-account video limits, credits or daily caps. Every account can process as many videos as it wants.</li>
            <li>• Videos are encoded by dedicated FFmpeg workers that pull jobs from a shared queue in order. More workers can be added at any time.</li>
            <li>• When every worker is busy, new jobs wait in the queue and show their position. Accepted jobs are never dropped — if a worker restarts, its job is automatically re-queued.</li>
            <li>• Temporary errors (network, storage, disk space) are retried automatically with back-off before a job is marked as failed.</li>
          </ul>
        </Card>
        <Card>
          <CardHeader title="Safeguards (identical for every account)" description="These protect the service from abuse and overload. They never depend on payment." icon={<ShieldCheck className="size-4" />} />
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {[
              ["Max file size", formatBytes(maxUploadBytes(settings), 0)],
              ["Formats", "MP4, MOV"],
              ["Simultaneous uploads per account", String(settings.maxConcurrentUploadsPerUser)],
              ["Jobs queued/processing at once per account", String(settings.maxActiveJobsPerUser)],
              ["Max video length", `${Math.round(settings.maxVideoDurationSec / 60)} minutes`],
              ["Request burst limit", `${settings.apiRateLimitPerMinute}/min`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 rounded-xl border border-line bg-night px-4 py-3">
                <dt className="text-silver-dim">{k}</dt>
                <dd className="font-medium text-silver-bright">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card>
          <CardHeader title="Storage & retention" icon={<HardDrive className="size-4" />} />
          <p className="text-sm text-silver-dim">
            Files are stored privately in S3-compatible object storage and are only reachable through short-lived signed links. Storage is not infinite: original uploads are kept for{" "}
            <strong className="text-silver-bright">{settings.originalRetentionDays ? `${settings.originalRetentionDays} days` : "as long as you keep them"}</strong> and optimized results for{" "}
            <strong className="text-silver-bright">{settings.processedRetentionDays ? `${settings.processedRetentionDays} days` : "as long as you keep them"}</strong>, then deleted automatically. Your processing history stays, and you can delete any file yourself at any time.
          </p>
        </Card>
      </main>
      <SiteFooter />
    </div>
  );
}
