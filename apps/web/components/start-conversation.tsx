"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type ConversationItem } from "@/lib/api";
export function StartConversation({ customerId }: { customerId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api<{
        conversation: ConversationItem;
      }>("/conversations", {
        method: "POST",
        body: JSON.stringify({ customerId, message: text || undefined }),
      });
      router.push(`/inbox/${res.conversation.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
      setBusy(false);
    }
  }
  if (!open) {
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Start conversation
      </Button>
    );
  }
  return (
    <form onSubmit={go} className="flex items-center justify-end gap-2">
      <Input
        className="h-8 max-w-[220px]"
        placeholder="Customer's first message"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Button size="sm" type="submit" disabled={busy}>
        Start
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </form>
  );
}
