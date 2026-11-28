import { runAgent, type AgentEvent } from "@/lib/agent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST { conversationId?, message?, regenerate? }
 * Streams Server-Sent Events: state / delta / tool / task / done / error.
 */
export async function POST(req: Request) {
  let body: { conversationId?: string; message?: string; regenerate?: boolean };
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "Invalid JSON" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (ev: AgentEvent) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(ev)}\n\n`)
          );
        } catch {
          /* stream closed by client */
        }
      };
      try {
        await runAgent({
          conversationId: body.conversationId || null,
          userMessage: body.message || null,
          regenerate: !!body.regenerate,
          signal: req.signal,
          emit,
        });
      } catch (e) {
        emit({ type: "error", message: (e as Error).message });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
