"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Camera,
  Check,
  CheckCircle2,
  AlertCircle,
  Circle,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  Phone,
  Save,
  Search,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { updateProfileAction } from "@/app/actions/auth";
import {
  lookupCompanyByCuiAction,
  requestPhoneOtpAction,
  verifyPhoneOtpAction,
  verifyCompanyAnafAction,
} from "@/app/actions/trust";
import {
  normalizeRomanianCui,
  validateRomanianCuiChecksum,
} from "@/lib/anaf/client";
import { RENTA_CITIES, type PlatformCity } from "@/lib/types/database";

/**
 * Interfața Props pentru formularul de profil (`components/profile/ProfileForm.tsx`).
 *
 * Explicație pentru C/Java:
 * Această interfață combină câmpurile publice din `public.profiles` (`display_name`,
 * `bio`, `avatar_url`, `rating_avg`) cu câmpurile private din `public.profile_private`
 * (`phone`, `company_cui`, `company_legal_name`, `company_address`) pe care doar
 * proprietarul contului le poate vedea și edita.
 */
export interface ProfileData {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  account_type: "individual" | "company";
  company_cui: string | null;
  company_legal_name?: string | null;
  company_address?: string | null;
  city: string;
  phone: string | null;
  bio: string | null;
  avatar_url?: string | null;
  phone_verified?: boolean;
  kyb_verified?: boolean;
  rating_avg?: number | null;
  rating_count?: number;
}

interface ProfileFormProps {
  profile: ProfileData;
  /** Lista orașelor active din DB (`getActiveTaxonomy()`), cu fallback la `RENTA_CITIES`. */
  cities?: readonly (string | Pick<PlatformCity, "name">)[];
}

/**
 * Verifică dacă denumirea firmei este goală sau coincide încă cu numele personal
 * (`Prenume Nume`), situație în care putem auto-completa denumirea oficială din ANAF.
 */
function isEmptyOrPersonalName(
  companyName: string,
  first: string,
  last: string
): boolean {
  const cleanCompany = companyName.trim().replace(/\s+/g, " ").toLowerCase();
  if (!cleanCompany) return true;
  const cleanPersonal = `${first} ${last}`
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  return Boolean(cleanPersonal) && cleanCompany === cleanPersonal;
}

export function ProfileForm({ profile, cities }: ProfileFormProps) {
  const router = useRouter();
  const baseCities: readonly string[] =
    cities && cities.length > 0
      ? cities.map((c) => (typeof c === "string" ? c : c.name))
      : RENTA_CITIES;
  const currentCity = profile.city || "București";
  const cityOptions =
    currentCity && !baseCities.includes(currentCity)
      ? [...baseCities, currentCity]
      : baseCities;
  // Stare View / Edit — implicit închis (mod vizualizare curată)
  const [isEditing, setIsEditing] = useState(false);
  const [accountType, setAccountType] = useState<"individual" | "company">(
    profile.account_type || "individual"
  );
  // Câmpuri controlate în formularul de editare:
  // Păstrează intacte `firstName` și `lastName` la trecerea Personal <-> Business
  // și permit auto-completarea `companyDisplayName` din Registrul Public ANAF.
  const [firstName, setFirstName] = useState(profile.first_name ?? "");
  const [lastName, setLastName] = useState(profile.last_name ?? "");
  const [companyDisplayName, setCompanyDisplayName] = useState(
    profile.full_name ?? ""
  );
  const [editCui, setEditCui] = useState(profile.company_cui ?? "");
  const [anafLookupLoading, setAnafLookupLoading] = useState(false);
  const [anafLookupResult, setAnafLookupResult] = useState<{
    cui: string;
    denumire: string;
    adresa: string;
  } | null>(null);
  const [anafLookupError, setAnafLookupError] = useState<string | null>(null);
  const [companyNameFromAnaf, setCompanyNameFromAnaf] = useState(false);
  const editLookupRequestIdRef = useRef<number>(0);
  const lastLookedUpEditCuiRef = useRef<string>("");

  const [selectedAvatarName, setSelectedAvatarName] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // --- Stări inline pentru verificarea telefonului (OTP 6 cifre) ---
  // Explicație C/Java: Variabile de stare locale echivalente cu câmpuri private
  // ale unui controller UI care se resetează/sincronizează la refresh de pe server.
  const [phoneInput, setPhoneInput] = useState(profile.phone ?? "");
  const [displayPhone, setDisplayPhone] = useState<string | null>(
    profile.phone ?? null
  );
  const [isPhoneVerified, setIsPhoneVerified] = useState(
    Boolean(profile.phone_verified)
  );
  const [showPhoneVerify, setShowPhoneVerify] = useState(false);
  const [otpRequested, setOtpRequested] = useState(false);
  const [devOtpCode, setDevOtpCode] = useState<string | null>(null);
  const [otpExpiresIn, setOtpExpiresIn] = useState<number>(10);
  const [otpCode, setOtpCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpSuccess, setOtpSuccess] = useState<string | null>(null);

  // --- Stări inline pentru verificarea firmei ANAF (doar cont Business) ---
  const [cuiInput, setCuiInput] = useState(profile.company_cui ?? "");
  const [verifiedCui, setVerifiedCui] = useState<string | null>(
    profile.company_cui ?? null
  );
  const [isKybVerified, setIsKybVerified] = useState(
    Boolean(profile.kyb_verified)
  );
  const [verifiedCompanyName, setVerifiedCompanyName] = useState<string | null>(
    profile.company_legal_name ?? null
  );
  const [verifiedCompanyAddress, setVerifiedCompanyAddress] = useState<
    string | null
  >(profile.company_address ?? null);
  const [showAnafVerify, setShowAnafVerify] = useState(false);
  const [anafBusy, setAnafBusy] = useState(false);
  const [anafError, setAnafError] = useState<string | null>(null);

  // Sincronizăm stările locale când props-urile din Server Component se reîmprospătează
  useEffect(() => {
    setAccountType(profile.account_type || "individual");
    setFirstName(profile.first_name ?? "");
    setLastName(profile.last_name ?? "");
    setCompanyDisplayName(profile.full_name ?? "");
    setEditCui(profile.company_cui ?? "");
    setDisplayPhone(profile.phone ?? null);
    setPhoneInput(profile.phone ?? "");
    setIsPhoneVerified(Boolean(profile.phone_verified));
    setVerifiedCui(profile.company_cui ?? null);
    setCuiInput(profile.company_cui ?? "");
    setIsKybVerified(Boolean(profile.kyb_verified));
    setVerifiedCompanyName(profile.company_legal_name ?? null);
    setVerifiedCompanyAddress(profile.company_address ?? null);
  }, [
    profile.account_type,
    profile.first_name,
    profile.last_name,
    profile.full_name,
    profile.phone,
    profile.phone_verified,
    profile.company_cui,
    profile.kyb_verified,
    profile.company_legal_name,
    profile.company_address,
  ]);

  const runEditAnafLookup = useCallback(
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

      if (!options?.force && lastLookedUpEditCuiRef.current === digits) {
        return;
      }

      const requestId = ++editLookupRequestIdRef.current;
      lastLookedUpEditCuiRef.current = digits;
      setAnafLookupLoading(true);
      setAnafLookupError(null);

      try {
        const res = await lookupCompanyByCuiAction(rawCui);
        if (editLookupRequestIdRef.current !== requestId) {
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
        if (editLookupRequestIdRef.current !== requestId) {
          return;
        }
        setAnafLookupResult(null);
        setAnafLookupError(
          "Serviciul public ANAF nu a putut fi contactat momentan. Poți introduce manual denumirea firmei."
        );
      } finally {
        if (editLookupRequestIdRef.current === requestId) {
          setAnafLookupLoading(false);
        }
      }
    },
    []
  );

  // Auto-lookup ANAF cu debounce 650ms în modul editare Business pe CUI valid.
  useEffect(() => {
    if (!isEditing || accountType !== "company") {
      return;
    }

    const digits = normalizeRomanianCui(editCui);

    if (!digits) {
      lastLookedUpEditCuiRef.current = "";
      setAnafLookupResult(null);
      setAnafLookupError(null);
      return;
    }

    if (!validateRomanianCuiChecksum(digits)) {
      return;
    }

    if (digits === lastLookedUpEditCuiRef.current) {
      return;
    }

    const timerId = window.setTimeout(() => {
      void runEditAnafLookup(editCui);
    }, 650);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [isEditing, accountType, editCui, runEditAnafLookup]);

  function handleStartEdit() {
    const initialFirst = profile.first_name ?? "";
    const initialLast = profile.last_name ?? "";
    const initialDisplay = profile.full_name ?? "";
    const initialCui = profile.company_cui ?? "";
    const initialDigits = normalizeRomanianCui(initialCui);

    // Dacă există deja un CUI salvat și valid, iar denumirea firmei este goală
    // sau coincide încă cu numele personal, lăsăm `lastLookedUpEditCuiRef` gol
    // ca efectul să pre-completeze automat o dată denumirea oficială din ANAF.
    const shouldAutoFetchOnOpen =
      validateRomanianCuiChecksum(initialDigits) &&
      isEmptyOrPersonalName(initialDisplay, initialFirst, initialLast);

    setAccountType(profile.account_type || "individual");
    setFirstName(initialFirst);
    setLastName(initialLast);
    setCompanyDisplayName(initialDisplay);
    setEditCui(initialCui);
    setAnafLookupLoading(false);
    setAnafLookupResult(null);
    setAnafLookupError(null);
    setCompanyNameFromAnaf(false);
    editLookupRequestIdRef.current += 1;
    lastLookedUpEditCuiRef.current = shouldAutoFetchOnOpen ? "" : initialDigits;

    setSelectedAvatarName(null);
    setStatusMessage(null);
    setShowPhoneVerify(false);
    setShowAnafVerify(false);
    setIsEditing(true);
  }

  function handleCancelEdit() {
    setAccountType(profile.account_type || "individual");
    setFirstName(profile.first_name ?? "");
    setLastName(profile.last_name ?? "");
    setCompanyDisplayName(profile.full_name ?? "");
    setEditCui(profile.company_cui ?? "");
    setAnafLookupLoading(false);
    setAnafLookupResult(null);
    setAnafLookupError(null);
    setCompanyNameFromAnaf(false);
    editLookupRequestIdRef.current += 1;
    lastLookedUpEditCuiRef.current = "";

    setSelectedAvatarName(null);
    setStatusMessage(null);
    setIsEditing(false);
  }

  async function handleRequestOtp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOtpBusy(true);
    setOtpError(null);
    setOtpSuccess(null);

    try {
      const res = await requestPhoneOtpAction(phoneInput.trim());
      if (!res.success) {
        setOtpError(res.error || "Nu s-a putut trimite codul de confirmare.");
        return;
      }

      setOtpRequested(true);
      setDevOtpCode(res.data?.devOtpCode ?? null);
      setOtpExpiresIn(res.data?.expiresInMinutes ?? 10);
      if (res.data?.phone) {
        setPhoneInput(res.data.phone);
      }
      setOtpSuccess(
        res.message ||
          "Codul de confirmare de 6 cifre a fost generat. Introdu-l mai jos."
      );
    } catch {
      setOtpError("Eroare la comunicarea cu serverul de verificare.");
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleVerifyOtp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOtpBusy(true);
    setOtpError(null);
    setOtpSuccess(null);

    try {
      const res = await verifyPhoneOtpAction(
        phoneInput.trim(),
        otpCode.trim()
      );
      if (!res.success) {
        setOtpError(
          res.error || "Codul de confirmare introdus este invalid sau expirat."
        );
        return;
      }

      setIsPhoneVerified(true);
      setDisplayPhone(phoneInput.trim());
      setShowPhoneVerify(false);
      setOtpRequested(false);
      setDevOtpCode(null);
      setOtpCode("");
      setStatusMessage({
        type: "success",
        text: res.message || "Numărul de telefon a fost verificat cu succes.",
      });
      router.refresh();
    } catch {
      setOtpError("Eroare la verificarea codului de confirmare.");
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleVerifyAnaf(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAnafBusy(true);
    setAnafError(null);

    try {
      const res = await verifyCompanyAnafAction(cuiInput.trim());
      if (!res.success) {
        setAnafError(
          res.error || "Nu s-a putut valida CUI-ul în Registrul ANAF."
        );
        return;
      }

      const data = res.data as
        | {
            cui?: string;
            company_name?: string;
            denumire?: string;
            address?: string;
            adresa?: string;
          }
        | undefined;

      setIsKybVerified(true);
      setVerifiedCui(data?.cui ?? cuiInput.trim().toUpperCase());
      setVerifiedCompanyName(
        data?.company_name ?? data?.denumire ?? verifiedCompanyName
      );
      setVerifiedCompanyAddress(
        data?.address ?? data?.adresa ?? verifiedCompanyAddress
      );
      setShowAnafVerify(false);
      setStatusMessage({
        type: "success",
        text:
          res.message || "Firma a fost verificată automat în Registrul ANAF.",
      });
      router.refresh();
    } catch {
      setAnafError("Eroare la interogarea serviciului ANAF.");
    } finally {
      setAnafBusy(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setStatusMessage(null);

    const formData = new FormData(event.currentTarget);
    formData.set("account_type", accountType);

    // Normalizăm Prenume + Nume de familie și calculăm `display_name` / `full_name`
    const firstNameVal = String(formData.get("first_name") ?? "")
      .trim()
      .replace(/\s+/g, " ");
    const lastNameVal = String(formData.get("last_name") ?? "")
      .trim()
      .replace(/\s+/g, " ");
    formData.set("first_name", firstNameVal);
    formData.set("last_name", lastNameVal);

    const displayNameVal =
      accountType === "company"
        ? String(formData.get("display_name") ?? "")
            .trim()
            .replace(/\s+/g, " ")
        : `${firstNameVal} ${lastNameVal}`.trim();
    formData.set("display_name", displayNameVal);
    formData.set("full_name", displayNameVal);

    try {
      const result = await updateProfileAction(formData);
      if (result && !result.success) {
        setStatusMessage({
          type: "error",
          text: result.error || "Eroare la validarea datelor.",
        });
      } else {
        setStatusMessage({
          type: "success",
          text:
            result?.message ||
            "Datele profilului tău au fost salvate cu succes.",
        });
        setSelectedAvatarName(null);
        setIsEditing(false);
        router.refresh();
      }
    } catch {
      setStatusMessage({
        type: "error",
        text: "A apărut o eroare la salvarea profilului.",
      });
    } finally {
      setLoading(false);
    }
  }

  const isCompanyProfile = profile.account_type === "company";

  const statusBanner = statusMessage ? (
    <div
      role={statusMessage.type === "error" ? "alert" : "status"}
      className={`p-4 rounded-xl border text-xs font-medium flex items-start gap-2.5 ${
        statusMessage.type === "success"
          ? "border-emerald-200 bg-emerald-50/90 text-emerald-900"
          : "border-red-200 bg-red-50/90 text-red-900"
      }`}
    >
      {statusMessage.type === "success" ? (
        <CheckCircle2
          className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
          strokeWidth={1.8}
          aria-hidden="true"
        />
      ) : (
        <AlertCircle
          className="w-4 h-4 text-red-600 shrink-0 mt-0.5"
          strokeWidth={1.8}
          aria-hidden="true"
        />
      )}
      <span>{statusMessage.text}</span>
    </div>
  ) : null;

  // --- MOD VIZUALIZARE (implicit închis) ---
  if (!isEditing) {
    return (
      <div className="space-y-5">
        {statusBanner}

        {/* Antet rezumat: Avatar + Tip cont + Buton Editează informațiile */}
        <div className="p-4 sm:p-5 rounded-xl border border-slate-200/80 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden flex items-center justify-center shrink-0 font-display text-lg font-extrabold text-ochre">
              {profile.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>
                  {(profile.full_name || "R").slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-ochre-light text-ochre text-[11px] font-semibold">
                {isCompanyProfile ? (
                  <Building2
                    className="w-3 h-3 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                ) : (
                  <User
                    className="w-3 h-3 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                )}
                <span>{isCompanyProfile ? "Business" : "Personal"}</span>
              </span>
              <div className="font-display text-base font-bold text-ink truncate">
                {profile.full_name}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartEdit}
            className="catalog-btn-secondary w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
          >
            <Pencil
              className="w-4 h-4 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Editează informațiile</span>
          </button>
        </div>

        {/* Grilă curată cu datele salvate */}
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {isCompanyProfile ? (
            <>
              <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-1">
                <dt className="text-[11px] font-medium text-ink-muted">
                  Denumire firmă sau atelier
                </dt>
                <dd className="text-sm font-semibold text-ink">
                  {profile.full_name}
                </dd>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-1">
                <dt className="text-[11px] font-medium text-ink-muted">
                  Reprezentant
                </dt>
                <dd className="text-sm font-semibold text-ink">
                  {[profile.first_name, profile.last_name]
                    .map((part) => part.trim())
                    .filter(Boolean)
                    .join(" ") || (
                    <span className="font-normal text-ink-muted">
                      Necompletat
                    </span>
                  )}
                </dd>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-1">
                <dt className="text-[11px] font-medium text-ink-muted">
                  Prenume
                </dt>
                <dd className="text-sm font-semibold text-ink">
                  {profile.first_name.trim() || (
                    <span className="font-normal text-ink-muted">
                      Necompletat
                    </span>
                  )}
                </dd>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-1">
                <dt className="text-[11px] font-medium text-ink-muted">
                  Nume de familie
                </dt>
                <dd className="text-sm font-semibold text-ink">
                  {profile.last_name.trim() || (
                    <span className="font-normal text-ink-muted">
                      Necompletat
                    </span>
                  )}
                </dd>
              </div>
            </>
          )}

          <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-1">
            <dt className="text-[11px] font-medium text-ink-muted flex items-center gap-1">
              <MapPin
                className="w-3.5 h-3.5 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Oraș principal</span>
            </dt>
            <dd className="text-sm font-semibold text-ink">{currentCity}</dd>
          </div>

          {/* Rândul Telefon de contact + verificare OTP inline */}
          <div
            className={`rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2.5 ${
              showPhoneVerify ? "sm:col-span-2" : ""
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-[11px] font-medium text-ink-muted flex items-center gap-1">
                <Phone
                  className="w-3.5 h-3.5 text-ochre shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Telefon de contact</span>
              </dt>

              {isPhoneVerified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                  <Check
                    className="w-3 h-3 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>Verificat</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                  <Circle
                    className="w-2.5 h-2.5 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>Neverificat</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <dd className="text-sm font-semibold text-ink font-mono">
                {displayPhone || (
                  <span className="font-sans font-normal text-ink-muted">
                    Necompletat
                  </span>
                )}
              </dd>

              {!isPhoneVerified && (
                <button
                  type="button"
                  onClick={() => {
                    setShowPhoneVerify((prev) => !prev);
                    setOtpError(null);
                    setOtpSuccess(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-ochre/30 bg-ochre-light/60 hover:bg-ochre-light text-ochre text-xs font-semibold transition-colors cursor-pointer"
                >
                  {showPhoneVerify ? (
                    <>
                      <X
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Închide</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Verifică telefonul</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Mini-panou inline pentru verificare OTP */}
            {!isPhoneVerified && showPhoneVerify && (
              <div className="pt-3 mt-1 border-t border-slate-200/80 space-y-3">
                <form
                  onSubmit={handleRequestOtp}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    id="inline-trust-phone"
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="0740 123 456"
                    required
                    aria-label="Număr de telefon pentru verificare"
                    className="catalog-input text-base sm:text-sm flex-1 font-mono"
                  />
                  <button
                    type="submit"
                    disabled={otpBusy || !phoneInput.trim()}
                    className="catalog-btn-primary w-full sm:w-auto min-h-[44px] sm:min-h-0 shrink-0 whitespace-nowrap"
                  >
                    {otpBusy ? "Se trimite..." : "Trimite cod"}
                  </button>
                </form>

                {otpRequested && devOtpCode && (
                  <div className="rounded-xl border border-ochre/30 bg-ochre-light/70 p-3 text-xs text-ink space-y-1">
                    <div className="font-semibold text-ochre flex items-center justify-between gap-2">
                      <span>Cod de confirmare:</span>
                      <span className="font-mono text-sm font-extrabold tracking-widest bg-white px-2.5 py-0.5 rounded-md border border-ochre/30 text-ink">
                        {devOtpCode}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      Valabil {otpExpiresIn} minute. Introdu codul de 6 cifre
                      mai jos pentru a confirma numărul.
                    </p>
                  </div>
                )}

                {otpRequested && (
                  <form
                    onSubmit={handleVerifyOtp}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      id="inline-trust-otp"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) =>
                        setOtpCode(
                          e.target.value.replace(/\D/g, "").slice(0, 6)
                        )
                      }
                      placeholder="Cod 6 cifre"
                      required
                      aria-label="Cod de confirmare de 6 cifre"
                      className="catalog-input text-base sm:text-sm flex-1 font-mono tracking-[0.25em] text-center font-bold"
                    />
                    <button
                      type="submit"
                      disabled={otpBusy || otpCode.length < 6}
                      className="catalog-btn-primary w-full sm:w-auto min-h-[44px] sm:min-h-0 shrink-0 whitespace-nowrap"
                    >
                      {otpBusy ? "Se verifică..." : "Confirmă codul"}
                    </button>
                  </form>
                )}

                {otpError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 font-medium">
                    {otpError}
                  </div>
                )}

                {otpSuccess && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 font-medium">
                    {otpSuccess}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Rândul CUI / CIF Firmă + verificare ANAF inline (DOAR pentru cont Business) */}
          {isCompanyProfile && (
            <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2.5 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[11px] font-medium text-ink-muted flex items-center gap-1">
                  <Building2
                    className="w-3.5 h-3.5 text-ochre shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>CUI / CIF Firmă</span>
                </dt>

                {isKybVerified ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                    <Check
                      className="w-3 h-3 shrink-0"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span>Verificat ANAF</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                    <Circle
                      className="w-2.5 h-2.5 shrink-0"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span>Neverificat</span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <dd className="text-sm font-semibold text-ink font-mono">
                  {verifiedCui || profile.company_cui || (
                    <span className="font-sans font-normal text-ink-muted">
                      Necompletat
                    </span>
                  )}
                </dd>

                {!isKybVerified && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAnafVerify((prev) => !prev);
                      setAnafError(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-ochre/30 bg-ochre-light/60 hover:bg-ochre-light text-ochre text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {showAnafVerify ? (
                      <>
                        <X
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Închide</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Verifică în ANAF</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {(verifiedCompanyName || verifiedCompanyAddress) && (
                <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/60 px-3 py-2 space-y-0.5 text-xs">
                  {verifiedCompanyName && (
                    <div className="font-semibold text-emerald-950">
                      {verifiedCompanyName}
                    </div>
                  )}
                  {verifiedCompanyAddress && (
                    <div className="text-[11px] text-emerald-900/80">
                      Sediu social: {verifiedCompanyAddress}
                    </div>
                  )}
                </div>
              )}

              {/* Mini-panou inline pentru verificare CUI în Registrul ANAF */}
              {!isKybVerified && showAnafVerify && (
                <div className="pt-3 mt-1 border-t border-slate-200/80 space-y-2.5">
                  <form
                    onSubmit={handleVerifyAnaf}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      id="inline-trust-cui"
                      type="text"
                      value={cuiInput}
                      onChange={(e) => setCuiInput(e.target.value)}
                      placeholder="RO14399840 sau 14399840"
                      required
                      aria-label="CUI sau CIF firmă pentru verificare ANAF"
                      className="catalog-input text-base sm:text-sm flex-1 font-mono uppercase"
                    />
                    <button
                      type="submit"
                      disabled={anafBusy || !cuiInput.trim()}
                      className="catalog-btn-primary w-full sm:w-auto min-h-[44px] sm:min-h-0 shrink-0 whitespace-nowrap"
                    >
                      {anafBusy ? "Se verifică ANAF..." : "Verifică în ANAF"}
                    </button>
                  </form>

                  {anafError && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 font-medium">
                      {anafError}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </dl>

        {/* Descriere & detalii de predare */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 space-y-1.5">
          <div className="text-[11px] font-medium text-ink-muted">
            Descriere &amp; detalii de predare
          </div>
          {profile.bio && profile.bio.trim().length > 0 ? (
            <p className="text-sm text-ink leading-relaxed whitespace-pre-line">
              {profile.bio}
            </p>
          ) : (
            <p className="text-xs text-ink-muted">
              Nu ai adăugat încă detalii despre programul sau zona de predare.
            </p>
          )}
        </div>
      </div>
    );
  }

  // --- MOD EDITARE ---
  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {statusBanner}

      {/* 1. Fotografie de Profil / Siglă Business */}
      <div className="p-4 sm:p-5 rounded-xl border border-slate-200/80 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden flex items-center justify-center shrink-0 font-display text-xl font-extrabold text-ochre">
            {profile.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.avatar_url}
                alt={profile.full_name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span>
                {(profile.full_name || "R").slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>
          <div className="space-y-1">
            <div className="text-sm font-bold text-ink font-display">
              {accountType === "company"
                ? "Siglă Business / Fotografie Profil"
                : "Fotografie de Profil"}
            </div>
            <p className="text-xs text-ink-muted">
              Format JPG, PNG sau WEBP (maxim 2 MB). O imagine clară crește
              încrederea la rezervare.
            </p>
            {selectedAvatarName && (
              <div className="text-xs text-ochre font-semibold">
                Fișier pregătit: {selectedAvatarName}
              </div>
            )}
          </div>
        </div>

        <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-ink border border-slate-200/90 text-xs font-semibold shadow-2xs transition-all cursor-pointer shrink-0">
          <Camera
            className="w-4 h-4 text-ochre shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>Schimbă fotografia</span>
          <input
            type="file"
            name="avatar"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) =>
              setSelectedAvatarName(e.target.files?.[0]?.name ?? null)
            }
            className="hidden"
          />
        </label>
      </div>

      {/* 2. Selector Vizual Tip Cont: Personal vs Business */}
      <div className="space-y-2">
        <label className="block text-xs font-semibold text-ink">
          Tipul contului în platformă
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
              <User className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-ink font-display">
                Personal
              </div>
              <p className="text-[11px] text-ink-muted leading-snug mt-0.5">
                Persoană fizică — închiriezi ocazional echipamente din
                patrimoniul propriu.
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
                Firmă / PFA — centru de închirieri cu verificare CUI ANAF și
                facturare.
              </p>
            </div>
          </button>
        </div>
        <input type="hidden" name="account_type" value={accountType} />
      </div>

      {/* 3. Prenume & Nume de familie (2 câmpuri obligatorii distincte, controlate) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label
            htmlFor="first_name"
            className="block text-xs font-semibold text-ink"
          >
            {accountType === "company"
              ? "Prenume reprezentant *"
              : "Prenume *"}
          </label>
          <input
            id="first_name"
            name="first_name"
            type="text"
            required
            minLength={2}
            maxLength={50}
            autoComplete="given-name"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            placeholder="Ex: Andrei"
            className="catalog-input text-base sm:text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="last_name"
            className="block text-xs font-semibold text-ink"
          >
            {accountType === "company"
              ? "Nume reprezentant *"
              : "Nume de familie *"}
          </label>
          <input
            id="last_name"
            name="last_name"
            type="text"
            required
            minLength={2}
            maxLength={50}
            autoComplete="family-name"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            placeholder="Ex: Popescu"
            className="catalog-input text-base sm:text-sm"
          />
        </div>
      </div>

      {/* 3b. Card dedicat Business: CUI / CIF (auto-lookup ANAF) + Denumire firmă */}
      {accountType === "company" && (
        <div className="rounded-xl border border-ochre/25 bg-ochre-light/30 p-4 space-y-3">
          <div className="flex items-center gap-2 border-b border-ochre/15 pb-2.5">
            <Building2
              className="w-4 h-4 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="text-xs font-bold text-ink">
              Date firmă (Business)
            </span>
          </div>

          {/* 1. CUI / CIF Firmă (PRIMUL — declanșează auto-completarea ANAF) */}
          <div className="space-y-1.5">
            <label
              htmlFor="company_cui"
              className="block text-xs font-semibold text-ink"
            >
              CUI / CIF Firmă *
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="company_cui"
                name="company_cui"
                type="text"
                required={accountType === "company"}
                value={editCui}
                onChange={(e) => {
                  const nextValue = e.target.value;
                  setEditCui(nextValue);
                  const nextDigits = normalizeRomanianCui(nextValue);
                  if (anafLookupResult && nextDigits !== anafLookupResult.cui) {
                    setAnafLookupResult(null);
                    setCompanyNameFromAnaf(false);
                  }
                  if (anafLookupError) {
                    setAnafLookupError(null);
                  }
                }}
                placeholder="Ex: RO14399840 sau 14399840"
                className="catalog-input text-base sm:text-sm flex-1 font-mono uppercase placeholder:font-sans placeholder:normal-case"
              />
              <button
                type="button"
                onClick={() => void runEditAnafLookup(editCui, { force: true })}
                disabled={anafLookupLoading || !editCui.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] sm:min-h-0 rounded-lg border border-ochre/30 bg-white hover:bg-ochre-light/70 text-ochre font-semibold text-xs whitespace-nowrap shrink-0 transition-all disabled:opacity-50 cursor-pointer"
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
          </div>

          {/* 2. Denumire firmă sau atelier (IMEDIAT SUB CUI, auto-completată din ANAF) */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <label
                htmlFor="display_name"
                className="block text-xs font-semibold text-ink"
              >
                Denumire firmă sau atelier *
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
              placeholder="Ex: ProRent Utilaje SRL"
              className="catalog-input text-base sm:text-sm"
            />
          </div>
        </div>
      )}

      {/* 3c. Oraș principal */}
      <div className="space-y-1.5">
        <label
          htmlFor="city"
          className="block text-xs font-semibold text-ink"
        >
          <span className="inline-flex items-center gap-1">
            <MapPin
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Oraș principal *</span>
          </span>
        </label>
        <select
          id="city"
          name="city"
          defaultValue={currentCity}
          className="catalog-input text-base sm:text-sm"
        >
          {cityOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* 4. Date de Contact Protejate (Telefon) */}
      <div className="p-4 sm:p-5 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
          <div className="flex items-center gap-2">
            <Lock
              className="w-4 h-4 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="text-xs font-bold text-ink">
              Date de contact protejate
            </span>
          </div>
          <span className="text-[11px] text-ink-muted bg-white px-2.5 py-0.5 rounded-full border border-slate-200/80">
            Vizibile doar la rezervări confirmate
          </span>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="phone"
            className="block text-xs font-semibold text-ink"
          >
            <span className="inline-flex items-center gap-1">
              <Phone
                className="w-3.5 h-3.5 text-ink-muted shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Telefon de contact (România)</span>
            </span>
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            defaultValue={profile.phone ?? ""}
            placeholder="0722 000 000"
            className="catalog-input text-base sm:text-sm"
          />
        </div>
      </div>

      {/* 5. Bio / Descriere & Program Predare */}
      <div className="space-y-1.5">
        <label htmlFor="bio" className="block text-xs font-semibold text-ink">
          Descriere scurtă &amp; detalii de predare
        </label>
        <textarea
          id="bio"
          name="bio"
          rows={3}
          defaultValue={profile.bio ?? ""}
          placeholder="Ex: Predare rapidă în zona Piața Victoriei sau la sediul nostru Luni–Vineri 09:00–18:00. Toate echipamentele sunt verificate înainte de predare."
          className="catalog-input text-base sm:text-sm"
        />
        <p className="text-[11px] text-ink-muted">
          Acest text apare pe pagina anunțurilor tale pentru a ajuta chiriașii
          să știe cum și unde pot prelua echipamentele.
        </p>
      </div>

      <div className="pt-1 flex flex-col-reverse sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={handleCancelEdit}
          disabled={loading}
          className="catalog-btn-secondary w-full sm:w-auto min-h-[44px] sm:min-h-0"
        >
          Anulează
        </button>
        <button
          type="submit"
          disabled={loading}
          className="catalog-btn-primary w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2"
        >
          <Save className="w-4 h-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>
            {loading ? "Se salvează modificările..." : "Salvează modificările"}
          </span>
        </button>
      </div>
    </form>
  );
}
export const ProfileEditForm = ProfileForm;
