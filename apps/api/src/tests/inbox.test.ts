import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { prisma } from "@supportiq/db";
import { app } from "../app";
import { publish, subscribe } from "../lib/events";

const run = Math.random().toString(36).slice(2, 8);
const PASSWORD = "Password123!";

const OWNER_A = { name: "Owner A", email: `ia-${run}@test.dev`, password: PASSWORD, companyName: `IB A ${run}` };
const OWNER_B = { name: "Owner B", email: `ib-${run}@test.dev`, password: PASSWORD, companyName: `IB B ${run}` };
const SA_EMAIL = `isa-${run}@test.dev`;
const AGENT_EMAIL = `iagent-${run}@test.dev`;
const ANALYST_EMAIL = `ianalyst-${run}@test.dev`;

const ownerA = request.agent(app);
const ownerB = request.agent(app);
const superAdmin = request.agent(app);
const agentA = request.agent(app);
const analystA = request.agent(app);

let orgA = "";
let orgB = "";
let custA = "";
let convoA = "";
let server: Server;

const tokenFrom = (url: string) => url.split("/").pop()!;

async function joinAs(
  a: ReturnType<typeof request.agent>,
  email: string,
  role: "AGENT" | "ANALYST",
  name: string
) {
  const inv = await ownerA.post("/team/invitations").send({ email, role }).expect(201);
  await a
    .post(`/invites/${tokenFrom(inv.body.inviteUrl)}/accept`)
    .send({ name, password: PASSWORD })
    .expect(200);
}

beforeAll(async () => {
  const ra = await ownerA.post("/auth/register").send(OWNER_A).expect(201);
  const rb = await ownerB.post("/auth/register").send(OWNER_B).expect(201);
  orgA = ra.body.user.memberships[0].org.id;
  orgB = rb.body.user.memberships[0].org.id;

  await prisma.user.create({
    data: {
      email: SA_EMAIL,
      name: "Test SA",
      passwordHash: await bcrypt.hash(PASSWORD, 4),
      isSuperAdmin: true,
    },
  });
  await superAdmin.post("/auth/login").send({ email: SA_EMAIL, password: PASSWORD }).expect(200);
  for (const id of [orgA, orgB]) {
    await superAdmin.patch(`/admin/organizations/${id}/status`).send({ status: "APPROVED" }).expect(200);
  }

  await joinAs(agentA, AGENT_EMAIL, "AGENT", "Agent One");
  await joinAs(analystA, ANALYST_EMAIL, "ANALYST", "Analyst One");

  server = app.listen(0);
});

afterAll(async () => {
  server.closeAllConnections?.();
  server.close();
  const ids = [orgA, orgB].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } }); // customers/conversations/messages cascade
  await prisma.user.deleteMany({
    where: { email: { in: [OWNER_A.email, OWNER_B.email, SA_EMAIL, AGENT_EMAIL, ANALYST_EMAIL] } },
  });
  await prisma.$disconnect();
});

describe("inbox: customers, conversations, messages, realtime", () => {
  it("event bus delivers only to the subscribed organization", () => {
    const got: string[] = [];
    const off = subscribe("org-x", (e) => got.push(e.type));
    publish("org-y", { type: "message.created", data: {} });
    publish("org-x", { type: "conversation.created", data: {} });
    off();
    publish("org-x", { type: "message.created", data: {} });
    expect(got).toEqual(["conversation.created"]);
  });

  it("creates customers; duplicate email is 409 within a company but fine in another", async () => {
    const email = `c1-${run}@shop.dev`;
    const res = await ownerA
      .post("/customers")
      .send({ name: "Cust One", email, phone: "+919999900001" })
      .expect(201);
    custA = res.body.customer.id;

    await ownerA.post("/customers").send({ name: "Dup", email }).expect(409);
    await ownerB.post("/customers").send({ name: "Same Email Other Co", email }).expect(201);
    await ownerA.post("/customers").send({ name: "X", email: "not-an-email" }).expect(400);
  });

  it("company B cannot see company A's customers", async () => {
    const list = await ownerB.get("/customers").expect(200);
    expect(list.body.customers.every((c: { id: string }) => c.id !== custA)).toBe(true);
    await ownerB.get(`/customers/${custA}`).expect(404);
  });

  it("analyst can read customers but cannot create customers or conversations", async () => {
    await analystA.get("/customers").expect(200);
    await analystA.post("/customers").send({ name: "Nope Nope" }).expect(403);
    await analystA.post("/conversations").send({ customerId: custA }).expect(403);
  });

  it("creates a conversation with the first customer message", async () => {
    const res = await ownerA
      .post("/conversations")
      .send({ customerId: custA, message: "Where is my order?" })
      .expect(201);
    convoA = res.body.conversation.id;

    const detail = await ownerA.get(`/conversations/${convoA}`).expect(200);
    expect(detail.body.messages).toHaveLength(1);
    expect(detail.body.messages[0].senderType).toBe("CUSTOMER");

    const list = await ownerA.get("/conversations?status=OPEN").expect(200);
    const item = list.body.conversations.find((c: { id: string }) => c.id === convoA);
    expect(item.messages[0].body).toBe("Where is my order?");
  });

  it("company B cannot read, reply to, modify or attach to company A's data", async () => {
    await ownerB.post("/conversations").send({ customerId: custA }).expect(404);
    await ownerB.get(`/conversations/${convoA}`).expect(404);
    await ownerB.post(`/conversations/${convoA}/messages`).send({ body: "hack" }).expect(404);
    await ownerB.patch(`/conversations/${convoA}`).send({ status: "CLOSED" }).expect(404);

    const list = await ownerB.get("/conversations").expect(200);
    expect(list.body.conversations.every((c: { id: string }) => c.id !== convoA)).toBe(true);
  });

  it("agent can reply and add an internal note; empty messages are rejected", async () => {
    const reply = await agentA.post(`/conversations/${convoA}/messages`).send({ body: "On it" }).expect(201);
    expect(reply.body.message.senderType).toBe("AGENT");
    expect(reply.body.message.sender.name).toBe("Agent One");

    const note = await agentA
      .post(`/conversations/${convoA}/messages`)
      .send({ body: "Check courier first", isInternal: true })
      .expect(201);
    expect(note.body.message.isInternal).toBe(true);

    await agentA.post(`/conversations/${convoA}/messages`).send({ body: "   " }).expect(400);
  });

  it("analyst can read a conversation but cannot reply or change it", async () => {
    await analystA.get(`/conversations/${convoA}`).expect(200);
    await analystA.post(`/conversations/${convoA}/messages`).send({ body: "hi" }).expect(403);
    await analystA.patch(`/conversations/${convoA}`).send({ status: "CLOSED" }).expect(403);
  });

  it("assignment only works for active staff of the same company", async () => {
    const agent = await prisma.user.findUniqueOrThrow({ where: { email: AGENT_EMAIL } });
    const analyst = await prisma.user.findUniqueOrThrow({ where: { email: ANALYST_EMAIL } });
    const ownerBUser = await prisma.user.findUniqueOrThrow({ where: { email: OWNER_B.email } });

    const ok = await ownerA.patch(`/conversations/${convoA}`).send({ assignedToId: agent.id }).expect(200);
    expect(ok.body.conversation.assignedTo.name).toBe("Agent One");

    await ownerA.patch(`/conversations/${convoA}`).send({ assignedToId: analyst.id }).expect(400);
    await ownerA.patch(`/conversations/${convoA}`).send({ assignedToId: ownerBUser.id }).expect(400);

    const assignees = await ownerA.get("/conversations/assignees").expect(200);
    const ids = assignees.body.assignees.map((a: { id: string }) => a.id);
    expect(ids).toContain(agent.id);
    expect(ids).not.toContain(analyst.id);
    expect(ids).not.toContain(ownerBUser.id);

    await ownerA.patch(`/conversations/${convoA}`).send({ assignedToId: null }).expect(200);
  });

  it("closing blocks replies and reopening restores them", async () => {
    await ownerA.patch(`/conversations/${convoA}`).send({ status: "CLOSED" }).expect(200);
    await ownerA.post(`/conversations/${convoA}/messages`).send({ body: "late" }).expect(409);
    await ownerA.patch(`/conversations/${convoA}`).send({ status: "OPEN" }).expect(200);
    await ownerA.post(`/conversations/${convoA}/messages`).send({ body: "back again" }).expect(201);
  });

  it("dev endpoint simulates a customer message", async () => {
    const res = await ownerA
      .post(`/conversations/${convoA}/simulate-customer`)
      .send({ body: "Hello from customer" })
      .expect(201);
    expect(res.body.message.senderType).toBe("CUSTOMER");
  });

  it("SSE stream delivers own company's events and never another company's", async () => {
    const login = await request(app)
      .post("/auth/login")
      .send({ email: OWNER_A.email, password: PASSWORD })
      .expect(200);
    const cookie = (login.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
    const port = (server.address() as AddressInfo).port;

    const cb = await ownerB.post("/customers").send({ name: "B Customer", phone: "+911111111111" }).expect(201);
    const convB = await ownerB.post("/conversations").send({ customerId: cb.body.customer.id }).expect(201);

    const ctrl = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/realtime/stream`, {
      headers: { cookie },
      signal: ctrl.signal,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");

    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = "";
    const readUntil = async (needle: string) => {
      while (!buf.includes(needle)) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
      }
    };

    await readUntil(": connected");
    await ownerB.post(`/conversations/${convB.body.conversation.id}/messages`).send({ body: "secret-b-msg" }).expect(201);
    await ownerA.post(`/conversations/${convoA}/messages`).send({ body: "marker-a-msg" }).expect(201);
    await readUntil("marker-a-msg");
    ctrl.abort();

    expect(buf).toContain("event: message.created");
    expect(buf).toContain("marker-a-msg");
    expect(buf).not.toContain("secret-b-msg");
  });
}); 