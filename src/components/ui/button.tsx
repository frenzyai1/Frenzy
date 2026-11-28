import Link from "next/link";
import { forwardRef, type ButtonHTMLAttributes, type ComponentProps } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-xl font-medium tracking-tight transition-all duration-200 select-none disabled:pointer-events-none disabled:opacity-50 whitespace-nowrap";

const variants: Record<Variant, string> = {
  primary:
    "bg-volt text-white shadow-[0_0_0_1px_rgba(74,168,255,0.4),0_8px_30px_-8px_rgba(31,139,255,0.7)] hover:bg-volt-bright hover:shadow-[0_0_0_1px_rgba(74,168,255,0.7),0_10px_40px_-6px_rgba(0,194,255,0.8)] active:scale-[0.98]",
  secondary:
    "bg-panel-2 text-silver-bright border border-line-bright hover:border-volt/60 hover:text-white active:scale-[0.98]",
  outline: "border border-volt/50 text-volt-bright hover:bg-volt/10 hover:border-volt active:scale-[0.98]",
  ghost: "text-silver hover:text-silver-bright hover:bg-white/5",
  danger: "bg-danger/10 text-danger border border-danger/40 hover:bg-danger/20 active:scale-[0.98]",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-base",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, className, children, disabled, ...props },
  ref,
) {
  return (
    <button ref={ref} className={buttonClass(variant, size, className)} disabled={disabled || loading} {...props}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
