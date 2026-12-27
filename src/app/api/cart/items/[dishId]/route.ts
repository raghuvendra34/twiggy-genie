import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, parseJsonBody } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { updateCartItemQuantity } from "@/lib/services/cart.service";

export const runtime = "nodejs";

const QtySchema = z.object({
  quantity: z.coerce.number().int().min(0).max(50),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ dishId: string }> },
) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const { dishId } = await context.params;
    const { quantity } = QtySchema.parse(await parseJsonBody(request));
    return NextResponse.json({ cart: await updateCartItemQuantity(user, dishId, quantity) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ dishId: string }> },
) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const { dishId } = await context.params;
    return NextResponse.json({ cart: await updateCartItemQuantity(user, dishId, 0) });
  } catch (err) {
    return jsonError(err);
  }
}
