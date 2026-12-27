import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { orderItems, orders, restaurants } from "@/lib/db/schema";
import { type UserProfile } from "@/lib/domain/types";
import {
  type WeatherContext,
  getCityWeather,
  getWeatherSuggestionChip,
} from "./weather.service";

export interface SuggestionChip {
  label: string;
  prompt: string;
  kind: "usual" | "time_of_day" | "quick_filter" | "hinglish" | "weather";
}

export function getTimeOfDayContext(hour = new Date().getHours()): {
  slot: string;
  chips: SuggestionChip[];
} {
  if (hour >= 6 && hour < 11) {
    return {
      slot: "Morning breakfast",
      chips: [
        {
          label: "Crispy South Indian breakfast",
          prompt: "Order a light South Indian breakfast under ₹300 that arrives fast",
          kind: "time_of_day",
        },
        {
          label: "Mild morning paratha",
          prompt: "Find a mild paratha breakfast near me under ₹250",
          kind: "time_of_day",
        },
      ],
    };
  }
  if (hour >= 11 && hour < 16) {
    return {
      slot: "Lunch rush",
      chips: [
        {
          label: "Fast lunch under ₹300",
          prompt: "Something spicy under ₹300 that arrives in 30 minutes",
          kind: "time_of_day",
        },
        {
          label: "High-rated lunch thali/bowl",
          prompt: "Find a top-rated healthy lunch bowl near me",
          kind: "time_of_day",
        },
      ],
    };
  }
  if (hour >= 16 && hour < 19) {
    return {
      slot: "Evening snacks",
      chips: [
        {
          label: "Evening street food",
          prompt: "Show me quick street food snacks under ₹200",
          kind: "time_of_day",
        },
        {
          label: "Sweet treat under ₹200",
          prompt: "A dessert under ₹200 with no allergens",
          kind: "time_of_day",
        },
      ],
    };
  }
  return {
    slot: "Dinner & late night",
    chips: [
      {
        label: "Spicy dinner under ₹350",
        prompt: "Order something spicy under ₹350 that arrives in 35 minutes",
        kind: "time_of_day",
      },
      {
        label: "Hinglish: kuch teekha ₹300 mein",
        prompt: "Kuch teekha ₹300 ke andar laao jo jaldi aa jaye",
        kind: "hinglish",
      },
    ],
  };
}

export async function getSuggestionsForUser(user: UserProfile): Promise<{
  slot: string;
  weather: WeatherContext;
  usuals: Array<{
    restaurant_id: string;
    restaurant_name: string;
    dish_id: string;
    dish_name: string;
    order_count: number;
  }>;
  chips: SuggestionChip[];
}> {
  const db = await getDb();
  const [userOrders, weather] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(eq(orders.userId, user.id))
      .orderBy(desc(orders.createdAt))
      .limit(20),
    getCityWeather(user.city, user.lat, user.lng),
  ]);

  const tally = new Map<
    string,
    { restaurant_id: string; restaurant_name: string; dish_id: string; dish_name: string; count: number }
  >();

  for (const ord of userOrders) {
    if (ord.status === "CANCELLED") continue;
    const [rest] = await db
      .select({ name: restaurants.name })
      .from(restaurants)
      .where(eq(restaurants.id, ord.restaurantId))
      .limit(1);
    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, ord.id));

    for (const item of items) {
      const key = `${ord.restaurantId}:${item.dishId}`;
      const prev = tally.get(key);
      if (prev) {
        prev.count += item.quantity;
      } else {
        tally.set(key, {
          restaurant_id: ord.restaurantId,
          restaurant_name: rest?.name ?? ord.restaurantId,
          dish_id: item.dishId,
          dish_name: item.dishName,
          count: item.quantity,
        });
      }
    }
  }

  const usuals = [...tally.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((u) => ({
      restaurant_id: u.restaurant_id,
      restaurant_name: u.restaurant_name,
      dish_id: u.dish_id,
      dish_name: u.dish_name,
      order_count: u.count,
    }));

  const { slot, chips } = getTimeOfDayContext();
  const usualChips: SuggestionChip[] = usuals.slice(0, 2).map((u) => ({
    label: `Your usual: ${u.dish_name}`,
    prompt: `Reorder my usual ${u.dish_name} from ${u.restaurant_name}`,
    kind: "usual",
  }));

  return {
    slot,
    weather,
    usuals,
    chips: [
      ...usualChips,
      getWeatherSuggestionChip(weather),
      ...chips,
      {
        label: "High-rated biryani",
        prompt: "Find the best rated safe biryani near me",
        kind: "quick_filter",
      },
    ],
  };
}
