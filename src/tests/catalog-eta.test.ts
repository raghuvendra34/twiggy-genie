import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetDbForTests } from "@/lib/db";
import { calculateDeliveryEta, isWithinOpenHours } from "@/lib/domain/eta";
import { createEvalUserAndToken } from "@/lib/services/auth.service";
import { searchRestaurants } from "@/lib/services/catalog.service";
import { seedDatabase } from "../../scripts/seed";

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  process.env.PGLITE_PATH = "memory://";
  await resetDbForTests();
  await seedDatabase();
});

afterAll(async () => {
  await resetDbForTests();
});

describe("ETA calculation and open-hours wraparound", () => {
  it("adds travel time to prep_minutes", () => {
    const res = calculateDeliveryEta(15, 13.04221, 77.61355, 12.9716, 77.5946);
    expect(res.distanceKm).toBeGreaterThan(5);
    expect(res.etaMinutes).toBeGreaterThan(15);
  });

  it("handles overnight open hours like 18:00-02:00", () => {
    const lateNight = new Date("2026-12-27T01:30:00");
    const evening = new Date("2026-12-27T20:00:00");
    const noon = new Date("2026-12-27T12:00:00");
    expect(isWithinOpenHours("18:00-02:00", lateNight)).toBe(true);
    expect(isWithinOpenHours("18:00-02:00", evening)).toBe(true);
    expect(isWithinOpenHours("18:00-02:00", noon)).toBe(false);
  });
});

describe("catalogue search filters", () => {
  it("filters by city, diet, allergen, price, and spice level including spice=0", async () => {
    const { user } = await createEvalUserAndToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 350,
    });
    const res = await searchRestaurants(user, {
      city: "Bengaluru",
      max_price: 350,
      min_spice: 3,
      open_only: true,
      safe_only: true,
    });
    expect(res.restaurants.length).toBeGreaterThan(0);
    for (const r of res.restaurants) {
      expect(r.city).toBe("Bengaluru");
      expect(r.is_open).toBe(true);
      for (const d of r.sample_dishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.allergens).not.toContain("peanut");
        expect(d.price).toBeLessThanOrEqual(350);
        expect(d.spice_level).toBeGreaterThanOrEqual(3);
      }
    }

    const mild = await searchRestaurants(user, {
      city: "Bengaluru",
      min_spice: 0,
      max_spice: 1,
      open_only: true,
      safe_only: true,
    });
    expect(mild.total_matches).toBeGreaterThan(0);
  });
});
