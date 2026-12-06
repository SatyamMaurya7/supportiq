import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { prisma } from "@supportiq/db";
import { getSecret } from "./lib/jwt";
import { authRouter } from "./modules/auth/auth.routes";

getSecret(); // JWT_SECRET sahi nahi hai to server start hi nahi hoga

const app = express();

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

// Unexpected errors: stack trace client ko nahi jayega
app.use(
  (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: "Something went wrong" });
  }
);

const port = Number(process.env.API_PORT ?? 4000);
app.listen(port, () => console.log(`API running on http://localhost:${port}`));