import { NextResponse } from "next/server";
import { LoginSchema } from "@/lib/domain/schemas";
import { jsonError, parseJsonBody } from "@/lib/http";
import { SESSION_COOKIE_NAME, loginUser } from "@/lib/services/auth.service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const input = LoginSchema.parse(await parseJsonBody(request));
    const { user, token } = await loginUser(input.email, input.password);
    const response = NextResponse.json({ user, token });
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
    return response;
  } catch (err) {
    return jsonError(err);
  }
}
