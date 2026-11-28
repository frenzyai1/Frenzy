import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge, JobStatusBadge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { ActionButton, DisableUserButton } from "@/components/admin/admin-actions";
import { AdminTable, Td } from "@/components/admin/admin-table";
import { formatBytes, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "User · Admin" };

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      accounts: { select: { provider: true } },
      jobs: { orderBy: { createdAt: "desc" }, take: 20, include: { inputAsset: { select: { originalFilename: true } }, profile: { select: { name: true } } } },
      _count: { select: { jobs: true, downloads: true, assets: true } },
    },
  });
  if (!user) notFound();
  const storage = await prisma.videoAsset.aggregate({ where: { userId: id, status: { notIn: ["DELETED", "PENDING_UPLOAD", "FAILED"] } }, _sum: { sizeBytes: true } });
  const self = admin.id === user.id;
  const base = `/api/admin/users/${user.id}`;

  return (
    <div className="space-y-6">
      <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-sm text-silver-dim hover:text-silver-bright">
        <ArrowLeft className="size-4" /> Users
      </Link>
      <PageHeader title={user.email} description={`${user.name ?? "No name"} · joined ${formatDate(user.createdAt)}`} />
      {user.disabledAt && (
        <Alert tone="danger" title="Account disabled">
          {formatDate(user.disabledAt)}
          {user.disabledReason ? ` — ${user.disabledReason}` : ""}
        </Alert>
      )}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader title="Recent jobs" description={`${user._count.jobs} total · ${user._count.downloads} downloads`} />
          <AdminTable head={["File", "Profile", "Status", "Created", "Error"]}>
            {user.jobs.map((j) => (
              <tr key={j.id} className="border-b border-line/60">
                <Td first className="max-w-[220px] truncate text-silver-bright">{j.inputAsset.originalFilename}</Td>
                <Td className="text-silver">{j.profile.name}</Td>
                <Td><JobStatusBadge status={j.status} /></Td>
                <Td className="text-silver-dim">{formatDate(j.createdAt)}</Td>
                <Td last className="max-w-[220px] truncate text-xs text-danger">{j.errorMessage ?? ""}</Td>
              </tr>
            ))}
          </AdminTable>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Account" />
            <dl className="space-y-2.5 text-sm">
              {[
                ["Role", user.role === "ADMIN" ? <Badge key="r" tone="volt">Admin</Badge> : <Badge key="r">User</Badge>],
                ["Email", user.emailVerified ? <Badge key="e" tone="success">Verified</Badge> : <Badge key="e" tone="warning">Unverified</Badge>],
                ["Sign-in methods", [user.passwordHash ? "password" : null, ...user.accounts.map((a) => a.provider)].filter(Boolean).join(", ") || "—"],
                ["Storage", formatBytes(Number(storage._sum.sizeBytes ?? 0))],
                ["Files", String(user._count.assets)],
                ["Last login", formatDate(user.lastLoginAt)],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex items-center justify-between gap-3 border-b border-line/60 pb-2.5 last:border-0">
                  <dt className="text-silver-dim">{k}</dt>
                  <dd className="text-right text-silver-bright">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card>
            <CardHeader title="Manage account" description="All actions are recorded in the audit log." />
            <div className="flex flex-wrap gap-2">
              {!user.emailVerified && <ActionButton url={base} method="PATCH" body={{ action: "verify-email" }} label="Mark email verified" />}
              <ActionButton url={base} method="PATCH" body={{ action: "sign-out" }} label="Force sign-out" />
              {!self && (user.role === "ADMIN" ? (
                <ActionButton url={base} method="PATCH" body={{ action: "make-user" }} label="Remove admin" confirmText="Remove administrator rights?" />
              ) : (
                <ActionButton url={base} method="PATCH" body={{ action: "make-admin" }} label="Make admin" confirmText="Grant full administrator rights?" testId="make-admin" />
              ))}
              {!self && (user.disabledAt ? <ActionButton url={base} method="PATCH" body={{ action: "enable" }} label="Re-enable account" variant="outline" testId="enable-user" /> : <DisableUserButton userId={user.id} />)}
              {!self && <ActionButton url={base} method="DELETE" label="Delete user & files" variant="danger" confirmText={`Permanently delete ${user.email} and all of their files?`} redirectTo="/admin/users" />}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
