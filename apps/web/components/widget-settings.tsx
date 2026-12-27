"use client";
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { API_URL, api, type WidgetSettings } from "@/lib/api";
const area =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
export function WidgetSettingsForm({ initial }: { initial: WidgetSettings }) {
  const [enabled, setEnabled] = useState(initial.widgetEnabled);
  const [greeting, setGreeting] = useState(initial.widgetGreeting ?? "");
  const [domains, setDomains] = useState(initial.allowedDomains.join("\n"));
  const [origin, setOrigin] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);
  const snippet = `<script src="${origin}/widget.js" data-key="${initial.widgetKey}" data-api="${API_URL}" defer></script>`;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    setError("");
    try {
      await api("/org/widget", {
        method: "PUT",
        body: JSON.stringify({
          enabled,
          greeting,
          allowedDomains: domains
            .split("\n")
            .map((d) => d.trim())
            .filter(Boolean),
        }),
      });
      setMsg("Saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="space-y-8">
      <form onSubmit={save} className="space-y-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Chat widget enabled
        </label>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Greeting message</label>
          <Input
            value={greeting}
            onChange={(e) => setGreeting(e.target.value)}
            maxLength={200}
            placeholder="Hi! How can I help you today?"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Allowed websites (one per line)</label>
          <textarea
            className={area}
            rows={4}
            value={domains}
            onChange={(e) => setDomains(e.target.value)}
            placeholder={"shop.example.com\nwww.example.com"}
          />
          <p className="text-xs text-muted-foreground">
            Only these domains can use your chat. In development, leave empty to allow localhost. In production an empty
            list blocks everyone.
          </p>
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        {msg && <p className="text-sm text-emerald-600 dark:text-emerald-400">{msg}</p>}
        <Button type="submit" disabled={busy}>
          {busy ? "Saving..." : "Save settings"}
        </Button>
      </form>

      <div className="space-y-2">
        <h3 className="font-semibold">Embed code</h3>
        <p className="text-sm text-muted-foreground">
          Paste this before the closing &lt;/body&gt; tag of your website.
        </p>
        <div className="flex items-start gap-2">
          <code className="min-w-0 flex-1 break-all rounded-md bg-muted px-3 py-2 text-xs">{snippet}</code>
          <Button type="button" variant="outline" size="sm" onClick={copy}>
            {copied ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      </div>
    </div>
  );
}
