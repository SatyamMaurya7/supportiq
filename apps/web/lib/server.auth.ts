import { cookies } from "next/headers";
import { API_URL, type Me } from "@/lib/api";

async function authHeaders(): Promise<Record<string, string>> {
  const token = (await cookies()).get("siq_token")?.value;
  return token ? { cookie: `siq_token=${token}` } : {};
}

export async function getMe(): Promise<Me | null> {
  const headers = await authHeaders();
  if (!headers.cookie) return null;

  try {
    const res = await fetch(`${API_URL}/auth/me`, { headers, cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()).user as Me;
  } catch {
    return null;
  }
}

export async function serverApi<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`API request failed (${res.status})`);
  return (await res.json()) as T;
}