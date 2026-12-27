"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ShieldCheck, Sparkles, Terminal, UtensilsCrossed } from "lucide-react";
import { ALLERGENS, CITIES, DIETS } from "@/lib/domain/types";
import { apiFetch } from "@/lib/client-api";

const FEATURE_CARDS = [
  {
    badge: "M5 · Guardrails",
    badgeBg: "bg-[var(--mustard)]",
    title: "Allergen & Diet Firewall",
    desc: "Peanut, shellfish, Jain & veg constraints enforced in code before any dish hits your cart.",
    icon: ShieldCheck,
    accent: "bg-[#fff9e6]",
  },
  {
    badge: "M3 · /mcp",
    badgeBg: "bg-[var(--mint)]",
    title: "Confirmation-ID Lock",
    desc: "No order can ever execute without an unexpired, single-use confirmation_id from preview.",
    icon: Terminal,
    accent: "bg-[#eefcf2]",
  },
  {
    badge: "M2 · 6 Cities",
    badgeBg: "bg-[#ffd2c2]",
    title: "120 Kitchens · 3k Dishes",
    desc: "Live Haversine ETA, closed-kitchen protection, and prompt-injection sanitization.",
    icon: UtensilsCrossed,
    accent: "bg-[#fff3ee]",
  },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("demo@twiggy.app");
  const [password, setPassword] = useState("twiggy123");
  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<(typeof DIETS)[number]>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [defaultBudget, setDefaultBudget] = useState(500);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  function fillDemo() {
    setMode("login");
    setEmail("demo@twiggy.app");
    setPassword("twiggy123");
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        await apiFetch("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
      } else {
        await apiFetch("/api/auth/signup", {
          method: "POST",
          body: JSON.stringify({
            email,
            password,
            name,
            city,
            diet,
            allergens,
            defaultBudget: Number(defaultBudget),
          }),
        });
      }
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--ink)]">
      {/* Top Editorial Header */}
      <header className="border-b-2 border-[var(--ink)] bg-white px-5 py-3.5">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border-2 border-[var(--ink)] bg-[var(--brand)] text-white shadow-[2px_2px_0_#141414]">
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="font-editorial text-2xl font-bold tracking-tight">
              Twiggy Genie
            </span>
          </div>
          <div className="hidden items-center gap-3 text-xs font-semibold sm:flex">
            <span className="rounded-md border border-[var(--ink)] bg-[var(--mustard)] px-2.5 py-1 font-mono-ui">
              MCP STREAMABLE HTTP
            </span>
            <span className="text-zinc-600">Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune</span>
          </div>
        </div>
      </header>

      {/* Main Split Editorial Layout */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-8 px-5 py-8 lg:grid-cols-[minmax(0,1.25fr)_430px] lg:py-10">
        {/* Left Showcase Column */}
        <section className="space-y-6">
          <div className="relative overflow-hidden rounded-none border-2 border-[var(--ink)] bg-white p-6 shadow-[6px_6px_0_#141414] sm:p-8">
            {/* Canal Street Market inspired right edge color strips */}
            <div className="absolute inset-y-0 right-0 hidden w-4 flex-col sm:flex">
              <div className="flex-1 bg-[var(--brand)]" />
              <div className="flex-1 bg-[var(--mustard)]" />
              <div className="flex-1 bg-[#2563eb]" />
              <div className="flex-1 bg-emerald-500" />
            </div>

            <div className="inline-block border border-[var(--ink)] bg-[var(--mustard)] px-2.5 py-0.5 font-mono-ui text-[11px] font-bold uppercase tracking-wider">
              AI Food Commerce · Ready for Claude, Cursor & Chat
            </div>

            <h1 className="font-editorial mt-4 max-w-xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl">
              Order food from any AI assistant —{" "}
              <span className="underline decoration-[var(--brand)] decoration-4 underline-offset-[7px]">
                safely, every time.
              </span>
            </h1>

            <p className="mt-4 max-w-lg text-sm leading-relaxed text-[var(--ink-muted)]">
              Natural-language ordering backed by deterministic commerce APIs, per-user Bearer
              tokens, and strict code-level diet, allergen, and ₹2,000 confirmation guardrails.
            </p>

            {/* Deplace Maison style yellow ticker strip */}
            <div className="mt-6 overflow-hidden border-y-2 border-[var(--ink)] bg-[var(--mustard)] px-3 py-1.5 font-mono-ui text-[11px] font-bold uppercase tracking-wider">
              NO PEANUTS · JAIN & VEG VERIFIED · CLOSED-KITCHEN GUARD · PROMPT-INJECTION IMMUNE
            </div>
          </div>

          {/* Frontend Practice style 3-card grid */}
          <div className="grid gap-4 sm:grid-cols-3">
            {FEATURE_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="editorial-card-sm relative flex flex-col justify-between overflow-hidden"
                >
                  <div className={`p-4 ${card.accent}`}>
                    <span
                      className={`inline-block border border-[var(--ink)] px-2 py-0.5 font-mono-ui text-[10px] font-bold ${card.badgeBg}`}
                    >
                      {card.badge}
                    </span>
                    <div className="mt-3 flex h-8 w-8 items-center justify-center rounded-md border border-[var(--ink)] bg-white">
                      <Icon className="h-4 w-4 text-[var(--ink)]" />
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-zinc-700">{card.desc}</p>
                  </div>
                  <div className="border-t-2 border-[var(--ink)] bg-[var(--surface-tan)] px-4 py-2.5">
                    <div className="font-editorial text-sm font-bold underline decoration-1 underline-offset-2">
                      {card.title}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right Auth Card */}
        <section className="editorial-card overflow-hidden">
          <div className="flex items-center justify-between border-b-2 border-[var(--ink)] bg-[var(--surface-tan)] px-5 py-3.5">
            <div>
              <h2 className="font-editorial text-xl font-bold">
                {mode === "login" ? "Welcome back" : "Create your profile"}
              </h2>
              <p className="text-[11px] text-[var(--ink-muted)]">
                {mode === "login"
                  ? "Sign in to chat with Genie & manage MCP tokens"
                  : "Set your diet, allergens & delivery city once"}
              </p>
            </div>
            <span className="border border-[var(--ink)] bg-[var(--mustard)] px-2 py-0.5 font-mono-ui text-[10px] font-bold">
              {mode === "login" ? "SIGN IN" : "NEW"}
            </span>
          </div>

          <div className="p-5 sm:p-6">
            <div className="mb-5 grid grid-cols-2 border-2 border-[var(--ink)] bg-[var(--surface-muted)] p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  if (!email) setEmail("demo@twiggy.app");
                  if (!password) setPassword("twiggy123");
                  setError(null);
                }}
                className={`py-2 transition ${
                  mode === "login"
                    ? "bg-[var(--ink)] text-white"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setEmail("");
                  setPassword("");
                  setError(null);
                }}
                className={`py-2 transition ${
                  mode === "signup"
                    ? "bg-[var(--ink)] text-white"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "signup" && (
                <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
                  Full name
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Priya Nair"
                    className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal focus:bg-white focus:outline-none"
                  />
                </label>
              )}

              <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
                Email
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal focus:bg-white focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
                Password
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal focus:bg-white focus:outline-none"
                />
              </label>

              {mode === "signup" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
                      City
                      <select
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-2.5 py-2 text-sm font-normal focus:bg-white focus:outline-none"
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
                      Diet
                      <select
                        value={diet}
                        onChange={(e) => setDiet(e.target.value as (typeof DIETS)[number])}
                        className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-2.5 py-2 text-sm font-normal focus:bg-white focus:outline-none"
                      >
                        {DIETS.map((d) => (
                          <option key={d} value={d}>
                            {d.toUpperCase()}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1 text-xs font-bold uppercase tracking-wide text-zinc-700">
                    Default budget (₹)
                    <input
                      type="number"
                      min={50}
                      max={50000}
                      value={defaultBudget}
                      onChange={(e) => setDefaultBudget(Number(e.target.value))}
                      className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal focus:bg-white focus:outline-none"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <span className="text-xs font-bold uppercase tracking-wide text-zinc-700">
                      Allergens
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGENS.map((item) => {
                        const active = allergens.includes(item);
                        return (
                          <button
                            key={item}
                            type="button"
                            onClick={() => toggleAllergen(item)}
                            className={`border border-[var(--ink)] px-2.5 py-1 text-[11px] font-semibold transition ${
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
                </>
              )}

              {error && (
                <div className="border-2 border-[var(--ink)] bg-[var(--rose-soft)] px-3 py-2 text-xs font-semibold text-rose-900">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="editorial-btn flex w-full items-center justify-center gap-2 bg-[var(--brand)] py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                <span>
                  {busy
                    ? "Please wait..."
                    : mode === "login"
                      ? "Sign in to Twiggy Genie"
                      : "Create account & continue"}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {mode === "login" && (
              <div className="mt-4 flex items-center justify-between border-t border-dashed border-zinc-300 pt-3 text-[11px]">
                <span className="font-mono-ui text-zinc-600">
                  demo@twiggy.app / twiggy123
                </span>
                <button
                  type="button"
                  onClick={fillDemo}
                  className="border border-[var(--ink)] bg-[var(--surface-tan)] px-2 py-0.5 font-semibold hover:bg-[var(--mustard)]"
                >
                  Fill demo
                </button>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
