import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, parseJsonBody } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { createGroupOrder } from "@/lib/services/group.service";

export const runtime = "nodejs";

const CreateGroupSchema = z.object({
  restaurant_id: z.string().trim().optional(),
  title: z.string().trim().max(80).optional(),
  seed_from_cart: z.boolean().optional().default(true),
});

export async function POST(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const input = CreateGroupSchema.parse(await parseJsonBody(request));
    const group = await createGroupOrder(user, input);
    return NextResponse.json({ group }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
