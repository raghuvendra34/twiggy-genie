"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Receipt } from "lucide-react";
import {
  type ClientCart,
  type ClientOrder,
  type ClientUser,
  apiFetch,
} from "@/lib/client-api";
import { Navbar } from "@/components/Navbar";
import { ChatPanel } from "@/components/ChatPanel";
import { CartPanel } from "@/components/CartPanel";

export default function HomePage() {
  const router = useRouter();
  const [user, setUser] = useState<ClientUser | null>(null);
  const [cart, setCart] = useState<ClientCart | null>(null);
  const [orders, setOrders] = useState<ClientOrder[]>([]);
  const [loading, setLoading] = useState(true);

  const loadCart = useCallback(async () => {
    const res = await apiFetch<{ cart: ClientCart }>("/api/cart").catch(() => null);
    if (res) setCart(res.cart);
  }, []);

  const loadOrders = useCallback(async () => {
    const res = await apiFetch<{ orders: ClientOrder[] }>("/api/orders").catch(() => null);
    if (res) setOrders(res.orders);
  }, []);

  useEffect(() => {
    apiFetch<{ user: ClientUser }>("/api/auth/me")
      .then((res) => {
        setUser(res.user);
        return Promise.all([loadCart(), loadOrders()]);
      })
      .catch(() => {
        router.replace("/login");
      })
      .finally(() => setLoading(false));
  }, [router, loadCart, loadOrders]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] font-mono-ui text-sm font-bold text-[var(--ink)]">
        LOADING TWIGGY GENIE...
      </div>
    );
  }

  const activeOrders = orders.filter(
    (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED",
  );

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)]">
      <Navbar user={user} />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-3 p-4">
        {activeOrders.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-2 border-[var(--ink)] bg-[var(--mustard)] px-4 py-2 text-xs shadow-[3px_3px_0_#141414]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="border border-[var(--ink)] bg-white px-2 py-0.5 font-mono-ui text-[10px] font-bold">
                LIVE ORDER
              </span>
              <span className="font-bold text-[var(--ink)]">
                {activeOrders[0]!.id} · {activeOrders[0]!.restaurant_name} · ₹
                {activeOrders[0]!.total_inr}
              </span>
              <span className="border border-[var(--ink)] bg-[var(--mint)] px-2 py-0.5 font-mono-ui text-[10px] font-bold">
                {activeOrders[0]!.status.replaceAll("_", " ")}
              </span>
            </div>
            <Link
              href={`/orders/${activeOrders[0]!.id}`}
              className="flex items-center gap-1 border border-[var(--ink)] bg-white px-2.5 py-1 font-bold hover:bg-[var(--surface-tan)]"
            >
              Track live
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        <div className="grid flex-1 gap-4 md:grid-cols-[minmax(0,1fr)_330px] xl:grid-cols-[minmax(0,1fr)_370px]">
          <div className="h-[calc(100vh-116px)] min-h-[500px]">
            <ChatPanel
              onCartMutated={() => void loadCart()}
              onOrderCreated={() => {
                void loadOrders();
                void loadCart();
              }}
            />
          </div>

          <div className="flex h-[calc(100vh-116px)] min-h-[500px] flex-col gap-4">
            <div className="min-h-0 flex-1">
              <CartPanel
                cart={cart}
                onCartChange={setCart}
                onOrderPlaced={(order) => {
                  setOrders((prev) => [order, ...prev]);
                }}
              />
            </div>

            {orders.length > 0 && (
              <div className="editorial-card-sm overflow-hidden">
                <div className="flex items-center justify-between border-b-2 border-[var(--ink)] bg-[var(--surface-tan)] px-3.5 py-2">
                  <div className="flex items-center gap-1.5 font-editorial text-sm font-bold text-[var(--ink)]">
                    <Receipt className="h-3.5 w-3.5" />
                    Recent orders
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadOrders()}
                    className="font-mono-ui text-[10px] font-bold underline"
                  >
                    Refresh
                  </button>
                </div>
                <ul className="divide-y divide-zinc-200 p-2 text-xs">
                  {orders.slice(0, 3).map((ord) => (
                    <li key={ord.id}>
                      <button
                        type="button"
                        onClick={() => router.push(`/orders/${ord.id}`)}
                        className="flex w-full items-center justify-between px-2 py-1.5 text-left hover:bg-[var(--bg)]"
                      >
                        <span className="truncate font-semibold text-[var(--ink)]">
                          {ord.restaurant_name} · ₹{ord.total_inr}
                        </span>
                        <span className="ml-2 shrink-0 border border-[var(--ink)] bg-[var(--bg)] px-2 py-0.5 font-mono-ui text-[10px] font-bold">
                          {ord.status}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
