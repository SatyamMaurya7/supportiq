import { Router } from "express";
import { z } from "zod";
import { prisma } from "@supportiq/db";
import { requireAuth, requireSuperAdmin, type AuthedRequest } from "../../middleware/auth";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireSuperAdmin);

const STATUSES = ["PENDING", "APPROVED", "REJECTED", "SUSPENDED"] as const;

adminRouter.get("/organizations", async (req, res) => {
  const parsed = z.enum(STATUSES).safeParse(req.query.status);

  const organizations = await prisma.organization.findMany({
    where: parsed.success ? { status: parsed.data } : {},
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      slug: true,
      email: true,
      website: true,
      category: true,
      status: true,
      createdAt: true,
      _count: { select: { memberships: true } },
      memberships: {
        where: { role: "OWNER" },
        take: 1,
        select: { user: { select: { name: true, email: true } } },
      },
    },
  });

  res.json({ organizations });
});

const statusSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED", "SUSPENDED"]),
});

adminRouter.patch("/organizations/:id/status", async (req: AuthedRequest, res) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Status must be APPROVED, REJECTED or SUSPENDED" });
  }

  const id = String(req.params.id);
  const org = await prisma.organization.findUnique({ where: { id } });
  if (!org) return res.status(404).json({ error: "Organization not found" });
  if (org.status === parsed.data.status) {
    return res.status(409).json({ error: `Organization is already ${org.status}` });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const o = await tx.organization.update({
      where: { id },
      data: { status: parsed.data.status },
      select: { id: true, name: true, status: true },
    });
    await tx.auditLog.create({
      data: {
        orgId: id,
        actorId: req.auth!.userId,
        action: `org.${parsed.data.status.toLowerCase()}`,
        entity: "Organization",
        entityId: id,
        metadata: { from: org.status, to: parsed.data.status },
      },
    });
    return o;
  });

  res.json({ organization: updated });
});