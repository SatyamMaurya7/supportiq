import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { serverApi } from "@/lib/server-auth";
import type { PlatformOverview, SystemHealth } from "@/lib/api";

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-bold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}

function Health({ name, status, ms }: { name: string; status: string; ms?: number | null }) {
  const up = status === "up";
  const color = up ? "bg-emerald-500" : status === "unknown" ? "bg-slate-400" : "bg-red-500";
  return (
    <div className="flex items-center justify-between rounded-md border border-border p-4">
      <div className="flex items-center gap-2">
        <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
        <span className="font-medium">{name}</span>
      </div>
      <span className="text-sm text-muted-foreground">{up ? (ms != null ? `${ms} ms` : "up") : status}</span>
    </div>
  );
}

export default async function AdminOverview() {
  const [o, h] = await Promise.all([
    serverApi<PlatformOverview>("/admin/overview"),
    serverApi<SystemHealth>("/admin/health"),
  ]);
  const s = o.companies.byStatus;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl lg:text-4xl">Platform overview</h1>
        <p className="mt-1 text-muted-foreground">Live numbers across every company.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Companies" value={o.companies.total} hint={`${s.PENDING} pending approval`} />
        <Stat label="Users" value={o.users} />
        <Stat label="Conversations" value={o.conversations} />
        <Stat label="Tickets" value={o.tickets} />
        <Stat label="Knowledge documents" value={o.documents} />
        <Stat label="AI replies this month" value={o.aiReplies.thisMonth} />
        <Stat label="AI replies, all time" value={o.aiReplies.total} />
        <Stat label="Approved companies" value={s.APPROVED} hint={`${s.SUSPENDED} suspended, ${s.REJECTED} rejected`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3 p-6">
          <h2 className="font-semibold">System health</h2>
          <Health name="API" status={h.api} />
          <Health name="Database" status={h.db} ms={h.dbMs} />
          <Health name="AI service" status={h.ai} ms={h.aiMs} />
          <Health name="Vector database (Qdrant)" status={h.qdrant} />
          <p className="text-xs text-muted-foreground">Checked {new Date(h.checkedAt).toLocaleTimeString("en-IN")}. Refresh the page to check again.</p>
        </Card>

        <Card className="p-6">
          <h2 className="mb-3 font-semibold">Top companies by AI replies (this month)</h2>
          {o.topCompanies.length === 0 && <p className="text-sm text-muted-foreground">No AI activity yet this month.</p>}
          <ul className="space-y-2">
            {o.topCompanies.map((c) => (
              <li key={c.id} className="flex items-center justify-between text-sm">
                <Link href={`/admin/companies/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                <Badge variant="secondary">{c.aiReplies}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}