import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className, gradientId = "fm-g" }: { className?: string; gradientId?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("size-8", className)} aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#00c2ff" />
          <stop offset="0.6" stopColor="#1f8bff" />
          <stop offset="1" stopColor="#0b5fd6" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="10" fill="#05070c" stroke={`url(#${gradientId})`} strokeWidth="1.5" />
      <path d="M13 10h15l-2.2 4.6H18.6l-1.2 3.2h7.4L22.6 22h-6.6L13.6 30H9.4L13 10Z" fill={`url(#${gradientId})`} />
      <path d="M24.5 23.5 31 17l-2.6 6.2H31L24 31l2.4-7.5h-1.9Z" fill="#eef2f7" opacity="0.92" />
    </svg>
  );
}

export function Logo({ href = "/", className, compact, gradientId }: { href?: string; className?: string; compact?: boolean; gradientId?: string }) {
  return (
    <Link href={href} className={cn("group inline-flex items-center gap-2.5", className)} aria-label="FRENZY METHOD home">
      <LogoMark gradientId={gradientId} className="shrink-0 transition-transform duration-300 group-hover:scale-105" />
      {!compact && (
        <span className="whitespace-nowrap font-display text-[13px] font-bold tracking-[0.16em] text-chrome sm:text-[15px] sm:tracking-[0.18em]">
          FRENZY<span className="text-volt-gradient"> METHOD</span>
        </span>
      )}
    </Link>
  );
}

export function FreeForeverBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-volt/50 bg-volt/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-volt-bright shadow-[0_0_24px_-6px_rgba(31,139,255,0.8)]",
        className,
      )}
    >
      <span className="size-1.5 animate-glow rounded-full bg-volt-glow" />
      Free Forever
    </span>
  );
}

/** Permanent label required on every dashboard page. */
export function FreeUnlimitedLabel({ className }: { className?: string }) {
  return (
    <div
      data-testid="free-unlimited-label"
      className={cn(
        "flex items-center justify-center gap-2 border-b border-volt/25 bg-gradient-to-r from-volt-deep/20 via-volt/15 to-volt-deep/20 px-4 py-1.5 text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-volt-bright",
        className,
      )}
    >
      <span className="size-1.5 shrink-0 animate-glow rounded-full bg-volt-glow" />
      100% FREE — UNLIMITED VIDEO OPTIMIZATION
    </div>
  );
}
