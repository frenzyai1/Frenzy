import { requireApiUser } from "@/lib/api";
import { audit } from "@/lib/audit";
import { getClientIp } from "@/lib/request";
import type { Prisma } from "@prisma/client";

/** Admin-only guard that returns an audit helper bound to the acting admin. */
export async function adminContext(req: Request) {
  const admin = await requireApiUser({ admin: true });
  const ip = getClientIp(req.headers);
  return {
    admin,
    log: (action: string, targetType?: string, targetId?: string, details?: Prisma.InputJsonValue) => audit({ actorId: admin.id, action, targetType, targetId, details, ip }),
  };
}
