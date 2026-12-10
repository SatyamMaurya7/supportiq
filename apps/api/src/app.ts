import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { prisma } from "@supportiq/db";
import { getSecret } from "./lib/jwt";
import { authRouter } from "./modules/auth/auth.routes";
import { adminRouter } from "./modules/admin/admin.routes";
import { orgRouter } from "./modules/org/org.routes";
import { teamRouter } from "./modules/team/team.routes";
import { inviteRouter } from "./modules/invite/invite.routes";

import { customersRouter } from "./modules/customers/customers.routes";
import { conversationsRouter } from "./modules/conversations/conversations.routes";
import { realtimeRouter } from "./modules/realtime/realtime.routes";

getSecret(); // JWT_SECRET sahi nahi hai to start hi nahi hoga

export const app = express();

app.use(helmet());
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
app.use("/admin", adminRouter);
app.use("/org", orgRouter);
app.use("/team", teamRouter);
app.use("/invites", inviteRouter);
app.use("/customers", customersRouter);
app.use("/conversations", conversationsRouter);
app.use("/realtime", realtimeRouter);

app.use(
  (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: "Something went wrong" });
  }
);