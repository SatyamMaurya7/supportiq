"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type SearchHit } from "@/lib/api";
export function KnowledgeSearch() {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api<{
        results: SearchHit[];
      }>("/knowledge/search", {
        method: "POST",
        body: JSON.stringify({ query, topK: 5 }),
      });
      setHits(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
      setHits(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <form onSubmit={go} className="flex gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask a question, e.g. How long do refunds take?  (Hindi / Hinglish also works)"
        />
        <Button type="submit" disabled={busy}>
          <Search className="mr-1.5 h-4 w-4" /> {busy ? "Searching..." : "Search"}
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

      {hits && hits.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing found. Add some documents first.</p>
      )}

      <div className="space-y-3">
        {hits?.map((h, i) => (
          <div key={`${h.documentId}-${h.chunkIndex}-${i}`} className="rounded-md border border-border p-4">
            <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{h.title}</span>
              <span>Match {Math.round(h.score * 100)}%</span>
            </div>
            <p className="whitespace-pre-wrap text-sm">{h.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
