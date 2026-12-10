import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { requireTenant, type TenantRequest } from "../../middleware/tenant";
import { subscribe } from "../../lib/events";

export const realtimeRouter = Router();

realtimeRouter.get(
  "/stream",
  requireAuth,
  requireTenant,
  (req: TenantRequest, res) => {
    res.set({
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Content-Type": "text/event-stream",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    res.write(": connected\n\n");

    const unsubscribe = subscribe(req.tenant!.orgId, (event) => {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);
    });
    const heartbeat = setInterval(() => res.write(": keepalive\n\n"), 25_000);

    res.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  }
);
