"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ThemeToggle } from "@/components/theme-toggle";
import { api, type Role } from "@/lib/api";
import { roleLabel } from "@/lib/roles";
type Info = {
  email: string;
  role: Role;
  orgName: string;
  existingUser: boolean;
};
export default function InvitePage() {
  const { token } = useParams<{
    token: string;
  }>();
  const router = useRouter();
  const [info, setInfo] = useState<Info | null>(null);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{
      invitation: Info;
    }>(`/invites/${token}`)
      .then((r) => setInfo(r.invitation))
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Invalid invitation"));
  }, [token]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api(`/invites/${token}/accept`, {
        method: "POST",
        body: JSON.stringify({ name: info?.existingUser ? undefined : name, password }),
      });
      sessionStorage.setItem("siq_tab", "1");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept invitation");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="relative flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-6 py-5 lg:px-12">
        <div className="flex items-center gap-2.5 text-xl font-bold">
          <span className="ai-gradient grid h-9 w-9 place-items-center rounded-xl text-white">
            <Bot className="h-5 w-5" />
          </span>
          SupportIQ
        </div>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <Card className="w-full max-w-md p-8">
          {loadError && (
            <>
              <h1 className="text-2xl">Invitation unavailable</h1>
              <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
            </>
          )}
          {!loadError && !info && <p className="text-muted-foreground">Loading...</p>}
          {info && (
            <>
              <h1 className="text-2xl">Join {info.orgName}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                You were invited as <b>{roleLabel(info.role)}</b> using <b>{info.email}</b>.
                {info.existingUser ? " Enter your existing password to join." : " Create your account to continue."}
              </p>
              <form onSubmit={submit} className="mt-6 space-y-4">
                {!info.existingUser && (
                  <div className="space-y-1.5">
                    <label htmlFor="name" className="text-sm font-medium">
                      Your name
                    </label>
                    <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} />
                  </div>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="password" className="text-sm font-medium">
                    {info.existingUser ? "Password" : "Choose a password (min 8 characters)"}
                  </label>
                  <Input
                    id="password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete={info.existingUser ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                {error && (
                  <p
                    role="alert"
                    className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                  >
                    {error}
                  </p>
                )}
                <Button type="submit" className="h-11 w-full" disabled={busy}>
                  {busy ? "Joining..." : "Join company"}
                </Button>
              </form>
            </>
          )}
        </Card>
      </main>
    </div>
  );
}
