"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type OrderIntegrationSettings } from "@/lib/api";
import { selectClass } from "@/lib/roles";
import { OrdersCsvUpload } from "@/components/orders-csv-upload";
export function OrderIntegrationForm({ initial }: { initial: OrderIntegrationSettings }) {
  const router = useRouter();
  const i = initial.integration;
  const [provider, setProvider] = useState<"LOCAL" | "SHOPIFY">(i?.provider ?? "LOCAL");
  const [enabled, setEnabled] = useState(i?.enabled ?? true);
  const [shopDomain, setShopDomain] = useState(i?.shopDomain ?? "");
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setMsg("");
    setError("");
    try {
      setMsg(await fn());
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api("/integrations/orders", {
        method: "PUT",
        body: JSON.stringify({ provider, enabled, shopDomain, accessToken: token }),
      });
      setToken("");
      return "Saved";
    });
  };
  return (
    <div className="space-y-8">
      <form onSubmit={save} className="space-y-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Let the chatbot answer order-status questions
        </label>

        <div className="space-y-1.5">
          <label className="text-sm font-medium">Order source</label>
          <select
            className={`${selectClass} w-full max-w-sm`}
            value={provider}
            onChange={(e) => setProvider(e.target.value as "LOCAL" | "SHOPIFY")}
          >
            <option value="LOCAL">CSV import / demo orders (built-in)</option>
            <option value="SHOPIFY">Shopify</option>
          </select>
        </div>

        {provider === "SHOPIFY" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Store domain</label>
              <Input
                value={shopDomain}
                onChange={(e) => setShopDomain(e.target.value)}
                placeholder="my-store.myshopify.com"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Admin API access token</label>
              <Input
                type="password"
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={i?.hasToken ? "Saved (leave empty to keep)" : "shpat_..."}
              />
              <p className="text-xs text-muted-foreground">
                Read-only access (read_orders) is enough. It is stored encrypted and never shown again.
              </p>
            </div>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        {msg && <p className="text-sm text-emerald-600 dark:text-emerald-400">{msg}</p>}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>
            Save
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api("/integrations/orders/test", { method: "POST" });
                return "Connection works";
              })
            }
          >
            Test connection
          </Button>
          {provider === "LOCAL" && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api("/integrations/orders/sample-orders", { method: "POST" });
                  return "Sample orders added";
                })
              }
            >
              Add sample orders
            </Button>
          )}
        </div>
      </form>

      {provider === "LOCAL" && (
        <div className="rounded-md border border-border p-4 text-sm">
          <p className="font-medium">Sample orders ({initial.localOrderCount} in your account)</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>
              #1001: shipped (Delhivery, tracking DL123456789). Verify with demo.buyer@example.com or +919999900001
            </li>
            <li>#1002: paid, not shipped yet. Same email and phone</li>
            <li>#1003: cancelled. Verify with other.buyer@example.com</li>
          </ul>
          <p className="mt-2 text-muted-foreground">
            Try it in the website chat: &quot;where is my order?&quot;, then &quot;#1001&quot;, then the email.
          </p>
        </div>
      )}
      {provider === "LOCAL" && <OrdersCsvUpload count={initial.localOrderCount} />}
    </div>
  );
}
