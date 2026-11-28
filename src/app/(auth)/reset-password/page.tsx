import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/password-forms";
import { Alert } from "@/components/ui/alert";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const email = typeof sp.email === "string" ? sp.email : "";
  const token = typeof sp.token === "string" ? sp.token : "";
  return (
    <AuthShell title="Choose a new password" footer={<Link href="/login" className="font-medium text-volt-bright hover:underline">Back to sign in</Link>}>
      {email && token ? (
        <ResetPasswordForm email={email} token={token} />
      ) : (
        <Alert tone="danger">This reset link is incomplete. Please use the full link from your email.</Alert>
      )}
    </AuthShell>
  );
}
