import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";
import { STAFF_ROLES } from "../../lib/permissions";
import { AiError, askAssistant } from "../../lib/ai-client";

export const chatRouter = Router();
chatRouter.use(requireAuth, requireTenant);

// LLM calls mehngi hoti hain: har user par limit
const limiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  keyGenerator: (req) => (req as TenantRequest).auth!.userId,
  validate: false,
  message: { error: "Too many messages. Please wait a minute." },
});

const schema = z.object({
  question: z.string().trim().min(1, "Type a message").max(1000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) }))
    .max(20)
    .default([]),
});

chatRouter.post("/", requireRole(...STAFF_ROLES), limiter, async (req: TenantRequest, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  try {
    // orgId sirf tenant middleware se
    const result = await askAssistant(req.tenant!.orgId, parsed.data.question, parsed.data.history);
    res.json(result);
  } catch (e) {
    if (e instanceof AiError) {
      return res.json({
        answer: "Our assistant is unavailable right now. Please ask for a human agent.",
        needsHuman: true,
        sources: [],
        reason: "ai_unreachable",
      });
    }
    throw e;
  }
});
