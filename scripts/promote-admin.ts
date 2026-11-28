import { prisma } from "@/lib/db";

const email = process.argv[2]?.toLowerCase().trim();
if (!email) {
  console.error("Usage: npm run admin:promote -- you@example.com");
  process.exit(1);
}

prisma.user
  .update({ where: { email }, data: { role: "ADMIN" } })
  .then((u) => console.log(`${u.email} is now an administrator.`))
  .catch(() => {
    console.error(`No user with email ${email}. Register first, then run this again.`);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
