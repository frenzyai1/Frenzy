import { z } from "zod";
import { prisma } from "@/lib/db";
import { json, readJson, requireApiUser, route } from "@/lib/api";

export const GET = route(async () => {
  const user = await requireApiUser();
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return json({ items, unread });
});

/** Mark notifications as read (all when no ids are given). */
export const POST = route(async (req) => {
  const user = await requireApiUser();
  const { ids } = z.object({ ids: z.array(z.string()).max(100).optional() }).parse(await readJson(req));
  await prisma.notification.updateMany({ where: { userId: user.id, readAt: null, ...(ids ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
  return json({ ok: true });
});
