import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { env, isAdminEmail } from "@/lib/env";
import { emailSchema, hashPassword, passwordSchema } from "@/lib/password";
import { consumeToken, createToken } from "@/lib/tokens";
import { sendPasswordResetEmail, sendVerificationEmail } from "@/lib/mail";
import { ApiError } from "@/lib/errors";
import { logEvent } from "@/lib/events";
import type { StageTimer } from "@/lib/logger";

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  email: emailSchema,
  password: passwordSchema,
});

/**
 * Sends an account email without letting a mail outage break the surrounding flow (or reveal,
 * through a different response, whether the account exists). Failures are logged for admins
 * under Errors & events; users can request the email again.
 */
async function sendAccountEmail(kind: "verification" | "password reset", userId: string, send: () => Promise<void>): Promise<boolean> {
  try {
    await send();
    return true;
  } catch (err) {
    const e = err as { name?: string; code?: string; message?: string };
    console.error(`[mail] ${kind} email failed: ${e.name ?? "Error"}${e.code ? ` (${e.code})` : ""}`);
    await logEvent({ level: "ERROR", category: "AUTH", message: `Could not send ${kind} email: ${e.code ?? e.name ?? "error"}`, userId, details: { error: (e.message ?? "").slice(0, 300) } });
    return false;
  }
}

/** Creates the user, or returns null when the email is already taken (unique constraint). */
async function createUserUnlessTaken(data: Prisma.UserCreateInput) {
  try {
    return await prisma.user.create({ data });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return null;
    throw err;
  }
}

const noopTimer: StageTimer = { step: (_stage, fn) => fn(), done: () => undefined, fail: () => undefined };

/**
 * Creates a free account. Responses never reveal whether an email is already registered.
 * Returns whether the caller must verify the email before signing in.
 */
export async function registerUser(input: unknown, trace: StageTimer = noopTimer) {
  const { name, email, password } = registerSchema.parse(input);
  const existing = await trace.step("find_user", () => prisma.user.findUnique({ where: { email } }));
  if (existing) {
    if (!existing.emailVerified && existing.passwordHash && env.requireEmailVerification) {
      const token = await trace.step("create_token", () => createToken("verify", email));
      await trace.step("send_email", () => sendAccountEmail("verification", existing.id, () => sendVerificationEmail(email, token)));
    }
    return { verificationRequired: env.requireEmailVerification, created: false };
  }
  const passwordHash = await trace.step("hash_password", () => hashPassword(password));
  const user = await trace.step("create_user", () =>
    createUserUnlessTaken({
      name,
      email,
      passwordHash,
      role: isAdminEmail(email) ? "ADMIN" : "USER",
      emailVerified: env.requireEmailVerification ? null : new Date(),
      profile: { create: { displayName: name } },
    }),
  );
  // A concurrent request (e.g. a double-submit) registered this email first: answer exactly
  // like the "already registered" branch so the response stays uniform.
  if (!user) return { verificationRequired: env.requireEmailVerification, created: false };
  if (env.requireEmailVerification) {
    const token = await trace.step("create_token", () => createToken("verify", email));
    await trace.step("send_email", () => sendAccountEmail("verification", user.id, () => sendVerificationEmail(email, token)));
  }
  return { verificationRequired: env.requireEmailVerification, created: true };
}

export async function resendVerification(emailRaw: string) {
  const email = emailSchema.parse(emailRaw);
  const user = await prisma.user.findUnique({ where: { email } });
  if (user && !user.emailVerified) {
    const token = await createToken("verify", email);
    await sendAccountEmail("verification", user.id, () => sendVerificationEmail(email, token));
  }
}

export async function verifyEmail(emailRaw: string, token: string): Promise<boolean> {
  const parsed = emailSchema.safeParse(emailRaw);
  if (!parsed.success || !token) return false;
  const email = parsed.data;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return false;
  if (user.emailVerified) return true;
  const ok = await consumeToken("verify", email, token);
  if (!ok) return false;
  await prisma.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
  return true;
}

export async function requestPasswordReset(emailRaw: string) {
  const email = emailSchema.parse(emailRaw);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.disabledAt) return;
  const token = await createToken("reset", email);
  await sendAccountEmail("password reset", user.id, () => sendPasswordResetEmail(email, token));
}

export const resetSchema = z.object({ email: emailSchema, token: z.string().min(10).max(200), password: passwordSchema });

export async function resetPassword(input: unknown) {
  const { email, token, password } = resetSchema.parse(input);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await consumeToken("reset", email, token))) {
    throw new ApiError(400, "invalid_token", "This reset link is invalid or has expired. Request a new one.");
  }
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(password),
      // Completing a reset proves ownership of the inbox.
      emailVerified: user.emailVerified ?? new Date(),
      // Sign out every existing session.
      sessionVersion: { increment: 1 },
    },
  });
}
