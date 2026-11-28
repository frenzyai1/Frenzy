import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { BUILT_IN_PROFILES } from "../src/lib/video/profiles";

const prisma = new PrismaClient();

async function main() {
  for (const p of BUILT_IN_PROFILES) {
    await prisma.processingProfile.upsert({
      where: { key: p.key },
      create: {
        key: p.key,
        name: p.name,
        description: p.description,
        settings: p.settings,
        sortOrder: p.sortOrder,
        isBuiltIn: true,
      },
      update: { name: p.name, description: p.description, settings: p.settings, sortOrder: p.sortOrder },
    });
  }
  console.log(`Seeded ${BUILT_IN_PROFILES.length} processing profiles.`);

  // Optional bootstrap admin (only when both variables are provided).
  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase().trim();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (email && password) {
    if (password.length < 10) throw new Error("SEED_ADMIN_PASSWORD must be at least 10 characters");
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.upsert({
      where: { email },
      create: { email, name: "Administrator", role: "ADMIN", emailVerified: new Date(), passwordHash, profile: { create: {} } },
      update: { role: "ADMIN" },
    });
    console.log(`Admin account ready: ${user.email}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
