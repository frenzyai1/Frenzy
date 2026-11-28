import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "info" | "success" | "warning" | "danger";

const styles: Record<Tone, string> = {
  info: "border-volt/40 bg-volt/10 text-silver-bright",
  success: "border-success/40 bg-success/10 text-silver-bright",
  warning: "border-warning/40 bg-warning/10 text-silver-bright",
  danger: "border-danger/40 bg-danger/10 text-silver-bright",
};

const icons: Record<Tone, ReactNode> = {
  info: <Info className="size-4 text-volt-bright" />,
  success: <CheckCircle2 className="size-4 text-success" />,
  warning: <AlertTriangle className="size-4 text-warning" />,
  danger: <XCircle className="size-4 text-danger" />,
};

export function Alert({ tone = "info", title, children, className }: { tone?: Tone; title?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex gap-3 rounded-xl border px-4 py-3 text-sm", styles[tone], className)}>
      <div className="mt-0.5 shrink-0">{icons[tone]}</div>
      <div className="min-w-0 space-y-0.5">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className="text-silver">{children}</div>}
      </div>
    </div>
  );
}
