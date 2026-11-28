import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";

const userSelect = {
  id: true,
  email: true,
  name: true,
  image: true,
  role: true,
  emailVerified: true,
  disabledAt: true,
  sessionVersion: true,
  createdAt: true,
  passwordHash: true,
} as const;

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  role: "USER" | "ADMIN";
  emailVerified: Date | null;
  createdAt: Date;
  hasPassword: boolean;
};

/**
 * Resolves the signed-in user from the JWT *and* the database, so disabled accounts and
 * "sign out everywhere" (sessionVersion bump) take effect immediately.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await prisma.user.findUnique({ where: { id }, select: userSelect });
  if (!user || user.disabledAt) return null;
  if ((session.sv ?? 0) !== user.sessionVersion) return null;
  const { passwordHash, disabledAt: _d, sessionVersion: _s, ...rest } = user;
  return { ...rest, hasPassword: !!passwordHash };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") notFound();
  return user;
}
