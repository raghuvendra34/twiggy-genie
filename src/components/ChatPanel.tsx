"use client";

import { useEffect, useRef, useState } from "react";
import {
  CloudSun,
  Loader2,
  Mic,
  MicOff,
  PlusCircle,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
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

interface WeatherSummary {
  city: string;
  temperatureC: number;
  condition: string;
  summary: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .replace(/₹\s*/g, "rupees ")
    .replace(/[#|*_~>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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
  const [weather, setWeather] = useState<WeatherSummary | null>(null);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  useEffect(() => {
    apiFetch<{ slot: string; weather?: WeatherSummary; chips: SuggestionChip[] }>(
      "/api/suggestions",
    )
      .then((res) => {
        setSlot(res.slot);
        setChips(res.chips);
        if (res.weather) setWeather(res.weather);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, liveTools, streaming]);

  function speakText(raw: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const cleaned = cleanTextForSpeech(raw);
    if (!cleaned) return;
    const utterance = new SpeechSynthesisUtterance(cleaned.slice(0, 500));
    utterance.lang = "en-IN";
    utterance.rate = 1.02;
    window.speechSynthesis.speak(utterance);
  }

  async function toggleVoiceInput() {
    setVoiceError(null);
    if (listening) {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
        mediaRecorderRef.current.stop();
      }
      setListening(false);
      return;
    }

    const SpeechCtor =
      typeof window !== "undefined"
        ? ((window as unknown as Record<string, unknown>).SpeechRecognition ??
            (window as unknown as Record<string, unknown>).webkitSpeechRecognition)
        : undefined;

    if (typeof SpeechCtor === "function") {
      try {
        const rec = new (SpeechCtor as new () => BrowserSpeechRecognition)();
        rec.lang = "en-IN";
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        let lastTranscript = "";
        rec.onresult = (ev) => {
          const text = Array.from(ev.results)
            .map((r) => r[0]?.transcript ?? "")
            .join(" ")
            .trim();
          lastTranscript = text;
          setInput(text);
        };
        rec.onerror = (ev) => {
          setListening(false);
          if (ev.error && ev.error !== "aborted") {
            setVoiceError(`Mic error: ${ev.error}`);
          }
        };
        rec.onend = () => {
          setListening(false);
          if (lastTranscript.trim()) {
            void sendMessage(lastTranscript);
          }
        };
        recognitionRef.current = rec;
        setListening(true);
        rec.start();
        return;
      } catch {
        // Fall through to MediaRecorder + Groq Whisper
      }
    }

    // Fallback: record audio and transcribe via Groq whisper-large-v3-turbo
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setVoiceError("Voice input is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (blob.size === 0) return;
        setTranscribing(true);
        try {
          const form = new FormData();
          form.append("audio", blob, "voice.webm");
          const resp = await fetch("/api/voice/transcribe", {
            method: "POST",
            credentials: "include",
            body: form,
          });
          const data = (await resp.json()) as { text?: string; error?: string };
          if (!resp.ok) throw new Error(data.error ?? "Transcription failed");
          if (data.text) {
            setInput(data.text);
            void sendMessage(data.text);
          }
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : "Voice transcription failed.");
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      setListening(true);
      recorder.start();
    } catch {
      setVoiceError("Microphone permission denied or unavailable.");
      setListening(false);
    }
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    setInput("");
    setVoiceError(null);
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
    let assembledReply = "";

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
            assembledReply += ev.delta;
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
            assembledReply = `⚠️ ${ev.message}`;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: assembledReply }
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

      if (voiceReplyEnabled && assembledReply) {
        speakText(assembledReply);
      }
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
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  return (
    <section className="editorial-card flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--ink)] bg-[var(--surface-tan)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center border border-[var(--ink)] bg-[var(--mustard)] text-[var(--ink)]">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h1 className="font-editorial text-lg font-bold leading-none text-[var(--ink)]">
              Twiggy Genie
            </h1>
            <p className="mt-0.5 font-mono-ui text-[10px] font-semibold uppercase tracking-wide text-zinc-600">
              Voice + Streaming MCP Agent
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {weather && (
            <span className="hidden items-center gap-1 border border-[var(--ink)] bg-white px-2 py-1 font-mono-ui text-[10px] font-bold sm:inline-flex">
              <CloudSun className="h-3.5 w-3.5 text-[var(--brand)]" />
              {weather.summary}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              const next = !voiceReplyEnabled;
              setVoiceReplyEnabled(next);
              if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
              }
            }}
            className={`flex items-center gap-1 border border-[var(--ink)] px-2.5 py-1 text-[11px] font-bold transition ${
              voiceReplyEnabled ? "bg-[var(--mint)]" : "bg-white hover:bg-[var(--bg)]"
            }`}
            title="Toggle spoken voice replies"
          >
            {voiceReplyEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {voiceReplyEnabled ? "Voice On" : "Voice Off"}
            </span>
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={startNewChat}
              className="flex items-center gap-1 border border-[var(--ink)] bg-white px-2.5 py-1 text-xs font-bold text-[var(--ink)] hover:bg-[var(--mustard)]"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              New
            </button>
          )}
        </div>
      </div>

      <div className="twiggy-scroll flex-1 space-y-4 overflow-y-auto bg-white p-4 sm:p-5">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-6 text-center">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="border border-[var(--ink)] bg-[var(--mustard)] px-2.5 py-0.5 font-mono-ui text-[10px] font-bold uppercase tracking-wider">
                {slot}
              </span>
              {weather && (
                <span className="border border-[var(--ink)] bg-[var(--mint)] px-2.5 py-0.5 font-mono-ui text-[10px] font-bold uppercase">
                  {weather.summary}
                </span>
              )}
            </div>
            <h2 className="font-editorial mt-3 text-3xl font-semibold tracking-tight text-[var(--ink)]">
              What are you craving today?
            </h2>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--ink-muted)]">
              Type, tap the mic to speak in English or Hinglish, or pick a live suggestion below.
              Every request runs through <code className="border border-zinc-300 bg-[var(--bg)] px-1 font-mono-ui">/mcp</code> guardrails.
            </p>
            <div className="mt-5 flex max-w-xl flex-wrap justify-center gap-2">
              {chips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => sendMessage(chip.prompt)}
                  className={`editorial-btn px-3.5 py-2 text-xs font-bold text-[var(--ink)] hover:bg-[var(--mustard)] ${
                    chip.kind === "weather" ? "bg-[#eefcf2]" : "bg-[var(--bg)]"
                  }`}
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

              {msg.role === "assistant" && msg.content && !streaming && (
                <button
                  type="button"
                  onClick={() => speakText(msg.content)}
                  className="flex items-center gap-1 border border-zinc-300 bg-white px-2 py-0.5 font-mono-ui text-[10px] font-bold text-zinc-600 hover:border-[var(--ink)] hover:text-[var(--ink)]"
                >
                  <Volume2 className="h-3 w-3" />
                  Read aloud
                </button>
              )}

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
        {voiceError && (
          <div className="mb-2 border border-[var(--ink)] bg-[var(--rose-soft)] px-2.5 py-1 text-[11px] font-bold text-rose-900">
            {voiceError}
          </div>
        )}
        <div className="flex items-center gap-2 border-2 border-[var(--ink)] bg-white px-3 py-1.5 shadow-[2px_2px_0_#141414]">
          <button
            type="button"
            disabled={streaming || transcribing}
            onClick={() => void toggleVoiceInput()}
            className={`flex h-8 w-8 shrink-0 items-center justify-center border border-[var(--ink)] transition ${
              listening
                ? "animate-pulse bg-rose-500 text-white"
                : "bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--mustard)]"
            } disabled:opacity-40`}
            aria-label={listening ? "Stop voice input" : "Start voice ordering"}
            title={listening ? "Click to stop listening" : "Speak your order (English / Hinglish)"}
          >
            {transcribing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : listening ? (
              <MicOff className="h-4 w-4" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              listening
                ? "Listening... speak your order"
                : "Type or click Mic: 'spicy veg under ₹300, no peanuts' or 'make it two'"
            }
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
