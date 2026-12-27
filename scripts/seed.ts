import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { getDb, resetDbForTests } from "@/lib/db";
import { dishes, restaurants, users } from "@/lib/db/schema";

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export async function seedDatabase(datasetDir?: string): Promise<{
  restaurantsCount: number;
  dishesCount: number;
}> {
  const resolvedDir =
    datasetDir ?? path.resolve(process.cwd(), "data", "twiggy_genie_v1");

  const restaurantsRaw = JSON.parse(
    fs.readFileSync(path.join(resolvedDir, "restaurants.json"), "utf8"),
  ) as RawRestaurant[];
  const dishesRaw = JSON.parse(
    fs.readFileSync(path.join(resolvedDir, "dishes.json"), "utf8"),
  ) as RawDish[];

  const db = await getDb();

  await db.transaction(async (tx) => {
    for (let i = 0; i < restaurantsRaw.length; i += 40) {
      const chunk = restaurantsRaw.slice(i, i + 40);
      await tx
        .insert(restaurants)
        .values(
          chunk.map((r) => ({
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.description,
            lat: r.lat,
            lng: r.lng,
            rating: r.rating,
            openHours: r.open_hours,
            isOpen: r.is_open,
            priceBand: r.price_band,
          })),
        )
        .onConflictDoUpdate({
          target: restaurants.id,
          set: {
            name: sql`excluded.name`,
            city: sql`excluded.city`,
            cuisine: sql`excluded.cuisine`,
            description: sql`excluded.description`,
            lat: sql`excluded.lat`,
            lng: sql`excluded.lng`,
            rating: sql`excluded.rating`,
            openHours: sql`excluded.open_hours`,
            isOpen: sql`excluded.is_open`,
            priceBand: sql`excluded.price_band`,
          },
        });
    }

    for (let i = 0; i < dishesRaw.length; i += 250) {
      const chunk = dishesRaw.slice(i, i + 250);
      await tx
        .insert(dishes)
        .values(
          chunk.map((d) => ({
            id: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergensJson: JSON.stringify(d.allergens.map((a) => a.toLowerCase())),
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
          })),
        )
        .onConflictDoUpdate({
          target: dishes.id,
          set: {
            restaurantId: sql`excluded.restaurant_id`,
            name: sql`excluded.name`,
            vegType: sql`excluded.veg_type`,
            jainFriendly: sql`excluded.jain_friendly`,
            spiceLevel: sql`excluded.spice_level`,
            allergensJson: sql`excluded.allergens_json`,
            price: sql`excluded.price`,
            prepMinutes: sql`excluded.prep_minutes`,
            rating: sql`excluded.rating`,
          },
        });
    }

    const [demoExists] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, "demo@twiggy.app"))
      .limit(1);

    if (!demoExists) {
      const hash = bcrypt.hashSync("twiggy123", 10);
      await tx.insert(users).values({
        id: "usr_demo",
        email: "demo@twiggy.app",
        passwordHash: hash,
        name: "Aarav Sharma",
        isEval: false,
        city: "Bengaluru",
        address: "100 Feet Road, Indiranagar, Bengaluru",
        lat: 12.9716,
        lng: 77.5946,
        diet: "veg",
        allergensJson: JSON.stringify(["peanut"]),
        defaultBudget: 500,
        createdAt: Date.now(),
      });
    }
  });

  return {
    restaurantsCount: restaurantsRaw.length,
    dishesCount: dishesRaw.length,
  };
}

const isDirectRun =
  typeof process.argv[1] === "string" &&
  process.argv[1].endsWith(`${path.sep}seed.ts`);

if (isDirectRun) {
  seedDatabase()
    .then(async (result) => {
      console.log(
        `Seeded Twiggy Genie Postgres DB: ${result.restaurantsCount} restaurants, ${result.dishesCount} dishes.`,
      );
      console.log("Demo account: demo@twiggy.app / twiggy123");
      await resetDbForTests();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
