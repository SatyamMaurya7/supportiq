import { Router, type NextFunction, type Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { z } from "zod";
import { prisma, DocSource, DocStatus } from "@supportiq/db";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";
import { STAFF_ROLES, KB_MANAGE_ROLES } from "../../lib/permissions";
import { AiError, ingestDocument, deleteDocumentVectors, searchKnowledge } from "../../lib/ai-client";
import { checkLimit } from "../../lib/plans";
export const knowledgeRouter = Router();
knowledgeRouter.use(requireAuth, requireTenant);
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXT = new Set([".pdf", ".docx", ".txt", ".md"]);
const STALE_MS = 10 * 60 * 1000;
const uploadRoot = () => path.resolve(process.env.UPLOAD_DIR ?? "uploads");
const docSelect = {
  id: true,
  title: true,
  sourceType: true,
  fileName: true,
  sizeBytes: true,
  status: true,
  error: true,
  chunkCount: true,
  createdAt: true,
  updatedAt: true,
} as const;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, ALLOWED_EXT.has(path.extname(file.originalname).toLowerCase())),
});
function single(req: TenantRequest, res: Response, next: NextFunction) {
  upload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      const tooBig = err.code === "LIMIT_FILE_SIZE";
      return res
        .status(tooBig ? 413 : 400)
        .json({ error: tooBig ? "File is too large (max 10 MB)" : "Invalid upload" });
    }
    if (err) return next(err);
    next();
  });
}
function fail(res: Response, e: unknown) {
  if (e instanceof AiError) return res.status(502).json({ error: e.message });
  console.error(e);
  return res.status(500).json({ error: "Something went wrong" });
}
async function runIngest(a: {
  orgId: string;
  docId: string;
  title: string;
  fileName: string;
  data: Buffer;
  mimeType?: string;
}) {
  try {
    const { chunkCount } = await ingestDocument({
      orgId: a.orgId,
      documentId: a.docId,
      title: a.title,
      fileName: a.fileName,
      data: a.data,
      mimeType: a.mimeType,
    });
    const r = await prisma.knowledgeDocument.updateMany({
      where: { id: a.docId, orgId: a.orgId },
      data: { status: DocStatus.READY, chunkCount, error: null },
    });
    if (r.count === 0) await deleteDocumentVectors(a.orgId, a.docId).catch(() => {});
  } catch (e) {
    const msg = e instanceof AiError ? e.message : "Processing failed";
    if (!(e instanceof AiError)) console.error(e);
    await prisma.knowledgeDocument.updateMany({
      where: { id: a.docId, orgId: a.orgId },
      data: { status: DocStatus.FAILED, error: msg.slice(0, 300), chunkCount: 0 },
    });
  }
}
const audit = (orgId: string, actorId: string, action: string, entityId: string, metadata?: object) =>
  prisma.auditLog.create({
    data: { orgId, actorId, action, entity: "KnowledgeDocument", entityId, metadata },
  });
knowledgeRouter.get("/documents", async (req: TenantRequest, res) => {
  const documents = await prisma.knowledgeDocument.findMany({
    where: { orgId: req.tenant!.orgId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: docSelect,
  });
  res.json({ documents });
});
knowledgeRouter.post("/documents", requireRole(...KB_MANAGE_ROLES), single, async (req: TenantRequest, res) => {
  const file = req.file;
  if (!file || file.size === 0) {
    return res.status(400).json({ error: "Choose a PDF, DOCX, TXT or MD file (max 10 MB)" });
  }
  const { orgId } = req.tenant!;
  const cap = await checkLimit(orgId, "documents");
  if (!cap.ok) {
    return res.status(403).json({
      error: `Your ${cap.plan} plan allows ${cap.limit} documents. Delete one or ask the platform admin to upgrade.`,
      code: "plan_limit",
    });
  }
  const originalName = Buffer.from(file.originalname, "latin1").toString("utf8");
  const ext = path.extname(originalName).toLowerCase();
  const rawTitle = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const title = (rawTitle || path.basename(originalName, ext)).slice(0, 120);
  try {
    const doc = await prisma.knowledgeDocument.create({
      data: {
        orgId,
        title,
        sourceType: DocSource.FILE,
        fileName: originalName.slice(0, 200),
        mimeType: file.mimetype,
        sizeBytes: file.size,
        createdById: req.auth!.userId,
      },
      select: docSelect,
    });
    const relPath = path.join(orgId, `${doc.id}${ext}`);
    await fs.promises.mkdir(path.join(uploadRoot(), orgId), { recursive: true });
    await fs.promises.writeFile(path.join(uploadRoot(), relPath), file.buffer);
    await prisma.knowledgeDocument.update({ where: { id: doc.id }, data: { storagePath: relPath } });
    await audit(orgId, req.auth!.userId, "knowledge.uploaded", doc.id, { title });
    void runIngest({
      orgId,
      docId: doc.id,
      title,
      fileName: originalName,
      data: file.buffer,
      mimeType: file.mimetype,
    }).catch(console.error);
    res.status(202).json({ document: doc });
  } catch (e) {
    fail(res, e);
  }
});
const textSchema = z.object({
  title: z.string().trim().min(2, "Title is too short").max(120),
  content: z.string().trim().min(20, "Write at least 20 characters").max(50000),
});
knowledgeRouter.post("/documents/text", requireRole(...KB_MANAGE_ROLES), async (req: TenantRequest, res) => {
  const parsed = textSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { title, content } = parsed.data;
  const { orgId } = req.tenant!;
  const cap = await checkLimit(orgId, "documents");
  if (!cap.ok) {
    return res.status(403).json({
      error: `Your ${cap.plan} plan allows ${cap.limit} documents. Delete one or ask the platform admin to upgrade.`,
      code: "plan_limit",
    });
  }
  try {
    const doc = await prisma.knowledgeDocument.create({
      data: {
        orgId,
        title,
        sourceType: DocSource.TEXT,
        content,
        sizeBytes: Buffer.byteLength(content),
        createdById: req.auth!.userId,
      },
      select: docSelect,
    });
    await audit(orgId, req.auth!.userId, "knowledge.text_added", doc.id, { title });
    void runIngest({
      orgId,
      docId: doc.id,
      title,
      fileName: `${doc.id}.txt`,
      data: Buffer.from(content, "utf8"),
      mimeType: "text/plain",
    }).catch(console.error);
    res.status(202).json({ document: doc });
  } catch (e) {
    fail(res, e);
  }
});
knowledgeRouter.post("/documents/:id/reindex", requireRole(...KB_MANAGE_ROLES), async (req: TenantRequest, res) => {
  const { orgId } = req.tenant!;
  try {
    const doc = await prisma.knowledgeDocument.findFirst({
      where: { id: String(req.params.id), orgId },
    });
    if (!doc) return res.status(404).json({ error: "Document not found" });
    if (doc.status === DocStatus.PROCESSING && Date.now() - doc.updatedAt.getTime() < STALE_MS) {
      return res.status(409).json({ error: "This document is still being processed" });
    }
    let data: Buffer;
    let fileName: string;
    if (doc.sourceType === DocSource.TEXT) {
      data = Buffer.from(doc.content ?? "", "utf8");
      fileName = `${doc.id}.txt`;
    } else {
      try {
        data = await fs.promises.readFile(path.join(uploadRoot(), doc.storagePath ?? ""));
      } catch {
        return res.status(409).json({ error: "The original file is missing. Please upload it again." });
      }
      fileName = doc.fileName ?? `${doc.id}.txt`;
    }
    const updated = await prisma.knowledgeDocument.update({
      where: { id: doc.id },
      data: { status: DocStatus.PROCESSING, error: null },
      select: docSelect,
    });
    await audit(orgId, req.auth!.userId, "knowledge.reindexed", doc.id);
    void runIngest({
      orgId,
      docId: doc.id,
      title: doc.title,
      fileName,
      data,
      mimeType: doc.mimeType ?? undefined,
    }).catch(console.error);
    res.status(202).json({ document: updated });
  } catch (e) {
    fail(res, e);
  }
});
knowledgeRouter.delete("/documents/:id", requireRole(...KB_MANAGE_ROLES), async (req: TenantRequest, res) => {
  const { orgId } = req.tenant!;
  try {
    const doc = await prisma.knowledgeDocument.findFirst({
      where: { id: String(req.params.id), orgId },
    });
    if (!doc) return res.status(404).json({ error: "Document not found" });
    if (doc.status === DocStatus.PROCESSING && Date.now() - doc.updatedAt.getTime() < STALE_MS) {
      return res.status(409).json({ error: "Wait until processing finishes, then delete" });
    }
    try {
      await deleteDocumentVectors(orgId, doc.id);
    } catch {
      return res.status(502).json({ error: "Could not remove this document from the AI index. Please try again." });
    }
    await prisma.knowledgeDocument.deleteMany({ where: { id: doc.id, orgId } });
    if (doc.storagePath) {
      await fs.promises.rm(path.join(uploadRoot(), doc.storagePath), { force: true }).catch(() => {});
    }
    await audit(orgId, req.auth!.userId, "knowledge.deleted", doc.id, { title: doc.title });
    res.json({ ok: true });
  } catch (e) {
    fail(res, e);
  }
});
const searchSchema = z.object({
  query: z.string().trim().min(2, "Type a question").max(500),
  topK: z.number().int().min(1).max(10).default(5),
});
knowledgeRouter.post("/search", requireRole(...STAFF_ROLES), async (req: TenantRequest, res) => {
  const parsed = searchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  try {
    const results = await searchKnowledge(req.tenant!.orgId, parsed.data.query, parsed.data.topK);
    res.json({ results });
  } catch (e) {
    fail(res, e);
  }
});
