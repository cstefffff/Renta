"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Home,
  LayoutGrid,
  Plus,
  User,
} from "lucide-react";

/**
 * Bară Globală de Navigare în Partea de Jos pentru Mobil (`components/layout/MobileBottomNav.tsx`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Este un Client Component (`"use client"`) deoarece folosește hook-ul `usePathname()`
 *   din Next.js pentru a citi ruta activă curentă din browser și a evidenția tab-ul activ
 *   (similar citirii lui `request.getRequestURI()` în Java Servlet, dar reactiv în UI).
 * - Vizibilă exclusiv pe ecrane mobile (`md:hidden`) și ascunsă automat pe pagina de
 *   detaliu produs (`/obiect/...`), unde jos apare bara sticky de rezervare, precum și
 *   pe paginile de autentificare (`/login`, `/inregistrare`), pentru a lăsa loc tastaturii.
 * - Include `.pb-safe` pentru a respecta zona sigură (`safe-area-inset-bottom`) pe iOS.
 */
export function MobileBottomNav() {
  const pathname = usePathname();

  // Ascundem bara pe pagina de detaliu produs și pe ecranele de autentificare
  if (
    pathname?.startsWith("/obiect/") ||
    pathname === "/login" ||
    pathname === "/inregistrare"
  ) {
    return null;
  }

  const isHome = pathname === "/";
  const isCatalog =
    pathname === "/catalog" || Boolean(pathname?.startsWith("/catalog/"));
  const isCreate = pathname === "/listarile-mele/nou";
  const isBookings = Boolean(pathname?.startsWith("/rezervarile-mele"));
  const isProfile = Boolean(pathname?.startsWith("/profil"));

  return (
    <nav
      aria-label="Navigare rapidă mobil"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] pb-safe print:hidden"
    >
      <div className="grid grid-cols-5 items-center px-1">
        {/* 1. Acasă */}
        <Link
          href="/"
          aria-current={isHome ? "page" : undefined}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 text-[11px] transition-colors ${
            isHome ? "text-ochre font-semibold" : "text-ink-muted font-medium"
          }`}
        >
          <Home
            className="w-5 h-5 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="leading-tight truncate">Acasă</span>
        </Link>

        {/* 2. Catalog */}
        <Link
          href="/catalog"
          aria-current={isCatalog ? "page" : undefined}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 text-[11px] transition-colors ${
            isCatalog
              ? "text-ochre font-semibold"
              : "text-ink-muted font-medium"
          }`}
        >
          <LayoutGrid
            className="w-5 h-5 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="leading-tight truncate">Catalog</span>
        </Link>

        {/* 3. Listează (acțiune centrală evidențiată în pastilă Emerald Teal) */}
        <Link
          href="/listarile-mele/nou"
          aria-current={isCreate ? "page" : undefined}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 text-[11px] transition-colors ${
            isCreate
              ? "text-ochre font-semibold"
              : "text-ink-muted font-medium"
          }`}
        >
          <span className="inline-flex items-center justify-center w-9 h-7 rounded-full bg-ochre text-white shadow-sm">
            <Plus
              className="w-4 h-4 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </span>
          <span className="leading-tight truncate">Listează</span>
        </Link>

        {/* 4. Rezervări */}
        <Link
          href="/rezervarile-mele"
          aria-current={isBookings ? "page" : undefined}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 text-[11px] transition-colors ${
            isBookings
              ? "text-ochre font-semibold"
              : "text-ink-muted font-medium"
          }`}
        >
          <CalendarDays
            className="w-5 h-5 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="leading-tight truncate">Rezervări</span>
        </Link>

        {/* 5. Profil */}
        <Link
          href="/profil"
          aria-current={isProfile ? "page" : undefined}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 text-[11px] transition-colors ${
            isProfile
              ? "text-ochre font-semibold"
              : "text-ink-muted font-medium"
          }`}
        >
          <User
            className="w-5 h-5 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="leading-tight truncate">Profil</span>
        </Link>
      </div>
    </nav>
  );
}
