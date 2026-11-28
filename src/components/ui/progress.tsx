import { cn } from "@/lib/utils";

export function Progress({ value, className, indeterminate }: { value: number; className?: string; indeterminate?: boolean }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn("relative h-2 w-full overflow-hidden rounded-full bg-line", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(pct)}
    >
      <div
        className={cn(
          "h-full rounded-full bg-gradient-to-r from-volt-deep via-volt to-volt-glow shadow-[0_0_16px_rgba(0,194,255,0.6)] transition-[width] duration-500 ease-out",
          indeterminate && "skeleton !bg-none w-full opacity-70",
        )}
        style={indeterminate ? undefined : { width: `${pct}%` }}
      />
    </div>
  );
}
