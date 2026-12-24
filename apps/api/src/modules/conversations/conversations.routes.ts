import { Router } from "express";
import { z } from "zod";
import { prisma, SenderType } from "@supportiq/db";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";
import { STAFF_ROLES } from "../../lib/permissions";
import { publish } from "../../lib/events";

export const conversationsRouter = Router();
conversationsRouter.use(requireAuth, requireTenant);

const convoSelect = {
  id: true,
  channel: true,
  status: true,
  mode: true,
  subject: true,
  lastMessageAt: true,
  createdAt: true,
  closedAt: true,
  customer: { select: { id: true, name: true, email: true, phone: true } },
  assignedTo: { select: { id: true, name: true } },
} as const;

const messageSelect = {
  id: true,
  conversationId: true,
  senderType: true,
  body: true,
  isInternal: true,
  createdAt: true,
  sender: { select: { id: true, name: true } },
} as const;

async function addMessage(a: {
  orgId: string;
  conversationId: string;
  senderType: SenderType;
  senderUserId?: string;
  body: string;
  isInternal?: boolean;
}) {
  const isInternal = a.isInternal ?? false;
  const message = await prisma.$transaction(async (tx) => {
    const m = await tx.message.create({
      data: {
        orgId: a.orgId,
        conversationId: a.conversationId,
        senderType: a.senderType,
        senderUserId: a.senderUserId ?? null,
        body: a.body,
        isInternal,
      },
      select: messageSelect,
    });
    if (!isInternal) {
      await tx.conversation.update({
        where: { id: a.conversationId },
        data: { lastMessageAt: new Date() },
      });
    }
    return m;
  });
  publish(a.orgId, { type: "message.created", data: message });
  return message;
}

// orgId filter ke bina koi conversation nahi milti: doosri company ki id par hamesha 404
const findConvo = (orgId: string, id: string) =>
  prisma.conversation.findFirst({
    where: { id, orgId },
    select: { id: true, status: true, assignedToId: true, mode: true },
  });

conversationsRouter.get("/", async (req: TenantRequest, res) => {
  const status = z.enum(["OPEN", "CLOSED"]).safeParse(req.query.status);
  const mine = req.query.mine === "1";

  const conversations = await prisma.conversation.findMany({
    where: {
      orgId: req.tenant!.orgId,
      ...(status.success ? { status: status.data } : {}),
      ...(mine ? { assignedToId: req.auth!.userId } : {}),
    },
    orderBy: { lastMessageAt: "desc" },
    take: 100,
    select: {
      ...convoSelect,
      messages: {
        where: { isInternal: false },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { body: true, senderType: true, createdAt: true },
      },
    },
  });
  res.json({ conversations });
});

// "/:id" se pehle define karna zaroori hai
conversationsRouter.get("/assignees", requireRole(...STAFF_ROLES), async (req: TenantRequest, res) => {
  const rows = await prisma.membership.findMany({
    where: { orgId: req.tenant!.orgId, isActive: true, role: { in: STAFF_ROLES } },
    orderBy: { createdAt: "asc" },
    select: { role: true, user: { select: { id: true, name: true } } },
  });
  res.json({ assignees: rows.map((r) => ({ id: r.user.id, name: r.user.name, role: r.role })) });
});

const createSchema = z.object({
  customerId: z.string().min(1),
  channel: z.enum(["WEB", "WHATSAPP"]).default("WEB"),
  subject: z.string().trim().max(120).optional(),
  message: z.string().trim().min(1).max(4000).optional(),
});

conversationsRouter.post("/", requireRole(...STAFF_ROLES), async (req: TenantRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { customerId, channel, subject, message } = parsed.data;
  const { orgId } = req.tenant!;

  const customer = await prisma.customer.findFirst({
    where: { id: customerId, orgId },
    select: { id: true },
  });
  if (!customer) return res.status(404).json({ error: "Customer not found" });

  const conversation = await prisma.conversation.create({
    data: {
      orgId,
      customerId,
      channel,
      subject: subject || null,
      ...(message
        ? { messages: { create: { orgId, senderType: SenderType.CUSTOMER, body: message } } }
        : {}),
    },
    select: convoSelect,
  });
  publish(orgId, { type: "conversation.created", data: conversation });
  res.status(201).json({ conversation });
});

conversationsRouter.get("/:id", async (req: TenantRequest, res) => {
  const { orgId } = req.tenant!;
  const conversation = await prisma.conversation.findFirst({
    where: { id: String(req.params.id), orgId },
    select: convoSelect,
  });
  if (!conversation) return res.status(404).json({ error: "Conversation not found" });

  const messages = await prisma.message.findMany({
    where: { conversationId: conversation.id, orgId },
    orderBy: { createdAt: "asc" },
    take: 500,
    select: messageSelect,
  });
  res.json({ conversation, messages });
});

const messageSchema = z.object({
  body: z.string().trim().min(1, "Message cannot be empty").max(4000),
  isInternal: z.boolean().optional(),
});

conversationsRouter.post(
  "/:id/messages",
  requireRole(...STAFF_ROLES),
  async (req: TenantRequest, res) => {
    const parsed = messageSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
    const { orgId } = req.tenant!;

    const convo = await findConvo(orgId, String(req.params.id));
    if (!convo) return res.status(404).json({ error: "Conversation not found" });
    if (convo.status === "CLOSED") {
      return res.status(409).json({ error: "Conversation is closed. Reopen it to reply." });
    }

    if (!parsed.data.isInternal && convo.mode !== "HUMAN") {
      const taken = await prisma.$transaction(async (tx) => {
        const c = await tx.conversation.update({
          where: { id: convo.id },
          data: {
            mode: "HUMAN",
            ...(convo.assignedToId ? {} : { assignedToId: req.auth!.userId }),
          },
          select: convoSelect,
        });
        await tx.auditLog.create({
          data: {
            orgId,
            actorId: req.auth!.userId,
            action: "conversation.human_took_over",
            entity: "Conversation",
            entityId: convo.id,
          },
        });
        return c;
      });
      publish(orgId, { type: "conversation.updated", data: taken });
    }

    const message = await addMessage({
      orgId,
      conversationId: convo.id,
      senderType: SenderType.AGENT,
      senderUserId: req.auth!.userId,
      body: parsed.data.body,
      isInternal: parsed.data.isInternal,
    });
    if (!parsed.data.isInternal) {
      await prisma.ticket.updateMany({
        where: { orgId, conversationId: convo.id, firstResponseAt: null },
        data: { firstResponseAt: new Date() },
      });
    }
    res.status(201).json({ message });
  }
);

const patchSchema = z
  .object({
    status: z.enum(["OPEN", "CLOSED"]).optional(),
    assignedToId: z.string().min(1).nullable().optional(),
    mode: z.literal("AI").optional(),
  })
  .refine(
    (d) => d.status !== undefined || d.assignedToId !== undefined || d.mode !== undefined,
    "Nothing to update"
  );

conversationsRouter.patch("/:id", requireRole(...STAFF_ROLES), async (req: TenantRequest, res) => {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { status, assignedToId, mode } = parsed.data;
  const { orgId } = req.tenant!;

  const existing = await findConvo(orgId, String(req.params.id));
  if (!existing) return res.status(404).json({ error: "Conversation not found" });

  if (assignedToId) {
    const ok = await prisma.membership.findFirst({
      where: { userId: assignedToId, orgId, isActive: true, role: { in: STAFF_ROLES } },
      select: { id: true },
    });
    if (!ok) return res.status(400).json({ error: "You cannot assign to this user" });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const c = await tx.conversation.update({
      where: { id: existing.id },
      data: {
        ...(status !== undefined
          ? { status, closedAt: status === "CLOSED" ? new Date() : null }
          : {}),
        ...(assignedToId !== undefined ? { assignedToId } : {}),
        ...(mode === "AI" ? { mode: "AI" as const } : {}),
      },
      select: convoSelect,
    });
    if (status !== undefined && status !== existing.status) {
      await tx.auditLog.create({
        data: {
          orgId,
          actorId: req.auth!.userId,
          action: status === "CLOSED" ? "conversation.closed" : "conversation.reopened",
          entity: "Conversation",
          entityId: existing.id,
        },
      });
    }
    if (assignedToId !== undefined && assignedToId !== existing.assignedToId) {
      await tx.auditLog.create({
        data: {
          orgId,
          actorId: req.auth!.userId,
          action: "conversation.assigned",
          entity: "Conversation",
          entityId: existing.id,
          metadata: { to: assignedToId },
        },
      });
    }
    if (mode === "AI" && existing.mode !== "AI") {
      await tx.auditLog.create({
        data: {
          orgId,
          actorId: req.auth!.userId,
          action: "conversation.returned_to_ai",
          entity: "Conversation",
          entityId: existing.id,
        },
      });
    }
    return c;
  });

  publish(orgId, { type: "conversation.updated", data: updated });
  res.json({ conversation: updated });
});

if (process.env.NODE_ENV !== "production") {
  conversationsRouter.post(
    "/:id/simulate-customer",
    requireRole(...STAFF_ROLES),
    async (req: TenantRequest, res) => {
      const parsed = messageSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
      const { orgId } = req.tenant!;

      const convo = await findConvo(orgId, String(req.params.id));
      if (!convo) return res.status(404).json({ error: "Conversation not found" });
      if (convo.status === "CLOSED") return res.status(409).json({ error: "Conversation is closed" });

      const message = await addMessage({
        orgId,
        conversationId: convo.id,
        senderType: SenderType.CUSTOMER,
        body: parsed.data.body,
      });
      res.status(201).json({ message });
    }
  );
}