"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    companyName: "",
    website: "",
    category: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api("/auth/register", { method: "POST", body: JSON.stringify(form) });
      sessionStorage.setItem("siq_tab", "1");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  }
  const field = (id: keyof typeof form, label: string, props: React.ComponentProps<"input"> = {}) => (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input id={id} value={form[id]} onChange={set(id)} {...props} />
    </div>
  );
  return (
    <Card className="w-full max-w-xl p-8">
      <h1 className="text-3xl">Create your workspace</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Register your company. A platform admin will approve it shortly.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {field("name", "Your name", { required: true, autoComplete: "name" })}
          {field("email", "Work email", { type: "email", required: true, autoComplete: "email" })}
        </div>
        {field("password", "Password (min 8 characters)", {
          type: "password",
          required: true,
          minLength: 8,
          autoComplete: "new-password",
        })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("companyName", "Company name", { required: true })}
          {field("category", "Business category", { placeholder: "e.g. E-commerce" })}
        </div>
        {field("website", "Website (optional)", { type: "url", placeholder: "https://example.com" })}

        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <Button type="submit" className="h-11 w-full" disabled={loading}>
          {loading ? "Creating workspace..." : "Create workspace"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Log in
        </Link>
      </p>
    </Card>
  );
}
