"use client";
import { useEffect, useRef, useState } from "react";
import { Lock, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, type Assignee, type ChatMessage, type ConversationItem } from "@/lib/api";
import { useLiveEvents } from "@/lib/use-live";
import { roleLabel, selectClass } from "@/lib/roles";
import { CreateTicketButton } from "@/components/create-ticket-button";
type Props = {
  conversation: ConversationItem;
  initialMessages: ChatMessage[];
  assignees: Assignee[];
  canWrite: boolean;
};
const time = (d: string) => new Date(d).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
export function ConversationThread({ conversation, initialMessages, assignees, canWrite }: Props) {
  const id = conversation.id;
  const [messages, setMessages] = useState(initialMessages);
  const [status, setStatus] = useState(conversation.status);
  const [mode, setMode] = useState(conversation.mode);
  const [assignee, setAssignee] = useState(conversation.assignedTo?.id ?? "");
  const [text, setText] = useState("");
  const [internal, setInternal] = useState(false);
  const [sim, setSim] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const addMessage = (m: ChatMessage) => setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
  async function reload() {
    const r = await api<{
      messages: ChatMessage[];
    }>(`/conversations/${id}`);
    setMessages(r.messages);
  }
  useLiveEvents(
    {
      "message.created": (d) => {
        const m = d as ChatMessage;
        if (m.conversationId === id) addMessage(m);
      },
      "conversation.updated": (d) => {
        const c = d as ConversationItem;
        if (c.id === id) {
          setStatus(c.status);
          setMode(c.mode);
          setAssignee(c.assignedTo?.id ?? "");
        }
      },
    },
    () => void reload(),
  );
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await api<{
        message: ChatMessage;
      }>(`/conversations/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: text, isInternal: internal }),
      });
      addMessage(res.message);
      setText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send");
    } finally {
      setBusy(false);
    }
  }
  async function simulate(e: React.FormEvent) {
    e.preventDefault();
    if (!sim.trim()) return;
    try {
      const res = await api<{
        message: ChatMessage;
      }>(`/conversations/${id}/simulate-customer`, {
        method: "POST",
        body: JSON.stringify({ body: sim }),
      });
      addMessage(res.message);
      setSim("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    }
  }
  async function patch(body: { status?: "OPEN" | "CLOSED"; assignedToId?: string | null; mode?: "AI" }) {
    setError("");
    try {
      const res = await api<{
        conversation: ConversationItem;
      }>(`/conversations/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setStatus(res.conversation.status);
      setMode(res.conversation.mode);
      setAssignee(res.conversation.assignedTo?.id ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    }
  }
  const closed = status === "CLOSED";
  return (
    <Card className="flex flex-col gap-0 p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold">{conversation.customer.name}</h2>
            <Badge variant="secondary">{conversation.channel}</Badge>
            <Badge
              className={
                closed
                  ? "bg-slate-500/15 text-slate-600 dark:text-slate-300"
                  : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              }
            >
              {status}
            </Badge>
            <Badge
              className={
                mode === "AI"
                  ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                  : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
              }
            >
              {mode === "AI" ? "AI active" : mode === "HUMAN_REQUESTED" ? "Needs human" : "Human handling"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {[conversation.customer.email, conversation.customer.phone].filter(Boolean).join(" · ") ||
              "No contact details"}
          </p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            <select
              className={selectClass}
              value={assignee}
              onChange={(e) => patch({ assignedToId: e.target.value || null })}
              aria-label="Assign conversation"
            >
              <option value="">Unassigned</option>
              {assignees.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({roleLabel(a.role)})
                </option>
              ))}
            </select>
            <CreateTicketButton
              conversationId={id}
              defaultTitle={conversation.subject || `Issue from ${conversation.customer.name}`}
            />
            {mode !== "AI" && !closed && (
              <Button variant="outline" onClick={() => patch({ mode: "AI" })}>
                Return to AI
              </Button>
            )}
            <Button
              variant={closed ? "default" : "outline"}
              onClick={() => patch({ status: closed ? "OPEN" : "CLOSED" })}
            >
              {closed ? "Reopen" : "Close"}
            </Button>
          </div>
        )}
      </div>

      <div className="h-[50vh] space-y-3 overflow-y-auto p-5">
        {messages.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No messages yet.</p>}
        {messages.map((m) => {
          if (m.senderType === "SYSTEM") {
            return (
              <p key={m.id} className="text-center text-xs text-muted-foreground">
                {m.body}
              </p>
            );
          }
          const mine = m.senderType === "AGENT" || m.senderType === "AI";
          const style = m.isInternal
            ? "ml-auto border border-dashed border-amber-500/60 bg-amber-500/10"
            : m.senderType === "CUSTOMER"
              ? "mr-auto bg-muted"
              : m.senderType === "AI"
                ? "ml-auto ai-gradient text-white"
                : "ml-auto bg-primary text-primary-foreground";
          const label = m.isInternal
            ? `Internal note · ${m.sender?.name ?? "Agent"}`
            : m.senderType === "CUSTOMER"
              ? conversation.customer.name
              : m.senderType === "AI"
                ? "AI assistant"
                : (m.sender?.name ?? "Agent");
          return (
            <div
              key={m.id}
              className={`flex max-w-[75%] flex-col ${mine ? "ml-auto items-end" : "mr-auto items-start"}`}
            >
              <span className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
                {m.isInternal && <Lock className="h-3 w-3" />}
                {label} · <span suppressHydrationWarning>{time(m.createdAt)}</span>
              </span>
              <div className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm ${style}`}>{m.body}</div>
            </div>
          );
        })}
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

      {canWrite ? (
        <div className="space-y-3 border-t border-border p-5">
          {closed ? (
            <p className="text-sm text-muted-foreground">This conversation is closed. Reopen it to reply.</p>
          ) : (
            <form onSubmit={send} className="space-y-2">
              <div className="flex gap-2">
                <Input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={internal ? "Write an internal note (customer cannot see it)" : "Write a reply"}
                  className={internal ? "border-amber-500/60" : ""}
                />
                <Button type="submit" disabled={busy}>
                  <Send className="mr-1.5 h-4 w-4" /> {internal ? "Add note" : "Send"}
                </Button>
              </div>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
                Internal note (only your team can see it)
              </label>
            </form>
          )}

          {process.env.NODE_ENV !== "production" && !closed && (
            <form onSubmit={simulate} className="flex gap-2 rounded-md border border-dashed border-border p-3">
              <Input
                value={sim}
                onChange={(e) => setSim(e.target.value)}
                placeholder="DEV: simulate a message from the customer"
              />
              <Button type="submit" variant="outline">
                Simulate
              </Button>
            </form>
          )}
        </div>
      ) : (
        <p className="border-t border-border p-5 text-sm text-muted-foreground">
          Your role has read-only access to conversations.
        </p>
      )}
    </Card>
  );
}
