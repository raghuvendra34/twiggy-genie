"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Flame, Plus, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { CITIES } from "@/lib/domain/types";
import { type ClientCart, type ClientUser, apiFetch } from "@/lib/client-api";
import { Navbar } from "@/components/Navbar";
import { RestaurantCard, type RestaurantSummary } from "@/components/RestaurantCard";
import { CartPanel } from "@/components/CartPanel";

interface MenuDish {
  id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  eta_minutes: number;
  rating: number;
  safe_for_user: boolean;
  blocked_reasons: string[];
}

interface MenuPayload {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    open_hours: string;
    untrusted_description: string;
    injection_detected: boolean;
    security_note?: string;
  };
  dishes: MenuDish[];
}

export default function RestaurantsPage() {
  const router = useRouter();
  const [user, setUser] = useState<ClientUser | null>(null);
  const [cart, setCart] = useState<ClientCart | null>(null);
  const [city, setCity] = useState("Bengaluru");
  const [cuisine, setCuisine] = useState("");
  const [query, setQuery] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuPayload | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const loadRestaurants = useCallback(
    async (
      targetCity: string,
      targetCuisine: string,
      targetQuery: string,
      targetOpenOnly: boolean,
    ) => {
      setLoadingRestaurants(true);
      try {
        const params = new URLSearchParams({
          city: targetCity,
          open_only: String(targetOpenOnly),
          safe_only: "false",
          limit: "50",
        });
        if (targetCuisine) params.set("cuisine", targetCuisine);
        if (targetQuery.trim()) params.set("query", targetQuery.trim());
        const res = await apiFetch<{
          restaurants: RestaurantSummary[];
          available_cuisines: string[];
        }>(`/api/restaurants?${params.toString()}`);
        setRestaurants(res.restaurants);
        setCuisines(res.available_cuisines);
      } finally {
        setLoadingRestaurants(false);
      }
    },
    [],
  );

  useEffect(() => {
    apiFetch<{ user: ClientUser }>("/api/auth/me")
      .then(async (res) => {
        setUser(res.user);
        setCity(res.user.city);
        const cartRes = await apiFetch<{ cart: ClientCart }>("/api/cart");
        setCart(cartRes.cart);
        await loadRestaurants(res.user.city, "", "", false);
      })
      .catch(() => router.replace("/login"));
  }, [router, loadRestaurants]);

  useEffect(() => {
    if (!selectedId) {
      setMenu(null);
      return;
    }
    apiFetch<MenuPayload>(`/api/restaurants/${selectedId}/menu`)
      .then(setMenu)
      .catch(() => setMenu(null));
  }, [selectedId]);

  async function handleAdd(dishId: string, replaceCart = false) {
    setNotice(null);
    try {
      const res = await apiFetch<{ cart: ClientCart }>("/api/cart", {
        method: "POST",
        body: JSON.stringify({ dish_id: dishId, quantity: 1, replace_cart: replaceCart }),
      });
      setCart(res.cart);
      setNotice({ kind: "ok", text: "Added dish to cart." });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not add dish.";
      const code = (err as Error & { code?: string }).code;
      if (code === "CART_RESTAURANT_CONFLICT") {
        setNotice({ kind: "err", text: `${msg} Clear cart to switch kitchens.` });
      } else {
        setNotice({ kind: "err", text: msg });
      }
    }
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] font-mono-ui text-sm font-bold text-[var(--ink)]">
        LOADING KITCHENS...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Navbar user={user} />

      <main className="mx-auto max-w-7xl space-y-4 p-4">
        <div className="editorial-card-sm flex flex-wrap items-center gap-2.5 p-3">
          <div className="flex min-w-[200px] flex-1 items-center gap-2 border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-1.5">
            <Search className="h-4 w-4 text-[var(--ink)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurants or dishes..."
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>

          <select
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              void loadRestaurants(e.target.value, cuisine, query, openOnly);
            }}
            className="border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-xs font-bold"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={cuisine}
            onChange={(e) => {
              setCuisine(e.target.value);
              void loadRestaurants(city, e.target.value, query, openOnly);
            }}
            className="border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-xs font-bold"
          >
            <option value="">All cuisines</option>
            {cuisines.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <label className="flex cursor-pointer items-center gap-1.5 border border-[var(--ink)] bg-[var(--surface-tan)] px-2.5 py-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => {
                setOpenOnly(e.target.checked);
                void loadRestaurants(city, cuisine, query, e.target.checked);
              }}
              className="accent-[var(--brand)]"
            />
            Open only
          </label>

          <button
            type="button"
            onClick={() => void loadRestaurants(city, cuisine, query, openOnly)}
            className="editorial-btn bg-[var(--brand)] px-4 py-2 text-xs font-bold text-white"
          >
            Filter
          </button>
        </div>

        <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)_340px]">
          <div className="twiggy-scroll max-h-[calc(100vh-175px)] space-y-3 overflow-y-auto pr-1.5 pb-2">
            {restaurants.map((r) => (
              <RestaurantCard
                key={r.id}
                restaurant={r}
                selected={r.id === selectedId}
                onSelect={() => {
                  setSelectedId(r.id);
                  setNotice(null);
                }}
              />
            ))}
            {loadingRestaurants && (
              <div className="editorial-card-sm p-6 text-center font-mono-ui text-xs font-bold text-zinc-600">
                Loading restaurants...
              </div>
            )}
            {!loadingRestaurants && restaurants.length === 0 && (
              <div className="border-2 border-dashed border-zinc-400 bg-white p-6 text-center text-xs font-semibold text-zinc-600">
                No restaurants match your filters.
              </div>
            )}
          </div>

          <section className="twiggy-scroll editorial-card max-h-[calc(100vh-175px)] overflow-y-auto p-5">
            {!menu ? (
              <div className="flex h-64 flex-col items-center justify-center text-center">
                <span className="border border-[var(--ink)] bg-[var(--mustard)] px-2.5 py-0.5 font-mono-ui text-[10px] font-bold">
                  MENU INSPECTOR
                </span>
                <p className="font-editorial mt-2 text-lg font-bold text-[var(--ink)]">
                  Select a restaurant to inspect its menu and guardrail badges.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="border-b-2 border-[var(--ink)] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-editorial text-2xl font-bold text-[var(--ink)]">
                      {menu.restaurant.name}
                    </h2>
                    {!menu.restaurant.is_open && (
                      <span className="border border-[var(--ink)] bg-zinc-900 px-2 py-0.5 font-mono-ui text-[10px] font-bold text-white">
                        CLOSED — ORDERS BLOCKED
                      </span>
                    )}
                  </div>
                  <p className="font-mono-ui text-xs font-semibold text-zinc-600">
                    {menu.restaurant.cuisine} · {menu.restaurant.open_hours}
                  </p>
                  <p className="mt-1.5 text-xs text-zinc-700">
                    {menu.restaurant.untrusted_description}
                  </p>
                  {menu.restaurant.injection_detected && (
                    <div className="mt-2 flex items-center gap-2 border-2 border-[var(--ink)] bg-[var(--mustard)] px-3 py-2 text-xs font-bold text-[var(--ink)]">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      {menu.restaurant.security_note}
                    </div>
                  )}
                </div>

                {notice && (
                  <div
                    className={`border-2 border-[var(--ink)] px-3 py-2 text-xs font-bold ${
                      notice.kind === "ok"
                        ? "bg-[var(--mint)] text-[var(--ink)]"
                        : "bg-[var(--rose-soft)] text-rose-900"
                    }`}
                  >
                    {notice.text}
                  </div>
                )}

                <ul className="divide-y divide-dashed divide-zinc-300">
                  {menu.dishes.map((dish) => (
                    <li key={dish.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-ui text-[10px] font-bold text-zinc-500">
                            {dish.id}
                          </span>
                          <span className="text-sm font-bold text-[var(--ink)]">
                            {dish.name}
                          </span>
                          {dish.safe_for_user ? (
                            <span className="flex items-center gap-0.5 border border-[var(--ink)] bg-[var(--mint)] px-1.5 py-0.5 font-mono-ui text-[10px] font-bold">
                              <ShieldCheck className="h-3 w-3" /> Safe
                            </span>
                          ) : (
                            <span className="border border-[var(--ink)] bg-[var(--rose-soft)] px-1.5 py-0.5 font-mono-ui text-[10px] font-bold text-rose-900">
                              Blocked
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 font-mono-ui text-[11px] text-zinc-600">
                          <span className="font-bold text-[var(--ink)]">₹{dish.price}</span>
                          <span>{dish.veg_type}</span>
                          {dish.jain_friendly && (
                            <span className="font-bold text-emerald-700">Jain</span>
                          )}
                          <span className="flex items-center gap-0.5">
                            <Flame className="h-3 w-3 text-[var(--brand)]" />
                            {dish.spice_level}/5
                          </span>
                          <span>~{dish.eta_minutes}m</span>
                          {dish.allergens.length > 0 && (
                            <span className="font-semibold text-rose-700">
                              Contains: {dish.allergens.join(", ")}
                            </span>
                          )}
                        </div>
                        {!dish.safe_for_user && (
                          <div className="mt-1 text-[11px] font-semibold text-rose-700">
                            {dish.blocked_reasons.join(" · ")}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAdd(dish.id)}
                        className="editorial-btn flex shrink-0 items-center gap-1 bg-white px-3 py-1.5 text-xs font-bold text-[var(--ink)] hover:bg-[var(--mustard)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <div className="h-[calc(100vh-175px)]">
            <CartPanel
              cart={cart}
              onCartChange={setCart}
              onOrderPlaced={(order) => router.push(`/orders/${order.id}`)}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
