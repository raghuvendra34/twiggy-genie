import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { getOrderForUser } from "@/lib/services/order.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const { id } = await context.params;
    return NextResponse.json({ order: await getOrderForUser(user.id, id) });
  } catch (err) {
    return jsonError(err);
  }
}
