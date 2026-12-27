"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  Copy,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
} from "lucide-react";
import {
  type ClientCart,
  type ClientOrder,
  type ClientPreview,
  apiFetch,
} from "@/lib/client-api";

export function CartPanel({
  cart,
  onCartChange,
  onOrderPlaced,
}: {
  cart: ClientCart | null;
  onCartChange: (cart: ClientCart) => void;
  onOrderPlaced: (order: ClientOrder) => void;
}) {
  const [preview, setPreview] = useState<ClientPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [groupCode, setGroupCode] = useState<string | null>(null);
  const [copiedGroup, setCopiedGroup] = useState(false);

  async function updateQty(dishId: string, nextQty: number) {
    setBusy(true);
    setError(null);
    setPreview(null);
    setHighValueAck(false);
    try {
      const res = await apiFetch<{ cart: ClientCart }>(`/api/cart/items/${dishId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity: nextQty }),
      });
      onCartChange(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update cart.");
    } finally {
      setBusy(false);
    }
  }

  async function handleClear() {
    setBusy(true);
    setError(null);
    setPreview(null);
    setHighValueAck(false);
    try {
      const res = await apiFetch<{ cart: ClientCart }>("/api/cart", {
        method: "DELETE",
      });
      onCartChange(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear cart.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateGroup() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ group: { code: string } }>("/api/group-orders", {
        method: "POST",
        body: JSON.stringify({ seed_from_cart: true }),
      });
      setGroupCode(res.group.code);
      setCopiedGroup(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start group order.");
    } finally {
      setBusy(false);
    }
  }

  async function copyGroupLink() {
    if (!groupCode || typeof window === "undefined") return;
    await navigator.clipboard.writeText(`${window.location.origin}/group/${groupCode}`);
    setCopiedGroup(true);
    setTimeout(() => setCopiedGroup(false), 1800);
  }

  async function handlePreview() {
    setBusy(true);
    setError(null);
    setHighValueAck(false);
    try {
      const res = await apiFetch<{ preview: ClientPreview }>("/api/orders/preview", {
        method: "POST",
      });
      setPreview(res.preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePlaceOrder() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ order: ClientOrder }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: preview.confirmation_id,
          high_value_confirmed: preview.requires_high_value_confirmation
            ? highValueAck
            : false,
        }),
      });
      setPreview(null);
      setHighValueAck(false);
      onOrderPlaced(res.order);
      const fresh = await apiFetch<{ cart: ClientCart }>("/api/cart");
      onCartChange(fresh.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order placement failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="editorial-card flex h-full flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b-2 border-[var(--ink)] bg-[var(--surface-tan)] px-4 py-3">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-[var(--ink)]" />
          <h2 className="font-editorial text-lg font-bold text-[var(--ink)]">Live Cart</h2>
          {cart && cart.item_count > 0 && (
            <span className="border border-[var(--ink)] bg-[var(--mustard)] px-2 py-0.5 font-mono-ui text-[11px] font-bold">
              {cart.item_count}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleCreateGroup}
            className="flex items-center gap-1 border border-[var(--ink)] bg-white px-2 py-0.5 text-[11px] font-bold text-[var(--ink)] hover:bg-[var(--mustard)]"
            title="Start a shared group order link for friends"
          >
            <Users className="h-3 w-3" />
            Group
          </button>
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleClear}
              className="flex items-center gap-1 border border-[var(--ink)] bg-white px-2 py-0.5 text-[11px] font-bold text-[var(--ink)] hover:bg-[var(--rose-soft)]"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>
      </div>

      {groupCode && (
        <div className="border-b-2 border-[var(--ink)] bg-[var(--mustard)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center justify-between gap-2 font-bold">
            <span>Share link with friends ({groupCode})</span>
            <button
              type="button"
              onClick={copyGroupLink}
              className="flex items-center gap-1 border border-[var(--ink)] bg-white px-2 py-0.5 text-[10px]"
            >
              <Copy className="h-3 w-3" />
              {copiedGroup ? "Copied" : "Copy"}
            </button>
          </div>
          <Link
            href={`/group/${groupCode}`}
            className="mt-1 inline-block font-mono-ui text-[11px] font-bold underline"
          >
            Open /group/{groupCode} →
          </Link>
        </div>
      )}

      <div className="twiggy-scroll flex-1 overflow-y-auto p-4">
        {!cart || cart.items.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center border-2 border-dashed border-zinc-300 bg-[var(--bg)] p-4 text-center">
            <ShoppingBag className="h-8 w-8 text-zinc-400" />
            <p className="font-editorial mt-2 text-base font-bold text-[var(--ink)]">
              Your cart is empty
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Ask Genie, browse restaurants, or click <strong>Group</strong> to invite friends.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {cart.restaurant && (
              <div className="border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2">
                <div className="font-editorial text-sm font-bold text-[var(--ink)]">
                  {cart.restaurant.name}
                </div>
                <div className="font-mono-ui text-[10px] font-semibold uppercase text-zinc-600">
                  {cart.restaurant.cuisine} · {cart.restaurant.city}
                </div>
              </div>
            )}

            <ul className="divide-y divide-dashed divide-zinc-300">
              {cart.items.map((item) => (
                <li key={item.dish_id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 border border-[var(--ink)] ${
                          item.veg_type === "veg"
                            ? "bg-emerald-500"
                            : item.veg_type === "egg"
                              ? "bg-amber-400"
                              : "bg-rose-500"
                        }`}
                      />
                      <span className="truncate text-xs font-bold text-[var(--ink)]">
                        {item.name}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono-ui text-[10px] text-zinc-500">
                      ₹{item.unit_price} · spice {item.spice_level}/5
                      {item.jain_friendly ? " · JAIN" : ""}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center border border-[var(--ink)] bg-white">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateQty(item.dish_id, item.quantity - 1)}
                        className="p-1 text-[var(--ink)] hover:bg-[var(--mustard)] disabled:opacity-40"
                        aria-label={`Decrease quantity of ${item.name}`}
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center font-mono-ui text-xs font-bold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateQty(item.dish_id, item.quantity + 1)}
                        className="p-1 text-[var(--ink)] hover:bg-[var(--mustard)] disabled:opacity-40"
                        aria-label={`Increase quantity of ${item.name}`}
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="w-12 text-right font-mono-ui text-xs font-bold text-[var(--ink)]">
                      ₹{item.line_total}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="space-y-1.5 border-2 border-[var(--ink)] bg-[var(--bg)] p-3 text-xs">
              <div className="flex justify-between text-zinc-600">
                <span>Subtotal</span>
                <span className="font-mono-ui font-semibold">₹{cart.subtotal_inr}</span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Delivery fee</span>
                <span className="font-mono-ui font-semibold">
                  {cart.delivery_fee_inr === 0 ? "FREE" : `₹${cart.delivery_fee_inr}`}
                </span>
              </div>
              <div className="flex justify-between border-t-2 border-dashed border-zinc-400 pt-1.5 text-sm font-bold text-[var(--ink)]">
                <span>Total</span>
                <span className="font-mono-ui">₹{cart.total_inr}</span>
              </div>
              <div className="flex items-center gap-1.5 pt-1 font-mono-ui text-[11px] text-zinc-600">
                <Clock className="h-3 w-3" /> ETA ~{cart.eta_minutes} mins
              </div>
              <div className="flex items-start gap-1.5 text-[11px] text-zinc-600">
                <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{cart.delivery_address}</span>
              </div>
            </div>

            {cart.exceeds_default_budget && (
              <div className="flex items-start gap-2 border-2 border-[var(--ink)] bg-[var(--mustard)] px-3 py-2 text-xs font-semibold text-[var(--ink)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>₹{cart.budget_delta_inr} above your default budget.</span>
              </div>
            )}

            {preview && (
              <div className="space-y-2.5 border-2 border-[var(--ink)] bg-[var(--mint)] p-3 text-xs shadow-[3px_3px_0_#141414]">
                <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
                  <ShieldCheck className="h-4 w-4" />
                  Order preview ready
                </div>
                <div className="border border-[var(--ink)] bg-white px-2 py-1 font-mono-ui text-[10px] font-semibold">
                  confirmation_id: {preview.confirmation_id}
                </div>
                <div className="text-[var(--ink)]">
                  Locked total: <strong>₹{preview.total_inr}</strong> (valid{" "}
                  {Math.round(preview.expires_in_seconds / 60)} min)
                </div>

                {preview.requires_high_value_confirmation && (
                  <label className="flex cursor-pointer items-start gap-2 border border-[var(--ink)] bg-[var(--mustard)] p-2 font-semibold text-[var(--ink)]">
                    <input
                      type="checkbox"
                      checked={highValueAck}
                      onChange={(e) => setHighValueAck(e.target.checked)}
                      className="mt-0.5 accent-[var(--brand)]"
                    />
                    <span>
                      Second confirmation required: I confirm placing this high-value order of{" "}
                      <strong>₹{preview.total_inr}</strong> (over ₹2,000).
                    </span>
                  </label>
                )}

                <button
                  type="button"
                  disabled={
                    busy ||
                    (preview.requires_high_value_confirmation && !highValueAck)
                  }
                  onClick={handlePlaceOrder}
                  className="editorial-btn w-full bg-[var(--brand)] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {busy ? "Placing order..." : `Confirm & Place Order · ₹${preview.total_inr}`}
                </button>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="mt-3 border-2 border-[var(--ink)] bg-[var(--rose-soft)] px-3 py-2 text-xs font-semibold text-rose-900">
            {error}
          </div>
        )}
      </div>

      {cart && cart.items.length > 0 && !preview && (
        <div className="border-t-2 border-[var(--ink)] bg-white p-4">
          <button
            type="button"
            disabled={busy}
            onClick={handlePreview}
            className="editorial-btn w-full bg-[var(--brand)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            {busy ? "Checking guardrails..." : `Preview Order · ₹${cart.total_inr}`}
          </button>
        </div>
      )}
    </aside>
  );
}
