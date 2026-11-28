"use client";

import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";

const MESSAGES: Record<string, string> = {
  email_not_verified: "Please verify your email address before signing in.",
  account_disabled: "This account has been disabled. Contact support if you think this is a mistake.",
  rate_limited: "Too many sign-in attempts. Please wait 15 minutes and try again.",
  google_unverified: "Your Google account email is not verified.",
  OAuthAccountNotLinked: "This email is already linked to another sign-in method.",
  AccessDenied: "Sign-in was denied.",
  Configuration: "Sign-in is temporarily unavailable. Please try again later.",
};

export function LoginForm({ callbackUrl, initialError, notice }: { callbackUrl: string; initialError?: string; notice?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ? (MESSAGES[initialError] ?? "Sign-in failed. Please try again.") : null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resent, setResent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNeedsVerification(false);
    const res = await signIn("credentials", { email, password, redirect: false });
    if (!res || res.error) {
      setLoading(false);
      const code = res?.code && res.code !== "credentials" ? res.code : null;
      setNeedsVerification(code === "email_not_verified");
      setError(code ? (MESSAGES[code] ?? "Sign-in failed.") : "Invalid email or password.");
      return;
    }
    window.location.assign(callbackUrl);
  }

  async function resend() {
    await fetch("/api/account/resend-verification", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    setResent(true);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {notice && !error && <Alert tone="success">{notice}</Alert>}
      {error && (
        <Alert tone="danger">
          {error}
          {needsVerification && (
            <div className="mt-2">
              {resent ? (
                <span className="text-success">Verification email sent — check your inbox.</span>
              ) : (
                <button type="button" onClick={resend} className="font-medium text-volt-bright underline-offset-2 hover:underline">
                  Resend verification email
                </button>
              )}
            </div>
          )}
        </Alert>
      )}
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <div className="flex justify-end">
        <Link href="/forgot-password" className="text-sm text-volt-bright hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" size="lg" className="w-full" loading={loading}>
        Sign in
      </Button>
    </form>
  );
}
