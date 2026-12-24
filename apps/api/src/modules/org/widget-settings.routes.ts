import { Router } from "express";
import crypto from "crypto";
import { z } from "zod";
import { prisma, Role } from "@supportiq/db";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";

export const widgetSettingsRouter = Router();
widgetSettingsRouter.use(requireAuth, requireTenant, requireRole(Role.OWNER, Role.ADMIN));

const select = { widgetKey: true, widgetEnabled: true, widgetGreeting: true, allowedDomains: true } as const;

widgetSettingsRouter.get("/", async (req: TenantRequest, res) => {
  const { orgId } = req.tenant!;
  let org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select });
  if (!org.widgetKey) {
    org = await prisma.organization.update({
      where: { id: orgId },
      data: { widgetKey: `wk_${crypto.randomBytes(16).toString("hex")}` },
      select,
    });
  }
  res.json({ widget: org });
});

const schema = z.object({
  enabled: z.boolean(),
  greeting: z.string().trim().max(200).optional().or(z.literal("")),
  allowedDomains: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9.-]+(:\d{1,5})?$/, "Use only the domain, like shop.example.com (no https://)")
    )
    .max(10, "Maximum 10 domains"),
});

widgetSettingsRouter.put("/", async (req: TenantRequest, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { orgId } = req.tenant!;

  const widget = await prisma.$transaction(async (tx) => {
    const w = await tx.organization.update({
      where: { id: orgId },
      data: {
        widgetEnabled: parsed.data.enabled,
        widgetGreeting: parsed.data.greeting || null,
        allowedDomains: [...new Set(parsed.data.allowedDomains)],
      },
      select,
    });
    await tx.auditLog.create({
      data: {
        orgId,
        actorId: req.auth!.userId,
        action: "widget.updated",
        entity: "Organization",
        entityId: orgId,
        metadata: { allowedDomains: w.allowedDomains, enabled: w.widgetEnabled },
      },
    });
    return w;
  });
  res.json({ widget });
});