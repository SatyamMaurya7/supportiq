"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { selectClass } from "@/lib/roles";

export function PlanSelect({
  orgId,
  current,
  plans,
}: {
  orgId: string;
  current: string | null;
  plans: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(current ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setMsg("");
    setError("");
    try {
      await api(`/admin/organizations/${orgId}/plan`, {
        method: "PATCH",
        body: JSON.stringify({ planId: value || null }),
      });
      setMsg("Plan updated");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select className={selectClass} value={value} onChange={(e) => setValue(e.target.value)} aria-label="Plan">
          <option value="">Default (Free limits)</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <Button size="sm" onClick={save} disabled={busy}>Save plan</Button>
      </div>
      {msg && <p className="text-sm text-emerald-600 dark:text-emerald-400">{msg}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}