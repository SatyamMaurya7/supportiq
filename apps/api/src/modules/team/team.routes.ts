import { Router } from "express";
import { z } from "zod";
import { prisma, Role } from "@supportiq/db";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";
import { canAssign } from "../../lib/permissions";
import { generateToken } from "../../lib/invite-token";

export const teamRouter = Router();
teamRouter.use(requireAuth, requireTenant);

const ROLES = ["ADMIN", "MANAGER", "AGENT", "ANALYST"] as const;
const INVITE_DAYS = 7;

teamRouter.get(
  "/members",
  requireRole(Role.OWNER, Role.ADMIN, Role.MANAGER),
  async (req: TenantRequest, res) => {
    const members = await prisma.membership.findMany({
      where: { orgId: req.tenant!.orgId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        role: true,
        isActive: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true } },
      },
    });
    res.json({ members });
  }
);

const patchSchema = z
  .object({
    role: z.enum(ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => data.role !== undefined || data.isActive !== undefined, "Nothing to update");

teamRouter.patch(
  "/members/:id",
  requireRole(Role.OWNER, Role.ADMIN),
  async (req: TenantRequest, res) => {
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { role, isActive } = parsed.data;
    const { orgId, role: actorRole, membershipId } = req.tenant!;
    const member = await prisma.membership.findFirst({
      where: { id: String(req.params.id), orgId },
    });
    if (!member) return res.status(404).json({ error: "Member not found" });
    if (member.id === membershipId) {
      return res.status(400).json({ error: "You cannot change your own access" });
    }
    if (!canAssign(actorRole, member.role)) {
      return res.status(403).json({ error: "You cannot manage this member" });
    }
    if (role && !canAssign(actorRole, role)) {
      return res.status(403).json({ error: "You cannot assign this role" });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updatedMember = await tx.membership.update({
        where: { id: member.id },
        data: {
          ...(role ? { role } : {}),
          ...(isActive !== undefined ? { isActive } : {}),
        },
        select: {
          id: true,
          role: true,
          isActive: true,
          user: { select: { id: true, name: true, email: true } },
        },
      });

      if (role && role !== member.role) {
        await tx.auditLog.create({
          data: {
            orgId,
            actorId: req.auth!.userId,
            action: "member.role_changed",
            entity: "Membership",
            entityId: member.id,
            metadata: { from: member.role, to: role },
          },
        });
      }
      if (isActive !== undefined && isActive !== member.isActive) {
        await tx.auditLog.create({
          data: {
            orgId,
            actorId: req.auth!.userId,
            action: isActive ? "member.activated" : "member.deactivated",
            entity: "Membership",
            entityId: member.id,
          },
        });
      }
      return updatedMember;
    });

    res.json({ member: updated });
  }
);

teamRouter.get(
  "/invitations",
  requireRole(Role.OWNER, Role.ADMIN),
  async (req: TenantRequest, res) => {
    const invitations = await prisma.invitation.findMany({
      where: { orgId: req.tenant!.orgId, acceptedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
    });
    res.json({ invitations });
  }
);

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  role: z.enum(ROLES),
});

teamRouter.post(
  "/invitations",
  requireRole(Role.OWNER, Role.ADMIN),
  async (req: TenantRequest, res) => {
    const parsed = inviteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { email, role } = parsed.data;
    const { orgId, role: actorRole } = req.tenant!;
    if (!canAssign(actorRole, role)) {
      return res.status(403).json({ error: "You cannot invite someone with this role" });
    }

    const existing = await prisma.membership.findFirst({
      where: { orgId, user: { email } },
      select: { id: true },
    });
    if (existing) {
      return res.status(409).json({ error: "This person is already a member of your company" });
    }

    const { raw, hash } = generateToken();
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000);
    const invitation = await prisma.$transaction(async (tx) => {
      await tx.invitation.deleteMany({ where: { orgId, email, acceptedAt: null } });
      const created = await tx.invitation.create({
        data: { orgId, email, role, token: hash, expiresAt },
        select: { id: true, email: true, role: true, expiresAt: true },
      });
      await tx.auditLog.create({
        data: {
          orgId,
          actorId: req.auth!.userId,
          action: "invite.created",
          entity: "Invitation",
          entityId: created.id,
          metadata: { email, role },
        },
      });
      return created;
    });

    const base = process.env.WEB_URL ?? "http://localhost:3000";
    res.status(201).json({ invitation, inviteUrl: `${base}/invite/${raw}` });
  }
);

teamRouter.delete(
  "/invitations/:id",
  requireRole(Role.OWNER, Role.ADMIN),
  async (req: TenantRequest, res) => {
    const { orgId } = req.tenant!;
    const id = String(req.params.id);
    const result = await prisma.invitation.deleteMany({
      where: { id, orgId, acceptedAt: null },
    });
    if (result.count === 0) return res.status(404).json({ error: "Invitation not found" });

    await prisma.auditLog.create({
      data: {
        orgId,
        actorId: req.auth!.userId,
        action: "invite.revoked",
        entity: "Invitation",
        entityId: id,
      },
    });
    res.json({ ok: true });
  }
);
