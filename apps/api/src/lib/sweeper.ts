import { prisma } from "@supportiq/db";
import { publish } from "./events";

 
export async function closeIdleAiConversations(idleMs = 30 * 60_000, orgId?: string): Promise<number> {
  const cutoff = new Date(Date.now() - idleMs);
  const where = {
    status: "OPEN" as const,
    mode: "AI" as const,
    lastMessageAt: { lt: cutoff },
    ...(orgId ? { orgId } : {}),
    messages: {
      some: { senderType: "AI" as const },
      none: { senderType: "AGENT" as const, isInternal: false },
    },
  };

  const idle = await prisma.conversation.findMany({ where, select: { id: true, orgId: true }, take: 200 });
  if (idle.length === 0) return 0;

  const now = new Date();
  
  const r = await prisma.conversation.updateMany({
    where: { ...where, id: { in: idle.map((i) => i.id) } },
    data: { status: "CLOSED", closedAt: now },
  });

  await prisma.auditLog.createMany({
    data: idle.map((i) => ({
      orgId: i.orgId,
      actorId: null,
      action: "conversation.auto_closed",
      entity: "Conversation",
      entityId: i.id,
      metadata: { reason: "idle_after_ai_answer" },
    })),
  });
  for (const i of idle) {
    publish(i.orgId, {
      type: "conversation.updated",
      data: { id: i.id, status: "CLOSED", mode: "AI", assignedTo: null },
    });
  }
  return r.count;
}