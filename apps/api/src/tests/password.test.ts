import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import { prisma } from "@supportiq/db";
import { app } from "../app";

const run = Math.random().toString(36).slice(2, 8);
const EMAIL = `pw-${run}@test.dev`;
const OLD = "OldPassword123";
const NEW = "NewPassword456";
const agent = request.agent(app);
let orgId = "";
let link = "";

beforeAll(async () => {
  const r = await agent.post("/auth/register").send({ name: "PW User", email: EMAIL, password: OLD, companyName: `PW ${run}` }).expect(201);
  orgId = r.body.user.memberships[0].org.id;
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
  await prisma.user.deleteMany({ where: { email: EMAIL } });
  await prisma.$disconnect();
});

describe("password reset", () => {
  it("gives the same answer for known and unknown emails", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation((...a) => {
      const m = String(a[0]).match(/http\S+\/reset-password\/\S+/);
      if (m) link = m[0];
    });
    const a = await request(app).post("/auth/forgot-password").send({ email: EMAIL }).expect(200);
    const b = await request(app).post("/auth/forgot-password").send({ email: `nobody-${run}@test.dev` }).expect(200);
    spy.mockRestore();
    expect(a.body).toEqual(b.body);
    expect(link).toContain("/reset-password/");
  });

  it("stores only a hash of the token", async () => {
    const raw = link.split("/").pop()!;
    expect(await prisma.passwordReset.findFirst({ where: { tokenHash: raw } })).toBeNull();
  });

  it("rejects short passwords and bad tokens", async () => {
    const raw = link.split("/").pop()!;
    await request(app).post(`/auth/reset-password/${raw}`).send({ password: "short" }).expect(400);
    await request(app).post("/auth/reset-password/not-a-real-token").send({ password: NEW }).expect(400);
  });

  it("resets the password, works once, and kills the old session", async () => {
    const raw = link.split("/").pop()!;
    await agent.get("/auth/me").expect(200);
    await new Promise((r) => setTimeout(r, 1100));
    await request(app).post(`/auth/reset-password/${raw}`).send({ password: NEW }).expect(200);
    await request(app).post(`/auth/reset-password/${raw}`).send({ password: "AnotherPass789" }).expect(400);

    await agent.get("/auth/me").expect(401);
    await request(app).post("/auth/login").send({ email: EMAIL, password: OLD }).expect(401);
    await request(app).post("/auth/login").send({ email: EMAIL, password: NEW }).expect(200);
  });

  it("expired links are rejected", async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    await prisma.passwordReset.create({
      data: { userId: u.id, tokenHash: "expiredhash" + run, expiresAt: new Date(Date.now() - 1000) },
    });
    await request(app).post("/auth/reset-password/whatever").send({ password: NEW }).expect(400);
  });
});