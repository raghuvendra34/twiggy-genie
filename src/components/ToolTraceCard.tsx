"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, ShieldAlert, Wrench } from "lucide-react";
import { type ToolTraceEntry } from "@/lib/domain/types";

export function ToolTraceCard({ entry }: { entry: ToolTraceEntry }) {
  const [open, setOpen] = useState(false);

  const badgeClass =
    entry.status === "blocked"
      ? "bg-[var(--rose-soft)] text-rose-900"
      : entry.status === "error"
        ? "bg-[var(--mustard)] text-[var(--ink)]"
        : "bg-[var(--mint)] text-[var(--ink)]";

  return (
    <div className="overflow-hidden border-2 border-[var(--ink)] bg-white text-xs shadow-[2px_2px_0_#141414]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-[var(--bg)]"
      >
        <div className="flex min-w-0 items-center gap-2">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ink)]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--ink)]" />
          )}
          {entry.status === "blocked" ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" />
          ) : entry.status === "ok" ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
          ) : (
            <Wrench className="h-3.5 w-3.5 shrink-0 text-amber-700" />
          )}
          <span className="font-mono-ui font-bold text-[var(--ink)]">{entry.name}</span>
          <span className="truncate text-[var(--ink-muted)]">{entry.resultSummary}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {entry.guardrailCode && (
            <span className="border border-[var(--ink)] bg-[var(--rose-soft)] px-1.5 py-0.5 font-mono-ui text-[10px] font-bold text-rose-900">
              {entry.guardrailCode}
            </span>
          )}
          <span
            className={`border border-[var(--ink)] px-2 py-0.5 font-mono-ui text-[10px] font-bold ${badgeClass}`}
          >
            {entry.latencyMs}ms
          </span>
        </div>
      </button>

      {open && (
        <div className="space-y-2 border-t-2 border-[var(--ink)] bg-[var(--bg)] p-3 font-mono-ui text-[11px] text-zinc-800">
          <div>
            <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Arguments
            </div>
            <pre className="overflow-x-auto border border-[var(--ink)] bg-white p-2">
              {JSON.stringify(entry.args, null, 2)}
            </pre>
          </div>
          {entry.rawResult !== undefined && (
            <div>
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                MCP Response
              </div>
              <pre className="max-h-48 overflow-auto border border-[var(--ink)] bg-white p-2">
                {JSON.stringify(entry.rawResult, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
