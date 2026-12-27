"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type CustomerItem, type TicketItem } from "@/lib/api";
import { selectClass } from "@/lib/roles";
import { CATEGORIES, CATEGORY_LABEL, PRIORITIES, PRIORITY_LABEL } from "@/lib/tickets";
export function NewTicketForm({ customers }: { customers: CustomerItem[] }) {
  const router = useRouter();
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("GENERAL");
  const [priority, setPriority] = useState("MEDIUM");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (customers.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">Add a customer first (Customers page), then create a ticket.</p>
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{
        ticket: TicketItem;
      }>("/tickets", {
        method: "POST",
        body: JSON.stringify({ customerId, title, category, priority }),
      });
      router.push(`/tickets/${r.ticket.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-[1fr_2fr_auto_auto_auto]">
        <select
          className={selectClass}
          value={customerId}
          onChange={(e) => setCustomerId(e.target.value)}
          aria-label="Customer"
        >
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <Input
          required
          minLength={3}
          placeholder="What is the issue?"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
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
        <select
          className={selectClass}
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
          aria-label="Priority"
        >
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
        <Button type="submit" disabled={busy}>
          {busy ? "Creating..." : "Create ticket"}
        </Button>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
    </form>
  );
}
