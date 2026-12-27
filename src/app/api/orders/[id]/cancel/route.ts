import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, parseJsonBody } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { cancelOrderForUser } from "@/lib/services/order.service";

export const runtime = "nodejs";

const ReasonSchema = z.object({
  reason: z.string().trim().max(240).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const { id } = await context.params;
    const { reason } = ReasonSchema.parse(await parseJsonBody(request));
    return NextResponse.json({ order: await cancelOrderForUser(user.id, id, reason) });
  } catch (err) {
    return jsonError(err);
  }
}
