import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarDays } from "lucide-react";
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

  return <BookingsDashboardClient incoming={incoming} outgoing={outgoing} />;
}
