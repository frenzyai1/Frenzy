import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("panel p-5 sm:p-6", className)} {...props} />;
}

export function CardHeader({
  title,
  description,
  action,
  icon,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-volt/30 bg-volt/10 text-volt-bright">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-silver-bright">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-silver-dim">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "volt",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: "volt" | "success" | "warning" | "danger" | "silver";
}) {
  const toneClass = {
    volt: "text-volt-bright border-volt/30 bg-volt/10",
    success: "text-success border-success/30 bg-success/10",
    warning: "text-warning border-warning/30 bg-warning/10",
    danger: "text-danger border-danger/30 bg-danger/10",
    silver: "text-silver border-line-bright bg-white/5",
  }[tone];
  return (
    <div className="panel group relative overflow-hidden p-5 transition-colors hover:border-line-bright">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-silver-dim">{label}</p>
        {icon && <div className={cn("grid size-8 place-items-center rounded-lg border", toneClass)}>{icon}</div>}
      </div>
      <p className="mt-3 font-display text-3xl font-semibold tabular-nums text-silver-bright">{value}</p>
      {hint && <p className="mt-1 text-xs text-silver-mute">{hint}</p>}
    </div>
  );
}
