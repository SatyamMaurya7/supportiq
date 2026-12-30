import { Card } from "@/components/ui/card";
import { NewPlanForm } from "@/components/new-plan-form";
import { serverApi } from "@/lib/server-auth";
import type { PlanItem } from "@/lib/api";

export default async function PlansPage() {
  const { plans } = await serverApi<{ plans: PlanItem[] }>("/admin/plans");

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl lg:text-4xl">Plans</h1>
        <p className="mt-1 text-muted-foreground">
          Limits are enforced by the API. Companies without a plan get the default Free limits (5 members, 100 AI replies a month, 10 documents).
        </p>
      </div>

      <Card className="p-6">
        <h2 className="mb-4 text-lg font-semibold">Create a plan</h2>
        <NewPlanForm />
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-medium">Plan</th>
              <th className="px-5 py-3 font-medium">Members</th>
              <th className="px-5 py-3 font-medium">AI replies / month</th>
              <th className="px-5 py-3 font-medium">Documents</th>
              <th className="px-5 py-3 font-medium">Companies</th>
            </tr>
          </thead>
          <tbody>
            {plans.length === 0 && (
              <tr><td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">No plans yet. Run pnpm seed:plans or create one above.</td></tr>
            )}
            {plans.map((p) => (
              <tr key={p.id} className="border-b border-border last:border-0">
                <td className="px-5 py-4 font-semibold">{p.name}</td>
                <td className="px-5 py-4">{p.maxMembers}</td>
                <td className="px-5 py-4">{p.monthlyAiReplies}</td>
                <td className="px-5 py-4">{p.maxDocuments}</td>
                <td className="px-5 py-4">{p._count.orgs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}