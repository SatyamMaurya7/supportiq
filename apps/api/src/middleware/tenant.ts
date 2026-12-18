import type { Response, NextFunction } from "express";
import { prisma, type Role } from "@supportiq/db";
import type { AuthedRequest } from "./auth";

export interface TenantRequest extends AuthedRequest {
  tenant?: { orgId: string; role: Role; membershipId: string };
}

/**
 * Tenant context HAMESHA user ki membership se aata hai.
 * Client x-org-id bhej sakta hai (multi-company users ke liye), lekin
 * wo tabhi chalega jab user ki us org mein active membership ho.
 */
export async function requireTenant(
  req: TenantRequest,
  res: Response,
  next: NextFunction
) {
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

  // Same message: bahar se pata nahi chalna chahiye ki org exist karti hai ya nahi
  if (!membership) {
    return res.status(403).json({ error: "No access to this organization" });
  }
  if (membership.org.status !== "APPROVED") {
    return res
      .status(403)
      .json({ error: "Organization is not approved", status: membership.org.status });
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