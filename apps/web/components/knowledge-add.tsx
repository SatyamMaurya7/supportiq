"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { API_URL, api } from "@/lib/api";
const area =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const errBox = "rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive";
export function KnowledgeAdd() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileTitle, setFileTitle] = useState("");
  const [fileError, setFileError] = useState("");
  const [fileBusy, setFileBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [textError, setTextError] = useState("");
  const [textBusy, setTextBusy] = useState(false);
  async function uploadFile(e: React.FormEvent) {
    e.preventDefault();
    setFileError("");
    const file = fileRef.current?.files?.[0];
    if (!file) return setFileError("Choose a file first");
    setFileBusy(true);
    try {
      const form = new FormData();
      if (fileTitle.trim()) form.set("title", fileTitle.trim());
      form.set("file", file);
      const res = await fetch(`${API_URL}/knowledge/documents`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      setFileTitle("");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setFileBusy(false);
    }
  }
  async function addText(e: React.FormEvent) {
    e.preventDefault();
    setTextError("");
    setTextBusy(true);
    try {
      await api("/knowledge/documents/text", {
        method: "POST",
        body: JSON.stringify({ title, content }),
      });
      setTitle("");
      setContent("");
      router.refresh();
    } catch (err) {
      setTextError(err instanceof Error ? err.message : "Failed to add");
    } finally {
      setTextBusy(false);
    }
  }
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={uploadFile} className="space-y-3">
        <h3 className="font-semibold">Upload a file</h3>
        <p className="text-sm text-muted-foreground">PDF, DOCX, TXT or MD, up to 10 MB.</p>
        <Input placeholder="Title (optional)" value={fileTitle} onChange={(e) => setFileTitle(e.target.value)} />
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.docx,.txt,.md"
          className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-2 file:text-sm"
        />
        {fileError && (
          <p role="alert" className={errBox}>
            {fileError}
          </p>
        )}
        <Button type="submit" disabled={fileBusy}>
          {fileBusy ? "Uploading..." : "Upload"}
        </Button>
      </form>

      <form onSubmit={addText} className="space-y-3">
        <h3 className="font-semibold">Add text or FAQ</h3>
        <p className="text-sm text-muted-foreground">Paste a policy, FAQ or product information.</p>
        <Input
          required
          placeholder="Title, e.g. Refund policy"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          required
          rows={5}
          className={area}
          placeholder="Write or paste the content here (min 20 characters)"
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        {textError && (
          <p role="alert" className={errBox}>
            {textError}
          </p>
        )}
        <Button type="submit" disabled={textBusy}>
          {textBusy ? "Adding..." : "Add to knowledge base"}
        </Button>
      </form>
    </div>
  );
}
