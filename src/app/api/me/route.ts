import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, json, readJson, requireApiUser, route } from "@/lib/api";
import { verifyPassword } from "@/lib/password";
import { deleteUserData } from "@/lib/media";
import { logEvent } from "@/lib/events";

const profileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  displayName: z.string().trim().max(80).nullable().optional(),
  defaultProfileKey: z.enum(["quality-preservation", "tiktok-standard", "high-quality", "custom"]).nullable().optional(),
  notifyOnComplete: z.boolean().optional(),
});

export const GET = route(async () => {
  const user = await requireApiUser();
  const [profile, accounts] = await Promise.all([
    prisma.userProfile.findUnique({ where: { userId: user.id } }),
    prisma.account.findMany({ where: { userId: user.id }, select: { provider: true, createdAt: true } }),
  ]);
  return json({ user, profile, accounts });
});

export const PATCH = route(async (req) => {
  const user = await requireApiUser();
  const { name, ...profile } = profileSchema.parse(await readJson(req));
  if (name) await prisma.user.update({ where: { id: user.id }, data: { name } });
  await prisma.userProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, ...profile }, update: profile });
  return json({ ok: true });
});

/** Permanently deletes the account and every stored file. */
export const DELETE = route(async (req) => {
  const user = await requireApiUser();
  const { confirm, password } = z.object({ confirm: z.literal("DELETE"), password: z.string().optional() }).parse(await readJson(req));
  void confirm;
  if (user.hasPassword) {
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
    if (!password || !(await verifyPassword(password, row.passwordHash!))) throw new ApiError(400, "invalid_password", "Your password is incorrect.");
  }
  await deleteUserData(user.id);
  await logEvent({ level: "INFO", category: "AUTH", message: "User deleted their account", details: { userId: user.id } });
  return json({ ok: true });
});
