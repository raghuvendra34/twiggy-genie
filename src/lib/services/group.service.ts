import crypto from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  cartItems,
  carts,
  groupOrderItems,
  groupOrders,
  users,
} from "@/lib/db/schema";
import { AppError } from "@/lib/domain/errors";
import {
  assertRestaurantOpen,
  evaluateDishSafety,
} from "@/lib/domain/guardrails";
import { type UserProfile, computeDeliveryFee } from "@/lib/domain/types";
import { mapUserRow } from "./auth.service";
import { CartView, ensureCart, viewCart } from "./cart.service";
import { getDishById, getRestaurantById } from "./catalog.service";

const GROUP_TTL_MS = 4 * 60 * 60 * 1000;

function generateShareCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  const bytes = crypto.randomBytes(4);
  for (let i = 0; i < 4; i += 1) {
    suffix += chars[bytes[i]! % chars.length];
  }
  return `TWG-${suffix}`;
}

export interface GroupOrderView {
  id: string;
  code: string;
  title: string;
  status: "OPEN" | "LOCKED" | "ORDERED" | "CANCELLED";
  host_name: string;
  city: string;
  order_id: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
  } | null;
  items: Array<{
    id: string;
    participant_name: string;
    dish_id: string;
    dish_name: string;
    veg_type: string;
    allergens: string[];
    unit_price: number;
    quantity: number;
    line_total: number;
    host_safe: boolean;
    host_blocked_reasons: string[];
  }>;
  participant_count: number;
  item_count: number;
  subtotal_inr: number;
  delivery_fee_inr: number;
  total_inr: number;
  expires_at: number;
}

export async function createGroupOrder(
  host: UserProfile,
  input: { restaurant_id?: string; title?: string; seed_from_cart?: boolean },
): Promise<GroupOrderView> {
  const db = await getDb();
  const hostCart = input.seed_from_cart ? await viewCart(host) : null;
  const initialRestId =
    input.restaurant_id ?? hostCart?.restaurant?.id ?? null;

  if (initialRestId) {
    const rest = await getRestaurantById(initialRestId);
    assertRestaurantOpen(rest);
  }

  const now = Date.now();
  const id = `grp_${crypto.randomUUID()}`;
  const code = generateShareCode();

  await db.insert(groupOrders).values({
    id,
    code,
    hostUserId: host.id,
    restaurantId: initialRestId,
    title: input.title?.trim() || `${host.name.split(" ")[0]}'s Group Order`,
    status: "OPEN",
    orderId: null,
    expiresAt: now + GROUP_TTL_MS,
    createdAt: now,
  });

  if (hostCart && hostCart.items.length > 0) {
    for (const item of hostCart.items) {
      await db.insert(groupOrderItems).values({
        id: `gi_${crypto.randomUUID()}`,
        groupOrderId: id,
        participantName: `${host.name} (Host)`,
        dishId: item.dish_id,
        quantity: item.quantity,
        createdAt: now,
      });
    }
  }

  return getGroupOrderByCode(code);
}

export async function getGroupOrderByCode(rawCode: string): Promise<GroupOrderView> {
  const db = await getDb();
  const code = rawCode.trim().toUpperCase();
  const [group] = await db
    .select()
    .from(groupOrders)
    .where(eq(groupOrders.code, code))
    .limit(1);

  if (!group) {
    throw new AppError("NOT_FOUND", `Group order ${code} not found.`, 404);
  }

  const [hostRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, group.hostUserId))
    .limit(1);
  if (!hostRow) {
    throw new AppError("NOT_FOUND", "Group host not found.", 404);
  }
  const host = mapUserRow(hostRow);

  const restaurant = group.restaurantId
    ? await getRestaurantById(group.restaurantId)
    : null;

  const rawItems = await db
    .select()
    .from(groupOrderItems)
    .where(eq(groupOrderItems.groupOrderId, group.id))
    .orderBy(asc(groupOrderItems.createdAt));

  const items = await Promise.all(
    rawItems.map(async (row) => {
      const dish = await getDishById(row.dishId);
      const safety = evaluateDishSafety(dish, host.diet, host.allergens);
      return {
        id: row.id,
        participant_name: row.participantName,
        dish_id: dish.id,
        dish_name: dish.name,
        veg_type: dish.vegType,
        allergens: dish.allergens,
        unit_price: dish.price,
        quantity: row.quantity,
        line_total: dish.price * row.quantity,
        host_safe: safety.safe,
        host_blocked_reasons: safety.reasons,
      };
    }),
  );

  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
  const deliveryFee = computeDeliveryFee(subtotal);
  const participants = new Set(items.map((i) => i.participant_name.toLowerCase()));

  return {
    id: group.id,
    code: group.code,
    title: group.title,
    status: group.status as GroupOrderView["status"],
    host_name: host.name,
    city: host.city,
    order_id: group.orderId,
    restaurant: restaurant
      ? {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          is_open: restaurant.isOpen,
        }
      : null,
    items,
    participant_count: participants.size,
    item_count: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal_inr: subtotal,
    delivery_fee_inr: deliveryFee,
    total_inr: subtotal + deliveryFee,
    expires_at: group.expiresAt,
  };
}

export async function addItemToGroupOrder(
  rawCode: string,
  input: { participant_name: string; dish_id: string; quantity: number },
): Promise<GroupOrderView> {
  const db = await getDb();
  const code = rawCode.trim().toUpperCase();
  const [group] = await db
    .select()
    .from(groupOrders)
    .where(eq(groupOrders.code, code))
    .limit(1);

  if (!group) {
    throw new AppError("NOT_FOUND", `Group order ${code} not found.`, 404);
  }
  if (group.status !== "OPEN") {
    throw new AppError(
      "CONFLICT",
      `Group order ${code} is ${group.status} and no longer accepts items.`,
      409,
    );
  }
  if (group.expiresAt <= Date.now()) {
    throw new AppError("CONFLICT", `Group order ${code} has expired.`, 409);
  }

  const dish = await getDishById(input.dish_id);
  const restaurant = await getRestaurantById(dish.restaurantId);
  assertRestaurantOpen(restaurant);

  if (group.restaurantId && group.restaurantId !== restaurant.id) {
    throw new AppError(
      "CART_RESTAURANT_CONFLICT",
      `This group order is locked to ${group.restaurantId}. Friends must choose dishes from the same kitchen.`,
      409,
    );
  }

  await db.transaction(async (tx) => {
    if (!group.restaurantId) {
      await tx
        .update(groupOrders)
        .set({ restaurantId: restaurant.id })
        .where(eq(groupOrders.id, group.id));
    }

    await tx.insert(groupOrderItems).values({
      id: `gi_${crypto.randomUUID()}`,
      groupOrderId: group.id,
      participantName: input.participant_name.trim().slice(0, 40),
      dishId: dish.id,
      quantity: input.quantity,
      createdAt: Date.now(),
    });
  });

  return getGroupOrderByCode(code);
}

export async function removeGroupOrderItem(
  rawCode: string,
  itemId: string,
): Promise<GroupOrderView> {
  const db = await getDb();
  const code = rawCode.trim().toUpperCase();
  const [group] = await db
    .select()
    .from(groupOrders)
    .where(eq(groupOrders.code, code))
    .limit(1);

  if (!group) {
    throw new AppError("NOT_FOUND", `Group order ${code} not found.`, 404);
  }
  if (group.status !== "OPEN") {
    throw new AppError("CONFLICT", `Group order ${code} is ${group.status}.`, 409);
  }

  await db
    .delete(groupOrderItems)
    .where(
      and(
        eq(groupOrderItems.id, itemId),
        eq(groupOrderItems.groupOrderId, group.id),
      ),
    );

  return getGroupOrderByCode(code);
}

export async function importGroupOrderToHostCart(
  host: UserProfile,
  rawCode: string,
  options: { skip_unsafe?: boolean } = {},
): Promise<{ cart: CartView; skippedItems: string[]; group: GroupOrderView }> {
  const db = await getDb();
  const group = await getGroupOrderByCode(rawCode);
  const [groupRow] = await db
    .select()
    .from(groupOrders)
    .where(eq(groupOrders.code, group.code))
    .limit(1);

  if (!groupRow || groupRow.hostUserId !== host.id) {
    throw new AppError(
      "FORBIDDEN",
      "Only the host who created this group order can import it to checkout.",
      403,
    );
  }

  if (!group.restaurant || group.items.length === 0) {
    throw new AppError("EMPTY_CART", "No dishes have been added to this group order yet.", 400);
  }

  const restaurant = await getRestaurantById(group.restaurant.id);
  assertRestaurantOpen(restaurant);

  const skippedItems: string[] = [];
  const mergedQuantities = new Map<string, number>();

  for (const item of group.items) {
    if (!item.host_safe) {
      if (!options.skip_unsafe) {
        throw new AppError(
          "ALLERGEN_VIOLATION",
          `${item.participant_name}'s "${item.dish_name}" violates host profile (${item.host_blocked_reasons.join("; ")}). Remove it or pass skip_unsafe=true.`,
          422,
          { dish_id: item.dish_id, participant_name: item.participant_name },
        );
      }
      skippedItems.push(`${item.dish_name} (${item.participant_name})`);
      continue;
    }
    mergedQuantities.set(
      item.dish_id,
      Math.min(50, (mergedQuantities.get(item.dish_id) ?? 0) + item.quantity),
    );
  }

  if (mergedQuantities.size === 0) {
    throw new AppError(
      "EMPTY_CART",
      "No host-safe dishes remain in this group order.",
      400,
    );
  }

  const cart = await ensureCart(host.id);
  await db.transaction(async (tx) => {
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    for (const [dishId, quantity] of mergedQuantities.entries()) {
      await tx.insert(cartItems).values({
        id: `ci_${crypto.randomUUID()}`,
        cartId: cart.id,
        dishId,
        quantity,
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

    await tx
      .update(groupOrders)
      .set({ status: "LOCKED" })
      .where(eq(groupOrders.id, groupRow.id));
  });

  return {
    cart: await viewCart(host),
    skippedItems,
    group: await getGroupOrderByCode(group.code),
  };
}
