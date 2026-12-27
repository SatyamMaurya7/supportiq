import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NewTicketForm } from "@/components/new-ticket-form";
import { getMe, serverApi } from "@/lib/server-auth";
import type { CustomerItem, TicketItem } from "@/lib/api";
import { STAFF } from "@/lib/roles";
import { CATEGORY_LABEL, PRIORITY_LABEL, STATUS_LABEL, priorityStyle, statusStyle } from "@/lib/tickets";
import { cn } from "@/lib/utils";
export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<{
    scope?: string;
    mine?: string;
  }>;
}) {
  const me = await getMe();
  const m = me?.memberships[0];
  if (!me || !m || m.org.status !== "APPROVED") redirect("/dashboard");
  const sp = await searchParams;
  const scope = sp.scope === "done" || sp.scope === "all" ? sp.scope : "active";
  const mine = sp.mine === "1";
  const canWrite = STAFF.includes(m.role);
  const qs = new URLSearchParams({ scope });
  if (mine) qs.set("mine", "1");
  const { tickets } = await serverApi<{
    tickets: TicketItem[];
  }>(`/tickets?${qs.toString()}`);
  const customers = canWrite
    ? (
        await serverApi<{
          customers: CustomerItem[];
        }>("/customers")
      ).customers
    : [];
  const tabs = [
    { label: "Active", href: "/tickets", on: scope === "active" && !mine },
    { label: "Assigned to me", href: "/tickets?mine=1", on: mine },
    { label: "Resolved / closed", href: "/tickets?scope=done", on: scope === "done" && !mine },
    { label: "All", href: "/tickets?scope=all", on: scope === "all" && !mine },
  ];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl lg:text-4xl">Tickets</h1>
        <p className="mt-1 text-muted-foreground">Track every customer issue from creation to resolution.</p>
      </div>

      {canWrite && (
        <Card className="p-6">
          <h2 className="mb-4 text-lg font-semibold">New ticket</h2>
          <NewTicketForm customers={customers} />
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Link
            key={t.label}
            href={t.href}
            className={cn(buttonVariants({ variant: t.on ? "default" : "outline", size: "sm" }))}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-medium">#</th>
              <th className="px-5 py-3 font-medium">Issue</th>
              <th className="px-5 py-3 font-medium">Category</th>
              <th className="px-5 py-3 font-medium">Priority</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Assigned</th>
              <th className="px-5 py-3 font-medium">Created</th>
            </tr>
          </thead>
          <tbody>
            {tickets.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-muted-foreground">
                  No tickets here.
                </td>
              </tr>
            )}
            {tickets.map((t) => (
              <tr key={t.id} className="border-b border-border last:border-0 hover:bg-muted/40">
                <td className="px-5 py-4 text-muted-foreground">
                  <Link href={`/tickets/${t.id}`} className="font-mono">
                    #{t.number}
                  </Link>
                </td>
                <td className="px-5 py-4">
                  <Link href={`/tickets/${t.id}`} className="font-semibold hover:underline">
                    {t.title}
                  </Link>
                  <div className="text-xs text-muted-foreground">{t.customer.name}</div>
                </td>
                <td className="px-5 py-4">{CATEGORY_LABEL[t.category]}</td>
                <td className="px-5 py-4">
                  <Badge className={priorityStyle[t.priority]}>{PRIORITY_LABEL[t.priority]}</Badge>
                </td>
                <td className="px-5 py-4">
                  <Badge className={statusStyle[t.status]}>{STATUS_LABEL[t.status]}</Badge>
                </td>
                <td className="px-5 py-4 text-muted-foreground">{t.assignedTo?.name ?? "Unassigned"}</td>
                <td className="px-5 py-4 text-muted-foreground">{new Date(t.createdAt).toLocaleDateString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
