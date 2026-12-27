import "dotenv/config";
import { prisma, TicketStatus, TicketCategory, TicketPriority } from "@supportiq/db";
if (process.env.NODE_ENV === "production") {
  console.error("Demo seed is disabled in production");
  process.exit(1);
}
const email = (process.argv[2] ?? "owner@test.com").toLowerCase();
const DAY = 86400000;
const MIN = 60000;
const rnd = (n: number) => Math.floor(Math.random() * n);
const pick = <T>(a: readonly T[]): T => a[rnd(a.length)];
const cap = (t: number) => new Date(Math.min(t, Date.now()));
const NAMES = [
  "Aarav Sharma",
  "Priya Singh",
  "Rohan Gupta",
  "Ananya Verma",
  "Vikram Yadav",
  "Sneha Mishra",
  "Karan Patel",
  "Neha Joshi",
  "Rahul Mehta",
  "Pooja Nair",
];
const TITLES = [
  "Order not delivered",
  "Refund not received",
  "Wrong item received",
  "Payment deducted twice",
  "Cannot track my order",
  "Product arrived damaged",
  "Need invoice copy",
  "Change delivery address",
];
const CATS: TicketCategory[] = ["ORDER", "PAYMENT", "DELIVERY", "PRODUCT", "RETURN_REFUND", "TECHNICAL", "GENERAL"];
const PRIS: TicketPriority[] = ["LOW", "MEDIUM", "MEDIUM", "HIGH", "URGENT"];
const STAT: TicketStatus[] = [
  "NEW",
  "OPEN",
  "OPEN",
  "IN_PROGRESS",
  "WAITING_CUSTOMER",
  "ESCALATED",
  "RESOLVED",
  "RESOLVED",
  "RESOLVED",
  "CLOSED",
  "CLOSED",
];
type Sender = "CUSTOMER" | "AI" | "AGENT" | "SYSTEM";
async function main() {
  const m = await prisma.membership.findFirst({
    where: { user: { email }, role: "OWNER", org: { status: "APPROVED" } },
    select: { orgId: true },
  });
  if (!m) throw new Error(`No approved company owned by ${email}`);
  const orgId = m.orgId;
  const staff = await prisma.membership.findMany({
    where: { orgId, isActive: true, role: { in: ["OWNER", "ADMIN", "MANAGER", "AGENT"] } },
    select: { userId: true },
  });
  const staffIds = staff.map((s) => s.userId);
  await prisma.customer.deleteMany({ where: { orgId, email: { endsWith: "@demo.supportiq" } } });
  if (process.argv.includes("--clean")) return console.log("Demo data removed");
  const customerIds: string[] = [];
  let convoCount = 0;
  let ticketCount = 0;
  async function makeTicket(
    customerId: string,
    conversationId: string | null,
    created: number,
    assignee: string | null,
  ) {
    const status = pick(STAT);
    const frMin = 5 + rnd(120);
    const done = status === "RESOLVED" || status === "CLOSED";
    const firstResponseAt = status === "NEW" ? null : cap(created + frMin * MIN);
    const resolvedAt = done ? cap(created + (frMin + 30 + rnd(3 * 24 * 60)) * MIN) : null;
    const reopenCount = done && Math.random() < 0.1 ? 1 : 0;
    const events: {
      orgId: string;
      fromStatus: TicketStatus | null;
      toStatus: TicketStatus;
      actorId: string | null;
      createdAt: Date;
    }[] = [{ orgId, fromStatus: null, toStatus: "NEW", actorId: assignee, createdAt: new Date(created) }];
    if (firstResponseAt)
      events.push({
        orgId,
        fromStatus: "NEW",
        toStatus: status === "RESOLVED" || status === "CLOSED" ? "OPEN" : status,
        actorId: assignee,
        createdAt: firstResponseAt,
      });
    if (resolvedAt)
      events.push({ orgId, fromStatus: "OPEN", toStatus: "RESOLVED", actorId: assignee, createdAt: resolvedAt });
    if (status === "CLOSED" && resolvedAt)
      events.push({
        orgId,
        fromStatus: "RESOLVED",
        toStatus: "CLOSED",
        actorId: assignee,
        createdAt: cap(resolvedAt.getTime() + 60 * MIN),
      });
    await prisma.ticket.create({
      data: {
        orgId,
        customerId,
        conversationId,
        title: pick(TITLES),
        category: pick(CATS),
        priority: pick(PRIS),
        status,
        assignedToId: assignee,
        firstResponseAt,
        resolvedAt,
        closedAt: status === "CLOSED" && resolvedAt ? cap(resolvedAt.getTime() + 60 * MIN) : null,
        reopenCount,
        createdAt: new Date(created),
        events: { create: events },
      },
    });
    ticketCount++;
  }
  for (let i = 0; i < 60; i++) {
    const roll = Math.random();
    const kind = roll < 0.55 ? "ai" : roll < 0.9 ? "human" : "waiting";
    const created =
      kind === "waiting" ? Date.now() - rnd(2 * DAY) - 10 * MIN : Date.now() - rnd(29 * DAY) - rnd(DAY) - 10 * MIN;
    const at = (min: number) => new Date(created + min * MIN);
    const msg = (senderType: Sender, body: string, min: number, userId?: string) => ({
      orgId,
      senderType,
      body,
      createdAt: at(min),
      senderUserId: userId ?? null,
    });
    const customer = await prisma.customer.create({
      data: { orgId, name: pick(NAMES), email: `demo${i}@demo.supportiq`, createdAt: new Date(created) },
      select: { id: true },
    });
    customerIds.push(customer.id);
    const agent = pick(staffIds);
    const replyMin = 10 + rnd(60);
    const closeHuman = Math.random() < 0.7;
    const convo = await prisma.conversation.create({
      data: {
        orgId,
        customerId: customer.id,
        channel: "WEB",
        createdAt: new Date(created),
        ...(kind === "ai"
          ? {
              status: "CLOSED" as const,
              mode: "AI" as const,
              closedAt: at(35),
              lastMessageAt: at(1),
              messages: {
                create: [
                  msg("CUSTOMER", "How long do refunds take?", 0),
                  msg("AI", "Refunds take 5 to 7 business days.", 1),
                ],
              },
            }
          : kind === "human"
            ? {
                status: closeHuman ? ("CLOSED" as const) : ("OPEN" as const),
                mode: "HUMAN" as const,
                assignedToId: agent,
                closedAt: closeHuman ? at(replyMin + 20 + rnd(120)) : null,
                lastMessageAt: at(replyMin),
                messages: {
                  create: [
                    msg("CUSTOMER", "My order has not arrived", 0),
                    msg("AI", "I am not sure, connecting you to a human.", 1),
                    msg("SYSTEM", "A human agent will join this chat shortly.", 2),
                    msg("AGENT", "Hi, checking this for you.", replyMin, agent),
                  ],
                },
              }
            : {
                status: "OPEN" as const,
                mode: "HUMAN_REQUESTED" as const,
                lastMessageAt: at(2),
                messages: {
                  create: [
                    msg("CUSTOMER", "I need a custom invoice", 0),
                    msg("AI", "I am not sure about this one.", 1),
                    msg("SYSTEM", "A human agent will join this chat shortly.", 2),
                  ],
                },
              }),
      },
      select: { id: true },
    });
    convoCount++;
    if (kind === "human" || (kind === "waiting" && Math.random() < 0.5)) {
      await makeTicket(customer.id, convo.id, created + 3 * MIN, kind === "human" ? agent : null);
    }
  }
  for (let i = 0; i < 12; i++) {
    await makeTicket(pick(customerIds), null, Date.now() - rnd(28 * DAY) - 15 * MIN, pick(staffIds));
  }
  console.log(`Demo data ready: ${convoCount} conversations, ${ticketCount} tickets (company of ${email})`);
}
main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
