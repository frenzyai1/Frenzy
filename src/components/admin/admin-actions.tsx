"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? "Action failed");
  return data;
}

export function ActionButton({
  url,
  method = "POST",
  body,
  label,
  confirmText,
  variant = "secondary",
  redirectTo,
  testId,
}: {
  url: string;
  method?: string;
  body?: unknown;
  label: string;
  confirmText?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  redirectTo?: string;
  testId?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant={variant}
      loading={busy}
      data-testid={testId}
      onClick={async () => {
        if (confirmText && !confirm(confirmText)) return;
        setBusy(true);
        try {
          await call(url, method, body);
          if (redirectTo) router.push(redirectTo);
          else router.refresh();
        } catch (e) {
          alert((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {label}
    </Button>
  );
}

export function DisableUserButton({ userId }: { userId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="danger"
      loading={busy}
      data-testid="disable-user"
      onClick={async () => {
        const reason = prompt("Reason for disabling this account (shown in the audit log):", "Abuse of service");
        if (reason === null) return;
        setBusy(true);
        try {
          await call(`/api/admin/users/${userId}`, "PATCH", { action: "disable", reason });
          router.refresh();
        } catch (e) {
          alert((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      Disable account
    </Button>
  );
}
