import { Activity, Clock, Cpu, Layers } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { capacitySnapshot } from "@/lib/monitoring";

const STATE = {
  operational: { tone: "success", label: "Operational", text: "Workers are available. New jobs start quickly." },
  busy: { tone: "warning", label: "High demand", text: "Lots of videos in line. Your jobs are safely queued and will run in order." },
  degraded: { tone: "warning", label: "Degraded", text: "Processing is slowed or paused. Accepted jobs stay in the queue and resume automatically." },
  offline: { tone: "danger", label: "Workers offline", text: "No FFmpeg workers are connected right now. Jobs are kept in the queue and will start when capacity returns." },
} as const;

export function formatWait(sec: number | null) {
  if (sec === null) return "—";
  if (sec < 60) return "< 1 min";
  if (sec < 3600) return `~${Math.round(sec / 60)} min`;
  return `~${(sec / 3600).toFixed(1)} h`;
}

export async function CapacityCard() {
  const c = await capacitySnapshot();
  const s = STATE[c.state];
  return (
    <Card>
      <CardHeader title="Live processing capacity" description="Unlimited for your account — hardware is shared fairly." icon={<Activity className="size-4" />} action={<Badge tone={s.tone}>{s.label}</Badge>} />
      <p className="text-sm text-silver-dim">{s.text}</p>
      <dl className="mt-5 grid grid-cols-3 gap-3 text-center">
        {[
          { icon: Cpu, label: "Workers", value: c.workersOnline },
          { icon: Layers, label: "In queue", value: c.waiting },
          { icon: Clock, label: "Est. wait", value: formatWait(c.estimatedWaitSec) },
        ].map((i) => (
          <div key={i.label} className="rounded-xl border border-line bg-night px-2 py-3">
            <i.icon className="mx-auto size-4 text-volt-bright" />
            <dd className="mt-1.5 font-display text-lg font-semibold tabular-nums text-silver-bright">{i.value}</dd>
            <dt className="text-[11px] uppercase tracking-wider text-silver-mute">{i.label}</dt>
          </div>
        ))}
      </dl>
    </Card>
  );
}
