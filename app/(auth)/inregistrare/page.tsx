import Link from "next/link";
import { ArrowRight, Compass, UserX } from "lucide-react";
import { getPlatformSettings } from "@/lib/platform/settings";
import { RegisterFormClient } from "@/components/auth/RegisterFormClient";

export const dynamic = "force-dynamic";

/**
 * Pagina de Înregistrare (`/inregistrare`) — Async Server Component.
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Verifică pe server setarea globală `platform_settings.allow_new_registrations`
 *   înainte de a livra formularul interactiv `<RegisterFormClient />`.
 * - Dacă administratorul a suspendat temporar înregistrările noi, utilizatorul
 *   vede imediat o notificare curată cu linkuri către `/login` și `/catalog`.
 */
export default async function InregistrarePage() {
  const settings = await getPlatformSettings();

  if (!settings.allow_new_registrations) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5 text-center relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full bg-amber-400/10 blur-2xl"
          />

          <div className="relative w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center mx-auto">
            <UserX
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>

          <div className="relative space-y-2">
            <h1 className="font-display text-2xl font-extrabold text-ink tracking-tight">
              Înregistrările noi sunt temporar suspendate
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Crearea de conturi noi este momentan oprită la nivel de platformă.
              Dacă ai deja un cont RentA, te poți autentifica normal sau poți
              explora catalogul de obiecte disponibile.
            </p>
          </div>

          <div className="relative pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            <Link
              href="/login"
              className="inline-flex items-center justify-center gap-1.5 bg-ochre hover:bg-ochre-hover text-white font-semibold text-sm px-5 py-2.5 rounded-xl shadow-xs transition-colors"
            >
              <span>Autentifică-te</span>
              <ArrowRight
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/catalog"
              className="inline-flex items-center justify-center gap-1.5 bg-white hover:bg-slate-50 text-ink border border-slate-200 font-semibold text-sm px-5 py-2.5 rounded-xl transition-colors"
            >
              <Compass
                className="w-4 h-4 text-ink-muted shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Explorează catalogul</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <RegisterFormClient />;
}
