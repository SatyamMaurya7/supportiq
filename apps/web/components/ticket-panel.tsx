"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { api, type Assignee, type TicketItem, type TicketStatus } from "@/lib/api";
import { roleLabel, selectClass } from "@/lib/roles";
import { CATEGORIES, CATEGORY_LABEL, PRIORITIES, PRIORITY_LABEL, STATUS_LABEL } from "@/lib/tickets";
export function TicketPanel({
  ticket,
  allowedNext,
  assignees,
  canWrite,
}: {
  ticket: TicketItem;
  allowedNext: TicketStatus[];
  assignees: Assignee[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      await api(`/tickets/${ticket.id}`, { method: "PATCH", body: JSON.stringify(body) });
      setNote("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  if (!canWrite) {
    return <p className="text-sm text-muted-foreground">Your role has read-only access to tickets.</p>;
  }
  const field = "space-y-1.5";
  return (
    <div className="space-y-4">
      <div className={field}>
        <label className="text-sm font-medium">Move to</label>
        <select
          className={`${selectClass} w-full`}
          value=""
          disabled={busy || allowedNext.length === 0}
          onChange={(e) => e.target.value && patch({ status: e.target.value, note })}
        >
          <option value="">{allowedNext.length ? "Choose next status..." : "No further steps"}</option>
          {allowedNext.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <Input
          placeholder="Note for the history (optional)"
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <div className={field}>
        <label className="text-sm font-medium">Priority</label>
        <select
          className={`${selectClass} w-full`}
          value={ticket.priority}
          disabled={busy}
          onChange={(e) => patch({ priority: e.target.value })}
        >
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
      </div>

      <div className={field}>
        <label className="text-sm font-medium">Category</label>
        <select
          className={`${selectClass} w-full`}
          value={ticket.category}
          disabled={busy}
          onChange={(e) => patch({ category: e.target.value })}
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
      </div>

      <div className={field}>
        <label className="text-sm font-medium">Assigned to</label>
        <select
          className={`${selectClass} w-full`}
          value={ticket.assignedTo?.id ?? ""}
          disabled={busy}
          onChange={(e) => patch({ assignedToId: e.target.value || null })}
        >
          <option value="">Unassigned</option>
          {assignees.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({roleLabel(a.role)})
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
    </div>
  );
}
