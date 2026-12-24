import { Router } from "express";
import { z } from "zod";
import { prisma, Prisma } from "@supportiq/db";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, requireRole, type TenantRequest } from "../../middleware/tenant";
import { STAFF_ROLES } from "../../lib/permissions";

export const customersRouter = Router();
customersRouter.use(requireAuth, requireTenant);

const customerSelect = { id: true, name: true, email: true, phone: true, createdAt: true } as const;

customersRouter.get("/", async (req: TenantRequest, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
  const customers = await prisma.customer.findMany({
    where: {
      orgId: req.tenant!.orgId,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
              { phone: { contains: q } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { ...customerSelect, _count: { select: { conversations: true } } },
  });
  res.json({ customers });
});

const createSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email").optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .regex(/^[+0-9 ()-]{6,20}$/, "Enter a valid phone number")
    .optional()
    .or(z.literal("")),
});

customersRouter.post("/", requireRole(...STAFF_ROLES), async (req: TenantRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { name, email, phone } = parsed.data;

  try {
    const customer = await prisma.customer.create({
      data: {
        orgId: req.tenant!.orgId,
        name,
        email: email || null,
        phone: phone || null,
      },
      select: customerSelect,
    });
    res.status(201).json({ customer });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return res.status(409).json({ error: "A customer with this email or phone already exists" });
    }
    throw e;
  }
});

customersRouter.get("/:id", async (req: TenantRequest, res) => {
  const customer = await prisma.customer.findFirst({
    where: { id: String(req.params.id), orgId: req.tenant!.orgId },
    select: {
      ...customerSelect,
      conversations: {
        orderBy: { lastMessageAt: "desc" },
        take: 20,
        select: { id: true, status: true, channel: true, lastMessageAt: true },
      },
    },
  });
  if (!customer) return res.status(404).json({ error: "Customer not found" });
  res.json({ customer });
});