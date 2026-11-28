import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { AnalysisReport } from "@/lib/video/analyzer";
import { cn } from "@/lib/utils";

export function ScoreRing({ score, size = 76 }: { score: number; size?: number }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const color = score >= 90 ? "#2fd287" : score >= 75 ? "#4aa8ff" : score >= 50 ? "#ffb547" : "#ff5470";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#182132" strokeWidth="6" fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          style={{ transition: "stroke-dashoffset 0.8s cubic-bezier(0.22,1,0.36,1)", filter: `drop-shadow(0 0 6px ${color}88)` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className="font-display text-xl font-bold tabular-nums text-silver-bright">{score}</span>
      </div>
    </div>
  );
}

const ICON = {
  pass: <CheckCircle2 className="size-4 text-success" />,
  warn: <AlertTriangle className="size-4 text-warning" />,
  fail: <XCircle className="size-4 text-danger" />,
  info: <Info className="size-4 text-volt-bright" />,
};

export function AnalysisReportView({ report, compact }: { report: AnalysisReport; compact?: boolean }) {
  return (
    <div data-testid="analysis-report">
      <div className="flex items-center gap-4">
        <ScoreRing score={report.score} />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-silver-mute">TikTok readiness</p>
          <p className="font-display text-lg font-semibold text-silver-bright">{report.grade}</p>
          <p className="mt-0.5 text-sm text-silver-dim">{report.summary}</p>
        </div>
      </div>
      {!compact && (
        <ul className="mt-5 divide-y divide-line/60 rounded-xl border border-line">
          {report.checks.map((c) => (
            <li key={c.id} className="flex gap-3 px-4 py-3">
              <div className="mt-0.5">{ICON[c.status]}</div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="text-sm font-medium text-silver-bright">{c.label}</p>
                  <p className={cn("text-xs font-medium tabular-nums", c.status === "fail" ? "text-danger" : c.status === "warn" ? "text-warning" : "text-silver")}>{c.value}</p>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-silver-dim">{c.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[11px] text-silver-mute">Based on TikTok&apos;s published upload recommendations. These are guidelines, not guarantees of reach.</p>
    </div>
  );
}
