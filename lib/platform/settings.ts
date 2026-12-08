import { createClient } from "@/lib/supabase/server";
import type {
  AnnouncementVariant,
  PlatformSettings,
  UserBanStatus,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (Faza 18 / M18.1) — Configurație Globală Platformă, Comisioane &
 * Verificare Suspendare Cont (`lib/platform/settings.ts`)
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - Funcțiile pure (`isBanCurrentlyActive`, `resolveEffectiveCommissionRate`,
 *   `computeBookingFinancials`) sunt echivalentul metodelor `public static`
 *   dintr-o clasă utilitară Java (`PlatformFinanceUtils`), 100% deterministe și
 *   ușor de testat unitar fără conexiune la baza de date.
 * - Funcțiile asincrone (`getPlatformSettings`, `getEffectiveCommissionRateForCategory`,
 *   `getUserBanStatus`, `assertAccountActiveForWrite`) joacă rolul unui
 *   `PlatformGovernanceService` din Spring Boot, cu mecanism de degradare
 *   grațioasă (Circuit Breaker): dacă Migrația `011_admin_full_control.sql` nu
 *   a fost rulată încă în Supabase, returnează valorile implicite sigure fără
 *   să blocheze aplicația!
 */

const VALID_ANNOUNCEMENT_VARIANTS = new Set<AnnouncementVariant>([
  "info",
  "promo",
  "warning",
]);

/**
 * Rotunjește determinist o valoare numerică la exact 2 zecimale (RON / %).
 */
function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Limitează o valoare numerică în intervalul închis `[min, max]`.
 */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseEnvNumber(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw || raw.trim() === "") return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed)) return fallback;
  return round2(clamp(parsed, min, max));
}

/**
 * Construiește setările implicite ale platformei, preluând datele fiscale
 * ale emitentului din variabilele de mediu `RENTA_ISSUER_*` (cu fallback sigur).
 */
export function buildDefaultPlatformSettings(): PlatformSettings {
  return {
    default_commission_rate_pct: 10,
    max_images_per_listing: 8,
    max_deposit_ron: 50000,
    maintenance_mode: false,
    maintenance_message:
      "Platforma este temporar în mentenanță. Revenim în curând!",
    block_new_bookings: false,
    allow_new_registrations: true,
    announcement_enabled: false,
    announcement_text: "",
    announcement_url: null,
    announcement_variant: "info",
    issuer_name:
      process.env.RENTA_ISSUER_NAME?.trim() || "RENTA MARKETPLACE SRL",
    issuer_cui: process.env.RENTA_ISSUER_CUI?.trim() || "RO00000000",
    issuer_address:
      process.env.RENTA_ISSUER_ADDRESS?.trim() || "București, România",
    issuer_vat_rate: parseEnvNumber(
      process.env.RENTA_ISSUER_VAT_RATE ?? process.env.RENTA_VAT_RATE,
      19,
      0,
      50
    ),
    updated_by: null,
    updated_at: "1970-01-01T00:00:00.000Z",
  };
}

/**
 * Valori implicite statice (fallback garantat când Migrația 011 nu este aplicată
 * sau în medii offline / teste unitare).
 */
export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings =
  buildDefaultPlatformSettings();

/**
 * Rezultatul calculului financiar pentru o rezervare (comision + încasare netă proprietar).
 */
export interface BookingFinancialBreakdown {
  platformFeeRon: number;
  ownerPayoutRon: number;
  commissionRatePct: number;
}

/**
 * Rezultatul gărzii de scriere pentru conturile suspendate (`assertAccountActiveForWrite`).
 */
export interface AccountWriteGuardResult {
  allowed: boolean;
  /** Mesaj prietenos în limba română (populat când `allowed === false`) */
  message: string | null;
  /** Alias convenabil pentru `message` (compatibil cu `ActionResponse.error`) */
  error: string | null;
  banStatus: UserBanStatus;
}

/**
 * FUNCȚIE PURĂ: Evaluează dacă un ban/suspendare este activă la momentul `now`.
 *
 * Reguli:
 * - `isBanned !== true` => `false` (cont activ)
 * - `isBanned === true` și `bannedUntil` lipsește => `true` (ban permanent)
 * - `isBanned === true` și `bannedUntil > now` => `true` (ban temporar activ)
 * - `isBanned === true` și `bannedUntil <= now` => `false` (ban temporar expirat)
 * - Dacă `bannedUntil` este un string invalid => fail-closed (`true`).
 */
export function isBanCurrentlyActive(
  isBanned: boolean | null | undefined,
  bannedUntil: string | Date | null | undefined,
  now: Date = new Date()
): boolean {
  if (!isBanned) {
    return false;
  }

  if (bannedUntil === null || bannedUntil === undefined || bannedUntil === "") {
    return true;
  }

  const untilDate =
    bannedUntil instanceof Date ? bannedUntil : new Date(bannedUntil);
  if (Number.isNaN(untilDate.getTime())) {
    return true;
  }

  return untilDate.getTime() > now.getTime();
}

/**
 * FUNCȚIE PURĂ: Determină rata efectivă de comision (%) aplicabilă unei rezervări.
 *
 * Prioritate:
 * 1. Dacă categoria are un comision dedicat valid (`categoryCommissionPct`), îl folosește.
 * 2. Altfel, folosește comisionul implicit al platformei (`defaultCommissionPct`).
 * 3. Rezultatul este întotdeauna garantat în intervalul `[0, 50]` și rotunjit la 2 zecimale.
 */
export function resolveEffectiveCommissionRate(
  categoryCommissionPct: number | null | undefined,
  defaultCommissionPct: number = DEFAULT_PLATFORM_SETTINGS.default_commission_rate_pct
): number {
  if (
    categoryCommissionPct !== null &&
    categoryCommissionPct !== undefined &&
    Number.isFinite(Number(categoryCommissionPct))
  ) {
    return round2(clamp(Number(categoryCommissionPct), 0, 50));
  }

  if (Number.isFinite(Number(defaultCommissionPct))) {
    return round2(clamp(Number(defaultCommissionPct), 0, 50));
  }

  return 10;
}

/**
 * FUNCȚIE PURĂ: Calculează atomic comisionul platformei și suma netă a proprietarului
 * pentru o chirie brută (`rentalAmountRon`) și o rată procentuală (`commissionRatePct`).
 *
 * Garantăm identitatea contabilă: `platformFeeRon + ownerPayoutRon === safeRental`.
 */
export function computeBookingFinancials(
  rentalAmountRon: number,
  commissionRatePct: number
): BookingFinancialBreakdown {
  const safeRental =
    Number.isFinite(rentalAmountRon) && rentalAmountRon > 0
      ? round2(rentalAmountRon)
      : 0;
  const safeRate = resolveEffectiveCommissionRate(
    commissionRatePct,
    DEFAULT_PLATFORM_SETTINGS.default_commission_rate_pct
  );

  const platformFeeRon = round2(safeRental * (safeRate / 100));
  const ownerPayoutRon = round2(Math.max(0, safeRental - platformFeeRon));

  return {
    platformFeeRon,
    ownerPayoutRon,
    commissionRatePct: safeRate,
  };
}

/**
 * Formatează un mesaj prietenos în limba română pentru un utilizator suspendat.
 */
export function formatBanMessage(banStatus: UserBanStatus): string {
  const reasonSuffix = banStatus.reason ? ` Motiv: ${banStatus.reason}.` : "";

  if (banStatus.bannedUntil) {
    const parsed = new Date(banStatus.bannedUntil);
    if (!Number.isNaN(parsed.getTime())) {
      const formattedUntil = new Intl.DateTimeFormat("ro-RO", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Europe/Bucharest",
      }).format(parsed);

      return `Contul tău este suspendat temporar până la ${formattedUntil}.${reasonSuffix} Nu poți efectua această acțiune până la ridicarea suspendării.`;
    }
  }

  return `Contul tău este suspendat de administrator.${reasonSuffix} Contactează echipa RentA pentru clarificări.`;
}

/**
 * Citește setările globale ale platformei din `public.platform_settings` (singleton).
 * Degradează grațios la `buildDefaultPlatformSettings()` dacă tabelul lipsește
 * (ex. Migrația 011 nu a fost rulată încă) sau Supabase nu este configurat.
 */
export async function getPlatformSettings(): Promise<PlatformSettings> {
  const fallback = buildDefaultPlatformSettings();

  let supabase: Awaited<ReturnType<typeof createClient>> = null;
  try {
    supabase = await createClient();
  } catch {
    return fallback;
  }

  if (!supabase) {
    return fallback;
  }

  try {
    const { data, error } = await supabase
      .from("platform_settings")
      .select(
        "default_commission_rate_pct, max_images_per_listing, max_deposit_ron, maintenance_mode, maintenance_message, block_new_bookings, allow_new_registrations, announcement_enabled, announcement_text, announcement_url, announcement_variant, issuer_name, issuer_cui, issuer_address, issuer_vat_rate, updated_by, updated_at"
      )
      .eq("id", true)
      .maybeSingle();

    if (error || !data) {
      return fallback;
    }

    const rawVariant = String(
      data.announcement_variant ?? fallback.announcement_variant
    ) as AnnouncementVariant;

    return {
      default_commission_rate_pct: resolveEffectiveCommissionRate(
        data.default_commission_rate_pct !== null &&
          data.default_commission_rate_pct !== undefined
          ? Number(data.default_commission_rate_pct)
          : null,
        fallback.default_commission_rate_pct
      ),
      max_images_per_listing: Math.round(
        clamp(
          Number(data.max_images_per_listing ?? fallback.max_images_per_listing) ||
            fallback.max_images_per_listing,
          1,
          20
        )
      ),
      max_deposit_ron: round2(
        clamp(
          Number(data.max_deposit_ron ?? fallback.max_deposit_ron),
          0,
          500000
        )
      ),
      maintenance_mode: Boolean(data.maintenance_mode),
      maintenance_message:
        typeof data.maintenance_message === "string" &&
        data.maintenance_message.trim().length > 0
          ? data.maintenance_message.trim()
          : fallback.maintenance_message,
      block_new_bookings: Boolean(data.block_new_bookings),
      allow_new_registrations:
        data.allow_new_registrations === undefined ||
        data.allow_new_registrations === null
          ? fallback.allow_new_registrations
          : Boolean(data.allow_new_registrations),
      announcement_enabled: Boolean(data.announcement_enabled),
      announcement_text:
        typeof data.announcement_text === "string"
          ? data.announcement_text.trim()
          : "",
      announcement_url:
        typeof data.announcement_url === "string" &&
        data.announcement_url.trim().length > 0
          ? data.announcement_url.trim()
          : null,
      announcement_variant: VALID_ANNOUNCEMENT_VARIANTS.has(rawVariant)
        ? rawVariant
        : "info",
      issuer_name:
        typeof data.issuer_name === "string" && data.issuer_name.trim().length > 0
          ? data.issuer_name.trim()
          : fallback.issuer_name,
      issuer_cui:
        typeof data.issuer_cui === "string" && data.issuer_cui.trim().length > 0
          ? data.issuer_cui.trim()
          : fallback.issuer_cui,
      issuer_address:
        typeof data.issuer_address === "string" &&
        data.issuer_address.trim().length > 0
          ? data.issuer_address.trim()
          : fallback.issuer_address,
      issuer_vat_rate: round2(
        clamp(
          Number(data.issuer_vat_rate ?? fallback.issuer_vat_rate),
          0,
          50
        )
      ),
      updated_by: data.updated_by ? String(data.updated_by) : null,
      updated_at: data.updated_at ? String(data.updated_at) : fallback.updated_at,
    };
  } catch {
    return fallback;
  }
}

/**
 * Returnează rata efectivă de comision (%) pentru un slug de categorie:
 * verifică mai întâi override-ul din `public.platform_categories.commission_rate_pct`,
 * iar dacă este `NULL` sau coloana/tabelul nu există, folosește `default_commission_rate_pct`.
 */
export async function getEffectiveCommissionRateForCategory(
  categorySlug: string
): Promise<number> {
  const settings = await getPlatformSettings();
  const cleanSlug = categorySlug.trim().toLowerCase();

  if (!cleanSlug) {
    return settings.default_commission_rate_pct;
  }

  let supabase: Awaited<ReturnType<typeof createClient>> = null;
  try {
    supabase = await createClient();
  } catch {
    return settings.default_commission_rate_pct;
  }

  if (!supabase) {
    return settings.default_commission_rate_pct;
  }

  try {
    const { data, error } = await supabase
      .from("platform_categories")
      .select("commission_rate_pct")
      .eq("slug", cleanSlug)
      .maybeSingle();

    if (error || !data) {
      return settings.default_commission_rate_pct;
    }

    const catRate =
      data.commission_rate_pct !== null && data.commission_rate_pct !== undefined
        ? Number(data.commission_rate_pct)
        : null;

    return resolveEffectiveCommissionRate(
      catRate,
      settings.default_commission_rate_pct
    );
  } catch {
    return settings.default_commission_rate_pct;
  }
}

/**
 * Citește starea de suspendare/ban a unui utilizator din `public.profile_private`.
 * Evaluează automat expirarea ban-urilor temporare prin `isBanCurrentlyActive`.
 * Degradează grațios la `{ isBanned: false, ... }` dacă coloanele din Migrația 011 lipsesc.
 */
export async function getUserBanStatus(userId: string): Promise<UserBanStatus> {
  const emptyStatus: UserBanStatus = {
    isBanned: false,
    reason: null,
    bannedAt: null,
    bannedUntil: null,
    bannedBy: null,
  };

  if (!userId || userId.trim() === "") {
    return emptyStatus;
  }

  let supabase: Awaited<ReturnType<typeof createClient>> = null;
  try {
    supabase = await createClient();
  } catch {
    return emptyStatus;
  }

  if (!supabase) {
    return emptyStatus;
  }

  try {
    const { data, error } = await supabase
      .from("profile_private")
      .select("is_banned, banned_reason, banned_at, banned_until")
      .eq("id", userId)
      .maybeSingle();

    if (error || !data) {
      return emptyStatus;
    }

    const bannedUntil = data.banned_until ? String(data.banned_until) : null;
    const active = isBanCurrentlyActive(Boolean(data.is_banned), bannedUntil);

    if (!active) {
      return emptyStatus;
    }

    return {
      isBanned: true,
      reason: data.banned_reason ? String(data.banned_reason) : null,
      bannedAt: data.banned_at ? String(data.banned_at) : null,
      bannedUntil,
      bannedBy: null,
    };
  } catch {
    return emptyStatus;
  }
}

/**
 * Verifică centralizat dacă un utilizator are rol activ de administrator
 * (`role === 'admin'` ȘI nu este suspendat activ în `public.profile_private`).
 * Funcționează cu fallback grațios dacă Migrația 011 nu a fost încă rulată.
 */
export async function isActiveAdminUser(userId: string): Promise<boolean> {
  if (!userId || userId.trim() === "") {
    return false;
  }
  try {
    const supabase = await createClient();
    if (!supabase) return false;

    const { data, error } = await supabase
      .from("profile_private")
      .select("role, is_banned, banned_until")
      .eq("id", userId)
      .maybeSingle();

    if (!error && data) {
      if (data.role !== "admin") return false;
      return !isBanCurrentlyActive(
        Boolean(data.is_banned),
        data.banned_until ? String(data.banned_until) : null
      );
    }

    // Fallback grațios dacă coloanele `is_banned`/`banned_until` (Migrația 011) lipsesc
    if (error && (error.code === "42703" || error.code === "PGRST204")) {
      const fallback = await supabase
        .from("profile_private")
        .select("role")
        .eq("id", userId)
        .maybeSingle();
      return fallback.data?.role === "admin";
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Gardă server-side pentru operațiuni de scriere (publicare anunț, rezervare,
 * plată, recenzie, raportare): returnează `allowed: false` + un mesaj prietenos
 * în limba română dacă utilizatorul are contul suspendat activ.
 */
export async function assertAccountActiveForWrite(
  userId: string
): Promise<AccountWriteGuardResult> {
  const banStatus = await getUserBanStatus(userId);

  if (banStatus.isBanned) {
    const message = formatBanMessage(banStatus);
    return {
      allowed: false,
      message,
      error: message,
      banStatus,
    };
  }

  return {
    allowed: true,
    message: null,
    error: null,
    banStatus,
  };
}
