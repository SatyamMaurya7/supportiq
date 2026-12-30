import "dotenv/config";
import { prisma } from "@supportiq/db";

const plans = [
  { name: "Free", maxMembers: 5, monthlyAiReplies: 100, maxDocuments: 10 },
  { name: "Pro", maxMembers: 25, monthlyAiReplies: 5000, maxDocuments: 200 },
];

async function main() {
  for (const p of plans) {
    await prisma.plan.upsert({ where: { name: p.name }, create: p, update: p });
  }
  console.log("Plans ready: Free, Pro");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());