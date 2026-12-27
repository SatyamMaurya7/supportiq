"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { API_URL, api } from "@/lib/api";
type Result = {
  imported: number;
  skipped: number;
  errors: {
    row: number;
    error: string;
  }[];
};
export function OrdersCsvUpload({ count }: { count: number }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function upload(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setResult(null);
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Choose a CSV file first");
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch(`${API_URL}/integrations/orders/import`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Import failed");
      setResult(data as Result);
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }
  async function clearAll() {
    if (!confirm("Delete all imported orders?")) return;
    setBusy(true);
    setError("");
    try {
      await api("/integrations/orders/local-orders", { method: "DELETE" });
      setResult(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3 rounded-md border border-border p-4">
      <div>
        <p className="font-medium">Import orders from CSV ({count} orders in your account)</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Works with any shop: export your orders and upload them. Required columns: <code>order_number</code> (3 to 8
          digits) and
          <code> email</code> or <code>phone</code>. Optional: status, tracking_number, carrier, tracking_url, total,
          currency, items (like <code>Shirt x2; Shoes x1</code>), cancelled. Existing order numbers are updated.{" "}
          <a href="/sample-orders.csv" download className="text-primary hover:underline">
            Download sample CSV
          </a>
        </p>
      </div>
      <form onSubmit={upload} className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept=".csv"
          className="text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-2 file:text-sm"
        />
        <Button type="submit" disabled={busy}>
          {busy ? "Working..." : "Import"}
        </Button>
        <Button type="button" variant="outline" disabled={busy || count === 0} onClick={clearAll}>
          Delete all orders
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
      {result && (
        <div className="text-sm">
          <p className="text-emerald-600 dark:text-emerald-400">
            Imported {result.imported} orders. Skipped {result.skipped}.
          </p>
          {result.errors.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {result.errors.map((e) => (
                <li key={e.row}>
                  Row {e.row}: {e.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
