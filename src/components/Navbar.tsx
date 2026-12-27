"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Sparkles, Store, User } from "lucide-react";
import { type ClientUser, apiFetch } from "@/lib/client-api";

export function Navbar({ user }: { user: ClientUser | null }) {
  const pathname = usePathname();
  const router = useRouter();

  const navLinks = [
    { href: "/", label: "Genie Chat", icon: Sparkles },
    { href: "/restaurants", label: "Browse", icon: Store },
    { href: "/profile", label: "Profile & MCP", icon: User },
  ];

  async function handleLogout() {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 border-b-2 border-[var(--ink)] bg-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5 text-[var(--ink)]">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border-2 border-[var(--ink)] bg-[var(--brand)] text-white shadow-[2px_2px_0_#141414]">
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="font-editorial text-xl font-bold tracking-tight">
              Twiggy <span className="text-[var(--brand)]">Genie</span>
            </span>
          </Link>

          <nav className="flex items-center gap-1.5">
            {navLinks.map((link) => {
              const Icon = link.icon;
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`flex items-center gap-1.5 border px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? "border-[var(--ink)] bg-[var(--mustard)] text-[var(--ink)] shadow-[2px_2px_0_#141414]"
                      : "border-transparent text-zinc-600 hover:border-[var(--ink)] hover:bg-[var(--bg)] hover:text-[var(--ink)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{link.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {user && (
            <>
              <div className="hidden items-center gap-1.5 font-mono-ui text-[11px] font-bold md:flex">
                <span className="border border-[var(--ink)] bg-[var(--mint)] px-2 py-0.5">
                  {user.diet.toUpperCase()}
                </span>
                {user.allergens.length > 0 && (
                  <span className="border border-[var(--ink)] bg-[var(--rose-soft)] px-2 py-0.5 text-rose-900">
                    NO {user.allergens.join(", ").toUpperCase()}
                  </span>
                )}
                <span className="border border-[var(--ink)] bg-[var(--surface-tan)] px-2 py-0.5">
                  {user.city}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="editorial-btn flex items-center gap-1.5 bg-white px-3 py-1.5 text-xs font-bold text-[var(--ink)] hover:bg-[var(--surface-tan)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
