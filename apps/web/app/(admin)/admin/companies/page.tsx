import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { OrgActions } from "@/components/org-actions";
import { serverApi } from "@/lib/server-auth";
import type { AdminOrg } from "@/lib/api";
import { cn } from "@/lib/utils";
const TABS = ["ALL", "PENDING", "APPROVED", "REJECTED", "SUSPENDED"];
const statusStyle: Record<AdminOrg["status"], string> = {
  PENDING: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  APPROVED: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  REJECTED: "bg-red-500/15 text-red-600 dark:text-red-400",
  SUSPENDED: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
};
export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
  }>;
}) {
  const { status } = await searchParams;
  const active = status && TABS.includes(status) ? status : "ALL";
  const qs = active === "ALL" ? "" : `?status=${active}`;
  const { organizations } = await serverApi<{
    organizations: AdminOrg[];
  }>(`/admin/organizations${qs}`);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl lg:text-4xl">Companies</h1>
        <p className="mt-1 text-muted-foreground">
          Review registrations and control which companies can use the platform.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t}
            href={t === "ALL" ? "/admin/companies" : `/admin/companies?status=${t}`}
            className={cn(buttonVariants({ variant: active === t ? "default" : "outline", size: "sm" }))}
          >
            {t === "ALL" ? "All" : t.charAt(0) + t.slice(1).toLowerCase()}
          </Link>
        ))}
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-200 text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-medium">Company</th>
              <th className="px-5 py-3 font-medium">Owner</th>
              <th className="px-5 py-3 font-medium">Registered</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {organizations.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                  No companies found.
                </td>
              </tr>
            )}
            {organizations.map((o) => {
              const owner = o.memberships[0]?.user;
              return (
                <tr key={o.id} className="border-b border-border last:border-0">
                  <td className="px-5 py-4">
                    <Link href={`/admin/companies/${o.id}`} className="font-semibold hover:underline">{o.name}</Link>
                    <div className="text-xs text-muted-foreground">
                      {o.category ?? "No category"} · {o._count.memberships} member(s)
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <div>{owner?.name ?? "-"}</div>
                    <div className="text-xs text-muted-foreground">{owner?.email ?? o.email}</div>
                  </td>
                  <td className="px-5 py-4 text-muted-foreground">
                    {new Date(o.createdAt).toLocaleDateString("en-IN")}
                  </td>
                  <td className="px-5 py-4">
                    <Badge className={statusStyle[o.status]}>{o.status}</Badge>
                  </td>
                  <td className="px-5 py-4">
                    <OrgActions id={o.id} status={o.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
