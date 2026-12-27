"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type Role } from "@/lib/api";
import { ASSIGNABLE, roleLabel, selectClass } from "@/lib/roles";
export function InviteForm({ myRole }: { myRole: Role }) {
  const router = useRouter();
  const options = ASSIGNABLE[myRole];
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>(options[options.length - 2] ?? options[0]);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLink("");
    setBusy(true);
    try {
      const res = await api<{
        inviteUrl: string;
      }>("/team/invitations", {
        method: "POST",
        body: JSON.stringify({ email, role }),
      });
      setLink(res.inviteUrl);
      setEmail("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create invitation");
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row">
        <Input
          type="email"
          required
          placeholder="teammate@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="sm:max-w-sm"
        />
        <select className={selectClass} value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {options.map((r) => (
            <option key={r} value={r}>
              {roleLabel(r)}
            </option>
          ))}
        </select>
        <Button type="submit" disabled={busy}>
          {busy ? "Creating..." : "Create invite link"}
        </Button>
      </form>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {link && (
        <div className="rounded-md border border-border bg-muted/50 p-4">
          <p className="text-sm font-medium">Share this link with your teammate</p>
          <p className="mt-1 text-xs text-muted-foreground">
            It is shown only once and expires in 7 days. Email sending will be added later.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-background px-3 py-2 text-xs">{link}</code>
            <Button type="button" variant="outline" size="sm" onClick={copy}>
              {copied ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
