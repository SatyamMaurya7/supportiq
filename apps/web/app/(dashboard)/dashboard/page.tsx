import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getMe } from "@/lib/server.auth";

export default async function DashboardPage() {
  const me = (await getMe())!;
  const membership = me.memberships[0];

  // Platform admin ke paas company nahi hoti, seedha admin panel bhejo
  if (me.isSuperAdmin && !membership) redirect("/admin/companies");

  const status = membership?.org.status;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl lg:text-4xl">Welcome, {me.name}</h1>
        <p className="mt-1 text-muted-foreground">
          {membership ? membership.org.name : "No company linked to this account"}
        </p>
      </div>

      {status === "PENDING" && (
        <Card className="border-amber-500/50 p-5">
          <p className="font-semibold">Your company is awaiting approval</p>
          <p className="mt-1 text-sm text-muted-foreground">
            A platform admin needs to approve your workspace before you can use it.
          </p>
        </Card>
      )}
      {status === "REJECTED" && (
        <Card className="border-red-500/50 p-5">
          <p className="font-semibold">Your registration was not approved</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Please contact the platform team if you think this is a mistake.
          </p>
        </Card>
      )}
      {status === "SUSPENDED" && (
        <Card className="border-slate-500/50 p-5">
          <p className="font-semibold">Your workspace is suspended</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Access is paused. Please contact the platform team.
          </p>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">Your role</p>
          <p className="mt-1 text-2xl font-bold">{membership?.role ?? "-"}</p>
        </Card>
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">Company status</p>
          <div className="mt-2">
            <Badge variant="secondary">{status ?? "-"}</Badge>
          </div>
        </Card>
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">Email</p>
          <p className="mt-1 truncate text-lg font-semibold">{me.email}</p>
        </Card>
      </div>
    </div>
  );
}