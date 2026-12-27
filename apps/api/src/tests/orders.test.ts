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
import * as ai from "../lib/ai-client";
import { decrypt } from "../lib/crypto";
import { verifyOrder } from "../lib/order-bot";
import { ShopifyProvider } from "../lib/orders/shopify";
import { ProviderError, type OrderInfo } from "../lib/orders/types";
process.env.INTEGRATION_KEY ??= "ab".repeat(32);
const run = Math.random().toString(36).slice(2, 8);
const PASSWORD = "Password123!";
const OWNER_A = { name: "Owner A", email: `oa-${run}@test.dev`, password: PASSWORD, companyName: `OR A ${run}` };
const OWNER_B = { name: "Owner B", email: `ob-${run}@test.dev`, password: PASSWORD, companyName: `OR B ${run}` };
const SA = `osa-${run}@test.dev`;
const AGENT = `oag-${run}@test.dev`;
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
const send = (key: string, body: string, origin: string, tok = "") => {
  const r = request(app).post("/widget/messages").set("Origin", origin);
  if (tok) r.set("x-visitor-token", tok);
  return r.send({ key, body });
};
type Msg = {
  senderType: string;
  body: string;
};
const lastAi = (res: {
  body: {
    messages: Msg[];
  };
}) => res.body.messages.filter((m) => m.senderType === "AI").at(-1)?.body ?? "";
const ragCalls = () => vi.mocked(ai.askAssistant).mock.calls.length;
const order = (over: Partial<OrderInfo> = {}): OrderInfo => ({
  number: "1001",
  email: "buyer@example.com",
  phone: "+91 99999 00001",
  cancelled: false,
  paymentStatus: "paid",
  fulfillment: "fulfilled",
  trackingNumber: "T1",
  carrier: "C",
  trackingUrl: null,
  total: "10",
  currency: "INR",
  items: [],
  ...over,
});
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
});
afterAll(async () => {
  vi.unstubAllGlobals();
  const ids = [orgA, orgB].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { in: [OWNER_A.email, OWNER_B.email, SA, AGENT] } } });
  await prisma.$disconnect();
});
describe("order integration settings", () => {
  it("is admin-only", async () => {
    await request(app).get("/integrations/orders").expect(401);
    await agentA.get("/integrations/orders").expect(403);
  });
  it("rejects bad store domains and a Shopify setup without a token", async () => {
    for (const shopDomain of ["evil.com", "a.myshopify.com.evil.com", "http://a.myshopify.com"]) {
      await ownerA
        .put("/integrations/orders")
        .send({ provider: "SHOPIFY", enabled: true, shopDomain, accessToken: "shpat_1234567890" })
        .expect(400);
    }
    await ownerB
      .put("/integrations/orders")
      .send({ provider: "SHOPIFY", enabled: true, shopDomain: "b.myshopify.com" })
      .expect(400);
  });
  it("stores the token encrypted and never returns it", async () => {
    const token = "shpat_super_secret_token_123";
    await ownerA
      .put("/integrations/orders")
      .send({ provider: "SHOPIFY", enabled: true, shopDomain: "test-shop.myshopify.com", accessToken: token })
      .expect(200);
    const get = await ownerA.get("/integrations/orders").expect(200);
    expect(JSON.stringify(get.body)).not.toContain("super_secret");
    expect(get.body.integration.hasToken).toBe(true);
    const row = await prisma.orderIntegration.findUniqueOrThrow({ where: { orgId: orgA } });
    expect(row.tokenEnc).not.toContain("super_secret");
    expect(decrypt(row.tokenEnc!)).toBe(token);
  });
});
describe("verification rules", () => {
  it("matches by email or by the last 10 phone digits, never by guesswork", () => {
    expect(verifyOrder(order(), "BUYER@example.com", null)).toBe(true);
    expect(verifyOrder(order(), null, "9999900001")).toBe(true);
    expect(verifyOrder(order(), "other@example.com", null)).toBe(false);
    expect(verifyOrder(order(), null, "12345")).toBe(false);
    expect(verifyOrder(order({ email: null, phone: null }), "buyer@example.com", "9999900001")).toBe(false);
  });
});
describe("shopify adapter", () => {
  it("maps an order and sends the token as a header", async () => {
    const f = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            orders: [
              {
                name: "#1001",
                email: "A@B.com",
                phone: null,
                financial_status: "paid",
                fulfillment_status: "fulfilled",
                cancelled_at: null,
                total_price: "499.00",
                currency: "INR",
                line_items: [{ title: "Shirt", quantity: 2 }],
                fulfillments: [
                  { tracking_number: "TRK1", tracking_company: "Delhivery", tracking_url: "https://t.example/TRK1" },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", f);
    const o = await new ShopifyProvider("test-shop.myshopify.com", "shpat_x").findByNumber("1001");
    vi.unstubAllGlobals();
    expect(o?.email).toBe("a@b.com");
    expect(o?.trackingNumber).toBe("TRK1");
    expect(o?.items).toEqual([{ title: "Shirt", qty: 2 }]);
    const init = f.mock.calls[0] as unknown as [
      string,
      {
        headers: Record<string, string>;
      },
    ];
    expect(init[0]).toContain("https://test-shop.myshopify.com/admin/api/");
    expect(init[1].headers["X-Shopify-Access-Token"]).toBe("shpat_x");
  });
  it("raises ProviderError on bad tokens and refuses non-Shopify domains", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 401 })),
    );
    await expect(new ShopifyProvider("test-shop.myshopify.com", "bad").findByNumber("1001")).rejects.toThrow(
      ProviderError,
    );
    vi.unstubAllGlobals();
    expect(() => new ShopifyProvider("evil.com", "t")).toThrow(ProviderError);
  });
});
describe("order questions in the website chat", () => {
  let tok = "";
  it("asks for the order number, then for proof, and never reveals details on a wrong match", async () => {
    await ownerA.put("/integrations/orders").send({ provider: "LOCAL", enabled: true }).expect(200);
    await ownerA.post("/integrations/orders/sample-orders").expect(200);
    const before = ragCalls();
    let r = await send(keyA, "where is my order?", SITE_A).expect(201);
    tok = r.body.token;
    expect(lastAi(r)).toContain("order number");
    r = await send(keyA, "#1001", SITE_A, tok).expect(201);
    expect(lastAi(r)).toContain("email or phone");
    r = await send(keyA, "wrong@nope.com", SITE_A, tok).expect(201);
    expect(lastAi(r)).toContain("couldn't verify");
    expect(lastAi(r)).not.toContain("DL123456789");
    expect(ragCalls()).toBe(before);
  });
  it("shows tracking after the right email, then goes back to normal answers", async () => {
    let r = await send(keyA, "demo.buyer@example.com", SITE_A, tok).expect(201);
    expect(lastAi(r)).toContain("DL123456789");
    expect(lastAi(r)).toContain("Delhivery");
    const before = ragCalls();
    r = await send(keyA, "thanks", SITE_A, tok).expect(201);
    expect(ragCalls()).toBe(before + 1);
  });
  it("also verifies by phone number", async () => {
    const r = await send(keyA, "where is order #1002, my phone is +91 99999 00001", SITE_A).expect(201);
    expect(lastAi(r)).toContain("not shipped yet");
  });
  it("a different company cannot look up company A's orders", async () => {
    await ownerB.put("/integrations/orders").send({ provider: "LOCAL", enabled: true }).expect(200);
    const r = await send(keyB, "track order #1001 demo.buyer@example.com", SITE_B).expect(201);
    expect(lastAi(r)).toContain("couldn't verify");
    expect(lastAi(r)).not.toContain("DL123456789");
  });
  it("hands over to a human when the provider is down, without inventing an answer", async () => {
    await ownerA.put("/integrations/orders").send({ provider: "SHOPIFY", enabled: true }).expect(200);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    try {
      const r = await send(keyA, "where is my order #1001 demo.buyer@example.com", SITE_A).expect(201);
      expect(lastAi(r)).toContain("can't fetch");
      const c = await prisma.conversation.findFirstOrThrow({ where: { orgId: orgA }, orderBy: { createdAt: "desc" } });
      expect(c.mode).toBe("HUMAN_REQUESTED");
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("a disabled integration falls back to the normal assistant", async () => {
    await ownerA.put("/integrations/orders").send({ provider: "LOCAL", enabled: false }).expect(200);
    const before = ragCalls();
    await send(keyA, "where is my order #1001", SITE_A).expect(201);
    expect(ragCalls()).toBe(before + 1);
  });
});
