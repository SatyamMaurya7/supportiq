import { Router } from "express";
import { z } from "zod";
import { prisma, Role } from "@supportiq/db";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";
import { encrypt } from "../../lib/crypto";
import { getProvider, ProviderError } from "../../lib/orders";
import { SHOP_RE } from "../../lib/orders/shopify";

export const orderIntegrationRouter = Router();
orderIntegrationRouter.use(requireAuth, requireTenant, requireRole(Role.OWNER, Role.ADMIN));

orderIntegrationRouter.get("/", async (req: TenantRequest, res) => {
  const { orgId } = req.tenant!;
  const [i, localOrderCount] = await Promise.all([
    prisma.orderIntegration.findUnique({ where: { orgId } }),
    prisma.localOrder.count({ where: { orgId } }),
  ]);
  res.json({
    integration: i
      ? { provider: i.provider, enabled: i.enabled, shopDomain: i.shopDomain, hasToken: !!i.tokenEnc }
      : null,
    localOrderCount,
  });
});

const schema = z.object({
  provider: z.enum(["LOCAL", "SHOPIFY"]),
  enabled: z.boolean(),
  shopDomain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(SHOP_RE, "Use your store domain, like my-store.myshopify.com")
    .optional()
    .or(z.literal("")),
  accessToken: z.string().trim().min(10, "Token looks too short").max(200).optional().or(z.literal("")),
});

orderIntegrationRouter.put("/", async (req: TenantRequest, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const d = parsed.data;
  const { orgId } = req.tenant!;

  const existing = await prisma.orderIntegration.findUnique({ where: { orgId } });
  const shopDomain = d.shopDomain || existing?.shopDomain || null;
  if (d.provider === "SHOPIFY") {
    if (!shopDomain) return res.status(400).json({ error: "Enter your store domain" });
    if (!d.accessToken && !existing?.tokenEnc) {
      return res.status(400).json({ error: "Enter the Admin API access token" });
    }
  }
  const tokenEnc = d.accessToken ? encrypt(d.accessToken) : (existing?.tokenEnc ?? null);

  await prisma.$transaction(async (tx) => {
    await tx.orderIntegration.upsert({
      where: { orgId },
      create: { orgId, provider: d.provider, enabled: d.enabled, shopDomain, tokenEnc },
      update: { provider: d.provider, enabled: d.enabled, shopDomain, tokenEnc },
    });
    await tx.auditLog.create({
      data: {
        orgId,
        actorId: req.auth!.userId,
        action: "integration.orders_updated",
        entity: "OrderIntegration",
        metadata: { provider: d.provider, enabled: d.enabled, shopDomain }, // token kabhi log nahi hota
      },
    });
  });
  res.json({ ok: true });
});

orderIntegrationRouter.post("/test", async (req: TenantRequest, res) => {
  const provider = await getProvider(req.tenant!.orgId);
  if (!provider) return res.status(400).json({ error: "Integration is disabled or incomplete" });
  try {
    await provider.ping();
    res.json({ ok: true });
  } catch (e) {
    if (e instanceof ProviderError) return res.status(502).json({ error: e.message });
    throw e;
  }
});

orderIntegrationRouter.post("/sample-orders", async (req: TenantRequest, res) => {
  const { orgId } = req.tenant!;
  const samples = [
    {
      orderNumber: "1001", email: "demo.buyer@example.com", phone: "+919999900001",
      paymentStatus: "paid", fulfillment: "fulfilled", trackingNumber: "DL123456789", carrier: "Delhivery",
      trackingUrl: "https://www.delhivery.com/track/package/DL123456789", total: "1499.00", currency: "INR",
      items: [{ title: "Cotton Shirt", qty: 2 }],
    },
    {
      orderNumber: "1002", email: "demo.buyer@example.com", phone: "+919999900001",
      paymentStatus: "paid", fulfillment: "unfulfilled", total: "799.00", currency: "INR",
      items: [{ title: "Running Shoes", qty: 1 }],
    },
    {
      orderNumber: "1003", email: "other.buyer@example.com", phone: "+919999900002",
      cancelled: true, paymentStatus: "refunded", fulfillment: "unfulfilled", total: "299.00", currency: "INR",
      items: [{ title: "Phone Case", qty: 1 }],
    },
  ];
  for (const s of samples) {
    await prisma.localOrder.upsert({
      where: { orgId_orderNumber: { orgId, orderNumber: s.orderNumber } },
      create: { orgId, ...s },
      update: { ...s },
    });
  }
  res.json({ ok: true, count: samples.length });
});