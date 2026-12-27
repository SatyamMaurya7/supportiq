import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import crypto from "crypto";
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
      answer: "We deliver in 3 to 5 days.",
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
const OWNER_A = { name: "Owner A", email: `wa-${run}@test.dev`, password: PASSWORD, companyName: `WG A ${run}` };
const OWNER_B = { name: "Owner B", email: `wb-${run}@test.dev`, password: PASSWORD, companyName: `WG B ${run}` };
const SA = `wsa-${run}@test.dev`;
const ownerA = request.agent(app);
const ownerB = request.agent(app);
const sa = request.agent(app);
const SITE_A = "https://shop.test";
const SITE_B = "https://other.test";
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const calls = () => vi.mocked(ai.askAssistant).mock.calls.length;
let orgA = "";
let orgB = "";
let keyA = "";
let keyB = "";
let token = "";
let convoId = "";
const visitor = {
  send: (key: string, body: string, origin = SITE_A, tok = token) => {
    const r = request(app).post("/widget/messages").set("Origin", origin);
    if (tok) r.set("x-visitor-token", tok);
    return r.send({ key, body });
  },
  poll: (key: string, origin = SITE_A, tok = token) =>
    request(app).get(`/widget/messages?key=${key}`).set("Origin", origin).set("x-visitor-token", tok),
};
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
  keyB = (await ownerB.get("/org/widget").expect(200)).body.widget.widgetKey;
  await ownerA
    .put("/org/widget")
    .send({ enabled: true, greeting: "Hi!", allowedDomains: ["shop.test"] })
    .expect(200);
  await ownerB
    .put("/org/widget")
    .send({ enabled: true, allowedDomains: ["other.test"] })
    .expect(200);
});
afterAll(async () => {
  const ids = [orgA, orgB].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { in: [OWNER_A.email, OWNER_B.email, SA] } } });
  await prisma.$disconnect();
});
describe("website widget", () => {
  it("settings need login and reject bad domains", async () => {
    await request(app).get("/org/widget").expect(401);
    await ownerA
      .put("/org/widget")
      .send({ enabled: true, allowedDomains: ["https://bad.com"] })
      .expect(400);
    expect(keyA).toMatch(/^wk_[a-f0-9]{32}$/);
  });
  it("config works only for allowed origins and real keys", async () => {
    const ok = await request(app).get(`/widget/config?key=${keyA}`).set("Origin", SITE_A).expect(200);
    expect(ok.body.greeting).toBe("Hi!");
    await request(app).get(`/widget/config?key=${keyA}`).set("Origin", SITE_B).expect(403);
    await request(app).get(`/widget/config?key=${keyA}`).expect(403);
    await request(app).get("/widget/config?key=wk_00000000000000000000000000000000").set("Origin", SITE_A).expect(404);
  });
  it("first message creates a session and the AI answers using the right company", async () => {
    const res = await visitor.send(keyA, "Do you ship to Delhi?", SITE_A, "").expect(201);
    token = res.body.token;
    expect(token).toBeTruthy();
    const types = res.body.messages.map((m: { senderType: string }) => m.senderType);
    expect(types).toEqual(["CUSTOMER", "AI"]);
    expect(vi.mocked(ai.askAssistant).mock.calls.at(-1)![0]).toBe(orgA);
    const c = await prisma.conversation.findFirstOrThrow({ where: { visitorTokenHash: sha(token) } });
    convoId = c.id;
    expect(c.orgId).toBe(orgA);
    expect(c.mode).toBe("AI");
  });
  it("follow-up messages carry history to the AI", async () => {
    await visitor.send(keyA, "and how long does it take?").expect(201);
    const lastCall = vi.mocked(ai.askAssistant).mock.calls.at(-1)!;
    expect(lastCall[1]).toBe("and how long does it take?");
    expect(lastCall[2].length).toBeGreaterThanOrEqual(2);
    expect(lastCall[2][0].role).toBe("user");
  });
  it("a disallowed or missing origin cannot send", async () => {
    await visitor.send(keyA, "hi", SITE_B).expect(403);
    await request(app)
      .post("/widget/messages")
      .set("x-visitor-token", token)
      .send({ key: keyA, body: "hi" })
      .expect(403);
  });
  it("a session token never works against another company's key", async () => {
    await visitor.poll(keyB, SITE_B).expect(404);
    await visitor.send(keyB, "hi", SITE_B).expect(404);
  });
  it("low confidence moves the chat to HUMAN_REQUESTED", async () => {
    vi.mocked(ai.askAssistant).mockResolvedValueOnce({
      answer: "I'm not sure. Want a human?",
      needsHuman: true,
      sources: [],
      reason: "no_relevant_context",
    });
    const res = await visitor.send(keyA, "Can I get a custom invoice?").expect(201);
    expect(res.body.messages.map((m: { senderType: string }) => m.senderType)).toEqual(["CUSTOMER", "AI", "SYSTEM"]);
    const c = await prisma.conversation.findUniqueOrThrow({ where: { id: convoId } });
    expect(c.mode).toBe("HUMAN_REQUESTED");
  });
  it("the AI stays silent while a human is requested", async () => {
    const before = calls();
    const res = await visitor.send(keyA, "hello? anyone there").expect(201);
    expect(res.body.messages).toHaveLength(1);
    expect(calls()).toBe(before);
  });
  it("an agent reply takes over; visitor sees it but never internal notes", async () => {
    await ownerA.post(`/conversations/${convoId}/messages`).send({ body: "Hi, agent here" }).expect(201);
    const c = await prisma.conversation.findUniqueOrThrow({ where: { id: convoId } });
    expect(c.mode).toBe("HUMAN");
    expect(c.assignedToId).toBeTruthy();
    await ownerA.post(`/conversations/${convoId}/messages`).send({ body: "secret note", isInternal: true }).expect(201);
    const poll = await visitor.poll(keyA).expect(200);
    const bodies = poll.body.messages.map((m: { body: string }) => m.body);
    expect(bodies).toContain("Hi, agent here");
    expect(bodies).not.toContain("secret note");
    expect(poll.body.mode).toBe("HUMAN");
  });
  it("the AI does not reply after takeover", async () => {
    const before = calls();
    await visitor.send(keyA, "thanks, I need help with my order").expect(201);
    expect(calls()).toBe(before);
  });
  it("returning the chat to the AI resumes bot replies", async () => {
    const res = await ownerA.patch(`/conversations/${convoId}`).send({ mode: "AI" }).expect(200);
    expect(res.body.conversation.mode).toBe("AI");
    const before = calls();
    await visitor.send(keyA, "one more question").expect(201);
    expect(calls()).toBe(before + 1);
  });
  it("a closed chat rejects new messages", async () => {
    await ownerA.patch(`/conversations/${convoId}`).send({ status: "CLOSED" }).expect(200);
    await visitor.send(keyA, "hello again").expect(410);
    const poll = await visitor.poll(keyA).expect(200);
    expect(poll.body.status).toBe("CLOSED");
  });
  it("disabling the widget turns it off", async () => {
    await ownerA
      .put("/org/widget")
      .send({ enabled: false, allowedDomains: ["shop.test"] })
      .expect(200);
    await request(app).get(`/widget/config?key=${keyA}`).set("Origin", SITE_A).expect(404);
  });
});
