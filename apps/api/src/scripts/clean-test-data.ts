import "dotenv/config";
import { prisma } from "@supportiq/db";

const dryRun = !process.argv.includes("--yes");

async function main() {
  const users = await prisma.user.findMany({
    where: { email: { endsWith: "@test.dev" }, isSuperAdmin: false },
    select: { id: true, email: true },
  });
  const userIds = users.map((u) => u.id);

  const orgs = await prisma.organization.findMany({
    where: { memberships: { some: { userId: { in: userIds } } } },
    select: {
      id: true,
      name: true,
      memberships: { select: { user: { select: { email: true } } } },
    },
  });
  // Sirf wahi orgs jinke saare members test.dev ke hain
  const testOrgs = orgs.filter((o) => o.memberships.every((m) => m.user.email.endsWith("@test.dev")));
  const orgIds = testOrgs.map((o) => o.id);

  const saUsers = await prisma.user.findMany({
    where: { email: { endsWith: "@test.dev" }, isSuperAdmin: true },
    select: { id: true, email: true },
  });

  console.log(`Test companies (${testOrgs.length}):`, testOrgs.map((o) => o.name));
  console.log(`Test users (${users.length + saUsers.length}):`, [...users, ...saUsers].map((u) => u.email));

  if (dryRun) {
    console.log("\nDry run. Nothing was deleted. Re-run with --yes to delete.");
    return;
  }

  await prisma.auditLog.deleteMany({ where: { orgId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  const del = await prisma.user.deleteMany({
    where: { email: { endsWith: "@test.dev" } },
  });
  console.log(`\nDeleted ${orgIds.length} companies and ${del.count} users.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());