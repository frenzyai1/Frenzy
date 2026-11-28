import type { ReactNode } from "react";
import { Logo, FreeForeverBadge } from "@/components/brand/logo";

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 py-12">
      <div className="grid-bg pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute -top-48 left-1/2 h-[480px] w-[720px] -translate-x-1/2 rounded-full bg-volt/15 blur-[120px]" />
      <div className="relative w-full max-w-md animate-fade-up">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Logo />
          <FreeForeverBadge />
        </div>
        <div className="panel p-6 shadow-[0_30px_80px_-40px_rgba(31,139,255,0.5)] sm:p-8">
          <h1 className="font-display text-2xl font-bold text-silver-bright">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-silver-dim">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-6 text-center text-sm text-silver-dim">{footer}</div>}
        <p className="mt-8 text-center text-xs text-silver-mute">Your Quality. Preserved. · No credits · No subscriptions · No paywalls</p>
      </div>
    </div>
  );
}

export function safeCallbackUrl(value: string | string[] | undefined, fallback = "/dashboard") {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return fallback;
  return v;
}
