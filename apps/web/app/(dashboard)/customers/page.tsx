import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NewCustomerForm } from "@/components/new-customer-form";
import { StartConversation } from "@/components/start-conversation";
import { getMe, serverApi } from "@/lib/server-auth";
import type { CustomerItem } from "@/lib/api";
import { STAFF } from "@/lib/roles";
export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
  }>;
}) {
  const me = await getMe();
  const m = me?.memberships[0];
  if (!me || !m || m.org.status !== "APPROVED") redirect("/dashboard");
  const { q = "" } = await searchParams;
  const canWrite = STAFF.includes(m.role);
  const { customers } = await serverApi<{
    customers: CustomerItem[];
  }>(`/customers?q=${encodeURIComponent(q)}`);
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl lg:text-4xl">Customers</h1>
        <p className="mt-1 text-muted-foreground">People who contact your company.</p>
      </div>

      {canWrite && (
        <Card className="p-6">
          <h2 className="mb-4 text-lg font-semibold">Add a customer</h2>
          <NewCustomerForm />
        </Card>
      )}

      <form className="flex max-w-md gap-2" action="/customers">
        <Input name="q" defaultValue={q} placeholder="Search name, email or phone" />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-medium">Customer</th>
              <th className="px-5 py-3 font-medium">Contact</th>
              <th className="px-5 py-3 font-medium">Conversations</th>
              <th className="px-5 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {customers.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-muted-foreground">
                  No customers found.
                </td>
              </tr>
            )}
            {customers.map((c) => (
              <tr key={c.id} className="border-b border-border last:border-0">
                <td className="px-5 py-4 font-semibold">{c.name}</td>
                <td className="px-5 py-4 text-muted-foreground">
                  {[c.email, c.phone].filter(Boolean).join(" · ") || "-"}
                </td>
                <td className="px-5 py-4">{c._count?.conversations ?? 0}</td>
                <td className="px-5 py-4 text-right">
                  {canWrite ? (
                    <StartConversation customerId={c.id} />
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
