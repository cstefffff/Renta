"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  Phone,
  User,
  UserPlus,
} from "lucide-react";
import { signUpAction } from "@/app/actions/auth";
import { RENTA_CITIES } from "@/lib/types/database";

/**
 * Formularul interactiv de Înregistrare (`components/auth/RegisterFormClient.tsx`) — Client Component.
 *
 * Explicație pentru C/Java:
 * - Directiva `"use client"` îi spune lui Next.js că această componentă are nevoie
 *   de interactivitate în browser (state local, evenimente onClick/onChange).
 * - Este randată condițional de Server Component-ul `app/(auth)/inregistrare/page.tsx`
 *   doar atunci când `platform_settings.allow_new_registrations === true`.
 */
export function RegisterFormClient() {
  const router = useRouter();
  const [accountType, setAccountType] = useState<"individual" | "company">(
    "individual"
  );
  const [city, setCity] = useState<string>(RENTA_CITIES[0]);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setErrorMsg(
        "Nu există conexiune la internet. Verifică rețeaua și încearcă din nou."
      );
      return;
    }

    setLoading(true);
    const formData = new FormData(event.currentTarget);
    formData.set("account_type", accountType);

    try {
      const result = await signUpAction(formData);

      if (result && !result.success && result.error) {
        setErrorMsg(result.error);
      } else if (
        result &&
        result.success &&
        result.data?.requiresEmailConfirmation === false
      ) {
        // Contul a fost creat și autentificat automat -> mergem direct la profil
        router.push("/profil");
        router.refresh();
      } else if (result && "message" in result && result.message) {
        setSuccessMsg(result.message);
      } else {
        router.push("/profil");
        router.refresh();
      }
    } catch (err) {
      // Dacă Server Action-ul a făcut redirect(), Next.js gestionează navigarea
      const digest =
        typeof err === "object" && err !== null && "digest" in err
          ? String((err as { digest?: unknown }).digest ?? "")
          : "";
      if (digest.startsWith("NEXT_REDIRECT")) {
        return;
      }

      setErrorMsg(
        typeof navigator !== "undefined" && !navigator.onLine
          ? "Nu există conexiune la internet. Verifică rețeaua și încearcă din nou."
          : "Nu am putut contacta serverul. Verifică conexiunea la internet și încearcă din nou."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6 relative overflow-hidden">
        {/* Accent decorativ subtil smarald în colțul dreapta-sus */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full bg-ochre/10 blur-2xl"
        />

        {/* Antet modern */}
        <div className="relative space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center">
            <UserPlus
              className="w-5 h-5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-extrabold text-ink tracking-tight">
              Creează cont gratuit
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Închiriază echipamente din orașul tău sau listează-ți propriile
              obiecte în câteva minute.
            </p>
          </div>
        </div>

        {/* Alertă eroare */}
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

        {/* Alertă confirmare */}
        {successMsg && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-start gap-2.5"
          >
            <CheckCircle2
              className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <div className="space-y-1.5">
              <p className="font-medium leading-relaxed">{successMsg}</p>
              <Link
                href="/login"
                className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:text-ochre transition-colors"
              >
                <span>Mergi la autentificare</span>
                <ArrowRight
                  className="w-3.5 h-3.5"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="relative space-y-5">
          {/* Selector vizual tip cont: Personal vs Business (identic cu ProfileForm) */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-ink">
              Tipul contului
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAccountType("individual")}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                  accountType === "individual"
                    ? "border-ochre bg-ochre-light/50 ring-2 ring-ochre/15 shadow-2xs"
                    : "border-slate-200/90 bg-white hover:border-slate-300"
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    accountType === "individual"
                      ? "bg-ochre text-white"
                      : "bg-slate-100 text-ink-muted"
                  }`}
                >
                  <User
                    className="w-4 h-4"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-ink font-display">
                    Personal
                  </div>
                  <p className="text-[11px] text-ink-muted leading-snug mt-0.5">
                    Persoană fizică: închiriezi sau listezi obiecte personale
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setAccountType("company")}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                  accountType === "company"
                    ? "border-ochre bg-ochre-light/50 ring-2 ring-ochre/15 shadow-2xs"
                    : "border-slate-200/90 bg-white hover:border-slate-300"
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    accountType === "company"
                      ? "bg-ochre text-white"
                      : "bg-slate-100 text-ink-muted"
                  }`}
                >
                  <Building2
                    className="w-4 h-4"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-ink font-display">
                    Business
                  </div>
                  <p className="text-[11px] text-ink-muted leading-snug mt-0.5">
                    Firmă sau PFA: centru de închirieri cu CUI și facturare
                  </p>
                </div>
              </button>
            </div>
            <input type="hidden" name="account_type" value={accountType} />
          </div>

          {/* Nume complet sau Denumire firmă */}
          <div className="space-y-1.5">
            <label
              htmlFor="display_name"
              className="block text-xs font-semibold text-ink"
            >
              {accountType === "company"
                ? "Denumire firmă sau atelier"
                : "Nume și prenume"}
            </label>
            <input
              id="display_name"
              name="display_name"
              type="text"
              required
              autoComplete={accountType === "company" ? "organization" : "name"}
              placeholder={
                accountType === "company"
                  ? "Ex: Atelier Scule Pro SRL"
                  : "Ex: Andrei Popescu"
              }
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
            />
          </div>

          {/* Câmp CUI afișat condițional doar pentru conturi Business */}
          {accountType === "company" && (
            <div className="space-y-1.5 p-4 rounded-xl border border-ochre/25 bg-ochre-light/40">
              <label
                htmlFor="company_cui"
                className="block text-xs font-semibold text-ink"
              >
                CUI / CIF firmă
              </label>
              <input
                id="company_cui"
                name="company_cui"
                type="text"
                placeholder="Ex: RO12345678"
                className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-ink font-mono uppercase placeholder:font-sans placeholder:normal-case placeholder:text-ink-muted/70 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
              />
              <p className="text-[11px] text-ink-muted">
                Vei putea verifica firma în Registrul ANAF direct din profil
                pentru insigna de firmă verificată.
              </p>
            </div>
          )}

          {/* Oraș și Telefon */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="city"
                className="block text-xs font-semibold text-ink"
              >
                Oraș
              </label>
              <div className="relative">
                <MapPin
                  className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <select
                  id="city"
                  name="city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-ink focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
                >
                  {RENTA_CITIES.map((cityOption) => (
                    <option key={cityOption} value={cityOption}>
                      {cityOption}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="phone"
                className="block text-xs font-semibold text-ink"
              >
                Telefon de contact{" "}
                <span className="font-normal text-ink-muted">(opțional)</span>
              </label>
              <div className="relative">
                <Phone
                  className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="0722 000 000"
                  className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
                />
              </div>
            </div>
          </div>

          {/* Email */}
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

          {/* Parolă */}
          <div className="space-y-1.5">
            <label
              htmlFor="password"
              className="block text-xs font-semibold text-ink"
            >
              Parolă{" "}
              <span className="font-normal text-ink-muted">
                (minim 6 caractere)
              </span>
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
                minLength={6}
                autoComplete="new-password"
                placeholder="Alege o parolă sigură"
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
            className="bg-ochre hover:bg-ochre-hover text-white rounded-xl py-3 px-4 font-semibold text-sm shadow-sm w-full inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
          >
            <span>{loading ? "Se creează contul..." : "Creează cont"}</span>
          </button>
        </form>

        {/* Footer card */}
        <div className="relative pt-5 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
          <span className="text-ink-muted">Ai deja un cont?</span>
          <Link
            href="/login"
            className="inline-flex items-center gap-1 font-semibold text-ochre hover:text-ochre-hover transition-colors"
          >
            <span>Autentifică-te</span>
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
