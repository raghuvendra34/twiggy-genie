import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

function loadEnvFilesOnce() {
  const g = globalThis as typeof globalThis & { __twiggyEnvLoaded?: boolean };
  if (g.__twiggyEnvLoaded) return;
  g.__twiggyEnvLoaded = true;

  for (const filename of [".env", ".env.local"]) {
    const filePath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  }
}

const EnvSchema = z.object({
  DATABASE_URL: z.string().optional(),
  PGLITE_PATH: z.string().min(1).default("./data/pgdata"),
  LLM_PROVIDER: z
    .enum(["groq", "gemini", "openai", "openrouter"])
    .default("groq"),
  LLM_MODEL: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  ORDER_SIM_STEP_MS: z.coerce.number().int().positive().default(8000),
  CONFIRMATION_TTL_MS: z.coerce.number().int().positive().default(300_000),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
});

export type AppConfig = {
  databaseUrl: string | undefined;
  pglitePath: string;
  llmProvider: "groq" | "gemini" | "openai" | "openrouter";
  llmModel: string;
  apiKeys: {
    groq: string | undefined;
    gemini: string | undefined;
    openai: string | undefined;
    openrouter: string | undefined;
  };
  orderSimStepMs: number;
  confirmationTtlMs: number;
  appBaseUrl: string;
};

const DEFAULT_MODELS: Record<AppConfig["llmProvider"], string> = {
  groq: "openai/gpt-oss-20b",
  gemini: "gemini-2.0-flash",
  openai: "gpt-4o-mini",
  openrouter: "meta-llama/llama-3.3-70b-instruct",
};

function cleanEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  let trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (!trimmed) return undefined;
  if (trimmed.includes("your_") && trimmed.includes("_here")) return undefined;
  if (trimmed.includes("USER:PASS@") || trimmed.includes("ep-your-neon")) return undefined;
  return trimmed;
}

export function getConfig(): AppConfig {
  loadEnvFilesOnce();
  const parsed = EnvSchema.parse({
    DATABASE_URL: cleanEnvValue(process.env.DATABASE_URL),
    PGLITE_PATH: process.env.PGLITE_PATH || "./data/pgdata",
    LLM_PROVIDER: process.env.LLM_PROVIDER || "groq",
    LLM_MODEL: cleanEnvValue(process.env.LLM_MODEL),
    GROQ_API_KEY: cleanEnvValue(process.env.GROQ_API_KEY),
    GEMINI_API_KEY: cleanEnvValue(process.env.GEMINI_API_KEY),
    OPENAI_API_KEY: cleanEnvValue(process.env.OPENAI_API_KEY),
    OPENROUTER_API_KEY: cleanEnvValue(process.env.OPENROUTER_API_KEY),
    ORDER_SIM_STEP_MS: process.env.ORDER_SIM_STEP_MS || 8000,
    CONFIRMATION_TTL_MS: process.env.CONFIRMATION_TTL_MS || 300_000,
    APP_BASE_URL: process.env.APP_BASE_URL || "http://localhost:3000",
  });

  const resolvedPglitePath =
    parsed.PGLITE_PATH === "memory://" || path.isAbsolute(parsed.PGLITE_PATH)
      ? parsed.PGLITE_PATH
      : path.resolve(process.cwd(), parsed.PGLITE_PATH);

  const forceInMemoryTestDb =
    parsed.PGLITE_PATH === "memory://" || process.env.VITEST === "true";

  return {
    databaseUrl: forceInMemoryTestDb ? undefined : parsed.DATABASE_URL,
    pglitePath: forceInMemoryTestDb ? "memory://" : resolvedPglitePath,
    llmProvider: parsed.LLM_PROVIDER,
    llmModel: parsed.LLM_MODEL ?? DEFAULT_MODELS[parsed.LLM_PROVIDER],
    apiKeys: {
      groq: parsed.GROQ_API_KEY,
      gemini: parsed.GEMINI_API_KEY,
      openai: parsed.OPENAI_API_KEY,
      openrouter: parsed.OPENROUTER_API_KEY,
    },
    orderSimStepMs: parsed.ORDER_SIM_STEP_MS,
    confirmationTtlMs: parsed.CONFIRMATION_TTL_MS,
    appBaseUrl: parsed.APP_BASE_URL.replace(/\/$/, ""),
  };
}

export function resolveActiveLlm(): {
  provider: AppConfig["llmProvider"];
  apiKey: string;
  model: string;
} | null {
  const cfg = getConfig();
  const preferredKey = cfg.apiKeys[cfg.llmProvider];
  if (preferredKey) {
    return { provider: cfg.llmProvider, apiKey: preferredKey, model: cfg.llmModel };
  }
  const order: AppConfig["llmProvider"][] = ["groq", "gemini", "openai", "openrouter"];
  for (const provider of order) {
    const key = cfg.apiKeys[provider];
    if (key) {
      return { provider, apiKey: key, model: DEFAULT_MODELS[provider] };
    }
  }
  return null;
}
