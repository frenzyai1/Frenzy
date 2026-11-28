import NextAuth, { CredentialsSignin } from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { env, isAdminEmail } from "@/lib/env";
import { emailSchema, verifyPassword } from "@/lib/password";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request";
import { logEvent } from "@/lib/events";

class LoginError extends CredentialsSignin {
  constructor(code: "email_not_verified" | "account_disabled" | "rate_limited") {
    super();
    this.code = code;
  }
}

// Constant-cost hash used when the account doesn't exist, so response timing doesn't reveal registered emails.
const DUMMY_HASH = "$2b$12$1OGqRBlq0BWEA5c82eH23euv6wJ793ddp0T6RFMwo.mxtKj02A28S";

const credentialsSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });

const providers: Provider[] = [
  Credentials({
    credentials: { email: { label: "Email", type: "email" }, password: { label: "Password", type: "password" } },
    async authorize(raw, request) {
      const parsed = credentialsSchema.safeParse(raw);
      if (!parsed.success) return null;
      const { email, password } = parsed.data;
      const ip = getClientIp(request.headers);

      const [perAccount, perIp] = await Promise.all([
        rateLimit("login", `${ip}:${email}`, 10, 15 * 60),
        rateLimit("login-ip", ip, 60, 15 * 60),
      ]);
      if (!perAccount.ok || !perIp.ok) {
        await logEvent({ level: "WARN", category: "AUTH", message: "Login rate limit hit", details: { ip, email } });
        throw new LoginError("rate_limited");
      }

      const user = await prisma.user.findUnique({ where: { email } });
      if (!user?.passwordHash) {
        await verifyPassword(password, DUMMY_HASH);
        return null;
      }
      if (!(await verifyPassword(password, user.passwordHash))) return null;
      if (user.disabledAt) throw new LoginError("account_disabled");
      if (env.requireEmailVerification && !user.emailVerified) throw new LoginError("email_not_verified");
      return { id: user.id, email: user.email, name: user.name, image: user.image };
    },
  }),
];

if (env.googleEnabled) {
  providers.push(
    Google({
      // Google only returns verified addresses here (checked again in the signIn callback),
      // so linking to an existing account with the same email is safe.
      allowDangerousEmailAccountLinking: true,
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers,
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  trustHost: true,
  pages: { signIn: "/login", error: "/login" },
  logger: {
    error(error) {
      // A rejected credentials sign-in (wrong password, unverified email, disabled account, rate
      // limit) is expected user behaviour, not a server fault: log one concise line with the
      // reason code instead of "[auth][error] CredentialsSignin" plus a stack trace.
      const type = (error as Error & { type?: string }).type;
      if (error instanceof CredentialsSignin || type === "CredentialsSignin") {
        console.warn(`[auth] credentials sign-in rejected (${(error as CredentialsSignin).code ?? "credentials"})`);
        return;
      }
      console.error("[auth][error]", error);
    },
  },
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return true;
      const email = typeof profile?.email === "string" ? profile.email.toLowerCase() : null;
      if (!email || profile?.email_verified !== true) return "/login?error=google_unverified";
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing?.disabledAt) return "/login?error=account_disabled";
      if (existing && !existing.emailVerified) {
        // An unverified password account exists for this address. The verified Google owner
        // takes over: discard the unverified password and invalidate any sessions.
        await prisma.user.update({
          where: { id: existing.id },
          data: { emailVerified: new Date(), passwordHash: null, sessionVersion: { increment: 1 } },
        });
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user?.id) {
        let db = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, sessionVersion: true, email: true } });
        if (db && db.role !== "ADMIN" && isAdminEmail(db.email)) {
          db = await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" }, select: { role: true, sessionVersion: true, email: true } });
        }
        token.sub = user.id;
        token.role = db?.role ?? "USER";
        token.sv = db?.sessionVersion ?? 0;
      }
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      session.user.role = token.role ?? "USER";
      session.sv = token.sv ?? 0;
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      if (!user.id) return;
      await prisma.userProfile.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
      if (isAdminEmail(user.email)) await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
    },
    async linkAccount({ user, account }) {
      if (account.provider === "google" && user.id) {
        await prisma.user.updateMany({ where: { id: user.id, emailVerified: null }, data: { emailVerified: new Date() } });
      }
    },
    async signIn({ user }) {
      if (user.id) await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }).catch(() => undefined);
    },
  },
});
