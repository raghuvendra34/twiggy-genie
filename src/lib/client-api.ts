export interface ClientUser {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  defaultBudget: number;
}

export interface ClientCart {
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

export interface ClientPreview {
  confirmation_id: string;
  expires_at: string;
  expires_in_seconds: number;
  subtotal_inr: number;
  delivery_fee_inr: number;
  total_inr: number;
  eta_minutes: number;
  delivery_address: string;
  default_budget_inr: number;
  exceeds_default_budget: boolean;
  budget_delta_inr: number;
  requires_high_value_confirmation: boolean;
  high_value_threshold_inr: number;
  message: string;
}

export interface ClientOrder {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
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

export async function apiFetch<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    credentials: "include",
    cache: "no-store",
  });

  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };

  if (!response.ok) {
    const err = new Error(data.error ?? `Request failed (${response.status})`);
    (err as Error & { status?: number; code?: string }).status = response.status;
    (err as Error & { status?: number; code?: string }).code = data.code;
    throw err;
  }

  return data;
}
