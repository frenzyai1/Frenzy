import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell, safeCallbackUrl } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { GoogleButton, OrDivider } from "@/components/auth/google-button";
import { env } from "@/lib/env";
import { getSessionUser } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function LoginPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const callbackUrl = safeCallbackUrl(sp.callbackUrl);
  if (await getSessionUser()) redirect(callbackUrl);
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const notice = sp.verified === "1" ? "Email verified — you can sign in now." : undefined;
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to your free FRENZY METHOD account."
      footer={
        <>
          New here?{" "}
          <Link href={`/register${callbackUrl !== "/dashboard" ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`} className="font-medium text-volt-bright hover:underline">
            Create a free account
          </Link>
        </>
      }
    >
      {env.googleEnabled && (
        <>
          <GoogleButton callbackUrl={callbackUrl} />
          <OrDivider />
        </>
      )}
      <LoginForm callbackUrl={callbackUrl} initialError={error} notice={notice} />
    </AuthShell>
  );
}
