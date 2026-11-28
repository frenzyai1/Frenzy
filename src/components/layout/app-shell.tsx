import type { ReactNode } from "react";
import Link from "next/link";
import { Megaphone, Wrench } from "lucide-react";
import { Logo, FreeUnlimitedLabel } from "@/components/brand/logo";
import { SidebarNav, MobileTabBar, type NavItem } from "@/components/layout/nav-links";
import { NotificationBell } from "@/components/layout/notification-bell";
import { SignOutButton } from "@/components/auth/sign-out-button";
import type { SessionUser } from "@/lib/session";
import { getSettings } from "@/lib/settings";

const USER_NAV: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: "overview", exact: true },
  { href: "/dashboard/optimizer", label: "Optimizer", icon: "optimizer" },
  { href: "/dashboard/history", label: "History", icon: "history" },
  { href: "/dashboard/settings", label: "Settings", icon: "settings" },
];

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Admin overview", icon: "admin", exact: true },
  { href: "/admin/users", label: "Users", icon: "users" },
  { href: "/admin/jobs", label: "Processing jobs", icon: "jobs" },
  { href: "/admin/system", label: "Queue & workers", icon: "system" },
  { href: "/admin/errors", label: "Errors & events", icon: "errors" },
  { href: "/admin/settings", label: "Limits & maintenance", icon: "config" },
  { href: "/admin/audit", label: "Audit log", icon: "audit" },
];

const ADMIN_MOBILE: NavItem[] = [
  { href: "/admin", label: "Admin", icon: "admin", exact: true },
  { href: "/admin/users", label: "Users", icon: "users" },
  { href: "/admin/jobs", label: "Jobs", icon: "jobs" },
  { href: "/admin/system", label: "System", icon: "system" },
  { href: "/admin/settings", label: "Limits", icon: "config" },
];

export async function AppShell({ user, area, children }: { user: SessionUser; area: "user" | "admin"; children: ReactNode }) {
  const settings = await getSettings();
  const primary = area === "admin" ? ADMIN_NAV : USER_NAV;
  const secondary: NavItem[] =
    area === "admin"
      ? [{ href: "/dashboard", label: "Back to app", icon: "overview", exact: true }]
      : user.role === "ADMIN"
        ? [{ href: "/admin", label: "Admin", icon: "admin" }]
        : [];
  const initials = (user.name || user.email).slice(0, 1).toUpperCase();

  return (
    <div className="min-h-dvh bg-ink">
      <FreeUnlimitedLabel className="sticky top-0 z-50" />
      {settings.maintenanceMode && (
        <div className="flex items-center justify-center gap-2 border-b border-warning/30 bg-warning/10 px-4 py-2 text-center text-sm text-warning">
          <Wrench className="size-4 shrink-0" />
          <span>
            <strong>Maintenance mode:</strong> {settings.maintenanceMessage || "New uploads and jobs are paused briefly. Queued jobs keep processing."}
          </span>
        </div>
      )}
      {settings.announcement && (
        <div className="flex items-center justify-center gap-2 border-b border-volt/25 bg-volt/[0.07] px-4 py-2 text-center text-sm text-silver-bright">
          <Megaphone className="size-4 shrink-0 text-volt-bright" />
          {settings.announcement}
        </div>
      )}
      <div className="mx-auto flex max-w-[1440px]">
        <aside className="sticky top-[33px] hidden h-[calc(100dvh-33px)] w-64 shrink-0 flex-col border-r border-line/70 px-4 py-6 lg:flex">
          <Logo href="/dashboard" className="px-2" gradientId="fm-g-side" />
          <p className="mt-1 px-2 text-[11px] uppercase tracking-[0.2em] text-silver-mute">{area === "admin" ? "Administration" : "Your Quality. Preserved."}</p>
          <div className="mt-8 flex flex-1 flex-col">
            <SidebarNav items={primary} secondary={secondary} />
          </div>
          <div className="panel mt-4 p-3">
            <div className="flex items-center gap-3">
              <div className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-volt to-volt-deep text-sm font-bold text-white">{initials}</div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-silver-bright">{user.name || "Creator"}</p>
                <p className="truncate text-xs text-silver-mute">{user.email}</p>
              </div>
            </div>
            <SignOutButton className="mt-2 w-full justify-center" />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-[33px] z-30 flex h-14 items-center justify-between gap-3 border-b border-line/70 bg-ink/80 px-4 backdrop-blur-xl sm:px-6">
            <div className="flex items-center gap-3 lg:hidden">
              <Logo href="/dashboard" compact gradientId="fm-g-mobile" />
              <span className="font-display text-sm font-semibold tracking-[0.14em] text-silver-bright">{area === "admin" ? "ADMIN" : "FRENZY"}</span>
            </div>
            <div className="hidden items-center gap-2 text-xs text-silver-mute lg:flex">
              <span className="size-1.5 rounded-full bg-success shadow-[0_0_8px_rgba(47,210,135,0.9)]" />
              No credits · No subscriptions · No paywalls
            </div>
            <div className="flex items-center gap-2">
              {area === "user" && user.role === "ADMIN" && (
                <Link href="/admin" className="rounded-lg px-2 py-1.5 text-xs font-medium text-volt-bright hover:bg-volt/10 lg:hidden">
                  Admin
                </Link>
              )}
              {area === "admin" && (
                <Link href="/dashboard" className="rounded-lg px-2 py-1.5 text-xs font-medium text-volt-bright hover:bg-volt/10 lg:hidden">
                  App
                </Link>
              )}
              <NotificationBell />
              <SignOutButton compact className="lg:hidden" />
            </div>
          </header>
          <main className="flex-1 px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12">{children}</main>
        </div>
      </div>
      <MobileTabBar items={area === "admin" ? ADMIN_MOBILE : USER_NAV} />
    </div>
  );
}

export function PageHeader({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="animate-fade-up">
        <h1 className="font-display text-2xl font-bold text-silver-bright sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 text-sm text-silver-dim">{description}</p>}
      </div>
      {action}
    </div>
  );
}
