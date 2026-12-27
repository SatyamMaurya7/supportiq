import jwt from "jsonwebtoken";
import type { Response } from "express";
export const COOKIE_NAME = "siq_token";
export function getSecret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) {
    throw new Error("JWT_SECRET missing or too short (use 32+ characters)");
  }
  return s;
}
export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, getSecret(), { expiresIn: "8h" });
}
export function verifyToken(token: string): { sub: string; iat?: number } {
  return jwt.verify(token, getSecret()) as { sub: string; iat?: number };
}
export function setAuthCookie(res: Response, token: string) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}
export function clearAuthCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, { path: "/" });
}
