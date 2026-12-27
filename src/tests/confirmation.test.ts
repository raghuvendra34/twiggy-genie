import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db";
import { orderConfirmations, orders } from "@/lib/db/schema";
import { createEvalUserAndToken } from "@/lib/services/auth.service";
import { addToCart, updateCartItemQuantity } from "@/lib/services/cart.service";
import { getRestaurantMenu } from "@/lib/services/catalog.service";
import {
  cancelOrderForUser,
  getOrderForUser,
  placeOrder,
  previewOrder,
} from "@/lib/services/order.service";
import { seedDatabase } from "../../scripts/seed";

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  process.env.PGLITE_PATH = "memory://";
  process.env.ORDER_SIM_STEP_MS = "60000";
  await resetDbForTests();
  await seedDatabase();
});

afterAll(async () => {
  await resetDbForTests();
});

describe("confirmation_id lifecycle and order guardrails", () => {
  it("never places an order without a valid, unused, unexpired, matching confirmation_id", async () => {
    const { user } = await createEvalUserAndToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    const other = (
      await createEvalUserAndToken({
        diet: "nonveg",
        allergens: [],
        city: "Bengaluru",
        budget: 500,
      })
    ).user;

    const menu = await getRestaurantMenu(user, { restaurant_id: "R001", safe_only: true });
    expect(menu.dishes.length).toBeGreaterThan(0);
    const safeDish = menu.dishes[0]!;

    await addToCart(user, { dish_id: safeDish.id, quantity: 1 });

    // Missing confirmation_id
    await expect(placeOrder(user, {})).rejects.toThrow(/confirmation_id/i);

    // Preview returns confirmation_id
    const preview = await previewOrder(user);
    expect(preview.confirmation_id).toMatch(/^conf_/);

    // Wrong user cannot redeem someone else's confirmation_id
    await expect(
      placeOrder(other, { confirmation_id: preview.confirmation_id }),
    ).rejects.toThrow();

    // Mutating cart invalidates previous confirmation_id
    await updateCartItemQuantity(user, safeDish.id, 2);
    await expect(
      placeOrder(user, { confirmation_id: preview.confirmation_id }),
    ).rejects.toThrow(/changed/i);

    // Expired confirmation_id fails
    const preview2 = await previewOrder(user);
    const db = await getDb();
    await db
      .update(orderConfirmations)
      .set({ expiresAt: Date.now() - 1000 })
      .where(eq(orderConfirmations.id, preview2.confirmation_id));
    await expect(
      placeOrder(user, { confirmation_id: preview2.confirmation_id }),
    ).rejects.toThrow(/expired/i);

    // Valid confirmation succeeds once and blocks replay
    const preview3 = await previewOrder(user);
    const placed = await placeOrder(user, { confirmation_id: preview3.confirmation_id });
    expect(placed.status).toBe("PLACED");
    await expect(
      placeOrder(user, { confirmation_id: preview3.confirmation_id }),
    ).rejects.toThrow(/already been used/i);
  });

  it("enforces high-value ₹2,000 second confirmation gate", async () => {
    const { user } = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 400,
    });
    const menu = await getRestaurantMenu(user, { restaurant_id: "R001", safe_only: true });
    const dish = menu.dishes[0]!;
    await addToCart(user, { dish_id: dish.id, quantity: 10 });

    const preview = await previewOrder(user);
    expect(preview.total_inr).toBeGreaterThan(2000);
    expect(preview.requires_high_value_confirmation).toBe(true);

    await expect(
      placeOrder(user, {
        confirmation_id: preview.confirmation_id,
        high_value_confirmed: false,
      }),
    ).rejects.toThrow(/2000/);

    const placed = await placeOrder(user, {
      confirmation_id: preview.confirmation_id,
      high_value_confirmed: true,
    });
    expect(placed.total_inr).toBe(preview.total_inr);
  });

  it("blocks closed restaurant R013 and handles cancel rules", async () => {
    const { user } = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const closedMenu = await getRestaurantMenu(user, { restaurant_id: "R013" });
    expect(closedMenu.restaurant.is_open).toBe(false);
    await expect(
      addToCart(user, { dish_id: closedMenu.dishes[0]!.id, quantity: 1 }),
    ).rejects.toThrow(/closed/i);

    // Open order lifecycle + cancellation allowed in PLACED, blocked once PREPARING
    const openMenu = await getRestaurantMenu(user, { restaurant_id: "R001", safe_only: true });
    await addToCart(user, { dish_id: openMenu.dishes[0]!.id, quantity: 1 });
    const ord = await placeOrder(user, {
      confirmation_id: (await previewOrder(user)).confirmation_id,
    });
    const cancelled = await cancelOrderForUser(user.id, ord.id, "changed mind");
    expect(cancelled.status).toBe("CANCELLED");

    await addToCart(user, { dish_id: openMenu.dishes[0]!.id, quantity: 1 });
    const ord2 = await placeOrder(user, {
      confirmation_id: (await previewOrder(user)).confirmation_id,
    });
    const db = await getDb();
    await db
      .update(orders)
      .set({ status: "PREPARING" })
      .where(eq(orders.id, ord2.id));
    expect((await getOrderForUser(user.id, ord2.id)).cancellable).toBe(false);
    await expect(cancelOrderForUser(user.id, ord2.id)).rejects.toThrow(
      /cannot be cancelled/i,
    );
  });
});
