import { z } from "zod";
import { prisma } from "@/lib/db";
import { env, isAdminEmail } from "@/lib/env";
import { emailSchema, hashPassword, passwordSchema } from "@/lib/password";
import { consumeToken, createToken } from "@/lib/tokens";
import { sendPasswordResetEmail, sendVerificationEmail } from "@/lib/mail";
import { ApiError } from "@/lib/errors";

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  email: emailSchema,
  password: passwordSchema,
});

/**
 * Creates a free account. Responses never reveal whether an email is already registered.
 * Returns whether the caller must verify the email before signing in.
 */
export async function registerUser(input: z.infer<typeof registerSchema>) {
  const { name, email, password } = registerSchema.parse(input);
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (!existing.emailVerified && existing.passwordHash && env.requireEmailVerification) {
      await sendVerificationEmail(email, await createToken("verify", email));
    }
    return { verificationRequired: env.requireEmailVerification, created: false };
  }
  const passwordHash = await hashPassword(password);
  await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: isAdminEmail(email) ? "ADMIN" : "USER",
      emailVerified: env.requireEmailVerification ? null : new Date(),
      profile: { create: { displayName: name } },
    },
  });
  if (env.requireEmailVerification) {
    await sendVerificationEmail(email, await createToken("verify", email));
  }
  return { verificationRequired: env.requireEmailVerification, created: true };
}

export async function resendVerification(emailRaw: string) {
  const email = emailSchema.parse(emailRaw);
  const user = await prisma.user.findUnique({ where: { email } });
  if (user && !user.emailVerified) await sendVerificationEmail(email, await createToken("verify", email));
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
  await sendPasswordResetEmail(email, await createToken("reset", email));
}

export const resetSchema = z.object({ email: emailSchema, token: z.string().min(10).max(200), password: passwordSchema });

export async function resetPassword(input: z.infer<typeof resetSchema>) {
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
