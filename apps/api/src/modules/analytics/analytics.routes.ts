import { Router } from "express";
import { prisma, Prisma, Role } from "@supportiq/db";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";
import { parseRange } from "../../lib/range";
import { ACTIVE, CATEGORIES, PRIORITIES, STATUSES } from "../../lib/ticket-rules";
export const analyticsRouter = Router();
analyticsRouter.use(requireAuth, requireTenant, requireRole(Role.OWNER, Role.ADMIN, Role.MANAGER, Role.ANALYST));
const pct = (a: number, b: number) => (b === 0 ? null : Math.round((a / b) * 1000) / 10);
const zero = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
analyticsRouter.get("/", async (req: TenantRequest, res) => {
  const range = parseRange(req.query);
  if (!range) {
    return res.status(400).json({ error: "Invalid date range (use today, 7d, 30d or custom with from and to)" });
  }
  const { orgId } = req.tenant!;
  const { from, to } = range;
  const inRange = { gte: from, lte: to };
  const F = Prisma.sql`${from.toISOString()}::timestamp`;
  const T = Prisma.sql`${to.toISOString()}::timestamp`;
  const AI = { messages: { some: { senderType: "AI" as const } } };
  const HUMAN = { messages: { some: { senderType: "AGENT" as const, isInternal: false } } };
  const NO_HUMAN = { messages: { none: { senderType: "AGENT" as const, isInternal: false } } };
  const convBase = { orgId, createdAt: inRange };
  const [
    byStatus,
    byCategory,
    byPriority,
    resolved,
    reopened,
    openNow,
    escalatedNow,
    convTotal,
    aiHandled,
    humanHandled,
    handedOver,
    aiResolved,
    humanResolved,
    needsHumanNow,
    times,
    ticketDays,
    convDays,
    resolvedByAgent,
    repliesByAgent,
  ] = await Promise.all([
    prisma.ticket.groupBy({ by: ["status"], where: { orgId, createdAt: inRange }, _count: { _all: true } }),
    prisma.ticket.groupBy({ by: ["category"], where: { orgId, createdAt: inRange }, _count: { _all: true } }),
    prisma.ticket.groupBy({ by: ["priority"], where: { orgId, createdAt: inRange }, _count: { _all: true } }),
    prisma.ticket.count({ where: { orgId, resolvedAt: inRange } }),
    prisma.ticket.count({ where: { orgId, createdAt: inRange, reopenCount: { gt: 0 } } }),
    prisma.ticket.count({ where: { orgId, status: { in: [...ACTIVE] } } }),
    prisma.ticket.count({ where: { orgId, status: "ESCALATED" } }),
    prisma.conversation.count({ where: convBase }),
    prisma.conversation.count({ where: { ...convBase, AND: [AI] } }),
    prisma.conversation.count({ where: { ...convBase, AND: [HUMAN] } }),
    prisma.conversation.count({ where: { ...convBase, AND: [AI, HUMAN] } }),
    prisma.conversation.count({ where: { ...convBase, status: "CLOSED", AND: [AI, NO_HUMAN] } }),
    prisma.conversation.count({ where: { ...convBase, status: "CLOSED", AND: [HUMAN] } }),
    prisma.conversation.count({ where: { orgId, status: "OPEN", mode: "HUMAN_REQUESTED" } }),
    prisma.$queryRaw<
      {
        fr: number | null;
        rs: number | null;
      }[]
    >(Prisma.sql`
      SELECT
        (SELECT AVG(EXTRACT(EPOCH FROM ("firstResponseAt" - "createdAt")))::float8 FROM "Ticket"
          WHERE "orgId" = ${orgId} AND "createdAt" >= ${F} AND "createdAt" <= ${T} AND "firstResponseAt" IS NOT NULL) AS fr,
        (SELECT AVG(EXTRACT(EPOCH FROM ("resolvedAt" - "createdAt")))::float8 FROM "Ticket"
          WHERE "orgId" = ${orgId} AND "resolvedAt" >= ${F} AND "resolvedAt" <= ${T}) AS rs`),
    prisma.$queryRaw<
      {
        day: string;
        n: number;
      }[]
    >(Prisma.sql`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
      FROM "Ticket" WHERE "orgId" = ${orgId} AND "createdAt" >= ${F} AND "createdAt" <= ${T} GROUP BY 1`),
    prisma.$queryRaw<
      {
        day: string;
        n: number;
      }[]
    >(Prisma.sql`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
      FROM "Conversation" WHERE "orgId" = ${orgId} AND "createdAt" >= ${F} AND "createdAt" <= ${T} GROUP BY 1`),
    prisma.ticket.groupBy({
      by: ["assignedToId"],
      where: { orgId, resolvedAt: inRange, assignedToId: { not: null } },
      _count: { _all: true },
    }),
    prisma.message.groupBy({
      by: ["senderUserId"],
      where: { orgId, senderType: "AGENT", isInternal: false, createdAt: inRange, senderUserId: { not: null } },
      _count: { _all: true },
    }),
  ]);
  const statusCounts = zero(STATUSES);
  byStatus.forEach((r) => (statusCounts[r.status] = r._count._all));
  const categoryCounts = zero(CATEGORIES);
  byCategory.forEach((r) => (categoryCounts[r.category] = r._count._all));
  const priorityCounts = zero(PRIORITIES);
  byPriority.forEach((r) => (priorityCounts[r.priority] = r._count._all));
  const total = Object.values(statusCounts).reduce((a, b) => a + b, 0);
  const tMap = new Map(ticketDays.map((r) => [r.day, r.n]));
  const cMap = new Map(convDays.map((r) => [r.day, r.n]));
  const series = range.days.map((day) => ({
    day,
    tickets: tMap.get(day) ?? 0,
    conversations: cMap.get(day) ?? 0,
  }));
  const resolvedMap = new Map(resolvedByAgent.map((r) => [r.assignedToId!, r._count._all]));
  const repliesMap = new Map(repliesByAgent.map((r) => [r.senderUserId!, r._count._all]));
  const ids = [...new Set([...resolvedMap.keys(), ...repliesMap.keys()])];
  const users = ids.length
    ? await prisma.user.findMany({
        where: { id: { in: ids }, memberships: { some: { orgId } } },
        select: { id: true, name: true },
      })
    : [];
  const agents = users
    .map((u) => ({ id: u.id, name: u.name, resolved: resolvedMap.get(u.id) ?? 0, replies: repliesMap.get(u.id) ?? 0 }))
    .sort((a, b) => b.resolved - a.resolved || b.replies - a.replies);
  res.json({
    range: { from, to, label: range.label },
    tickets: {
      total,
      byStatus: statusCounts,
      byCategory: categoryCounts,
      byPriority: priorityCounts,
      resolved,
      reopened,
      reopenRate: pct(reopened, total),
      avgFirstResponseSec: times[0]?.fr ?? null,
      avgResolutionSec: times[0]?.rs ?? null,
      openNow,
      escalatedNow,
    },
    conversations: {
      total: convTotal,
      aiHandled,
      humanHandled,
      handedOver,
      aiResolved,
      humanResolved,
      aiResolutionRate: pct(aiResolved, aiHandled),
      handoverRate: pct(handedOver, aiHandled),
      needsHumanNow,
    },
    series,
    agents,
  });
});
