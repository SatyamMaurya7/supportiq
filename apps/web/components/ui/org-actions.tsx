"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { api, type AdminOrg } from "@/lib/api";

type Next = "APPROVED" | "REJECTED" | "SUSPENDED";

export function OrgActions({ id, status }: { id: string; status: AdminOrg["status"] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function change(next: Next) {
    setBusy(true);
    setError("");
    try {
      await api(`/admin/organizations/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {status !== "APPROVED" && (
        <Button size="sm" disabled={busy} onClick={() => change("APPROVED")}>
          Approve
        </Button>
      )}
      {status === "PENDING" && (
        <Button size="sm" variant="destructive" disabled={busy} onClick={() => change("REJECTED")}>
          Reject
        </Button>
      )}
      {status === "APPROVED" && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => change("SUSPENDED")}>
          Suspend
        </Button>
      )}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}