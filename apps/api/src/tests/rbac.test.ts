import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { prisma } from "@supportiq/db";
import { app } from "../app";

const run = Math.random().toString(36).slice(2, 8);
const PASSWORD = "Password123!";

const OWNER_A = {
  name: "Owner A",
  email: `ownera-${run}@test.dev`,
  password: PASSWORD,
  companyName: `RB A ${run}`,
};
const OWNER_B = {
  name: "Owner B",
  email: `ownerb-${run}@test.dev`,
  password: PASSWORD,
  companyName: `RB B ${run}`,
};
const SA_EMAIL = `sa-${run}@test.dev`;
const AGENT_EMAIL = `agent-${run}@test.dev`;
const ADMIN_EMAIL = `admin2-${run}@test.dev`;
const MANAGER_EMAIL = `mgr-${run}@test.dev`;

const ownerA = request.agent(app);
const ownerB = request.agent(app);
const superAdmin = request.agent(app);
const agentUser = request.agent(app);
const adminUser = request.agent(app);

let orgA = "";
let orgB = "";
let pendingInviteId = "";
let agentInviteUrl = "";

const tokenFrom = (url: string) => url.split("/").pop()!;

async function membersOf(agent: ReturnType<typeof request.agent>) {
  const res = await agent.get("/team/members").expect(200);
  return res.body.members as {
    id: string;
    role: string;
    isActive: boolean;
    user: { email: string };
  }[];
}

async function acceptInvite(
  agent: ReturnType<typeof request.agent>,
  url: string,
  name: string
) {
  await agent
    .post(`/invites/${tokenFrom(url)}/accept`)
    .send({ name, password: PASSWORD })
    .expect(200);
}

beforeAll(async () => {
  const ra = await ownerA.post("/auth/register").send(OWNER_A).expect(201);
  const rb = await ownerB.post("/auth/register").send(OWNER_B).expect(201);
  orgA = ra.body.user.memberships[0].org.id;
  orgB = rb.body.user.memberships[0].org.id;

  await prisma.user.create({
    data: {
      email: SA_EMAIL,
      name: "Test SA",
      passwordHash: await bcrypt.hash(PASSWORD, 4),
      isSuperAdmin: true,
    },
  });
  await superAdmin
    .post("/auth/login")
    .send({ email: SA_EMAIL, password: PASSWORD })
    .expect(200);
  for (const id of [orgA, orgB]) {
    await superAdmin
      .patch(`/admin/organizations/${id}/status`)
      .send({ status: "APPROVED" })
      .expect(200);
  }
});

afterAll(async () => {
  const ids = [orgA, orgB].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({
    where: {
      email: {
        in: [OWNER_A.email, OWNER_B.email, SA_EMAIL, AGENT_EMAIL, ADMIN_EMAIL, MANAGER_EMAIL],
      },
    },
  });
  await prisma.$disconnect();
});

describe("invitations and RBAC", () => {
  it("owner can invite an agent and the token is stored hashed", async () => {
    const res = await ownerA
      .post("/team/invitations")
      .send({ email: AGENT_EMAIL, role: "AGENT" })
      .expect(201);
    agentInviteUrl = res.body.inviteUrl;
    const raw = tokenFrom(agentInviteUrl);

    const byRaw = await prisma.invitation.findUnique({ where: { token: raw } });
    expect(byRaw).toBeNull();
    const stored = await prisma.invitation.findFirst({
      where: { orgId: orgA, email: AGENT_EMAIL },
    });
    expect(stored?.token).toBe(crypto.createHash("sha256").update(raw).digest("hex"));
  });

  it("invitation preview works without login", async () => {
    const res = await request(app)
      .get(`/invites/${tokenFrom(agentInviteUrl)}`)
      .expect(200);
    expect(res.body.invitation.role).toBe("AGENT");
    expect(res.body.invitation.email).toBe(AGENT_EMAIL);
  });

  it("invited agent can accept and then access the company", async () => {
    await acceptInvite(agentUser, agentInviteUrl, "Agent One");
    const res = await agentUser.get("/org/me").expect(200);
    expect(res.body.role).toBe("AGENT");
    expect(res.body.organization.id).toBe(orgA);
  });

  it("an invitation cannot be used twice", async () => {
    const token = tokenFrom(agentInviteUrl);
    await request(app).get(`/invites/${token}`).expect(404);
    await request(app)
      .post(`/invites/${token}/accept`)
      .send({ name: "Hacker", password: PASSWORD })
      .expect(404);
  });

  it("agent is forbidden from team, audit and invite endpoints", async () => {
    await agentUser.get("/team/members").expect(403);
    await agentUser.get("/org/audit-logs").expect(403);
    await agentUser
      .post("/team/invitations")
      .send({ email: `x-${run}@test.dev`, role: "AGENT" })
      .expect(403);
  });

  it("nobody can be invited as OWNER", async () => {
    await ownerA
      .post("/team/invitations")
      .send({ email: `o-${run}@test.dev`, role: "OWNER" })
      .expect(400);
  });

  it("owner invites an admin and the admin accepts", async () => {
    const res = await ownerA
      .post("/team/invitations")
      .send({ email: ADMIN_EMAIL, role: "ADMIN" })
      .expect(201);
    await acceptInvite(adminUser, res.body.inviteUrl, "Admin Two");
    const me = await adminUser.get("/org/me").expect(200);
    expect(me.body.role).toBe("ADMIN");
  });

  it("admin cannot invite another admin but can invite a manager", async () => {
    await adminUser
      .post("/team/invitations")
      .send({ email: `x2-${run}@test.dev`, role: "ADMIN" })
      .expect(403);
    const res = await adminUser
      .post("/team/invitations")
      .send({ email: MANAGER_EMAIL, role: "MANAGER" })
      .expect(201);
    pendingInviteId = res.body.invitation.id;
  });

  it("nobody can modify the owner, and nobody can change their own access", async () => {
    const members = await membersOf(ownerA);
    const owner = members.find((member) => member.user.email === OWNER_A.email)!;
    await adminUser
      .patch(`/team/members/${owner.id}`)
      .send({ isActive: false })
      .expect(403);
    await ownerA
      .patch(`/team/members/${owner.id}`)
      .send({ role: "ADMIN" })
      .expect(400);
  });

  it("admin cannot promote an agent to admin (privilege escalation)", async () => {
    const members = await membersOf(adminUser);
    const agent = members.find((member) => member.user.email === AGENT_EMAIL)!;
    await adminUser
      .patch(`/team/members/${agent.id}`)
      .send({ role: "ADMIN" })
      .expect(403);
    const updated = await adminUser
      .patch(`/team/members/${agent.id}`)
      .send({ role: "MANAGER" })
      .expect(200);
    expect(updated.body.member.role).toBe("MANAGER");
    await adminUser
      .patch(`/team/members/${agent.id}`)
      .send({ role: "AGENT" })
      .expect(200);
  });

  it("deactivating a member cuts off access, reactivating restores it", async () => {
    const members = await membersOf(ownerA);
    const agent = members.find((member) => member.user.email === AGENT_EMAIL)!;
    await ownerA
      .patch(`/team/members/${agent.id}`)
      .send({ isActive: false })
      .expect(200);
    await agentUser.get("/org/me").expect(403);
    await ownerA
      .patch(`/team/members/${agent.id}`)
      .send({ isActive: true })
      .expect(200);
    await agentUser.get("/org/me").expect(200);
  });

  it("company B cannot see, modify or revoke company A's team", async () => {
    const mine = await membersOf(ownerB);
    expect(mine).toHaveLength(1);
    expect(mine[0].user.email).toBe(OWNER_B.email);

    const ownerAMembers = await membersOf(ownerA);
    const agent = ownerAMembers.find((member) => member.user.email === AGENT_EMAIL)!;
    await ownerB
      .patch(`/team/members/${agent.id}`)
      .send({ isActive: false })
      .expect(404);
    await ownerB.delete(`/team/invitations/${pendingInviteId}`).expect(404);

    const invitations = await ownerB.get("/team/invitations").expect(200);
    expect(invitations.body.invitations).toHaveLength(0);
  });

  it("expired invitations are rejected", async () => {
    const raw = crypto.randomBytes(32).toString("hex");
    await prisma.invitation.create({
      data: {
        orgId: orgA,
        email: `old-${run}@test.dev`,
        role: "AGENT",
        token: crypto.createHash("sha256").update(raw).digest("hex"),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    await request(app).get(`/invites/${raw}`).expect(404);
  });

  it("cannot invite someone who is already a member", async () => {
    await ownerA
      .post("/team/invitations")
      .send({ email: AGENT_EMAIL, role: "AGENT" })
      .expect(409);
  });
});
