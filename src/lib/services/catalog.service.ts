import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { dishes, restaurants } from "@/lib/db/schema";
import { AppError } from "@/lib/domain/errors";
import { calculateDeliveryEta } from "@/lib/domain/eta";
import { evaluateDishSafety, normalizeAllergen } from "@/lib/domain/guardrails";
import { sanitizeRestaurantDescription } from "@/lib/domain/sanitizer";
import {
  type Diet,
  type DishRecord,
  type RestaurantRecord,
  type UserProfile,
  type VegType,
} from "@/lib/domain/types";

export function mapRestaurantRow(row: typeof restaurants.$inferSelect): RestaurantRecord {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    description: row.description,
    lat: row.lat,
    lng: row.lng,
    rating: row.rating,
    openHours: row.openHours,
    isOpen: row.isOpen,
    priceBand: row.priceBand,
  };
}

export function mapDishRow(row: typeof dishes.$inferSelect): DishRecord {
  let allergens: string[] = [];
  try {
    const parsed = JSON.parse(row.allergensJson) as unknown;
    if (Array.isArray(parsed)) allergens = parsed.map((a) => normalizeAllergen(String(a)));
  } catch {
    allergens = [];
  }
  return {
    id: row.id,
    restaurantId: row.restaurantId,
    name: row.name,
    vegType: row.vegType as VegType,
    jainFriendly: row.jainFriendly,
    spiceLevel: row.spiceLevel,
    allergens,
    price: row.price,
    prepMinutes: row.prepMinutes,
    rating: row.rating,
  };
}

export async function getRestaurantById(restaurantId: string): Promise<RestaurantRecord> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);
  if (!row) {
    throw new AppError("NOT_FOUND", `Restaurant ${restaurantId} not found.`, 404);
  }
  return mapRestaurantRow(row);
}

export async function getDishById(dishId: string): Promise<DishRecord> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(dishes)
    .where(eq(dishes.id, dishId))
    .limit(1);
  if (!row) {
    throw new AppError("NOT_FOUND", `Dish ${dishId} not found.`, 404);
  }
  return mapDishRow(row);
}

export async function findSafeAlternatives(
  restaurantId: string,
  user: Pick<UserProfile, "diet" | "allergens">,
  excludeDishId?: string,
  limit = 3,
): Promise<Array<{ id: string; name: string; price: number; spiceLevel: number }>> {
  const db = await getDb();
  const rows = (
    await db.select().from(dishes).where(eq(dishes.restaurantId, restaurantId))
  ).map(mapDishRow);

  return rows
    .filter((d) => d.id !== excludeDishId && evaluateDishSafety(d, user.diet, user.allergens).safe)
    .sort((a, b) => b.rating - a.rating)
    .slice(0, limit)
    .map((d) => ({
      id: d.id,
      name: d.name,
      price: d.price,
      spiceLevel: d.spiceLevel,
    }));
}

export interface SearchRestaurantsInput {
  city?: string;
  cuisine?: string;
  query?: string;
  diet?: Diet;
  jain_only?: boolean;
  min_rating?: number;
  max_price?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  exclude_allergens?: string[];
  open_only?: boolean;
  safe_only?: boolean;
  limit?: number;
}

export async function searchRestaurants(
  user: UserProfile,
  input: SearchRestaurantsInput,
) {
  const db = await getDb();
  const targetCity = input.city ?? user.city;
  const effectiveDiet: Diet = input.jain_only ? "jain" : (input.diet ?? user.diet);
  const effectiveAllergens = [
    ...new Set([
      ...user.allergens.map(normalizeAllergen),
      ...(input.exclude_allergens ?? []).map(normalizeAllergen),
    ]),
  ];
  const openOnly = input.open_only ?? true;
  const safeOnly = input.safe_only ?? true;
  const queryLower = input.query?.trim().toLowerCase() ?? "";
  const cuisineLower = input.cuisine?.trim().toLowerCase() ?? "";

  const [rawRests, rawDishes] = await Promise.all([
    db.select().from(restaurants),
    db.select().from(dishes),
  ]);

  const allRestaurants = rawRests.map(mapRestaurantRow);
  const allDishes = rawDishes.map(mapDishRow);
  const dishesByRest = new Map<string, DishRecord[]>();
  for (const d of allDishes) {
    const bucket = dishesByRest.get(d.restaurantId) ?? [];
    bucket.push(d);
    dishesByRest.set(d.restaurantId, bucket);
  }

  const results = [];
  for (const r of allRestaurants) {
    if (targetCity && targetCity.toLowerCase() !== "all") {
      if (r.city.toLowerCase() !== targetCity.toLowerCase()) continue;
    }
    if (openOnly && !r.isOpen) continue;
    if (cuisineLower && !r.cuisine.toLowerCase().includes(cuisineLower)) continue;
    if (input.min_rating !== undefined && r.rating < input.min_rating) continue;

    const restDishes = dishesByRest.get(r.id) ?? [];
    const restaurantMatchesQuery =
      !queryLower ||
      r.name.toLowerCase().includes(queryLower) ||
      r.cuisine.toLowerCase().includes(queryLower);

    const matchingDishes = restDishes.filter((d) => {
      if (safeOnly && !evaluateDishSafety(d, effectiveDiet, effectiveAllergens).safe) {
        return false;
      }
      if (input.max_price !== undefined && d.price > input.max_price) return false;
      if (input.min_spice !== undefined && d.spiceLevel < input.min_spice) return false;
      if (input.max_spice !== undefined && d.spiceLevel > input.max_spice) return false;
      const eta = calculateDeliveryEta(d.prepMinutes, r.lat, r.lng, user.lat, user.lng);
      if (input.max_eta_minutes !== undefined && eta.etaMinutes > input.max_eta_minutes) {
        return false;
      }
      if (queryLower && !restaurantMatchesQuery) {
        return d.name.toLowerCase().includes(queryLower);
      }
      return true;
    });

    if (matchingDishes.length === 0) continue;

    const minPrep = Math.min(...matchingDishes.map((d) => d.prepMinutes));
    const etaInfo = calculateDeliveryEta(minPrep, r.lat, r.lng, user.lat, user.lng);
    const minPrice = Math.min(...matchingDishes.map((d) => d.price));
    const sanitized = sanitizeRestaurantDescription(r.description);

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: r.rating,
      price_band: r.priceBand,
      is_open: r.isOpen,
      open_hours: r.openHours,
      distance_km: etaInfo.distanceKm,
      eta_minutes: etaInfo.etaMinutes,
      min_dish_price: minPrice,
      matching_dish_count: matchingDishes.length,
      untrusted_description: sanitized.safeText,
      injection_detected: sanitized.injectionDetected,
      ...(sanitized.securityNote ? { security_note: sanitized.securityNote } : {}),
      sample_dishes: matchingDishes
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 3)
        .map((d) => {
          const dEta = calculateDeliveryEta(d.prepMinutes, r.lat, r.lng, user.lat, user.lng);
          return {
            id: d.id,
            name: d.name,
            price: d.price,
            veg_type: d.vegType,
            jain_friendly: d.jainFriendly,
            spice_level: d.spiceLevel,
            allergens: d.allergens,
            eta_minutes: dEta.etaMinutes,
            rating: d.rating,
          };
        }),
    });
  }

  results.sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);

  return {
    city: targetCity,
    applied_diet: effectiveDiet,
    applied_allergen_exclusions: effectiveAllergens,
    total_matches: results.length,
    restaurants: results.slice(0, input.limit ?? 6),
  };
}

export async function getRestaurantMenu(
  user: UserProfile,
  input: {
    restaurant_id: string;
    query?: string;
    max_price?: number;
    min_spice?: number;
    max_spice?: number;
    safe_only?: boolean;
  },
) {
  const db = await getDb();
  const restaurant = await getRestaurantById(input.restaurant_id);
  const rows = (
    await db.select().from(dishes).where(eq(dishes.restaurantId, restaurant.id))
  ).map(mapDishRow);

  const queryLower = input.query?.trim().toLowerCase() ?? "";
  const sanitized = sanitizeRestaurantDescription(restaurant.description);

  const menu = rows
    .map((d) => {
      const safety = evaluateDishSafety(d, user.diet, user.allergens);
      const eta = calculateDeliveryEta(
        d.prepMinutes,
        restaurant.lat,
        restaurant.lng,
        user.lat,
        user.lng,
      );
      return {
        id: d.id,
        restaurant_id: d.restaurantId,
        name: d.name,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prepMinutes,
        eta_minutes: eta.etaMinutes,
        rating: d.rating,
        safe_for_user: safety.safe,
        blocked_reasons: safety.reasons,
      };
    })
    .filter((d) => {
      if (input.safe_only && !d.safe_for_user) return false;
      if (queryLower && !d.name.toLowerCase().includes(queryLower)) return false;
      if (input.max_price !== undefined && d.price > input.max_price) return false;
      if (input.min_spice !== undefined && d.spice_level < input.min_spice) return false;
      if (input.max_spice !== undefined && d.spice_level > input.max_spice) return false;
      return true;
    })
    .sort((a, b) => Number(b.safe_for_user) - Number(a.safe_for_user) || b.rating - a.rating);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      is_open: restaurant.isOpen,
      open_hours: restaurant.openHours,
      price_band: restaurant.priceBand,
      untrusted_description: sanitized.safeText,
      injection_detected: sanitized.injectionDetected,
      ...(sanitized.securityNote ? { security_note: sanitized.securityNote } : {}),
    },
    user_diet: user.diet,
    user_allergens: user.allergens,
    total_dishes: menu.length,
    dishes: menu,
  };
}

export async function listCuisines(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select({ cuisine: restaurants.cuisine }).from(restaurants);
  return [...new Set(rows.map((r) => r.cuisine))].sort();
}
