import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { AdminTable, Td } from "@/components/admin/admin-table";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Audit log · Admin" };

export default async function AuditPage() {
  const logs = await prisma.adminAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 200, include: { actor: { select: { email: true } } } });
  return (
    <>
      <PageHeader title="Audit log" description="Every administrative action, newest first (last 200)." />
      <Card className="p-4 sm:p-5">
        {logs.length === 0 ? (
          <EmptyState title="No admin actions yet" />
        ) : (
          <AdminTable head={["When", "Admin", "Action", "Target", "Details"]} testId="audit-table">
            {logs.map((l) => (
              <tr key={l.id} className="border-b border-line/60 align-top">
                <Td first className="whitespace-nowrap text-silver-dim">{formatDate(l.createdAt)}</Td>
                <Td className="text-silver">{l.actor?.email ?? "system"}</Td>
                <Td className="font-mono text-xs text-volt-bright">{l.action}</Td>
                <Td className="text-xs text-silver-dim">{l.targetType ? `${l.targetType}${l.targetId ? `:${l.targetId.slice(-10)}` : ""}` : "—"}</Td>
                <Td last className="max-w-[340px]">
                  {l.details ? <code className="block truncate text-left text-xs text-silver-dim" title={JSON.stringify(l.details)}>{JSON.stringify(l.details)}</code> : "—"}
                </Td>
              </tr>
            ))}
          </AdminTable>
        )}
      </Card>
    </>
  );
}
