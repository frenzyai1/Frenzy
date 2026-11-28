import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

/**
 * Integration tests run against a dedicated, disposable test database (never the dev/prod one):
 * apply migrations, wipe rows, then seed the built-in profiles.
 */
export default async function setup() {
  const argv = process.argv.join(" ");
  if (!argv.includes("integration")) return;
  const DATABASE_URL = process.env.TEST_DATABASE_URL || "postgresql://frenzy:frenzy@localhost:5432/frenzy_test?schema=public";
  if (!/_test\b|_test\?/.test(DATABASE_URL)) throw new Error(`Refusing to wipe a non-test database: ${DATABASE_URL}`);
  const env = { ...process.env, DATABASE_URL };
  execSync("npx prisma migrate deploy", { env, stdio: "inherit" });
  const prisma = new PrismaClient({ datasourceUrl: DATABASE_URL });
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"public"."${t.tablename}"`).join(", ")} CASCADE`);
  await prisma.$disconnect();
  execSync("npx tsx prisma/seed.ts", { env, stdio: "inherit" });
}
