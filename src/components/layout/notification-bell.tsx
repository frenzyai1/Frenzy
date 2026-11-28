"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { cn, timeAgo } from "@/lib/utils";
import { requestJson } from "@/lib/http-client";

type Item = { id: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string; type: string };

async function fetchNotifications(): Promise<{ items: Item[]; unread: number } | null> {
  const res = await fetch("/api/notifications", { cache: "no-store" }).catch(() => null);
  return res?.ok ? res.json() : null;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const tick = () =>
      fetchNotifications().then((data) => {
        if (!alive || !data) return;
        setItems(data.items);
        setUnread(data.unread);
      });
    void tick();
    const t = setInterval(tick, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      const res = await requestJson("/api/notifications", { method: "POST", body: {} });
      if (res.ok) setUnread(0);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={toggle} aria-label="Notifications" className="relative grid size-9 place-items-center rounded-xl border border-line bg-panel text-silver-dim transition-colors hover:border-line-bright hover:text-silver-bright">
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-volt px-1 text-[10px] font-bold text-white shadow-[0_0_10px_rgba(31,139,255,0.9)]">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="panel absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] animate-fade-up overflow-hidden p-0 shadow-2xl">
          <div className="border-b border-line px-4 py-3 text-sm font-semibold text-silver-bright">Notifications</div>
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-silver-mute">You&apos;re all caught up.</p>
            ) : (
              items.map((n) => {
                const content = (
                  <div className={cn("border-b border-line/60 px-4 py-3 transition-colors hover:bg-white/[0.03]", !n.readAt && "bg-volt/[0.04]")}>
                    <div className="flex items-start justify-between gap-2">
                      <p className={cn("text-sm font-medium", n.type.endsWith("failed") ? "text-danger" : "text-silver-bright")}>{n.title}</p>
                      <span className="shrink-0 text-[11px] text-silver-mute">{timeAgo(n.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-silver-dim">{n.body}</p>
                  </div>
                );
                return n.link ? (
                  <Link key={n.id} href={n.link} onClick={() => setOpen(false)}>
                    {content}
                  </Link>
                ) : (
                  <div key={n.id}>{content}</div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
