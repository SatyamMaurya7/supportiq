"use client";
import { useEffect } from "react";
import { api } from "@/lib/api";
export function TabSession() {
  useEffect(() => {
    if (!sessionStorage.getItem("siq_tab")) {
      api("/auth/logout", { method: "POST" })
        .catch(() => {})
        .finally(() => {
          window.location.href = "/login";
        });
    }
  }, []);
  return null;
}
