"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { api, type KnowledgeDoc } from "@/lib/api";
export function DocActions({ id, status }: { id: string; status: KnowledgeDoc["status"] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      setConfirming(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={busy || status === "PROCESSING"}
        onClick={() => run(() => api(`/knowledge/documents/${id}/reindex`, { method: "POST" }))}
      >
        Re-index
      </Button>
      {confirming ? (
        <>
          <Button
            size="sm"
            variant="destructive"
            disabled={busy}
            onClick={() => run(() => api(`/knowledge/documents/${id}`, { method: "DELETE" }))}
          >
            Confirm delete
          </Button>
          <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirming(true)}>
          Delete
        </Button>
      )}
      {error && <span className="w-full text-right text-xs text-destructive">{error}</span>}
    </div>
  );
}
