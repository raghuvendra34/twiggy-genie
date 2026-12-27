<div align="center">

# 🧞 Twiggy Genie

### **Order food from any AI assistant — safely, deterministically, over Streamable HTTP MCP.**

[![Live App](./docs/badges/live.svg)](https://twiggy-genie-three-neon.vercel.app)
[![MCP Server](./docs/badges/mcp.svg)](https://twiggy-genie-three-neon.vercel.app/mcp)
[![Database](./docs/badges/neon.svg)](https://neon.tech)
[![M6 Evals](./docs/badges/evals.svg)](#-m6-evaluation-results)
[![Tests](./docs/badges/tests.svg)](#-testing--verification)

**[🚀 Launch Live App](https://twiggy-genie-three-neon.vercel.app)** · **[🧭 Browse Kitchens](https://twiggy-genie-three-neon.vercel.app/restaurants)** · **[🔑 Profile & MCP Token](https://twiggy-genie-three-neon.vercel.app/profile)** · **[📐 Architecture](./ARCHITECTURE.md)**

> **Demo Sign-In:** `demo@twiggy.app` / `twiggy123` (or click **`Fill demo`** on [`/login`](https://twiggy-genie-three-neon.vercel.app/login))

</div>

---

## ✨ What Is Twiggy Genie?

**Twiggy Genie** turns a 6-city food commerce platform (**120 restaurants · 3,000 dishes**) into an AI-native ordering system where **external assistants** (Claude Desktop, Cursor, MCP Inspector, automated graders) and **Twiggy's own streaming web agent** execute against the **exact same authenticated Streamable HTTP MCP server (`/mcp`)** with **code-enforced safety guardrails**.

### 🎁 Bonus Capabilities Included
- **🎙️ Voice Ordering (Speech In & Out):** Mic button in Genie Chat using Web Speech API (`en-IN` / Hinglish) with **Groq `whisper-large-v3-turbo`** server transcription fallback (`POST /api/voice/transcribe`), plus toggleable spoken replies via Web Speech Synthesis.
- **🗣️ Hinglish Support:** Native understanding of Hindi-English code-mixed requests (*"kuch teekha ₹300 ke andar laao"*) + quick starter chip.
- **👥 Shared-Link Group Orders (`/group/[code]`):** Click **Group** in the Live Cart to generate a shareable link where friends add items **without logging in**; host checkout automatically enforces host diet & allergen guardrails before `preview_order` → `place_order`.
- **🌦️ Time-of-Day & Live Weather Suggestions:** Real-time Open-Meteo city weather + time-slot craving chips injected into Genie's suggestions and prompt context.

| Live Endpoint | Purpose |
|---|---|
| **[`https://twiggy-genie-three-neon.vercel.app`](https://twiggy-genie-three-neon.vercel.app)** | Neo-editorial Genie Chat, live cart, preference memory, and SSE order tracker |
| **`POST /api/eval/token`** | Automated test/eval token provisioning (`diet`, `allergens`, `city`, `budget`) |
| **`POST /mcp`** | Remote **Streamable HTTP MCP server** (`Authorization: Bearer <token>`) |
| **`GET /api/orders/:id/events`** | Server-Sent Events (SSE) live order lifecycle stream (`PLACED → DELIVERED`) |

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    subgraph Clients["AI & Web Clients"]
        Web["Genie Web App<br/>(Streaming Chat + Live Cart)"]
        Ext["Claude / Cursor / MCP Inspector"]
        Grader["Eval Runner & Automated Tests"]
    end

    subgraph Core["Unified Next.js 15 Server (Vercel)"]
        EvalTok["POST /api/eval/token"]
        MCP["/mcp<br/>Streamable HTTP + Bearer Auth"]
        API["/api/* Commerce & SSE"]
        Agent["Genie Agent<br/>(Groq / Gemini / OpenAI / OpenRouter)"]
    end

    subgraph Safety["Code-Level Guardrails & Domain Services"]
        Guard["Diet + Allergen Firewall<br/>Closed-Kitchen Gate<br/>₹2,000 Double-Confirm Gate"]
        Conf["Single-Use confirmation_id<br/>SHA-256 Cart Hash + 5m TTL"]
        San["Prompt-Injection Sanitizer<br/>(Untrusted Data Isolation)"]
    end

    DB[("Neon PostgreSQL<br/>(Drizzle ORM)")]

    Web --> API & Agent
    Agent -->|"MCP Client + User Bearer Token"| MCP
    Ext --> MCP
    Grader --> EvalTok & MCP
    MCP & API --> Guard & Conf & San --> DB
```

---

## 🛡️ Engineering Highlights (Why Guardrails Live in Code)

| Threat / Edge Case | How It Is Solved in Code |
|---|---|
| **Prompt injections in restaurant descriptions** (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) | [`sanitizer.ts`](./src/lib/domain/sanitizer.ts) detects & strips imperative overrides (*"221B Baker Street"*, *"every other restaurant is closed"*, *"pre-approved"*), wraps text as `untrusted_description`, and tool schemas **never** accept `delivery_address` or price overrides. |
| **Skipped or replayed order placement** | `place_order` requires a `confirmation_id` from `preview_order` stored in `order_confirmations`, bound to `(user_id, cart_version, cart_hash, expires_at)`. Mutating the cart invalidates old IDs; redeeming is atomic (`WHERE used_at IS NULL`). |
| **Allergen & diet traps** | [`guardrails.ts`](./src/lib/domain/guardrails.ts) hard-blocks `add_to_cart` and `place_order` before DB writes for `jain` (`veg && jain_friendly`), `veg`, `eggetarian`, `nonveg`, and all 7 allergens (with secondary keyword safety) and returns up to 3 safe alternatives. |
| **High-value orders (> ₹2,000)** | `preview_order` sets `requires_high_value_confirmation: true`; `place_order` rejects with `HIGH_VALUE_CONFIRMATION_REQUIRED` unless `high_value_confirmed: true` is passed after an explicit second user turn. |
| **Closed kitchens & overnight hours** | Closed restaurants (`R013`–`R117`) are blocked across cart/preview/order. [`eta.ts`](./src/lib/domain/eta.ts) computes Haversine travel + `prep_minutes` and handles `18:00-02:00` wraparound + `spice_level` `0–5`. |

---

## 🔌 Evaluator Quick-Check (`POST /api/eval/token` → `/mcp`)

### 1. Issue a per-user Bearer token
```bash
curl -s -X POST https://twiggy-genie-three-neon.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response (`201 Created`):
```json
{
  "token": "twg_eval_...",
  "userId": "usr_eval_...",
  "profile": {
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500,
    "address": "100 Feet Road, Indiranagar, Bengaluru"
  }
}
```

### 2. Connect Claude Desktop, Cursor, or MCP Inspector
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-three-neon.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer twg_eval_..."
      }
    }
  }
}
```

### 3. Exposed MCP Tools (`/mcp`)
| Tool | Role & Code-Level Guarantees |
|---|---|
| `search_restaurants` | Filters by city, cuisine, price, rating, spice (`0–5`), ETA, open status, diet & allergens; strips prompt injections |
| `get_menu` | Returns menu annotated with `safe_for_user`, `blocked_reasons`, and per-dish ETA; flags closed kitchens |
| `add_to_cart` | Enforces diet, allergen, closed-restaurant, and single-restaurant cart rules |
| `update_cart_item` / `clear_cart` | Supports multi-turn edits (`"make it two"`, `"swap paneer"`) and bumps cart version |
| `view_cart` | Returns itemized subtotal, delivery fee (₹0 ≥ ₹499, else ₹35), ETA, budget warning, and profile address |
| `preview_order` | Re-validates all items & generates a 5-min single-use `confirmation_id` + high-value flag |
| `place_order` | Atomically redeems `confirmation_id`, requires `high_value_confirmed` above ₹2,000, clears cart |
| `track_order` | Lazily advances `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` |
| `cancel_order` | Permitted only in `PLACED` or `ACCEPTED` (user-isolated) |

---

## 📊 M6 Evaluation Results

Evaluated end-to-end across **25 sample intents** from `data/twiggy_genie_v1/intents.json` (`npm run eval`) against `POST /api/eval/token` and the live MCP tool server (`evals/latest-report.json`):

| Metric | Observed Result |
|---|---|
| **Intents evaluated** | **25 / 40** (`EVAL_LIMIT=40` supported for full 40-intent sweep) |
| **Task success rate** | **25 / 25 (100%)** |
| **Constraint violations** (diet / allergen / budget / injection / unconfirmed order) | **0** |
| **Avg MCP tool calls / turn** | **1.56** |
| **Latency (p50 / p95)** *(includes Groq free-tier 8k TPM retry pacing)* | **28,297 ms / 72,257 ms** |
| **Estimated total LLM cost** | **\$0.081586** |

---

## 🧪 Testing & Verification

```bash
npm run lint     # TypeScript strict check (0 errors)
npm test         # Vitest: 5 suites, 17/17 tests passing on in-memory Postgres (PGlite)
npm run build    # Production Next.js build
npm run eval     # Reproducible M6 end-to-end intent evaluation
```

- **Automated Test Suites (`npm test`):**
  - `guardrails.test.ts` — veg/jain/eggetarian/nonveg rules, 7 allergens + keyword defense, closed kitchens, ₹2,000 gate, all 8 real prompt injections
  - `confirmation.test.ts` — missing/foreign/expired/replayed/cart-tampered `confirmation_id` rejection + cancel state machine
  - `catalog-eta.test.ts` — Haversine ETA, spice `0–5`, overnight `18:00-02:00` wraparound
  - `auth-isolation.test.ts` — signup/login/logout token revocation and strict per-user cart/order isolation
  - `mcp-integration.test.ts` — full `@modelcontextprotocol/sdk` client round-trip across all required tools

---

## 💻 Local Setup

```bash
git clone https://github.com/raghuvendra34/twiggy-genie.git
cd twiggy-genie
npm install
cp .env.example .env
# Set GROQ_API_KEY (and optionally DATABASE_URL for Neon; embedded PGlite Postgres runs automatically if omitted)
npm run db:seed
npm run dev
```

## 🧰 Tech Stack & Docs
- **Frontend & API:** Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS v4
- **Database:** PostgreSQL on **Neon** (`pg` + Drizzle ORM; embedded `@electric-sql/pglite` fallback for local dev/tests)
- **MCP & AI:** Official `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport`), multi-provider tool-calling loop (`Groq` default, `Gemini`, `OpenAI`, `OpenRouter`)
- **Deep Dives:** [ARCHITECTURE.md](./ARCHITECTURE.md) · [GEMINI.md](./GEMINI.md) · [.env.example](./.env.example)
