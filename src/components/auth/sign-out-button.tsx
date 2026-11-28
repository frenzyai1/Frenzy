"use client";

import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";
import { cn } from "@/lib/utils";

export function SignOutButton({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => signOut({ redirectTo: "/login" })}
      className={cn("inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-silver-dim transition-colors hover:bg-white/5 hover:text-silver-bright", className)}
    >
      <LogOut className="size-4" />
      {!compact && "Sign out"}
    </button>
  );
}
