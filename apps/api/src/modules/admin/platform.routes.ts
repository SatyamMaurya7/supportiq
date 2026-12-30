import { Router } from "express";
import { z } from "zod";
import { prisma, Prisma } from "@supportiq/db";
import { requireAuth, requireSuperAdmin, type AuthedRequest } from "../../middleware/auth";
import { getLimits, getUsage, monthStart } from "../../lib/plans";

export const platformRouter = Router();
platformRouter.use(requireAuth, requireSuperAdmin);

const STATUSES = ["PENDING", "APPROVED", "REJECTED", "SUSPENDED"] as const;

platformRouter.get("/overview", async (_req, res) => {
  const ms = monthStart();
  const [byStatus, users, conversations, tickets, documents, aiMonth, aiTotal, top] = await Promise.all([
    prisma.organization.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.user.count({ where: { isSuperAdmin: false } }),
    prisma.conversation.count(),
    prisma.ticket.count(),
    prisma.knowledgeDocument.count(),
    prisma.message.count({ where: { senderType: "AI", createdAt: { gte: ms } } }),
    prisma.message.count({ where: { senderType: "AI" } }),
    prisma.message.groupBy({
      by: ["orgId"],
      where: { senderType: "AI", createdAt: { gte: ms } },
      _count: { _all: true },
      orderBy: { _count: { orgId: "desc" } },
      take: 5,
    }),
  ]);

  const statusCounts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<(typeof STATUSES)[number], number>;
  byStatus.forEach((r) => (statusCounts[r.status] = r._count._all));

  const orgs = top.length
    ? await prisma.organization.findMany({ where: { id: { in: top.map((t) => t.orgId) } }, select: { id: true, name: true } })
    : [];
  const names = new Map(orgs.map((o) => [o.id, o.name]));

  res.json({
    companies: { total: Object.values(statusCounts).reduce((a, b) => a + b, 0), byStatus: statusCounts },
    users,
    conversations,
    tickets,
    documents,
    aiReplies: { thisMonth: aiMonth, total: aiTotal },
    topCompanies: top.map((t) => ({ id: t.orgId, name: names.get(t.orgId) ?? "-", aiReplies: t._count._all })),
  });
});

platformRouter.get("/health", async (_req, res) => {
  let db = "down";
  let dbMs: number | null = null;
  const t0 = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = "up";
    dbMs = Date.now() - t0;
  } catch {}

  let ai = "down";
  let qdrant = "unknown";
  let aiMs: number | null = null;
  const t1 = Date.now();
  try {
    const r = await fetch(`${process.env.AI_SERVICE_URL ?? "http://localhost:8000"}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    if (r.ok) {
      const j = (await r.json()) as { qdrant?: string };
      ai = "up";
      aiMs = Date.now() - t1;
      qdrant = j.qdrant === "up" ? "up" : "down";
    }
  } catch {}

  res.json({ api: "up", db, dbMs, ai, aiMs, qdrant, checkedAt: new Date() });
});

platformRouter.get("/organizations/:id", async (req, res) => {
  const id = String(req.params.id);
  const org = await prisma.organization.findUnique({
    where: { id },
    select: { id: true, name: true, slug: true, email: true, website: true, category: true, status: true, createdAt: true, planId: true },
  });
  if (!org) return res.status(404).json({ error: "Organization not found" });

  const [members, limits, usage, conversations, tickets, customers, lastMsg, logs, plans] = await Promise.all([
    prisma.membership.findMany({
      where: { orgId: id },
      orderBy: { createdAt: "asc" },
      select: { id: true, role: true, isActive: true, user: { select: { name: true, email: true } } },
    }),
    getLimits(id),
    getUsage(id),
    prisma.conversation.count({ where: { orgId: id } }),
    prisma.ticket.count({ where: { orgId: id } }),
    prisma.customer.count({ where: { orgId: id } }),
    prisma.message.findFirst({ where: { orgId: id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.auditLog.findMany({
      where: { orgId: id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, action: true, actorId: true, createdAt: true },
    }),
    prisma.plan.findMany({ orderBy: { maxMembers: "asc" }, select: { id: true, name: true } }),
  ]);

  const actorIds = [...new Set(logs.map((l) => l.actorId).filter((x): x is string => !!x))];
  const actors = actorIds.length
    ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } })
    : [];
  const byId = new Map(actors.map((a) => [a.id, a.name]));

  res.json({
    organization: org,
    plan: limits,
    usage,
    counts: { conversations, tickets, customers },
    lastActivityAt: lastMsg?.createdAt ?? null,
    members,
    recentActivity: logs.map((l) => ({ id: l.id, action: l.action, createdAt: l.createdAt, actor: l.actorId ? (byId.get(l.actorId) ?? null) : null })),
    plans,
  });
});

platformRouter.get("/plans", async (_req, res) => {
  const plans = await prisma.plan.findMany({
    orderBy: { maxMembers: "asc" },
    select: { id: true, name: true, maxMembers: true, monthlyAiReplies: true, maxDocuments: true, _count: { select: { orgs: true } } },
  });
  res.json({ plans });
});

const planSchema = z.object({
  name: z.string().trim().min(2, "Plan name is too short").max(30),
  maxMembers: z.number().int().min(1).max(1000),
  monthlyAiReplies: z.number().int().min(0).max(1_000_000),
  maxDocuments: z.number().int().min(1).max(10_000),
});

platformRouter.post("/plans", async (req: AuthedRequest, res) => {
  const parsed = planSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  try {
    const plan = await prisma.plan.create({ data: parsed.data });
    res.status(201).json({ plan });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return res.status(409).json({ error: "A plan with this name already exists" });
    }
    throw e;
  }
});

platformRouter.patch("/organizations/:id/plan", async (req: AuthedRequest, res) => {
  const parsed = z.object({ planId: z.string().min(1).nullable() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose a plan" });
  const id = String(req.params.id);

  const org = await prisma.organization.findUnique({ where: { id }, select: { id: true } });
  if (!org) return res.status(404).json({ error: "Organization not found" });
  if (parsed.data.planId) {
    const plan = await prisma.plan.findUnique({ where: { id: parsed.data.planId }, select: { id: true } });
    if (!plan) return res.status(404).json({ error: "Plan not found" });
  }

  await prisma.$transaction(async (tx) => {
    await tx.organization.update({ where: { id }, data: { planId: parsed.data.planId } });
    await tx.auditLog.create({
      data: {
        orgId: id,
        actorId: req.auth!.userId,
        action: "org.plan_changed",
        entity: "Organization",
        entityId: id,
        metadata: { planId: parsed.data.planId },
      },
    });
  });
  res.json({ ok: true });
});