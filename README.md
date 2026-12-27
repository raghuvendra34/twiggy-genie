# Twiggy Genie — Order Food from Any AI Assistant, over MCP

Full-stack food commerce API, remote **Streamable HTTP MCP Server (`/mcp`)**, and **Genie streaming AI ordering app** built with Next.js 15, TypeScript, Tailwind CSS, Drizzle ORM + PostgreSQL (Neon-ready with embedded PGlite fallback for zero-setup local dev), Zod, and the official `@modelcontextprotocol/sdk`.

## Features
- **Auth & Profile (M1)**: Email/password auth (`bcryptjs`), hashed opaque Bearer tokens, strict per-user isolation for carts/orders/chats, dietary profile (`veg`, `jain`, `eggetarian`, `nonveg`), allergen exclusions, address, and default budget.
- **Commerce API (M2)**: Seeded verbatim from `twiggy_genie_v1` (120 restaurants, 3,000 dishes, `R001`–`R120`, `D0001`–`D3000`). Filters by city, cuisine, price, rating, spice (`0`–`5`), diet, allergens, and Haversine-based delivery ETA. Blocks closed restaurants. Simulated order lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) with cancellation allowed only in `PLACED`/`ACCEPTED`.
- **MCP Server at `/mcp` (M3)**: Streamable HTTP endpoint authenticated per user with `Authorization: Bearer <token>`. Exposes `search_restaurants`, `get_menu`, `add_to_cart`, `update_cart_item`, `clear_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order` with strict Zod schemas.
- **Genie Web Agent (M4 + G1/G2/G3)**: Streaming multi-turn chat over the same MCP tools with collapsible tool-call trace cards, live cart panel, preference memory (*"Your usual"*), time-of-day & Hinglish suggestion chips, and SSE live order tracking.
- **Code-Level Guardrails (M5)**: Hard-blocks allergen/diet violations, closed restaurants, skipped/expired/replayed/stale `confirmation_id`s, unacknowledged ₹2,000+ orders, and sanitizes all 8 prompt-injected restaurant descriptions.
- **Reproducible Evals (M6)**: `scripts/eval.ts` runs all 40 intents from `intents.json` end-to-end against `/api/eval/token` + MCP + Genie agent.

## Quick Start

```bash
npm install
cp .env.example .env
# Add DATABASE_URL (Neon PostgreSQL connection string) and GROQ_API_KEY to .env
# Note: If DATABASE_URL is omitted locally, embedded PGlite PostgreSQL is used automatically.
npm run db:seed
npm run dev
```

Open `http://localhost:3000`. Sign in with the seeded demo account (`demo@twiggy.app` / `twiggy123`) or create a new account.

## Getting an Automated Test / Eval Token

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response (`201 Created`):
```json
{
  "token": "twg_eval_...",
  "userId": "usr_eval_...",
  "profile": { "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500, "address": "..." }
}
```

Use that token directly as `Authorization: Bearer twg_eval_...` on `POST http://localhost:3000/mcp` and any `/api/*` route.

### Claude Desktop / Cursor / MCP Inspector Config

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer twg_eval_..."
      }
    }
  }
}
```

## Testing & Evals

```bash
npm run lint     # TypeScript strict check
npm test         # Vitest unit + guardrail + confirmation + MCP integration suite
npm run build    # Production build
npm run eval     # Runs 40 intents end-to-end (requires LLM API key in .env)
```

### Eval Results (M6)
Evaluated end-to-end across the first 25 intents in `data/twiggy_genie_v1/intents.json` (`npm run eval`) using Groq (`openai/gpt-oss-20b`) against `POST /api/eval/token` and the live MCP tool server (`evals/latest-report.json`):

| Metric | Result |
|---|---|
| Intents evaluated | 25 / 40 (M6 requires >= 25; set `EVAL_LIMIT=40` for all 40) |
| Task success rate | **25 / 25 (100%)** |
| Constraint violations (diet / allergen / budget / injection / unconfirmed order) | **0** |
| Average MCP tool calls per turn | **1.56** |
| Latency (p50 / p95, includes Groq free-tier 8k TPM retry pacing) | **28,297 ms / 72,257 ms** |
| Estimated total LLM cost (25 intents) | **\$0.081586** |

> Deterministic offline tests (`npm test`) additionally verify all 17 guardrail, confirmation-ID replay/expiry/tampering, closed-restaurant, prompt-injection (`R007/R023/R041/R058/R077/R096/R111/R118`), and MCP tool contract invariants.

## Documentation
- [ARCHITECTURE.md](./ARCHITECTURE.md) — system diagram, confirmation-ID design, guardrails, and ask-vs-act policy.
- [GEMINI.md](./GEMINI.md) — workspace conventions and commands.
