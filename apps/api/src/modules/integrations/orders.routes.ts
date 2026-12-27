import { Router, type NextFunction, type Response } from "express";
import multer from "multer";
import { parse } from "csv-parse/sync";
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
        metadata: { provider: d.provider, enabled: d.enabled, shopDomain },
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
      orderNumber: "1001",
      email: "demo.buyer@example.com",
      phone: "+919999900001",
      paymentStatus: "paid",
      fulfillment: "fulfilled",
      trackingNumber: "DL123456789",
      carrier: "Delhivery",
      trackingUrl: "https://www.delhivery.com/track/package/DL123456789",
      total: "1499.00",
      currency: "INR",
      items: [{ title: "Cotton Shirt", qty: 2 }],
    },
    {
      orderNumber: "1002",
      email: "demo.buyer@example.com",
      phone: "+919999900001",
      paymentStatus: "paid",
      fulfillment: "unfulfilled",
      total: "799.00",
      currency: "INR",
      items: [{ title: "Running Shoes", qty: 1 }],
    },
    {
      orderNumber: "1003",
      email: "other.buyer@example.com",
      phone: "+919999900002",
      cancelled: true,
      paymentStatus: "refunded",
      fulfillment: "unfulfilled",
      total: "299.00",
      currency: "INR",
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
const MAX_ROWS = 5000;
const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /\.csv$/i.test(file.originalname)),
});
function csvOnce(req: TenantRequest, res: Response, next: NextFunction) {
  csvUpload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      const big = err.code === "LIMIT_FILE_SIZE";
      return res.status(big ? 413 : 400).json({ error: big ? "CSV is too large (max 2 MB)" : "Invalid upload" });
    }
    if (err) return next(err);
    next();
  });
}
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TRUE_WORDS = new Set(["yes", "true", "1", "y", "cancelled", "canceled"]);
function fulfillmentOf(v: string): "fulfilled" | "partial" | "unfulfilled" {
  const s = v.toLowerCase();
  if (["fulfilled", "shipped", "delivered", "completed", "dispatched"].includes(s)) return "fulfilled";
  if (["partial", "partially shipped", "partially fulfilled"].includes(s)) return "partial";
  return "unfulfilled";
}
function parseItems(v: string): {
  title: string;
  qty: number;
}[] {
  return v
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((p) => {
      const m = p.match(/^(.+?)\s+x\s*(\d{1,3})$/i);
      return m ? { title: m[1].slice(0, 100), qty: Number(m[2]) } : { title: p.slice(0, 100), qty: 1 };
    });
}
orderIntegrationRouter.post("/import", csvOnce, async (req: TenantRequest, res) => {
  const file = req.file;
  if (!file || file.size === 0) return res.status(400).json({ error: "Choose a .csv file (max 2 MB)" });
  const { orgId } = req.tenant!;
  let rows: Record<string, string>[];
  try {
    rows = parse(file.buffer.toString("utf8"), {
      columns: (h: string[]) => h.map((x) => x.trim().toLowerCase()),
      skip_empty_lines: true,
      bom: true,
      trim: true,
      relax_column_count: true,
    });
  } catch {
    return res.status(400).json({ error: "Could not read this CSV. Check the format and try again." });
  }
  if (rows.length === 0) return res.status(400).json({ error: "The CSV has no orders" });
  if (rows.length > MAX_ROWS) return res.status(400).json({ error: `Too many rows (max ${MAX_ROWS})` });
  if (!("order_number" in rows[0])) return res.status(400).json({ error: "Missing required column: order_number" });
  const errors: {
    row: number;
    error: string;
  }[] = [];
  const good = new Map<string, Record<string, unknown>>();
  rows.forEach((r, idx) => {
    const row = idx + 2;
    const bad = (error: string) => void errors.push({ row, error });
    const number = (r.order_number ?? "").replace(/^#/, "");
    if (!/^\d{3,8}$/.test(number)) return bad("order_number must be 3 to 8 digits");
    const email = (r.email ?? "").toLowerCase();
    const phone = r.phone ?? "";
    if (email && !EMAIL_OK.test(email)) return bad("invalid email");
    if (phone && phone.replace(/\D/g, "").length < 10) return bad("phone needs at least 10 digits");
    if (!email && !phone) return bad("email or phone is required (customer verification needs it)");
    const total = r.total ?? "";
    if (total && !/^[0-9.,]{1,20}$/.test(total)) return bad("invalid total");
    const url = r.tracking_url ?? "";
    good.set(number, {
      orderNumber: number,
      email: email || null,
      phone: phone || null,
      cancelled: TRUE_WORDS.has((r.cancelled ?? "").toLowerCase()),
      paymentStatus: (r.payment_status || "paid").slice(0, 30),
      fulfillment: fulfillmentOf(r.status ?? ""),
      trackingNumber: (r.tracking_number || "").slice(0, 60) || null,
      carrier: (r.carrier || "").slice(0, 60) || null,
      trackingUrl: url.startsWith("https://") ? url.slice(0, 300) : null,
      total: total || null,
      currency: (r.currency || "").slice(0, 8) || null,
      items: parseItems(r.items ?? ""),
    });
  });
  const list = [...good.values()];
  for (let i = 0; i < list.length; i += 100) {
    await prisma.$transaction(
      list.slice(i, i + 100).map((o) =>
        prisma.localOrder.upsert({
          where: { orgId_orderNumber: { orgId, orderNumber: String(o.orderNumber) } },
          create: { orgId, ...(o as object) } as never,
          update: o as never,
        }),
      ),
    );
  }
  await prisma.auditLog.create({
    data: {
      orgId,
      actorId: req.auth!.userId,
      action: "integration.orders_imported",
      entity: "LocalOrder",
      metadata: { imported: list.length, skipped: errors.length },
    },
  });
  res.json({ imported: list.length, skipped: errors.length, errors: errors.slice(0, 10) });
});
orderIntegrationRouter.delete("/local-orders", async (req: TenantRequest, res) => {
  const { orgId } = req.tenant!;
  const r = await prisma.localOrder.deleteMany({ where: { orgId } });
  await prisma.auditLog.create({
    data: {
      orgId,
      actorId: req.auth!.userId,
      action: "integration.orders_cleared",
      entity: "LocalOrder",
      metadata: { deleted: r.count },
    },
  });
  res.json({ deleted: r.count });
});
