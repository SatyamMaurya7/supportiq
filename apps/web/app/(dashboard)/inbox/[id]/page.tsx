import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ConversationThread } from "@/components/conversation-thread";
import { getMe, serverApi } from "@/lib/server-auth";
import type { Assignee, ChatMessage, ConversationItem } from "@/lib/api";
import { STAFF } from "@/lib/roles";
export default async function ConversationPage({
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
  let data: {
    conversation: ConversationItem;
    messages: ChatMessage[];
  };
  try {
    data = await serverApi(`/conversations/${id}`);
  } catch {
    notFound();
  }
  const canWrite = STAFF.includes(m.role);
  const assignees = canWrite
    ? (
        await serverApi<{
          assignees: Assignee[];
        }>("/conversations/assignees")
      ).assignees
    : [];
  return (
    <div className="space-y-6">
      <Link
        href="/inbox"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to inbox
      </Link>
      <ConversationThread
        key={id}
        conversation={data.conversation}
        initialMessages={data.messages}
        assignees={assignees}
        canWrite={canWrite}
      />
    </div>
  );
}
