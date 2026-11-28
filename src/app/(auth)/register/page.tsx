import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell, safeCallbackUrl } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { GoogleButton, OrDivider } from "@/components/auth/google-button";
import { env } from "@/lib/env";
import { getSessionUser } from "@/lib/session";

export const metadata: Metadata = { title: "Create your free account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const callbackUrl = safeCallbackUrl(sp.callbackUrl);
  if (await getSessionUser()) redirect(callbackUrl);
  return (
    <AuthShell
      title="Create your free account"
      subtitle="Unlimited video optimization. Free forever."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-volt-bright hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      {env.googleEnabled && (
        <>
          <GoogleButton callbackUrl={callbackUrl} label="Sign up with Google" />
          <OrDivider />
        </>
      )}
      <RegisterForm callbackUrl={callbackUrl} />
    </AuthShell>
  );
}
