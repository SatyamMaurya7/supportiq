import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { AutoRefresh } from "@/components/auto-refresh";
import { DocActions } from "@/components/doc-actions";
import { KnowledgeAdd } from "@/components/knowledge-add";
import { KnowledgeSearch } from "@/components/knowledge-search";
import { getMe, serverApi } from "@/lib/server-auth";
import type { KnowledgeDoc } from "@/lib/api";
import { STAFF } from "@/lib/roles";

const statusStyle: Record<KnowledgeDoc["status"], string> = {
  PROCESSING: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  READY: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  FAILED: "bg-red-500/15 text-red-600 dark:text-red-400",
};

const size = (b: number) =>
  b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`;

export default async function KnowledgePage() {
  const me = await getMe();
  const m = me?.memberships[0];
  if (!me || !m || m.org.status !== "APPROVED") redirect("/dashboard");

  const canManage = ["OWNER", "ADMIN", "MANAGER"].includes(m.role);
  const canSearch = STAFF.includes(m.role);
  const { documents } = await serverApi<{ documents: KnowledgeDoc[] }>("/knowledge/documents");
  const processing = documents.some((d) => d.status === "PROCESSING");

  return (
    <div className="space-y-8">
      <AutoRefresh active={processing} />
      <div>
        <h1 className="text-3xl lg:text-4xl">Knowledge base</h1>
        <p className="mt-1 text-muted-foreground">
          Documents your AI assistant will use to answer customers. Only your company can access them.
        </p>
      </div>

      {canManage && (
        <Card className="p-6">
          <h2 className="mb-4 text-lg font-semibold">Add knowledge</h2>
          <KnowledgeAdd />
        </Card>
      )}

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[800px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-medium">Document</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Chunks</th>
              <th className="px-5 py-3 font-medium">Size</th>
              <th className="px-5 py-3 font-medium">Added</th>
              {canManage && <th className="px-5 py-3 text-right font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {documents.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                  No documents yet.
                </td>
              </tr>
            )}
            {documents.map((d) => (
              <tr key={d.id} className="border-b border-border last:border-0">
                <td className="px-5 py-4">
                  <div className="font-semibold">{d.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {d.sourceType === "FILE" ? d.fileName : "Typed text"}
                  </div>
                  {d.status === "FAILED" && d.error && (
                    <div className="mt-1 text-xs text-destructive">{d.error}</div>
                  )}
                </td>
                <td className="px-5 py-4">
                  <Badge className={statusStyle[d.status]}>{d.status}</Badge>
                </td>
                <td className="px-5 py-4">{d.status === "READY" ? d.chunkCount : "-"}</td>
                <td className="px-5 py-4 text-muted-foreground">{size(d.sizeBytes)}</td>
                <td className="px-5 py-4 text-muted-foreground">
                  {new Date(d.createdAt).toLocaleDateString("en-IN")}
                </td>
                {canManage && (
                  <td className="px-5 py-4">
                    <DocActions id={d.id} status={d.status} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {canSearch && (
        <Card className="p-6">
          <h2 className="text-lg font-semibold">Test retrieval</h2>
          <p className="mb-4 mt-1 text-sm text-muted-foreground">
            See which parts of your documents match a question. This is what the AI will read before answering.
          </p>
          <KnowledgeSearch />
        </Card>
      )}
    </div>
  );
}
