"use server";

import { revalidatePath } from "next/cache";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { getEmailMode, sendTransactionalEmail } from "@/lib/email/resend";
import { isBanCurrentlyActive } from "@/lib/platform/settings";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sanitizeSafeHref } from "@/lib/security/url";
import { evaluatePromoCode, normalizePromoCode } from "@/lib/marketing/promo";
import type {
  AccountType,
  ActionResponse,
  AdminMarketingData,
  MarketingAudienceRow,
  MarketingAudienceSegment,
  MarketingCampaignRecord,
  MarketingChannel,
  MarketingDeliveryMode,
  PromoCodeRecord,
  PromoCodeValidationData,
  PromoDiscountType,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (Faza 19 / M19.2) — Server Actions pentru Marketing & Growth Hub,
 * Cupoane Promoționale, Campanii Broadcast & Preferință GDPR (`app/actions/marketing.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Acest modul este echivalentul unui `MarketingGrowthService` din Spring Boot,
 *   în care metodele administrative sunt protejate prin garda `requireAdminSession()`
 *   (echivalent `@PreAuthorize("hasRole('ADMIN')")`), iar metodele utilizatorului
 *   (`validatePromoCodeForBookingAction`, `getMyMarketingOptInAction`,
 *   `updateMyMarketingOptInAction`) verifică strict `auth.uid()`.
 * - Mutațiile administrative (`admin_upsert_promo_code`, `admin_delete_promo_code`,
 *   `admin_broadcast_in_app_notifications`, `admin_log_marketing_campaign`)
 *   delegă execuția atomică către RPC-urile `SECURITY DEFINER` din Migrația 012,
 *   care scriu automat dovezi imutabile în `public.admin_audit_logs`.
 * - Degradare grațioasă (Circuit Breaker): dacă Migrația `012_marketing_hub.sql`
 *   nu a fost rulată încă în Supabase, interogările NU aruncă excepții necontrolate,
 *   ci întorc `migration012Missing: true` sau mesaje clare în limba română.
 */

const MIGRATION_012_MISSING_MESSAGE =
  "Tabelele și funcțiile Marketing & Growth Hub (Faza 19) nu au fost create încă în Supabase. Rulează fișierul supabase/migrations/012_marketing_hub.sql în Supabase SQL Editor și reîncearcă.";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PROMO_CODE_REGEX = /^[A-Z0-9_-]{3,32}$/;

const VALID_DISCOUNT_TYPES = new Set<PromoDiscountType>(["percent", "fixed"]);

const VALID_CHANNELS = new Set<MarketingChannel>(["in_app", "email", "both"]);

const VALID_SEGMENTS = new Set<MarketingAudienceSegment>([
  "all",
  "individual",
  "company",
  "active_owners",
  "city",
]);

const CTA_URL_REGEX = /^(\/|https?:\/\/)/i;

type DbErrorLike = { code?: string; message?: string } | null | undefined;

export interface SavePromoCodeInput {
  id?: string | null;
  code: string;
  description?: string | null;
  discountType: PromoDiscountType;
  discountValue: number;
  minOrderRon?: number | null;
  maxUses?: number | null;
  categorySlug?: string | null;
  expiresAt?: string | null;
  isActive?: boolean;
}

export interface SendMarketingCampaignInput {
  title: string;
  subject?: string | null;
  body: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  channel: MarketingChannel;
  audienceSegment: MarketingAudienceSegment;
  audienceCity?: string | null;
  respectOptIn: boolean;
}

export interface SendMarketingCampaignResult {
  campaignId: string | null;
  recipientsCount: number;
  inAppSentCount: number;
  emailSentCount: number;
  deliveryMode: MarketingDeliveryMode;
}

function errorResponse<T = null>(message: string, data?: T): ActionResponse<T> {
  return {
    success: false,
    ok: false,
    error: message,
    message,
    ...(data !== undefined ? { data } : {}),
  };
}

function successResponse<T = null>(
  message: string,
  data?: T
): ActionResponse<T> {
  return {
    success: true,
    ok: true,
    message,
    data,
  };
}

function roundRon(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Detectează erorile PostgreSQL / PostgREST de tip coloană inexistentă (`42703`, `PGRST204`).
 */
function isMissingColumnError(error: DbErrorLike, columnHint?: string): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  if (code === "42703" || code === "PGRST204") return true;
  if (columnHint && msg.includes(columnHint.toLowerCase())) return true;
  return msg.includes("column") && msg.includes("does not exist");
}

/**
 * Detectează lipsa tabelelor, coloanelor sau funcțiilor RPC din Migrația 012
 * (`012_marketing_hub.sql`).
 */
function isMissingMigration012Error(error: DbErrorLike): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function") ||
    msg.includes("promo_codes") ||
    msg.includes("marketing_campaigns") ||
    msg.includes("marketing_opt_in") ||
    msg.includes("admin_upsert_promo_code") ||
    msg.includes("admin_delete_promo_code") ||
    msg.includes("admin_log_marketing_campaign") ||
    msg.includes("admin_broadcast_in_app_notifications") ||
    msg.includes("increment_promo_code_usage")
  );
}

/**
 * Construiește o structură goală `AdminMarketingData` pentru apeluri neautorizate
 * sau când mediul Supabase nu este configurat.
 */
function buildEmptyAdminMarketingData(
  authorized: boolean,
  migration012Missing = false
): AdminMarketingData {
  const emailMode = getEmailMode();
  return {
    authorized,
    migration012Missing,
    resendConfigured: emailMode === "resend",
    emailMode,
    promoCodes: [],
    campaigns: [],
    audience: {
      totalAudienceCount: 0,
      optedInCount: 0,
      activeOwnersCount: 0,
      emailMode,
      audienceRows: [],
    },
    audienceStats: {
      totalUsers: 0,
      optInUsers: 0,
      optOutUsers: 0,
      individualUsers: 0,
      companyUsers: 0,
      activeOwners: 0,
      byCity: [],
    },
    promoStats: {
      totalCodes: 0,
      activeCodes: 0,
      totalRedemptions: 0,
      totalDiscountGivenRon: 0,
    },
  };
}

/**
 * Helper server-side care verifică sesiunea autentificată, rolul `admin` din
 * `public.profile_private` și că administratorul nu este suspendat activ.
 * (Exact același model ca în `app/actions/admin.ts`).
 */
async function requireAdminSession() {
  const supabase = await createClient();
  if (!supabase) {
    return {
      supabase: null,
      userId: null,
      userEmail: null as string | null,
      isAdmin: false,
      error: "Supabase nu este configurat în acest mediu.",
    };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase,
      userId: null,
      userEmail: null as string | null,
      isAdmin: false,
      error: "Trebuie să fii autentificat pentru această acțiune.",
    };
  }

  let role: string | null = null;
  let isCurrentlyBanned = false;

  const extendedRes = await supabase
    .from("profile_private")
    .select("role, is_banned, banned_until")
    .eq("id", user.id)
    .maybeSingle();

  if (!extendedRes.error && extendedRes.data) {
    role = extendedRes.data.role ? String(extendedRes.data.role) : null;
    isCurrentlyBanned = isBanCurrentlyActive(
      Boolean(extendedRes.data.is_banned),
      extendedRes.data.banned_until
        ? String(extendedRes.data.banned_until)
        : null
    );
  } else if (isMissingColumnError(extendedRes.error)) {
    const legacyRes = await supabase
      .from("profile_private")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (!legacyRes.error && legacyRes.data) {
      role = legacyRes.data.role ? String(legacyRes.data.role) : null;
    }
  }

  if (role !== "admin" || isCurrentlyBanned) {
    return {
      supabase,
      userId: user.id,
      userEmail: user.email ?? null,
      isAdmin: false,
      error: isCurrentlyBanned
        ? "Acces interzis: contul de administrator este suspendat."
        : "Acces interzis: această operațiune necesită rol de administrator.",
    };
  }

  return {
    supabase,
    userId: user.id,
    userEmail: user.email ?? null,
    isAdmin: true,
    error: null,
  };
}

/**
 * Încarcă opțional harta `userId -> email` din `auth.users` folosind
 * `SUPABASE_SERVICE_ROLE_KEY` (dacă este configurată pe server).
 * Dacă cheia service-role lipsește, degradăm grațios fără eroare (emailurile
 * rămân `null` pentru ceilalți utilizatori, iar modul Sandbox/In-App funcționează
 * 100% normal).
 */
async function loadUserEmailsMap(
  currentAdminId: string | null,
  currentAdminEmail: string | null
): Promise<Map<string, string>> {
  const emailMap = new Map<string, string>();
  if (currentAdminId && currentAdminEmail) {
    emailMap.set(currentAdminId, currentAdminEmail);
  }

  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  const { url, isConfigured } = getSupabaseEnv();

  if (!isConfigured || serviceRoleKey.length < 20) {
    return emailMap;
  }

  try {
    const adminClient = createSupabaseAdminClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const { data, error } = await adminClient.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });

    if (!error && data?.users) {
      for (const u of data.users) {
        if (u.id && u.email) {
          emailMap.set(u.id, u.email);
        }
      }
    }
  } catch {
    // Eșec silențios intenționat: nu blocăm panoul de marketing dacă cheia
    // service-role este invalidă sau indisponibilă temporar.
  }

  return emailMap;
}

/**
 * Normalizează un rând brut din `public.promo_codes` la `PromoCodeRecord`.
 */
function normalizePromoCodeRow(row: Record<string, unknown>): PromoCodeRecord {
  const rawType = String(row.discount_type ?? "percent").toLowerCase();
  const discountType: PromoDiscountType =
    rawType === "fixed" ? "fixed" : "percent";

  return {
    id: String(row.id ?? ""),
    code: String(row.code ?? "").toUpperCase(),
    description: String(row.description ?? ""),
    discount_type: discountType,
    discount_value: Number(row.discount_value ?? 0) || 0,
    min_order_ron: Number(row.min_order_ron ?? 0) || 0,
    max_uses:
      row.max_uses !== null && row.max_uses !== undefined
        ? Number(row.max_uses)
        : null,
    uses_count: Number(row.uses_count ?? 0) || 0,
    category_slug: row.category_slug ? String(row.category_slug) : null,
    expires_at: row.expires_at ? String(row.expires_at) : null,
    is_active: Boolean(row.is_active ?? true),
    created_by: row.created_by ? String(row.created_by) : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

/**
 * Normalizează un rând brut din `public.marketing_campaigns` la `MarketingCampaignRecord`.
 */
function normalizeMarketingCampaignRow(
  row: Record<string, unknown>
): MarketingCampaignRecord {
  const rawChannel = String(row.channel ?? "in_app") as MarketingChannel;
  const channel: MarketingChannel = VALID_CHANNELS.has(rawChannel)
    ? rawChannel
    : "in_app";

  const rawSegment = String(
    row.audience_segment ?? "all"
  ) as MarketingAudienceSegment;
  const audienceSegment: MarketingAudienceSegment = VALID_SEGMENTS.has(
    rawSegment
  )
    ? rawSegment
    : "all";

  const rawDelivery = String(row.delivery_mode ?? "sandbox");
  const deliveryMode: MarketingDeliveryMode =
    rawDelivery === "resend" || rawDelivery === "in_app_only"
      ? rawDelivery
      : "sandbox";

  return {
    id: String(row.id ?? ""),
    title: String(row.title ?? ""),
    subject: String(row.subject ?? ""),
    body: String(row.body ?? ""),
    cta_label: row.cta_label ? String(row.cta_label) : null,
    cta_url: row.cta_url ? String(row.cta_url) : null,
    channel,
    audience_segment: audienceSegment,
    audience_city: row.audience_city ? String(row.audience_city) : null,
    respect_opt_in: row.respect_opt_in !== false,
    recipients_count: Number(row.recipients_count ?? 0) || 0,
    in_app_sent_count: Number(row.in_app_sent_count ?? 0) || 0,
    email_sent_count: Number(row.email_sent_count ?? 0) || 0,
    delivery_mode: deliveryMode,
    created_by: row.created_by ? String(row.created_by) : null,
    created_at: String(row.created_at ?? ""),
  };
}

/**
 * Construiește lista completă a audienței eligibile (toți utilizatorii ne-banați)
 * din `public.profiles` + `public.profile_private` + `public.listings` (`available`).
 *
 * Analogie Java: un JOIN în memorie pe `userId` folosind `HashMap<UUID, PrivateMeta>`
 * și `HashSet<UUID>` pentru `activeOwnerIds` (complexitate O(N)).
 */
async function loadEligibleAudience(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  emailMap: Map<string, string>
): Promise<{
  audienceRows: MarketingAudienceRow[];
  marketingOptInColumnMissing: boolean;
}> {
  const [profilesRes, privateRes, activeListingsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, company_name, account_type, city")
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("profile_private")
      .select("id, marketing_opt_in, is_banned, banned_until")
      .limit(1000),
    supabase
      .from("listings")
      .select("owner_id")
      .eq("status", "available")
      .limit(2000),
  ]);

  let marketingOptInColumnMissing = false;
  let privateRows: Record<string, unknown>[] =
    !privateRes.error && Array.isArray(privateRes.data)
      ? (privateRes.data as Record<string, unknown>[])
      : [];

  // Fallback grațios dacă coloana `marketing_opt_in` (Migrația 012) sau
  // coloanele de ban (Migrația 011) nu există încă în `profile_private`
  if (privateRes.error && isMissingColumnError(privateRes.error)) {
    if (
      (privateRes.error.message ?? "").toLowerCase().includes("marketing_opt_in") ||
      privateRes.error.code === "42703" ||
      privateRes.error.code === "PGRST204"
    ) {
      marketingOptInColumnMissing = true;
    }

    const fallbackBanRes = await supabase
      .from("profile_private")
      .select("id, is_banned, banned_until")
      .limit(1000);

    if (!fallbackBanRes.error && Array.isArray(fallbackBanRes.data)) {
      privateRows = fallbackBanRes.data as Record<string, unknown>[];
    } else if (
      fallbackBanRes.error &&
      isMissingColumnError(fallbackBanRes.error)
    ) {
      const legacyRes = await supabase
        .from("profile_private")
        .select("id")
        .limit(1000);
      if (!legacyRes.error && Array.isArray(legacyRes.data)) {
        privateRows = legacyRes.data as Record<string, unknown>[];
      }
    }
  }

  const privateMap = new Map<
    string,
    {
      marketing_opt_in: boolean;
      is_banned: boolean;
      banned_until: string | null;
    }
  >();

  for (const row of privateRows) {
    const id = String(row.id ?? "");
    if (!id) continue;
    privateMap.set(id, {
      marketing_opt_in: row.marketing_opt_in !== false,
      is_banned: Boolean(row.is_banned ?? false),
      banned_until: row.banned_until ? String(row.banned_until) : null,
    });
  }

  const activeOwnerIds = new Set<string>();
  if (!activeListingsRes.error && Array.isArray(activeListingsRes.data)) {
    for (const row of activeListingsRes.data) {
      if (row.owner_id) {
        activeOwnerIds.add(String(row.owner_id));
      }
    }
  }

  const profilesList: Record<string, unknown>[] =
    !profilesRes.error && Array.isArray(profilesRes.data)
      ? (profilesRes.data as Record<string, unknown>[])
      : [];

  const audienceRows: MarketingAudienceRow[] = [];

  for (const profile of profilesList) {
    const id = String(profile.id ?? "");
    if (!id) continue;

    const priv = privateMap.get(id);
    const bannedNow = priv
      ? isBanCurrentlyActive(priv.is_banned, priv.banned_until)
      : false;

    // Excludem strict conturile suspendate/banate activ
    if (bannedNow) continue;

    const accountType: AccountType =
      profile.account_type === "company" ? "company" : "individual";
    const displayName = String(profile.display_name ?? "").trim();
    const companyName = String(profile.company_name ?? "").trim();
    const fullName = displayName || companyName || "Utilizator RentA";
    const city = String(profile.city ?? "București").trim() || "București";

    audienceRows.push({
      id,
      email: emailMap.get(id) ?? null,
      full_name: fullName,
      account_type: accountType,
      city,
      marketing_opt_in: priv ? priv.marketing_opt_in : true,
      has_active_listings: activeOwnerIds.has(id),
    });
  }

  return {
    audienceRows,
    marketingOptInColumnMissing,
  };
}

/**
 * ============================================================================
 * 1. ÎNCĂRCARE DATE AGREGATE MARKETING & GROWTH HUB (`getAdminMarketingDataAction`)
 * ============================================================================
 */
export async function getAdminMarketingDataAction(): Promise<AdminMarketingData> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return buildEmptyAdminMarketingData(false);
  }

  const supabase = ctx.supabase;
  const emailMode = getEmailMode();
  let migration012Missing = false;

  const [promoRes, campaignsRes, bookingsDiscountRes, emailMap] =
    await Promise.all([
      supabase
        .from("promo_codes")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("marketing_campaigns")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("bookings")
        .select("discount_ron")
        .gt("discount_ron", 0)
        .limit(5000),
      loadUserEmailsMap(ctx.userId, ctx.userEmail),
    ]);

  const { audienceRows, marketingOptInColumnMissing } =
    await loadEligibleAudience(supabase, emailMap);

  if (marketingOptInColumnMissing) {
    migration012Missing = true;
  }

  if (promoRes.error && isMissingMigration012Error(promoRes.error)) {
    migration012Missing = true;
  }

  if (campaignsRes.error && isMissingMigration012Error(campaignsRes.error)) {
    migration012Missing = true;
  }

  if (
    bookingsDiscountRes.error &&
    isMissingColumnError(bookingsDiscountRes.error, "discount_ron")
  ) {
    migration012Missing = true;
  }

  const promoCodes: PromoCodeRecord[] =
    !promoRes.error && Array.isArray(promoRes.data)
      ? (promoRes.data as Record<string, unknown>[]).map(normalizePromoCodeRow)
      : [];

  const campaigns: MarketingCampaignRecord[] =
    !campaignsRes.error && Array.isArray(campaignsRes.data)
      ? (campaignsRes.data as Record<string, unknown>[]).map(
          normalizeMarketingCampaignRow
        )
      : [];

  // Statistici audiență (ne-banați)
  const totalAudienceCount = audienceRows.length;
  let optedInCount = 0;
  let individualUsers = 0;
  let companyUsers = 0;
  let activeOwnersCount = 0;

  const cityAgg = new Map<string, { total: number; optIn: number }>();

  for (const row of audienceRows) {
    if (row.marketing_opt_in) optedInCount += 1;
    if (row.account_type === "company") {
      companyUsers += 1;
    } else {
      individualUsers += 1;
    }
    if (row.has_active_listings) activeOwnersCount += 1;

    const currentCity = cityAgg.get(row.city) ?? { total: 0, optIn: 0 };
    currentCity.total += 1;
    if (row.marketing_opt_in) currentCity.optIn += 1;
    cityAgg.set(row.city, currentCity);
  }

  const byCity = Array.from(cityAgg.entries())
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))
    .map(([city, counts]) => ({
      city,
      total: counts.total,
      optIn: counts.optIn,
    }));

  // Statistici cupoane promoționale
  const nowMs = Date.now();
  let activeCodes = 0;
  let totalRedemptions = 0;

  for (const promo of promoCodes) {
    totalRedemptions += promo.uses_count;
    const isNotExpired =
      !promo.expires_at ||
      Number.isNaN(new Date(promo.expires_at).getTime()) ||
      new Date(promo.expires_at).getTime() > nowMs;
    const isUnderLimit =
      promo.max_uses === null || promo.uses_count < promo.max_uses;
    if (promo.is_active && isNotExpired && isUnderLimit) {
      activeCodes += 1;
    }
  }

  let totalDiscountGivenRon = 0;
  if (!bookingsDiscountRes.error && Array.isArray(bookingsDiscountRes.data)) {
    for (const row of bookingsDiscountRes.data) {
      const val = Number(
        (row as Record<string, unknown>).discount_ron ?? 0
      );
      if (Number.isFinite(val) && val > 0) {
        totalDiscountGivenRon += val;
      }
    }
  }
  totalDiscountGivenRon = roundRon(totalDiscountGivenRon);

  return {
    authorized: true,
    migration012Missing,
    resendConfigured: emailMode === "resend",
    emailMode,
    promoCodes,
    campaigns,
    audience: {
      totalAudienceCount,
      optedInCount,
      activeOwnersCount,
      emailMode,
      audienceRows,
    },
    audienceStats: {
      totalUsers: totalAudienceCount,
      optInUsers: optedInCount,
      optOutUsers: Math.max(0, totalAudienceCount - optedInCount),
      individualUsers,
      companyUsers,
      activeOwners: activeOwnersCount,
      byCity,
    },
    promoStats: {
      totalCodes: promoCodes.length,
      activeCodes,
      totalRedemptions,
      totalDiscountGivenRon,
    },
  };
}

/**
 * ============================================================================
 * 2. CREARE / ACTUALIZARE COD PROMOȚIONAL (`adminSavePromoCodeAction`)
 * ============================================================================
 */
export async function adminSavePromoCodeAction(
  input: SavePromoCodeInput
): Promise<ActionResponse<{ id: string; code: string }>> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(
      ctx.error ?? "Acces interzis: necesită rol de administrator."
    );
  }

  const rawId = input.id ? String(input.id).trim() : null;
  if (rawId && !UUID_REGEX.test(rawId)) {
    return errorResponse("Identificatorul codului promoțional este invalid.");
  }

  const cleanCode = normalizePromoCode(input.code ?? "");
  if (!PROMO_CODE_REGEX.test(cleanCode)) {
    return errorResponse(
      "Codul promoțional trebuie să aibă între 3 și 32 de caractere (doar litere A-Z, cifre 0-9, `_` și `-`)."
    );
  }

  const cleanDescription = String(input.description ?? "").trim();
  if (cleanDescription.length > 500) {
    return errorResponse(
      "Descrierea codului promoțional nu poate depăși 500 de caractere."
    );
  }

  const discountType = String(input.discountType ?? "").toLowerCase() as PromoDiscountType;
  if (!VALID_DISCOUNT_TYPES.has(discountType)) {
    return errorResponse(
      "Tipul reducerii este invalid. Alege între procentual (`percent`) și sumă fixă (`fixed`)."
    );
  }

  const discountValue = Number(input.discountValue);
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    return errorResponse("Valoarea reducerii trebuie să fie strict pozitivă.");
  }

  if (discountType === "percent" && discountValue > 100) {
    return errorResponse("Reducerea procentuală nu poate depăși 100%.");
  }

  if (discountType === "fixed" && discountValue > 100_000) {
    return errorResponse("Reducerea fixă nu poate depăși 100.000 RON.");
  }

  const minOrderRon =
    input.minOrderRon !== null &&
    input.minOrderRon !== undefined &&
    String(input.minOrderRon).trim() !== ""
      ? Number(input.minOrderRon)
      : 0;
  if (!Number.isFinite(minOrderRon) || minOrderRon < 0) {
    return errorResponse("Comanda minimă nu poate fi negativă.");
  }

  let maxUses: number | null = null;
  if (
    input.maxUses !== null &&
    input.maxUses !== undefined &&
    String(input.maxUses).trim() !== ""
  ) {
    const parsedMax = Math.trunc(Number(input.maxUses));
    if (!Number.isFinite(parsedMax) || parsedMax <= 0) {
      return errorResponse(
        "Limita maximă de utilizări trebuie să fie un număr întreg pozitiv (sau goală pentru nelimitat)."
      );
    }
    maxUses = parsedMax;
  }

  const categorySlug = input.categorySlug
    ? String(input.categorySlug).trim().toLowerCase() || null
    : null;

  let expiresAtIso: string | null = null;
  if (input.expiresAt && String(input.expiresAt).trim().length > 0) {
    const parsedDate = new Date(String(input.expiresAt).trim());
    if (Number.isNaN(parsedDate.getTime())) {
      return errorResponse("Data de expirare introdusă nu este validă.");
    }
    expiresAtIso = parsedDate.toISOString();
  }

  const isActive = input.isActive !== false;

  const { data, error } = await ctx.supabase.rpc("admin_upsert_promo_code", {
    p_id: rawId,
    p_code: cleanCode,
    p_description: cleanDescription,
    p_discount_type: discountType,
    p_discount_value: roundRon(discountValue),
    p_min_order_ron: roundRon(minOrderRon),
    p_max_uses: maxUses,
    p_category_slug: categorySlug,
    p_expires_at: expiresAtIso,
    p_is_active: isActive,
  });

  if (error) {
    if (isMissingMigration012Error(error)) {
      return errorResponse(MIGRATION_012_MISSING_MESSAGE);
    }
    if (error.code === "23505") {
      return errorResponse(
        `Există deja un cod promoțional cu numele „${cleanCode}”. Alege alt cod.`
      );
    }
    return errorResponse(
      `Nu am putut salva codul promoțional: ${error.message}`
    );
  }

  revalidatePath("/admin");

  return successResponse(
    rawId
      ? `Codul promoțional „${cleanCode}” a fost actualizat.`
      : `Codul promoțional „${cleanCode}” a fost creat cu succes!`,
    {
      id: String(data ?? rawId ?? ""),
      code: cleanCode,
    }
  );
}

/**
 * ============================================================================
 * 3. ACTIVARE / DEZACTIVARE RAPIDĂ COD PROMOȚIONAL (`adminTogglePromoCodeAction`)
 * ============================================================================
 */
export async function adminTogglePromoCodeAction(
  promoId: string,
  isActive: boolean
): Promise<ActionResponse<{ id: string; isActive: boolean }>> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(
      ctx.error ?? "Acces interzis: necesită rol de administrator."
    );
  }

  const cleanId = String(promoId ?? "").trim();
  if (!UUID_REGEX.test(cleanId)) {
    return errorResponse("Identificatorul codului promoțional este invalid.");
  }

  const { data: currentRow, error: fetchError } = await ctx.supabase
    .from("promo_codes")
    .select("*")
    .eq("id", cleanId)
    .maybeSingle();

  if (fetchError) {
    if (isMissingMigration012Error(fetchError)) {
      return errorResponse(MIGRATION_012_MISSING_MESSAGE);
    }
    return errorResponse(
      `Nu am putut citi codul promoțional: ${fetchError.message}`
    );
  }

  if (!currentRow) {
    return errorResponse("Codul promoțional selectat nu a fost găsit.");
  }

  const promo = normalizePromoCodeRow(currentRow as Record<string, unknown>);
  const nextActive = Boolean(isActive);

  const { error: upsertError } = await ctx.supabase.rpc(
    "admin_upsert_promo_code",
    {
      p_id: promo.id,
      p_code: promo.code,
      p_description: promo.description,
      p_discount_type: promo.discount_type,
      p_discount_value: promo.discount_value,
      p_min_order_ron: promo.min_order_ron,
      p_max_uses: promo.max_uses,
      p_category_slug: promo.category_slug,
      p_expires_at: promo.expires_at,
      p_is_active: nextActive,
    }
  );

  if (upsertError) {
    if (isMissingMigration012Error(upsertError)) {
      return errorResponse(MIGRATION_012_MISSING_MESSAGE);
    }
    return errorResponse(
      `Nu am putut actualiza starea codului promoțional: ${upsertError.message}`
    );
  }

  revalidatePath("/admin");

  return successResponse(
    nextActive
      ? `Codul promoțional „${promo.code}” a fost activat.`
      : `Codul promoțional „${promo.code}” a fost dezactivat.`,
    {
      id: promo.id,
      isActive: nextActive,
    }
  );
}

/**
 * ============================================================================
 * 4. ȘTERGERE / DEZACTIVARE CONTABILĂ CUPON (`adminDeletePromoCodeAction`)
 * ============================================================================
 * Hard-delete dacă `uses_count = 0`; altfel soft-disable (`is_active = FALSE`)
 * pentru păstrarea istoricului financiar.
 */
export async function adminDeletePromoCodeAction(
  promoId: string
): Promise<ActionResponse<{ id: string; outcome: "deleted" | "disabled" }>> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(
      ctx.error ?? "Acces interzis: necesită rol de administrator."
    );
  }

  const cleanId = String(promoId ?? "").trim();
  if (!UUID_REGEX.test(cleanId)) {
    return errorResponse("Identificatorul codului promoțional este invalid.");
  }

  const { data, error } = await ctx.supabase.rpc("admin_delete_promo_code", {
    p_id: cleanId,
  });

  if (error) {
    if (isMissingMigration012Error(error)) {
      return errorResponse(MIGRATION_012_MISSING_MESSAGE);
    }
    return errorResponse(
      `Nu am putut șterge codul promoțional: ${error.message}`
    );
  }

  revalidatePath("/admin");

  const outcome = String(data ?? "") === "deleted" ? "deleted" : "disabled";

  return successResponse(
    outcome === "deleted"
      ? "Șters definitiv — codul promoțional nu fusese utilizat încă."
      : "Dezactivat — avea deja utilizări înregistrate și a fost păstrat pentru istoricul contabil.",
    {
      id: cleanId,
      outcome,
    }
  );
}

/**
 * ============================================================================
 * 5. TRIMITERE CAMPANIE BROADCAST IN-APP & EMAIL (`adminSendMarketingCampaignAction`)
 * ============================================================================
 */
export async function adminSendMarketingCampaignAction(
  input: SendMarketingCampaignInput
): Promise<ActionResponse<SendMarketingCampaignResult>> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(
      ctx.error ?? "Acces interzis: necesită rol de administrator."
    );
  }

  const cleanTitle = String(input.title ?? "").trim();
  if (cleanTitle.length < 2 || cleanTitle.length > 140) {
    return errorResponse(
      "Titlul campaniei trebuie să aibă între 2 și 140 de caractere."
    );
  }

  const cleanBody = String(input.body ?? "").trim();
  if (cleanBody.length < 2 || cleanBody.length > 2000) {
    return errorResponse(
      "Mesajul campaniei trebuie să aibă între 2 și 2000 de caractere."
    );
  }

  const cleanSubject = String(input.subject ?? "").trim() || cleanTitle;
  const cleanCtaLabel = String(input.ctaLabel ?? "").trim() || null;
  const rawCtaUrl = String(input.ctaUrl ?? "").trim() || null;
  const cleanCtaUrl = rawCtaUrl
    ? sanitizeSafeHref(rawCtaUrl, { allowExternal: true, allowHttp: false })
    : null;

  if (rawCtaUrl && !cleanCtaUrl) {
    return errorResponse(
      "URL-ul butonului CTA trebuie să fie o cale internă validă (ex. /catalog) sau un URL https://."
    );
  }

  const channel = String(input.channel ?? "") as MarketingChannel;
  if (!VALID_CHANNELS.has(channel)) {
    return errorResponse(
      "Canalul campaniei este invalid. Alege între In-App, Email sau Ambele."
    );
  }

  const audienceSegment = String(
    input.audienceSegment ?? ""
  ) as MarketingAudienceSegment;
  if (!VALID_SEGMENTS.has(audienceSegment)) {
    return errorResponse("Segmentul de audiență selectat este invalid.");
  }

  const cleanCity = String(input.audienceCity ?? "").trim() || null;
  if (audienceSegment === "city" && !cleanCity) {
    return errorResponse(
      "Selectează sau introdu orașul pentru campania filtrată pe oraș."
    );
  }

  const respectOptIn = input.respectOptIn !== false;

  // 1. Rezolvăm lista de destinatari eligibili exclusiv pe server
  const emailMap = await loadUserEmailsMap(ctx.userId, ctx.userEmail);
  const { audienceRows } = await loadEligibleAudience(ctx.supabase, emailMap);

  const recipients = audienceRows.filter((user) => {
    if (respectOptIn && user.marketing_opt_in === false) {
      return false;
    }

    switch (audienceSegment) {
      case "all":
        return true;
      case "individual":
        return user.account_type === "individual";
      case "company":
        return user.account_type === "company";
      case "active_owners":
        return user.has_active_listings;
      case "city":
        return (
          cleanCity !== null &&
          user.city.trim().toLowerCase() === cleanCity.toLowerCase()
        );
      default:
        return false;
    }
  });

  if (recipients.length === 0) {
    return errorResponse(
      "Nu există destinatari eligibili în segmentul selectat."
    );
  }

  // 2. Livrare In-App (batch set-based SQL prin RPC `admin_broadcast_in_app_notifications`)
  let inAppSentCount = 0;
  if (channel === "in_app" || channel === "both") {
    const { data: broadcastCount, error: broadcastError } =
      await ctx.supabase.rpc("admin_broadcast_in_app_notifications", {
        p_user_ids: recipients.map((r) => r.id),
        p_title: cleanTitle,
        p_body: cleanBody,
        p_action_url: cleanCtaUrl,
      });

    if (broadcastError) {
      if (isMissingMigration012Error(broadcastError)) {
        return errorResponse(MIGRATION_012_MISSING_MESSAGE);
      }
      return errorResponse(
        `Eroare la trimiterea notificărilor In-App: ${broadcastError.message}`
      );
    }

    inAppSentCount = Number(broadcastCount ?? 0);
  }

  // 3. Livrare Email (Mod Dual: Resend în loturi de câte 5 în paralel vs. Sandbox simulat)
  let emailSentCount = 0;
  let deliveryMode: MarketingDeliveryMode = "in_app_only";

  if (channel === "email" || channel === "both") {
    const emailMode = getEmailMode();
    if (emailMode === "resend") {
      deliveryMode = "resend";
      const emailTargets = recipients.filter(
        (r) => typeof r.email === "string" && r.email.includes("@")
      );

      // Trimitem în loturi de câte 5 emailuri în paralel (`Promise.allSettled`)
      // pentru viteză optimă fără a lovi rate-limit-ul API-ului Resend.
      const BATCH_SIZE = 5;
      for (let i = 0; i < emailTargets.length; i += BATCH_SIZE) {
        const batch = emailTargets.slice(i, i + BATCH_SIZE);
        const results = await Promise.allSettled(
          batch.map((recipient) =>
            sendTransactionalEmail({
              to: recipient.email!,
              subject: cleanSubject,
              heading: cleanTitle,
              body: cleanBody,
              ctaLabel: cleanCtaLabel ?? undefined,
              ctaUrl: cleanCtaUrl ?? undefined,
            })
          )
        );

        for (const item of results) {
          if (item.status === "fulfilled" && item.value.sent) {
            emailSentCount += 1;
          }
        }
      }
    } else {
      // Mod Sandbox (RESEND_API_KEY nu este setată): contorizăm simulat fără eroare
      deliveryMode = "sandbox";
      emailSentCount = recipients.length;
    }
  }

  // 4. Jurnalizăm campania în `public.marketing_campaigns` + `public.admin_audit_logs`
  const { data: campaignIdData, error: logError } = await ctx.supabase.rpc(
    "admin_log_marketing_campaign",
    {
      p_title: cleanTitle,
      p_subject: cleanSubject,
      p_body: cleanBody,
      p_cta_label: cleanCtaLabel,
      p_cta_url: cleanCtaUrl,
      p_channel: channel,
      p_audience_segment: audienceSegment,
      p_audience_city: audienceSegment === "city" ? cleanCity : null,
      p_respect_opt_in: respectOptIn,
      p_recipients_count: recipients.length,
      p_in_app_sent_count: inAppSentCount,
      p_email_sent_count: emailSentCount,
      p_delivery_mode: deliveryMode,
    }
  );

  if (logError) {
    if (isMissingMigration012Error(logError)) {
      return errorResponse(MIGRATION_012_MISSING_MESSAGE);
    }
    return errorResponse(
      `Campania a fost procesată, dar jurnalizarea a eșuat: ${logError.message}`
    );
  }

  revalidatePath("/admin");

  const deliveryLabel =
    deliveryMode === "resend"
      ? "Resend Live"
      : deliveryMode === "sandbox"
        ? "Sandbox Simulat"
        : "Doar In-App";

  return successResponse(
    `Campania „${cleanTitle}” a fost trimisă către ${recipients.length} ${
      recipients.length === 1 ? "destinatar" : "destinatari"
    } (In-App: ${inAppSentCount}, Email: ${emailSentCount}, mod: ${deliveryLabel}).`,
    {
      campaignId: campaignIdData ? String(campaignIdData) : null,
      recipientsCount: recipients.length,
      inAppSentCount,
      emailSentCount,
      deliveryMode,
    }
  );
}

/**
 * ============================================================================
 * 6. VALIDARE COD PROMOȚIONAL LA CHECKOUT (`validatePromoCodeForBookingAction`)
 * ============================================================================
 */
export async function validatePromoCodeForBookingAction(input: {
  code: string;
  rentalAmountRon: number;
  categorySlug?: string | null;
}): Promise<ActionResponse<PromoCodeValidationData>> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return errorResponse("Codul promoțional nu este valid.");
  }

  const supabase = await createClient();
  if (!supabase) {
    return errorResponse("Codul promoțional nu este valid.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return errorResponse(
      "Trebuie să fii autentificat pentru a aplica un cod promoțional."
    );
  }

  // Rate limiting anti enumerare / brute-force cupoane promoționale
  const rl = checkRateLimit(`promo:validate:${user.id}`, 15, 60_000);
  if (!rl.allowed) {
    return errorResponse(
      `Ai verificat prea multe coduri promoționale. Așteaptă ${rl.retryAfterSeconds} secunde.`
    );
  }

  const normalizedCode = normalizePromoCode(input.code ?? "");
  if (!PROMO_CODE_REGEX.test(normalizedCode)) {
    return errorResponse("Codul promoțional nu este valid.");
  }

  const rentalAmountRon = Number(input.rentalAmountRon);
  if (!Number.isFinite(rentalAmountRon) || rentalAmountRon <= 0) {
    return errorResponse(
      "Suma de închiriere trebuie să fie mai mare decât 0 RON."
    );
  }

  // Încercăm întâi RPC-ul securizat `validate_promo_code_exact` (Migrația 013 — previne
  // enumerarea tabelei `promo_codes` prin PostgREST), cu fallback grațios dacă 013 nu e rulată.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let promoRow: any = null;
  let promoError: { code?: string; message?: string } | null = null;

  const rpcRes = await supabase.rpc("validate_promo_code_exact", {
    p_code: normalizedCode,
  });

  if (!rpcRes.error) {
    promoRow = Array.isArray(rpcRes.data)
      ? rpcRes.data[0] ?? null
      : rpcRes.data ?? null;
  } else if (
    rpcRes.error.code === "42883" ||
    rpcRes.error.code === "PGRST202"
  ) {
    const directRes = await supabase
      .from("promo_codes")
      .select("*")
      .eq("code", normalizedCode)
      .maybeSingle();
    promoRow = directRes.data;
    promoError = directRes.error;
  } else {
    promoError = rpcRes.error;
  }

  // Fallback grațios dacă lipsește tabela (Migrația 012 nerulată) sau codul nu există
  if (promoError || !promoRow) {
    return errorResponse("Codul promoțional nu este valid.");
  }

  const promo = normalizePromoCodeRow(promoRow as Record<string, unknown>);
  const evaluation = evaluatePromoCode(
    promo,
    rentalAmountRon,
    input.categorySlug ?? null
  );

  if (!evaluation.valid) {
    return errorResponse(
      evaluation.reason ?? "Codul promoțional nu este eligibil."
    );
  }

  return successResponse(
    `Codul „${promo.code}” a fost aplicat: reducere -${evaluation.discountRon.toFixed(
      2
    )} RON!`,
    {
      valid: true,
      code: promo.code,
      discountRon: evaluation.discountRon,
      finalAmountRon: evaluation.finalAmountRon,
      description: promo.description,
      discountType: promo.discount_type,
      discountValue: promo.discount_value,
    }
  );
}

/**
 * ============================================================================
 * 7. CITIRE PREFERINȚĂ PROPRIE GDPR MARKETING (`getMyMarketingOptInAction`)
 * ============================================================================
 */
export async function getMyMarketingOptInAction(): Promise<{
  optIn: boolean;
  updatedAt: string | null;
  migration012Missing?: boolean;
}> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return { optIn: true, updatedAt: null };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { optIn: true, updatedAt: null };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { optIn: true, updatedAt: null };
  }

  const { data, error } = await supabase
    .from("profile_private")
    .select("marketing_opt_in, marketing_opt_in_updated_at")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    if (isMissingColumnError(error, "marketing_opt_in")) {
      return { optIn: true, updatedAt: null, migration012Missing: true };
    }
    return { optIn: true, updatedAt: null };
  }

  return {
    optIn: data?.marketing_opt_in !== false,
    updatedAt: data?.marketing_opt_in_updated_at
      ? String(data.marketing_opt_in_updated_at)
      : null,
  };
}

/**
 * ============================================================================
 * 8. ACTUALIZARE PREFERINȚĂ PROPRIE GDPR MARKETING (`updateMyMarketingOptInAction`)
 * ============================================================================
 */
export async function updateMyMarketingOptInAction(
  optIn: boolean
): Promise<ActionResponse<{ optIn: boolean }>> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return errorResponse("Conexiunea Supabase nu este configurată.");
  }

  const supabase = await createClient();
  if (!supabase) {
    return errorResponse("Clientul Supabase nu a putut fi inițializat.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return errorResponse(
      "Trebuie să fii autentificat pentru a modifica preferințele de comunicare."
    );
  }

  const nextOptIn = Boolean(optIn);

  const { error } = await supabase
    .from("profile_private")
    .update({ marketing_opt_in: nextOptIn })
    .eq("id", user.id);

  if (error) {
    if (isMissingColumnError(error, "marketing_opt_in")) {
      return errorResponse(MIGRATION_012_MISSING_MESSAGE);
    }
    return errorResponse(
      `Nu am putut actualiza preferința de comunicare: ${error.message}`
    );
  }

  revalidatePath("/profil");
  revalidatePath("/admin");

  return successResponse(
    nextOptIn
      ? "Preferința GDPR salvată: vei primi noutăți și coduri promoționale RentA."
      : "Preferința GDPR salvată: te-ai dezabonat de la comunicările promoționale.",
    { optIn: nextOptIn }
  );
}
