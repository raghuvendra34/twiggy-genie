"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { type ClientUser, apiFetch } from "@/lib/client-api";
import { Navbar } from "@/components/Navbar";
import { OrderTracker } from "@/components/OrderTracker";

export default function OrderDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [user, setUser] = useState<ClientUser | null>(null);

  useEffect(() => {
    apiFetch<{ user: ClientUser }>("/api/auth/me")
      .then((res) => setUser(res.user))
      .catch(() => router.replace("/login"));
  }, [router]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] font-mono-ui text-sm font-bold text-[var(--ink)]">
        LOADING ORDER...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Navbar user={user} />
      <main className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
        <Link
          href="/"
          className="editorial-btn inline-flex items-center gap-1.5 bg-white px-3 py-1.5 text-xs font-bold text-[var(--ink)] hover:bg-[var(--mustard)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Genie Chat
        </Link>
        <OrderTracker orderId={params.id} />
      </main>
    </div>
  );
}
