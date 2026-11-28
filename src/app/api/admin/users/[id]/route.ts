import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, json, readJson, route } from "@/lib/api";
import { adminContext } from "@/lib/admin-api";
import { deleteUserData } from "@/lib/media";

type Ctx = { params: Promise<{ id: string }> };

const actionSchema = z.object({
  action: z.enum(["disable", "enable", "make-admin", "make-user", "verify-email", "sign-out"]),
  reason: z.string().max(300).optional(),
});

async function assertNotLastAdmin(userId: string) {
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (target?.role === "ADMIN" && (await prisma.user.count({ where: { role: "ADMIN", disabledAt: null } })) <= 1) {
    throw new ApiError(409, "last_admin", "You can't remove the last active administrator.");
  }
}

export const PATCH = route<Ctx>(async (req, { params }) => {
  const { admin, log } = await adminContext(req);
  const { id } = await params;
  const { action, reason } = actionSchema.parse(await readJson(req));
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new ApiError(404, "not_found", "User not found.");
  if (id === admin.id && ["disable", "make-user"].includes(action)) throw new ApiError(409, "self", "You can't do that to your own account.");

  switch (action) {
    case "disable":
      await assertNotLastAdmin(id);
      await prisma.user.update({ where: { id }, data: { disabledAt: new Date(), disabledReason: reason ?? null, sessionVersion: { increment: 1 } } });
      break;
    case "enable":
      await prisma.user.update({ where: { id }, data: { disabledAt: null, disabledReason: null } });
      break;
    case "make-admin":
      await prisma.user.update({ where: { id }, data: { role: "ADMIN" } });
      break;
    case "make-user":
      await assertNotLastAdmin(id);
      await prisma.user.update({ where: { id }, data: { role: "USER", sessionVersion: { increment: 1 } } });
      break;
    case "verify-email":
      await prisma.user.update({ where: { id }, data: { emailVerified: user.emailVerified ?? new Date() } });
      break;
    case "sign-out":
      await prisma.user.update({ where: { id }, data: { sessionVersion: { increment: 1 } } });
      break;
  }
  await log(`user.${action}`, "user", id, { email: user.email, reason: reason ?? null });
  return json({ ok: true });
});

export const DELETE = route<Ctx>(async (req, { params }) => {
  const { admin, log } = await adminContext(req);
  const { id } = await params;
  if (id === admin.id) throw new ApiError(409, "self", "Delete your own account from Settings instead.");
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new ApiError(404, "not_found", "User not found.");
  await assertNotLastAdmin(id);
  await deleteUserData(id);
  await log("user.delete", "user", id, { email: user.email });
  return json({ ok: true });
});
