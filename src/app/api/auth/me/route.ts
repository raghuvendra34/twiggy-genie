import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { issueToken, requireAuthFromHeaders } from "@/lib/services/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    return NextResponse.json({ user });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const mcpToken = await issueToken(user.id, "mcp");
    return NextResponse.json({ token: mcpToken }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
