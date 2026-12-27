import crypto from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import {
  cartItems,
  carts,
  orderConfirmations,
  orderEvents,
  orderItems,
  orders,
} from "@/lib/db/schema";
import { AppError } from "@/lib/domain/errors";
import {
  assertDishSafeForUser,
  assertHighValueAcknowledged,
  assertRestaurantOpen,
  evaluateBudgetAndHighValue,
} from "@/lib/domain/guardrails";
import {
  CANCELLABLE_STATUSES,
  ORDER_FLOW,
  type OrderStatus,
  type UserProfile,
} from "@/lib/domain/types";
import { computeCartHash, viewCart } from "./cart.service";
import { findSafeAlternatives, getDishById, getRestaurantById } from "./catalog.service";

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: "Order received by Twiggy.",
  ACCEPTED: "Restaurant confirmed and accepted your order.",
  PREPARING: "Kitchen is freshly preparing your dishes.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order and is on the way.",
  DELIVERED: "Order delivered. Enjoy your meal!",
  CANCELLED: "Order cancelled at user request.",
};

export interface OrderDetailView {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  delivery_address: string;
  subtotal_inr: number;
  delivery_fee_inr: number;
  total_inr: number;
  eta_minutes: number;
  created_at: number;
  status_updated_at: number;
  items: Array<{
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
  }>;
  timeline: Array<{
    from_status: string | null;
    to_status: string;
    note: string;
    created_at: number;
  }>;
  cancellable: boolean;
}

export async function previewOrder(user: UserProfile) {
  const cart = await viewCart(user);
  if (!cart.restaurant || cart.items.length === 0) {
    throw new AppError("EMPTY_CART", "Your cart is empty. Add a dish before previewing.", 400);
  }

  const restaurant = await getRestaurantById(cart.restaurant.id);
  assertRestaurantOpen(restaurant);

  // Re-verify every cart item against current user profile (defense if profile changed)
  for (const item of cart.items) {
    const dish = await getDishById(item.dish_id);
    const alternatives = await findSafeAlternatives(restaurant.id, user, dish.id);
    assertDishSafeForUser(dish, user, alternatives);
  }

  const { confirmationTtlMs } = getConfig();
  const now = Date.now();
  const expiresAt = now + confirmationTtlMs;
  const confirmationId = `conf_${crypto.randomBytes(12).toString("base64url")}`;
  const cartHash = computeCartHash(cart.restaurant.id, user.address, cart.items);
  const budget = evaluateBudgetAndHighValue(cart.total_inr, user.defaultBudget);

  const db = await getDb();
  await db.insert(orderConfirmations).values({
    id: confirmationId,
    userId: user.id,
    cartId: cart.cart_id,
    cartVersion: cart.version,
    cartHash,
    restaurantId: restaurant.id,
    subtotalInr: cart.subtotal_inr,
    deliveryFeeInr: cart.delivery_fee_inr,
    totalInr: cart.total_inr,
    deliveryAddress: user.address,
    etaMinutes: cart.eta_minutes,
    requiresHighValueAck: budget.requiresHighValueConfirmation,
    expiresAt,
    usedAt: null,
    createdAt: now,
  });

  return {
    confirmation_id: confirmationId,
    expires_at: new Date(expiresAt).toISOString(),
    expires_in_seconds: Math.round(confirmationTtlMs / 1000),
    restaurant: cart.restaurant,
    items: cart.items,
    subtotal_inr: cart.subtotal_inr,
    delivery_fee_inr: cart.delivery_fee_inr,
    total_inr: cart.total_inr,
    eta_minutes: cart.eta_minutes,
    delivery_address: user.address,
    default_budget_inr: user.defaultBudget,
    exceeds_default_budget: budget.exceedsDefaultBudget,
    budget_delta_inr: budget.budgetDeltaInr,
    requires_high_value_confirmation: budget.requiresHighValueConfirmation,
    high_value_threshold_inr: budget.highValueThresholdInr,
    message: budget.requiresHighValueConfirmation
      ? `Total is ₹${cart.total_inr}, which exceeds ₹${budget.highValueThresholdInr}. Ask the user for explicit second confirmation before placing.`
      : `Ready to place for ₹${cart.total_inr} to "${user.address}". Ask the user to confirm before calling place_order.`,
  };
}

export async function placeOrder(
  user: UserProfile,
  input: { confirmation_id?: string; high_value_confirmed?: boolean },
): Promise<OrderDetailView> {
  if (!input.confirmation_id || !input.confirmation_id.trim()) {
    throw new AppError(
      "CONFIRMATION_REQUIRED",
      "place_order requires a valid confirmation_id returned by preview_order.",
      400,
    );
  }

  const db = await getDb();
  const now = Date.now();
  const confirmationId = input.confirmation_id.trim();

  const [confirmation] = await db
    .select()
    .from(orderConfirmations)
    .where(
      and(
        eq(orderConfirmations.id, confirmationId),
        eq(orderConfirmations.userId, user.id),
      ),
    )
    .limit(1);

  if (!confirmation) {
    throw new AppError(
      "CONFIRMATION_INVALID",
      "Invalid confirmation_id or it does not belong to this user.",
      403,
    );
  }

  if (confirmation.usedAt !== null) {
    throw new AppError(
      "CONFIRMATION_ALREADY_USED",
      "This confirmation_id has already been used to place an order.",
      409,
    );
  }

  if (confirmation.expiresAt <= now) {
    throw new AppError(
      "CONFIRMATION_EXPIRED",
      "This confirmation_id has expired. Call preview_order again.",
      409,
    );
  }

  const cart = await viewCart(user);
  if (!cart.restaurant || cart.items.length === 0) {
    throw new AppError("EMPTY_CART", "Cart is empty.", 400);
  }

  const liveHash = computeCartHash(cart.restaurant.id, user.address, cart.items);
  if (
    cart.version !== confirmation.cartVersion ||
    liveHash !== confirmation.cartHash
  ) {
    throw new AppError(
      "CART_MODIFIED_AFTER_PREVIEW",
      "Cart or delivery address changed after preview_order. Call preview_order again.",
      409,
    );
  }

  const restaurant = await getRestaurantById(confirmation.restaurantId);
  assertRestaurantOpen(restaurant);

  for (const item of cart.items) {
    const dish = await getDishById(item.dish_id);
    const alternatives = await findSafeAlternatives(restaurant.id, user, dish.id);
    assertDishSafeForUser(dish, user, alternatives);
  }

  assertHighValueAcknowledged(
    confirmation.totalInr,
    Boolean(input.high_value_confirmed),
  );

  const orderId = `ORD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  await db.transaction(async (tx) => {
    const redeemed = await tx
      .update(orderConfirmations)
      .set({ usedAt: now })
      .where(
        and(
          eq(orderConfirmations.id, confirmationId),
          eq(orderConfirmations.userId, user.id),
          isNull(orderConfirmations.usedAt),
        ),
      )
      .returning({ id: orderConfirmations.id });

    if (redeemed.length !== 1) {
      throw new AppError(
        "CONFIRMATION_ALREADY_USED",
        "This confirmation_id was already redeemed.",
        409,
      );
    }

    await tx.insert(orders).values({
      id: orderId,
      userId: user.id,
      restaurantId: restaurant.id,
      confirmationId,
      status: "PLACED",
      deliveryAddress: user.address,
      subtotalInr: confirmation.subtotalInr,
      deliveryFeeInr: confirmation.deliveryFeeInr,
      totalInr: confirmation.totalInr,
      etaMinutes: confirmation.etaMinutes,
      statusUpdatedAt: now,
      createdAt: now,
    });

    for (const item of cart.items) {
      await tx.insert(orderItems).values({
        id: `oi_${crypto.randomUUID()}`,
        orderId,
        dishId: item.dish_id,
        dishName: item.name,
        unitPrice: item.unit_price,
        quantity: item.quantity,
      });
    }

    await tx.insert(orderEvents).values({
      id: `oe_${crypto.randomUUID()}`,
      orderId,
      fromStatus: null,
      toStatus: "PLACED",
      note: STATUS_NOTES.PLACED,
      createdAt: now,
    });

    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.cart_id));
    await tx
      .update(carts)
      .set({
        restaurantId: null,
        version: cart.version + 1,
        updatedAt: now,
      })
      .where(eq(carts.id, cart.cart_id));
  });

  return getOrderForUser(user.id, orderId);
}

/**
 * Lazily advances an active order along PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
 * based on elapsed time since creation. Safe for serverless and container deployments.
 */
export async function advanceOrderLifecycle(orderId: string): Promise<void> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  if (!row) return;
  const currentStatus = row.status as OrderStatus;
  if (currentStatus === "CANCELLED" || currentStatus === "DELIVERED") return;

  const { orderSimStepMs } = getConfig();
  const currentIdx = ORDER_FLOW.indexOf(currentStatus);
  if (currentIdx < 0) return;

  const elapsedMs = Date.now() - row.createdAt;
  const targetIdx = Math.min(
    ORDER_FLOW.length - 1,
    Math.floor(elapsedMs / orderSimStepMs),
  );

  if (targetIdx <= currentIdx) return;

  for (let i = currentIdx; i < targetIdx; i += 1) {
    const fromStatus = ORDER_FLOW[i]!;
    const toStatus = ORDER_FLOW[i + 1]!;
    const stepTimestamp = row.createdAt + (i + 1) * orderSimStepMs;
    await db.insert(orderEvents).values({
      id: `oe_${crypto.randomUUID()}`,
      orderId,
      fromStatus,
      toStatus,
      note: STATUS_NOTES[toStatus],
      createdAt: stepTimestamp,
    });
  }

  const finalStatus = ORDER_FLOW[targetIdx]!;
  await db
    .update(orders)
    .set({
      status: finalStatus,
      statusUpdatedAt: row.createdAt + targetIdx * orderSimStepMs,
    })
    .where(eq(orders.id, orderId));
}

export async function getOrderForUser(
  userId: string,
  orderId: string,
): Promise<OrderDetailView> {
  await advanceOrderLifecycle(orderId);
  const db = await getDb();
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!row) {
    throw new AppError("NOT_FOUND", `Order ${orderId} not found.`, 404);
  }

  const restaurant = await getRestaurantById(row.restaurantId);
  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, row.id));
  const events = (
    await db.select().from(orderEvents).where(eq(orderEvents.orderId, row.id))
  ).sort((a, b) => a.createdAt - b.createdAt);

  const status = row.status as OrderStatus;
  return {
    id: row.id,
    user_id: row.userId,
    restaurant_id: row.restaurantId,
    restaurant_name: restaurant.name,
    status,
    delivery_address: row.deliveryAddress,
    subtotal_inr: row.subtotalInr,
    delivery_fee_inr: row.deliveryFeeInr,
    total_inr: row.totalInr,
    eta_minutes: row.etaMinutes,
    created_at: row.createdAt,
    status_updated_at: row.statusUpdatedAt,
    items: items.map((i) => ({
      dish_id: i.dishId,
      dish_name: i.dishName,
      unit_price: i.unitPrice,
      quantity: i.quantity,
    })),
    timeline: events.map((e) => ({
      from_status: e.fromStatus,
      to_status: e.toStatus,
      note: e.note,
      created_at: e.createdAt,
    })),
    cancellable: CANCELLABLE_STATUSES.includes(status),
  };
}

export async function listOrdersForUser(userId: string): Promise<OrderDetailView[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt));

  return Promise.all(rows.map((row) => getOrderForUser(userId, row.id)));
}

export async function cancelOrderForUser(
  userId: string,
  orderId: string,
  reason?: string,
): Promise<OrderDetailView> {
  await advanceOrderLifecycle(orderId);
  const db = await getDb();
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!row) {
    throw new AppError("NOT_FOUND", `Order ${orderId} not found.`, 404);
  }

  const currentStatus = row.status as OrderStatus;
  if (!CANCELLABLE_STATUSES.includes(currentStatus)) {
    throw new AppError(
      "ORDER_NOT_CANCELLABLE",
      `Order ${orderId} is already ${currentStatus} and cannot be cancelled.`,
      409,
      { status: currentStatus },
    );
  }

  const now = Date.now();
  await db
    .update(orders)
    .set({ status: "CANCELLED", statusUpdatedAt: now })
    .where(eq(orders.id, row.id));

  await db.insert(orderEvents).values({
    id: `oe_${crypto.randomUUID()}`,
    orderId: row.id,
    fromStatus: currentStatus,
    toStatus: "CANCELLED",
    note: reason ? `Cancelled: ${reason}` : STATUS_NOTES.CANCELLED,
    createdAt: now,
  });

  return getOrderForUser(userId, row.id);
}
