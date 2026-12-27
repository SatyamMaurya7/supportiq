import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import fs from "fs";
import os from "os";
import path from "path";
vi.mock("../lib/ai-client", () => {
  class AiError extends Error {
    status?: number;
    constructor(message: string, status?: number) {
      super(message);
      this.status = status;
    }
  }
  return {
    AiError,
    ingestDocument: vi.fn(async () => ({ chunkCount: 3 })),
    deleteDocumentVectors: vi.fn(async () => undefined),
    searchKnowledge: vi.fn(async () => [
      { text: "Refunds within 7 days", title: "Policy", documentId: "d1", chunkIndex: 0, score: 0.9 },
    ]),
  };
});
import { prisma } from "@supportiq/db";
import { app } from "../app";
import * as ai from "../lib/ai-client";
const run = Math.random().toString(36).slice(2, 8);
const PASSWORD = "Password123!";
const UPLOAD_DIR = path.join(os.tmpdir(), `siq-uploads-${run}`);
process.env.UPLOAD_DIR = UPLOAD_DIR;
const OWNER_A = { name: "Owner A", email: `ka-${run}@test.dev`, password: PASSWORD, companyName: `KB A ${run}` };
const OWNER_B = { name: "Owner B", email: `kb-${run}@test.dev`, password: PASSWORD, companyName: `KB B ${run}` };
const SA_EMAIL = `ksa-${run}@test.dev`;
const AGENT_EMAIL = `kagent-${run}@test.dev`;
const ANALYST_EMAIL = `kanalyst-${run}@test.dev`;
type Agent = ReturnType<typeof request.agent>;
const ownerA = request.agent(app);
const ownerB = request.agent(app);
const superAdmin = request.agent(app);
const agentA = request.agent(app);
const analystA = request.agent(app);
let orgA = "";
let orgB = "";
let docText = "";
let docFile = "";
let docFail = "";
const tokenFrom = (url: string) => url.split("/").pop()!;
async function joinAs(a: Agent, email: string, role: "AGENT" | "ANALYST", name: string) {
  const inv = await ownerA.post("/team/invitations").send({ email, role }).expect(201);
  await a
    .post(`/invites/${tokenFrom(inv.body.inviteUrl)}/accept`)
    .send({ name, password: PASSWORD })
    .expect(200);
}
type Doc = {
  id: string;
  status: string;
  chunkCount: number;
  error: string | null;
};
async function waitStatus(a: Agent, id: string, status: string): Promise<Doc> {
  for (let i = 0; i < 40; i++) {
    const r = await a.get("/knowledge/documents").expect(200);
    const d = (r.body.documents as Doc[]).find((x) => x.id === id);
    if (d?.status === status) return d;
    await new Promise((r2) => setTimeout(r2, 100));
  }
  throw new Error(`Document ${id} did not reach ${status}`);
}
beforeAll(async () => {
  const ra = await ownerA.post("/auth/register").send(OWNER_A).expect(201);
  const rb = await ownerB.post("/auth/register").send(OWNER_B).expect(201);
  orgA = ra.body.user.memberships[0].org.id;
  orgB = rb.body.user.memberships[0].org.id;
  await prisma.user.create({
    data: { email: SA_EMAIL, name: "Test SA", passwordHash: await bcrypt.hash(PASSWORD, 4), isSuperAdmin: true },
  });
  await superAdmin.post("/auth/login").send({ email: SA_EMAIL, password: PASSWORD }).expect(200);
  for (const id of [orgA, orgB]) {
    await superAdmin.patch(`/admin/organizations/${id}/status`).send({ status: "APPROVED" }).expect(200);
  }
  await joinAs(agentA, AGENT_EMAIL, "AGENT", "Agent One");
  await joinAs(analystA, ANALYST_EMAIL, "ANALYST", "Analyst One");
});
afterAll(async () => {
  const ids = [orgA, orgB].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { orgId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({
    where: { email: { in: [OWNER_A.email, OWNER_B.email, SA_EMAIL, AGENT_EMAIL, ANALYST_EMAIL] } },
  });
  fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
  await prisma.$disconnect();
});
describe("knowledge base", () => {
  it("indexes a text document for the caller's own company", async () => {
    const res = await ownerA
      .post("/knowledge/documents/text")
      .send({ title: "Refund policy", content: "Refunds are accepted within 7 days of delivery for unused items." })
      .expect(202);
    docText = res.body.document.id;
    expect(res.body.document.status).toBe("PROCESSING");
    const done = await waitStatus(ownerA, docText, "READY");
    expect(done.chunkCount).toBe(3);
    const call = vi.mocked(ai.ingestDocument).mock.calls.find((c) => c[0].documentId === docText)![0];
    expect(call.orgId).toBe(orgA);
  });
  it("accepts a file upload and stores it on disk", async () => {
    const res = await ownerA
      .post("/knowledge/documents")
      .field("title", "Shipping FAQ")
      .attach("file", Buffer.from("Shipping takes 3 to 5 business days across India."), "shipping.txt")
      .expect(202);
    docFile = res.body.document.id;
    expect(res.body.document.title).toBe("Shipping FAQ");
    await waitStatus(ownerA, docFile, "READY");
    expect(fs.readdirSync(path.join(UPLOAD_DIR, orgA)).length).toBeGreaterThan(0);
  });
  it("rejects unsupported files and invalid input", async () => {
    await ownerA.post("/knowledge/documents").attach("file", Buffer.from("x"), "virus.exe").expect(400);
    await ownerA.post("/knowledge/documents").expect(400);
    await ownerA.post("/knowledge/documents/text").send({ title: "Short", content: "hi" }).expect(400);
    await ownerA.post("/knowledge/search").send({ query: "" }).expect(400);
  });
  it("company B cannot see, re-index or delete company A's documents", async () => {
    const list = await ownerB.get("/knowledge/documents").expect(200);
    expect(
      (
        list.body.documents as {
          id: string;
        }[]
      ).some((d) => d.id === docText || d.id === docFile),
    ).toBe(false);
    await ownerB.post(`/knowledge/documents/${docText}/reindex`).expect(404);
    await ownerB.delete(`/knowledge/documents/${docText}`).expect(404);
    expect(vi.mocked(ai.deleteDocumentVectors).mock.calls.some((c) => c[0] === orgA)).toBe(false);
  });
  it("search always uses the caller's company and ignores a client-sent orgId", async () => {
    const res = await ownerB.post("/knowledge/search").send({ query: "refund policy", orgId: orgA }).expect(200);
    expect(res.body.results).toHaveLength(1);
    expect(vi.mocked(ai.searchKnowledge).mock.calls.at(-1)![0]).toBe(orgB);
    await ownerA.post("/knowledge/search").send({ query: "refund policy" }).expect(200);
    expect(vi.mocked(ai.searchKnowledge).mock.calls.at(-1)![0]).toBe(orgA);
  });
  it("agents can read and search but not change; analysts can only read", async () => {
    await agentA.get("/knowledge/documents").expect(200);
    await agentA.post("/knowledge/search").send({ query: "refund policy" }).expect(200);
    await agentA
      .post("/knowledge/documents/text")
      .send({ title: "Nope", content: "Agents are not allowed to add documents." })
      .expect(403);
    await agentA.delete(`/knowledge/documents/${docText}`).expect(403);
    await analystA.get("/knowledge/documents").expect(200);
    await analystA.post("/knowledge/search").send({ query: "refund policy" }).expect(403);
  });
  it("a failed ingestion is marked FAILED and re-indexing recovers it", async () => {
    vi.mocked(ai.ingestDocument).mockRejectedValueOnce(new ai.AiError("No readable text found", 422));
    const res = await ownerA
      .post("/knowledge/documents/text")
      .send({ title: "Broken one", content: "This document will fail the first time it is processed." })
      .expect(202);
    docFail = res.body.document.id;
    const failed = await waitStatus(ownerA, docFail, "FAILED");
    expect(failed.error).toContain("No readable text");
    await ownerA.post(`/knowledge/documents/${docFail}/reindex`).expect(202);
    await waitStatus(ownerA, docFail, "READY");
  });
  it("delete removes vectors first; if that fails the document stays", async () => {
    vi.mocked(ai.deleteDocumentVectors).mockRejectedValueOnce(new ai.AiError("down"));
    await ownerA.delete(`/knowledge/documents/${docFail}`).expect(502);
    const still = await ownerA.get("/knowledge/documents").expect(200);
    expect(
      (
        still.body.documents as {
          id: string;
        }[]
      ).some((d) => d.id === docFail),
    ).toBe(true);
    await ownerA.delete(`/knowledge/documents/${docFail}`).expect(200);
    expect(vi.mocked(ai.deleteDocumentVectors)).toHaveBeenCalledWith(orgA, docFail);
    const after = await ownerA.get("/knowledge/documents").expect(200);
    expect(
      (
        after.body.documents as {
          id: string;
        }[]
      ).some((d) => d.id === docFail),
    ).toBe(false);
  });
});
