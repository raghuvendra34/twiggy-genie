"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { type ClientUser, apiFetch } from "@/lib/client-api";
import { Navbar } from "@/components/Navbar";
import { ProfileForm } from "@/components/ProfileForm";

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<ClientUser | null>(null);

  useEffect(() => {
    apiFetch<{ user: ClientUser }>("/api/auth/me")
      .then((res) => setUser(res.user))
      .catch(() => router.replace("/login"));
  }, [router]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] font-mono-ui text-sm font-bold text-[var(--ink)]">
        LOADING PROFILE...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Navbar user={user} />
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <ProfileForm initialUser={user} onSaved={setUser} />
      </main>
    </div>
  );
}
