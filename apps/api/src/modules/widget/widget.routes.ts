import { Router, type Request, type Response } from "express";
import crypto from "crypto";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma, Channel, ConversationMode } from "@supportiq/db";
import { publish } from "../../lib/events";
import { AiError, askAssistant, type ChatResult, type ChatTurn } from "../../lib/ai-client";
import { tryOrderReply } from "../../lib/order-bot";
import { checkLimit } from "../../lib/plans";
export const widgetRouter = Router();
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const msgSelect = {
  id: true,
  conversationId: true,
  senderType: true,
  body: true,
  isInternal: true,
  createdAt: true,
  sender: { select: { id: true, name: true } },
} as const;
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
const toPublic = (m: { id: string; senderType: string; body: string; createdAt: Date }) => ({
  id: m.id,
  senderType: m.senderType,
  body: m.body,
  createdAt: m.createdAt,
});
function originAllowed(origin: string | undefined, allowed: string[]) {
  if (!origin) return false;
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  if (allowed.includes(u.host.toLowerCase())) return true;
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  return process.env.NODE_ENV !== "production" && allowed.length === 0 && local;
}
async function loadOrg(req: Request, res: Response) {
  const key = String(req.query.key ?? req.body?.key ?? "");
  const notFound = () => {
    res.status(404).json({ error: "Chat is not available" });
    return null;
  };
  if (!/^wk_[a-f0-9]{32}$/.test(key)) return notFound();
  const org = await prisma.organization.findFirst({
    where: { widgetKey: key, status: "APPROVED", widgetEnabled: true },
    select: { id: true, name: true, widgetGreeting: true, allowedDomains: true },
  });
  if (!org) return notFound();
  if (!originAllowed(req.header("origin"), org.allowedDomains)) {
    res.status(403).json({ error: "This website is not allowed to use this chat" });
    return null;
  }
  return org;
}
const sendLimiter = rateLimit({
  windowMs: 60000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "You are sending messages too fast. Please wait a moment." },
});
const pollLimiter = rateLimit({ windowMs: 60000, limit: 120, standardHeaders: true, legacyHeaders: false });
widgetRouter.get("/config", async (req, res) => {
  const org = await loadOrg(req, res);
  if (!org) return;
  res.json({
    orgName: org.name,
    greeting: org.widgetGreeting || `Hi! I'm the ${org.name} assistant. How can I help you?`,
  });
});
async function aiReply(orgId: string, conversationId: string) {
  const rows = await prisma.message.findMany({
    where: { conversationId, orgId, isInternal: false, senderType: { not: "SYSTEM" } },
    orderBy: { createdAt: "desc" },
    take: 13,
    select: { senderType: true, body: true },
  });
  rows.reverse();
  const last = rows[rows.length - 1];
  if (!last || last.senderType !== "CUSTOMER") return [];
  const history: ChatTurn[] = rows.slice(0, -1).map((r) => ({
    role: r.senderType === "CUSTOMER" ? "user" : "assistant",
    content: r.body,
  }));
  while (history.length && history[0].role === "assistant") history.shift();
  const customerTexts = rows.filter((r) => r.senderType === "CUSTOMER").map((r) => r.body);
  let result: ChatResult;
  const order = await tryOrderReply(orgId, conversationId, customerTexts);
  if (order) {
    result = order;
  } else if (!(await checkLimit(orgId, "aiReplies")).ok) {
    result = {
      answer: "Our assistant has reached its monthly limit. A human agent will help you shortly.",
      needsHuman: true,
      sources: [],
      reason: "quota_exceeded",
    };
  } else {
    try {
      result = await askAssistant(orgId, last.body, history);
    } catch (e) {
      if (!(e instanceof AiError)) throw e;
      result = {
        answer: "Our assistant is unavailable right now. A human agent will help you shortly.",
        needsHuman: true,
        sources: [],
        reason: "ai_unreachable",
      };
    }
  }
  const made = await prisma.$transaction(async (tx) => {
    const lock = await tx.conversation.updateMany({
      where: { id: conversationId, orgId, mode: ConversationMode.AI, status: "OPEN" },
      data: {
        lastMessageAt: new Date(),
        ...(result.needsHuman ? { mode: ConversationMode.HUMAN_REQUESTED } : {}),
      },
    });
    if (lock.count !== 1) return null;
    const out = [
      await tx.message.create({
        data: { orgId, conversationId, senderType: "AI", body: result.answer },
        select: msgSelect,
      }),
    ];
    if (result.needsHuman) {
      out.push(
        await tx.message.create({
          data: { orgId, conversationId, senderType: "SYSTEM", body: "A human agent will join this chat shortly." },
          select: msgSelect,
        }),
      );
    }
    return out;
  });
  if (!made) return [];
  for (const m of made) publish(orgId, { type: "message.created", data: m });
  if (result.needsHuman) {
    const c = await prisma.conversation.findFirst({ where: { id: conversationId, orgId }, select: convoSelect });
    if (c) publish(orgId, { type: "conversation.updated", data: c });
  }
  return made;
}
const sendSchema = z.object({
  key: z.string(),
  body: z.string().trim().min(1, "Type a message").max(1000),
});
widgetRouter.post("/messages", sendLimiter, async (req, res) => {
  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const org = await loadOrg(req, res);
  if (!org) return;
  const token = req.header("x-visitor-token") ?? "";
  let conversationId: string;
  let mode: ConversationMode;
  let newToken: string | undefined;
  if (token) {
    const c = await prisma.conversation.findFirst({
      where: { orgId: org.id, visitorTokenHash: sha(token) },
      select: { id: true, status: true, mode: true },
    });
    if (!c) return res.status(404).json({ error: "Session expired" });
    if (c.status === "CLOSED") return res.status(410).json({ error: "This chat has ended" });
    conversationId = c.id;
    mode = c.mode;
  } else {
    newToken = crypto.randomBytes(24).toString("hex");
    const customer = await prisma.customer.create({
      data: { orgId: org.id, name: "Website visitor" },
      select: { id: true },
    });
    const created = await prisma.conversation.create({
      data: {
        orgId: org.id,
        customerId: customer.id,
        channel: Channel.WEB,
        visitorTokenHash: sha(newToken),
      },
      select: convoSelect,
    });
    publish(org.id, { type: "conversation.created", data: created });
    conversationId = created.id;
    mode = ConversationMode.AI;
  }
  const customerMsg = await prisma.$transaction(async (tx) => {
    const m = await tx.message.create({
      data: { orgId: org.id, conversationId, senderType: "CUSTOMER", body: parsed.data.body },
      select: msgSelect,
    });
    await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: new Date() } });
    return m;
  });
  publish(org.id, { type: "message.created", data: customerMsg });
  const out = [customerMsg];
  if (mode === ConversationMode.AI) out.push(...(await aiReply(org.id, conversationId)));
  res.status(201).json({ token: newToken, messages: out.map(toPublic) });
});
widgetRouter.get("/messages", pollLimiter, async (req, res) => {
  const org = await loadOrg(req, res);
  if (!org) return;
  const token = req.header("x-visitor-token") ?? "";
  if (!token) return res.status(400).json({ error: "Missing session" });
  const convo = await prisma.conversation.findFirst({
    where: { orgId: org.id, visitorTokenHash: sha(token) },
    select: { id: true, status: true, mode: true },
  });
  if (!convo) return res.status(404).json({ error: "Session expired" });
  const afterRaw = typeof req.query.after === "string" ? new Date(req.query.after) : null;
  const after = afterRaw && !isNaN(afterRaw.getTime()) ? afterRaw : null;
  const rows = await prisma.message.findMany({
    where: {
      conversationId: convo.id,
      orgId: org.id,
      isInternal: false,
      ...(after ? { createdAt: { gt: after } } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: 200,
    select: { id: true, senderType: true, body: true, createdAt: true, sender: { select: { name: true } } },
  });
  res.json({
    status: convo.status,
    mode: convo.mode,
    messages: rows.map((m) => ({ ...toPublic(m), senderName: m.sender?.name.split(" ")[0] ?? null })),
  });
});
