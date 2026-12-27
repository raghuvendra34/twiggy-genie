"use client";

import { useState } from "react";
import { CheckCircle2, Copy, KeyRound } from "lucide-react";
import { ALLERGENS, CITIES, DIETS } from "@/lib/domain/types";
import { type ClientUser, apiFetch } from "@/lib/client-api";

export function ProfileForm({
  initialUser,
  onSaved,
}: {
  initialUser: ClientUser;
  onSaved: (user: ClientUser) => void;
}) {
  const [name, setName] = useState(initialUser.name);
  const [city, setCity] = useState(initialUser.city);
  const [address, setAddress] = useState(initialUser.address);
  const [diet, setDiet] = useState(initialUser.diet);
  const [allergens, setAllergens] = useState<string[]>(initialUser.allergens);
  const [defaultBudget, setDefaultBudget] = useState(initialUser.defaultBudget);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await apiFetch<{ profile: ClientUser }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name,
          city,
          address,
          diet,
          allergens,
          defaultBudget: Number(defaultBudget),
        }),
      });
      onSaved(res.profile);
      setSavedMsg("Profile updated. Guardrails now enforce these preferences.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateToken() {
    setError(null);
    try {
      const res = await apiFetch<{ token: string }>("/api/auth/me", {
        method: "POST",
      });
      setMcpToken(res.token);
      setCopied(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate token.");
    }
  }

  async function handleCopy() {
    if (!mcpToken) return;
    await navigator.clipboard.writeText(mcpToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b-2 border-[var(--ink)] bg-[var(--surface-tan)] px-6 py-4">
          <div>
            <h2 className="font-editorial text-xl font-bold text-[var(--ink)]">
              Dietary & Delivery Profile
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Every MCP tool and cart guardrail reads these settings directly from the database.
            </p>
          </div>
          <span className="border border-[var(--ink)] bg-[var(--mint)] px-2.5 py-0.5 font-mono-ui text-[10px] font-bold">
            CODE ENFORCED
          </span>
        </div>

        <div className="space-y-5 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
              Full name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal text-[var(--ink)] focus:bg-white focus:outline-none"
              />
            </label>
            <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
              City
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal text-[var(--ink)] focus:bg-white focus:outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
            Delivery address
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal text-[var(--ink)] focus:bg-white focus:outline-none"
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
              Dietary preference
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as ClientUser["diet"])}
                className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal text-[var(--ink)] focus:bg-white focus:outline-none"
              >
                {DIETS.map((d) => (
                  <option key={d} value={d}>
                    {d.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
              Default budget (₹)
              <input
                type="number"
                min={50}
                max={50000}
                value={defaultBudget}
                onChange={(e) => setDefaultBudget(Number(e.target.value))}
                className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal text-[var(--ink)] focus:bg-white focus:outline-none"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wide text-zinc-700">
              Allergens (hard-blocked in code)
            </div>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((item) => {
                const active = allergens.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleAllergen(item)}
                    className={`border border-[var(--ink)] px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-rose-500 text-white shadow-[2px_2px_0_#141414]"
                        : "bg-[var(--bg)] text-zinc-700 hover:bg-rose-50"
                    }`}
                  >
                    {item.replace("_", " ")}
                  </button>
                );
              })}
            </div>
          </div>

          {savedMsg && (
            <div className="flex items-center gap-2 border-2 border-[var(--ink)] bg-[var(--mint)] px-3 py-2 text-xs font-bold text-[var(--ink)]">
              <CheckCircle2 className="h-4 w-4" />
              {savedMsg}
            </div>
          )}
          {error && (
            <div className="border-2 border-[var(--ink)] bg-[var(--rose-soft)] px-3 py-2 text-xs font-bold text-rose-900">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="editorial-btn bg-[var(--brand)] px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </div>
      </form>

      <div className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b-2 border-[var(--ink)] bg-[var(--surface-tan)] px-6 py-3.5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--ink)]" />
            <h3 className="font-editorial text-lg font-bold text-[var(--ink)]">
              External MCP Bearer Token
            </h3>
          </div>
          <span className="border border-[var(--ink)] bg-[var(--mustard)] px-2 py-0.5 font-mono-ui text-[10px] font-bold">
            /mcp
          </span>
        </div>

        <div className="space-y-4 p-6">
          <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
            Connect Claude Desktop, Cursor, or MCP Inspector to{" "}
            <code className="border border-zinc-300 bg-[var(--bg)] px-1.5 py-0.5 font-mono-ui font-semibold text-[var(--ink)]">
              http://localhost:3000/mcp
            </code>{" "}
            using this token in the{" "}
            <code className="font-mono-ui font-semibold text-[var(--ink)]">
              Authorization: Bearer ...
            </code>{" "}
            header.
          </p>

          <button
            type="button"
            onClick={handleGenerateToken}
            className="editorial-btn bg-[var(--mustard)] px-4 py-2 text-xs font-bold text-[var(--ink)]"
          >
            Generate New MCP Token
          </button>

          {mcpToken && (
            <div className="space-y-2 border-2 border-[var(--ink)] bg-[#141414] p-4 text-xs text-zinc-100">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono-ui text-[var(--mustard)]">{mcpToken}</span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex shrink-0 items-center gap-1 border border-zinc-500 bg-zinc-800 px-2.5 py-1 text-[11px] font-bold hover:bg-zinc-700"
                >
                  <Copy className="h-3 w-3" />
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="overflow-x-auto border border-zinc-700 bg-black p-3 font-mono-ui text-[10px] text-zinc-200">
{`{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:3000/mcp",
      "headers": { "Authorization": "Bearer ${mcpToken}" }
    }
  }
}`}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
