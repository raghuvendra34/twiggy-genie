import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetDbForTests } from "@/lib/db";
import {
  authenticateToken,
  createEvalUserAndToken,
  loginUser,
  revokeToken,
  signupUser,
} from "@/lib/services/auth.service";
import { addToCart, viewCart } from "@/lib/services/cart.service";
import { getRestaurantMenu } from "@/lib/services/catalog.service";
import { getOrderForUser, placeOrder, previewOrder } from "@/lib/services/order.service";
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

describe("auth and per-user isolation", () => {
  it("supports signup, login, token auth, and logout revocation", async () => {
    const { user, token } = await signupUser({
      email: "isolation@example.com",
      password: "strongpassword",
      name: "Meera",
      city: "Mumbai",
      diet: "jain",
      allergens: ["gluten"],
      defaultBudget: 450,
    });
    expect((await authenticateToken(token))?.id).toBe(user.id);

    const loggedIn = await loginUser("isolation@example.com", "strongpassword");
    expect(loggedIn.user.id).toBe(user.id);

    await revokeToken(token);
    expect(await authenticateToken(token)).toBeNull();
  });

  it("isolates carts and orders strictly between eval users", async () => {
    const alice = (
      await createEvalUserAndToken({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500,
      })
    ).user;
    const bob = (
      await createEvalUserAndToken({
        diet: "nonveg",
        allergens: [],
        city: "Bengaluru",
        budget: 500,
      })
    ).user;

    const dish = (
      await getRestaurantMenu(alice, { restaurant_id: "R001", safe_only: true })
    ).dishes[0]!;
    await addToCart(alice, { dish_id: dish.id, quantity: 1 });
    expect((await viewCart(alice)).item_count).toBe(1);
    expect((await viewCart(bob)).item_count).toBe(0);

    const aliceOrder = await placeOrder(alice, {
      confirmation_id: (await previewOrder(alice)).confirmation_id,
    });
    await expect(getOrderForUser(bob.id, aliceOrder.id)).rejects.toThrow(/not found/i);
  });
});
