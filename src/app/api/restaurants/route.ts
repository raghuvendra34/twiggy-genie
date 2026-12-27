import { NextResponse } from "next/server";
import { SearchRestaurantsSchema } from "@/lib/domain/schemas";
import { jsonError } from "@/lib/http";
import { requireAuthFromHeaders } from "@/lib/services/auth.service";
import { listCuisines, searchRestaurants } from "@/lib/services/catalog.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { user } = await requireAuthFromHeaders(request.headers);
    const { searchParams } = new URL(request.url);
    const allergens = searchParams.get("exclude_allergens");

    const parsed = SearchRestaurantsSchema.parse({
      city: searchParams.get("city") ?? undefined,
      cuisine: searchParams.get("cuisine") ?? undefined,
      query: searchParams.get("query") ?? undefined,
      diet: searchParams.get("diet") ?? undefined,
      jain_only: searchParams.get("jain_only") === "true" ? true : undefined,
      min_rating: searchParams.get("min_rating") ?? undefined,
      max_price: searchParams.get("max_price") ?? undefined,
      max_eta_minutes: searchParams.get("max_eta_minutes") ?? undefined,
      min_spice: searchParams.get("min_spice") ?? undefined,
      max_spice: searchParams.get("max_spice") ?? undefined,
      exclude_allergens: allergens
        ? allergens.split(",").map((a) => a.trim()).filter(Boolean)
        : undefined,
      open_only: searchParams.has("open_only")
        ? searchParams.get("open_only") === "true"
        : true,
      safe_only: searchParams.has("safe_only")
        ? searchParams.get("safe_only") === "true"
        : false,
      limit: searchParams.get("limit") ?? 40,
    });

    const [data, available_cuisines] = await Promise.all([
      searchRestaurants(user, parsed),
      listCuisines(),
    ]);
    return NextResponse.json({
      ...data,
      available_cuisines,
    });
  } catch (err) {
    return jsonError(err);
  }
}
