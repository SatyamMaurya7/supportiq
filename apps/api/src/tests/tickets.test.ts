import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import { prisma } from "@supportiq/db";
import { app } from "../app";
import { closeIdleAiConversations } from "../lib/sweeper";

const run = Math.random().toString(36).slice(2, 8);
const PASSWORD = "Password123!";
const mk = (p: string) => ({ name: `Owner ${p}`, email: `t${p}-${run}@test.dev`, password: PASSWORD, companyName: `TK ${p} ${run}` });
const OWNER_A = mk("a");
const OWNER_B = mk("b");
const OWNER_C = mk("c");
const SA = `tsa-${run}@test.dev`;
const AGENT = `tagent-${run}@test.dev`;
const ANALYST = `tanalyst-${run}@test.dev`;

type Agent = ReturnType<typeof request.agent>;
const ownerA = request.agent(app);
const ownerB = request.agent(app);
const ownerC = request.agent(app);
const sa = request.agent(app);
const agentA = request.agent(app);
const analystA = request.agent(app);

let orgA = "";
let orgB = "";
let orgC = "";
let custA = "";
let tk = "";

const tokenFrom = (url: string) => url.split("/").pop()!;
async function joinAs(a: Agent, email: string, role: "AGENT" | "ANALYST", name: string) {
  const inv = await ownerA.post("/team/invitations").send({ email, role }).expect(201);
  await a.post(`/invites/${tokenFrom(inv.body.inviteUrl)}/accept`).send({ name, password: PASSWORD }).expect(200);
}
const patch = (a: Agent, id: string, body: object) => a.patch(`/tickets/${id}`).send(body);

beforeAll(async () => {
  orgA = (await ownerA.post("/auth/register").send(OWNER_A).expect(201)).body.user.memberships[0].org.id;
  orgB = (await ownerB.post("/auth/register").send(OWNER_B).expect(201)).body.user.memberships[0].org.id;
  orgC = (await ownerC.post("/auth/register").send(OWNER_C).expect(201)).body.user.memberships[0].org.id;
  await prisma.user.create({
    data: { email: SA, name: "SA", passwordHash: await bcrypt.hash(PASSWORD, 4), isSuperAdmin: true },
  });
  await sa.post("/auth/login").send({ email: SA, password: PASSWORD }).expect(200);
  for (const id of [orgA, orgB, orgC]) {
    await sa.patch(`/admin/organizations/${id}/status`).send({ status: "APPROVED" }).expect(200);
  }
  await joinAs(agentA, AGENT, "AGENT", "Agent One");
  await joinAs(analystA, ANALYST, "ANALYST", "Analyst One");
});

afterAll(async () => {
  const ids = [orgA, orgB, orgC].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } }); // tickets, events, chats cascade
  await prisma.user.deleteMany({
    where: { email: { in: [OWNER_A.email, OWNER_B.email, OWNER_C.email, SA, AGENT, ANALYST] } },
  });
  await prisma.$disconnect();
});

describe("tickets", () => {
  it("creates a NEW ticket with its first history entry", async () => {
    custA = (await ownerA.post("/customers").send({ name: "Tick Cust", email: `tc-${run}@shop.dev` }).expect(201))
      .body.customer.id;
    const res = await ownerA
      .post("/tickets")
      .send({ customerId: custA, title: "Order not delivered", category: "DELIVERY", priority: "HIGH" })
      .expect(201);
    tk = res.body.ticket.id;
    expect(res.body.ticket.status).toBe("NEW");

    const d = await ownerA.get(`/tickets/${tk}`).expect(200);
    expect(d.body.events).toHaveLength(1);
    expect(d.body.events[0].toStatus).toBe("NEW");
    expect(d.body.allowedNext).toContain("OPEN");
    expect(d.body.allowedNext).not.toContain("REOPENED");
  });

  it("validates input", async () => {
    await ownerA.post("/tickets").send({ title: "No customer here" }).expect(400);
    await ownerA.post("/tickets").send({ customerId: custA, title: "x" }).expect(400);
    await ownerA.post("/tickets").send({ customerId: custA, title: "Fine title", priority: "SUPER" }).expect(400);
  });

  it("company B cannot see, change or attach to company A's tickets", async () => {
    await ownerB.get(`/tickets/${tk}`).expect(404);
    await patch(ownerB, tk, { status: "OPEN" }).expect(404);
    await ownerB.post("/tickets").send({ customerId: custA, title: "hack ticket" }).expect(404);
    const list = await ownerB.get("/tickets?scope=all").expect(200);
    expect(list.body.tickets).toHaveLength(0);
  });

  it("enforces the lifecycle, keeps identity on reopen and logs every change", async () => {
    await patch(ownerA, tk, { status: "REOPENED" }).expect(409);

    const opened = await patch(ownerA, tk, { status: "OPEN" }).expect(200);
    expect(opened.body.ticket.firstResponseAt).toBeTruthy();

    const resolved = await patch(ownerA, tk, { status: "RESOLVED", note: "Courier delivered" }).expect(200);
    expect(resolved.body.ticket.resolvedAt).toBeTruthy();
    await patch(ownerA, tk, { status: "IN_PROGRESS" }).expect(409);

    const re = await patch(ownerA, tk, { status: "REOPENED" }).expect(200);
    expect(re.body.ticket.id).toBe(tk);
    expect(re.body.ticket.reopenCount).toBe(1);
    expect(re.body.ticket.resolvedAt).toBeNull();

    await patch(ownerA, tk, { status: "IN_PROGRESS" }).expect(200);
    await patch(ownerA, tk, { status: "RESOLVED" }).expect(200);
    await patch(ownerA, tk, { status: "CLOSED" }).expect(200);

    const d = await ownerA.get(`/tickets/${tk}`).expect(200);
    expect(d.body.events.map((e: { toStatus: string }) => e.toStatus)).toEqual([
      "NEW", "OPEN", "RESOLVED", "REOPENED", "IN_PROGRESS", "RESOLVED", "CLOSED",
    ]);
    expect(d.body.events[2].note).toBe("Courier delivered");
    expect(d.body.events[2].actor.name).toBe("Owner a");
    expect(d.body.ticket.closedAt).toBeTruthy();
  });

  it("roles: analyst reads only; agent can work tickets but not see analytics", async () => {
    await analystA.get("/tickets?scope=all").expect(200);
    await analystA.post("/tickets").send({ customerId: custA, title: "Not allowed" }).expect(403);
    await patch(analystA, tk, { priority: "LOW" }).expect(403);
    await patch(agentA, tk, { priority: "LOW" }).expect(200);
    await agentA.get("/analytics").expect(403);
    await analystA.get("/analytics").expect(200);
  });

  it("assignment only works for active staff of the same company", async () => {
    const agent = await prisma.user.findUniqueOrThrow({ where: { email: AGENT } });
    const analyst = await prisma.user.findUniqueOrThrow({ where: { email: ANALYST } });
    const other = await prisma.user.findUniqueOrThrow({ where: { email: OWNER_B.email } });
    const ok = await patch(ownerA, tk, { assignedToId: agent.id }).expect(200);
    expect(ok.body.ticket.assignedTo.name).toBe("Agent One");
    await patch(ownerA, tk, { assignedToId: analyst.id }).expect(400);
    await patch(ownerA, tk, { assignedToId: other.id }).expect(400);
  });

  it("an agent reply in the linked chat records the first response", async () => {
    const cv = await ownerA.post("/conversations").send({ customerId: custA, message: "Where is it?" }).expect(201);
    const cid = cv.body.conversation.id;
    const t = await ownerA.post("/tickets").send({ conversationId: cid, title: "From the chat" }).expect(201);
    expect(t.body.ticket.customer.id).toBe(custA);
    expect(t.body.ticket.firstResponseAt).toBeNull();

    await agentA.post(`/conversations/${cid}/messages`).send({ body: "Looking into it" }).expect(201);
    const after = await ownerA.get(`/tickets/${t.body.ticket.id}`).expect(200);
    expect(after.body.ticket.firstResponseAt).toBeTruthy();
  });
});

describe("analytics", () => {
  it("computes exact numbers from real records, including the idle auto-close", async () => {
    const cust = await prisma.customer.create({ data: { orgId: orgC, name: "C Cust" } });
    const owner = await prisma.user.findUniqueOrThrow({ where: { email: OWNER_C.email } });
    const old = new Date(Date.now() - 2 * 3600_000);

    // c1: AI ne jawab diya, customer idle -> sweeper close karega (AI-resolved)
    const c1 = await prisma.conversation.create({
      data: {
        orgId: orgC, customerId: cust.id, lastMessageAt: old,
        messages: { create: [
          { orgId: orgC, senderType: "CUSTOMER", body: "hi" },
          { orgId: orgC, senderType: "AI", body: "hello" },
        ] },
      },
    });
    // c2: AI + human, closed (human-resolved, handed over)
    await prisma.conversation.create({
      data: {
        orgId: orgC, customerId: cust.id, status: "CLOSED", closedAt: new Date(), mode: "HUMAN",
        messages: { create: [
          { orgId: orgC, senderType: "CUSTOMER", body: "help" },
          { orgId: orgC, senderType: "AI", body: "not sure" },
          { orgId: orgC, senderType: "AGENT", senderUserId: owner.id, body: "on it" },
        ] },
      },
    });
    // c3: sirf customer ka message, AI ne kuch nahi kiya -> sweeper ko haath nahi lagana
    const c3 = await prisma.conversation.create({
      data: {
        orgId: orgC, customerId: cust.id, lastMessageAt: old,
        messages: { create: [{ orgId: orgC, senderType: "CUSTOMER", body: "anyone?" }] },
      },
    });

    expect(await closeIdleAiConversations(30 * 60_000, orgC)).toBe(1);
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: c1.id } })).status).toBe("CLOSED");
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: c3.id } })).status).toBe("OPEN");

    const t1 = await ownerC.post("/tickets").send({ customerId: cust.id, title: "Ticket one", category: "ORDER" }).expect(201);
    await ownerC.post("/tickets").send({ customerId: cust.id, title: "Ticket two", category: "PAYMENT" }).expect(201);
    await patch(ownerC, t1.body.ticket.id, { status: "RESOLVED" }).expect(200);

    const res = await ownerC.get("/analytics?range=7d").expect(200);
    const { tickets, conversations, series } = res.body;
    expect(tickets.total).toBe(2);
    expect(tickets.resolved).toBe(1);
    expect(tickets.byStatus.RESOLVED).toBe(1);
    expect(tickets.byStatus.NEW).toBe(1);
    expect(tickets.byCategory.ORDER).toBe(1);
    expect(tickets.openNow).toBe(1);
    expect(typeof tickets.avgResolutionSec).toBe("number");
    expect(typeof tickets.avgFirstResponseSec).toBe("number");

    expect(conversations.total).toBe(3);
    expect(conversations.aiHandled).toBe(2);
    expect(conversations.humanHandled).toBe(1);
    expect(conversations.handedOver).toBe(1);
    expect(conversations.aiResolved).toBe(1);
    expect(conversations.humanResolved).toBe(1);
    expect(conversations.aiResolutionRate).toBe(50);
    expect(conversations.handoverRate).toBe(50);

    expect(series).toHaveLength(7);
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    expect(series.at(-1).day).toBe(today);
    expect(series.at(-1).tickets).toBe(2);
    expect(res.body.agents.some((a: { name: string; replies: number }) => a.name === "Owner c" && a.replies === 1)).toBe(true);
  });

  it("never mixes in another company's numbers", async () => {
    const res = await ownerB.get("/analytics?range=30d").expect(200);
    expect(res.body.tickets.total).toBe(0);
    expect(res.body.conversations.total).toBe(0);
    expect(res.body.agents).toHaveLength(0);
  });

  it("rejects invalid ranges", async () => {
    await ownerC.get("/analytics?range=custom").expect(400);
    await ownerC.get("/analytics?range=custom&from=2026-02-10&to=2026-01-01").expect(400);
    await ownerC.get("/analytics?range=forever").expect(400);
    await ownerC.get("/analytics?range=custom&from=2026-01-01&to=2026-01-31").expect(200);
  });
});