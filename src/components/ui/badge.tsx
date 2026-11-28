import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Tone = "volt" | "success" | "warning" | "danger" | "silver";

const tones: Record<Tone, string> = {
  volt: "border-volt/40 bg-volt/10 text-volt-bright",
  success: "border-success/40 bg-success/10 text-success",
  warning: "border-warning/40 bg-warning/10 text-warning",
  danger: "border-danger/40 bg-danger/10 text-danger",
  silver: "border-line-bright bg-white/5 text-silver",
};

export function Badge({ tone = "silver", className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

const JOB_TONES: Record<string, Tone> = {
  QUEUED: "silver",
  PROCESSING: "volt",
  COMPLETED: "success",
  FAILED: "danger",
  CANCELED: "warning",
};

const JOB_LABELS: Record<string, string> = {
  QUEUED: "Queued",
  PROCESSING: "Processing",
  COMPLETED: "Completed",
  FAILED: "Failed",
  CANCELED: "Canceled",
};

export function JobStatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={JOB_TONES[status] ?? "silver"}>
      <span
        className={cn(
          "size-1.5 rounded-full bg-current",
          (status === "PROCESSING" || status === "QUEUED") && "animate-pulse",
        )}
      />
      {JOB_LABELS[status] ?? status}
    </Badge>
  );
}

const ASSET_TONES: Record<string, Tone> = {
  PENDING_UPLOAD: "silver",
  UPLOADED: "volt",
  ANALYZING: "volt",
  READY: "success",
  REJECTED: "danger",
  FAILED: "danger",
  DELETED: "warning",
};

const ASSET_LABELS: Record<string, string> = {
  PENDING_UPLOAD: "Uploading",
  UPLOADED: "Uploaded",
  ANALYZING: "Analyzing",
  READY: "Ready",
  REJECTED: "Rejected",
  FAILED: "Upload failed",
  DELETED: "Deleted",
};

export function AssetStatusBadge({ status }: { status: string }) {
  return <Badge tone={ASSET_TONES[status] ?? "silver"}>{ASSET_LABELS[status] ?? status}</Badge>;
}
