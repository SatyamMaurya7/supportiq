"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

export function NewPlanForm() {
  const router = useRouter();
  const [f, setF] = useState({ name: "", maxMembers: "10", monthlyAiReplies: "1000", maxDocuments: "50" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/admin/plans", {
        method: "POST",
        body: JSON.stringify({
          name: f.name,
          maxMembers: Number(f.maxMembers),
          monthlyAiReplies: Number(f.monthlyAiReplies),
          maxDocuments: Number(f.maxDocuments),
        }),
      });
      setF({ ...f, name: "" });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  const label = "text-xs font-medium text-muted-foreground";
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-5">
        <div className="space-y-1"><span className={label}>Name</span><Input required value={f.name} onChange={set("name")} placeholder="Business" /></div>
        <div className="space-y-1"><span className={label}>Max members</span><Input required type="number" min={1} value={f.maxMembers} onChange={set("maxMembers")} /></div>
        <div className="space-y-1"><span className={label}>AI replies / month</span><Input required type="number" min={0} value={f.monthlyAiReplies} onChange={set("monthlyAiReplies")} /></div>
        <div className="space-y-1"><span className={label}>Max documents</span><Input required type="number" min={1} value={f.maxDocuments} onChange={set("maxDocuments")} /></div>
        <div className="flex items-end"><Button type="submit" disabled={busy} className="w-full">{busy ? "Creating..." : "Create plan"}</Button></div>
      </div>
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
    </form>
  );
}