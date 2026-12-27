"use client";
import { useEffect, useRef, useState } from "react";
import { Bot, Send, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, type ChatReply, type ChatSource } from "@/lib/api";
type Msg = {
  role: "user" | "assistant";
  content: string;
  sources?: ChatSource[];
  needsHuman?: boolean;
};
export function ChatPlayground() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs.length, busy]);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q || busy) return;
    setError("");
    const history = msgs.map((m) => ({ role: m.role, content: m.content }));
    setMsgs((p) => [...p, { role: "user", content: q }]);
    setText("");
    setBusy(true);
    try {
      const r = await api<ChatReply>("/chat", {
        method: "POST",
        body: JSON.stringify({ question: q, history }),
      });
      setMsgs((p) => [...p, { role: "assistant", content: r.answer, sources: r.sources, needsHuman: r.needsHuman }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="flex flex-col gap-0 p-0">
      <div className="h-[55vh] space-y-4 overflow-y-auto p-5">
        {msgs.length === 0 && (
          <p className="py-16 text-center text-sm text-muted-foreground">
            Ask anything your customers might ask. Try English, Hindi or Hinglish.
          </p>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`flex gap-2 ${m.role === "user" ? "justify-end" : ""}`}>
            {m.role === "assistant" && (
              <span className="ai-gradient grid h-8 w-8 shrink-0 place-items-center rounded-full text-white">
                <Bot className="h-4 w-4" />
              </span>
            )}
            <div className="max-w-[75%]">
              <div
                className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm ${m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"}`}
              >
                {m.content}
              </div>
              {m.sources && m.sources.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Sources: {m.sources.map((s) => s.title).join(", ")}
                </p>
              )}
              {m.needsHuman && (
                <p className="mt-1 flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                  <UserRound className="h-3 w-3" /> Would be handed over to a human agent
                </p>
              )}
            </div>
          </div>
        ))}
        {busy && <p className="text-sm text-muted-foreground">Assistant is typing...</p>}
        <div ref={bottom} />
      </div>
      {error && (
        <p
          role="alert"
          className="mx-5 mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <form onSubmit={send} className="flex gap-2 border-t border-border p-4">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a customer question"
          maxLength={1000}
        />
        <Button type="submit" disabled={busy}>
          <Send className="mr-1.5 h-4 w-4" /> Send
        </Button>
      </form>
    </Card>
  );
}
