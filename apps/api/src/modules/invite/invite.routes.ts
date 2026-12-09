import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { prisma } from "@supportiq/db";
import { hashToken } from "../../lib/invite-token";
import { signToken, setAuthCookie } from "../../lib/jwt";

export const inviteRouter = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again in a few minutes." },
});

const INVALID = "This invitation is invalid or has expired";

async function findValid(rawToken: string) {
  const invitation = await prisma.invitation.findUnique({
    where: { token: hashToken(rawToken) },
    select: {
      id: true,
      orgId: true,
      email: true,
      role: true,
      expiresAt: true,
      acceptedAt: true,
      org: { select: { name: true, status: true } },
    },
  });
  if (!invitation || invitation.acceptedAt || invitation.expiresAt <= new Date()) {
    return null;
  }
  return invitation;
}

inviteRouter.get("/:token", limiter, async (req, res) => {
  const invitation = await findValid(String(req.params.token));
  if (!invitation) return res.status(404).json({ error: INVALID });

  const user = await prisma.user.findUnique({
    where: { email: invitation.email },
    select: { id: true },
  });
  res.json({
    invitation: {
      email: invitation.email,
      role: invitation.role,
      orgName: invitation.org.name,
      existingUser: !!user,
    },
  });
});

const acceptSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(80).optional(),
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
});

inviteRouter.post("/:token/accept", limiter, async (req, res) => {
  const parsed = acceptSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { name, password } = parsed.data;

  const invitation = await findValid(String(req.params.token));
  if (!invitation) return res.status(404).json({ error: INVALID });
  if (invitation.org.status !== "APPROVED") {
    return res.status(403).json({ error: "This company is not active right now" });
  }

  const existingUser = await prisma.user.findUnique({ where: { email: invitation.email } });
  let passwordHash: string | null = null;
  if (existingUser) {
    const passwordMatches = await bcrypt.compare(password, existingUser.passwordHash);
    if (!passwordMatches || !existingUser.isActive) {
      return res.status(401).json({ error: "Incorrect password for this account" });
    }
  } else {
    if (!name) return res.status(400).json({ error: "Name is required" });
    passwordHash = await bcrypt.hash(password, 12);
  }

  try {
    const userId = await prisma.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count !== 1) throw new Error("INVITE_USED");

      const id = existingUser
        ? existingUser.id
        : (
            await tx.user.create({
              data: { email: invitation.email, name: name!, passwordHash: passwordHash! },
            })
          ).id;

      const existingMembership = await tx.membership.findUnique({
        where: { userId_orgId: { userId: id, orgId: invitation.orgId } },
      });
      if (existingMembership) throw new Error("ALREADY_MEMBER");

      const membership = await tx.membership.create({
        data: { userId: id, orgId: invitation.orgId, role: invitation.role },
      });
      await tx.auditLog.create({
        data: {
          orgId: invitation.orgId,
          actorId: id,
          action: "invite.accepted",
          entity: "Membership",
          entityId: membership.id,
          metadata: { role: invitation.role },
        },
      });
      return id;
    });

    setAuthCookie(res, signToken(userId));
    res.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "INVITE_USED") return res.status(404).json({ error: INVALID });
    if (message === "ALREADY_MEMBER") {
      return res.status(409).json({ error: "You are already a member of this company" });
    }
    throw error;
  }
});
