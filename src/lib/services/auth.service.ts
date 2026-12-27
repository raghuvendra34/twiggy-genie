import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { authTokens, users } from "@/lib/db/schema";
import { AppError } from "@/lib/domain/errors";
import { normalizeAllergen } from "@/lib/domain/guardrails";
import {
  type Diet,
  type UserProfile,
  resolveCityCoords,
} from "@/lib/domain/types";

export const SESSION_COOKIE_NAME = "twiggy_session";
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function generateRawToken(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(24).toString("base64url")}`;
}

export function mapUserRow(row: typeof users.$inferSelect): UserProfile {
  let allergens: string[] = [];
  try {
    const parsed = JSON.parse(row.allergensJson) as unknown;
    if (Array.isArray(parsed)) {
      allergens = parsed.map((item) => normalizeAllergen(String(item)));
    }
  } catch {
    allergens = [];
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    isEval: row.isEval,
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    diet: row.diet as Diet,
    allergens: [...new Set(allergens)],
    defaultBudget: row.defaultBudget,
  };
}

export async function issueToken(
  userId: string,
  label: "session" | "mcp" | "eval" = "session",
): Promise<string> {
  const db = await getDb();
  const rawToken = generateRawToken(label === "eval" ? "twg_eval" : "twg");
  const now = Date.now();
  await db.insert(authTokens).values({
    id: `tok_${crypto.randomUUID()}`,
    userId,
    tokenHash: sha256(rawToken),
    label,
    expiresAt: now + TOKEN_TTL_MS,
    createdAt: now,
  });
  return rawToken;
}

export async function signupUser(input: {
  email: string;
  password: string;
  name: string;
  city: string;
  address?: string;
  diet: Diet;
  allergens: string[];
  defaultBudget: number;
}): Promise<{ user: UserProfile; token: string }> {
  const db = await getDb();
  const email = input.email.trim().toLowerCase();
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing) {
    throw new AppError("CONFLICT", "An account with this email already exists.", 409);
  }

  const coords = resolveCityCoords(input.city);
  const passwordHash = await bcrypt.hash(input.password, 10);
  const userId = `usr_${crypto.randomUUID()}`;
  const allergens = [...new Set(input.allergens.map(normalizeAllergen).filter(Boolean))];

  const [created] = await db
    .insert(users)
    .values({
      id: userId,
      email,
      passwordHash,
      name: input.name,
      isEval: false,
      city: input.city,
      address: input.address ?? coords.defaultAddress,
      lat: coords.lat,
      lng: coords.lng,
      diet: input.diet,
      allergensJson: JSON.stringify(allergens),
      defaultBudget: input.defaultBudget,
      createdAt: Date.now(),
    })
    .returning();

  const token = await issueToken(userId, "session");
  return { user: mapUserRow(created!), token };
}

export async function loginUser(
  email: string,
  password: string,
): Promise<{ user: UserProfile; token: string }> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);

  if (!row) {
    throw new AppError("UNAUTHORIZED", "Invalid email or password.", 401);
  }

  const ok = await bcrypt.compare(password, row.passwordHash);
  if (!ok) {
    throw new AppError("UNAUTHORIZED", "Invalid email or password.", 401);
  }

  const token = await issueToken(row.id, "session");
  return { user: mapUserRow(row), token };
}

export async function createEvalUserAndToken(input: {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
  name?: string;
  address?: string;
  lat?: number;
  lng?: number;
}): Promise<{ user: UserProfile; token: string }> {
  const db = await getDb();
  const userId = `usr_eval_${crypto.randomUUID().slice(0, 12)}`;
  const coords = resolveCityCoords(input.city);
  const allergens = [...new Set(input.allergens.map(normalizeAllergen).filter(Boolean))];

  const [created] = await db
    .insert(users)
    .values({
      id: userId,
      email: `${userId}@eval.twiggy.local`,
      passwordHash: sha256(crypto.randomBytes(24).toString("hex")),
      name: input.name ?? `Eval User (${input.diet})`,
      isEval: true,
      city: input.city,
      address: input.address ?? coords.defaultAddress,
      lat: input.lat ?? coords.lat,
      lng: input.lng ?? coords.lng,
      diet: input.diet,
      allergensJson: JSON.stringify(allergens),
      defaultBudget: input.budget,
      createdAt: Date.now(),
    })
    .returning();

  const token = await issueToken(userId, "eval");
  return { user: mapUserRow(created!), token };
}

export async function revokeToken(rawToken: string): Promise<void> {
  const db = await getDb();
  await db
    .update(authTokens)
    .set({ revokedAt: Date.now() })
    .where(eq(authTokens.tokenHash, sha256(rawToken)));
}

export async function authenticateToken(
  rawToken: string | null | undefined,
): Promise<UserProfile | null> {
  if (!rawToken) return null;
  const db = await getDb();
  const now = Date.now();
  const [row] = await db
    .select({
      user: users,
    })
    .from(authTokens)
    .innerJoin(users, eq(authTokens.userId, users.id))
    .where(
      and(
        eq(authTokens.tokenHash, sha256(rawToken)),
        isNull(authTokens.revokedAt),
        gt(authTokens.expiresAt, now),
      ),
    )
    .limit(1);

  return row ? mapUserRow(row.user) : null;
}

export function extractBearerToken(headers: Headers): string | null {
  const auth = headers.get("authorization") ?? headers.get("Authorization");
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match?.[1]?.trim() || null;
}

export function extractCookieToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === SESSION_COOKIE_NAME) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

export async function requireAuthFromHeaders(headers: Headers): Promise<{
  user: UserProfile;
  token: string;
}> {
  const token =
    extractBearerToken(headers) ?? extractCookieToken(headers.get("cookie"));
  const user = await authenticateToken(token);
  if (!user || !token) {
    throw new AppError(
      "UNAUTHORIZED",
      "Authentication required. Provide a valid Bearer token or sign in.",
      401,
    );
  }
  return { user, token };
}

export async function updateUserProfile(
  userId: string,
  patch: {
    name?: string;
    city?: string;
    address?: string;
    lat?: number;
    lng?: number;
    diet?: Diet;
    allergens?: string[];
    defaultBudget?: number;
  },
): Promise<UserProfile> {
  const db = await getDb();
  const [current] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!current) {
    throw new AppError("NOT_FOUND", "User not found.", 404);
  }

  const nextCity = patch.city ?? current.city;
  const cityChanged = patch.city && patch.city !== current.city;
  const fallbackCoords = resolveCityCoords(nextCity);

  const nextAllergens = patch.allergens
    ? [...new Set(patch.allergens.map(normalizeAllergen).filter(Boolean))]
    : undefined;

  const [updated] = await db
    .update(users)
    .set({
      name: patch.name ?? current.name,
      city: nextCity,
      address:
        patch.address ?? (cityChanged ? fallbackCoords.defaultAddress : current.address),
      lat: patch.lat ?? (cityChanged ? fallbackCoords.lat : current.lat),
      lng: patch.lng ?? (cityChanged ? fallbackCoords.lng : current.lng),
      diet: patch.diet ?? current.diet,
      allergensJson: nextAllergens ? JSON.stringify(nextAllergens) : current.allergensJson,
      defaultBudget: patch.defaultBudget ?? current.defaultBudget,
    })
    .where(eq(users.id, userId))
    .returning();

  return mapUserRow(updated!);
}
