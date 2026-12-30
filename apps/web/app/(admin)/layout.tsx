import Link from "next/link";
import { redirect } from "next/navigation";
import { Bot } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { LogoutButton } from "@/components/logout-button";
import { Badge } from "@/components/ui/badge";
import { getMe } from "@/lib/server-auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect("/login");
  if (!me.isSuperAdmin) redirect("/dashboard");

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center justify-between px-6 lg:px-12">
          <div className="flex items-center gap-8">
            <Link href="/admin" className="flex items-center gap-2.5 text-xl font-bold">
              <span className="ai-gradient grid h-9 w-9 place-items-center rounded-xl text-white">
                <Bot className="h-5 w-5" />
              </span>
              SupportIQ
              <Badge variant="secondary">Super Admin</Badge>
            </Link>
            <nav className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex">
              <Link href="/admin" className="hover:text-foreground">Overview</Link>
              <Link href="/admin/companies" className="hover:text-foreground">Companies</Link>
              <Link href="/admin/plans" className="hover:text-foreground">Plans</Link>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted-foreground sm:inline">{me.email}</span>
            <ThemeToggle />
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1400px] px-6 py-10 lg:px-12">{children}</main>
    </div>
  );
}