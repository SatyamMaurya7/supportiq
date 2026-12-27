import Link from "next/link";
import { redirect } from "next/navigation";
import { Bot } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { LogoutButton } from "@/components/logout-button";
import { TabSession } from "@/components/tab-session";
import { buttonVariants } from "@/components/ui/button";
import { getMe } from "@/lib/server-auth";
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect("/login");
  const membership = me.memberships[0];
  const approved = membership?.org.status === "APPROVED";
  const links: {
    href: string;
    label: string;
  }[] = [{ href: "/dashboard", label: "Dashboard" }];
  if (approved) links.push({ href: "/inbox", label: "Inbox" }, { href: "/customers", label: "Customers" });
  if (approved) {
    links.push({ href: "/tickets", label: "Tickets" });
  }
  if (approved) links.push({ href: "/knowledge", label: "Knowledge" });
  if (approved && membership && ["OWNER", "ADMIN", "MANAGER", "AGENT"].includes(membership.role))
    links.push({ href: "/playground", label: "AI playground" });
  if (approved && membership && ["OWNER", "ADMIN", "MANAGER"].includes(membership.role)) {
    links.push({ href: "/team", label: "Team" });
  }
  if (approved && membership && ["OWNER", "ADMIN"].includes(membership.role)) {
    links.push({ href: "/audit", label: "Audit log" });
    links.push({ href: "/widget", label: "Widget" });
    links.push({ href: "/integrations", label: "Integrations" });
  }
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-350 items-center justify-between px-6 lg:px-12">
          <div className="flex items-center gap-8">
            <Link href="/dashboard" className="flex items-center gap-2.5 text-xl font-bold">
              <span className="ai-gradient grid h-9 w-9 place-items-center rounded-xl text-white">
                <Bot className="h-5 w-5" />
              </span>
              SupportIQ
            </Link>
            <nav className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex">
              {links.map((link) => (
                <Link key={link.href} href={link.href} className="hover:text-foreground">
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3">
            {me.isSuperAdmin && (
              <Link href="/admin/companies" className={buttonVariants({ variant: "outline" })}>
                Super Admin
              </Link>
            )}
            <span className="hidden text-sm text-muted-foreground lg:inline">{me.email}</span>
            <ThemeToggle />
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-350 px-6 py-10 lg:px-12">
        <TabSession />
        {children}
      </main>
    </div>
  );
}
