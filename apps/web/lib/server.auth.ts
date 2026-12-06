import { cookies } from "next/headers";
import { API_URL, type Me } from "@/lib/api";

export async function getMe(): Promise<Me | null> {
  const token = (await cookies()).get("siq_token")?.value;
  if (!token) return null;

  try {
    const res = await fetch(`${API_URL}/auth/me`, {
      headers: { cookie: `siq_token=${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()).user as Me;
  } catch {
    return null;
  }
}