import Link from "next/link";
import { ArrowLeft, ShieldAlert, User } from "lucide-react";
import { getAdminUserInspectionDataAction } from "@/app/actions/admin";
import { AdminUserDetailClient } from "@/components/admin/AdminUserDetailClient";
import { getPlatformSettings } from "@/lib/platform/settings";
import { getActiveTaxonomy } from "@/lib/taxonomy/server";

export const dynamic = "force-dynamic";

/**
 * ============================================================================
 * Pagina Admin 360° Account Inspector (`/admin/utilizatori/[id]`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Această pagină este un **Async Server Component** în Next.js App Router
 *   (echivalentul unui Controller `@GetMapping("/admin/utilizatori/{id}")` din
 *   Spring MVC care autentifică rolul pe server și pregătește modelul).
 * - Parametrul dinamic `id` din URL este primit ca `Promise<{ id: string }>`
 *   (convenția Next.js 15/16) și transmis către `getAdminUserInspectionDataAction(id)`
 *   în paralel cu taxonomia activă (`getActiveTaxonomy`) și setările platformei
 *   (`getPlatformSettings`).
 * - Dacă apelantul nu are rol `admin` (sau contul de admin este suspendat),
 *   randează garda 403 fără a trimite date sensibile în client.
 * - Pentru administratorii autorizați, delegă afișarea și toate acțiunile
 *   interactive către Client Component-ul `<AdminUserDetailClient />`.
 */

interface AdminUserInspectionPageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminUserInspectionPage({
  params,
}: AdminUserInspectionPageProps) {
  const { id } = await params;

  // Încărcăm datele 360°, taxonomia și setările globale în paralel (analog `CompletableFuture.allOf`)
  const [data, taxonomy, platformSettings] = await Promise.all([
    getAdminUserInspectionDataAction(id),
    getActiveTaxonomy(),
    getPlatformSettings(),
  ]);

  // 1. Garda de Autorizare (403 — Acces Restricționat)
  if (!data.authorized) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 font-mono text-xs font-semibold">
              <ShieldAlert
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>403 &bull; ACCES RESTRICȚIONAT</span>
            </span>
            <span className="font-mono text-xs text-ink-muted">
              NECESITĂ ROL: admin
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
              Acces Restricționat (403) — Această pagină este disponibilă
              exclusiv administratorilor platformei RentA
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Inspectorul 360° al conturilor este protejat la nivel de server și
              politică RLS PostgreSQL. Dacă ești autentificat cu un cont
              standard, poți reveni la profilul tău sau la pagina principală.
            </p>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <Link
              href="/profil"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-ochre hover:bg-ochre/90 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <User
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Mergi la Profilul Meu</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-ink text-xs font-semibold transition-colors"
            >
              <ArrowLeft
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Înapoi la Pagina Principală</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // 2. Utilizatorul căutat nu există în baza de date (404 logic în Panoul Admin)
  if (!data.user) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-ink-muted flex items-center justify-center mx-auto">
            <User className="w-6 h-6" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-extrabold text-ink">
              Utilizatorul nu a fost găsit
            </h1>
            <p className="text-sm text-ink-muted">
              Contul cu identificatorul{" "}
              <code className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded">
                {id}
              </code>{" "}
              nu există sau a fost șters din baza de date.
            </p>
          </div>
          <div className="pt-2">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-ochre hover:bg-ochre/90 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <span>&larr; Înapoi la Panoul Admin</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AdminUserDetailClient
      initialData={data}
      categories={taxonomy.categories}
      cities={taxonomy.cities}
      defaultCommissionPct={platformSettings.default_commission_rate_pct ?? 10}
    />
  );
}
