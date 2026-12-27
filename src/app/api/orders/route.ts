import { NextResponse } from "next/server";
import { PlaceOrderSchema } from "@/lib/domain/schemas";
import { jsonError, parseJsonBody } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { listOrdersForUser, placeOrder } from "@/lib/services/order.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    return NextResponse.json({ orders: await listOrdersForUser(user.id) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const input = PlaceOrderSchema.parse(await parseJsonBody(request));
    return NextResponse.json({ order: await placeOrder(user, input) }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
