import type { Request, Response, NextFunction } from "express";
import { prisma } from "@supportiq/db";
import { COOKIE_NAME, verifyToken } from "../lib/jwt";
export interface AuthedRequest extends Request {
  auth?: {
    userId: string;
    isSuperAdmin: boolean;
  };
}
export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: "Not authenticated" });
  try {
    const { sub, iat } = verifyToken(token);
    const user = await prisma.user.findUnique({
      where: { id: sub },
      select: { id: true, isActive: true, isSuperAdmin: true, passwordChangedAt: true },
    });
    if (!user || !user.isActive) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    if (user.passwordChangedAt && iat && iat * 1000 < user.passwordChangedAt.getTime()) {
      return res.status(401).json({ error: "Session expired. Please log in again." });
    }
    req.auth = { userId: user.id, isSuperAdmin: user.isSuperAdmin };
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired session" });
  }
}
export function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.auth?.isSuperAdmin) {
    return res.status(403).json({ error: "Super Admin access required" });
  }
  next();
}
