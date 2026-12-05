import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronRight, Package } from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getPlatformSettings } from "@/lib/platform/settings";
import { getActiveTaxonomy } from "@/lib/taxonomy/server";
import { ListingForm } from "@/components/listings/ListingForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Listează un obiect | RentA",
  description:
    "Publică un obiect spre închiriere pe RentA: completează detaliile, stabilește prețul și adaugă fotografii.",
};

/**
 * Pagina de Adăugare Obiect Nou (`/listarile-mele/nou`) — Async Server Component.
 *
 * Explicație pentru dezvoltatori C / Java:
 * Această pagină rulează pe server la fiecare cerere (`force-dynamic`), verifică
 * autentificarea utilizatorului, încarcă orașul implicit din profil și taxonomia
 * activă (categorii și orașe), apoi transmite datele către `<ListingForm />`.
 */
export default async function AdaugaObiectPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 pb-24 md:pb-12">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-6 sm:p-8 shadow-2xs space-y-4">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-ochre-light text-ochre text-xs font-semibold">
            Configurare necesară
          </span>
          <h1 className="font-display text-2xl font-bold text-ink">
            Conexiunea la baza de date nu este activă
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Configurează variabilele de conectare Supabase pentru a putea
            publica anunțuri noi.
          </p>
          <Link
            href="/status-db"
            className="inline-flex items-center gap-2 rounded-full bg-ochre hover:bg-ochre-hover text-white font-semibold px-5 py-2.5 text-sm shadow-2xs transition-colors"
          >
            <span>Verifică starea conexiunii</span>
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

  const user = authData?.user;

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-14 pb-24 md:pb-12">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-6 sm:p-8 shadow-2xs space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center mx-auto">
            <Package
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Autentifică-te pentru a lista un obiect
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Intră în contul tău RentA pentru a publica obiecte spre închiriere
            și a primi rezervări.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-full bg-ochre hover:bg-ochre-hover text-white font-semibold px-5 py-2.5 text-sm shadow-2xs transition-colors"
            >
              Autentificare
            </Link>
            <Link
              href="/inregistrare"
              className="inline-flex items-center justify-center rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-ink font-semibold px-5 py-2.5 text-sm transition-colors"
            >
              Creează cont nou
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const [{ data: profile }, taxonomy, platformSettings] = await Promise.all([
    supabase
      ? supabase
          .from("profiles")
          .select("city")
          .eq("id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    getActiveTaxonomy(),
    getPlatformSettings(),
  ]);

  const defaultCity =
    profile?.city || (user.user_metadata?.city as string) || "București";

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24 md:pb-12 space-y-4">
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
        <Link
          href="/listarile-mele"
          className="hover:text-ochre transition-colors"
        >
          Anunțurile mele
        </Link>
        <ChevronRight
          className="w-3.5 h-3.5 text-slate-400 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <span className="text-ink font-semibold">Listează obiect</span>
      </nav>

      {/* Antet compact pe un singur rând */}
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
          Listează un obiect
        </h1>
      </header>

      <ListingForm
        defaultCity={defaultCity}
        categories={taxonomy.categories}
        cities={taxonomy.cities}
        maxImages={platformSettings.max_images_per_listing}
        maxDepositRon={platformSettings.max_deposit_ron}
      />
    </div>
  );
}
