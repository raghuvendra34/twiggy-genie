"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Flame,
  Plus,
  ShoppingBag,
  Trash2,
  Users,
} from "lucide-react";
import { apiFetch } from "@/lib/client-api";

interface GroupItem {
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
}

interface GroupPayload {
  group: {
    id: string;
    code: string;
    title: string;
    status: "OPEN" | "LOCKED" | "ORDERED" | "CANCELLED";
    host_name: string;
    city: string;
    restaurant: {
      id: string;
      name: string;
      city: string;
      cuisine: string;
      is_open: boolean;
    } | null;
    items: GroupItem[];
    participant_count: number;
    item_count: number;
    subtotal_inr: number;
    delivery_fee_inr: number;
    total_inr: number;
  };
  menu: Array<{
    id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    price: number;
    rating: number;
  }>;
  restaurants: Array<{
    id: string;
    name: string;
    cuisine: string;
    rating: number;
    description: string;
  }>;
}

export default function GroupOrderPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = params.code;

  const [data, setData] = useState<GroupPayload | null>(null);
  const [selectedRestId, setSelectedRestId] = useState<string>("");
  const [participantName, setParticipantName] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSignedInHost, setIsSignedInHost] = useState(false);

  const loadGroup = useCallback(async (restOverride?: string) => {
    const query = restOverride ? `?restaurantId=${encodeURIComponent(restOverride)}` : "";
    const res = await apiFetch<GroupPayload>(`/api/group-orders/${code}${query}`);
    setData(res);
    if (res.group.restaurant?.id) {
      setSelectedRestId(res.group.restaurant.id);
    } else if (!restOverride && res.restaurants[0] && !selectedRestId) {
      setSelectedRestId(res.restaurants[0].id);
    }
  }, [code, selectedRestId]);

  useEffect(() => {
    void loadGroup().catch((e: Error) => setError(e.message));
    apiFetch("/api/auth/me")
      .then(() => setIsSignedInHost(true))
      .catch(() => setIsSignedInHost(false));
  }, [loadGroup]);

  // Live poll every 4s so friends see updates automatically
  useEffect(() => {
    const timer = setInterval(() => {
      void loadGroup(selectedRestId || undefined).catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [loadGroup, selectedRestId]);

  async function handleAddDish(dishId: string) {
    const name = participantName.trim();
    if (!name) {
      setError("Enter your name first so everyone knows whose dish it is.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/group-orders/${code}/items`, {
        method: "POST",
        body: JSON.stringify({
          participant_name: name,
          dish_id: dishId,
          quantity: 1,
        }),
      });
      await loadGroup(selectedRestId || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add dish.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveItem(itemId: string) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/group-orders/${code}/items`, {
        method: "DELETE",
        body: JSON.stringify({ item_id: itemId }),
      });
      await loadGroup(selectedRestId || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove dish.");
    } finally {
      setBusy(false);
    }
  }

  async function handleHostCheckout(skipUnsafe = false) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/group-orders/${code}/checkout`, {
        method: "POST",
        body: JSON.stringify({ skip_unsafe: skipUnsafe }),
      });
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout import failed.");
    } finally {
      setBusy(false);
    }
  }

  async function copyShareLink() {
    if (typeof window === "undefined") return;
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] font-mono-ui text-sm font-bold text-[var(--ink)]">
        {error ? error : `LOADING GROUP ORDER ${code}...`}
      </div>
    );
  }

  const { group, menu, restaurants } = data;
  const hasUnsafeItems = group.items.some((i) => !i.host_safe);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <header className="border-b-2 border-[var(--ink)] bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-1 border border-[var(--ink)] bg-[var(--bg)] px-2.5 py-1 text-xs font-bold hover:bg-[var(--mustard)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Twiggy Genie
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-editorial text-xl font-bold">{group.title}</h1>
                <span className="border border-[var(--ink)] bg-[var(--mustard)] px-2 py-0.5 font-mono-ui text-[10px] font-bold">
                  {group.code}
                </span>
                <span className="border border-[var(--ink)] bg-[var(--mint)] px-2 py-0.5 font-mono-ui text-[10px] font-bold">
                  {group.status}
                </span>
              </div>
              <p className="font-mono-ui text-[11px] text-zinc-600">
                Hosted by {group.host_name} · {group.city} · {group.participant_count} participant(s)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={copyShareLink}
            className="editorial-btn flex items-center gap-1.5 bg-[var(--mustard)] px-3.5 py-1.5 text-xs font-bold"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Link copied!" : "Copy invite link"}
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_370px]">
        {/* Left: Friend Entry + Menu Picker */}
        <section className="space-y-4">
          <div className="editorial-card-sm space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="min-w-[200px] flex-1 space-y-1 text-xs font-bold uppercase tracking-wide">
                Your Name (no login needed)
                <input
                  value={participantName}
                  onChange={(e) => setParticipantName(e.target.value)}
                  placeholder="e.g. Rohan"
                  className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal focus:bg-white focus:outline-none"
                />
              </label>

              {!group.restaurant && (
                <label className="min-w-[220px] flex-1 space-y-1 text-xs font-bold uppercase tracking-wide">
                  Pick Kitchen ({group.city})
                  <select
                    value={selectedRestId}
                    onChange={(e) => {
                      setSelectedRestId(e.target.value);
                      void loadGroup(e.target.value);
                    }}
                    className="w-full border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-sm font-normal"
                  >
                    {restaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.cuisine} · ★{r.rating})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {group.restaurant && (
              <div className="border-t border-dashed border-zinc-300 pt-2 text-xs font-semibold text-zinc-700">
                Kitchen locked to: <strong>{group.restaurant.name}</strong> ({group.restaurant.cuisine})
              </div>
            )}
          </div>

          {error && (
            <div className="border-2 border-[var(--ink)] bg-[var(--rose-soft)] px-3 py-2 text-xs font-bold text-rose-900">
              {error}
            </div>
          )}

          <div className="editorial-card overflow-hidden">
            <div className="border-b-2 border-[var(--ink)] bg-[var(--surface-tan)] px-4 py-3 font-editorial text-lg font-bold">
              Menu — Tap Add to join this group cart
            </div>
            <ul className="divide-y divide-dashed divide-zinc-300 p-4">
              {menu.map((dish) => (
                <li key={dish.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold">{dish.name}</span>
                      <span className="border border-[var(--ink)] bg-[var(--bg)] px-1.5 py-0.5 font-mono-ui text-[10px] font-bold">
                        {dish.veg_type.toUpperCase()}
                      </span>
                      {dish.jain_friendly && (
                        <span className="border border-[var(--ink)] bg-[var(--mint)] px-1.5 py-0.5 font-mono-ui text-[10px] font-bold">
                          JAIN
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 font-mono-ui text-[11px] text-zinc-600">
                      <span className="font-bold text-[var(--ink)]">₹{dish.price}</span>
                      <span className="flex items-center gap-0.5">
                        <Flame className="h-3 w-3 text-[var(--brand)]" />
                        {dish.spice_level}/5
                      </span>
                      {dish.allergens.length > 0 && (
                        <span className="text-rose-700">
                          Allergens: {dish.allergens.join(", ")}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || group.status !== "OPEN"}
                    onClick={() => void handleAddDish(dish.id)}
                    className="editorial-btn flex items-center gap-1 bg-white px-3 py-1.5 text-xs font-bold hover:bg-[var(--mustard)] disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Right: Shared Group Cart */}
        <aside className="editorial-card flex h-fit flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b-2 border-[var(--ink)] bg-[var(--surface-tan)] px-4 py-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              <h2 className="font-editorial text-lg font-bold">Group Bag</h2>
            </div>
            <span className="border border-[var(--ink)] bg-[var(--mustard)] px-2 py-0.5 font-mono-ui text-[11px] font-bold">
              {group.item_count} items
            </span>
          </div>

          <div className="space-y-3 p-4">
            {group.items.length === 0 ? (
              <div className="border-2 border-dashed border-zinc-300 bg-[var(--bg)] p-6 text-center text-xs text-zinc-500">
                <ShoppingBag className="mx-auto mb-2 h-6 w-6 text-zinc-400" />
                Waiting for friends to add dishes...
              </div>
            ) : (
              <ul className="divide-y divide-dashed divide-zinc-300">
                {group.items.map((item) => (
                  <li key={item.id} className="py-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="border border-[var(--ink)] bg-[var(--mustard)] px-1.5 py-0.5 font-mono-ui text-[10px] font-bold">
                          {item.participant_name}
                        </span>
                        <div className="mt-1 font-bold">
                          {item.quantity} × {item.dish_name}
                        </div>
                        {!item.host_safe && (
                          <div className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            Host guardrail: {item.host_blocked_reasons.join("; ")}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-ui font-bold">₹{item.line_total}</span>
                        {group.status === "OPEN" && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveItem(item.id)}
                            className="p-1 text-zinc-500 hover:text-rose-700"
                            aria-label="Remove item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-1 border-2 border-[var(--ink)] bg-[var(--bg)] p-3 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono-ui font-bold">₹{group.subtotal_inr}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery</span>
                <span className="font-mono-ui font-bold">
                  {group.delivery_fee_inr === 0 ? "FREE" : `₹${group.delivery_fee_inr}`}
                </span>
              </div>
              <div className="flex justify-between border-t-2 border-dashed border-zinc-400 pt-1 text-sm font-bold">
                <span>Total</span>
                <span className="font-mono-ui">₹{group.total_inr}</span>
              </div>
            </div>

            {isSignedInHost && group.items.length > 0 && (
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={busy || hasUnsafeItems}
                  onClick={() => void handleHostCheckout(false)}
                  className="editorial-btn w-full bg-[var(--brand)] py-2.5 text-xs font-bold text-white disabled:opacity-40"
                >
                  {hasUnsafeItems
                    ? "Host guardrails flagged an item"
                    : "Host: Import to Cart & Checkout"}
                </button>
                {hasUnsafeItems && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleHostCheckout(true)}
                    className="editorial-btn w-full bg-[var(--mustard)] py-2 text-xs font-bold text-[var(--ink)]"
                  >
                    Import only host-safe items & Checkout
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
