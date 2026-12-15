import { authenticateRequest } from "@/lib/server/auth";
import { handleApiError } from "@/lib/server/api";
import { subscribeOrderEvents, type OrderStreamEvent } from "@/lib/server/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await authenticateRequest(request);
    const isStaff = user.role === "staff" || user.role === "admin";
    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;

        const send = (chunk: string) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            closed = true;
          }
        };

        send(
          `event: connected\ndata: ${JSON.stringify({
            role: user.role,
            timestamp: new Date().toISOString()
          })}\n\n`
        );

        const unsubscribe = subscribeOrderEvents((event: OrderStreamEvent) => {
          if (!isStaff && event.userId !== user.id) {
            return;
          }
          send(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
        });

        const heartbeat = setInterval(() => {
          send(`: keepalive ${Date.now()}\n\n`);
        }, 20000);

        const cleanup = () => {
          if (closed) return;
          closed = true;
          clearInterval(heartbeat);
          unsubscribe();
          try {
            controller.close();
          } catch {
            // already closed
          }
        };

        request.signal.addEventListener("abort", cleanup);
      }
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive"
      }
    });
  } catch (error) {
    return handleApiError(error);
  }
}
