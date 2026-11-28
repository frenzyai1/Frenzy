import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { registerUser, requestPasswordReset, resetPassword, verifyEmail } from "@/lib/account";
import { verifyPassword } from "@/lib/password";
import { getRedis } from "@/lib/redis";
import { rateLimit } from "@/lib/rate-limit";
import { lastLinkFor, uniqueEmail } from "../helpers";

afterAll(async () => {
  await prisma.$disconnect();
  getRedis().disconnect();
});

describe("free account lifecycle", () => {
  it("registers for free with a profile and no billing state", async () => {
    const email = uniqueEmail();
    const res = await registerUser({ name: "Free User", email, password: "frenzy1234" });
    expect(res).toEqual({ verificationRequired: true, created: true });
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, include: { profile: true } });
    expect(user.role).toBe("USER");
    expect(user.emailVerified).toBeNull();
    expect(user.profile?.displayName).toBe("Free User");
    expect(await verifyPassword("frenzy1234", user.passwordHash!)).toBe(true);
    // No credit / plan / subscription columns exist on the user.
    for (const k of Object.keys(user)) expect(k).not.toMatch(/credit|plan|subscri|premium|balance/i);
  });

  it("verifies email with the emailed single-use token", async () => {
    const email = uniqueEmail();
    await registerUser({ name: "V", email, password: "frenzy1234" });
    const link = lastLinkFor(email, "verify-email");
    expect(await verifyEmail(link.email, "wrong-token")).toBe(false);
    expect(await verifyEmail(link.email, link.token)).toBe(true);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerified).not.toBeNull();
    expect(await prisma.verificationToken.count({ where: { identifier: `verify:${email}` } })).toBe(0);
  });

  it("does not reveal or overwrite existing accounts on duplicate registration", async () => {
    const email = uniqueEmail();
    await registerUser({ name: "A", email, password: "frenzy1234" });
    const res = await registerUser({ name: "B", email, password: "other12345" });
    expect(res.created).toBe(false);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.name).toBe("A");
    expect(await verifyPassword("frenzy1234", user.passwordHash!)).toBe(true);
  });

  it("promotes configured admin emails", async () => {
    await registerUser({ name: "Boss", email: "boss@frenzy.test", password: "frenzy1234" });
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "boss@frenzy.test" } })).role).toBe("ADMIN");
  });

  it("resets a password, verifies the inbox and revokes sessions", async () => {
    const email = uniqueEmail();
    await registerUser({ name: "R", email, password: "frenzy1234" });
    await requestPasswordReset(email);
    const link = lastLinkFor(email, "reset-password");
    await expect(resetPassword({ email, token: "x".repeat(20), password: "newpass1234" })).rejects.toThrow(/invalid or has expired/);
    await resetPassword({ email, token: link.token, password: "newpass1234" });
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await verifyPassword("newpass1234", user.passwordHash!)).toBe(true);
    expect(user.sessionVersion).toBe(1);
    expect(user.emailVerified).not.toBeNull();
    // Token is single-use.
    await expect(resetPassword({ email, token: link.token, password: "another1234" })).rejects.toThrow();
  });

  it("rejects weak passwords and invalid emails", async () => {
    await expect(registerUser({ name: "W", email: uniqueEmail(), password: "short" })).rejects.toThrow();
    await expect(registerUser({ name: "W", email: "not-an-email", password: "frenzy1234" })).rejects.toThrow();
  });
});

describe("rate limiter", () => {
  it("blocks bursts beyond the limit and reports retry time", async () => {
    const key = `t-${Date.now()}`;
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await rateLimit("test", key, 3, 60));
    expect(results.map((r) => r.ok)).toEqual([true, true, true, false]);
    expect(results[3]!.retryAfterSec).toBeGreaterThan(0);
  });
});

describe("registration when email delivery fails", () => {
  it("still creates the account, responds normally and records the failure for admins", async () => {
    const saved = { MAIL_TRANSPORT: process.env.MAIL_TRANSPORT, SMTP_HOST: process.env.SMTP_HOST, SMTP_PORT: process.env.SMTP_PORT };
    process.env.MAIL_TRANSPORT = "smtp";
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = "1"; // nothing listens here → connection refused
    try {
      const email = uniqueEmail("smtpdown");
      const t0 = Date.now();
      const res = await registerUser({ name: "Mail Down", email, password: "frenzy1234" });
      expect(Date.now() - t0).toBeLessThan(15_000);
      expect(res).toEqual({ verificationRequired: true, created: true });
      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(user.emailVerified).toBeNull();
      const event = await prisma.systemEvent.findFirst({ where: { userId: user.id, category: "AUTH", level: "ERROR" } });
      expect(event?.message).toMatch(/Could not send verification email/);
      expect(JSON.stringify(event)).not.toContain("frenzy1234");
    } finally {
      Object.assign(process.env, saved);
    }
  });
});

describe("concurrent registration (double submit)", () => {
  it("answers every request normally and creates exactly one account", async () => {
    const email = uniqueEmail("race");
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => registerUser({ name: "Race", email, password: "frenzy1234" })));
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const created = results.filter((r) => r.status === "fulfilled" && r.value.created).length;
    expect(created).toBe(1);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });
});
