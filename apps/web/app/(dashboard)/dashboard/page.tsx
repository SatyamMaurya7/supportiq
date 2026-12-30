import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { AnalyticsCharts } from "@/components/analytics-charts";
import { UsageCard } from "@/components/usage-card";
import { getMe, serverApi } from "@/lib/server-auth";
import type { Analytics, TicketStatus, UsageInfo } from "@/lib/api";
import { CATEGORY_LABEL, STATUS_LABEL, fmtDuration, statusStyle } from "@/lib/tickets";
import { cn } from "@/lib/utils";
const RANGES = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
];
function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-bold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}
const pctText = (v: number | null) => (v === null ? "-" : `${v}%`);
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    range?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const me = (await getMe())!;
  const membership = me.memberships[0];
  if (me.isSuperAdmin && !membership) redirect("/admin");
  const status = membership?.org.status;
  const role = membership?.role;
  const canSeeAnalytics = status === "APPROVED" && !!role && ["OWNER", "ADMIN", "MANAGER", "ANALYST"].includes(role);
  const sp = await searchParams;
  const range = sp.range === "today" || sp.range === "30d" || sp.range === "custom" ? sp.range : "7d";
  let usage: UsageInfo | null = null;
  if (status === "APPROVED" && (role === "OWNER" || role === "ADMIN")) {
    try {
      usage = await serverApi<UsageInfo>("/org/usage");
    } catch {}
  }
  let data: Analytics | null = null;
  let loadError = "";
  if (canSeeAnalytics) {
    const qs = new URLSearchParams({ range });
    if (range === "custom") {
      qs.set("from", sp.from ?? "");
      qs.set("to", sp.to ?? "");
    }
    try {
      data = await serverApi<Analytics>(`/analytics?${qs.toString()}`);
    } catch {
      loadError = "Could not load analytics. Check the date range and try again.";
    }
  }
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
          <p className="mt-1 text-sm text-muted-foreground">Access is paused. Please contact the platform team.</p>
        </Card>
      )}

      {!canSeeAnalytics && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-6">
            <p className="text-sm text-muted-foreground">Your role</p>
            <p className="mt-1 text-2xl font-bold">{role ?? "-"}</p>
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
      )}

      {usage && <UsageCard info={usage} />}

      {canSeeAnalytics && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            {RANGES.map((r) => (
              <Link
                key={r.key}
                href={`/dashboard?range=${r.key}`}
                className={cn(buttonVariants({ variant: range === r.key ? "default" : "outline", size: "sm" }))}
              >
                {r.label}
              </Link>
            ))}
            <form action="/dashboard" className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="range" value="custom" />
              <Input
                type="date"
                name="from"
                required
                defaultValue={sp.from}
                className="h-8 w-40"
                aria-label="From date"
              />
              <span className="text-sm text-muted-foreground">to</span>
              <Input type="date" name="to" required defaultValue={sp.to} className="h-8 w-40" aria-label="To date" />
              <Button type="submit" size="sm" variant={range === "custom" ? "default" : "outline"}>
                Custom range
              </Button>
            </form>
          </div>

          {loadError && <Card className="border-red-500/50 p-5 text-sm">{loadError}</Card>}

          {data && (
            <>
              <p className="text-sm text-muted-foreground">Showing: {data.range.label} (IST)</p>

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                <Stat label="Tickets created" value={data.tickets.total} />
                <Stat
                  label="Active tickets now"
                  value={data.tickets.openNow}
                  hint={`${data.tickets.escalatedNow} escalated`}
                />
                <Stat label="Tickets resolved" value={data.tickets.resolved} />
                <Stat label="Avg first response" value={fmtDuration(data.tickets.avgFirstResponseSec)} />
                <Stat label="Avg resolution time" value={fmtDuration(data.tickets.avgResolutionSec)} />
                <Stat
                  label="Conversations"
                  value={data.conversations.total}
                  hint={`${data.conversations.aiHandled} handled by AI`}
                />
                <Stat
                  label="AI resolution rate"
                  value={pctText(data.conversations.aiResolutionRate)}
                  hint={`${data.conversations.aiResolved} resolved by AI`}
                />
                <Stat
                  label="Human handover rate"
                  value={pctText(data.conversations.handoverRate)}
                  hint={`${data.conversations.handedOver} handed over`}
                />
                <Stat label="Waiting for a human" value={data.conversations.needsHumanNow} hint="right now" />
                <Stat
                  label="Reopen rate"
                  value={pctText(data.tickets.reopenRate)}
                  hint={`${data.tickets.reopened} reopened`}
                />
              </div>

              <Card className="p-6">
                <AnalyticsCharts
                  series={data.series}
                  categories={Object.entries(data.tickets.byCategory).map(([k, v]) => ({
                    name: CATEGORY_LABEL[k as keyof typeof CATEGORY_LABEL],
                    value: v,
                  }))}
                  resolution={[
                    { name: "AI resolved", value: data.conversations.aiResolved },
                    { name: "Human resolved", value: data.conversations.humanResolved },
                  ]}
                />
              </Card>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card className="p-6">
                  <h3 className="mb-3 font-semibold">Tickets by status</h3>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(STATUS_LABEL) as TicketStatus[]).map((s) => (
                      <Badge key={s} className={statusStyle[s]}>
                        {STATUS_LABEL[s]}: {data.tickets.byStatus[s]}
                      </Badge>
                    ))}
                  </div>
                </Card>

                <Card className="overflow-x-auto p-0">
                  <h3 className="px-5 pt-5 font-semibold">Agent performance</h3>
                  <table className="mt-2 w-full text-left text-sm">
                    <thead className="border-b border-border text-muted-foreground">
                      <tr>
                        <th className="px-5 py-2 font-medium">Agent</th>
                        <th className="px-5 py-2 font-medium">Tickets resolved</th>
                        <th className="px-5 py-2 font-medium">Replies sent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.agents.length === 0 && (
                        <tr>
                          <td colSpan={3} className="px-5 py-6 text-center text-muted-foreground">
                            No agent activity in this range.
                          </td>
                        </tr>
                      )}
                      {data.agents.map((a) => (
                        <tr key={a.id} className="border-b border-border last:border-0">
                          <td className="px-5 py-3 font-medium">{a.name}</td>
                          <td className="px-5 py-3">{a.resolved}</td>
                          <td className="px-5 py-3">{a.replies}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
