import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  extractBearerToken,
  extractCookieToken,
  revokeToken,
} from "@/lib/services/auth.service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const token =
    extractBearerToken(request.headers) ??
    extractCookieToken(request.headers.get("cookie"));
  if (token) await revokeToken(token);

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
