import type { Metadata } from "next";
import { KeyRound, Link2, ShieldCheck, Trash2, UserRound } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { env } from "@/lib/env";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ConnectedAccounts, DeleteAccount, PasswordForm, ProfileForm, SecurityActions } from "@/components/settings/settings-forms";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const [profile, accounts, row] = await Promise.all([
    prisma.userProfile.findUnique({ where: { userId: user.id } }),
    prisma.account.findMany({ where: { userId: user.id }, select: { provider: true } }),
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { lastLoginAt: true } }),
  ]);
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Settings" description="Your account is free forever — there's nothing to upgrade." />
      <Card>
        <CardHeader title="Profile" icon={<UserRound className="size-4" />} />
        <ProfileForm
          initial={{
            name: user.name ?? "",
            displayName: profile?.displayName ?? "",
            defaultProfileKey: profile?.defaultProfileKey ?? "",
            notifyOnComplete: profile?.notifyOnComplete ?? true,
          }}
        />
      </Card>
      <Card>
        <CardHeader title={user.hasPassword ? "Password" : "Set a password"} icon={<KeyRound className="size-4" />} />
        <PasswordForm hasPassword={user.hasPassword} />
      </Card>
      <Card>
        <CardHeader title="Connected accounts" icon={<Link2 className="size-4" />} />
        <ConnectedAccounts googleEnabled={env.googleEnabled} googleConnected={accounts.some((a) => a.provider === "google")} hasPassword={user.hasPassword} />
      </Card>
      <Card>
        <CardHeader title="Account security" icon={<ShieldCheck className="size-4" />} />
        <dl className="mb-5 grid gap-3 text-sm sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-night px-4 py-3">
            <dt className="text-silver-dim">Email</dt>
            <dd className="flex items-center gap-2 truncate text-silver-bright">
              {user.email} {user.emailVerified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Unverified</Badge>}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-night px-4 py-3">
            <dt className="text-silver-dim">Last sign-in</dt>
            <dd className="text-silver-bright">{formatDate(row.lastLoginAt)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-night px-4 py-3">
            <dt className="text-silver-dim">Member since</dt>
            <dd className="text-silver-bright">{formatDate(user.createdAt)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-night px-4 py-3">
            <dt className="text-silver-dim">Access</dt>
            <dd className="font-semibold text-volt-bright">All features · free forever</dd>
          </div>
        </dl>
        <SecurityActions />
      </Card>
      <Card className="border-danger/30">
        <CardHeader title="Delete account" icon={<Trash2 className="size-4" />} />
        <DeleteAccount hasPassword={user.hasPassword} />
      </Card>
    </div>
  );
}
