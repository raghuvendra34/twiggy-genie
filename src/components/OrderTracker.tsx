"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Clock, MapPin, XCircle } from "lucide-react";
import { type ClientOrder, apiFetch } from "@/lib/client-api";

const STEPS = [
  { key: "PLACED", label: "Placed" },
  { key: "ACCEPTED", label: "Accepted" },
  { key: "PREPARING", label: "Preparing" },
  { key: "OUT_FOR_DELIVERY", label: "On the way" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

export function OrderTracker({
  orderId,
  initialOrder,
  compact = false,
}: {
  orderId: string;
  initialOrder?: ClientOrder;
  compact?: boolean;
}) {
  const [order, setOrder] = useState<ClientOrder | null>(initialOrder ?? null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const es = new EventSource(`/api/orders/${orderId}/events`);
    es.addEventListener("order", (ev) => {
      try {
        const next = JSON.parse((ev as MessageEvent).data) as ClientOrder;
        setOrder(next);
        setError(null);
      } catch {
        // Ignore malformed frame
      }
    });
    es.addEventListener("done", () => es.close());
    es.onerror = () => {
      es.close();
      apiFetch<{ order: ClientOrder }>(`/api/orders/${orderId}`)
        .then((res) => setOrder(res.order))
        .catch((err: Error) => setError(err.message));
    };
    return () => es.close();
  }, [orderId]);

  async function handleCancel() {
    if (!order) return;
    setCancelling(true);
    setError(null);
    try {
      const res = await apiFetch<{ order: ClientOrder }>(
        `/api/orders/${order.id}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({ reason: "Cancelled by user" }),
        },
      );
      setOrder(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel order.");
    } finally {
      setCancelling(false);
    }
  }

  if (!order) {
    return (
      <div className="editorial-card-sm p-4 text-sm text-[var(--ink-muted)]">
        {error ? `Unable to load order: ${error}` : `Connecting live tracking for ${orderId}...`}
      </div>
    );
  }

  const currentIdx = STEPS.findIndex((s) => s.key === order.status);
  const isCancelled = order.status === "CANCELLED";

  return (
    <div className="editorial-card-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--ink)] bg-[var(--surface-tan)] px-4 py-2.5">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono-ui text-xs font-bold text-zinc-700">{order.id}</span>
            <span
              className={`border border-[var(--ink)] px-2 py-0.5 font-mono-ui text-[10px] font-bold ${
                isCancelled
                  ? "bg-[var(--rose-soft)] text-rose-900"
                  : order.status === "DELIVERED"
                    ? "bg-[var(--mint)] text-[var(--ink)]"
                    : "bg-[var(--mustard)] text-[var(--ink)]"
              }`}
            >
              {order.status.replaceAll("_", " ")}
            </span>
          </div>
          <h4 className="font-editorial mt-0.5 text-base font-bold text-[var(--ink)]">
            {order.restaurant_name} · ₹{order.total_inr}
          </h4>
        </div>
        <div className="flex items-center gap-2">
          {order.cancellable && (
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancel}
              className="border border-[var(--ink)] bg-[var(--rose-soft)] px-2.5 py-1 text-xs font-bold text-rose-900 hover:bg-rose-200 disabled:opacity-50"
            >
              {cancelling ? "Cancelling..." : "Cancel order"}
            </button>
          )}
          {compact && (
            <Link
              href={`/orders/${order.id}`}
              className="border border-[var(--ink)] bg-white px-2.5 py-1 text-xs font-bold text-[var(--ink)] hover:bg-[var(--mustard)]"
            >
              Details
            </Link>
          )}
        </div>
      </div>

      <div className="p-4">
        {isCancelled ? (
          <div className="flex items-center gap-2 border-2 border-[var(--ink)] bg-[var(--rose-soft)] px-3 py-2 text-xs font-semibold text-rose-900">
            <XCircle className="h-4 w-4 shrink-0" />
            Order was cancelled. No further preparation will occur.
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-1.5">
            {STEPS.map((step, idx) => {
              const done = idx <= currentIdx;
              const active = idx === currentIdx;
              return (
                <div key={step.key} className="flex flex-col items-center gap-1.5 text-center">
                  <div
                    className={`flex h-7 w-7 items-center justify-center border-2 border-[var(--ink)] text-[10px] font-bold transition ${
                      done
                        ? "bg-[var(--brand)] text-white"
                        : "bg-[var(--bg)] text-zinc-400"
                    } ${active && order.status !== "DELIVERED" ? "shadow-[2px_2px_0_#141414]" : ""}`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-tight ${
                      done ? "text-[var(--ink)]" : "text-zinc-400"
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {!compact && (
          <div className="mt-4 space-y-2 border-t-2 border-dashed border-zinc-300 pt-3 text-xs text-zinc-700">
            <div className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-[var(--ink)]" />
              <span className="font-medium">{order.delivery_address}</span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-[var(--ink)]" />
              <span className="font-medium">Estimated ETA: {order.eta_minutes} mins</span>
            </div>
            <ul className="mt-3 space-y-1.5 border-t border-zinc-200 pt-2.5">
              {order.timeline.map((ev, i) => (
                <li key={i} className="flex items-center justify-between gap-2 text-xs">
                  <span className="border border-[var(--ink)] bg-[var(--bg)] px-1.5 py-0.5 font-mono-ui text-[10px] font-bold">
                    {ev.to_status}
                  </span>
                  <span className="flex-1 text-zinc-600">{ev.note}</span>
                  <span className="font-mono-ui text-[10px] text-zinc-500">
                    {new Date(ev.created_at).toLocaleTimeString()}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && <p className="mt-2 text-xs font-semibold text-rose-700">{error}</p>}
      </div>
    </div>
  );
}
