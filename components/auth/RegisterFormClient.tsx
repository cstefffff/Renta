"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Search,
  User,
  UserPlus,
} from "lucide-react";
import { signUpAction } from "@/app/actions/auth";
import { lookupCompanyByCuiAction } from "@/app/actions/trust";
import {
  normalizeRomanianCui,
  validateRomanianCuiChecksum,
} from "@/lib/anaf/client";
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
  const [accountType, setAccountType] = useState<"individual" | "company">(
    "individual"
  );
  const [city, setCity] = useState<string>(RENTA_CITIES[0]);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Stări controlate pentru cardul Business + auto-completare din Registrul Public ANAF.
  // Explicație C/Java:
  // - `useRef` se comportă ca un câmp de instanță mutabil (`private int requestSeq`)
  //   care persistă între re-randări fără a declanșa re-randarea componentei.
  // - Incrementând `lookupRequestIdRef.current` la fiecare cerere nouă, ignorăm
  //   răspunsurile asincrone ajunse târziu (protecție anti race-condition).
  const [companyCui, setCompanyCui] = useState<string>("");
  const [companyDisplayName, setCompanyDisplayName] = useState<string>("");
  const [companyNameFromAnaf, setCompanyNameFromAnaf] =
    useState<boolean>(false);
  const [anafLookupLoading, setAnafLookupLoading] = useState<boolean>(false);
  const [anafLookupResult, setAnafLookupResult] = useState<{
    cui: string;
    denumire: string;
    adresa: string;
  } | null>(null);
  const [anafLookupError, setAnafLookupError] = useState<string | null>(null);
  const lookupRequestIdRef = useRef<number>(0);
  const lastLookedUpCuiRef = useRef<string>("");

  const runAnafLookup = useCallback(
    async (rawCui: string, options?: { force?: boolean }) => {
      const digits = normalizeRomanianCui(rawCui);

      if (!digits) {
        setAnafLookupResult(null);
        setAnafLookupError(
          "Introdu CUI-ul firmei (ex: RO14399840 sau 14399840) pentru preluarea din ANAF."
        );
        return;
      }

      if (!validateRomanianCuiChecksum(digits)) {
        setAnafLookupResult(null);
        setAnafLookupError(
          "CUI-ul introdus nu are o cifră de control validă ANAF. Verifică cifrele sau completează denumirea manual."
        );
        return;
      }

      if (!options?.force && lastLookedUpCuiRef.current === digits) {
        return;
      }

      const requestId = ++lookupRequestIdRef.current;
      lastLookedUpCuiRef.current = digits;
      setAnafLookupLoading(true);
      setAnafLookupError(null);

      try {
        const res = await lookupCompanyByCuiAction(rawCui);
        if (lookupRequestIdRef.current !== requestId) {
          return;
        }

        if (res.success && res.data) {
          setAnafLookupResult({
            cui: res.data.cui,
            denumire: res.data.denumire,
            adresa: res.data.adresa,
          });
          setCompanyDisplayName(res.data.denumire);
          setCompanyNameFromAnaf(true);
          setAnafLookupError(null);
        } else {
          setAnafLookupResult(null);
          setAnafLookupError(
            res.error ||
              "Nu am putut prelua denumirea firmei din ANAF. O poți introduce manual mai jos."
          );
        }
      } catch {
        if (lookupRequestIdRef.current !== requestId) {
          return;
        }
        setAnafLookupResult(null);
        setAnafLookupError(
          "Serviciul public ANAF nu a putut fi contactat momentan. Poți introduce manual denumirea firmei."
        );
      } finally {
        if (lookupRequestIdRef.current === requestId) {
          setAnafLookupLoading(false);
        }
      }
    },
    []
  );

  // Auto-lookup ANAF cu debounce 650ms când CUI-ul tastat are cifră de control validă.
  useEffect(() => {
    if (accountType !== "company") {
      return;
    }

    const digits = normalizeRomanianCui(companyCui);

    if (!digits) {
      lastLookedUpCuiRef.current = "";
      setAnafLookupResult(null);
      setAnafLookupError(null);
      return;
    }

    if (!validateRomanianCuiChecksum(digits)) {
      return;
    }

    if (digits === lastLookedUpCuiRef.current) {
      return;
    }

    const timerId = window.setTimeout(() => {
      void runAnafLookup(companyCui);
    }, 650);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [accountType, companyCui, runAnafLookup]);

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

    let redirecting = false;

    try {
      const result = await signUpAction(formData);

      if (result && !result.success && result.error) {
        setErrorMsg(result.error);
      } else if (
        result &&
        result.success &&
        result.data?.requiresEmailConfirmation === false
      ) {
        // Contul a fost creat și autentificat automat -> încărcare completă către `/profil`
        // pentru a trimite imediat cookie-urile noi și a evita cache-ul Next.js Router.
        redirecting = true;
        window.location.assign("/profil");
      } else if (result && "message" in result && result.message) {
        setSuccessMsg(result.message);
      } else {
        redirecting = true;
        window.location.assign("/profil");
      }
    } catch (err) {
      // Dacă Server Action-ul a făcut redirect(), Next.js gestionează navigarea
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

          {/* Prenume și Nume de familie — câmpuri obligatorii distincte (pregătit KYC) */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="first_name"
                  className="block text-xs font-semibold text-ink"
                >
                  {accountType === "company"
                    ? "Prenume reprezentant"
                    : "Prenume"}{" "}
                  <span className="text-rose-600" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  id="first_name"
                  name="first_name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={50}
                  autoComplete="given-name"
                  placeholder="Ex: Andrei"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="last_name"
                  className="block text-xs font-semibold text-ink"
                >
                  {accountType === "company"
                    ? "Nume reprezentant"
                    : "Nume de familie"}{" "}
                  <span className="text-rose-600" aria-hidden="true">
                    *
                  </span>
                </label>
                <input
                  id="last_name"
                  name="last_name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={50}
                  autoComplete="family-name"
                  placeholder="Ex: Popescu"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
                />
              </div>
            </div>
            <p className="text-[11px] text-ink-muted">
              Introdu prenumele și numele exact ca în actul de identitate
              (necesar pentru verificarea identității).
            </p>
          </div>

          {/* Date firmă (CUI cu auto-completare ANAF -> Denumire firmă) doar pentru conturi Business */}
          {accountType === "company" && (
            <div className="space-y-4 p-4 rounded-xl border border-ochre/25 bg-ochre-light/40">
              {/* 1. CUI / CIF firmă (primul — declanșează auto-completarea ANAF) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="company_cui"
                  className="block text-xs font-semibold text-ink"
                >
                  CUI / CIF firmă
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="company_cui"
                    name="company_cui"
                    type="text"
                    value={companyCui}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setCompanyCui(nextValue);
                      const nextDigits = normalizeRomanianCui(nextValue);
                      if (
                        anafLookupResult &&
                        nextDigits !== anafLookupResult.cui
                      ) {
                        setAnafLookupResult(null);
                        setCompanyNameFromAnaf(false);
                      }
                      if (anafLookupError) {
                        setAnafLookupError(null);
                      }
                    }}
                    placeholder="Ex: RO14399840 sau 14399840"
                    className="w-full flex-1 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-ink font-mono uppercase placeholder:font-sans placeholder:normal-case placeholder:text-ink-muted/70 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => void runAnafLookup(companyCui, { force: true })}
                    disabled={anafLookupLoading || !companyCui.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl border border-ochre/30 bg-white hover:bg-ochre-light/70 text-ochre font-semibold text-xs whitespace-nowrap shrink-0 transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {anafLookupLoading ? (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin shrink-0"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : (
                      <Search
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {anafLookupLoading ? "Se caută..." : "Caută"}
                    </span>
                  </button>
                </div>

                {/* Confirmare verde compactă cu datele preluate din Registrul ANAF */}
                {anafLookupResult && (
                  <div
                    role="status"
                    className="rounded-lg border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-xs text-emerald-900 flex items-start gap-2"
                  >
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold text-emerald-950 break-words">
                        {anafLookupResult.denumire}
                      </div>
                      <div className="text-[11px] text-emerald-900/80 break-words">
                        Sediu social: {anafLookupResult.adresa}
                      </div>
                    </div>
                  </div>
                )}

                {/* Eroare discretă ANAF (nu blochează completarea manuală) */}
                {anafLookupError && (
                  <div
                    role="status"
                    className="rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-900 flex items-start gap-2"
                  >
                    <AlertCircle
                      className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>{anafLookupError}</span>
                  </div>
                )}

                <p className="text-[11px] text-ink-muted">
                  Introdu CUI-ul pentru a completa automat denumirea firmei din
                  Registrul ANAF. Ulterior vei putea activa insigna de firmă
                  verificată direct din profil.
                </p>
              </div>

              {/* 2. Denumire firmă sau atelier (al doilea, auto-completat din ANAF și editabil) */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label
                    htmlFor="display_name"
                    className="block text-xs font-semibold text-ink"
                  >
                    Denumire firmă sau atelier{" "}
                    <span className="text-rose-600" aria-hidden="true">
                      *
                    </span>
                  </label>
                  {companyNameFromAnaf && anafLookupResult && (
                    <span className="text-[11px] font-medium text-emerald-700">
                      Completat automat din ANAF
                    </span>
                  )}
                </div>
                <input
                  id="display_name"
                  name="display_name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="organization"
                  value={companyDisplayName}
                  onChange={(e) => {
                    setCompanyDisplayName(e.target.value);
                    if (companyNameFromAnaf) {
                      setCompanyNameFromAnaf(false);
                    }
                  }}
                  placeholder="Ex: Atelier Scule Pro SRL"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder:text-ink-muted/70 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
                />
              </div>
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
