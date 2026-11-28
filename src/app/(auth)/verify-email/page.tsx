import type { Metadata } from "next";
import { verifyEmail } from "@/lib/account";
import { AuthShell } from "@/components/auth/auth-shell";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Verify email" };
export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const email = typeof sp.email === "string" ? sp.email : "";
  const token = typeof sp.token === "string" ? sp.token : "";
  const ok = email && token ? await verifyEmail(email, token) : false;
  return (
    <AuthShell title={ok ? "Email verified" : "Verification failed"}>
      {ok ? (
        <div className="space-y-5" data-testid="verify-ok">
          <Alert tone="success">Your account is active. Every feature is unlocked — free, forever.</Alert>
          <ButtonLink href="/login?verified=1" size="lg" className="w-full">
            Sign in
          </ButtonLink>
        </div>
      ) : (
        <div className="space-y-5">
          <Alert tone="danger">This verification link is invalid or has expired. Sign in to request a new one.</Alert>
          <ButtonLink href="/login" variant="secondary" size="lg" className="w-full">
            Go to sign in
          </ButtonLink>
        </div>
      )}
    </AuthShell>
  );
}
