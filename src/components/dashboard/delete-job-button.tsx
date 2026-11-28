"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { requestJson } from "@/lib/http-client";

export function DeleteJobButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      aria-label="Delete job"
      data-testid="delete-job"
      disabled={busy}
      onClick={async () => {
        if (!confirm("Delete this job and its optimized file?")) return;
        setBusy(true);
        const res = await requestJson(`/api/jobs/${jobId}`, { method: "DELETE" });
        setBusy(false);
        if (!res.ok) alert(res.message);
        router.refresh();
      }}
      className="grid size-8 place-items-center rounded-lg text-silver-mute transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
    </button>
  );
}
