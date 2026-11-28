import Link from "next/link";
import { Film } from "lucide-react";
import { JobStatusBadge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import type { JobDTO } from "@/lib/serializers";
import { timeAgo } from "@/lib/utils";

export function Thumb({ url, className = "h-14 w-10" }: { url: string | null; className?: string }) {
  return (
    <div className={`${className} shrink-0 overflow-hidden rounded-lg border border-line bg-panel-2`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" loading="lazy" />
      ) : (
        <div className="grid size-full place-items-center text-silver-mute">
          <Film className="size-4" />
        </div>
      )}
    </div>
  );
}

export function JobRow({ job }: { job: JobDTO }) {
  return (
    <Link
      href={`/dashboard/jobs/${job.id}`}
      className="group flex items-center gap-3 rounded-xl border border-transparent px-2 py-2.5 transition-colors hover:border-line hover:bg-white/[0.02]"
    >
      <Thumb url={job.output?.thumbnailUrl ?? job.input.thumbnailUrl} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-silver-bright group-hover:text-white">{job.input.filename}</p>
        <p className="mt-0.5 truncate text-xs text-silver-mute">
          {job.profileName} · {timeAgo(job.createdAt)}
        </p>
        {job.status === "PROCESSING" && <Progress value={job.progress} className="mt-2 h-1" />}
      </div>
      <JobStatusBadge status={job.status} />
    </Link>
  );
}
