import { resolveActiveLlm } from "@/lib/config";
import { AppError } from "@/lib/domain/errors";

export interface LlmToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface LlmToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: LlmToolCall[];
  tool_call_id?: string;
}

export interface LlmCompletionResult {
  message: LlmMessage;
  provider: string;
  model: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

const PROVIDER_ENDPOINTS = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
} as const;

export const TOKEN_COST_USD_PER_1M: Record<string, { input: number; output: number }> = {
  groq: { input: 0.59, output: 0.79 },
  gemini: { input: 0.1, output: 0.4 },
  openai: { input: 0.15, output: 0.6 },
  openrouter: { input: 0.59, output: 0.79 },
};

export function estimateCostUsd(
  provider: string,
  promptTokens: number,
  completionTokens: number,
): number {
  const rate = TOKEN_COST_USD_PER_1M[provider] ?? { input: 0.5, output: 0.8 };
  return (
    (promptTokens * rate.input + completionTokens * rate.output) / 1_000_000
  );
}

function parseRetryDelayMs(errorText: string, retryAfterHeader: string | null): number {
  if (retryAfterHeader) {
    const secs = Number(retryAfterHeader);
    if (Number.isFinite(secs) && secs > 0) return Math.min(30_000, Math.ceil(secs * 1000) + 300);
  }
  const match = /try again in\s+([\d.]+)s/i.exec(errorText);
  if (match?.[1]) {
    const secs = Number(match[1]);
    if (Number.isFinite(secs) && secs > 0) return Math.min(30_000, Math.ceil(secs * 1000) + 400);
  }
  return 4000;
}

export async function callLlmWithTools(
  messages: LlmMessage[],
  tools: LlmToolDefinition[],
): Promise<LlmCompletionResult> {
  const active = resolveActiveLlm();
  if (!active) {
    throw new AppError(
      "LLM_NOT_CONFIGURED",
      "No LLM API key configured. Add GROQ_API_KEY (recommended) or GEMINI_API_KEY / OPENAI_API_KEY / OPENROUTER_API_KEY to .env and restart the server.",
      503,
    );
  }

  const endpoint = PROVIDER_ENDPOINTS[active.provider];
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${active.apiKey}`,
  };
  if (active.provider === "openrouter") {
    headers["HTTP-Referer"] = "http://localhost:3000";
    headers["X-Title"] = "Twiggy Genie";
  }

  let response: Response | null = null;
  let lastErrorText = "";
  const maxAttempts = 5;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: active.model,
        messages,
        tools: tools.length > 0 ? tools : undefined,
        tool_choice: tools.length > 0 ? "auto" : undefined,
        temperature: 0.1,
        max_tokens: 1024,
      }),
    });

    if (response.ok) break;
    lastErrorText = await response.text().catch(() => "Unknown provider error");

    if (response.status === 429 && attempt < maxAttempts) {
      const waitMs = parseRetryDelayMs(lastErrorText, response.headers.get("retry-after"));
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }

    if (
      response.status === 400 &&
      lastErrorText.includes("tool_use_failed") &&
      attempt < maxAttempts
    ) {
      await new Promise((r) => setTimeout(r, 600));
      continue;
    }

    throw new Error(
      `LLM provider ${active.provider} (${active.model}) returned HTTP ${response.status}: ${lastErrorText.slice(0, 300)}`,
    );
  }

  if (!response || !response.ok) {
    throw new Error(
      `LLM provider ${active.provider} (${active.model}) failed after retries: ${lastErrorText.slice(0, 300)}`,
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: LlmMessage }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
  };

  const msg = data.choices?.[0]?.message;
  if (!msg) {
    throw new Error(`LLM provider ${active.provider} returned an empty response.`);
  }

  return {
    message: {
      role: "assistant",
      content: msg.content ?? "",
      ...(msg.tool_calls && msg.tool_calls.length > 0
        ? { tool_calls: msg.tool_calls }
        : {}),
    },
    provider: active.provider,
    model: active.model,
    usage: {
      promptTokens: data.usage?.prompt_tokens ?? 0,
      completionTokens: data.usage?.completion_tokens ?? 0,
      totalTokens: data.usage?.total_tokens ?? 0,
    },
  };
}
