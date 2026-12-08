import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  LogOut,
  Mail,
  MapPin,
  Package,
  Plus,
  ShieldCheck,
  Star,
  User,
} from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getActiveTaxonomy } from "@/lib/taxonomy/server";
import { getMyFullProfile, signOutAction } from "@/app/actions/auth";
import { getMyListingsAction } from "@/app/actions/listings";
import { getMyMarketingOptInAction } from "@/app/actions/marketing";
import {
  ProfileForm,
  type ProfileData,
} from "@/components/profile/ProfileForm";
import { GdprPrivacyPanel } from "@/components/profile/GdprPrivacyPanel";

export const dynamic = "force-dynamic";

/**
 * Pagina de Profil (`/profil`) — Async Server Component cu Estetică Modern Storefront.
 *
 * Explicație pentru C/Java:
 * Folosește `Promise.all([getMyFullProfile(), getMyListingsAction()])` pentru a
 * interoga în paralel atât profilul complet (public + privat), cât și inventarul
 * utilizatorului, randând un dashboard structurat pe 2 coloane și 4 carduri KPI.
 */
export default async function ProfilPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (searchParams) {
    const resolvedParams = await searchParams;
    const rawViewAs = resolvedParams.viewAs;
    const viewAs = Array.isArray(rawViewAs) ? rawViewAs[0] : rawViewAs;
    if (viewAs && viewAs.trim()) {
      redirect(`/admin/utilizatori/${encodeURIComponent(viewAs.trim())}`);
    }
  }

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
            Pentru a vizualiza și edita profilul tău, configurează variabilele
            Supabase în <code className="font-mono">.env.local</code>.
          </p>
          <Link href="/status-db" className="catalog-btn-primary">
            Mergi la Status Bază de Date &rarr;
          </Link>
        </div>
      </div>
    );
  }

  const [fullProfile, myListings, taxonomy, marketingPref] = await Promise.all([
    getMyFullProfile(),
    getMyListingsAction(),
    getActiveTaxonomy(),
    getMyMarketingOptInAction(),
  ]);

  if (!fullProfile) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center mx-auto">
            <User className="w-6 h-6" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Autentifică-te pentru a-ți vedea profilul
          </h1>
          <p className="text-sm text-ink-muted">
            Accesează contul tău RentA pentru a-ți gestiona datele de profil,
            verificările de încredere, plățile și anunțurile.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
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

  const { profile, privateData, email, firstName, lastName } = fullProfile;

  const profileData: ProfileData = {
    id: profile.id,
    email,
    first_name: firstName,
    last_name: lastName,
    full_name: profile.display_name,
    account_type: profile.account_type,
    company_cui: profile.company_cui ?? privateData?.company_cui ?? null,
    company_legal_name:
      (privateData as { company_legal_name?: string | null } | null)
        ?.company_legal_name ?? null,
    company_address:
      (privateData as { company_address?: string | null } | null)
        ?.company_address ?? null,
    city: profile.city || "București",
    phone: profile.phone ?? privateData?.phone ?? null,
    bio: profile.bio ?? null,
    avatar_url: profile.avatar_url ?? null,
    phone_verified: profile.phone_verified,
    kyb_verified: profile.kyb_verified,
    rating_avg: profile.rating_avg,
    rating_count: profile.rating_count,
  };

  const isCompany = profileData.account_type === "company";
  const isAdmin = privateData?.role === "admin";
  const activeListingsCount = myListings.filter(
    (item) => item.status === "available"
  ).length;

  // Calcul nivel de încredere (0%, 50%, 100%)
  const totalTrustSteps = isCompany ? 2 : 1;
  const completedTrustSteps =
    (profileData.phone_verified ? 1 : 0) +
    (isCompany && profileData.kyb_verified ? 1 : 0);
  const trustPercent = Math.round(
    (completedTrustSteps / totalTrustSteps) * 100
  );
  const reviewsCount = Number(profileData.rating_count ?? 0);
  const avgRating = reviewsCount > 0 ? Number(profileData.rating_avg ?? 0) : 0;

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24 md:pb-10 space-y-4 sm:space-y-6">
      {/* 1. BANDA DE SUMAR SUS (3 MINI-CARDURI KPI COMPACTE — Stil unitar cu /rezervarile-mele) */}
      <section
        aria-label="Sumar profil"
        className="grid grid-cols-3 gap-2 sm:gap-3"
      >
        {/* KPI 1: Anunțuri active (clicabil către /listarile-mele) */}
        <Link
          href="/listarile-mele"
          className="p-2.5 sm:p-3.5 rounded-2xl border bg-white border-slate-200/80 hover:border-ochre/40 shadow-2xs transition-all group block"
        >
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-ochre-light text-ochre flex items-center justify-center shrink-0">
              <Package
                className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
            <span className="text-lg sm:text-xl font-display font-extrabold text-ink group-hover:text-ochre transition-colors leading-none">
              {activeListingsCount}
            </span>
          </div>
          <div className="text-[11px] sm:text-xs font-medium text-ink-muted truncate mt-1.5">
            Anunțuri
          </div>
        </Link>

        {/* KPI 2: Nivel de verificare */}
        <div className="p-2.5 sm:p-3.5 rounded-2xl border bg-white border-slate-200/80 shadow-2xs">
          <div className="flex items-center gap-2">
            <span
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 ${
                trustPercent === 100
                  ? "bg-emerald-50 text-emerald-600"
                  : "bg-amber-50 text-amber-600"
              }`}
            >
              <ShieldCheck
                className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
            <span className="text-lg sm:text-xl font-display font-extrabold text-ink leading-none">
              {trustPercent}%
            </span>
          </div>
          <div className="text-[11px] sm:text-xs font-medium text-ink-muted truncate mt-1.5">
            Verificat
          </div>
        </div>

        {/* KPI 3: Rating & Recenzii */}
        <div className="p-2.5 sm:p-3.5 rounded-2xl border bg-white border-slate-200/80 shadow-2xs">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center shrink-0">
              <Star
                className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
            <span className="text-lg sm:text-xl font-display font-extrabold text-ink leading-none">
              {avgRating > 0 ? avgRating.toFixed(1) : "—"}
            </span>
          </div>
          <div className="text-[11px] sm:text-xs font-medium text-ink-muted truncate mt-1.5">
            {reviewsCount === 0
              ? "Rating"
              : reviewsCount === 1
                ? "1 recenzie"
                : `${reviewsCount} recenzii`}
          </div>
        </div>
      </section>

      {/* 2. HERO CARD PROFIL — Estetica Modern Storefront */}
      <section className="relative overflow-hidden rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-7 shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-ochre-light/50 blur-3xl"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Stânga: Avatar rotunjit + Identitate + Insigne */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5">
            <div className="relative w-20 h-20 rounded-2xl border border-slate-200 bg-ochre-light/70 text-ochre ring-4 ring-slate-100 overflow-hidden flex items-center justify-center shrink-0 font-display text-2xl font-extrabold shadow-xs">
              {profileData.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profileData.avatar_url}
                  alt={profileData.full_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>
                  {(profileData.full_name || "R").slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {/* Rândul de insigne (Pills) */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-ochre-light text-ochre font-semibold">
                  {isCompany ? (
                    <Building2
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  ) : (
                    <User
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  )}
                  <span>{isCompany ? "Cont Business" : "Cont Personal"}</span>
                </span>

                {profileData.phone_verified && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                    <BadgeCheck
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Telefon verificat</span>
                  </span>
                )}

                {isCompany && profileData.kyb_verified && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                    <BadgeCheck
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Business verificat ANAF</span>
                  </span>
                )}

                {isAdmin && (
                  <Link
                    href="/admin"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors"
                  >
                    <ShieldCheck
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Super-Admin</span>
                  </Link>
                )}
              </div>

              {/* Numele utilizatorului / firmei */}
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
                {profileData.full_name}
              </h1>

              {/* Meta informații: Email, Oraș, Bio scurt */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin
                    className="w-3.5 h-3.5 text-ochre shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <strong className="text-ink font-medium">
                    {profileData.city}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Mail
                    className="w-3.5 h-3.5 text-ink-muted shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span className="break-all sm:break-normal">
                    {profileData.email}
                  </span>
                </span>
                {isCompany && profileData.company_cui && (
                  <span className="font-mono text-[11px] bg-slate-100 text-ink px-2 py-0.5 rounded-md">
                    CUI: {profileData.company_cui}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Dreapta: Acțiuni Rapide — grilă 2 coloane echilibrată pe mobil (`360px`), flex-wrap pe `sm+` */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full lg:w-auto">
            <Link
              href={`/profil/${profileData.id}`}
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-ink text-xs font-semibold transition-all text-center"
            >
              <User
                className="w-4 h-4 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="truncate">Profil public</span>
            </Link>

            <Link
              href="/listarile-mele"
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-ink text-xs font-semibold transition-all text-center"
            >
              <Package
                className="w-4 h-4 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="truncate">
                Inventarul meu ({myListings.length})
              </span>
            </Link>

            <Link
              href="/rezervarile-mele"
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-ink text-xs font-semibold transition-all text-center"
            >
              <CalendarDays
                className="w-4 h-4 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="truncate">Rezervări</span>
            </Link>

            <Link
              href="/listarile-mele/nou"
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-ochre hover:bg-ochre/90 text-white text-xs font-semibold shadow-xs transition-all text-center"
            >
              <Plus
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="truncate">Listează obiect</span>
            </Link>

            <form
              action={signOutAction}
              className="col-span-2 sm:col-span-1 sm:w-auto"
            >
              <button
                type="submit"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-white hover:bg-rose-50 text-ink-muted hover:text-rose-700 border border-slate-200/90 hover:border-rose-200 text-xs font-semibold transition-all cursor-pointer"
                title="Deconectare din cont"
              >
                <LogOut
                  className="w-4 h-4 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Delogare</span>
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* 3. LAYOUT PRINCIPAL PE 2 COLOANE (Stânga 7 col: Date Profil & Verificări | Dreapta 5 col: Plăți, Încasări & Facturi) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* COLOANA STÂNGA (7 / 12) — Datele Profilului */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-sm space-y-6">
            <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center rounded-full bg-ochre-light px-2.5 py-0.5 text-[11px] font-semibold text-ochre">
                  Setări Cont
                </span>
                <h2 className="font-display text-lg sm:text-xl font-bold text-ink mt-1">
                  Datele Profilului &amp; Contact
                </h2>
              </div>
              <span className="text-xs text-ink-muted">
                Actualizare instantă în catalog
              </span>
            </div>

            <ProfileForm profile={profileData} cities={taxonomy.cities} />
          </section>
        </div>

        {/* COLOANA DREAPTA (5 / 12) — Plăți, Încasări & Facturi */}
        <div className="lg:col-span-5 space-y-6">
          {/* Card Plăți, Încasări & Facturi */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0">
                <CreditCard
                  className="w-5 h-5"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-ink">
                    Plăți, Încasări &amp; Facturi
                  </h2>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-ochre-light text-ochre">
                    Plăți protejate
                  </span>
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Configurează contul bancar pentru încasarea chiriilor și
                  descarcă facturile fiscale de comision.
                </p>
              </div>
            </div>

            <ul className="space-y-2 text-xs text-ink-muted bg-slate-50/80 rounded-xl p-3.5 border border-slate-200/70">
              <li className="flex items-center gap-2">
                <CheckCircle2
                  className="w-4 h-4 text-ochre shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>
                  Primești <strong className="text-ink">90% din chirie</strong>{" "}
                  direct în cont (10% comision platformă)
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2
                  className="w-4 h-4 text-ochre shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>
                  Garanțiile sunt protejate pe toată durata închirierii
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2
                  className="w-4 h-4 text-ochre shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Facturi fiscale PDF generate automat</span>
              </li>
            </ul>

            <Link
              href="/profil/plati"
              className="catalog-btn-primary w-full inline-flex items-center justify-center gap-2"
            >
              <span>Deschide Panoul de Plăți &amp; Facturi</span>
              <ArrowRight
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </Link>
          </section>
        </div>
      </div>

      {/* 4. CONTROLUL DATELOR TALE (Compact, pe toată lățimea, în partea de jos) */}
      <GdprPrivacyPanel initialMarketingOptIn={marketingPref.optIn} />
    </div>
  );
}
