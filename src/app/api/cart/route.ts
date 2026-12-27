import { NextResponse } from "next/server";
import { AddToCartSchema } from "@/lib/domain/schemas";
import { jsonError, parseJsonBody } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { addToCart, clearCart, viewCart } from "@/lib/services/cart.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    return NextResponse.json({ cart: await viewCart(user) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const input = AddToCartSchema.parse(await parseJsonBody(request));
    return NextResponse.json({ cart: await addToCart(user, input) }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    return NextResponse.json({ cart: await clearCart(user) });
  } catch (err) {
    return jsonError(err);
  }
}
