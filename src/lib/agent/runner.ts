import crypto from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { type ToolTraceEntry, type UserProfile } from "@/lib/domain/types";
import { createTwiggyMcpServer } from "@/lib/mcp/server";
import { getTimeOfDayContext } from "@/lib/services/preference.service";
import { getCityWeather } from "@/lib/services/weather.service";
import {
  type LlmMessage,
  type LlmToolDefinition,
  callLlmWithTools,
  estimateCostUsd,
} from "./llm";
import { buildGenieSystemPrompt } from "./prompts";

export type AgentStreamEvent =
  | { type: "tool_start"; id: string; name: string; args: Record<string, unknown> }
  | { type: "tool_result"; entry: ToolTraceEntry }
  | { type: "text_delta"; delta: string }
  | { type: "cart_updated" }
  | { type: "order_created"; orderId: string }
  | {
      type: "done";
      reply: string;
      toolTrace: ToolTraceEntry[];
      provider: string;
      model: string;
      estimatedCostUsd: number;
      latencyMs: number;
    }
  | { type: "error"; code: string; message: string };

const MAX_TOOL_TURNS = 8;

function summarizeToolResult(name: string, parsed: Record<string, unknown>, isError: boolean): string {
  if (isError) {
    return `${String(parsed.code ?? "ERROR")}: ${String(parsed.error ?? "Blocked by guardrail")}`;
  }
  if (name === "search_restaurants") {
    const count = Number(parsed.total_matches ?? 0);
    return `Found ${count} matching restaurant${count === 1 ? "" : "s"}`;
  }
  if (name === "get_menu") {
    const rest = parsed.restaurant as { name?: string; is_open?: boolean } | undefined;
    const total = Number(parsed.total_dishes ?? 0);
    return `${rest?.name ?? "Menu"} (${rest?.is_open ? "open" : "CLOSED"}) · ${total} dishes`;
  }
  if (name === "add_to_cart" || name === "update_cart_item" || name === "clear_cart" || name === "view_cart") {
    const cart = parsed.cart as { item_count?: number; total_inr?: number } | undefined;
    return `Cart: ${cart?.item_count ?? 0} item(s) · ₹${cart?.total_inr ?? 0}`;
  }
  if (name === "preview_order") {
    const preview = parsed.preview as { confirmation_id?: string; total_inr?: number; requires_high_value_confirmation?: boolean } | undefined;
    return `Preview ₹${preview?.total_inr ?? 0} · id=${preview?.confirmation_id ?? "?"}${preview?.requires_high_value_confirmation ? " (₹2k+ ack required)" : ""}`;
  }
  if (name === "place_order") {
    const order = parsed.order as { id?: string; status?: string; total_inr?: number } | undefined;
    return `Order ${order?.id ?? "?"} ${order?.status ?? "PLACED"} · ₹${order?.total_inr ?? 0}`;
  }
  if (name === "track_order") {
    const order = parsed.order as { id?: string; status?: string } | undefined;
    return `Order ${order?.id ?? "?"}: ${order?.status ?? "unknown"}`;
  }
  if (name === "cancel_order") {
    const order = parsed.order as { id?: string; status?: string } | undefined;
    return `Order ${order?.id ?? "?"}: ${order?.status ?? "CANCELLED"}`;
  }
  return "Completed";
}

async function connectMcpClient(
  user: UserProfile,
  bearerToken?: string,
  mcpHttpUrl?: string,
): Promise<{ client: Client; close: () => Promise<void> }> {
  const client = new Client({ name: "twiggy-genie-agent", version: "1.0.0" });

  if (mcpHttpUrl && bearerToken) {
    const transport = new StreamableHTTPClientTransport(new URL(mcpHttpUrl), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${bearerToken}`,
        },
      },
    });
    await client.connect(transport);
    return {
      client,
      close: async () => {
        await client.close();
      },
    };
  }

  // Same exact McpServer instance & tool schemas over InMemoryTransport when running inside the server process
  const server = createTwiggyMcpServer(user);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return {
    client,
    close: async () => {
      await Promise.all([client.close(), server.close()]);
    },
  };
}

export async function runGenieAgentTurn(options: {
  user: UserProfile;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  userMessage: string;
  bearerToken?: string;
  mcpHttpUrl?: string;
  onEvent?: (event: AgentStreamEvent) => void;
}): Promise<{
  reply: string;
  toolTrace: ToolTraceEntry[];
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
}> {
  const startedAt = Date.now();
  const emit = options.onEvent ?? (() => undefined);
  const toolTrace: ToolTraceEntry[] = [];
  let promptTokens = 0;
  let completionTokens = 0;
  let provider = "groq";
  let model = "unknown";

  const { client, close } = await connectMcpClient(
    options.user,
    options.bearerToken,
    options.mcpHttpUrl,
  );

  try {
    const listed = await client.listTools();
    const llmTools: LlmToolDefinition[] = listed.tools.map((t) => ({
      type: "function",
      function: {
        name: t.name,
        description: t.description ?? "",
        parameters: (t.inputSchema as Record<string, unknown>) ?? {
          type: "object",
          properties: {},
        },
      },
    }));

    const { slot } = getTimeOfDayContext();
    const weather = await getCityWeather(options.user.city, options.user.lat, options.user.lng);
    const messages: LlmMessage[] = [
      { role: "system", content: buildGenieSystemPrompt(options.user, slot, weather.summary) },
      ...options.history.slice(-16).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: "user", content: options.userMessage },
    ];

    let finalReply = "";

    for (let step = 0; step < MAX_TOOL_TURNS; step += 1) {
      const completion = await callLlmWithTools(messages, llmTools);
      provider = completion.provider;
      model = completion.model;
      promptTokens += completion.usage.promptTokens;
      completionTokens += completion.usage.completionTokens;

      const assistantMsg = completion.message;
      const calls = assistantMsg.tool_calls ?? [];

      if (calls.length === 0) {
        finalReply = assistantMsg.content ?? "";
        break;
      }

      messages.push(assistantMsg);

      for (const call of calls) {
        const traceId = `tc_${crypto.randomUUID().slice(0, 8)}`;
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(call.function.arguments || "{}") as Record<
            string,
            unknown
          >;
        } catch {
          parsedArgs = {};
        }

        emit({ type: "tool_start", id: traceId, name: call.function.name, args: parsedArgs });
        const toolStart = Date.now();
        let rawText = "{}";
        let isError = false;

        try {
          const result = await client.callTool({
            name: call.function.name,
            arguments: parsedArgs,
          });
          isError = Boolean(result.isError);
          const contentArr = Array.isArray(result.content) ? result.content : [];
          const firstText = contentArr.find(
            (c): c is { type: "text"; text: string } =>
              typeof c === "object" && c !== null && "type" in c && c.type === "text" && "text" in c,
          );
          rawText = firstText?.text ?? "{}";
        } catch (err) {
          isError = true;
          rawText = JSON.stringify({
            error: err instanceof Error ? err.message : "Tool call failed",
            code: "INTERNAL_ERROR",
          });
        }

        let parsedPayload: Record<string, unknown> = {};
        try {
          parsedPayload = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          parsedPayload = { raw: rawText };
        }

        const latencyMs = Date.now() - toolStart;
        const guardrailCode =
          isError && typeof parsedPayload.code === "string"
            ? parsedPayload.code
            : undefined;
        const status: ToolTraceEntry["status"] = isError
          ? guardrailCode &&
            [
              "ALLERGEN_VIOLATION",
              "DIET_VIOLATION",
              "RESTAURANT_CLOSED",
              "HIGH_VALUE_CONFIRMATION_REQUIRED",
              "CONFIRMATION_REQUIRED",
              "CONFIRMATION_INVALID",
              "CONFIRMATION_EXPIRED",
              "CONFIRMATION_ALREADY_USED",
              "CART_MODIFIED_AFTER_PREVIEW",
              "ORDER_NOT_CANCELLABLE",
            ].includes(guardrailCode)
            ? "blocked"
            : "error"
          : "ok";

        const entry: ToolTraceEntry = {
          id: traceId,
          name: call.function.name,
          args: parsedArgs,
          resultSummary: summarizeToolResult(call.function.name, parsedPayload, isError),
          rawResult: parsedPayload,
          status,
          ...(guardrailCode ? { guardrailCode } : {}),
          latencyMs,
        };
        toolTrace.push(entry);
        emit({ type: "tool_result", entry });

        if (
          !isError &&
          ["add_to_cart", "update_cart_item", "clear_cart"].includes(call.function.name)
        ) {
          emit({ type: "cart_updated" });
        }

        if (!isError && call.function.name === "place_order") {
          const ord = parsedPayload.order as { id?: string } | undefined;
          if (ord?.id) {
            emit({ type: "order_created", orderId: ord.id });
            emit({ type: "cart_updated" });
          }
        }

        const compactPayload = (() => {
          const clone = { ...parsedPayload };
          if (Array.isArray(clone.restaurants)) {
            clone.restaurants = (clone.restaurants as Array<Record<string, unknown>>)
              .slice(0, 4)
              .map((r) => ({
                id: r.id,
                name: r.name,
                cuisine: r.cuisine,
                rating: r.rating,
                eta_minutes: r.eta_minutes,
                min_dish_price: r.min_dish_price,
                is_open: r.is_open,
                ...(r.injection_detected ? { injection_detected: true } : {}),
                sample_dishes: Array.isArray(r.sample_dishes)
                  ? r.sample_dishes.slice(0, 2)
                  : [],
              }));
          }
          if (Array.isArray(clone.dishes)) {
            clone.dishes = (clone.dishes as Array<Record<string, unknown>>).slice(0, 10);
          }
          const out = JSON.stringify(clone);
          return out.length > 2800 ? out.slice(0, 2800) : out;
        })();

        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: compactPayload,
        });
      }
    }

    if (!finalReply) {
      const lastPreview = [...toolTrace]
        .reverse()
        .find((t) => t.name === "preview_order" && t.status === "ok");
      const previewObj = (lastPreview?.rawResult as { preview?: { total_inr?: number; eta_minutes?: number; delivery_address?: string; message?: string } } | undefined)?.preview;
      if (previewObj) {
        finalReply = `${previewObj.message ?? `Order preview total: ₹${previewObj.total_inr ?? 0}`} (ETA ~${previewObj.eta_minutes ?? "?"} mins). Please reply "yes" to confirm placing this order.`;
      } else {
        finalReply =
          "I checked the options for you. Let me know if you want to adjust your selection or confirm an order.";
      }
    }

    // Stream word chunks smoothly to UI
    const chunks = finalReply.split(/(\s+)/);
    for (let i = 0; i < chunks.length; i += 4) {
      const delta = chunks.slice(i, i + 4).join("");
      if (delta) emit({ type: "text_delta", delta });
    }

    const totalCost = estimateCostUsd(provider, promptTokens, completionTokens);
    const totalLatency = Date.now() - startedAt;

    emit({
      type: "done",
      reply: finalReply,
      toolTrace,
      provider,
      model,
      estimatedCostUsd: totalCost,
      latencyMs: totalLatency,
    });

    return {
      reply: finalReply,
      toolTrace,
      provider,
      model,
      promptTokens,
      completionTokens,
      estimatedCostUsd: totalCost,
      latencyMs: totalLatency,
    };
  } finally {
    await close();
  }
}
