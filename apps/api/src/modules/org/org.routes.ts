import { Router } from "express";
import { prisma, Role } from "@supportiq/db";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";

export const orgRouter = Router();
orgRouter.use(requireAuth, requireTenant);

orgRouter.get("/me", async (req: TenantRequest, res) => {
  const organization = await prisma.organization.findUnique({
    where: { id: req.tenant!.orgId },
    select: { id: true, name: true, slug: true, email: true, website: true, category: true, status: true },
  });
  res.json({ organization, role: req.tenant!.role });
});

orgRouter.get(
  "/audit-logs",
  requireRole(Role.OWNER, Role.ADMIN),
  async (req: TenantRequest, res) => {
    const rows = await prisma.auditLog.findMany({
      where: { orgId: req.tenant!.orgId }, // hamesha tenant se, kabhi client se nahi
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, orgId: true, actorId: true, action: true, entity: true, createdAt: true },
    });

    const actorIds = [...new Set(rows.map((row) => row.actorId).filter((id): id is string => !!id))];
    const actors = await prisma.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, name: true, email: true },
    });
    const actorsById = new Map(actors.map((actor) => [actor.id, actor]));
    const logs = rows.map((row) => ({
      ...row,
      actor: row.actorId ? actorsById.get(row.actorId) ?? null : null,
    }));
    res.json({ logs });
  }
);