import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { getSuggestionsForUser } from "@/lib/services/preference.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    return NextResponse.json(await getSuggestionsForUser(user));
  } catch (err) {
    return jsonError(err);
  }
}
