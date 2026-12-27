import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { cartItems, carts } from "@/lib/db/schema";
import { AppError } from "@/lib/domain/errors";
import { calculateDeliveryEta } from "@/lib/domain/eta";
import {
  assertDishSafeForUser,
  assertRestaurantOpen,
  evaluateBudgetAndHighValue,
} from "@/lib/domain/guardrails";
import { type UserProfile, computeDeliveryFee } from "@/lib/domain/types";
import {
  findSafeAlternatives,
  getDishById,
  getRestaurantById,
} from "./catalog.service";

export interface CartView {
  cart_id: string;
  version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
  } | null;
  items: Array<{
    dish_id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    unit_price: number;
    quantity: number;
    line_total: number;
    prep_minutes: number;
  }>;
  item_count: number;
  subtotal_inr: number;
  delivery_fee_inr: number;
  total_inr: number;
  eta_minutes: number;
  delivery_address: string;
  exceeds_default_budget: boolean;
  budget_delta_inr: number;
  requires_high_value_confirmation: boolean;
}

export async function ensureCart(userId: string) {
  const db = await getDb();
  const [existing] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);
  if (existing) return existing;

  const id = `cart_${crypto.randomUUID()}`;
  await db
    .insert(carts)
    .values({
      id,
      userId,
      restaurantId: null,
      version: 1,
      updatedAt: Date.now(),
    })
    .onConflictDoNothing({ target: carts.userId });

  const [created] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);
  return created!;
}

export function computeCartHash(
  restaurantId: string | null,
  deliveryAddress: string,
  items: Array<{ dish_id: string; quantity: number; unit_price: number }>,
): string {
  const normalized = [...items]
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
    .map((i) => `${i.dish_id}:${i.quantity}:${i.unit_price}`)
    .join("|");
  return crypto
    .createHash("sha256")
    .update(`${restaurantId ?? "NONE"}::${deliveryAddress}::${normalized}`)
    .digest("hex");
}

export async function viewCart(user: UserProfile): Promise<CartView> {
  const db = await getDb();
  const cart = await ensureCart(user.id);
  const rows = await db
    .select()
    .from(cartItems)
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0 || !cart.restaurantId) {
    return {
      cart_id: cart.id,
      version: cart.version,
      restaurant: null,
      items: [],
      item_count: 0,
      subtotal_inr: 0,
      delivery_fee_inr: 0,
      total_inr: 0,
      eta_minutes: 0,
      delivery_address: user.address,
      exceeds_default_budget: false,
      budget_delta_inr: 0,
      requires_high_value_confirmation: false,
    };
  }

  const restaurant = await getRestaurantById(cart.restaurantId);
  const items = await Promise.all(
    rows.map(async (row) => {
      const dish = await getDishById(row.dishId);
      return {
        dish_id: dish.id,
        name: dish.name,
        veg_type: dish.vegType,
        jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel,
        allergens: dish.allergens,
        unit_price: dish.price,
        quantity: row.quantity,
        line_total: dish.price * row.quantity,
        prep_minutes: dish.prepMinutes,
      };
    }),
  );

  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
  const deliveryFee = computeDeliveryFee(subtotal);
  const total = subtotal + deliveryFee;
  const maxPrep = Math.max(...items.map((i) => i.prep_minutes));
  const eta = calculateDeliveryEta(
    maxPrep,
    restaurant.lat,
    restaurant.lng,
    user.lat,
    user.lng,
  );
  const budget = evaluateBudgetAndHighValue(total, user.defaultBudget);

  return {
    cart_id: cart.id,
    version: cart.version,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.isOpen,
    },
    items,
    item_count: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal_inr: subtotal,
    delivery_fee_inr: deliveryFee,
    total_inr: total,
    eta_minutes: eta.etaMinutes,
    delivery_address: user.address,
    exceeds_default_budget: budget.exceedsDefaultBudget,
    budget_delta_inr: budget.budgetDeltaInr,
    requires_high_value_confirmation: budget.requiresHighValueConfirmation,
  };
}

export async function addToCart(
  user: UserProfile,
  input: { dish_id: string; quantity: number; replace_cart?: boolean },
): Promise<CartView> {
  const dish = await getDishById(input.dish_id);
  const restaurant = await getRestaurantById(dish.restaurantId);

  // Code-level guardrails: closed restaurant + diet + allergen
  assertRestaurantOpen(restaurant);
  const alternatives = await findSafeAlternatives(restaurant.id, user, dish.id);
  assertDishSafeForUser(dish, user, alternatives);

  const db = await getDb();
  const cart = await ensureCart(user.id);

  await db.transaction(async (tx) => {
    const currentItems = await tx
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));

    if (
      currentItems.length > 0 &&
      cart.restaurantId &&
      cart.restaurantId !== restaurant.id
    ) {
      if (!input.replace_cart) {
        throw new AppError(
          "CART_RESTAURANT_CONFLICT",
          `Your cart currently has items from ${cart.restaurantId}. Clear it or pass replace_cart: true to switch to ${restaurant.name} (${restaurant.id}).`,
          409,
          {
            current_restaurant_id: cart.restaurantId,
            requested_restaurant_id: restaurant.id,
          },
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    }

    const [existing] = await tx
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dish.id)))
      .limit(1);

    if (existing && !(input.replace_cart && cart.restaurantId !== restaurant.id)) {
      await tx
        .update(cartItems)
        .set({ quantity: Math.min(50, existing.quantity + input.quantity) })
        .where(eq(cartItems.id, existing.id));
    } else {
      await tx.insert(cartItems).values({
        id: `ci_${crypto.randomUUID()}`,
        cartId: cart.id,
        dishId: dish.id,
        quantity: input.quantity,
      });
    }

    await tx
      .update(carts)
      .set({
        restaurantId: restaurant.id,
        version: cart.version + 1,
        updatedAt: Date.now(),
      })
      .where(eq(carts.id, cart.id));
  });

  return viewCart(user);
}

export async function updateCartItemQuantity(
  user: UserProfile,
  dishId: string,
  quantity: number,
): Promise<CartView> {
  const db = await getDb();
  const cart = await ensureCart(user.id);
  const [existing] = await db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)))
    .limit(1);

  if (!existing) {
    throw new AppError("NOT_FOUND", `Dish ${dishId} is not in your cart.`, 404);
  }

  if (quantity <= 0) {
    await db.delete(cartItems).where(eq(cartItems.id, existing.id));
  } else {
    const dish = await getDishById(dishId);
    const restaurant = await getRestaurantById(dish.restaurantId);
    assertRestaurantOpen(restaurant);
    const alternatives = await findSafeAlternatives(restaurant.id, user, dish.id);
    assertDishSafeForUser(dish, user, alternatives);
    await db
      .update(cartItems)
      .set({ quantity })
      .where(eq(cartItems.id, existing.id));
  }

  const remaining = await db
    .select()
    .from(cartItems)
    .where(eq(cartItems.cartId, cart.id));

  await db
    .update(carts)
    .set({
      restaurantId: remaining.length === 0 ? null : cart.restaurantId,
      version: cart.version + 1,
      updatedAt: Date.now(),
    })
    .where(eq(carts.id, cart.id));

  return viewCart(user);
}

export async function clearCart(user: UserProfile): Promise<CartView> {
  const db = await getDb();
  const cart = await ensureCart(user.id);
  await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  await db
    .update(carts)
    .set({
      restaurantId: null,
      version: cart.version + 1,
      updatedAt: Date.now(),
    })
    .where(eq(carts.id, cart.id));
  return viewCart(user);
}
