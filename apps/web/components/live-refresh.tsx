"use client";
import { useRef } from "react";
import { useRouter } from "next/navigation";
import { useLiveEvents } from "@/lib/use-live";

export function LiveRefresh() {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => router.refresh(), 250);
  };

  useLiveEvents(
    {
      "message.created": refresh,
      "conversation.created": refresh,
      "conversation.updated": refresh,
    },
    refresh
  );
  return null;
}