import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { WidgetSettingsForm } from "@/components/widget-settings";
import { getMe, serverApi } from "@/lib/server-auth";
import type { WidgetSettings } from "@/lib/api";
export default async function WidgetPage() {
  const me = await getMe();
  const m = me?.memberships[0];
  if (!me || !m || m.org.status !== "APPROVED" || !["OWNER", "ADMIN"].includes(m.role)) redirect("/dashboard");
  const { widget } = await serverApi<{
    widget: WidgetSettings;
  }>("/org/widget");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl lg:text-4xl">Website chat widget</h1>
        <p className="mt-1 text-muted-foreground">Add your AI assistant to any website with one line of code.</p>
      </div>
      <Card className="p-6">
        <WidgetSettingsForm initial={widget} />
      </Card>
    </div>
  );
}
