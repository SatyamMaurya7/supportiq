import Link from "next/link";
import {
  Bot,
  ShieldCheck,
  Headset,
  FileText,
  BarChart3,
  MessageSquare,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { cn } from "@/lib/utils";

const features = [
  { icon: Bot, t: "RAG chatbot", d: "Answers from your own documents and FAQs, with source citations, in English, Hindi and Hinglish." },
  { icon: Headset, t: "Human handover", d: "Agents take over in one click. The AI stops instantly, so customers never get conflicting replies." },
  { icon: ShieldCheck, t: "Tenant isolation", d: "Every company's data, documents and conversations stay completely separate." },
  { icon: MessageSquare, t: "Unified inbox", d: "Website chat and WhatsApp conversations in one real-time inbox for your whole team." },
  { icon: FileText, t: "Ticket management", d: "Create, assign, prioritise and resolve tickets with a full status history." },
  { icon: BarChart3, t: "Live analytics", d: "AI resolution rate, response times and agent performance from real data." },
];

const stats = [
  { v: "3", l: "Languages supported" },
  { v: "24/7", l: "AI-first support" },
  { v: "100%", l: "Tenant data isolation" },
  { v: "1", l: "Unified inbox" },
];

export default function Home() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      {/* background glow */}
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-40 left-1/2 h-150 w-300 -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
        <div className="absolute top-60 -right-40 h-100 w-150 rounded-full bg-accent/15 blur-3xl" />
      </div>

      {/* navbar */}
      <header className="sticky top-0 z-20 border-b border-border/60 bg-background/70 backdrop-blur-lg">
        <div className="mx-auto flex h-16 w-full max-w-350 items-center justify-between px-6 lg:px-12">
          <div className="flex items-center gap-2.5 text-xl font-bold">
            <span className="ai-gradient grid h-9 w-9 place-items-center rounded-xl text-white">
              <Bot className="h-5 w-5" />
            </span>
            SupportIQ
          </div>
          <nav className="hidden items-center gap-8 text-sm font-medium text-muted-foreground md:flex">
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#stats" className="hover:text-foreground">Why SupportIQ</a>
          </nav>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link href="/login" className={cn(buttonVariants({ variant: "outline" }), "hidden sm:inline-flex")}>
              Log in
            </Link>
            <Link href="/register" className={buttonVariants()}>Get started</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-350 px-6 lg:px-12">
        {/* hero */}
        <section className="py-24 text-center lg:py-32">
          <Badge variant="secondary" className="mb-6 gap-1.5 px-4 py-1.5 text-sm">
            <Sparkles className="h-3.5 w-3.5" />
            AI + Human support, one inbox
          </Badge>
          <h1 className="mx-auto max-w-5xl text-5xl font-extrabold leading-[1.05] sm:text-6xl lg:text-8xl">
            Customer support that <span className="ai-gradient-text">thinks first</span>
          </h1>
          <p className="mx-auto mt-8 max-w-3xl text-lg text-muted-foreground lg:text-2xl">
            An AI chatbot trained on your own documents, with a seamless handover to
            your human team whenever a customer needs a person.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <Link href="/register" className={cn(buttonVariants({ size: "lg" }), "h-12 px-8 text-base")}>
              Get started <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
            <Button size="lg" variant="outline" className="h-12 px-8 text-base">
              Live demo
            </Button>
          </div>
        </section>

        {/* stats */}
        <section id="stats" className="grid grid-cols-2 gap-6 border-y border-border py-12 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.l} className="text-center">
              <div className="ai-gradient-text text-4xl font-extrabold lg:text-6xl">{s.v}</div>
              <div className="mt-2 text-sm text-muted-foreground lg:text-base">{s.l}</div>
            </div>
          ))}
        </section>

        {/* features */}
        <section id="features" className="py-24">
          <div className="mb-14 text-center">
            <h2 className="text-3xl font-bold sm:text-4xl lg:text-5xl">
              Everything your support team needs
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">
              One platform for AI answers, human agents, tickets and analytics.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, t, d }) => (
              <Card
                key={t}
                className="p-8 transition-all hover:-translate-y-1 hover:border-primary/50 hover:shadow-lg"
              >
                <span className="ai-gradient mb-5 grid h-12 w-12 place-items-center rounded-xl text-white">
                  <Icon className="h-6 w-6" />
                </span>
                <h3 className="text-xl font-semibold">{t}</h3>
                <p className="mt-2 leading-relaxed text-muted-foreground">{d}</p>
              </Card>
            ))}
          </div>
        </section>
      </main>

      {/* footer */}
      <footer className="border-t border-border py-8">
        <div className="mx-auto flex w-full max-w-350 flex-col items-center justify-between gap-2 px-6 text-sm text-muted-foreground sm:flex-row lg:px-12">
          <span>© 2026 SupportIQ. All rights reserved.</span>
          <span>Built with Next.js, FastAPI and Qdrant</span>
        </div>
      </footer>
    </div>
  );
}