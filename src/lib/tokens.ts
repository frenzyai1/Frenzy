import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

export type TokenPurpose = "verify" | "reset";

const TTL_MS: Record<TokenPurpose, number> = {
  verify: 24 * 60 * 60 * 1000,
  reset: 60 * 60 * 1000,
};

function hash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a single-use token. Only the SHA-256 hash is stored; the raw token goes in the email link. */
export async function createToken(purpose: TokenPurpose, email: string): Promise<string> {
  const identifier = `${purpose}:${email.toLowerCase()}`;
  const raw = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.verificationToken.deleteMany({ where: { identifier } }),
    prisma.verificationToken.create({
      data: { identifier, token: hash(raw), expires: new Date(Date.now() + TTL_MS[purpose]) },
    }),
  ]);
  return raw;
}

/** Validates and deletes a single-use token. Returns true only for an unexpired match. */
export async function consumeToken(purpose: TokenPurpose, email: string, raw: string): Promise<boolean> {
  const identifier = `${purpose}:${email.toLowerCase()}`;
  const record = await prisma.verificationToken.findUnique({
    where: { identifier_token: { identifier, token: hash(raw) } },
  });
  if (!record) return false;
  await prisma.verificationToken.delete({ where: { identifier_token: { identifier, token: record.token } } });
  return record.expires.getTime() > Date.now();
}
