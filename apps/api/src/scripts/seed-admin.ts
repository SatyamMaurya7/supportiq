import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "@supportiq/db";

async function main() {
  const email = (process.env.SUPERADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD ?? "";

  if (!email || password.length < 10) {
    console.error("Set SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD (10+ chars) in .env");
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.user.upsert({
    where: { email },
    update: { isSuperAdmin: true, isActive: true, passwordHash },
    create: { email, name: "Platform Admin", passwordHash, isSuperAdmin: true },
  });

  console.log(`Super Admin ready: ${email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());