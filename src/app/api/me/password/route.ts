import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, json, readJson, requireApiUser, route } from "@/lib/api";
import { hashPassword, passwordSchema, verifyPassword } from "@/lib/password";
import { rateLimit } from "@/lib/rate-limit";

/** Change the password (or set one for Google-only accounts). Signs out other sessions. */
export const POST = route(async (req) => {
  const user = await requireApiUser();
  const rl = await rateLimit("password-change", user.id, 10, 15 * 60);
  if (!rl.ok) throw new ApiError(429, "rate_limited", "Too many attempts. Please wait a few minutes.");
  const { currentPassword, newPassword } = z.object({ currentPassword: z.string().optional(), newPassword: passwordSchema }).parse(await readJson(req));
  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (row.passwordHash && (!currentPassword || !(await verifyPassword(currentPassword, row.passwordHash)))) {
    throw new ApiError(400, "invalid_password", "Your current password is incorrect.");
  }
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword), sessionVersion: { increment: 1 } } });
  return json({ ok: true, signedOut: true });
});
