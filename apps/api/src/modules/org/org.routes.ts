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
    const logs = await prisma.auditLog.findMany({
      where: { orgId: req.tenant!.orgId }, // hamesha tenant se, kabhi client se nahi
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, orgId: true, actorId: true, action: true, entity: true, createdAt: true },
    });
    res.json({ logs });
  }
);