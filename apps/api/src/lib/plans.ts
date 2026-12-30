import { prisma } from "@supportiq/db";

const IST = 330 * 60_000;

export type Limits = { name: string; maxMembers: number; monthlyAiReplies: number; maxDocuments: number };

export const DEFAULT_LIMITS: Limits = { name: "Free", maxMembers: 5, monthlyAiReplies: 100, maxDocuments: 10 };

export function monthStart(now = Date.now()): Date {
  const d = new Date(now + IST);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - IST);
}

export async function getLimits(orgId: string): Promise<Limits & { assigned: boolean }> {
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: { plan: { select: { name: true, maxMembers: true, monthlyAiReplies: true, maxDocuments: true } } },
  });
  return org?.plan ? { ...org.plan, assigned: true } : { ...DEFAULT_LIMITS, assigned: false };
}

export async function getUsage(orgId: string) {
  const [members, invites, documents, aiReplies] = await Promise.all([
    prisma.membership.count({ where: { orgId, isActive: true } }),
    prisma.invitation.count({ where: { orgId, acceptedAt: null, expiresAt: { gt: new Date() } } }),
    prisma.knowledgeDocument.count({ where: { orgId } }),
    prisma.message.count({ where: { orgId, senderType: "AI", createdAt: { gte: monthStart() } } }),
  ]);
  return { members: members + invites, documents, aiReplies };
}

export type LimitKind = "members" | "documents" | "aiReplies";

export async function checkLimit(orgId: string, kind: LimitKind) {
  const [limits, usage] = await Promise.all([getLimits(orgId), getUsage(orgId)]);
  const limit =
    kind === "members" ? limits.maxMembers : kind === "documents" ? limits.maxDocuments : limits.monthlyAiReplies;
  return { ok: usage[kind] < limit, limit, used: usage[kind], plan: limits.name };
}