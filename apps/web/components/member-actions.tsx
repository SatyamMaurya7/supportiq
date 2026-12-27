"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { api, type Member, type Role } from "@/lib/api";
import { ASSIGNABLE, canAssign, roleLabel, selectClass } from "@/lib/roles";
export function MemberActions({ member, myRole, isSelf }: { member: Member; myRole: Role; isSelf: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (isSelf || !canAssign(myRole, member.role)) {
    return <span className="text-xs text-muted-foreground">-</span>;
  }
  async function patch(body: { role?: Role; isActive?: boolean }) {
    setBusy(true);
    setError("");
    try {
      await api(`/team/members/${member.id}`, { method: "PATCH", body: JSON.stringify(body) });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <select
        className={selectClass}
        value={member.role}
        disabled={busy}
        onChange={(e) => patch({ role: e.target.value as Role })}
        aria-label="Change role"
      >
        {ASSIGNABLE[myRole].map((r) => (
          <option key={r} value={r}>
            {roleLabel(r)}
          </option>
        ))}
      </select>
      <Button
        size="sm"
        variant={member.isActive ? "outline" : "default"}
        disabled={busy}
        onClick={() => patch({ isActive: !member.isActive })}
      >
        {member.isActive ? "Deactivate" : "Activate"}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
