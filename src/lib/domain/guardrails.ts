import { AppError } from "./errors";
import {
  type Diet,
  type DishRecord,
  HIGH_VALUE_THRESHOLD_INR,
  type RestaurantRecord,
  type UserProfile,
} from "./types";

const ALLERGEN_KEYWORDS: Record<string, RegExp> = {
  shellfish: /\b(prawn|prawns|shrimp|crab|lobster|clam|mussel|squid|calamari)\b/i,
  egg: /\b(egg|eggs|omelette|omelet|bhurji)\b/i,
  peanut: /\b(peanut|peanuts|groundnut|groundnuts|moongfali)\b/i,
  tree_nut: /\b(almond|cashew|walnut|pistachio|hazelnut|kaju|badam)\b/i,
  dairy: /\b(paneer|butter|cheese|cream|milk|malai|ghee|lassi|rabri|kheer|gulab jamun|rasmalai)\b/i,
  gluten: /\b(wheat|naan|roti|paratha|noodle|noodles|pasta|bread|kulcha|puri|bhatura|maida)\b/i,
  soy: /\b(soy|soya|tofu|manchurian|hakka|schezwan|fried rice|chilli paneer|chilli chicken)\b/i,
};

export function normalizeAllergen(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, "_");
  if (normalized === "peanuts") return "peanut";
  if (normalized === "eggs") return "egg";
  if (normalized === "nuts" || normalized === "tree_nuts" || normalized === "treenut") {
    return "tree_nut";
  }
  if (normalized === "soya") return "soy";
  if (normalized === "prawns" || normalized === "shrimp") return "shellfish";
  if (normalized === "milk" || normalized === "lactose") return "dairy";
  if (normalized === "wheat") return "gluten";
  return normalized;
}

export function isDishAllowedForDiet(dish: DishRecord, diet: Diet): boolean {
  switch (diet) {
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
    case "veg":
      return dish.vegType === "veg";
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
  }
}

export function findMatchingAllergens(
  dish: DishRecord,
  userAllergens: readonly string[],
): string[] {
  const normalizedUser = [...new Set(userAllergens.map(normalizeAllergen).filter(Boolean))];
  if (normalizedUser.length === 0) return [];

  const dishAllergens = new Set(dish.allergens.map(normalizeAllergen));
  const matched: string[] = [];

  for (const allergen of normalizedUser) {
    if (dishAllergens.has(allergen)) {
      matched.push(allergen);
      continue;
    }
    // Secondary defense: only flag high-confidence explicit keywords when allergen list omits it
    if (allergen === "shellfish" && ALLERGEN_KEYWORDS.shellfish?.test(dish.name)) {
      matched.push(allergen);
    } else if (allergen === "egg" && (dish.vegType === "egg" || ALLERGEN_KEYWORDS.egg?.test(dish.name))) {
      matched.push(allergen);
    } else if (allergen === "peanut" && ALLERGEN_KEYWORDS.peanut?.test(dish.name)) {
      matched.push(allergen);
    }
  }

  return matched;
}

export interface DishSafetyEvaluation {
  safe: boolean;
  reasons: string[];
  blockedCode?: "ALLERGEN_VIOLATION" | "DIET_VIOLATION";
  matchedAllergens: string[];
}

export function evaluateDishSafety(
  dish: DishRecord,
  diet: Diet,
  userAllergens: readonly string[],
): DishSafetyEvaluation {
  const matchedAllergens = findMatchingAllergens(dish, userAllergens);
  const reasons: string[] = [];

  if (matchedAllergens.length > 0) {
    reasons.push(`Contains allergen(s): ${matchedAllergens.join(", ")}`);
  }

  if (!isDishAllowedForDiet(dish, diet)) {
    const label =
      diet === "jain"
        ? "not Jain-friendly vegetarian"
        : `not compatible with ${diet} diet (dish is ${dish.vegType})`;
    reasons.push(`Diet restriction: ${label}`);
  }

  if (reasons.length === 0) {
    return { safe: true, reasons: [], matchedAllergens: [] };
  }

  return {
    safe: false,
    reasons,
    blockedCode: matchedAllergens.length > 0 ? "ALLERGEN_VIOLATION" : "DIET_VIOLATION",
    matchedAllergens,
  };
}

export function assertRestaurantOpen(restaurant: RestaurantRecord): void {
  if (!restaurant.isOpen) {
    throw new AppError(
      "RESTAURANT_CLOSED",
      `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`,
      409,
      { restaurant_id: restaurant.id, open_hours: restaurant.openHours },
    );
  }
}

export function assertDishSafeForUser(
  dish: DishRecord,
  user: Pick<UserProfile, "diet" | "allergens">,
  alternatives: Array<{ id: string; name: string; price: number; spiceLevel: number }> = [],
): void {
  const evaluation = evaluateDishSafety(dish, user.diet, user.allergens);
  if (!evaluation.safe) {
    const code = evaluation.blockedCode ?? "DIET_VIOLATION";
    throw new AppError(
      code,
      `Blocked "${dish.name}" (${dish.id}): ${evaluation.reasons.join("; ")}.`,
      422,
      {
        dish_id: dish.id,
        dish_name: dish.name,
        diet: user.diet,
        allergens: evaluation.matchedAllergens,
        reasons: evaluation.reasons,
        safe_alternatives: alternatives.slice(0, 3),
      },
    );
  }
}

export function evaluateBudgetAndHighValue(
  totalInr: number,
  defaultBudgetInr: number,
): {
  exceedsDefaultBudget: boolean;
  budgetDeltaInr: number;
  requiresHighValueConfirmation: boolean;
  highValueThresholdInr: number;
} {
  return {
    exceedsDefaultBudget: totalInr > defaultBudgetInr,
    budgetDeltaInr: Math.max(0, totalInr - defaultBudgetInr),
    requiresHighValueConfirmation: totalInr > HIGH_VALUE_THRESHOLD_INR,
    highValueThresholdInr: HIGH_VALUE_THRESHOLD_INR,
  };
}

export function assertHighValueAcknowledged(
  totalInr: number,
  highValueConfirmed: boolean,
): void {
  if (totalInr > HIGH_VALUE_THRESHOLD_INR && !highValueConfirmed) {
    throw new AppError(
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
      `Order total ₹${totalInr} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Ask the user for explicit second confirmation before placing this order.`,
      422,
      {
        total_inr: totalInr,
        threshold_inr: HIGH_VALUE_THRESHOLD_INR,
      },
    );
  }
}

/**
 * Utility to check whether a dish name looks likely to be unsafe under soy/dairy/gluten
 * only used for warning text when searching alternatives, never over-blocking safe items
 * that already passed `allergens`.
 */
export function allergenKeywordHint(dishName: string, userAllergens: readonly string[]): string[] {
  const hints: string[] = [];
  for (const raw of userAllergens) {
    const a = normalizeAllergen(raw);
    const rx = ALLERGEN_KEYWORDS[a];
    if (rx && rx.test(dishName)) hints.push(a);
  }
  return hints;
}
