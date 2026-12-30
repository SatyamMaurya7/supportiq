import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PlanSelect } from "@/components/plan-select";
import { UsageBar } from "@/components/usage-bar";
import { serverApi } from "@/lib/server-auth";
import type { AdminOrgDetail } from "@/lib/api";
import { roleLabel } from "@/lib/roles";

export default async function CompanyDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let d: AdminOrgDetail;
  try {
    d = await serverApi<AdminOrgDetail>(`/admin/organizations/${id}`);
  } catch {
    notFound();
  }
  const o = d.organization;

  return (
    <div className="space-y-6">
      <Link href="/admin/companies" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to companies
      </Link>

      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-3xl">{o.name}</h1>
          <Badge variant="secondary">{o.status}</Badge>
          <Badge variant="secondary">{d.plan.name} plan</Badge>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {o.email}
          {o.website && ` · ${o.website}`}
          {o.category && ` · ${o.category}`} · Registered {new Date(o.createdAt).toLocaleDateString("en-IN")}
        </p>
        <p className="text-sm text-muted-foreground">
          Last activity: {d.lastActivityAt ? new Date(d.lastActivityAt).toLocaleString("en-IN") : "none yet"}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Conversations", d.counts.conversations],
          ["Tickets", d.counts.tickets],
          ["Customers", d.counts.customers],
        ].map(([label, v]) => (
          <Card key={label} className="p-5">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-1 text-3xl font-bold">{v}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4 p-6">
          <h2 className="font-semibold">Plan and usage</h2>
          <PlanSelect orgId={o.id} current={o.planId} plans={d.plans} />
          <UsageBar label="Team members (with pending invites)" used={d.usage.members} limit={d.plan.maxMembers} />
          <UsageBar label="AI replies this month" used={d.usage.aiReplies} limit={d.plan.monthlyAiReplies} />
          <UsageBar label="Knowledge documents" used={d.usage.documents} limit={d.plan.maxDocuments} />
        </Card>

        <Card className="p-6">
          <h2 className="mb-3 font-semibold">Recent activity</h2>
          {d.recentActivity.length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
          <ul className="space-y-3">
            {d.recentActivity.map((a) => (
              <li key={a.id} className="text-sm">
                <code className="rounded bg-muted px-2 py-0.5 text-xs">{a.action}</code>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {a.actor ?? "System"} · {new Date(a.createdAt).toLocaleString("en-IN")}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="overflow-x-auto p-0">
        <h2 className="px-5 pt-5 font-semibold">Members ({d.members.length})</h2>
        <table className="mt-2 w-full text-left text-sm">
          <tbody>
            {d.members.map((m) => (
              <tr key={m.id} className="border-t border-border">
                <td className="px-5 py-3 font-medium">{m.user.name}</td>
                <td className="px-5 py-3 text-muted-foreground">{m.user.email}</td>
                <td className="px-5 py-3"><Badge variant="secondary">{roleLabel(m.role)}</Badge></td>
                <td className="px-5 py-3 text-muted-foreground">{m.isActive ? "Active" : "Deactivated"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}