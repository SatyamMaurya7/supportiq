import Link from "next/link";
import { redirect } from "next/navigation";
import { Bot } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { getMe } from "@/lib/server.auth";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getMe()) redirect("/dashboard");

  return (
    <div className="relative flex min-h-screen flex-col">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-40 left-1/2 h-125 w-225 -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
      </div>
      <header className="flex items-center justify-between px-6 py-5 lg:px-12">
        <Link href="/" className="flex items-center gap-2.5 text-xl font-bold">
          <span className="ai-gradient grid h-9 w-9 place-items-center rounded-xl text-white">
            <Bot className="h-5 w-5" />
          </span>
          SupportIQ
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-16">{children}</main>
    </div>
  );
}