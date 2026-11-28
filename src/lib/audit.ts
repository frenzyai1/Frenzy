import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export async function audit(input: {
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Prisma.InputJsonValue;
  ip?: string;
}) {
  await prisma.adminAuditLog.create({ data: input }).catch((err) => console.error("[audit]", err.message));
}
