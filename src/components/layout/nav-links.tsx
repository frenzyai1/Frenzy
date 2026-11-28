"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Gauge,
  History,
  LayoutDashboard,
  ListChecks,
  ScrollText,
  Settings,
  Shield,
  SlidersHorizontal,
  Users,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; exact?: boolean };

const ICONS = {
  overview: LayoutDashboard,
  optimizer: Wand2,
  history: History,
  settings: Settings,
  admin: Shield,
  users: Users,
  jobs: ListChecks,
  system: Gauge,
  errors: AlertTriangle,
  config: SlidersHorizontal,
  audit: ScrollText,
  status: Activity,
} satisfies Record<string, LucideIcon>;

function isActive(pathname: string, item: NavItem) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
}

export function SidebarNav({ items, secondary }: { items: NavItem[]; secondary?: NavItem[] }) {
  const pathname = usePathname();
  const render = (item: NavItem) => {
    const Icon = ICONS[item.icon];
    const active = isActive(pathname, item);
    return (
      <Link
        key={item.href}
        href={item.href}
        className={cn(
          "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200",
          active ? "bg-volt/12 text-silver-bright shadow-[inset_0_0_0_1px_rgba(31,139,255,0.35)]" : "text-silver-dim hover:bg-white/[0.04] hover:text-silver-bright",
        )}
      >
        {active && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-volt-glow shadow-[0_0_12px_rgba(0,194,255,0.9)]" />}
        <Icon className={cn("size-4 transition-colors", active ? "text-volt-bright" : "text-silver-mute group-hover:text-silver")} />
        {item.label}
      </Link>
    );
  };
  return (
    <nav className="flex flex-1 flex-col gap-1">
      {items.map(render)}
      {secondary && secondary.length > 0 && (
        <>
          <div className="my-3 h-px bg-line" />
          {secondary.map(render)}
        </>
      )}
    </nav>
  );
}

export function MobileTabBar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ink/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
      <div className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const active = isActive(pathname, item);
          return (
            <Link key={item.href} href={item.href} className={cn("flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors", active ? "text-volt-bright" : "text-silver-mute")}>
              <Icon className="size-5" />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
