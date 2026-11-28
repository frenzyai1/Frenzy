import type { Metadata } from "next";
import Link from "next/link";
import { Download, Eye, History, Search } from "lucide-react";
import { requireUser } from "@/lib/session";
import { JOB_STATUSES, listUserJobs } from "@/lib/jobs";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Button, ButtonLink } from "@/components/ui/button";
import { JobStatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Thumb } from "@/components/dashboard/job-row";
import { DeleteJobButton } from "@/components/dashboard/delete-job-button";
import { formatBytes, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "History" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function HistoryPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = str(sp.q);
  const status = str(sp.status);
  const page = Number(str(sp.page)) || 1;
  const data = await listUserJobs(user.id, { q, status, page, pageSize: 15 });
  const link = (p: number) => `/dashboard/history?${new URLSearchParams({ ...(q && { q }), ...(status && { status }), page: String(p) })}`;

  return (
    <>
      <PageHeader title="Processing history" description={`${data.total} job${data.total === 1 ? "" : "s"} · download or delete any time`} />
      <Card className="p-4 sm:p-5">
        <form className="mb-4 flex flex-col gap-3 sm:flex-row" role="search">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-silver-mute" />
            <Input name="q" defaultValue={q} placeholder="Search by filename…" className="pl-10" aria-label="Search by filename" />
          </div>
          <Select name="status" defaultValue={status} className="sm:w-48" aria-label="Filter by status">
            <option value="">All statuses</option>
            {JOB_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0) + s.slice(1).toLowerCase()}
              </option>
            ))}
          </Select>
          <Button type="submit" variant="secondary">
            Apply
          </Button>
        </form>

        {data.jobs.length === 0 ? (
          <EmptyState
            icon={<History className="size-5" />}
            title={q || status ? "No matching jobs" : "No history yet"}
            description={q || status ? "Try a different search or filter." : "Optimized videos will show up here."}
            action={!q && !status ? <ButtonLink href="/dashboard/optimizer">Open optimizer</ButtonLink> : undefined}
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm" data-testid="history-table">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-silver-mute">
                    <th className="py-3 pr-3 font-medium">Video</th>
                    <th className="px-3 py-3 font-medium">Profile</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-3 py-3 font-medium">Output</th>
                    <th className="px-3 py-3 font-medium">Created</th>
                    <th className="py-3 pl-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.jobs.map((j) => (
                    <tr key={j.id} className="border-b border-line/60 transition-colors hover:bg-white/[0.02]" data-testid="history-row">
                      <td className="py-3 pr-3">
                        <Link href={`/dashboard/jobs/${j.id}`} className="flex items-center gap-3">
                          <Thumb url={j.output?.thumbnailUrl ?? j.input.thumbnailUrl} className="h-12 w-9" />
                          <span className="max-w-[260px] truncate font-medium text-silver-bright hover:text-white">{j.input.filename}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-3 text-silver">{j.profileName}</td>
                      <td className="px-3 py-3">
                        <JobStatusBadge status={j.status} />
                        {j.status === "PROCESSING" && <Progress value={j.progress} className="mt-2 h-1 w-24" />}
                      </td>
                      <td className="px-3 py-3 text-silver-dim">
                        {j.output?.metadata ? `${j.output.metadata.displayWidth}×${j.output.metadata.displayHeight} · ${formatBytes(j.output.sizeBytes)}` : "—"}
                      </td>
                      <td className="px-3 py-3 text-silver-dim">{formatDate(j.createdAt)}</td>
                      <td className="py-3 pl-3">
                        <div className="flex items-center justify-end gap-1">
                          <Link href={`/dashboard/jobs/${j.id}`} aria-label="View" className="grid size-8 place-items-center rounded-lg text-silver-mute hover:bg-white/5 hover:text-silver-bright">
                            <Eye className="size-4" />
                          </Link>
                          {j.downloadUrl && (
                            <a href={j.downloadUrl} aria-label="Download" className="grid size-8 place-items-center rounded-lg text-volt-bright hover:bg-volt/10">
                              <Download className="size-4" />
                            </a>
                          )}
                          {j.status !== "QUEUED" && j.status !== "PROCESSING" && <DeleteJobButton jobId={j.id} />}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile cards */}
            <ul className="space-y-2 md:hidden">
              {data.jobs.map((j) => (
                <li key={j.id} className="rounded-xl border border-line bg-night p-3" data-testid="history-card">
                  <div className="flex items-center gap-3">
                    <Thumb url={j.output?.thumbnailUrl ?? j.input.thumbnailUrl} className="h-14 w-10" />
                    <Link href={`/dashboard/jobs/${j.id}`} className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-silver-bright">{j.input.filename}</p>
                      <p className="mt-0.5 truncate text-xs text-silver-mute">
                        {j.profileName} · {formatDate(j.createdAt)}
                      </p>
                    </Link>
                    <JobStatusBadge status={j.status} />
                  </div>
                  <div className="mt-3 flex items-center justify-end gap-2">
                    {j.downloadUrl && (
                      <a href={j.downloadUrl} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-volt/40 px-3 text-xs font-medium text-volt-bright">
                        <Download className="size-3.5" /> Download
                      </a>
                    )}
                    {j.status !== "QUEUED" && j.status !== "PROCESSING" && <DeleteJobButton jobId={j.id} />}
                  </div>
                </li>
              ))}
            </ul>
            {data.pages > 1 && (
              <div className="mt-5 flex items-center justify-between text-sm">
                <span className="text-silver-mute">
                  Page {data.page} of {data.pages}
                </span>
                <div className="flex gap-2">
                  {data.page > 1 && (
                    <ButtonLink href={link(data.page - 1)} variant="secondary" size="sm">
                      Previous
                    </ButtonLink>
                  )}
                  {data.page < data.pages && (
                    <ButtonLink href={link(data.page + 1)} variant="secondary" size="sm">
                      Next
                    </ButtonLink>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
