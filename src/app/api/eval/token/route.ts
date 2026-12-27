import { NextResponse } from "next/server";
import { EvalTokenSchema } from "@/lib/domain/schemas";
import { jsonError, parseJsonBody } from "@/lib/http";
import { createEvalUserAndToken } from "@/lib/services/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const input = EvalTokenSchema.parse(raw);
    const { user, token } = await createEvalUserAndToken(input);

    return NextResponse.json(
      {
        token,
        userId: user.id,
        profile: {
          diet: user.diet,
          allergens: user.allergens,
          city: user.city,
          budget: user.defaultBudget,
          address: user.address,
          lat: user.lat,
          lng: user.lng,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return jsonError(err);
  }
}
