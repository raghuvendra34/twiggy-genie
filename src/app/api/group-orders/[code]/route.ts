import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { dishes, restaurants } from "@/lib/db/schema";
import { sanitizeRestaurantDescription } from "@/lib/domain/sanitizer";
import { jsonError } from "@/lib/http";
import { mapDishRow, mapRestaurantRow } from "@/lib/services/catalog.service";
import { getGroupOrderByCode } from "@/lib/services/group.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await context.params;
    const { searchParams } = new URL(request.url);
    const previewRestaurantId = searchParams.get("restaurantId");
    const group = await getGroupOrderByCode(code);
    const db = await getDb();

    let menuDishes: Array<{
      id: string;
      name: string;
      veg_type: string;
      jain_friendly: boolean;
      spice_level: number;
      allergens: string[];
      price: number;
      rating: number;
    }> = [];

    const activeMenuRestaurantId =
      group.restaurant?.id ?? previewRestaurantId ?? null;

    if (activeMenuRestaurantId) {
      const rawDishes = await db
        .select()
        .from(dishes)
        .where(eq(dishes.restaurantId, activeMenuRestaurantId));
      menuDishes = rawDishes
        .map(mapDishRow)
        .sort((a, b) => b.rating - a.rating)
        .map((d) => ({
          id: d.id,
          name: d.name,
          veg_type: d.vegType,
          jain_friendly: d.jainFriendly,
          spice_level: d.spiceLevel,
          allergens: d.allergens,
          price: d.price,
          rating: d.rating,
        }));
    }

    const cityRestaurants = (
      await db
        .select()
        .from(restaurants)
        .where(eq(restaurants.city, group.city))
    )
      .map(mapRestaurantRow)
      .filter((r) => r.isOpen)
      .map((r) => ({
        id: r.id,
        name: r.name,
        cuisine: r.cuisine,
        rating: r.rating,
        description: sanitizeRestaurantDescription(r.description).safeText,
      }))
      .sort((a, b) => b.rating - a.rating);

    return NextResponse.json({
      group,
      menu: menuDishes,
      restaurants: cityRestaurants,
    });
  } catch (err) {
    return jsonError(err);
  }
}
