import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { OrderIntegrationForm } from "@/components/order-integration-form";
import { getMe, serverApi } from "@/lib/server-auth";
import type { OrderIntegrationSettings } from "@/lib/api";

export default async function IntegrationsPage() {
  const me = await getMe();
  const m = me?.memberships[0];
  if (!me || !m || m.org.status !== "APPROVED" || !["OWNER", "ADMIN"].includes(m.role)) redirect("/dashboard");

  const data = await serverApi<OrderIntegrationSettings>("/integrations/orders");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl lg:text-4xl">Integrations</h1>
        <p className="mt-1 text-muted-foreground">
          Connect your store so the chatbot can answer &quot;Where is my order?&quot;. Order details are shown only after the customer
          proves ownership.
        </p>
      </div>
      <Card className="p-6">
        <OrderIntegrationForm initial={data} />
      </Card>
    </div>
  );
}