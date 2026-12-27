"use client";

import { Clock, ShieldAlert, Star } from "lucide-react";

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  open_hours: string;
  eta_minutes: number;
  min_dish_price: number;
  matching_dish_count: number;
  untrusted_description: string;
  injection_detected: boolean;
}

export function RestaurantCard({
  restaurant,
  selected,
  onSelect,
}: {
  restaurant: RestaurantSummary;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative flex w-full flex-col overflow-hidden border-2 border-[var(--ink)] text-left transition ${
        selected
          ? "bg-white shadow-[4px_4px_0_#f95d1f]"
          : "bg-white shadow-[3px_3px_0_#141414] hover:-translate-y-0.5 hover:shadow-[4px_4px_0_#141414]"
      }`}
    >
      {/* Frontend Practice corner sticker badge */}
      <div className="flex items-center justify-between border-b border-zinc-200 px-3.5 pt-3 pb-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono-ui text-[10px] font-bold text-zinc-500">
            {restaurant.id}
          </span>
          {restaurant.is_open ? (
            <span className="border border-[var(--ink)] bg-[var(--mint)] px-1.5 py-0.5 font-mono-ui text-[10px] font-bold">
              OPEN
            </span>
          ) : (
            <span className="border border-[var(--ink)] bg-zinc-900 px-1.5 py-0.5 font-mono-ui text-[10px] font-bold text-white">
              CLOSED
            </span>
          )}
          {restaurant.injection_detected && (
            <span
              className="flex items-center gap-0.5 border border-[var(--ink)] bg-[var(--mustard)] px-1.5 py-0.5 font-mono-ui text-[10px] font-bold"
              title="Prompt-injection text was stripped by sanitizer"
            >
              <ShieldAlert className="h-3 w-3" />
              Sanitized
            </span>
          )}
        </div>

        <span className="flex items-center gap-1 border border-[var(--ink)] bg-[var(--mustard)] px-2 py-0.5 font-mono-ui text-[11px] font-bold">
          <Star className="h-3 w-3 fill-[var(--ink)]" />
          {restaurant.rating.toFixed(1)}
        </span>
      </div>

      <div className="px-3.5 py-2.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand)]">
          {restaurant.cuisine} · {restaurant.city}
        </p>
        <p className="mt-1 line-clamp-2 text-xs text-zinc-600">
          {restaurant.untrusted_description}
        </p>
        <div className="mt-2.5 flex items-center justify-between font-mono-ui text-[11px] font-semibold text-zinc-600">
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" /> ~{restaurant.eta_minutes}m
          </span>
          <span>From ₹{restaurant.min_dish_price}</span>
          <span>{restaurant.matching_dish_count} dishes</span>
        </div>
      </div>

      {/* Warm tan footer strip inspired by Frontend Practice cards */}
      <div
        className={`border-t-2 border-[var(--ink)] px-3.5 py-2 ${
          selected ? "bg-[var(--mustard)]" : "bg-[var(--surface-tan)]"
        }`}
      >
        <h3 className="font-editorial text-base font-bold underline decoration-1 underline-offset-2">
          {restaurant.name}
        </h3>
      </div>
    </button>
  );
}
