"use client";
import { useEffect, useRef } from "react";
import { API_URL } from "@/lib/api";
type Handler = (data: unknown) => void;
export function useLiveEvents(handlers: Record<string, Handler>, onReconnect?: () => void) {
  const handlersRef = useRef(handlers);
  const reconnectRef = useRef(onReconnect);
  useEffect(() => {
    handlersRef.current = handlers;
    reconnectRef.current = onReconnect;
  });
  useEffect(() => {
    const es = new EventSource(`${API_URL}/realtime/stream`, { withCredentials: true });
    let opened = false;
    es.onopen = () => {
      if (opened) reconnectRef.current?.();
      opened = true;
    };
    for (const name of Object.keys(handlersRef.current)) {
      es.addEventListener(name, (ev) => {
        try {
          handlersRef.current[name]?.(JSON.parse((ev as MessageEvent).data));
        } catch {}
      });
    }
    return () => es.close();
  }, []);
}
