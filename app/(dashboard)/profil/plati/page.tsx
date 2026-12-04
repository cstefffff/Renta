import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Landmark,
} from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  getMyPayoutAccountAction,
  getPaymentsForMyBookingsAction,
} from "@/app/actions/payments";
import { getMyInvoicesAction } from "@/app/actions/legal";
import { PayoutOnboardingPanel } from "@/components/payments/PayoutOnboardingPanel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Plăți și încasări | RentA",
  description:
    "Administrează contul bancar pentru încasări, istoricul plăților protejate și facturile tale RentA.",
};

/**
 * Pagina de Plăți și încasări (`/profil/plati`) — Async Server Component.
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Această pagină rulează exclusiv pe server (similar unui Controller SSR în Spring Boot).
 * - Încarcă în paralel (`Promise.all`) contul bancar pentru încasări, istoricul
 *   plăților și facturile emise, apoi transmite datele pre-încărcate ca `props`
 *   către componenta interactivă `<PayoutOnboardingPanel />`.
 */
export default async function ProfilPlatiPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 pb-24 md:pb-12">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 shadow-2xs space-y-4">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-ochre-light text-ochre text-xs font-semibold">
            Configurare necesară
          </span>
          <h1 className="font-display text-2xl font-bold text-ink">
            Conexiunea la baza de date nu este activă
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Configurează cheile Supabase în{" "}
            <code className="font-mono">.env.local</code> pentru a accesa
            secțiunea de plăți și încasări.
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
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 shadow-2xs space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center mx-auto">
            <Landmark
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Autentifică-te pentru a gestiona plățile
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Accesează contul tău RentA pentru a configura contul bancar de
            încasări, a urmări plățile protejate și a descărca facturile.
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

  // Încărcăm în paralel contul de încasări, istoricul plăților și facturile fiscale
  const [payoutResult, paymentsResult, invoicesResult] = await Promise.all([
    getMyPayoutAccountAction(),
    getPaymentsForMyBookingsAction(),
    getMyInvoicesAction(),
  ]);

  const migrationMissing = Boolean(
    payoutResult.migrationMissing || paymentsResult.migrationMissing
  );
  const invoicesMigrationMissing = Boolean(invoicesResult.migrationMissing);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24 md:pb-12 space-y-4">
      {/* Breadcrumb discret */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs font-medium text-ink-muted"
      >
        <Link href="/profil" className="hover:text-ochre transition-colors">
          Profil
        </Link>
        <ChevronRight
          className="w-3.5 h-3.5 text-slate-400 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <span className="text-ink font-semibold">Plăți și încasări</span>
      </nav>

      {/* Antet compact pe un singur rând */}
      <header className="flex items-center justify-between gap-3">
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
          Plăți și încasări
        </h1>

        <Link
          href="/rezervarile-mele"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-2xs shrink-0"
        >
          <CalendarDays
            className="w-3.5 h-3.5 text-ochre shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>Rezervări</span>
        </Link>
      </header>

      {/* Panou interactiv: KPI-uri, Cont bancar, Istoric plăți și Facturi */}
      <PayoutOnboardingPanel
        mode={payoutResult.mode}
        initialAccount={payoutResult.account}
        payments={paymentsResult.payments}
        invoices={invoicesResult.invoices}
        invoicesMigrationMissing={invoicesMigrationMissing}
        migrationMissing={migrationMissing}
        currentUserId={authData.user.id}
      />
    </div>
  );
}
