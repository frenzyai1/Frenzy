"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";

export function RegisterForm({ callbackUrl }: { callbackUrl: string }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/account/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setLoading(false);
      setError(data?.error?.message ?? "Could not create your account.");
      return;
    }
    if (data.verificationRequired) {
      setSentTo(form.email);
      setLoading(false);
      return;
    }
    const login = await signIn("credentials", { email: form.email, password: form.password, redirect: false });
    if (login?.error) {
      setLoading(false);
      setError("Account created, but automatic sign-in failed. Please sign in.");
      return;
    }
    window.location.assign(callbackUrl);
  }

  if (sentTo) {
    return (
      <div className="space-y-4 text-center" data-testid="verify-sent">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-volt/30 bg-volt/10 text-volt-bright">
          <MailCheck className="size-7" />
        </div>
        <p className="font-display text-lg font-semibold text-silver-bright">Check your inbox</p>
        <p className="text-sm text-silver-dim">
          We sent a verification link to <span className="text-silver-bright">{sentTo}</span>. Click it to activate your free account.
        </p>
      </div>
    );
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error && <Alert tone="danger">{error}</Alert>}
      <Field label="Name" htmlFor="name">
        <Input id="name" autoComplete="name" required value={form.name} onChange={set("name")} />
      </Field>
      <Field label="Email" htmlFor="email">
        <Input id="email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} />
      </Field>
      <Field label="Password" htmlFor="password" hint="At least 8 characters, including a letter and a number.">
        <Input id="password" type="password" autoComplete="new-password" required value={form.password} onChange={set("password")} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={loading}>
        Create free account
      </Button>
      <p className="text-center text-xs text-silver-mute">Free forever. No credit card, no trial, no upgrade prompts.</p>
    </form>
  );
}
