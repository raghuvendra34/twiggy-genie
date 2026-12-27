import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { previewOrder } from "@/lib/services/order.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    return NextResponse.json({ preview: await previewOrder(user) });
  } catch (err) {
    return jsonError(err);
  }
}
