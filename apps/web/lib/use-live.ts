"use client";
import { useEffect, useRef } from "react";
import { API_URL } from "@/lib/api";

type Handler = (data: unknown) => void;

/** SSE se jud kar server ke events sunta hai. Connection toote to browser khud reconnect karta hai. */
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
      if (opened) reconnectRef.current?.(); // reconnect ke baad miss hue messages dobara le lo
      opened = true;
    };

    for (const name of Object.keys(handlersRef.current)) {
      es.addEventListener(name, (ev) => {
        try {
          handlersRef.current[name]?.(JSON.parse((ev as MessageEvent).data));
        } catch {
          /* kharab event ignore */
        }
      });
    }
    return () => es.close();
  }, []);
}