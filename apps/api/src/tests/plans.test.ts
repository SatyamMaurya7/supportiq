import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";

vi.mock("../lib/ai-client", () => {
  class AiError extends Error {
    status?: number;
  }
  return {
    AiError,
    ingestDocument: vi.fn(async () => ({ chunkCount: 1 })),
    deleteDocumentVectors: vi.fn(async () => undefined),
    searchKnowledge: vi.fn(),
    askAssistant: vi.fn(async () => ({ answer: "Bot answer", needsHuman: false, sources: [], reason: "answered" })),
  };
});

import { prisma } from "@supportiq/db";
import { app } from "../app";
import * as ai from "../lib/ai-client";

const run = Math.random().toString(36).slice(2, 8);
const PASSWORD = "Password123!";
const OWNER_A = { name: "Owner A", email: `pa-${run}@test.dev`, password: PASSWORD, companyName: `PL A ${run}` };
const OWNER_B = { name: "Owner B", email: `pb-${run}@test.dev`, password: PASSWORD, companyName: `PL B ${run}` };
const SA = `psa-${run}@test.dev`;

const ownerA = request.agent(app);
const ownerB = request.agent(app);
const sa = request.agent(app);

const SITE = "https://plan.test";
let orgA = "";
let orgB = "";
let keyA = "";
let tinyId = "";
let bigId = "";
let token = "";

const send = (body: string) => {
  const r = request(app).post("/widget/messages").set("Origin", SITE);
  if (token) r.set("x-visitor-token", token);
  return r.send({ key: keyA, body });
};
const botCalls = () => vi.mocked(ai.askAssistant).mock.calls.length;

beforeAll(async () => {
  orgA = (await ownerA.post("/auth/register").send(OWNER_A).expect(201)).body.user.memberships[0].org.id;
  orgB = (await ownerB.post("/auth/register").send(OWNER_B).expect(201)).body.user.memberships[0].org.id;
  await prisma.user.create({
    data: { email: SA, name: "SA", passwordHash: await bcrypt.hash(PASSWORD, 4), isSuperAdmin: true },
  });
  await sa.post("/auth/login").send({ email: SA, password: PASSWORD }).expect(200);
  for (const id of [orgA, orgB]) {
    await sa.patch(`/admin/organizations/${id}/status`).send({ status: "APPROVED" }).expect(200);
  }
  keyA = (await ownerA.get("/org/widget").expect(200)).body.widget.widgetKey;
  await ownerA.put("/org/widget").send({ enabled: true, allowedDomains: ["plan.test"] }).expect(200);
});

afterAll(async () => {
  const ids = [orgA, orgB].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  await prisma.plan.deleteMany({ where: { id: { in: [tinyId, bigId].filter(Boolean) } } });
  await prisma.user.deleteMany({ where: { email: { in: [OWNER_A.email, OWNER_B.email, SA] } } });
  await prisma.$disconnect();
});

describe("super admin platform views", () => {
  it("are closed to company users", async () => {
    await ownerA.get("/admin/overview").expect(403);
    await ownerA.get("/admin/health").expect(403);
    await ownerA.get("/admin/plans").expect(403);
    await ownerA.get(`/admin/organizations/${orgB}`).expect(403);
    await request(app).get("/admin/overview").expect(401);
  });

  it("overview returns real platform totals", async () => {
    const r = await sa.get("/admin/overview").expect(200);
    expect(r.body.companies.total).toBeGreaterThanOrEqual(2);
    expect(r.body.companies.byStatus.APPROVED).toBeGreaterThanOrEqual(2);
    expect(r.body.users).toBeGreaterThanOrEqual(2);
    expect(typeof r.body.aiReplies.thisMonth).toBe("number");
    expect(Array.isArray(r.body.topCompanies)).toBe(true);
  });

  it("health reports the database", async () => {
    const r = await sa.get("/admin/health").expect(200);
    expect(r.body.api).toBe("up");
    expect(r.body.db).toBe("up");
    expect(["up", "down"]).toContain(r.body.ai);
  });

  it("company detail shows default Free limits when no plan is assigned", async () => {
    const r = await sa.get(`/admin/organizations/${orgB}`).expect(200);
    expect(r.body.plan).toMatchObject({ name: "Free", maxMembers: 5, assigned: false });
    expect(r.body.members).toHaveLength(1);
    expect(r.body.members[0].user.email).toBe(OWNER_B.email);
    expect(r.body.usage.members).toBe(1);
    await sa.get("/admin/organizations/does-not-exist").expect(404);
  });
});

describe("plans", () => {
  it("validates plans and rejects duplicate names", async () => {
    const body = { name: `Tiny ${run}`, maxMembers: 2, monthlyAiReplies: 2, maxDocuments: 1 };
    await sa.post("/admin/plans").send({ ...body, maxMembers: 0 }).expect(400);
    await sa.post("/admin/plans").send({ ...body, name: "x" }).expect(400);
    const ok = await sa.post("/admin/plans").send(body).expect(201);
    tinyId = ok.body.plan.id;
    await sa.post("/admin/plans").send(body).expect(409);
  });

  it("assigns a plan and rejects unknown plans or companies", async () => {
    await sa.patch(`/admin/organizations/${orgA}/plan`).send({ planId: tinyId }).expect(200);
    await sa.patch(`/admin/organizations/${orgA}/plan`).send({ planId: "nope" }).expect(404);
    await sa.patch(`/admin/organizations/missing/plan`).send({ planId: tinyId }).expect(404);
    await ownerA.patch(`/admin/organizations/${orgA}/plan`).send({ planId: tinyId }).expect(403);

    const r = await sa.get(`/admin/organizations/${orgA}`).expect(200);
    expect(r.body.plan).toMatchObject({ name: `Tiny ${run}`, maxMembers: 2, assigned: true });
  });

  it("blocks invites over the member limit and counts pending invites", async () => {
    await ownerA.post("/team/invitations").send({ email: `i1-${run}@test.dev`, role: "AGENT" }).expect(201);
    const r = await ownerA.post("/team/invitations").send({ email: `i2-${run}@test.dev`, role: "AGENT" }).expect(403);
    expect(r.body.code).toBe("plan_limit");

    const u = await ownerA.get("/org/usage").expect(200);
    expect(u.body.usage.members).toBe(2);
    expect(u.body.limits.members).toBe(2);
  });

  it("blocks documents over the limit", async () => {
    const doc = (title: string) =>
      ownerA.post("/knowledge/documents/text").send({ title, content: "Refunds are accepted within seven days of delivery." });
    await doc("First doc").expect(202);
    const r = await doc("Second doc").expect(403);
    expect(r.body.code).toBe("plan_limit");
  });

  it("stops the bot at the monthly AI limit and hands over to a human", async () => {
    const first = await send("hello there").expect(201);
    token = first.body.token;
    await send("how long is delivery").expect(201);
    expect(botCalls()).toBe(2);

    const third = await send("and refunds?").expect(201);
    expect(botCalls()).toBe(2);
    const bot = third.body.messages.filter((m: { senderType: string }) => m.senderType === "AI").at(-1);
    expect(bot.body).toContain("monthly limit");

    const c = await prisma.conversation.findFirstOrThrow({ where: { orgId: orgA }, orderBy: { createdAt: "desc" } });
    expect(c.mode).toBe("HUMAN_REQUESTED");
  });

  it("a bigger plan lifts the limits", async () => {
    const big = await sa
      .post("/admin/plans")
      .send({ name: `Big ${run}`, maxMembers: 50, monthlyAiReplies: 50, maxDocuments: 50 })
      .expect(201);
    bigId = big.body.plan.id;
    await sa.patch(`/admin/organizations/${orgA}/plan`).send({ planId: bigId }).expect(200);
    await ownerA.post("/team/invitations").send({ email: `i2-${run}@test.dev`, role: "AGENT" }).expect(201);
    await ownerA
      .post("/knowledge/documents/text")
      .send({ title: "Third doc", content: "Shipping takes three to five business days." })
      .expect(202);
  });

  it("usage and plan data never leak across companies", async () => {
    await ownerB.get("/org/usage").expect(200);
    const u = await ownerB.get("/org/usage").expect(200);
    expect(u.body.usage.members).toBe(1);
    expect(u.body.usage.documents).toBe(0);
    expect(u.body.plan).toBe("Free");
  });
});