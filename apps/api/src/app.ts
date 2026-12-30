import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { prisma } from "@supportiq/db";
import { getSecret } from "./lib/jwt";
import { authRouter } from "./modules/auth/auth.routes";
import { passwordRouter } from "./modules/auth/password.routes";
import { adminRouter } from "./modules/admin/admin.routes";
import { platformRouter } from "./modules/admin/platform.routes";
import { orgRouter } from "./modules/org/org.routes";
import { usageRouter } from "./modules/org/usage.routes";
import { teamRouter } from "./modules/team/team.routes";
import { inviteRouter } from "./modules/invite/invite.routes";
import { customersRouter } from "./modules/customers/customers.routes";
import { conversationsRouter } from "./modules/conversations/conversations.routes";
import { realtimeRouter } from "./modules/realtime/realtime.routes";
import { knowledgeRouter } from "./modules/knowledge/knowledge.routes";
import { chatRouter } from "./modules/chat/chat.routes";
import { widgetRouter } from "./modules/widget/widget.routes";
import { widgetSettingsRouter } from "./modules/org/widget-settings.routes";
import { ticketsRouter } from "./modules/tickets/tickets.routes";
import { analyticsRouter } from "./modules/analytics/analytics.routes";
import { orderIntegrationRouter } from "./modules/integrations/orders.routes";
getSecret();
export const app = express();
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(
  "/widget",
  cors({ origin: true, methods: ["GET", "POST"], allowedHeaders: ["Content-Type", "x-visitor-token"] }),
  express.json({ limit: "10kb" }),
  widgetRouter,
);
app.use(cors({ origin: process.env.WEB_URL, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "up" });
  } catch {
    res.status(503).json({ status: "error", db: "down" });
  }
});
app.use("/auth", authRouter);
app.use("/auth", passwordRouter);
app.use("/admin", adminRouter);
app.use("/admin", platformRouter);
app.use("/org", orgRouter);
app.use("/team", teamRouter);
app.use("/invites", inviteRouter);
app.use("/customers", customersRouter);
app.use("/conversations", conversationsRouter);
app.use("/realtime", realtimeRouter);
app.use("/knowledge", knowledgeRouter);
app.use("/chat", chatRouter);
app.use("/tickets", ticketsRouter);
app.use("/analytics", analyticsRouter);
app.use("/integrations/orders", orderIntegrationRouter);
app.use("/org/widget", widgetSettingsRouter);
app.use("/org/usage", usageRouter);
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});
