import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, parseJsonBody } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { importGroupOrderToHostCart } from "@/lib/services/group.service";

export const runtime = "nodejs";

const CheckoutSchema = z.object({
  skip_unsafe: z.boolean().optional().default(false),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const { code } = await context.params;
    const { skip_unsafe } = CheckoutSchema.parse(await parseJsonBody(request));
    const result = await importGroupOrderToHostCart(user, code, { skip_unsafe });
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
