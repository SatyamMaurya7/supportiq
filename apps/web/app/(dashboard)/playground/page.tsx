import { redirect } from "next/navigation";
import { ChatPlayground } from "@/components/chat-playground";
import { getMe } from "@/lib/server-auth";
import { STAFF } from "@/lib/roles";

export default async function PlaygroundPage() {
  const me = await getMe();
  const m = me?.memberships[0];
  if (!me || !m || m.org.status !== "APPROVED" || !STAFF.includes(m.role)) redirect("/dashboard");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl lg:text-4xl">AI playground</h1>
        <p className="mt-1 text-muted-foreground">
          Test your assistant. It answers only from your knowledge base and offers a human when unsure.
        </p>
      </div>
      <ChatPlayground />
    </div>
  );
}