"use client";

import { useEffect, useRef, useState } from "react";

export interface ClientOrderStreamEvent {
  type: "order.created" | "order.updated";
  order: Record<string, unknown>;
  userId: string;
  timestamp: string;
}

export function useOrderStream(
  enabled: boolean,
  onEvent: (event: ClientOrderStreamEvent) => void
) {
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      setConnected(false);
      return;
    }

    const token = window.sessionStorage.getItem("steamCafeAuthToken");
    if (!token) {
      setConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | undefined;
    let activeController: AbortController | null = null;
    let attempt = 0;

    const connect = async () => {
      if (cancelled) return;
      activeController = new AbortController();

      try {
        const response = await fetch("/api/v1/orders/stream", {
          headers: { Authorization: `Bearer ${token}` },
          signal: activeController.signal
        });

        if (!response.ok || !response.body) {
          throw new Error(`SSE stream failed (${response.status})`);
        }

        attempt = 0;
        setConnected(true);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(":")) continue;

            let eventName = "message";
            let dataText = "";
            for (const line of frame.split("\n")) {
              if (line.startsWith("event:")) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataText += line.slice(5).trim();
              }
            }

            if (
              (eventName === "order.created" || eventName === "order.updated") &&
              dataText
            ) {
              try {
                const parsed = JSON.parse(dataText) as ClientOrderStreamEvent;
                onEventRef.current(parsed);
              } catch {
                // ignore malformed frame
              }
            }
          }
        }
      } catch {
        // Ignore aborts and trigger reconnect below
      } finally {
        setConnected(false);
        if (!cancelled) {
          attempt += 1;
          const delay = Math.min(2000 * attempt, 15000);
          reconnectTimer = window.setTimeout(connect, delay);
        }
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      activeController?.abort();
      setConnected(false);
    };
  }, [enabled]);

  return { connected };
}
