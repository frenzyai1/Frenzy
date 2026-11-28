import type { Metadata } from "next";
import Link from "next/link";
import { listEvents } from "@/lib/admin";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Pager } from "@/components/admin/admin-table";
import { cn, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Errors & events · Admin" };
const s = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

const TABS = [
  { label: "All", category: "", level: "" },
  { label: "Upload failures", category: "UPLOAD", level: "" },
  { label: "Processing errors", category: "PROCESSING", level: "" },
  { label: "System errors", category: "", level: "ERROR" },
  { label: "Workers", category: "WORKER", level: "" },
  { label: "Storage", category: "STORAGE", level: "" },
  { label: "Auth", category: "AUTH", level: "" },
];

export default async function AdminErrorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const category = s(sp.category);
  const level = s(sp.level);
  const data = await listEvents({ category, level, page: Number(s(sp.page)) || 1 });
  const href = (p: number) => `/admin/errors?${new URLSearchParams({ ...(category && { category }), ...(level && { level }), page: String(p) })}`;
  return (
    <>
      <PageHeader title="Errors & events" description="Upload failures, processing errors, worker and system events." />
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => {
          const active = t.category === category && t.level === level;
          return (
            <Link
              key={t.label}
              href={`/admin/errors?${new URLSearchParams({ ...(t.category && { category: t.category }), ...(t.level && { level: t.level }) })}`}
              className={cn("rounded-full border px-3 py-1.5 text-sm transition-colors", active ? "border-volt bg-volt/15 text-silver-bright" : "border-line text-silver-dim hover:border-line-bright hover:text-silver")}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
      <Card className="p-4 sm:p-5">
        {data.events.length === 0 ? (
          <EmptyState title="No events" description="Nothing has been recorded for this filter." />
        ) : (
          <ul className="divide-y divide-line/60" data-testid="events-list">
            {data.events.map((e) => (
              <li key={e.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={e.level === "ERROR" ? "danger" : e.level === "WARN" ? "warning" : "silver"}>{e.level}</Badge>
                  <Badge tone="volt">{e.category}</Badge>
                  <span className="text-xs text-silver-mute">{formatDate(e.createdAt)}</span>
                  {e.userId && (
                    <Link href={`/admin/users/${e.userId}`} className="text-xs text-volt-bright hover:underline">
                      user
                    </Link>
                  )}
                  {e.jobId && (
                    <Link href={`/admin/jobs?q=${e.jobId}`} className="text-xs text-volt-bright hover:underline">
                      job
                    </Link>
                  )}
                </div>
                <p className="mt-1.5 break-words text-sm text-silver">{e.message}</p>
                {e.details && <pre className="mt-2 max-h-32 overflow-auto rounded-lg border border-line bg-night p-2 text-[11px] text-silver-dim">{JSON.stringify(e.details, null, 2)}</pre>}
              </li>
            ))}
          </ul>
        )}
        <Pager page={data.page} pages={data.pages} href={href} />
      </Card>
    </>
  );
}
