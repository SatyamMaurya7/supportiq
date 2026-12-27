import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LiveRefresh } from "@/components/live-refresh";
import { getMe, serverApi } from "@/lib/server-auth";
import type { ConversationItem } from "@/lib/api";
import { cn } from "@/lib/utils";
export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    mine?: string;
  }>;
}) {
  const me = await getMe();
  const m = me?.memberships[0];
  if (!me || !m || m.org.status !== "APPROVED") redirect("/dashboard");
  const sp = await searchParams;
  const mine = sp.mine === "1";
  const status = sp.status === "CLOSED" ? "CLOSED" : "OPEN";
  const qs = new URLSearchParams({ status });
  if (mine) qs.set("mine", "1");
  const { conversations } = await serverApi<{
    conversations: ConversationItem[];
  }>(`/conversations?${qs.toString()}`);
  const tabs = [
    { label: "Open", href: "/inbox", active: status === "OPEN" && !mine },
    { label: "Assigned to me", href: "/inbox?mine=1", active: mine },
    { label: "Closed", href: "/inbox?status=CLOSED", active: status === "CLOSED" && !mine },
  ];
  return (
    <div className="space-y-6">
      <LiveRefresh />
      <div>
        <h1 className="text-3xl lg:text-4xl">Inbox</h1>
        <p className="mt-1 text-muted-foreground">All customer conversations in one place. Updates live.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Link
            key={t.label}
            href={t.href}
            className={cn(buttonVariants({ variant: t.active ? "default" : "outline", size: "sm" }))}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <div className="space-y-3">
        {conversations.length === 0 && (
          <Card className="p-10 text-center text-muted-foreground">
            No conversations here. Start one from the Customers page.
          </Card>
        )}
        {conversations.map((c) => {
          const last = c.messages?.[0];
          return (
            <Link key={c.id} href={`/inbox/${c.id}`}>
              <Card className="flex items-center justify-between gap-4 p-5 transition-colors hover:border-primary/50">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{c.customer.name}</span>
                    <Badge variant="secondary">{c.channel}</Badge>
                    {c.mode === "HUMAN_REQUESTED" && (
                      <Badge className="bg-amber-500/15 text-amber-600 dark:text-amber-400">Needs human</Badge>
                    )}
                  </div>
                  <p className="mt-1 truncate text-sm text-muted-foreground">
                    {last ? `${last.senderType === "CUSTOMER" ? "" : "You: "}${last.body}` : "No messages yet"}
                  </p>
                </div>
                <div className="shrink-0 text-right text-xs text-muted-foreground">
                  <div>{new Date(c.lastMessageAt).toLocaleString("en-IN")}</div>
                  <div className="mt-1">{c.assignedTo ? `Assigned: ${c.assignedTo.name}` : "Unassigned"}</div>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
