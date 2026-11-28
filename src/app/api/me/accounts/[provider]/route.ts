import { prisma } from "@/lib/db";
import { ApiError, json, requireApiUser, route } from "@/lib/api";

/** Disconnect an OAuth provider. Only allowed if another sign-in method remains. */
export const DELETE = route<{ params: Promise<{ provider: string }> }>(async (_req, { params }) => {
  const user = await requireApiUser();
  const { provider } = await params;
  const accounts = await prisma.account.findMany({ where: { userId: user.id } });
  if (!accounts.some((a) => a.provider === provider)) throw new ApiError(404, "not_found", "That account isn't connected.");
  if (!user.hasPassword && accounts.length <= 1) {
    throw new ApiError(409, "last_login_method", "Set a password first — otherwise you'd have no way to sign in.");
  }
  await prisma.account.deleteMany({ where: { userId: user.id, provider } });
  return json({ ok: true });
});
