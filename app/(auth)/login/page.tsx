"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
} from "lucide-react";
import { signInAction } from "@/app/actions/auth";
import { sanitizeInternalRedirect } from "@/lib/security/url";

/**
 * Pagina de Autentificare (`/login`) — Client Component.
 *
 * Explicație pentru C/Java:
 * - Directiva `"use client"` marchează componenta ca fiind interactivă în browser
 *   (gestionează starea formularului și afișarea parolei cu `useState`).
 * - La submit, trimitem datele către Server Action-ul `signInAction`, echivalentul
 *   unui apel POST către un endpoint REST `/api/auth/login` din Java Spring Boot.
 * - După autentificare, redirecționăm utilizatorul către `/profil` și apelăm
 *   `router.refresh()` pentru a reîmprospăta sesiunea în Server Components.
 */
export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setErrorMsg(
        "Nu există conexiune la internet. Verifică rețeaua și încearcă din nou."
      );
      return;
    }

    setLoading(true);
    const formData = new FormData(event.currentTarget);

    // Preluăm opțional parametrul `?redirectTo=...` (sanitizat strict intern)
    const rawRedirect =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("redirectTo")
        : null;
    const requestedRedirect = sanitizeInternalRedirect(rawRedirect, "/profil");
    formData.set("redirectTo", requestedRedirect);

    let redirecting = false;

    try {
      const result = await signInAction(formData);

      if (result && "error" in result && result.error) {
        setErrorMsg(result.error);
      } else {
        // Navigăm printr-o încărcare completă (`window.location.assign`) pentru a evita
        // cache-ul Router-ului Next.js (care poate avea un redirect `/profil -> /login`
        // dinainte de autentificare) și pentru a trimite imediat cookie-urile noi de sesiune.
        redirecting = true;
        const safeTarget = sanitizeInternalRedirect(
          result?.data?.redirectTo ?? requestedRedirect,
          "/profil"
        );
        window.location.assign(safeTarget);
      }
    } catch (err) {
      // Dacă signInAction apelează redirect(), Next.js aruncă o eroare internă NEXT_REDIRECT
      const digest =
        typeof err === "object" && err !== null && "digest" in err
          ? String((err as { digest?: unknown }).digest ?? "")
          : "";
      if (digest.startsWith("NEXT_REDIRECT")) {
        redirecting = true;
        return;
      }

      setErrorMsg(
        typeof navigator !== "undefined" && !navigator.onLine
          ? "Nu există conexiune la internet. Verifică rețeaua și încearcă din nou."
          : "Nu am putut contacta serverul. Verifică conexiunea la internet și încearcă din nou."
      );
    } finally {
      if (!redirecting) {
        setLoading(false);
      }
    }
  }

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-12 sm:py-16">
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6 relative overflow-hidden">
        {/* Accent decorativ subtil smarald în colțul dreapta-sus */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-14 -right-14 w-40 h-40 rounded-full bg-ochre/10 blur-2xl"
        />

        {/* Antet modern și prietenos */}
        <div className="relative space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center">
            <LogIn className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-extrabold text-ink tracking-tight">
              Bine ai revenit
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Intră în contul tău RentA pentru a-ți vedea rezervările și
              echipamentele.
            </p>
          </div>
        </div>

        {/* Alertă de eroare curată */}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2"
          >
            <AlertCircle
              className="w-4 h-4 text-rose-600 shrink-0 mt-0.5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Formular autentificare */}
        <form onSubmit={handleSubmit} className="relative space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="email"
              className="block text-xs font-semibold text-ink"
            >
              Adresă de email
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="nume@exemplu.ro"
                className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="password"
              className="block text-xs font-semibold text-ink"
            >
              Parolă
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                placeholder="Introdu parola"
                className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-10 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Ascunde parola" : "Afișează parola"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink transition-colors p-1 rounded-lg cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff
                    className="w-4 h-4"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                ) : (
                  <Eye
                    className="w-4 h-4"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="bg-ochre hover:bg-ochre-hover text-white rounded-xl py-3 px-4 font-semibold text-sm shadow-sm w-full inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer mt-2"
          >
            <span>{loading ? "Se autentifică..." : "Intră în cont"}</span>
          </button>
        </form>

        {/* Footer card */}
        <div className="relative pt-5 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
          <span className="text-ink-muted">Nu ai încă un cont?</span>
          <Link
            href="/inregistrare"
            className="inline-flex items-center gap-1 font-semibold text-ochre hover:text-ochre-hover transition-colors"
          >
            <span>Creează cont nou</span>
            <ArrowRight
              className="w-3.5 h-3.5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
    </div>
  );
}
