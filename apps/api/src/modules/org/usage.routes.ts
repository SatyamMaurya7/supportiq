import { Router } from "express";
import { Role } from "@supportiq/db";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";
import { getLimits, getUsage } from "../../lib/plans";

export const usageRouter = Router();
usageRouter.use(requireAuth, requireTenant, requireRole(Role.OWNER, Role.ADMIN));

usageRouter.get("/", async (req: TenantRequest, res) => {
  const { orgId } = req.tenant!;
  const [limits, usage] = await Promise.all([getLimits(orgId), getUsage(orgId)]);
  res.json({
    plan: limits.name,
    limits: { members: limits.maxMembers, aiReplies: limits.monthlyAiReplies, documents: limits.maxDocuments },
    usage,
  });
});