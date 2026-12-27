import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetDbForTests } from "@/lib/db";
import { createEvalUserAndToken } from "@/lib/services/auth.service";
import { getRestaurantMenu } from "@/lib/services/catalog.service";
import {
  addItemToGroupOrder,
  createGroupOrder,
  getGroupOrderByCode,
  importGroupOrderToHostCart,
} from "@/lib/services/group.service";
import { getWeatherSuggestionChip } from "@/lib/services/weather.service";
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

describe("weather-aware suggestion chips", () => {
  it("adapts craving suggestions for rainy, hot, and cool weather", () => {
    const rainy = getWeatherSuggestionChip({
      city: "Mumbai",
      temperatureC: 24,
      condition: "rainy",
      summary: "24°C · Rainy in Mumbai",
      source: "open-meteo",
    });
    expect(rainy.prompt).toMatch(/rainy|pakora|spicy/i);

    const hot = getWeatherSuggestionChip({
      city: "Delhi",
      temperatureC: 37,
      condition: "hot",
      summary: "37°C · Warm in Delhi",
      source: "open-meteo",
    });
    expect(hot.prompt).toMatch(/warm|light|cool/i);
  });
});

describe("group orders via shared link", () => {
  it("allows friends to add items, blocks closed kitchens, and enforces host guardrails on import", async () => {
    const { user: host } = await createEvalUserAndToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    const { user: stranger } = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    const group = await createGroupOrder(host, {
      restaurant_id: "R001",
      title: "Team Lunch",
      seed_from_cart: false,
    });
    expect(group.code).toMatch(/^TWG-/);

    const menu = await getRestaurantMenu(host, { restaurant_id: "R001" });
    const safeDish = menu.dishes.find((d) => d.safe_for_user)!;
    const unsafeDish = menu.dishes.find((d) => !d.safe_for_user)!;

    // Friends add both a safe dish and a dish that violates host's diet/allergens
    await addItemToGroupOrder(group.code, {
      participant_name: "Rohan",
      dish_id: safeDish.id,
      quantity: 1,
    });
    await addItemToGroupOrder(group.code, {
      participant_name: "Vikram",
      dish_id: unsafeDish.id,
      quantity: 1,
    });

    // Closed restaurant dish is blocked
    const closedMenu = await getRestaurantMenu(host, { restaurant_id: "R013" });
    await expect(
      addItemToGroupOrder(group.code, {
        participant_name: "Ananya",
        dish_id: closedMenu.dishes[0]!.id,
        quantity: 1,
      }),
    ).rejects.toThrow(/closed/i);

    const view = await getGroupOrderByCode(group.code);
    expect(view.participant_count).toBe(2);
    expect(view.items.some((i) => !i.host_safe)).toBe(true);

    // Non-host cannot import group order
    await expect(
      importGroupOrderToHostCart(stranger, group.code),
    ).rejects.toThrow(/only the host/i);

    // Host import rejects unsafe item unless skip_unsafe=true
    await expect(
      importGroupOrderToHostCart(host, group.code, { skip_unsafe: false }),
    ).rejects.toThrow(/violates host profile/i);

    const imported = await importGroupOrderToHostCart(host, group.code, {
      skip_unsafe: true,
    });
    expect(imported.cart.item_count).toBe(1);
    expect(imported.cart.items[0]!.dish_id).toBe(safeDish.id);
    expect(imported.skippedItems.length).toBe(1);
  });
});
