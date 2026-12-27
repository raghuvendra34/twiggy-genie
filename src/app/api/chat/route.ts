import { AppError } from "@/lib/domain/errors";
import { ChatRequestSchema } from "@/lib/domain/schemas";
import { runGenieAgentTurn } from "@/lib/agent/runner";
import { jsonError, parseJsonBody } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import {
  appendChatMessage,
  ensureChatSession,
  getChatMessages,
  updateChatTitleIfDefault,
} from "@/lib/services/chat.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let user;
  let token;
  let parsed;
  try {
    const auth = await requireAuthFromHeaders(request.headers);
    user = auth.user;
    token = auth.token;
    parsed = ChatRequestSchema.parse(await parseJsonBody(request));
  } catch (err) {
    return jsonError(err);
  }

  const session = await ensureChatSession(user.id, parsed.sessionId, parsed.message);
  const existingMessages = await getChatMessages(user.id, session.id);
  await appendChatMessage(session.id, "user", parsed.message);
  await updateChatTitleIfDefault(session.id, parsed.message);

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };

      send({ type: "session", sessionId: session.id });

      try {
        const result = await runGenieAgentTurn({
          user,
          bearerToken: token,
          history: existingMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          userMessage: parsed.message,
          onEvent: (event) => {
            send(event as unknown as Record<string, unknown>);
          },
        });

        await appendChatMessage(session.id, "assistant", result.reply, result.toolTrace);
      } catch (err) {
        const code = err instanceof AppError ? err.code : "AGENT_ERROR";
        const message =
          err instanceof Error ? err.message : "Genie encountered an error.";
        send({ type: "error", code, message });
        await appendChatMessage(session.id, "assistant", message, []);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
