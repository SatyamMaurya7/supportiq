import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { UsageBar } from "@/components/usage-bar";
import type { UsageInfo } from "@/lib/api";

export function UsageCard({ info }: { info: UsageInfo }) {
  return (
    <Card className="space-y-4 p-6">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Plan and usage</h3>
        <Badge variant="secondary">{info.plan} plan</Badge>
      </div>
      <UsageBar label="Team members (with pending invites)" used={info.usage.members} limit={info.limits.members} />
      <UsageBar label="AI replies this month" used={info.usage.aiReplies} limit={info.limits.aiReplies} />
      <UsageBar label="Knowledge documents" used={info.usage.documents} limit={info.limits.documents} />
    </Card>
  );
}