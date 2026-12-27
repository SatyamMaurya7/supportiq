import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { prisma, Role } from "@supportiq/db";
import { signToken, setAuthCookie, clearAuthCookie } from "../../lib/jwt";
import { requireAuth, type AuthedRequest } from "../../middleware/auth";
export const authRouter = Router();
const attempts = new Map<string, { n: number; until: number }>();
const MAX_TRIES = 5;
const LOCK_MS = 15 * 60_000;

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again in a few minutes." },
});
const registerSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
  companyName: z.string().trim().min(2, "Company name is too short").max(100),
  website: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  category: z.string().trim().max(60).optional(),
});
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});
function slugify(name: string) {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "company";
  return `${base}-${Math.random().toString(36).slice(2, 7)}`;
}
const userSelect = {
  id: true,
  email: true,
  name: true,
  isSuperAdmin: true,
  memberships: {
    where: { isActive: true },
    select: {
      role: true,
      org: { select: { id: true, name: true, slug: true, status: true } },
    },
  },
} as const;
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);
authRouter.post("/register", limiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message, fields: parsed.error.flatten().fieldErrors });
  }
  const { name, email, password, companyName, website, category } = parsed.data;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return res.status(409).json({ error: "An account with this email already exists" });
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { email, name, passwordHash } });
    const org = await tx.organization.create({
      data: {
        name: companyName,
        slug: slugify(companyName),
        email,
        website: website || null,
        category: category || null,
      },
    });
    await tx.membership.create({
      data: { userId: u.id, orgId: org.id, role: Role.OWNER },
    });
    await tx.auditLog.create({
      data: {
        orgId: org.id,
        actorId: u.id,
        action: "org.registered",
        entity: "Organization",
        entityId: org.id,
      },
    });
    return u;
  });
  setAuthCookie(res, signToken(user.id));
  const full = await prisma.user.findUnique({ where: { id: user.id }, select: userSelect });
  return res.status(201).json({ user: full });
});
authRouter.post("/login", limiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Enter a valid email and password" });
  }
  const { email, password } = parsed.data;
  const rec = attempts.get(email);
  if (rec && rec.until > Date.now() && rec.n >= MAX_TRIES) {
    return res.status(429).json({ error: "Too many wrong attempts. Try again in 15 minutes or reset your password." });
  }
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok || !user.isActive) {
    const cur = rec && rec.until > Date.now() ? rec : { n: 0, until: 0 };
    attempts.set(email, { n: cur.n + 1, until: Date.now() + LOCK_MS });
    return res.status(401).json({ error: "Invalid email or password" });
  }
  attempts.delete(email);
  setAuthCookie(res, signToken(user.id));
  const full = await prisma.user.findUnique({ where: { id: user.id }, select: userSelect });
  return res.json({ user: full });
});
authRouter.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});
authRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    select: userSelect,
  });
  res.json({ user });
});
