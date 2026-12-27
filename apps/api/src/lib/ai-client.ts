export class AiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}
export type SearchHit = {
  text: string;
  title: string;
  documentId: string;
  chunkIndex: number;
  score: number;
};
const base = () => process.env.AI_SERVICE_URL ?? "http://localhost:8000";
const auth = () => ({ "x-internal-key": process.env.AI_INTERNAL_KEY ?? "" });
async function errorMessage(res: Response): Promise<string> {
  try {
    const j = await res.json();
    return typeof j.detail === "string" ? j.detail : "AI service error";
  } catch {
    return "AI service error";
  }
}
async function call(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new AiError("AI service is not reachable right now");
  }
}
export async function ingestDocument(a: {
  orgId: string;
  documentId: string;
  title: string;
  fileName: string;
  data: Buffer;
  mimeType?: string;
}): Promise<{
  chunkCount: number;
}> {
  const form = new FormData();
  form.set("org_id", a.orgId);
  form.set("document_id", a.documentId);
  form.set("title", a.title);
  form.set("file", new Blob([new Uint8Array(a.data)], { type: a.mimeType ?? "application/octet-stream" }), a.fileName);
  const res = await call(`${base()}/knowledge/ingest`, { method: "POST", headers: auth(), body: form }, 5 * 60 * 1000);
  if (!res.ok) throw new AiError(await errorMessage(res), res.status);
  const j = (await res.json()) as {
    chunk_count: number;
  };
  return { chunkCount: j.chunk_count };
}
export async function deleteDocumentVectors(orgId: string, documentId: string): Promise<void> {
  const res = await call(
    `${base()}/knowledge/documents/${encodeURIComponent(documentId)}?org_id=${encodeURIComponent(orgId)}`,
    { method: "DELETE", headers: auth() },
    30000,
  );
  if (!res.ok) throw new AiError(await errorMessage(res), res.status);
}
export async function searchKnowledge(orgId: string, query: string, topK: number): Promise<SearchHit[]> {
  const res = await call(
    `${base()}/knowledge/search`,
    {
      method: "POST",
      headers: { ...auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ org_id: orgId, query, top_k: topK }),
    },
    60000,
  );
  if (!res.ok) throw new AiError(await errorMessage(res), res.status);
  const j = (await res.json()) as {
    results: {
      text: string;
      title: string;
      document_id: string;
      chunk_index: number;
      score: number;
    }[];
  };
  return j.results.map((r) => ({
    text: r.text,
    title: r.title,
    documentId: r.document_id,
    chunkIndex: r.chunk_index,
    score: r.score,
  }));
}
export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
};
export type ChatResult = {
  answer: string;
  needsHuman: boolean;
  sources: {
    documentId: string;
    title: string;
    score: number;
  }[];
  reason: string;
};
export async function askAssistant(orgId: string, question: string, history: ChatTurn[]): Promise<ChatResult> {
  const res = await call(
    `${base()}/chat`,
    {
      method: "POST",
      headers: { ...auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ org_id: orgId, question, history }),
    },
    90000,
  );
  if (!res.ok) throw new AiError(await errorMessage(res), res.status);
  const j = (await res.json()) as {
    answer: string;
    needs_human: boolean;
    sources: {
      document_id: string;
      title: string;
      score: number;
    }[];
    reason: string;
  };
  return {
    answer: j.answer,
    needsHuman: j.needs_human,
    reason: j.reason,
    sources: j.sources.map((s) => ({ documentId: s.document_id, title: s.title, score: s.score })),
  };
}
