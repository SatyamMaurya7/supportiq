import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
vi.mock("../lib/ai-client", () => {
  class AiError extends Error {
    status?: number;
  }
  return {
    AiError,
    ingestDocument: vi.fn(),
    deleteDocumentVectors: vi.fn(),
    searchKnowledge: vi.fn(),
    askAssistant: vi.fn(async () => ({
      answer: "Refunds take 5-7 days.",
      needsHuman: false,
      sources: [],
      reason: "answered",
    })),
  };
});
import { prisma } from "@supportiq/db";
import { app } from "../app";
import * as ai from "../lib/ai-client";
const run = Math.random().toString(36).slice(2, 8);
const PASSWORD = "Password123!";
const OWNER_A = { name: "Owner A", email: `cha-${run}@test.dev`, password: PASSWORD, companyName: `CH A ${run}` };
const OWNER_B = { name: "Owner B", email: `chb-${run}@test.dev`, password: PASSWORD, companyName: `CH B ${run}` };
const SA = `chsa-${run}@test.dev`;
const ANALYST = `chan-${run}@test.dev`;
const ownerA = request.agent(app);
const ownerB = request.agent(app);
const sa = request.agent(app);
const analyst = request.agent(app);
let orgA = "";
let orgB = "";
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
  const inv = await ownerA.post("/team/invitations").send({ email: ANALYST, role: "ANALYST" }).expect(201);
  await analyst
    .post(`/invites/${inv.body.inviteUrl.split("/").pop()}/accept`)
    .send({ name: "An", password: PASSWORD })
    .expect(200);
});
afterAll(async () => {
  const ids = [orgA, orgB].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { in: [OWNER_A.email, OWNER_B.email, SA, ANALYST] } } });
  await prisma.$disconnect();
});
describe("chat", () => {
  it("requires login", async () => {
    await request(app).post("/chat").send({ question: "hi" }).expect(401);
  });
  it("always uses the caller's company and ignores a client-sent orgId", async () => {
    await ownerB.post("/chat").send({ question: "refund?", orgId: orgA }).expect(200);
    expect(vi.mocked(ai.askAssistant).mock.calls.at(-1)![0]).toBe(orgB);
    await ownerA.post("/chat").send({ question: "refund?" }).expect(200);
    expect(vi.mocked(ai.askAssistant).mock.calls.at(-1)![0]).toBe(orgA);
  });
  it("validates input and blocks analysts", async () => {
    await ownerA.post("/chat").send({ question: "" }).expect(400);
    await analyst.post("/chat").send({ question: "hi" }).expect(403);
  });
  it("falls back to a human offer when the AI service is down", async () => {
    vi.mocked(ai.askAssistant).mockRejectedValueOnce(new ai.AiError("down"));
    const res = await ownerA.post("/chat").send({ question: "hi" }).expect(200);
    expect(res.body.needsHuman).toBe(true);
    expect(res.body.reason).toBe("ai_unreachable");
  });
});
