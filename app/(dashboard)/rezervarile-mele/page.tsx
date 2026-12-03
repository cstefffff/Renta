import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Compass,
  Package,
} from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getMyBookingsAction } from "@/app/actions/bookings";
import { BookingsDashboardClient } from "@/components/bookings/BookingsDashboardClient";
import type { BookingWithDetails } from "@/lib/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rezervările mele | RentA",
  description:
    "Gestionează cererile primite și trimise și vizualizează zilele ocupate în calendarul lunar RentA.",
};

/**
 * ============================================================================
 * Pagina „Rezervările mele” (`/rezervarile-mele`) — Async Server Component
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Această pagină rulează exclusiv pe server (nu trimite codul de interogare
 *   Supabase în browser). Verifică sesiunea autentificată, încarcă cererile
 *   primite (`incoming`) și trimise (`outgoing`) prin `getMyBookingsAction()`,
 *   apoi pasează datele gata pregătite către componenta interactivă de client
 *   `<BookingsDashboardClient />`.
 */
export default async function RezervarileMelePage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-4">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-ochre-light text-ochre text-xs font-semibold">
            Configurare necesară
          </span>
          <h1 className="font-display text-2xl font-bold text-ink">
            Conexiunea la baza de date nu este activă
          </h1>
          <p className="text-sm text-ink-muted">
            Pentru a vizualiza rezervările și calendarul lunar, configurează
            variabilele Supabase în{" "}
            <code className="font-mono">.env.local</code>.
          </p>
          <Link href="/status-db" className="catalog-btn-primary">
            <span>Mergi la Status Bază de Date</span>
            <ArrowRight
              className="w-4 h-4 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: authData } = supabase
    ? await supabase.auth.getUser()
    : { data: { user: null } };

  if (!authData?.user) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center mx-auto">
            <CalendarDays
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Autentifică-te pentru a vedea rezervările tale
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Accesează contul tău RentA pentru a aproba cererile primite, a
            urmări echipamentele închiriate și a consulta calendarul lunar.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link href="/login" className="catalog-btn-primary">
              Autentificare
            </Link>
            <Link href="/inregistrare" className="catalog-btn-secondary">
              Creează cont nou
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const rawResult = await getMyBookingsAction();
  const incoming: BookingWithDetails[] =
    rawResult && "incoming" in rawResult && Array.isArray(rawResult.incoming)
      ? rawResult.incoming
      : [];
  const outgoing: BookingWithDetails[] =
    rawResult && "outgoing" in rawResult && Array.isArray(rawResult.outgoing)
      ? rawResult.outgoing
      : [];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24 md:pb-12 space-y-4">
      {/* Breadcrumb discret */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs font-medium text-ink-muted"
      >
        <Link href="/" className="hover:text-ochre transition-colors">
          Acasă
        </Link>
        <ChevronRight
          className="w-3.5 h-3.5 text-slate-400 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <span className="text-ink font-semibold">Rezervări</span>
      </nav>

      {/* Antet compact pe un singur rând */}
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
          Rezervări
        </h1>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Link
            href="/listarile-mele"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold text-ink transition-colors shadow-2xs"
          >
            <Package
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Anunțurile mele</span>
          </Link>

          <Link
            href="/catalog"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold text-ink transition-colors shadow-2xs"
          >
            <Compass
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Catalog</span>
          </Link>
        </div>
      </header>

      <BookingsDashboardClient incoming={incoming} outgoing={outgoing} />
    </div>
  );
}
