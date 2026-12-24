import { app } from "./app";
import { closeIdleAiConversations } from "./lib/sweeper";

const port = Number(process.env.API_PORT ?? 4000);
app.listen(port, () => console.log(`API running on http://localhost:${port}`));

const idleMinutes = Number(process.env.AI_IDLE_CLOSE_MINUTES ?? 30);
setInterval(() => {
  closeIdleAiConversations(idleMinutes * 60_000).catch((e) => console.error("sweeper failed", e));
}, 5 * 60_000);