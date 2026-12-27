import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TicketPanel } from "@/components/ticket-panel";
import { getMe, serverApi } from "@/lib/server-auth";
import type { Assignee, TicketDetail } from "@/lib/api";
import { STAFF } from "@/lib/roles";
import { CATEGORY_LABEL, PRIORITY_LABEL, STATUS_LABEL, fmtDuration, priorityStyle, statusStyle } from "@/lib/tickets";
export default async function TicketPage({
  params,
}: {
  params: Promise<{
    id: string;
  }>;
}) {
  const { id } = await params;
  const me = await getMe();
  const m = me?.memberships[0];
  if (!me || !m || m.org.status !== "APPROVED") redirect("/dashboard");
  let data: TicketDetail;
  try {
    data = await serverApi<TicketDetail>(`/tickets/${id}`);
  } catch {
    notFound();
  }
  const { ticket, events, allowedNext } = data;
  const canWrite = STAFF.includes(m.role);
  const assignees = canWrite
    ? (
        await serverApi<{
          assignees: Assignee[];
        }>("/conversations/assignees")
      ).assignees
    : [];
  const resolutionSec = ticket.resolvedAt
    ? (new Date(ticket.resolvedAt).getTime() - new Date(ticket.createdAt).getTime()) / 1000
    : null;
  return (
    <div className="space-y-6">
      <Link
        href="/tickets"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to tickets
      </Link>

      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-muted-foreground">#{ticket.number}</span>
          <Badge className={statusStyle[ticket.status]}>{STATUS_LABEL[ticket.status]}</Badge>
          <Badge className={priorityStyle[ticket.priority]}>{PRIORITY_LABEL[ticket.priority]}</Badge>
          <Badge variant="secondary">{CATEGORY_LABEL[ticket.category]}</Badge>
          {ticket.reopenCount > 0 && <Badge variant="secondary">Reopened {ticket.reopenCount}x</Badge>}
        </div>
        <h1 className="mt-2 text-2xl lg:text-3xl">{ticket.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {ticket.customer.name}
          {[ticket.customer.email, ticket.customer.phone].filter(Boolean).length > 0 &&
            ` · ${[ticket.customer.email, ticket.customer.phone].filter(Boolean).join(" · ")}`}
          {ticket.conversationId && (
            <>
              {" "}
              ·{" "}
              <Link href={`/inbox/${ticket.conversationId}`} className="text-primary hover:underline">
                Open conversation
              </Link>
            </>
          )}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          {ticket.description && (
            <Card className="p-6">
              <h2 className="mb-2 font-semibold">Description</h2>
              <p className="whitespace-pre-wrap text-sm">{ticket.description}</p>
            </Card>
          )}

          <Card className="p-6">
            <h2 className="mb-4 font-semibold">Status history</h2>
            <ol className="space-y-4 border-l border-border pl-5">
              {events.map((e) => (
                <li key={e.id} className="relative">
                  <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                  <div className="text-sm">
                    {e.fromStatus ? (
                      <>
                        <Badge className={statusStyle[e.fromStatus]}>{STATUS_LABEL[e.fromStatus]}</Badge>
                        <span className="mx-2 text-muted-foreground">to</span>
                      </>
                    ) : (
                      <span className="mr-2 text-muted-foreground">Created as</span>
                    )}
                    <Badge className={statusStyle[e.toStatus]}>{STATUS_LABEL[e.toStatus]}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {e.actor?.name ?? "System"} · {new Date(e.createdAt).toLocaleString("en-IN")}
                  </p>
                  {e.note && <p className="mt-1 text-sm">{e.note}</p>}
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="mb-4 font-semibold">Manage</h2>
            <TicketPanel ticket={ticket} allowedNext={allowedNext} assignees={assignees} canWrite={canWrite} />
          </Card>
          <Card className="space-y-2 p-6 text-sm">
            <h2 className="mb-1 font-semibold">Timing</h2>
            <p className="flex justify-between">
              <span className="text-muted-foreground">Created</span>
              <span>{new Date(ticket.createdAt).toLocaleString("en-IN")}</span>
            </p>
            <p className="flex justify-between">
              <span className="text-muted-foreground">First response</span>
              <span>
                {ticket.firstResponseAt
                  ? fmtDuration(
                      (new Date(ticket.firstResponseAt).getTime() - new Date(ticket.createdAt).getTime()) / 1000,
                    )
                  : "-"}
              </span>
            </p>
            <p className="flex justify-between">
              <span className="text-muted-foreground">Resolution time</span>
              <span>{fmtDuration(resolutionSec)}</span>
            </p>
            <p className="flex justify-between">
              <span className="text-muted-foreground">Assigned to</span>
              <span>{ticket.assignedTo?.name ?? "Unassigned"}</span>
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
