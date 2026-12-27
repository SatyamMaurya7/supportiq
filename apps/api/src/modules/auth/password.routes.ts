import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "@supportiq/db";
import { sendMail } from "../../lib/mailer";
import { clearAuthCookie } from "../../lib/jwt";
import { requireAuth, type AuthedRequest } from "../../middleware/auth";

export const passwordRouter = Router();

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again in a few minutes." },
});

const SAME = { ok: true, message: "If this email is registered, a reset link has been sent." };

passwordRouter.post("/forgot-password", limiter, async (req, res) => {
  const parsed = z.object({ email: z.string().trim().toLowerCase().email() }).safeParse(req.body);
  if (!parsed.success) return res.json(SAME);

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (user && user.isActive) {
    const raw = crypto.randomBytes(32).toString("hex");
    await prisma.$transaction([
      prisma.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } }),
      prisma.passwordReset.create({
        data: { userId: user.id, tokenHash: sha(raw), expiresAt: new Date(Date.now() + 30 * 60_000) },
      }),
    ]);
    const base = process.env.WEB_URL ?? "http://localhost:3000";
    await sendMail(
      user.email,
      "Reset your SupportIQ password",
      `Open this link to set a new password (valid for 30 minutes):\n${base}/reset-password/${raw}`
    );
  }
  res.json(SAME);
});

const resetSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
});

passwordRouter.post("/reset-password/:token", limiter, async (req, res) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const reset = await prisma.passwordReset.findUnique({ where: { tokenHash: sha(String(req.params.token)) } });
  if (!reset || reset.usedAt || reset.expiresAt <= new Date()) {
    return res.status(400).json({ error: "This reset link is invalid or has expired" });
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const done = await prisma.$transaction(async (tx) => {
    const claim = await tx.passwordReset.updateMany({
      where: { id: reset.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (claim.count !== 1) return false;
    await tx.user.update({ where: { id: reset.userId }, data: { passwordHash, passwordChangedAt: new Date() } });
    await tx.passwordReset.deleteMany({ where: { userId: reset.userId, id: { not: reset.id } } });
    await tx.auditLog.create({
      data: { orgId: null, actorId: reset.userId, action: "auth.password_reset", entity: "User", entityId: reset.userId },
    });
    return true;
  });
  if (!done) return res.status(400).json({ error: "This reset link is invalid or has expired" });
  res.json({ ok: true });
});

passwordRouter.post("/change-password", limiter, requireAuth, async (req: AuthedRequest, res) => {
  const parsed = z
    .object({ currentPassword: z.string().min(1), newPassword: z.string().min(8).max(100) })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "New password must be at least 8 characters" });

  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId } });
  if (!(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) {
    return res.status(400).json({ error: "Current password is incorrect" });
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(parsed.data.newPassword, 12), passwordChangedAt: new Date() },
  });
  clearAuthCookie(res);
  res.json({ ok: true });
});