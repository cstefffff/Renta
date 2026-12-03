import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronRight, Package, Plus } from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getMyListingsAction } from "@/app/actions/listings";
import {
  MyListingCard,
  type MyListingItem,
} from "@/components/listings/MyListingCard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Anunțurile mele | RentA",
  description:
    "Gestionează anunțurile tale active, actualizează disponibilitatea sau listează un obiect nou pe RentA.",
};

/**
 * Pagina „Anunțurile mele” (`/listarile-mele`) — Async Server Component.
 *
 * Explicație pentru dezvoltatori C / Java:
 * Această pagină se execută integral pe server la fiecare accesare (`force-dynamic`),
 * verifică sesiunea utilizatorului, încarcă anunțurile proprietarului curent prin
 * `getMyListingsAction()` și transmite fiecare anunț către componenta interactivă
 * `<MyListingCard />` (Client Component).
 */
export default async function ListarileMelePage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 pb-24 md:pb-12">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-4">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-ochre-light text-ochre text-xs font-semibold">
            Configurare necesară
          </span>
          <h1 className="font-display text-2xl font-bold text-ink">
            Conexiunea la baza de date nu este activă
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Configurează variabilele de conectare Supabase în{" "}
            <code className="font-mono">.env.local</code> pentru a gestiona
            anunțurile tale.
          </p>
          <Link
            href="/status-db"
            className="catalog-btn-primary inline-flex items-center gap-2"
          >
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
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-14 pb-24 md:pb-12">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center mx-auto">
            <Package
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Autentifică-te pentru a vedea anunțurile tale
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Accesează contul tău RentA pentru a gestiona obiectele publicate
            spre închiriere sau pentru a adăuga anunțuri noi.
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

  const rawResult = await getMyListingsAction();
  const listings: MyListingItem[] = Array.isArray(rawResult)
    ? (rawResult as unknown as MyListingItem[])
    : [];

  const availableCount = listings.filter(
    (item) => item.status === "available"
  ).length;

  // Etichetă discretă de sumar pentru antet (acord corect singular/plural)
  const summaryLabel =
    listings.length === 0
      ? "0 anunțuri"
      : availableCount === 1
      ? `1 activ din ${listings.length}`
      : `${availableCount} active din ${listings.length}`;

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
        <span className="text-ink font-semibold">Anunțurile mele</span>
      </nav>

      {/* Antet compact: titlu + sumar dedesubt, buton + Listează în dreapta */}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
            Anunțurile mele
          </h1>
          <p className="text-xs text-ink-muted mt-0.5">{summaryLabel}</p>
        </div>

        <Link
          href="/listarile-mele/nou"
          className="inline-flex items-center gap-1.5 bg-ochre hover:bg-ochre-hover text-white rounded-full px-3.5 py-2 text-xs font-semibold shadow-2xs transition-colors shrink-0"
        >
          <Plus
            className="w-3.5 h-3.5 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>Listează</span>
        </Link>
      </header>

      {/* Lista de anunțuri sau stare goală */}
      {listings.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-8 sm:p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center mx-auto">
            <Package
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
              Nu ai niciun anunț publicat
            </h2>
            <p className="text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
              Publică primul tău obiect spre închiriere — unelte, echipament
              foto, camping sau audio — și începe să primești rezervări.
            </p>
          </div>
          <div className="pt-1">
            <Link
              href="/listarile-mele/nou"
              className="inline-flex items-center gap-1.5 bg-ochre hover:bg-ochre-hover text-white rounded-full px-5 py-2.5 text-sm font-semibold shadow-2xs transition-colors"
            >
              <Plus
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Listează primul obiect</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {listings.map((item) => (
            <MyListingCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
