import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { getMe, serverApi } from "@/lib/server-auth";
import type { AuditEntry } from "@/lib/api";
export default async function AuditPage() {
  const me = await getMe();
  const m = me?.memberships[0];
  if (!me || !m || m.org.status !== "APPROVED") redirect("/dashboard");
  if (!["OWNER", "ADMIN"].includes(m.role)) redirect("/dashboard");
  const { logs } = await serverApi<{
    logs: AuditEntry[];
  }>("/org/audit-logs");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl lg:text-4xl">Audit log</h1>
        <p className="mt-1 text-muted-foreground">Recent important activity in your company.</p>
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-medium">When</th>
              <th className="px-5 py-3 font-medium">Who</th>
              <th className="px-5 py-3 font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 && (
              <tr>
                <td colSpan={3} className="px-5 py-10 text-center text-muted-foreground">
                  No activity yet.
                </td>
              </tr>
            )}
            {logs.map((l) => (
              <tr key={l.id} className="border-b border-border last:border-0">
                <td className="px-5 py-3 text-muted-foreground">{new Date(l.createdAt).toLocaleString("en-IN")}</td>
                <td className="px-5 py-3">{l.actor?.name ?? "System"}</td>
                <td className="px-5 py-3">
                  <code className="rounded bg-muted px-2 py-1 text-xs">{l.action}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
