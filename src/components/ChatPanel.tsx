"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, PlusCircle, Send, Sparkles } from "lucide-react";
import { type ToolTraceEntry } from "@/lib/domain/types";
import { apiFetch } from "@/lib/client-api";
import { ToolTraceCard } from "./ToolTraceCard";
import { OrderTracker } from "./OrderTracker";

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTrace: ToolTraceEntry[];
  orderId?: string;
}

interface SuggestionChip {
  label: string;
  prompt: string;
  kind: string;
}

function renderFormattedText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[var(--ink)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="border border-zinc-300 bg-white px-1 py-0.5 font-mono-ui text-xs"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function ChatPanel({
  onCartMutated,
  onOrderCreated,
}: {
  onCartMutated: () => void;
  onOrderCreated: (orderId: string) => void;
}) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [liveTools, setLiveTools] = useState<ToolTraceEntry[]>([]);
  const [chips, setChips] = useState<SuggestionChip[]>([]);
  const [slot, setSlot] = useState("Suggestions");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    apiFetch<{ slot: string; chips: SuggestionChip[] }>("/api/suggestions")
      .then((res) => {
        setSlot(res.slot);
        setChips(res.chips);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, liveTools, streaming]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    setInput("");
    setStreaming(true);
    setLiveTools([]);

    const userMsg: ChatMessageItem = {
      id: `u_${Date.now()}`,
      role: "user",
      content: trimmed,
      toolTrace: [],
    };
    const assistantId = `a_${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: "assistant", content: "", toolTrace: [] },
    ]);

    const collectedTrace: ToolTraceEntry[] = [];
    let createdOrderId: string | undefined;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          sessionId: sessionId ?? undefined,
          message: trimmed,
        }),
      });

      if (!response.ok || !response.body) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error ?? `HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as Record<string, unknown>;

          if (ev.type === "session" && typeof ev.sessionId === "string") {
            setSessionId(ev.sessionId);
          } else if (ev.type === "tool_result") {
            const entry = ev.entry as ToolTraceEntry;
            collectedTrace.push(entry);
            setLiveTools([...collectedTrace]);
          } else if (ev.type === "text_delta" && typeof ev.delta === "string") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + ev.delta }
                  : m,
              ),
            );
          } else if (ev.type === "cart_updated") {
            onCartMutated();
          } else if (ev.type === "order_created" && typeof ev.orderId === "string") {
            createdOrderId = ev.orderId;
            onOrderCreated(ev.orderId);
          } else if (ev.type === "error" && typeof ev.message === "string") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: `⚠️ ${ev.message}` }
                  : m,
              ),
            );
          }
        }
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, toolTrace: collectedTrace, orderId: createdOrderId }
            : m,
        ),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to reach Genie.";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: `⚠️ ${msg}` } : m,
        ),
      );
    } finally {
      setLiveTools([]);
      setStreaming(false);
    }
  }

  function startNewChat() {
    setSessionId(null);
    setMessages([]);
    setLiveTools([]);
  }

  return (
    <section className="editorial-card flex h-full flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b-2 border-[var(--ink)] bg-[var(--surface-tan)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center border border-[var(--ink)] bg-[var(--mustard)] text-[var(--ink)]">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h1 className="font-editorial text-lg font-bold leading-none text-[var(--ink)]">
              Twiggy Genie
            </h1>
            <p className="mt-0.5 font-mono-ui text-[10px] font-semibold uppercase tracking-wide text-zinc-600">
              Streaming MCP Agent · Guardrails Active
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={startNewChat}
            className="flex items-center gap-1 border border-[var(--ink)] bg-white px-2.5 py-1 text-xs font-bold text-[var(--ink)] hover:bg-[var(--mustard)]"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            New chat
          </button>
        )}
      </div>

      <div className="twiggy-scroll flex-1 space-y-4 overflow-y-auto bg-white p-4 sm:p-5">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-6 text-center">
            <span className="border border-[var(--ink)] bg-[var(--mustard)] px-2.5 py-0.5 font-mono-ui text-[10px] font-bold uppercase tracking-wider">
              {slot}
            </span>
            <h2 className="font-editorial mt-3 text-3xl font-semibold tracking-tight text-[var(--ink)]">
              What are you craving today?
            </h2>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--ink-muted)]">
              Genie filters every kitchen by your diet, allergens, ETA, and budget using the same
              Streamable HTTP <code className="border border-zinc-300 bg-[var(--bg)] px-1 font-mono-ui">/mcp</code>{" "}
              tools exposed to Claude & Cursor.
            </p>
            <div className="mt-6 flex max-w-xl flex-wrap justify-center gap-2">
              {chips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => sendMessage(chip.prompt)}
                  className="editorial-btn bg-[var(--bg)] px-3.5 py-2 text-xs font-bold text-[var(--ink)] hover:bg-[var(--mustard)]"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col gap-2 ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              {msg.role === "assistant" && msg.toolTrace.length > 0 && (
                <div className="w-full max-w-2xl space-y-1.5">
                  {msg.toolTrace.map((t) => (
                    <ToolTraceCard key={t.id} entry={t} />
                  ))}
                </div>
              )}

              <div
                className={`max-w-2xl whitespace-pre-wrap border-2 border-[var(--ink)] px-4 py-2.5 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-[var(--brand)] font-medium text-white shadow-[3px_3px_0_#141414]"
                    : "bg-[var(--bg)] text-[var(--ink)] shadow-[3px_3px_0_#141414]"
                }`}
              >
                {msg.role === "assistant"
                  ? msg.content
                    ? renderFormattedText(msg.content)
                    : streaming
                      ? "Thinking..."
                      : ""
                  : msg.content}
              </div>

              {msg.orderId && (
                <div className="w-full max-w-2xl">
                  <OrderTracker orderId={msg.orderId} compact />
                </div>
              )}
            </div>
          ))
        )}

        {streaming && liveTools.length > 0 && (
          <div className="w-full max-w-2xl space-y-1.5">
            {liveTools.map((t) => (
              <ToolTraceCard key={t.id} entry={t} />
            ))}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="border-t-2 border-[var(--ink)] bg-[var(--bg)] p-3"
      >
        <div className="flex items-center gap-2 border-2 border-[var(--ink)] bg-white px-3 py-1.5 shadow-[2px_2px_0_#141414]">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Try: 'order something spicy under ₹300, arrives in 30 mins' or 'make it two'"
            className="flex-1 bg-transparent py-1 text-sm text-[var(--ink)] placeholder:text-zinc-400 focus:outline-none"
            disabled={streaming}
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="editorial-btn flex h-8 w-8 items-center justify-center bg-[var(--brand)] text-white disabled:opacity-40"
            aria-label="Send message"
          >
            {streaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
