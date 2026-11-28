import { prisma } from "@/lib/db";
import { json, requireApiUser, route } from "@/lib/api";

/** Invalidates every session (all devices) by bumping the session version embedded in JWTs. */
export const POST = route(async () => {
  const user = await requireApiUser();
  await prisma.user.update({ where: { id: user.id }, data: { sessionVersion: { increment: 1 } } });
  return json({ ok: true });
});
