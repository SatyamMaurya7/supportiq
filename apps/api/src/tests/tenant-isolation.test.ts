import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import { prisma } from "@supportiq/db";
import { app } from "../app";

const run = Math.random().toString(36).slice(2, 8);
const PASSWORD = "Password123!";

const A = {
  name: "Owner A",
  email: `a-${run}@test.dev`,
  password: PASSWORD,
  companyName: `Co A ${run}`,
};
const B = {
  name: "Owner B",
  email: `b-${run}@test.dev`,
  password: PASSWORD,
  companyName: `Co B ${run}`,
};
const ADMIN_EMAIL = `admin-${run}@test.dev`;

const agentA = request.agent(app);
const agentB = request.agent(app);
const agentAdmin = request.agent(app);

let orgA = "";
let orgB = "";

beforeAll(async () => {
  const ra = await agentA.post("/auth/register").send(A).expect(201);
  const rb = await agentB.post("/auth/register").send(B).expect(201);
  orgA = ra.body.user.memberships[0].org.id;
  orgB = rb.body.user.memberships[0].org.id;

  await prisma.user.create({
    data: {
      email: ADMIN_EMAIL,
      name: "Test Admin",
      passwordHash: await bcrypt.hash(PASSWORD, 4),
      isSuperAdmin: true,
    },
  });
  await agentAdmin
    .post("/auth/login")
    .send({ email: ADMIN_EMAIL, password: PASSWORD })
    .expect(200);
});

afterAll(async () => {
  const ids = [orgA, orgB].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({
    where: { email: { in: [A.email, B.email, ADMIN_EMAIL] } },
  });
  await prisma.$disconnect();
});

describe("tenant isolation and approval flow", () => {
  it("rejects unauthenticated requests", async () => {
    await request(app).get("/org/me").expect(401);
  });

  it("blocks a PENDING company from tenant routes", async () => {
    const res = await agentA.get("/org/me").expect(403);
    expect(res.body.status).toBe("PENDING");
  });

  it("blocks a normal user from admin routes", async () => {
    await agentA.get("/admin/organizations").expect(403);
    await agentA
      .patch(`/admin/organizations/${orgA}/status`)
      .send({ status: "APPROVED" })
      .expect(403);
  });

  it("lets Super Admin approve both companies", async () => {
    for (const id of [orgA, orgB]) {
      const res = await agentAdmin
        .patch(`/admin/organizations/${id}/status`)
        .send({ status: "APPROVED" })
        .expect(200);
      expect(res.body.organization.status).toBe("APPROVED");
    }
  });

  it("gives each owner access to their OWN organization only", async () => {
    const a = await agentA.get("/org/me").expect(200);
    const b = await agentB.get("/org/me").expect(200);
    expect(a.body.organization.id).toBe(orgA);
    expect(b.body.organization.id).toBe(orgB);
  });

  it("never returns another company's audit logs", async () => {
    const res = await agentA.get("/org/audit-logs").expect(200);
    const logs = res.body.logs as { orgId: string; action: string }[];
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.every((log) => log.orgId === orgA)).toBe(true);
    expect(logs.some((log) => log.action === "org.approved")).toBe(true);
  });

  it("denies access when a user forces another company's x-org-id", async () => {
    await agentA.get("/org/me").set("x-org-id", orgB).expect(403);
    await agentA.get("/org/audit-logs").set("x-org-id", orgB).expect(403);
  });

  it("does not give Super Admin automatic access to tenant data", async () => {
    await agentAdmin.get("/org/me").expect(403);
  });

  it("cuts off access when a company is suspended", async () => {
    await agentAdmin
      .patch(`/admin/organizations/${orgB}/status`)
      .send({ status: "SUSPENDED" })
      .expect(200);
    const res = await agentB.get("/org/me").expect(403);
    expect(res.body.status).toBe("SUSPENDED");
    await agentA.get("/org/me").expect(200);
  });

  it("returns 404 for an unknown organization", async () => {
    await agentAdmin
      .patch("/admin/organizations/does-not-exist/status")
      .send({ status: "APPROVED" })
      .expect(404);
  });
});
