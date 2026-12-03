"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Building2,
  Calendar,
  ChevronRight,
  Database,
  Heart,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  ShieldCheck,
  ShoppingBag,
  User,
  X,
} from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { FavoriteNavBadge } from "@/components/catalog/FavoriteNavBadge";

/**
 * Meniu de Navigație pentru Dispozitive Mobile (`components/layout/MobileNav.tsx`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Componenta `Header.tsx` este un Server Component (nu poate avea stare `open` în browser).
 * - Extragem meniul colapsabil pentru mobil într-un Client Component dedicat (`"use client"`),
 *   organizat pe aceleași secțiuni semantice ca `UserMenu.tsx` (Explorează, Ca Chiriaș,
 *   Ca Proprietar, Cont & Sistem).
 */
export interface MobileNavProps {
  userEmail: string | null;
  displayName?: string | null;
  accountType?: "individual" | "company";
  showStatusDb: boolean;
  isAdmin?: boolean;
}

export function MobileNav({
  userEmail,
  displayName,
  accountType = "individual",
  showStatusDb,
  isAdmin = false,
}: MobileNavProps) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Blocăm scroll-ul paginii de dedesubt fără a modifica `overflow` pe `html`/`body`
  // (modificarea `overflow: hidden` pe `html`/`body` anulează `position: sticky` pe Header
  // când pagina este derulată). Interceptăm `wheel` și `touchmove` în afara panoului.
  useEffect(() => {
    if (!open) return;

    const handlePreventScroll = (event: WheelEvent | TouchEvent) => {
      const panel = panelRef.current;
      if (panel && panel.contains(event.target as Node)) {
        // Dacă meniul nu are nevoie de scroll propriu, blocăm propagarea spre pagină
        if (panel.scrollHeight <= panel.clientHeight) {
          event.preventDefault();
        }
        return;
      }
      event.preventDefault();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("wheel", handlePreventScroll, { passive: false });
    document.addEventListener("touchmove", handlePreventScroll, {
      passive: false,
    });
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("wheel", handlePreventScroll);
      document.removeEventListener("touchmove", handlePreventScroll);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Deschide meniul de navigare"
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-slate-200 bg-white text-xs font-semibold text-ink hover:bg-slate-50 transition-colors shadow-2xs"
      >
        {open ? (
          <>
            <X
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Închide</span>
          </>
        ) : (
          <>
            <Menu
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Meniu</span>
          </>
        )}
      </button>

      {open && (
        <>
          {/* Backdrop semi-transparent: închide meniul mobil la tap în afară */}
          <div
            onClick={() => setOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 top-[63px] bg-slate-900/30 backdrop-blur-[1px] z-30 touch-none"
          />

          <div
            ref={panelRef}
            className="fixed left-0 right-0 top-[63px] border-t border-slate-100 border-b border-slate-200 bg-white shadow-xl z-40 px-4 py-4 space-y-4 rounded-b-2xl max-h-[calc(100dvh-8.5rem)] overflow-y-auto overscroll-contain"
          >
            {/* Card identitate utilizator (dacă este autentificat) */}
            {userEmail && (
              <Link
                href="/profil"
                onClick={() => setOpen(false)}
                className="p-3 rounded-2xl bg-slate-50/90 border border-slate-200/70 hover:bg-slate-100/80 transition-colors flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm text-ink truncate">
                    {displayName || userEmail}
                  </p>
                  <p className="text-xs text-ink-muted truncate">{userEmail}</p>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-ochre-light text-ochre">
                  {accountType === "company" ? (
                    <>
                      <Building2
                        className="w-3 h-3 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Business</span>
                    </>
                  ) : (
                    <>
                      <User
                        className="w-3 h-3 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Personal</span>
                    </>
                  )}
                </span>
              </Link>
            )}

            {/* Grup 1: Explorare Catalog */}
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-mono uppercase tracking-wider text-ink-light font-semibold">
                Explorează
              </p>
              <nav className="rounded-2xl bg-slate-50/80 border border-slate-200/70 divide-y divide-slate-200/60 overflow-hidden text-sm font-medium">
                <Link
                  href="/catalog"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] hover:bg-ochre-light/50 text-ink transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <LayoutGrid
                      className="w-4 h-4 text-ink-muted shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span className="truncate">Toate obiectele</span>
                  </span>
                  <ChevronRight
                    className="w-4 h-4 text-slate-400 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  href="/catalog?segment=individual"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] hover:bg-ochre-light/50 text-ink transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <User
                      className="w-4 h-4 text-ink-muted shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span className="truncate">Personal</span>
                  </span>
                  <ChevronRight
                    className="w-4 h-4 text-slate-400 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  href="/catalog?segment=company"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] hover:bg-ochre-light/50 text-ink transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Building2
                      className="w-4 h-4 text-ink-muted shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span className="truncate">Business</span>
                  </span>
                  <ChevronRight
                    className="w-4 h-4 text-slate-400 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </Link>
              </nav>
            </div>

            {/* Grup 2: Ca Chiriaș */}
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-mono uppercase tracking-wider text-ink-light font-semibold">
                Închiriez
              </p>
              <nav className="rounded-2xl bg-slate-50/80 border border-slate-200/70 divide-y divide-slate-200/60 overflow-hidden text-sm font-medium">
                <Link
                  href="/rezervarile-mele"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] hover:bg-ochre-light/50 text-ink transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Calendar
                      className="w-4 h-4 text-ink-muted shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span className="truncate">Rezervările mele</span>
                  </span>
                  <ChevronRight
                    className="w-4 h-4 text-slate-400 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  href="/favorite"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] hover:bg-rose-50/70 text-ink transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Heart
                      className="w-4 h-4 text-rose-500 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span className="truncate">Favorite</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <FavoriteNavBadge />
                    <ChevronRight
                      className="w-4 h-4 text-slate-400 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </span>
                </Link>
              </nav>
            </div>

            {/* Grup 3: Ca Proprietar */}
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-mono uppercase tracking-wider text-ink-light font-semibold">
                Ofer spre închiriere
              </p>
              <nav className="rounded-2xl bg-slate-50/80 border border-slate-200/70 divide-y divide-slate-200/60 overflow-hidden text-sm font-medium">
                <Link
                  href="/listarile-mele"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] hover:bg-ochre-light/50 text-ink transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <ShoppingBag
                      className="w-4 h-4 text-ink-muted shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span className="truncate">Anunțurile mele</span>
                  </span>
                  <ChevronRight
                    className="w-4 h-4 text-slate-400 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  href="/listarile-mele/nou"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] bg-ochre-light/50 hover:bg-ochre-light text-ochre font-semibold transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Plus
                      className="w-4 h-4 text-ochre shrink-0"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span className="truncate">Listează un obiect</span>
                  </span>
                  <ChevronRight
                    className="w-4 h-4 text-ochre/70 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </Link>
              </nav>
            </div>

            {/* Grup 4: Cont & Setări (același stil unitar aliniat la stânga) */}
            {userEmail ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <p className="px-2 text-[11px] font-mono uppercase tracking-wider text-ink-light font-semibold">
                    Contul meu
                  </p>
                  <nav className="rounded-2xl bg-slate-50/80 border border-slate-200/70 divide-y divide-slate-200/60 overflow-hidden text-sm font-medium">
                    <Link
                      href="/notificari"
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] hover:bg-ochre-light/50 text-ink transition-colors"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Bell
                          className="w-4 h-4 text-ink-muted shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span className="truncate">Notificări</span>
                      </span>
                      <ChevronRight
                        className="w-4 h-4 text-slate-400 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </Link>
                    <Link
                      href="/profil"
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] hover:bg-ochre-light/50 text-ink transition-colors"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <User
                          className="w-4 h-4 text-ink-muted shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span className="truncate">Profil și setări</span>
                      </span>
                      <ChevronRight
                        className="w-4 h-4 text-slate-400 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </Link>
                    {isAdmin && (
                      <Link
                        href="/admin"
                        onClick={() => setOpen(false)}
                        className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] bg-ochre-light/40 hover:bg-ochre-light/70 text-ochre font-semibold transition-colors"
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <ShieldCheck
                            className="w-4 h-4 text-ochre shrink-0"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          <span className="truncate">Administrare</span>
                        </span>
                        <ChevronRight
                          className="w-4 h-4 text-ochre/70 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      </Link>
                    )}
                    {showStatusDb && (
                      <Link
                        href="/status-db"
                        onClick={() => setOpen(false)}
                        className="flex items-center justify-between gap-3 px-3.5 min-h-[44px] hover:bg-slate-100 text-ink-muted transition-colors"
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Database
                            className="w-4 h-4 text-ink-muted shrink-0"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          <span className="truncate">Stare sistem</span>
                        </span>
                        <ChevronRight
                          className="w-4 h-4 text-slate-400 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      </Link>
                    )}
                  </nav>
                </div>

                <form action={signOutAction}>
                  <button
                    type="submit"
                    className="w-full flex items-center justify-between gap-3 px-3.5 min-h-[44px] rounded-2xl border border-rose-200/80 bg-rose-50/60 hover:bg-rose-100/80 text-sm text-rose-600 font-semibold transition-colors"
                  >
                    <span className="flex items-center gap-3">
                      <LogOut
                        className="w-4 h-4 text-rose-500 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Deconectare</span>
                    </span>
                  </button>
                </form>
              </div>
            ) : (
              <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2.5 text-sm">
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="min-h-[44px] flex items-center justify-center rounded-full border border-slate-200 bg-white text-ink font-semibold hover:bg-slate-50 transition-colors"
                >
                  Autentificare
                </Link>
                <Link
                  href="/inregistrare"
                  onClick={() => setOpen(false)}
                  className="min-h-[44px] flex items-center justify-center rounded-full bg-ochre text-white font-semibold shadow-xs hover:bg-ochre-dark transition-colors"
                >
                  Cont Nou
                </Link>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
