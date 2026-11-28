import type { Metadata } from "next";
import { CheckCircle2, Film, Loader, Upload, Wand2, XCircle, ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/session";
import { listUserJobs, userJobStats } from "@/lib/jobs";
import { getSettings, maxUploadBytes } from "@/lib/settings";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { JobRow } from "@/components/dashboard/job-row";
import { CapacityCard } from "@/components/dashboard/capacity-card";
import { formatBytes } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

export default async function OverviewPage() {
  const user = await requireUser();
  const [stats, recent, settings] = await Promise.all([userJobStats(user.id), listUserJobs(user.id, { pageSize: 8 }), getSettings()]);
  const first = (user.name || "").split(" ")[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back${first ? `, ${first}` : ""}`}
        description="Every feature, every profile, unlimited videos — free forever."
        action={
          <ButtonLink href="/dashboard/optimizer" size="lg">
            <Upload className="size-4" /> Optimize a video
          </ButtonLink>
        }
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="overview-stats">
        <StatCard label="Videos processed" value={stats.total} hint="All jobs you've started" icon={<Film className="size-4" />} />
        <StatCard label="Completed" value={stats.completed} hint="Ready to download" icon={<CheckCircle2 className="size-4" />} tone="success" />
        <StatCard label="Processing" value={stats.processing} hint="Queued or encoding now" icon={<Loader className="size-4" />} tone="volt" />
        <StatCard label="Failed" value={stats.failed} hint="Retry any time" icon={<XCircle className="size-4" />} tone="danger" />
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHeader
            title="Recent activity"
            description="Your latest optimizations"
            icon={<Wand2 className="size-4" />}
            action={
              recent.total > 0 ? (
                <ButtonLink href="/dashboard/history" variant="ghost" size="sm">
                  View all
                </ButtonLink>
              ) : undefined
            }
          />
          {recent.jobs.length === 0 ? (
            <EmptyState
              icon={<Film className="size-5" />}
              title="No videos yet"
              description="Upload an MP4 or MOV to analyze it and optimize it for TikTok."
              action={<ButtonLink href="/dashboard/optimizer">Upload your first video</ButtonLink>}
            />
          ) : (
            <div className="-mx-2 space-y-0.5">{recent.jobs.map((j) => <JobRow key={j.id} job={j} />)}</div>
          )}
        </Card>

        <div className="space-y-6">
          <CapacityCard />
          <Card>
            <CardHeader title="Fair-use safeguards" description="Same for every account. Never tied to payment." icon={<ShieldCheck className="size-4" />} />
            <ul className="space-y-2.5 text-sm">
              {[
                ["Max file size", formatBytes(maxUploadBytes(settings), 0)],
                ["Simultaneous uploads", `${settings.maxConcurrentUploadsPerUser}`],
                ["Jobs running at once", `${settings.maxActiveJobsPerUser}`],
                ["Max video length", `${Math.round(settings.maxVideoDurationSec / 60)} min`],
                ["Originals kept", settings.originalRetentionDays ? `${settings.originalRetentionDays} days` : "Until you delete"],
                ["Results kept", settings.processedRetentionDays ? `${settings.processedRetentionDays} days` : "Until you delete"],
                ["Total videos", "Unlimited"],
              ].map(([k, v]) => (
                <li key={k} className="flex items-center justify-between gap-3 border-b border-line/60 pb-2.5 last:border-0 last:pb-0">
                  <span className="text-silver-dim">{k}</span>
                  <span className={k === "Total videos" ? "font-semibold text-volt-bright" : "font-medium text-silver-bright"}>{v}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </section>
    </div>
  );
}
