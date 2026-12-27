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
    askAssistant: vi.fn(async () => ({ answer: "RAG answer", needsHuman: false, sources: [], reason: "answered" })),
  };
});
import { prisma } from "@supportiq/db";
import { app } from "../app";
process.env.INTEGRATION_KEY ??= "ab".repeat(32);
const run = Math.random().toString(36).slice(2, 8);
const PASSWORD = "Password123!";
const OWNER_A = { name: "Owner A", email: `ia-${run}@test.dev`, password: PASSWORD, companyName: `IM A ${run}` };
const OWNER_B = { name: "Owner B", email: `ib-${run}@test.dev`, password: PASSWORD, companyName: `IM B ${run}` };
const SA = `isa-${run}@test.dev`;
const AGENT = `iag-${run}@test.dev`;
const ownerA = request.agent(app);
const ownerB = request.agent(app);
const sa = request.agent(app);
const agentA = request.agent(app);
const SITE_A = "https://shop.test";
const SITE_B = "https://other.test";
let orgA = "";
let orgB = "";
let keyA = "";
let keyB = "";
const CSV = [
  "order_number,email,phone,status,tracking_number,carrier,tracking_url,total,currency,items,cancelled",
  "3001,buyer1@example.com,+919876500001,processing,,,,499.00,INR,Phone Cover x2,no",
  "3002,buyer2@example.com,+919876500002,shipped,TRK3002,BlueDart,https://track.example/TRK3002,1299.00,INR,Kurta x1; Dupatta x1,no",
  "12,bad@example.com,,shipped,,,,10,INR,Thing,no",
  "3003,,,shipped,,,,10,INR,Thing,no",
  "3004,not-an-email,,shipped,,,,10,INR,Thing,no",
].join("\n");
const upload = (a: ReturnType<typeof request.agent>, text: string | Buffer, name = "orders.csv") =>
  a.post("/integrations/orders/import").attach("file", Buffer.isBuffer(text) ? text : Buffer.from(text), name);
const send = (key: string, body: string, origin: string) =>
  request(app).post("/widget/messages").set("Origin", origin).send({ key, body });
type Msg = {
  senderType: string;
  body: string;
};
const lastAi = (res: {
  body: {
    messages: Msg[];
  };
}) => res.body.messages.filter((m) => m.senderType === "AI").at(-1)?.body ?? "";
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
  const inv = await ownerA.post("/team/invitations").send({ email: AGENT, role: "AGENT" }).expect(201);
  await agentA
    .post(`/invites/${inv.body.inviteUrl.split("/").pop()}/accept`)
    .send({ name: "Agent", password: PASSWORD })
    .expect(200);
  keyA = (await ownerA.get("/org/widget").expect(200)).body.widget.widgetKey;
  keyB = (await ownerB.get("/org/widget").expect(200)).body.widget.widgetKey;
  await ownerA
    .put("/org/widget")
    .send({ enabled: true, allowedDomains: ["shop.test"] })
    .expect(200);
  await ownerB
    .put("/org/widget")
    .send({ enabled: true, allowedDomains: ["other.test"] })
    .expect(200);
  await ownerA.put("/integrations/orders").send({ provider: "LOCAL", enabled: true }).expect(200);
  await ownerB.put("/integrations/orders").send({ provider: "LOCAL", enabled: true }).expect(200);
});
afterAll(async () => {
  const ids = [orgA, orgB].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { in: [OWNER_A.email, OWNER_B.email, SA, AGENT] } } });
  await prisma.$disconnect();
});
describe("CSV import", () => {
  it("is admin-only and rejects missing, non-csv and oversized files", async () => {
    await upload(agentA, CSV).expect(403);
    await ownerA.post("/integrations/orders/import").expect(400);
    await upload(ownerA, CSV, "orders.txt").expect(400);
    await upload(ownerA, Buffer.alloc(3 * 1024 * 1024, "a"), "big.csv").expect(413);
    await upload(ownerA, "email,phone\na@b.com,123").expect(400);
  });
  it("imports valid rows and reports every bad row with its row number", async () => {
    const res = await upload(ownerA, CSV).expect(200);
    expect(res.body.imported).toBe(2);
    expect(res.body.skipped).toBe(3);
    expect(res.body.errors.map((e: { row: number }) => e.row)).toEqual([4, 5, 6]);
    const o = await prisma.localOrder.findUniqueOrThrow({
      where: { orgId_orderNumber: { orgId: orgA, orderNumber: "3002" } },
    });
    expect(o.fulfillment).toBe("fulfilled");
    expect(o.items).toEqual([
      { title: "Kurta", qty: 1 },
      { title: "Dupatta", qty: 1 },
    ]);
  });
  it("importing again updates orders instead of duplicating them", async () => {
    await upload(ownerA, CSV.replace("BlueDart", "Delhivery")).expect(200);
    const info = await ownerA.get("/integrations/orders").expect(200);
    expect(info.body.localOrderCount).toBe(2);
    const o = await prisma.localOrder.findUniqueOrThrow({
      where: { orgId_orderNumber: { orgId: orgA, orderNumber: "3002" } },
    });
    expect(o.carrier).toBe("Delhivery");
  });
  it("the chatbot tracks an imported order after verification", async () => {
    const r = await send(keyA, "track my order #3002 buyer2@example.com", SITE_A).expect(201);
    expect(lastAi(r)).toContain("TRK3002");
    const wrong = await send(keyA, "track my order #3002 nobody@example.com", SITE_A).expect(201);
    expect(lastAi(wrong)).toContain("couldn't verify");
    expect(lastAi(wrong)).not.toContain("TRK3002");
  });
  it("another company cannot see or use these orders", async () => {
    expect((await ownerB.get("/integrations/orders").expect(200)).body.localOrderCount).toBe(0);
    const r = await send(keyB, "track my order #3002 buyer2@example.com", SITE_B).expect(201);
    expect(lastAi(r)).toContain("couldn't verify");
    expect(lastAi(r)).not.toContain("TRK3002");
  });
  it("clearing removes only this company's imported orders", async () => {
    await upload(ownerB, "order_number,email\n4001,b@example.com").expect(200);
    await agentA.delete("/integrations/orders/local-orders").expect(403);
    const r = await ownerA.delete("/integrations/orders/local-orders").expect(200);
    expect(r.body.deleted).toBe(2);
    expect((await ownerB.get("/integrations/orders").expect(200)).body.localOrderCount).toBe(1);
  });
});
