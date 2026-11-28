import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { listUsers } from "@/lib/admin";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AdminTable, Pager, Td } from "@/components/admin/admin-table";
import { formatBytes, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Users · Admin" };

const s = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = s(sp.q);
  const role = s(sp.role);
  const status = s(sp.status);
  const data = await listUsers({ q, role, status, page: Number(s(sp.page)) || 1 });
  const href = (p: number) => `/admin/users?${new URLSearchParams({ ...(q && { q }), ...(role && { role }), ...(status && { status }), page: String(p) })}`;
  return (
    <>
      <PageHeader title="Users" description={`${data.total} account${data.total === 1 ? "" : "s"} · every account has full, free access`} />
      <Card className="p-4 sm:p-5">
        <form className="mb-4 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-silver-mute" />
            <Input name="q" defaultValue={q} placeholder="Search email or name…" className="pl-10" aria-label="Search users" />
          </div>
          <Select name="role" defaultValue={role} className="sm:w-40" aria-label="Role">
            <option value="">All roles</option>
            <option value="USER">Users</option>
            <option value="ADMIN">Admins</option>
          </Select>
          <Select name="status" defaultValue={status} className="sm:w-44" aria-label="Status">
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
            <option value="unverified">Unverified email</option>
          </Select>
          <Button type="submit" variant="secondary">
            Apply
          </Button>
        </form>
        <AdminTable head={["User", "Role", "Status", "Sign-in", "Jobs", "Storage", "Joined", "Last login"]} testId="users-table">
          {data.users.map((u) => (
            <tr key={u.id} className="border-b border-line/60 hover:bg-white/[0.02]">
              <Td first>
                <Link href={`/admin/users/${u.id}`} className="block max-w-[260px]">
                  <span className="block truncate font-medium text-silver-bright hover:text-white">{u.email}</span>
                  <span className="block truncate text-xs text-silver-mute">{u.name ?? "—"}</span>
                </Link>
              </Td>
              <Td>{u.role === "ADMIN" ? <Badge tone="volt">Admin</Badge> : <Badge>User</Badge>}</Td>
              <Td>{u.disabledAt ? <Badge tone="danger">Disabled</Badge> : u.emailVerified ? <Badge tone="success">Active</Badge> : <Badge tone="warning">Unverified</Badge>}</Td>
              <Td className="text-silver-dim">{[u.accounts.length ? u.accounts.map((a) => a.provider).join(", ") : null, "email"].filter(Boolean).join(" + ")}</Td>
              <Td className="tabular-nums text-silver">{u._count.jobs}</Td>
              <Td className="text-silver">{formatBytes(u.storageBytes)}</Td>
              <Td className="text-silver-dim">{formatDate(u.createdAt)}</Td>
              <Td last className="text-silver-dim">{formatDate(u.lastLoginAt)}</Td>
            </tr>
          ))}
        </AdminTable>
        <Pager page={data.page} pages={data.pages} href={href} />
      </Card>
    </>
  );
}
