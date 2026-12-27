import { NextResponse } from "next/server";
import { MenuFilterSchema } from "@/lib/domain/schemas";
import { jsonError } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { getRestaurantMenu } from "@/lib/services/catalog.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);

    const parsed = MenuFilterSchema.parse({
      restaurant_id: id,
      query: searchParams.get("query") ?? undefined,
      max_price: searchParams.get("max_price") ?? undefined,
      min_spice: searchParams.get("min_spice") ?? undefined,
      max_spice: searchParams.get("max_spice") ?? undefined,
      safe_only: searchParams.get("safe_only") === "true",
    });

    return NextResponse.json(await getRestaurantMenu(user, parsed));
  } catch (err) {
    return jsonError(err);
  }
}
