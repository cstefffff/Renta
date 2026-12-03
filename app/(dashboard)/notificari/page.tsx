import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  CalendarDays,
  ChevronRight,
  User,
} from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getMyNotificationsAction } from "@/app/actions/notifications";
import { NotificationsPageClient } from "@/components/notifications/NotificationsPageClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Notificări | RentA",
  description:
    "Cereri de rezervare, plăți protejate, recenzii și mesaje despre contul tău RentA.",
};

/**
 * Pagina de Notificări (`/notificari`) — Async Server Component.
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Rulează pe server la fiecare accesare (`force-dynamic`), verifică sesiunea
 *   Supabase activă și încarcă ultimele 50 de notificări ale contului prin
 *   `getMyNotificationsAction(50)`.
 * - Pasează lista către `<NotificationsPageClient />` (Client Component) pentru
 *   filtrare instantă și marcarea notificărilor ca citite fără reîncărcarea paginii.
 */
export default async function NotificariPage() {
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
            Pentru a accesa notificările contului tău, configurează variabilele
            de conectare în <code className="font-mono">.env.local</code>.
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
            <Bell className="w-6 h-6" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Autentifică-te pentru a vedea notificările tale
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Accesează contul tău RentA pentru a urmări cererile de rezervare,
            plățile protejate, recenziile și mesajele importante.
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

  const result = await getMyNotificationsAction(50);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24 md:pb-12 space-y-3.5">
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
        <span className="text-ink font-semibold">Notificări</span>
      </nav>

      {/* Antet compact pe un singur rând */}
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
          Notificări
        </h1>

        {/* Acțiuni rapide compacte */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Link
            href="/rezervarile-mele"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold text-ink transition-colors shadow-2xs"
          >
            <CalendarDays
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Rezervări</span>
          </Link>
          <Link
            href="/profil"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold text-ink transition-colors shadow-2xs"
          >
            <User
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Profil</span>
          </Link>
        </div>
      </header>

      {/* Listă interactivă de notificări */}
      <NotificationsPageClient
        initialNotifications={result.notifications}
        initialUnreadCount={result.unreadCount}
        migrationMissing={result.migrationMissing}
        emailMode={result.emailMode}
      />
    </div>
  );
}
