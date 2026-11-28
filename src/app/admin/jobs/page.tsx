import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { listAllJobs } from "@/lib/admin";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { JobStatusBadge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ActionButton } from "@/components/admin/admin-actions";
import { AdminTable, Pager, Td } from "@/components/admin/admin-table";
import { formatBytes, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Processing jobs · Admin" };
const s = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function AdminJobsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = s(sp.q);
  const status = s(sp.status);
  const data = await listAllJobs({ q, status, page: Number(s(sp.page)) || 1 });
  const href = (p: number) => `/admin/jobs?${new URLSearchParams({ ...(q && { q }), ...(status && { status }), page: String(p) })}`;
  return (
    <>
      <PageHeader title="Processing jobs" description={`${data.total} job${data.total === 1 ? "" : "s"} across all users`} />
      <Card className="p-4 sm:p-5">
        <form className="mb-4 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-silver-mute" />
            <Input name="q" defaultValue={q} placeholder="Filename, user email or job id…" className="pl-10" aria-label="Search jobs" />
          </div>
          <Select name="status" defaultValue={status} className="sm:w-48" aria-label="Status">
            <option value="">All statuses</option>
            {["QUEUED", "PROCESSING", "COMPLETED", "FAILED", "CANCELED"].map((x) => (
              <option key={x} value={x}>
                {x.charAt(0) + x.slice(1).toLowerCase()}
              </option>
            ))}
          </Select>
          <Button type="submit" variant="secondary">
            Apply
          </Button>
        </form>
        <AdminTable head={["File", "User", "Profile", "Status", "Worker", "Attempts", "Duration", "Created", "Actions"]} testId="admin-jobs-table">
          {data.jobs.map((j) => (
            <tr key={j.id} className="border-b border-line/60 align-top hover:bg-white/[0.02]">
              <Td first>
                <p className="max-w-[200px] truncate font-medium text-silver-bright">{j.inputAsset.originalFilename}</p>
                <p className="text-xs text-silver-mute">{formatBytes(Number(j.inputAsset.sizeBytes))} · {j.id.slice(-8)}</p>
                {j.errorMessage && <p className="mt-1 max-w-[260px] truncate text-xs text-danger" title={j.errorMessage}>{j.errorMessage}</p>}
              </Td>
              <Td>
                <Link href={`/admin/users/${j.userId}`} className="block max-w-[180px] truncate text-silver hover:text-volt-bright">
                  {j.user.email}
                </Link>
              </Td>
              <Td className="text-silver">{j.profile.name}</Td>
              <Td>
                <JobStatusBadge status={j.status} />
                {j.status === "PROCESSING" && <Progress value={j.progress} className="mt-2 h-1 w-20" />}
                {j.stage && j.status !== "COMPLETED" && <p className="mt-1 text-[11px] text-silver-mute">{j.stage}</p>}
              </Td>
              <Td className="max-w-[140px] truncate text-xs text-silver-dim">{j.workerId ?? "—"}</Td>
              <Td className="tabular-nums text-silver">{j.attempts}</Td>
              <Td className="tabular-nums text-silver">{j.processingMs ? `${(j.processingMs / 1000).toFixed(1)}s` : "—"}</Td>
              <Td className="text-silver-dim">{formatDate(j.createdAt)}</Td>
              <Td last>
                <div className="flex justify-end gap-2">
                  {(j.status === "QUEUED" || j.status === "PROCESSING") && <ActionButton url={`/api/admin/jobs/${j.id}/cancel`} label="Cancel" variant="ghost" confirmText="Cancel this job?" />}
                  {(j.status === "FAILED" || j.status === "CANCELED") && <ActionButton url={`/api/admin/jobs/${j.id}/retry`} label="Retry" variant="outline" />}
                </div>
              </Td>
            </tr>
          ))}
        </AdminTable>
        <Pager page={data.page} pages={data.pages} href={href} />
      </Card>
    </>
  );
}
