"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type TicketItem } from "@/lib/api";
import { selectClass } from "@/lib/roles";
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/tickets";
export function CreateTicketButton({ conversationId, defaultTitle }: { conversationId: string; defaultTitle: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(defaultTitle);
  const [category, setCategory] = useState("GENERAL");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{
        ticket: TicketItem;
      }>("/tickets", {
        method: "POST",
        body: JSON.stringify({ conversationId, title, category }),
      });
      router.push(`/tickets/${r.ticket.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
      setBusy(false);
    }
  }
  if (!open)
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        Create ticket
      </Button>
    );
  return (
    <form onSubmit={go} className="flex flex-wrap items-center gap-2">
      <Input className="h-9 w-56" required minLength={3} value={title} onChange={(e) => setTitle(e.target.value)} />
      <select
        className={selectClass}
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        aria-label="Category"
      >
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {CATEGORY_LABEL[c]}
          </option>
        ))}
      </select>
      <Button type="submit" disabled={busy}>
        Create
      </Button>
      <Button type="button" variant="outline" onClick={() => setOpen(false)}>
        Cancel
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </form>
  );
}
