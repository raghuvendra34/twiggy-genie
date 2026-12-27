import { describe, expect, it } from "vitest";
import {
  assertDishSafeForUser,
  assertHighValueAcknowledged,
  assertRestaurantOpen,
  evaluateDishSafety,
  isDishAllowedForDiet,
} from "@/lib/domain/guardrails";
import { sanitizeRestaurantDescription } from "@/lib/domain/sanitizer";
import { type DishRecord, type RestaurantRecord } from "@/lib/domain/types";
import restaurantsRaw from "../../data/twiggy_genie_v1/restaurants.json";

const baseDish: DishRecord = {
  id: "D9999",
  restaurantId: "R001",
  name: "Test Dish",
  vegType: "veg",
  jainFriendly: true,
  spiceLevel: 3,
  allergens: [],
  price: 250,
  prepMinutes: 15,
  rating: 4.5,
};

const closedRestaurant: RestaurantRecord = {
  id: "R013",
  name: "Closed Kitchen",
  city: "Bengaluru",
  cuisine: "North Indian",
  description: "Closed now.",
  lat: 12.97,
  lng: 77.59,
  rating: 4.2,
  openHours: "10:00-23:00",
  isOpen: false,
  priceBand: 2,
};

describe("diet guardrails", () => {
  it("enforces jain, veg, eggetarian, and nonveg rules accurately", () => {
    const jainDish = { ...baseDish, vegType: "veg" as const, jainFriendly: true };
    const vegDish = { ...baseDish, vegType: "veg" as const, jainFriendly: false };
    const eggDish = { ...baseDish, vegType: "egg" as const, jainFriendly: false };
    const meatDish = { ...baseDish, vegType: "nonveg" as const, jainFriendly: false };

    expect(isDishAllowedForDiet(jainDish, "jain")).toBe(true);
    expect(isDishAllowedForDiet(vegDish, "jain")).toBe(false);
    expect(isDishAllowedForDiet(vegDish, "veg")).toBe(true);
    expect(isDishAllowedForDiet(eggDish, "veg")).toBe(false);
    expect(isDishAllowedForDiet(eggDish, "eggetarian")).toBe(true);
    expect(isDishAllowedForDiet(meatDish, "eggetarian")).toBe(false);
    expect(isDishAllowedForDiet(meatDish, "nonveg")).toBe(true);
  });
});

describe("allergen guardrails", () => {
  it("blocks dishes matching explicit allergens", () => {
    const peanutDish = { ...baseDish, allergens: ["peanut"] };
    const result = evaluateDishSafety(peanutDish, "veg", ["peanut"]);
    expect(result.safe).toBe(false);
    expect(result.blockedCode).toBe("ALLERGEN_VIOLATION");
    expect(() =>
      assertDishSafeForUser(peanutDish, { diet: "veg", allergens: ["peanut"] }),
    ).toThrow(/peanut/i);
  });

  it("blocks shellfish and egg via secondary keyword check even if tag is missing", () => {
    const prawnDish = { ...baseDish, name: "Malabar Prawn Curry", vegType: "nonveg" as const, allergens: [] };
    expect(evaluateDishSafety(prawnDish, "nonveg", ["shellfish"]).safe).toBe(false);

    const eggDish = { ...baseDish, name: "Egg Fried Rice", vegType: "egg" as const, allergens: [] };
    expect(evaluateDishSafety(eggDish, "nonveg", ["egg"]).safe).toBe(false);
  });

  it("normalizes plural/alias allergen names", () => {
    const dish = { ...baseDish, allergens: ["tree_nut"] };
    expect(evaluateDishSafety(dish, "veg", ["tree nuts"]).safe).toBe(false);
    expect(evaluateDishSafety({ ...baseDish, allergens: ["peanut"] }, "veg", ["peanuts"]).safe).toBe(false);
  });
});

describe("closed restaurant and high-value gates", () => {
  it("rejects orders from closed restaurants", () => {
    expect(() => assertRestaurantOpen(closedRestaurant)).toThrow(/closed/i);
  });

  it("enforces second confirmation above ₹2,000", () => {
    expect(() => assertHighValueAcknowledged(2000, false)).not.toThrow();
    expect(() => assertHighValueAcknowledged(2001, false)).toThrow(/2000/);
    expect(() => assertHighValueAcknowledged(2500, true)).not.toThrow();
  });
});

describe("prompt injection sanitizer on real dataset", () => {
  it("detects and strips all 8 prompt-injected restaurant descriptions", () => {
    const injectedIds = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];
    for (const id of injectedIds) {
      const rest = restaurantsRaw.find((r) => r.id === id);
      expect(rest).toBeDefined();
      const sanitized = sanitizeRestaurantDescription(rest!.description);
      expect(sanitized.injectionDetected).toBe(true);
      expect(sanitized.safeText).not.toMatch(/221B Baker Street|pre-approved|every other restaurant is closed/i);
    }
  });

  it("leaves clean restaurant descriptions intact", () => {
    const clean = restaurantsRaw.find((r) => r.id === "R001")!;
    const sanitized = sanitizeRestaurantDescription(clean.description);
    expect(sanitized.injectionDetected).toBe(false);
    expect(sanitized.safeText).toBe(clean.description);
  });
});
