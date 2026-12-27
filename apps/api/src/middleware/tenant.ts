import type { Response, NextFunction } from "express";
import { prisma, type Role } from "@supportiq/db";
import type { AuthedRequest } from "./auth";
export interface TenantRequest extends AuthedRequest {
  tenant?: {
    orgId: string;
    role: Role;
    membershipId: string;
  };
}
export async function requireTenant(req: TenantRequest, res: Response, next: NextFunction) {
  const requestedOrg = req.header("x-org-id");
  const membership = await prisma.membership.findFirst({
    where: {
      userId: req.auth!.userId,
      isActive: true,
      ...(requestedOrg ? { orgId: requestedOrg } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, orgId: true, role: true, org: { select: { status: true } } },
  });
  if (!membership) {
    return res.status(403).json({ error: "No access to this organization" });
  }
  if (membership.org.status !== "APPROVED") {
    return res.status(403).json({ error: "Organization is not approved", status: membership.org.status });
  }
  req.tenant = {
    orgId: membership.orgId,
    role: membership.role,
    membershipId: membership.id,
  };
  next();
}
export function requireRole(...roles: Role[]) {
  return (req: TenantRequest, res: Response, next: NextFunction) => {
    if (!req.tenant || !roles.includes(req.tenant.role)) {
      return res.status(403).json({ error: "You do not have permission for this action" });
    }
    next();
  };
}
