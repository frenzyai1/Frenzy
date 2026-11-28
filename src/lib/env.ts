/** Small typed accessors around process.env. Kept lazy so `next build` works without secrets. */

export const env = {
  get appUrl() {
    return (process.env.APP_URL || process.env.AUTH_URL || "http://localhost:3000").replace(/\/$/, "");
  },
  get googleEnabled() {
    return Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
  },
  get requireEmailVerification() {
    return (process.env.AUTH_REQUIRE_EMAIL_VERIFICATION ?? "true").toLowerCase() !== "false";
  },
  get adminEmails(): string[] {
    return (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
  },
  get redisUrl() {
    return process.env.REDIS_URL || "redis://localhost:6379";
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
};

export function isAdminEmail(email: string | null | undefined) {
  return !!email && env.adminEmails.includes(email.toLowerCase());
}
