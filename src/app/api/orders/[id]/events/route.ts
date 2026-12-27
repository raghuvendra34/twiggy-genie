import { jsonError } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { getOrderForUser } from "@/lib/services/order.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  let userId: string;
  let orderId: string;
  try {
    const auth = await requireAuthFromHeaders(request.headers);
    userId = auth.user.id;
    const params = await context.params;
    orderId = params.id;
    // Validate ownership before opening stream
    await getOrderForUser(userId, orderId);
  } catch (err) {
    return jsonError(err);
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let lastStatus = "";
      let lastTimelineLen = -1;
      let closed = false;

      const sendSnapshot = async () => {
        if (closed) return;
        try {
          const order = await getOrderForUser(userId, orderId);
          if (closed) return;
          if (
            order.status !== lastStatus ||
            order.timeline.length !== lastTimelineLen
          ) {
            lastStatus = order.status;
            lastTimelineLen = order.timeline.length;
            controller.enqueue(
              encoder.encode(`event: order\ndata: ${JSON.stringify(order)}\n\n`),
            );
          }
          if (order.status === "DELIVERED" || order.status === "CANCELLED") {
            closed = true;
            clearInterval(timer);
            controller.enqueue(
              encoder.encode(`event: done\ndata: ${JSON.stringify({ status: order.status })}\n\n`),
            );
            controller.close();
          }
        } catch {
          closed = true;
          clearInterval(timer);
          controller.close();
        }
      };

      void sendSnapshot();
      const timer = setInterval(() => {
        void sendSnapshot();
      }, 1500);

      request.signal.addEventListener("abort", () => {
        if (!closed) {
          closed = true;
          clearInterval(timer);
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
