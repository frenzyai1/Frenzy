"use client";

import { useState } from "react";
import { signIn, signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? "Request failed");
  return data;
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const run = async (fn: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (success) setMsg({ tone: "success", text: success });
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return { busy, msg, run };
}

export function ProfileForm({ initial }: { initial: { name: string; displayName: string; defaultProfileKey: string; notifyOnComplete: boolean } }) {
  const [v, setV] = useState(initial);
  const { busy, msg, run } = useAction();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => send("/api/me", "PATCH", { ...v, displayName: v.displayName || null, defaultProfileKey: v.defaultProfileKey || null }), "Profile saved.");
      }}
    >
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="p-name">
          <Input id="p-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required maxLength={80} />
        </Field>
        <Field label="Display name" htmlFor="p-display" hint="Optional">
          <Input id="p-display" value={v.displayName} onChange={(e) => setV({ ...v, displayName: e.target.value })} maxLength={80} />
        </Field>
        <Field label="Default optimization profile" htmlFor="p-default" hint="Pre-selected in the optimizer. Leave on Auto to use the analyzer's recommendation.">
          <Select id="p-default" value={v.defaultProfileKey} onChange={(e) => setV({ ...v, defaultProfileKey: e.target.value })}>
            <option value="">Auto (analyzer recommendation)</option>
            <option value="quality-preservation">Quality Preservation</option>
            <option value="tiktok-standard">TikTok Standard</option>
            <option value="high-quality">High Quality</option>
            <option value="custom">Custom</option>
          </Select>
        </Field>
        <label className="flex items-center gap-3 self-end pb-3 text-sm text-silver">
          <input type="checkbox" checked={v.notifyOnComplete} onChange={(e) => setV({ ...v, notifyOnComplete: e.target.checked })} className="size-4 accent-[#1f8bff]" />
          Notify me when a video is ready
        </label>
      </div>
      <Button type="submit" loading={busy}>
        Save profile
      </Button>
    </form>
  );
}

export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const { busy, msg, run } = useAction();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          if (next !== confirm) throw new Error("New passwords don't match.");
          await send("/api/me/password", "POST", { currentPassword: current || undefined, newPassword: next });
          await signOut({ redirectTo: "/login?error=" });
        });
      }}
    >
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {!hasPassword && <Alert tone="info">You sign in with Google. Set a password to also sign in with email.</Alert>}
      <div className="grid gap-4 sm:grid-cols-3">
        {hasPassword && (
          <Field label="Current password" htmlFor="pw-current">
            <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </Field>
        )}
        <Field label="New password" htmlFor="pw-new">
          <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
        </Field>
        <Field label="Confirm new password" htmlFor="pw-confirm">
          <Input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </Field>
      </div>
      <p className="text-xs text-silver-mute">Changing your password signs you out on every device.</p>
      <Button type="submit" variant="secondary" loading={busy}>
        {hasPassword ? "Change password" : "Set password"}
      </Button>
    </form>
  );
}

export function ConnectedAccounts({ googleEnabled, googleConnected, hasPassword }: { googleEnabled: boolean; googleConnected: boolean; hasPassword: boolean }) {
  const { busy, msg, run } = useAction();
  return (
    <div className="space-y-4">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-night p-4">
        <div className="flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-lg bg-white">
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
              <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12Z" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-medium text-silver-bright">Google</p>
            <p className="text-xs text-silver-mute">{googleConnected ? "Connected — you can sign in with Google." : googleEnabled ? "Not connected" : "Google sign-in isn't configured on this server."}</p>
          </div>
        </div>
        {googleConnected ? (
          <Button variant="ghost" size="sm" loading={busy} disabled={!hasPassword} title={!hasPassword ? "Set a password first" : undefined} onClick={() => run(async () => { await send("/api/me/accounts/google", "DELETE"); window.location.reload(); })}>
            Disconnect
          </Button>
        ) : googleEnabled ? (
          <Button variant="secondary" size="sm" onClick={() => signIn("google", { redirectTo: "/dashboard/settings" })}>
            Connect
          </Button>
        ) : (
          <Badge>Unavailable</Badge>
        )}
      </div>
    </div>
  );
}

export function SecurityActions() {
  const { busy, msg, run } = useAction();
  return (
    <div className="space-y-3">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Button
        variant="secondary"
        loading={busy}
        onClick={() =>
          run(async () => {
            await send("/api/me/sign-out-everywhere", "POST");
            await signOut({ redirectTo: "/login" });
          })
        }
      >
        Sign out of all devices
      </Button>
    </div>
  );
}

export function DeleteAccount({ hasPassword }: { hasPassword: boolean }) {
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const { busy, msg, run } = useAction();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await send("/api/me", "DELETE", { confirm, password: password || undefined });
          await signOut({ redirectTo: "/" });
        });
      }}
    >
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <p className="text-sm text-silver-dim">This permanently deletes your account, every uploaded and optimized video in storage, and your processing history. It cannot be undone.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label='Type "DELETE" to confirm' htmlFor="del-confirm">
          <Input id="del-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
        </Field>
        {hasPassword && (
          <Field label="Password" htmlFor="del-password">
            <Input id="del-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </Field>
        )}
      </div>
      <Button type="submit" variant="danger" loading={busy} disabled={confirm !== "DELETE"}>
        Delete my account
      </Button>
    </form>
  );
}
