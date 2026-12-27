import { Router } from "express";
import { z } from "zod";
import { prisma, Prisma } from "@supportiq/db";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";
import { STAFF_ROLES } from "../../lib/permissions";
import { ACTIVE, CATEGORIES, PRIORITIES, STATUSES, TRANSITIONS } from "../../lib/ticket-rules";
export const ticketsRouter = Router();
ticketsRouter.use(requireAuth, requireTenant);
const ticketSelect = {
  id: true,
  number: true,
  title: true,
  description: true,
  category: true,
  priority: true,
  status: true,
  reopenCount: true,
  firstResponseAt: true,
  resolvedAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  conversationId: true,
  customer: { select: { id: true, name: true, email: true, phone: true } },
  assignedTo: { select: { id: true, name: true } },
} as const;
ticketsRouter.get("/", async (req: TenantRequest, res) => {
  const { orgId } = req.tenant!;
  const scope = z.enum(["active", "done", "all"]).catch("active").parse(req.query.scope);
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
  const num = /^#?\d{1,9}$/.test(q) ? Number(q.replace("#", "")) : null;
  const where: Prisma.TicketWhereInput = {
    orgId,
    ...(scope === "active"
      ? { status: { in: [...ACTIVE] } }
      : scope === "done"
        ? { status: { in: ["RESOLVED", "CLOSED"] } }
        : {}),
    ...(req.query.mine === "1" ? { assignedToId: req.auth!.userId } : {}),
    ...(q
      ? {
          OR: [{ title: { contains: q, mode: "insensitive" } }, ...(num !== null ? [{ number: num }] : [])],
        }
      : {}),
  };
  const tickets = await prisma.ticket.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    select: ticketSelect,
  });
  res.json({ tickets });
});
const createSchema = z
  .object({
    title: z.string().trim().min(3, "Title is too short").max(140),
    description: z.string().trim().max(2000).optional(),
    category: z.enum(CATEGORIES).default("GENERAL"),
    priority: z.enum(PRIORITIES).default("MEDIUM"),
    customerId: z.string().min(1).optional(),
    conversationId: z.string().min(1).optional(),
  })
  .refine((d) => d.customerId || d.conversationId, "Choose a customer or a conversation");
ticketsRouter.post("/", requireRole(...STAFF_ROLES), async (req: TenantRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { orgId } = req.tenant!;
  const d = parsed.data;
  let customerId = d.customerId ?? "";
  let conversationId: string | null = null;
  if (d.conversationId) {
    const c = await prisma.conversation.findFirst({
      where: { id: d.conversationId, orgId },
      select: { id: true, customerId: true },
    });
    if (!c) return res.status(404).json({ error: "Conversation not found" });
    conversationId = c.id;
    customerId = c.customerId;
  } else {
    const c = await prisma.customer.findFirst({ where: { id: customerId, orgId }, select: { id: true } });
    if (!c) return res.status(404).json({ error: "Customer not found" });
  }
  const ticket = await prisma.$transaction(async (tx) => {
    const t = await tx.ticket.create({
      data: {
        orgId,
        customerId,
        conversationId,
        title: d.title,
        description: d.description || null,
        category: d.category,
        priority: d.priority,
        createdById: req.auth!.userId,
      },
      select: ticketSelect,
    });
    await tx.ticketEvent.create({
      data: { orgId, ticketId: t.id, fromStatus: null, toStatus: "NEW", actorId: req.auth!.userId },
    });
    await tx.auditLog.create({
      data: {
        orgId,
        actorId: req.auth!.userId,
        action: "ticket.created",
        entity: "Ticket",
        entityId: t.id,
        metadata: { number: t.number },
      },
    });
    return t;
  });
  res.status(201).json({ ticket });
});
ticketsRouter.get("/:id", async (req: TenantRequest, res) => {
  const { orgId } = req.tenant!;
  const ticket = await prisma.ticket.findFirst({
    where: { id: String(req.params.id), orgId },
    select: ticketSelect,
  });
  if (!ticket) return res.status(404).json({ error: "Ticket not found" });
  const events = await prisma.ticketEvent.findMany({
    where: { ticketId: ticket.id, orgId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      fromStatus: true,
      toStatus: true,
      note: true,
      createdAt: true,
      actor: { select: { id: true, name: true } },
    },
  });
  res.json({ ticket, events, allowedNext: TRANSITIONS[ticket.status] });
});
const patchSchema = z
  .object({
    status: z.enum(STATUSES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    category: z.enum(CATEGORIES).optional(),
    assignedToId: z.string().min(1).nullable().optional(),
    note: z.string().trim().max(500).optional(),
  })
  .refine(
    (d) =>
      d.status !== undefined || d.priority !== undefined || d.category !== undefined || d.assignedToId !== undefined,
    "Nothing to update",
  );
ticketsRouter.patch("/:id", requireRole(...STAFF_ROLES), async (req: TenantRequest, res) => {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { status, priority, category, assignedToId, note } = parsed.data;
  const { orgId } = req.tenant!;
  const actorId = req.auth!.userId;
  const existing = await prisma.ticket.findFirst({ where: { id: String(req.params.id), orgId } });
  if (!existing) return res.status(404).json({ error: "Ticket not found" });
  const changeStatus = status !== undefined && status !== existing.status;
  if (changeStatus && !TRANSITIONS[existing.status].includes(status)) {
    return res.status(409).json({ error: `Cannot move a ticket from ${existing.status} to ${status}` });
  }
  if (assignedToId) {
    const ok = await prisma.membership.findFirst({
      where: { userId: assignedToId, orgId, isActive: true, role: { in: STAFF_ROLES } },
      select: { id: true },
    });
    if (!ok) return res.status(400).json({ error: "You cannot assign to this user" });
  }
  const now = new Date();
  const data: Prisma.TicketUncheckedUpdateManyInput = {};
  if (priority) data.priority = priority;
  if (category) data.category = category;
  if (assignedToId !== undefined) data.assignedToId = assignedToId;
  if (changeStatus) {
    data.status = status;
    if (existing.status === "NEW" && !existing.firstResponseAt) data.firstResponseAt = now;
    if (status === "RESOLVED") data.resolvedAt = now;
    if (status === "CLOSED") {
      data.closedAt = now;
      if (!existing.resolvedAt) data.resolvedAt = now;
    }
    if (status === "REOPENED") {
      data.reopenCount = { increment: 1 };
      data.resolvedAt = null;
      data.closedAt = null;
    }
  }
  const result = await prisma.$transaction(async (tx) => {
    const upd = await tx.ticket.updateMany({
      where: { id: existing.id, orgId, status: existing.status },
      data,
    });
    if (upd.count !== 1) return null;
    if (changeStatus) {
      await tx.ticketEvent.create({
        data: {
          orgId,
          ticketId: existing.id,
          fromStatus: existing.status,
          toStatus: status!,
          actorId,
          note: note || null,
        },
      });
    }
    if (assignedToId !== undefined && assignedToId !== existing.assignedToId) {
      await tx.auditLog.create({
        data: {
          orgId,
          actorId,
          action: "ticket.assigned",
          entity: "Ticket",
          entityId: existing.id,
          metadata: { to: assignedToId },
        },
      });
    }
    if (priority && priority !== existing.priority) {
      await tx.auditLog.create({
        data: {
          orgId,
          actorId,
          action: "ticket.priority_changed",
          entity: "Ticket",
          entityId: existing.id,
          metadata: { from: existing.priority, to: priority },
        },
      });
    }
    return tx.ticket.findFirstOrThrow({ where: { id: existing.id, orgId }, select: ticketSelect });
  });
  if (!result) {
    return res.status(409).json({ error: "This ticket was just changed by someone else. Refresh and try again." });
  }
  res.json({ ticket: result, allowedNext: TRANSITIONS[result.status] });
});
