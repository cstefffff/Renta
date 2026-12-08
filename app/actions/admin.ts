"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getFallbackTaxonomy } from "@/lib/taxonomy/server";
import {
  assertAccountActiveForWrite,
  buildDefaultPlatformSettings,
  getPlatformSettings,
  isBanCurrentlyActive,
} from "@/lib/platform/settings";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sanitizeSafeHref } from "@/lib/security/url";
import { CATEGORY_SLUG_REGEX } from "@/lib/validations/listings";
import type {
  AccountType,
  ActionResponse,
  AdminAuditLog,
  AdminBookingRow,
  AdminBreakdownItem,
  AdminDashboardData,
  AdminDisputeRow,
  AdminListingRow,
  AdminUserInspectionData,
  AdminUserRow,
  AnnouncementVariant,
  BookingStatus,
  CancellationPolicy,
  CategorySlug,
  DepositStatus,
  DisputeReason,
  DisputeStatus,
  EFacturaStatus,
  InvoiceProvider,
  InvoiceRecord,
  ListingImage,
  ListingReportRecord,
  ListingReportStatus,
  ListingStatus,
  ListingWithDetails,
  PaymentMode,
  PaymentRecord,
  PaymentStatus,
  PayoutAccount,
  PayoutOnboardingStatus,
  PlatformCategory,
  PlatformCity,
  PlatformSettings,
  Profile,
  Review,
  UserRole,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (Fazele 15–18 / Super-Admin Full Platform Control) — Server Actions
 * pentru Panoul de Administrare (`/admin`), Inspectorul 360° (`/admin/utilizatori/[id]`)
 * & Jurnalul Imutabil de Audit (`app/actions/admin.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Acest fișier este echivalentul unui `SuperAdminService` din Spring Boot
 *   protejat cu `@PreAuthorize("hasRole('ADMIN')")` și `@Transactional`.
 * - Fiecare operațiune verifică mai întâi pe server sesiunea autentificată și
 *   rolul `admin` din tabelul izolat `public.profile_private` (plus că adminul
 *   nu este suspendat), fără a avea vreodată încredere în datele din browser.
 * - Mutațiile critice (setări globale, comisioane, ban/unban utilizatori, editare
 *   profil/payout, editare/promovare/moderare/ștergere anunțuri, forțare status
 *   rezervare cu rambursare, dispute parțiale, RO e-Factura) sunt delegate către
 *   funcțiile PostgreSQL `SECURITY DEFINER` din Migrațiile 008–011, care rulează
 *   atomic și scriu obligatoriu în `public.admin_audit_logs`.
 * - Degradare grațioasă (Circuit Breaker): dacă Migrația `011_admin_full_control.sql`
 *   nu a fost rulată încă în Supabase, citirile cad automat pe schema anterioară
 *   (expunând `migration011Missing: true`), iar mutațiile noi întorc un mesaj
 *   explicit în limba română.
 */

const MIGRATION_008_MISSING_MESSAGE =
  "Tabelele și funcțiile de administrare (Faza 15) nu au fost create încă în Supabase. Rulează fișierul supabase/migrations/008_admin_panel_and_audit.sql în Supabase SQL Editor și reîncearcă.";

const MIGRATION_009_MISSING_MESSAGE =
  "Funcțiile Super-Admin nu au fost create încă în Supabase. Rulează fișierul supabase/migrations/009_admin_super_controls.sql în Supabase SQL Editor și reîncearcă.";

const MIGRATION_010_MISSING_MESSAGE =
  "Tabelele și funcțiile de taxonomie dinamică (v1.5.0) nu au fost create încă în Supabase. Rulează fișierul supabase/migrations/010_dynamic_taxonomy.sql în Supabase SQL Editor și reîncearcă.";

const MIGRATION_011_MISSING_MESSAGE =
  "Funcțiile de control total Super-Admin (Faza 18) nu au fost instalate încă în Supabase. Rulează fișierul supabase/migrations/011_admin_full_control.sql în Supabase SQL Editor și reîncearcă.";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_LISTING_STATUSES = new Set<ListingStatus>([
  "available",
  "unavailable",
  "archived",
]);

const VALID_DISPUTE_RESOLUTIONS = new Set<
  "resolved_owner" | "resolved_renter" | "resolved_partial" | "closed"
>(["resolved_owner", "resolved_renter", "resolved_partial", "closed"]);

const VALID_USER_ROLES = new Set<UserRole>(["user", "moderator", "admin"]);

const VALID_ACCOUNT_TYPES = new Set<AccountType>(["individual", "company"]);

const VALID_BOOKING_STATUSES = new Set<BookingStatus>([
  "pending",
  "confirmed",
  "completed",
  "cancelled",
  "rejected",
]);

const VALID_PAYOUT_ACTIONS = new Set<"reset" | "restrict" | "activate">([
  "reset",
  "restrict",
  "activate",
]);

const VALID_ANNOUNCEMENT_VARIANTS = new Set<AnnouncementVariant>([
  "info",
  "promo",
  "warning",
]);

const VALID_EFACTURA_STATUSES = new Set<EFacturaStatus>([
  "not_applicable",
  "pending_anaf",
  "submitted",
  "accepted",
  "rejected",
]);

type DbErrorLike = { code?: string; message?: string } | null | undefined;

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

function parseOptionalNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

/**
 * Grupează un vector de etichete (ex. categorii, orașe, statusuri) într-o listă
 * sortată descrescător cu procentaje calculate cu o zecimală (echivalent cu
 * `Collectors.groupingBy(..., Collectors.counting())` în Java Streams).
 */
function buildBreakdown(labels: string[]): AdminBreakdownItem[] {
  const total = labels.length;
  if (total === 0) return [];

  const counts = new Map<string, number>();
  for (const raw of labels) {
    const label = raw.trim() || "nespecificat";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([label, count]) => ({
      label,
      count,
      percentage: Math.round((count / total) * 1000) / 10,
    }));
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
 * Detectează lipsa unei semnături de funcție RPC (`42883`, `PGRST202`, `PGRST203`).
 */
function isMissingRpcSignatureError(error: DbErrorLike): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42883" ||
    code === "PGRST202" ||
    msg.includes("could not find the function") ||
    (msg.includes("function") && msg.includes("does not exist"))
  );
}

/**
 * Detectează erorile PostgreSQL / PostgREST care indică lipsa tabelelor sau
 * funcțiilor RPC din Migrația 008 (`42P01`, `42883`, `PGRST202`, `PGRST205`).
 */
function isMissingMigration008Error(error: DbErrorLike): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST205" ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function") ||
    msg.includes("admin_audit_logs") ||
    msg.includes("listing_reports") ||
    msg.includes("admin_moderate_listing") ||
    msg.includes("admin_verify_company") ||
    msg.includes("admin_resolve_dispute") ||
    msg.includes("does not exist")
  );
}

/**
 * Detectează lipsa funcțiilor RPC din Migrația 009 (`009_admin_super_controls.sql`).
 */
function isMissingMigration009Error(error: DbErrorLike): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42883" ||
    code === "PGRST202" ||
    msg.includes("could not find the function") ||
    msg.includes("admin_set_user_role") ||
    msg.includes("admin_force_booking_status") ||
    msg.includes("admin_send_system_notification")
  );
}

/**
 * Detectează lipsa tabelelor sau funcțiilor RPC din Migrația 010 (`010_dynamic_taxonomy.sql`).
 */
function isMissingMigration010Error(error: DbErrorLike): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST205" ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function") ||
    msg.includes("platform_categories") ||
    msg.includes("platform_cities") ||
    msg.includes("admin_upsert_category") ||
    msg.includes("admin_delete_category") ||
    msg.includes("admin_upsert_city") ||
    msg.includes("admin_delete_city")
  );
}

/**
 * Detectează lipsa tabelelor, coloanelor sau funcțiilor RPC din Migrația 011
 * (`011_admin_full_control.sql`).
 */
function isMissingMigration011Error(error: DbErrorLike): boolean {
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
    msg.includes("platform_settings") ||
    msg.includes("admin_update_platform_settings") ||
    msg.includes("admin_set_user_ban") ||
    msg.includes("admin_update_user_profile") ||
    msg.includes("admin_manage_payout_account") ||
    msg.includes("admin_update_listing") ||
    msg.includes("admin_set_listing_featured") ||
    msg.includes("admin_delete_listing") ||
    msg.includes("admin_update_invoice_efactura") ||
    msg.includes("is_banned") ||
    msg.includes("banned_until") ||
    msg.includes("admin_notes") ||
    msg.includes("is_featured") ||
    msg.includes("commission_rate_pct") ||
    msg.includes("resolved_amount_ron") ||
    msg.includes("captured_deposit_ron")
  );
}

/**
 * Construiește un DTO gol de tip `AdminDashboardData` pentru utilizatori
 * neautentificați sau fără rol de administrator (nu expune nicio dată).
 */
function buildEmptyAdminDashboardData(
  authorized: boolean,
  currentUserId: string | null,
  migrationMissing?: boolean
): AdminDashboardData {
  return {
    authorized,
    currentUserId,
    ...(migrationMissing ? { migrationMissing: true } : {}),
    migration011Missing: false,
    platformSettings: buildDefaultPlatformSettings(),
    kpis: {
      totalUsers: 0,
      personalUsers: 0,
      businessUsers: 0,
      verifiedPhones: 0,
      verifiedBusinesses: 0,
      totalListings: 0,
      activeListings: 0,
      pausedListings: 0,
      archivedListings: 0,
      totalBookings: 0,
      completedBookings: 0,
      activeBookings: 0,
      conversionRatePercent: 0,
      openDisputes: 0,
      openReports: 0,
      totalCommissionRon: 0,
      totalGmvRon: 0,
      escrowHeldRon: 0,
      averageBookingValueRon: 0,
      totalInvoices: 0,
      avgPlatformRating: null,
    },
    users: [],
    allListings: [],
    allBookings: [],
    invoices: [],
    categoryBreakdown: [],
    cityBreakdown: [],
    bookingStatusBreakdown: [],
    disputes: [],
    companies: [],
    reports: [],
    auditLogs: [],
    categories: [],
    cities: [],
  };
}

/**
 * Helper intern server-side care verifică sesiunea, rolul `admin` din
 * `public.profile_private` și că administratorul nu este suspendat activ
 * (echivalent cu `SecurityContextHolder` + `@PreAuthorize("hasRole('ADMIN')")` în Spring).
 */
async function requireAdminSession() {
  const supabase = await createClient();
  if (!supabase) {
    return {
      supabase: null,
      userId: null,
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
      isAdmin: false,
      error: "Trebuie să fii autentificat pentru această acțiune.",
    };
  }

  // Încercăm citirea extinsă cu coloanele de ban din Migrația 011,
  // cu fallback automat la `role` dacă Migrația 011 nu a fost aplicată încă.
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
      isAdmin: false,
      error: isCurrentlyBanned
        ? "Acces interzis: contul de administrator este suspendat."
        : "Acces interzis: această operațiune necesită rol de administrator.",
    };
  }

  return {
    supabase,
    userId: user.id,
    isAdmin: true,
    error: null,
  };
}

/**
 * Normalizator sigur pentru o înregistrare din `public.payout_accounts`.
 */
function normalizePayoutAccountRow(
  row: Record<string, unknown> | null | undefined
): PayoutAccount | null {
  if (!row || !row.id) return null;
  return {
    id: String(row.id),
    user_id: String(row.user_id ?? ""),
    stripe_account_id: row.stripe_account_id
      ? String(row.stripe_account_id)
      : null,
    mode: String(row.mode ?? "sandbox") as PaymentMode,
    onboarding_status: String(
      row.onboarding_status ?? "not_started"
    ) as PayoutOnboardingStatus,
    charges_enabled: Boolean(row.charges_enabled),
    payouts_enabled: Boolean(row.payouts_enabled),
    details_submitted: Boolean(row.details_submitted),
    iban_last4: row.iban_last4 ? String(row.iban_last4) : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

/**
 * Normalizator sigur pentru o înregistrare din `public.payments`.
 */
function normalizePaymentRow(row: Record<string, unknown>): PaymentRecord {
  return {
    id: String(row.id ?? ""),
    booking_id: String(row.booking_id ?? ""),
    renter_id: String(row.renter_id ?? ""),
    owner_id: String(row.owner_id ?? ""),
    mode: String(row.mode ?? "sandbox") as PaymentMode,
    currency: String(row.currency ?? "RON"),
    rental_amount_ron: Number(row.rental_amount_ron ?? 0) || 0,
    platform_fee_ron: Number(row.platform_fee_ron ?? 0) || 0,
    owner_payout_ron: Number(row.owner_payout_ron ?? 0) || 0,
    deposit_amount_ron: Number(row.deposit_amount_ron ?? 0) || 0,
    total_charged_ron: Number(row.total_charged_ron ?? 0) || 0,
    stripe_checkout_session_id: row.stripe_checkout_session_id
      ? String(row.stripe_checkout_session_id)
      : null,
    stripe_payment_intent_id: row.stripe_payment_intent_id
      ? String(row.stripe_payment_intent_id)
      : null,
    stripe_deposit_intent_id: row.stripe_deposit_intent_id
      ? String(row.stripe_deposit_intent_id)
      : null,
    payment_status: String(row.payment_status ?? "unpaid") as PaymentStatus,
    deposit_status: String(row.deposit_status ?? "none") as DepositStatus,
    captured_deposit_ron: Number(row.captured_deposit_ron ?? 0) || 0,
    paid_at: row.paid_at ? String(row.paid_at) : null,
    released_at: row.released_at ? String(row.released_at) : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

/**
 * 1. Verifică rapid pe server dacă utilizatorul autentificat are rolul `admin`.
 */
export async function isCurrentUserAdminAction(): Promise<boolean> {
  const ctx = await requireAdminSession();
  return ctx.isAdmin;
}

/**
 * 2. Încarcă toate datele agregate pentru Super-Admin Command Center (`/admin`):
 *    setări globale platformă, KPI-uri financiare reale, utilizatori cu roluri,
 *    CUI, telefon și stare de suspendare/ban, toate anunțurile (cu featured),
 *    toate rezervările (cu rata de comision și garanția capturată), plăți & escrow,
 *    facturi, distribuții, dispute (cu sumă rezolvată și garanție), firme KYB,
 *    raportări anunțuri, categorii (cu comision override), orașe și audit log
 *    îmbogățit cu `admin_name`.
 */
export async function getAdminDashboardDataAction(): Promise<AdminDashboardData> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return buildEmptyAdminDashboardData(false, ctx.userId);
  }

  const supabase = ctx.supabase;
  let migration011Missing = false;

  // Rulăm interogările principale în paralel (echivalent cu `CompletableFuture.allOf` în Java)
  const [
    allProfilesRes,
    privateProfilesRes,
    allListingsRes,
    allBookingsRes,
    paymentsRes,
    invoicesRes,
    disputesRes,
    reportsRes,
    auditLogsRes,
    categoriesRes,
    citiesRes,
    platformSettingsProbeRes,
    platformSettings,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, display_name, account_type, city, bio, avatar_url, phone_verified, kyb_verified, rating_avg, rating_count, created_at, updated_at, company_name, company_address, kyb_verified_at"
      )
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("profile_private")
      .select(
        "id, role, company_cui, phone, is_banned, banned_reason, banned_at, banned_until, admin_notes"
      )
      .limit(500),
    supabase
      .from("listings")
      .select(
        "id, catalog_code, owner_id, title, description, category, city, price_per_day, deposit_ron, min_rental_days, status, is_featured, featured_until, rating_avg, rating_count, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("bookings")
      .select(
        "id, booking_code, listing_id, renter_id, owner_id, start_date, end_date, total_days, total_price_ron, platform_fee_ron, commission_rate_pct, status, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("payments")
      .select(
        "booking_id, rental_amount_ron, platform_fee_ron, deposit_amount_ron, captured_deposit_ron, total_charged_ron, payment_status, deposit_status"
      ),
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, booking_id, payment_id, owner_id, renter_id, issuer_name, issuer_cui, client_name, client_cui, client_address, subtotal_ron, vat_rate, vat_amount_ron, total_ron, currency, provider, external_invoice_id, efactura_status, issued_at, created_at"
      )
      .order("issued_at", { ascending: false })
      .limit(200),
    supabase
      .from("disputes")
      .select(
        "id, booking_id, opened_by, reason, description, claimed_amount_ron, status, resolved_amount_ron, resolution_notes, resolved_by, resolved_at, created_at, updated_at, bookings(booking_code)"
      )
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("listing_reports")
      .select(
        "id, listing_id, reporter_id, reason, details, status, created_at, listings(title, catalog_code, status)"
      )
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("admin_audit_logs")
      .select("id, admin_id, action, target_type, target_id, details, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("platform_categories")
      .select(
        "id, slug, code, label, description, icon_key, sort_order, is_active, commission_rate_pct"
      )
      .order("sort_order", { ascending: true })
      .order("label", { ascending: true }),
    supabase
      .from("platform_cities")
      .select("id, name, county, sort_order, is_active")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase.from("platform_settings").select("id").eq("id", true).maybeSingle(),
    getPlatformSettings(),
  ]);

  // Verificăm dacă tabelul singleton `platform_settings` lipsește
  if (
    platformSettingsProbeRes.error &&
    isMissingMigration011Error(platformSettingsProbeRes.error)
  ) {
    migration011Missing = true;
  }

  // Fallback-uri grațioase pentru coloanele introduse de Migrația 011
  let privateRows: Record<string, unknown>[] =
    !privateProfilesRes.error && Array.isArray(privateProfilesRes.data)
      ? (privateProfilesRes.data as Record<string, unknown>[])
      : [];

  if (privateProfilesRes.error && isMissingColumnError(privateProfilesRes.error)) {
    migration011Missing = true;
    const legacyPrivateRes = await supabase
      .from("profile_private")
      .select("id, role, company_cui, phone")
      .limit(500);
    if (!legacyPrivateRes.error && Array.isArray(legacyPrivateRes.data)) {
      privateRows = legacyPrivateRes.data as Record<string, unknown>[];
    }
  }

  let listingRows: Record<string, unknown>[] =
    !allListingsRes.error && Array.isArray(allListingsRes.data)
      ? (allListingsRes.data as Record<string, unknown>[])
      : [];

  if (allListingsRes.error && isMissingColumnError(allListingsRes.error)) {
    migration011Missing = true;
    const legacyListingsRes = await supabase
      .from("listings")
      .select(
        "id, catalog_code, owner_id, title, description, category, city, price_per_day, deposit_ron, min_rental_days, status, rating_avg, rating_count, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(500);
    if (!legacyListingsRes.error && Array.isArray(legacyListingsRes.data)) {
      listingRows = legacyListingsRes.data as Record<string, unknown>[];
    }
  }

  let bookingRows: Record<string, unknown>[] =
    !allBookingsRes.error && Array.isArray(allBookingsRes.data)
      ? (allBookingsRes.data as Record<string, unknown>[])
      : [];

  if (allBookingsRes.error && isMissingColumnError(allBookingsRes.error)) {
    migration011Missing = true;
    const legacyBookingsRes = await supabase
      .from("bookings")
      .select(
        "id, booking_code, listing_id, renter_id, owner_id, start_date, end_date, total_days, total_price_ron, platform_fee_ron, status, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(500);
    if (!legacyBookingsRes.error && Array.isArray(legacyBookingsRes.data)) {
      bookingRows = legacyBookingsRes.data as Record<string, unknown>[];
    }
  }

  let paymentRows: Record<string, unknown>[] =
    !paymentsRes.error && Array.isArray(paymentsRes.data)
      ? (paymentsRes.data as Record<string, unknown>[])
      : [];

  if (paymentsRes.error && isMissingColumnError(paymentsRes.error)) {
    migration011Missing = true;
    const legacyPaymentsRes = await supabase
      .from("payments")
      .select(
        "booking_id, rental_amount_ron, platform_fee_ron, deposit_amount_ron, total_charged_ron, payment_status, deposit_status"
      );
    if (!legacyPaymentsRes.error && Array.isArray(legacyPaymentsRes.data)) {
      paymentRows = legacyPaymentsRes.data as Record<string, unknown>[];
    }
  }

  let disputeRows: Record<string, unknown>[] =
    !disputesRes.error && Array.isArray(disputesRes.data)
      ? (disputesRes.data as Record<string, unknown>[])
      : [];

  if (disputesRes.error && isMissingColumnError(disputesRes.error)) {
    migration011Missing = true;
    const legacyDisputesRes = await supabase
      .from("disputes")
      .select(
        "id, booking_id, opened_by, reason, description, claimed_amount_ron, status, created_at, updated_at, bookings(booking_code)"
      )
      .order("created_at", { ascending: false })
      .limit(50);
    if (!legacyDisputesRes.error && Array.isArray(legacyDisputesRes.data)) {
      disputeRows = legacyDisputesRes.data as Record<string, unknown>[];
    }
  }

  let categoryRows: Record<string, unknown>[] | null =
    !categoriesRes.error && Array.isArray(categoriesRes.data)
      ? (categoriesRes.data as Record<string, unknown>[])
      : null;

  let categoriesFailedMissingTable = false;
  if (categoriesRes.error) {
    if (isMissingColumnError(categoriesRes.error, "commission_rate_pct")) {
      migration011Missing = true;
      const legacyCategoriesRes = await supabase
        .from("platform_categories")
        .select(
          "id, slug, code, label, description, icon_key, sort_order, is_active"
        )
        .order("sort_order", { ascending: true })
        .order("label", { ascending: true });
      if (
        !legacyCategoriesRes.error &&
        Array.isArray(legacyCategoriesRes.data)
      ) {
        categoryRows = legacyCategoriesRes.data as Record<string, unknown>[];
      } else if (isMissingMigration010Error(legacyCategoriesRes.error)) {
        categoriesFailedMissingTable = true;
      }
    } else if (isMissingMigration010Error(categoriesRes.error)) {
      categoriesFailedMissingTable = true;
    }
  }

  const migrationMissing =
    isMissingMigration008Error(reportsRes.error) ||
    isMissingMigration008Error(auditLogsRes.error);

  const taxonomyMigrationMissing =
    categoriesFailedMissingTable || isMissingMigration010Error(citiesRes.error);

  const fallbackTaxonomy = getFallbackTaxonomy();

  const categories: PlatformCategory[] =
    !taxonomyMigrationMissing && categoryRows
      ? categoryRows.map((row) => ({
          id: String(row.id),
          slug: String(row.slug),
          code: String(row.code ?? "#CAT-00"),
          label: String(row.label ?? ""),
          description: String(row.description ?? ""),
          icon_key: String(row.icon_key ?? "package"),
          sort_order: Number(row.sort_order ?? 100) || 0,
          is_active: Boolean(row.is_active ?? true),
          commission_rate_pct: parseOptionalNumber(row.commission_rate_pct),
        }))
      : fallbackTaxonomy.categories;

  const cities: PlatformCity[] =
    !taxonomyMigrationMissing &&
    !citiesRes.error &&
    Array.isArray(citiesRes.data)
      ? citiesRes.data.map((row) => ({
          id: String(row.id),
          name: String(row.name ?? ""),
          county: row.county ? String(row.county) : null,
          sort_order: Number(row.sort_order ?? 100) || 0,
          is_active: Boolean(row.is_active ?? true),
        }))
      : fallbackTaxonomy.cities;

  // 1. Hartă de date private din `public.profile_private` (rol, CUI, telefon, ban, note interne)
  interface PrivateProfileMeta {
    role: UserRole;
    company_cui: string | null;
    phone: string | null;
    is_banned: boolean;
    banned_reason: string | null;
    banned_at: string | null;
    banned_until: string | null;
    admin_notes: string | null;
  }

  const privateByUserId = new Map<string, PrivateProfileMeta>();
  for (const row of privateRows) {
    const id = String(row.id ?? "");
    if (!id) continue;
    const rawRole = String(row.role ?? "user") as UserRole;
    privateByUserId.set(id, {
      role: VALID_USER_ROLES.has(rawRole) ? rawRole : "user",
      company_cui: row.company_cui ? String(row.company_cui) : null,
      phone: row.phone ? String(row.phone) : null,
      is_banned: Boolean(row.is_banned ?? false),
      banned_reason: row.banned_reason ? String(row.banned_reason) : null,
      banned_at: row.banned_at ? String(row.banned_at) : null,
      banned_until: row.banned_until ? String(row.banned_until) : null,
      admin_notes: row.admin_notes ? String(row.admin_notes) : null,
    });
  }

  if (ctx.userId && !privateByUserId.has(ctx.userId)) {
    privateByUserId.set(ctx.userId, {
      role: "admin",
      company_cui: null,
      phone: null,
      is_banned: false,
      banned_reason: null,
      banned_at: null,
      banned_until: null,
      admin_notes: null,
    });
  }

  // 2. Normalizare profiluri + atașare CUI & telefon din `profile_private`
  //    (rezolvă bug-ul în care `company_cui` și `phone` lipseau în listele de utilizatori și firme KYB)
  const normalizedProfiles: Profile[] =
    !allProfilesRes.error && Array.isArray(allProfilesRes.data)
      ? allProfilesRes.data.map((row) => {
          const id = String(row.id);
          const priv = privateByUserId.get(id);
          return {
            id,
            display_name: String(row.display_name ?? ""),
            account_type: String(row.account_type ?? "individual") as AccountType,
            city: String(row.city ?? ""),
            bio: row.bio ? String(row.bio) : null,
            avatar_url: row.avatar_url ? String(row.avatar_url) : null,
            phone_verified: Boolean(row.phone_verified),
            kyb_verified: Boolean(row.kyb_verified),
            rating_avg: parseOptionalNumber(row.rating_avg),
            rating_count: Number(row.rating_count ?? 0) || 0,
            created_at: String(row.created_at),
            updated_at: String(row.updated_at),
            phone: priv?.phone ?? null,
            company_cui: priv?.company_cui ?? null,
            company_name: row.company_name ? String(row.company_name) : null,
            company_address: row.company_address
              ? String(row.company_address)
              : null,
            kyb_verified_at: row.kyb_verified_at
              ? String(row.kyb_verified_at)
              : null,
          };
        })
      : [];

  const profileById = new Map<string, Profile>();
  for (const profile of normalizedProfiles) {
    profileById.set(profile.id, profile);
  }

  // 3. Normalizare toate anunțurile + numărare anunțuri per proprietar
  const listingsCountByOwner = new Map<string, number>();
  const allListings: AdminListingRow[] = listingRows.map((row) => {
    const ownerId = String(row.owner_id ?? "");
    listingsCountByOwner.set(
      ownerId,
      (listingsCountByOwner.get(ownerId) ?? 0) + 1
    );
    const owner = profileById.get(ownerId);
    return {
      id: String(row.id),
      catalog_code: String(row.catalog_code ?? ""),
      title: String(row.title ?? ""),
      description:
        row.description !== undefined && row.description !== null
          ? String(row.description)
          : undefined,
      category: String(row.category ?? "altele"),
      city: String(row.city ?? ""),
      price_per_day: Number(row.price_per_day ?? 0) || 0,
      deposit_ron: Number(row.deposit_ron ?? 0) || 0,
      min_rental_days: Number(row.min_rental_days ?? 1) || 1,
      status: String(row.status ?? "available") as ListingStatus,
      is_featured: Boolean(row.is_featured ?? false),
      featured_until: row.featured_until ? String(row.featured_until) : null,
      rating_avg: parseOptionalNumber(row.rating_avg),
      rating_count: Number(row.rating_count ?? 0) || 0,
      owner_id: ownerId,
      owner_name: owner?.display_name || "Utilizator necunoscut",
      owner_type: owner?.account_type ?? "individual",
      created_at: String(row.created_at),
    };
  });

  const listingById = new Map<string, AdminListingRow>();
  for (const listing of allListings) {
    listingById.set(listing.id, listing);
  }

  // 4. Lista completă de utilizatori cu rol, ban status, note interne & număr anunțuri
  const users: AdminUserRow[] = normalizedProfiles.map((profile) => {
    const priv = privateByUserId.get(profile.id);
    const isBanned = Boolean(priv?.is_banned ?? false);
    const bannedUntil = priv?.banned_until ?? null;
    return {
      ...profile,
      role: priv?.role ?? "user",
      listings_count: listingsCountByOwner.get(profile.id) ?? 0,
      is_banned: isBanned,
      banned_reason: priv?.banned_reason ?? null,
      banned_at: priv?.banned_at ?? null,
      banned_until: bannedUntil,
      admin_notes: priv?.admin_notes ?? null,
      is_currently_banned: isBanCurrentlyActive(isBanned, bannedUntil),
    };
  });

  // 5. Firme (conturi `account_type = 'company'`, sortate neverificate primele, cu CUI populat)
  const companies: Profile[] = normalizedProfiles
    .filter((p) => p.account_type === "company")
    .sort((a, b) => {
      if (a.kyb_verified !== b.kyb_verified) {
        return a.kyb_verified ? 1 : -1;
      }
      return b.created_at.localeCompare(a.created_at);
    });

  // Hartă auxiliară cu `platform_fee_ron` real de pe rezervări (pentru fallback strict pe date reale)
  const bookingFeeById = new Map<string, number>();
  for (const bRow of bookingRows) {
    const id = String(bRow.id ?? "");
    if (id) {
      bookingFeeById.set(id, Number(bRow.platform_fee_ron ?? 0) || 0);
    }
  }

  // 6. Calcul KPI financiari reali (GMV, comision real din `platform_fee_ron`, escrow blocat)
  let totalCommissionRon = 0;
  let totalGmvRon = 0;
  let escrowHeldRon = 0;
  const paymentByBookingId = new Map<
    string,
    {
      payment_status: PaymentStatus;
      deposit_status: DepositStatus;
      deposit_amount_ron: number;
      captured_deposit_ron: number;
    }
  >();

  for (const row of paymentRows) {
    const bookingId = String(row.booking_id ?? "");
    const paymentStatus = String(
      row.payment_status ?? "unpaid"
    ) as PaymentStatus;
    const depositStatus = String(row.deposit_status ?? "none") as DepositStatus;
    const depositAmountRon = Number(row.deposit_amount_ron ?? 0) || 0;
    const capturedDepositRon = Number(row.captured_deposit_ron ?? 0) || 0;

    if (bookingId) {
      paymentByBookingId.set(bookingId, {
        payment_status: paymentStatus,
        deposit_status: depositStatus,
        deposit_amount_ron: depositAmountRon,
        captured_deposit_ron: capturedDepositRon,
      });
    }

    if (
      paymentStatus === "paid" ||
      paymentStatus === "released" ||
      paymentStatus === "disputed"
    ) {
      const realFee =
        row.platform_fee_ron !== null && row.platform_fee_ron !== undefined
          ? Number(row.platform_fee_ron) || 0
          : bookingFeeById.get(bookingId) ?? 0;
      totalCommissionRon += realFee;
      totalGmvRon += Number(row.rental_amount_ron ?? 0) || 0;
    }

    if (
      paymentStatus === "paid" ||
      paymentStatus === "authorized" ||
      paymentStatus === "disputed"
    ) {
      escrowHeldRon += Number(row.rental_amount_ron ?? 0) || 0;
    }

    if (depositStatus === "held") {
      escrowHeldRon += depositAmountRon;
    }
  }

  // Dacă există rezervări confirmate/finalizate fără înregistrare în `payments`
  // (ex. înregistrări istorice / fără Stripe), adăugăm comisionul real din `bookings.platform_fee_ron`
  for (const bRow of bookingRows) {
    const bookingId = String(bRow.id ?? "");
    const status = String(bRow.status ?? "pending") as BookingStatus;
    if (
      bookingId &&
      !paymentByBookingId.has(bookingId) &&
      (status === "confirmed" || status === "completed")
    ) {
      totalCommissionRon += Number(bRow.platform_fee_ron ?? 0) || 0;
    }
  }

  // 7. Normalizare toate rezervările cu nume participanți, obiect, rată comision și status plată
  const allBookings: AdminBookingRow[] = bookingRows.map((row) => {
    const id = String(row.id);
    const listingId = String(row.listing_id);
    const renterId = String(row.renter_id);
    const ownerId = String(row.owner_id);
    const listing = listingById.get(listingId);
    const renter = profileById.get(renterId);
    const owner = profileById.get(ownerId);
    const payment = paymentByBookingId.get(id);

    return {
      id,
      booking_code: String(row.booking_code ?? ""),
      listing_id: listingId,
      listing_title: listing?.title || "Obiect șters / indisponibil",
      listing_code: listing?.catalog_code || "—",
      renter_name: renter?.display_name || "Chiriaș necunoscut",
      owner_name: owner?.display_name || "Proprietar necunoscut",
      start_date: String(row.start_date),
      end_date: String(row.end_date),
      total_days: Number(row.total_days ?? 1) || 1,
      total_price_ron: Number(row.total_price_ron ?? 0) || 0,
      platform_fee_ron: Number(row.platform_fee_ron ?? 0) || 0,
      commission_rate_pct: parseOptionalNumber(row.commission_rate_pct),
      status: String(row.status ?? "pending") as BookingStatus,
      payment_status: payment?.payment_status ?? null,
      deposit_status: payment?.deposit_status ?? null,
      captured_deposit_ron: payment?.captured_deposit_ron ?? 0,
      created_at: String(row.created_at),
    };
  });

  // 8. Normalizare facturi
  const invoices: InvoiceRecord[] =
    !invoicesRes.error && Array.isArray(invoicesRes.data)
      ? invoicesRes.data.map((row) => ({
          id: String(row.id),
          invoice_number: String(row.invoice_number ?? ""),
          booking_id: String(row.booking_id),
          payment_id: row.payment_id ? String(row.payment_id) : null,
          owner_id: String(row.owner_id),
          renter_id: String(row.renter_id),
          issuer_name: String(row.issuer_name ?? ""),
          issuer_cui: String(row.issuer_cui ?? ""),
          client_name: String(row.client_name ?? ""),
          client_cui: row.client_cui ? String(row.client_cui) : null,
          client_address: row.client_address ? String(row.client_address) : null,
          subtotal_ron: Number(row.subtotal_ron ?? 0) || 0,
          vat_rate: Number(row.vat_rate ?? 19) || 0,
          vat_amount_ron: Number(row.vat_amount_ron ?? 0) || 0,
          total_ron: Number(row.total_ron ?? 0) || 0,
          currency: String(row.currency ?? "RON"),
          provider: String(row.provider ?? "internal") as InvoiceProvider,
          external_invoice_id: row.external_invoice_id
            ? String(row.external_invoice_id)
            : null,
          efactura_status: String(
            row.efactura_status ?? "pending_anaf"
          ) as EFacturaStatus,
          issued_at: String(row.issued_at),
          created_at: String(row.created_at),
        }))
      : [];

  // 9. Normalizare dispute + extragere `booking_code`, `deposit_amount_ron` & metadate rezoluție
  const disputes: AdminDisputeRow[] = disputeRows.map((row) => {
    const rawBookings = row.bookings as
      | { booking_code?: unknown }
      | { booking_code?: unknown }[]
      | null
      | undefined;
    const bookingJoin = Array.isArray(rawBookings) ? rawBookings[0] : rawBookings;
    const bookingId = String(row.booking_id);
    const payment = paymentByBookingId.get(bookingId);

    return {
      id: String(row.id),
      booking_id: bookingId,
      opened_by: String(row.opened_by),
      reason: String(row.reason) as DisputeReason,
      description: String(row.description ?? ""),
      claimed_amount_ron: Number(row.claimed_amount_ron ?? 0) || 0,
      status: String(row.status) as DisputeStatus,
      resolved_amount_ron: parseOptionalNumber(row.resolved_amount_ron),
      resolution_notes: row.resolution_notes
        ? String(row.resolution_notes)
        : null,
      resolved_by: row.resolved_by ? String(row.resolved_by) : null,
      resolved_at: row.resolved_at ? String(row.resolved_at) : null,
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      booking_code: bookingJoin?.booking_code
        ? String(bookingJoin.booking_code)
        : undefined,
      deposit_amount_ron: payment?.deposit_amount_ron ?? 0,
    };
  });

  // 10. Normalizare raportări anunțuri
  const reports: ListingReportRecord[] =
    !reportsRes.error && Array.isArray(reportsRes.data)
      ? reportsRes.data.map((row) => {
          const listingJoin = Array.isArray(row.listings)
            ? row.listings[0]
            : row.listings;
          return {
            id: String(row.id),
            listing_id: String(row.listing_id),
            reporter_id: String(row.reporter_id),
            reason: String(row.reason ?? ""),
            details: row.details ? String(row.details) : null,
            status: String(row.status ?? "open") as ListingReportStatus,
            created_at: String(row.created_at),
            listing_title: listingJoin?.title
              ? String(listingJoin.title)
              : undefined,
            listing_catalog_code: listingJoin?.catalog_code
              ? String(listingJoin.catalog_code)
              : undefined,
            listing_status: listingJoin?.status
              ? (String(listingJoin.status) as ListingStatus)
              : undefined,
          };
        })
      : [];

  // 11. Normalizare jurnal de audit administrativ + rezolvare `admin_name`
  const auditLogs: AdminAuditLog[] =
    !auditLogsRes.error && Array.isArray(auditLogsRes.data)
      ? auditLogsRes.data.map((row) => {
          const adminId = String(row.admin_id);
          const adminProfile = profileById.get(adminId);
          return {
            id: String(row.id),
            admin_id: adminId,
            admin_name: adminProfile?.display_name ?? null,
            action: String(row.action ?? ""),
            target_type: String(row.target_type ?? ""),
            target_id: String(row.target_id ?? ""),
            details:
              row.details &&
              typeof row.details === "object" &&
              !Array.isArray(row.details)
                ? (row.details as Record<string, unknown>)
                : {},
            created_at: String(row.created_at),
          };
        })
      : [];

  // 12. Calcul KPI-uri agregate & distribuții
  const totalUsers = users.length;
  const personalUsers = users.filter(
    (u) => u.account_type === "individual"
  ).length;
  const businessUsers = users.filter((u) => u.account_type === "company").length;
  const verifiedPhones = users.filter((u) => u.phone_verified).length;
  const verifiedBusinesses = users.filter(
    (u) => u.account_type === "company" && u.kyb_verified
  ).length;

  const totalListings = allListings.length;
  const activeListings = allListings.filter(
    (l) => l.status === "available"
  ).length;
  const pausedListings = allListings.filter(
    (l) => l.status === "unavailable"
  ).length;
  const archivedListings = allListings.filter(
    (l) => l.status === "archived"
  ).length;

  const totalBookings = allBookings.length;
  const completedBookings = allBookings.filter(
    (b) => b.status === "completed"
  ).length;
  const confirmedBookings = allBookings.filter(
    (b) => b.status === "confirmed"
  ).length;
  const activeBookings = allBookings.filter(
    (b) => b.status === "pending" || b.status === "confirmed"
  ).length;
  const conversionRatePercent =
    totalBookings > 0
      ? Math.round(((confirmedBookings + completedBookings) / totalBookings) * 1000) /
        10
      : 0;

  const totalBookingsValueRon = allBookings.reduce(
    (sum, b) => sum + b.total_price_ron,
    0
  );
  const averageBookingValueRon =
    totalBookings > 0 ? roundRon(totalBookingsValueRon / totalBookings) : 0;

  // Media ponderată a rating-ului pe platformă (după numărul de recenzii)
  let weightedRatingSum = 0;
  let totalRatingCount = 0;
  for (const listing of allListings) {
    if (listing.rating_avg !== null && listing.rating_count > 0) {
      weightedRatingSum += listing.rating_avg * listing.rating_count;
      totalRatingCount += listing.rating_count;
    }
  }
  const avgPlatformRating =
    totalRatingCount > 0 ? roundRon(weightedRatingSum / totalRatingCount) : null;

  const openDisputes = disputes.filter(
    (d) => d.status === "open" || d.status === "under_review"
  ).length;
  const openReports = reports.filter((r) => r.status === "open").length;

  const categoryBreakdown = buildBreakdown(allListings.map((l) => l.category));
  const cityBreakdown = buildBreakdown(allListings.map((l) => l.city));
  const bookingStatusBreakdown = buildBreakdown(
    allBookings.map((b) => b.status)
  );

  return {
    authorized: true,
    currentUserId: ctx.userId,
    ...(migrationMissing ? { migrationMissing: true } : {}),
    ...(taxonomyMigrationMissing ? { taxonomyMigrationMissing: true } : {}),
    migration011Missing,
    platformSettings,
    kpis: {
      totalUsers,
      personalUsers,
      businessUsers,
      verifiedPhones,
      verifiedBusinesses,
      totalListings,
      activeListings,
      pausedListings,
      archivedListings,
      totalBookings,
      completedBookings,
      activeBookings,
      conversionRatePercent,
      openDisputes,
      openReports,
      totalCommissionRon: roundRon(totalCommissionRon),
      totalGmvRon: roundRon(totalGmvRon),
      escrowHeldRon: roundRon(escrowHeldRon),
      averageBookingValueRon,
      totalInvoices: invoices.length,
      avgPlatformRating,
    },
    users,
    allListings,
    allBookings,
    invoices,
    categoryBreakdown,
    cityBreakdown,
    bookingStatusBreakdown,
    disputes,
    companies,
    reports,
    auditLogs,
    categories,
    cities,
  };
}

/**
 * 3. Permite oricărui utilizator autentificat să raporteze un anunț suspect
 *    (inserat în `public.listing_reports`, cu RLS `auth.uid() = reporter_id`).
 */
export async function reportListingAction(
  listingId: string,
  reason: string,
  details?: string
): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(listingId)) {
    return errorResponse("Identificatorul anunțului este invalid.");
  }

  const cleanReason = reason.trim();
  if (cleanReason.length < 3 || cleanReason.length > 120) {
    return errorResponse(
      "Motivul raportării trebuie să aibă între 3 și 120 de caractere."
    );
  }

  const cleanDetails = details ? details.trim() : "";
  if (cleanDetails.length > 1000) {
    return errorResponse(
      "Detaliile suplimentare nu pot depăși 1000 de caractere."
    );
  }

  const supabase = await createClient();
  if (!supabase) {
    return errorResponse("Supabase nu este configurat în acest mediu.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return errorResponse(
      "Trebuie să fii autentificat pentru a raporta un anunț."
    );
  }

  const writeGuard = await assertAccountActiveForWrite(user.id);
  if (!writeGuard.allowed) {
    return errorResponse(
      writeGuard.error ??
        "Contul tău este suspendat și nu poate trimite raportări."
    );
  }

  const rl = checkRateLimit(`listing:report:${user.id}`, 5, 10 * 60_000);
  if (!rl.allowed) {
    return errorResponse(
      `Ai trimis prea multe raportări într-un timp scurt. Așteaptă ${rl.retryAfterSeconds} secunde.`
    );
  }

  // Verificăm că anunțul există și că utilizatorul nu își raportează propriul anunț
  const { data: listing, error: listingError } = await supabase
    .from("listings")
    .select("id, owner_id")
    .eq("id", listingId)
    .maybeSingle();

  if (listingError || !listing) {
    return errorResponse("Anunțul selectat nu a fost găsit.");
  }

  if (listing.owner_id === user.id) {
    return errorResponse("Nu poți raporta propriul tău anunț.");
  }

  const { error: insertError } = await supabase.from("listing_reports").insert({
    listing_id: listingId,
    reporter_id: user.id,
    reason: cleanReason,
    details: cleanDetails || null,
    status: "open",
  });

  if (insertError) {
    if (isMissingMigration008Error(insertError)) {
      return errorResponse(MIGRATION_008_MISSING_MESSAGE);
    }
    return errorResponse(
      "Nu am putut înregistra raportarea anunțului. Încearcă din nou."
    );
  }

  revalidatePath("/admin");

  return successResponse(
    "Raportarea a fost trimisă către echipa de moderare RentA.",
    null
  );
}

/**
 * 4. Moderează statusul unui anunț (`available` | `unavailable` | `archived`)
 *    și închide raportarea asociată (dacă există), opțional notificând proprietarul,
 *    scriind atomic în jurnalul de audit.
 *
 * Compatibilitate 100% cu apelurile existente: al 5-lea parametru `notifyOwner`
 * este opțional (implicit `true`), cu fallback automat la semnătura veche cu 4
 * parametri dacă Migrația 011 nu a fost rulată încă.
 */
export async function adminModerateListingAction(
  listingId: string,
  newStatus: ListingStatus,
  reportId?: string,
  notes?: string,
  notifyOwner = true
): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(listingId)) {
    return errorResponse("Identificatorul anunțului este invalid.");
  }

  if (!VALID_LISTING_STATUSES.has(newStatus)) {
    return errorResponse("Statusul ales pentru anunț nu este valid.");
  }

  if (reportId && !UUID_REGEX.test(reportId)) {
    return errorResponse("Identificatorul raportării este invalid.");
  }

  const cleanNotes = notes ? notes.trim() : "";
  if (cleanNotes.length > 1000) {
    return errorResponse("Notele de moderare nu pot depăși 1000 de caractere.");
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  let { error } = await ctx.supabase.rpc("admin_moderate_listing", {
    p_listing_id: listingId,
    p_new_status: newStatus,
    p_report_id: reportId ?? null,
    p_notes: cleanNotes || null,
    p_notify_owner: Boolean(notifyOwner),
  });

  // Fallback grațios la funcția din Migrația 008 (4 parametri) dacă 011 nu e aplicată încă
  if (error && isMissingRpcSignatureError(error)) {
    const legacyCall = await ctx.supabase.rpc("admin_moderate_listing", {
      p_listing_id: listingId,
      p_new_status: newStatus,
      p_report_id: reportId ?? null,
      p_notes: cleanNotes || null,
    });
    error = legacyCall.error;
  }

  if (error) {
    if (isMissingMigration008Error(error)) {
      return errorResponse(MIGRATION_008_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Eroare la moderarea anunțului în baza de date."
    );
  }

  revalidatePath("/admin");
  revalidatePath("/catalog");
  revalidatePath("/");
  revalidatePath(`/obiect/${listingId}`);
  revalidatePath(`/listings/${listingId}`);

  return successResponse(
    `Anunțul a fost actualizat la statusul „${newStatus}” și acțiunea a fost salvată în jurnalul de audit.`,
    null
  );
}

/**
 * 5. Aprobă sau revocă verificarea KYB pentru un cont de firmă (`account_type = 'company'`).
 */
export async function adminVerifyCompanyAction(
  userId: string,
  approve: boolean
): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(userId)) {
    return errorResponse("Identificatorul utilizatorului este invalid.");
  }

  if (typeof approve !== "boolean") {
    return errorResponse("Parametrul de aprobare KYB este invalid.");
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const { error } = await ctx.supabase.rpc("admin_verify_company", {
    p_user_id: userId,
    p_approve: approve,
  });

  if (error) {
    if (isMissingMigration008Error(error)) {
      return errorResponse(MIGRATION_008_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Eroare la actualizarea verificării KYB."
    );
  }

  revalidatePath("/admin");
  revalidatePath(`/admin/utilizatori/${userId}`);
  revalidatePath("/catalog");
  revalidatePath("/dashboard/profile");

  return successResponse(
    approve
      ? "Firma a fost marcată ca verificată KYB și decizia a fost înregistrată în audit log."
      : "Verificarea KYB a firmei a fost revocată și decizia a fost înregistrată în audit log.",
    null
  );
}

/**
 * 6. Soluționează o dispută comercială (`resolved_owner` | `resolved_renter` |
 *    `resolved_partial` | `closed`), actualizează starea escrow & garanția capturată
 *    în `public.payments` și consemnează în audit log.
 *
 * Compatibilitate 100% cu apelurile existente: al 4-lea parametru `capturedAmountRon`
 * este opțional (obligatoriu > 0 doar pentru `resolved_partial`).
 */
export async function adminResolveDisputeAction(
  disputeId: string,
  resolution:
    | "resolved_owner"
    | "resolved_renter"
    | "resolved_partial"
    | "closed",
  notes?: string,
  capturedAmountRon?: number | null
): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(disputeId)) {
    return errorResponse("Identificatorul disputei este invalid.");
  }

  if (!VALID_DISPUTE_RESOLUTIONS.has(resolution)) {
    return errorResponse("Rezoluția aleasă pentru dispută este invalidă.");
  }

  const cleanNotes = notes ? notes.trim() : "";
  if (cleanNotes.length > 1000) {
    return errorResponse("Notele de soluționare nu pot depăși 1000 de caractere.");
  }

  let cleanCapturedAmount: number | null = null;
  if (resolution === "resolved_partial") {
    const parsedAmount = parseOptionalNumber(capturedAmountRon);
    if (parsedAmount === null || parsedAmount <= 0) {
      return errorResponse(
        "Pentru soluționarea parțială trebuie să specifici o sumă reținută din garanție mai mare decât 0 RON."
      );
    }
    cleanCapturedAmount = roundRon(parsedAmount);
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  let { error } = await ctx.supabase.rpc("admin_resolve_dispute", {
    p_dispute_id: disputeId,
    p_resolution: resolution,
    p_notes: cleanNotes || null,
    p_captured_amount_ron: cleanCapturedAmount,
  });

  // Fallback grațios la funcția cu 3 parametri din Migrația 008 dacă 011 nu e aplicată
  if (error && isMissingRpcSignatureError(error)) {
    if (resolution === "resolved_partial") {
      return errorResponse(MIGRATION_011_MISSING_MESSAGE);
    }
    const legacyCall = await ctx.supabase.rpc("admin_resolve_dispute", {
      p_dispute_id: disputeId,
      p_resolution: resolution,
      p_notes: cleanNotes || null,
    });
    error = legacyCall.error;
  }

  if (error) {
    if (isMissingMigration008Error(error)) {
      return errorResponse(MIGRATION_008_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Eroare la soluționarea disputei în baza de date."
    );
  }

  revalidatePath("/admin");
  revalidatePath("/dashboard/bookings");
  revalidatePath("/profil/rezervari");

  return successResponse(
    resolution === "resolved_partial"
      ? `Disputa a fost soluționată parțial (${cleanCapturedAmount?.toFixed(2)} RON reținuți din garanție) și decizia a fost salvată în audit log.`
      : "Disputa a fost soluționată, starea escrow a fost actualizată și decizia a fost salvată în audit log.",
    null
  );
}

/**
 * 7. Modifică rolul unui utilizator (`user` | `moderator` | `admin`) prin RPC
 *    privilegiat `admin_set_user_role` (cu protecție anti auto-retrogradare,
 *    protecția ultimului admin activ și audit log).
 */
export async function adminSetUserRoleAction(
  targetUserId: string,
  newRole: UserRole
): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(targetUserId)) {
    return errorResponse("Identificatorul utilizatorului este invalid.");
  }

  if (!VALID_USER_ROLES.has(newRole)) {
    return errorResponse("Rolul selectat nu este valid.");
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  if (targetUserId === ctx.userId && newRole !== "admin") {
    return errorResponse("Nu îți poți revoca propriul rol de admin.");
  }

  const { error } = await ctx.supabase.rpc("admin_set_user_role", {
    p_target_user_id: targetUserId,
    p_new_role: newRole,
  });

  if (error) {
    if (isMissingMigration009Error(error)) {
      return errorResponse(MIGRATION_009_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Eroare la actualizarea rolului utilizatorului."
    );
  }

  revalidatePath("/admin");
  revalidatePath(`/admin/utilizatori/${targetUserId}`);

  return successResponse(
    `Rolul utilizatorului a fost actualizat la „${newRole}” și acțiunea a fost consemnată în audit log.`,
    null
  );
}

/**
 * 8. Forțează statusul unei rezervări (`pending` | `confirmed` | `completed` |
 *    `cancelled` | `rejected`) prin RPC privilegiat `admin_force_booking_status`,
 *    cu opțiune de rambursare automată a plății și eliberare garanție (`refundPayment`).
 *
 * Compatibilitate 100% cu apelurile existente: al 4-lea parametru `refundPayment`
 * este opțional (implicit `false`).
 */
export async function adminForceBookingStatusAction(
  bookingId: string,
  newStatus: BookingStatus,
  notes?: string,
  refundPayment = false
): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(bookingId)) {
    return errorResponse("Identificatorul rezervării este invalid.");
  }

  if (!VALID_BOOKING_STATUSES.has(newStatus)) {
    return errorResponse("Statusul selectat pentru rezervare este invalid.");
  }

  const cleanNotes = notes ? notes.trim() : "";
  if (cleanNotes.length > 1000) {
    return errorResponse(
      "Notele administrative nu pot depăși 1000 de caractere."
    );
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const shouldRefund = Boolean(refundPayment);

  let { error } = await ctx.supabase.rpc("admin_force_booking_status", {
    p_booking_id: bookingId,
    p_new_status: newStatus,
    p_notes: cleanNotes || null,
    p_refund_payment: shouldRefund,
  });

  // Fallback la funcția cu 3 parametri din Migrația 009 dacă 011 nu a fost rulată
  if (error && isMissingRpcSignatureError(error)) {
    if (shouldRefund) {
      return errorResponse(MIGRATION_011_MISSING_MESSAGE);
    }
    const legacyCall = await ctx.supabase.rpc("admin_force_booking_status", {
      p_booking_id: bookingId,
      p_new_status: newStatus,
      p_notes: cleanNotes || null,
    });
    error = legacyCall.error;
  }

  if (error) {
    if (isMissingMigration009Error(error)) {
      return errorResponse(MIGRATION_009_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Eroare la actualizarea forțată a statusului rezervării."
    );
  }

  revalidatePath("/admin");
  revalidatePath("/dashboard/bookings");
  revalidatePath("/profil/rezervari");

  return successResponse(
    shouldRefund
      ? `Statusul rezervării a fost actualizat la „${newStatus}”, plata a fost marcată ca rambursată și acțiunea a fost salvată în audit log.`
      : `Statusul rezervării a fost actualizat la „${newStatus}” și acțiunea a fost salvată în audit log.`,
    null
  );
}

/**
 * 9. Trimite o notificare de sistem (`type = 'system'`) către un utilizator
 *    prin RPC privilegiat `admin_send_system_notification` și jurnalizează în audit log.
 */
export async function adminSendSystemNotificationAction(
  targetUserId: string,
  title: string,
  body: string,
  actionUrl?: string
): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(targetUserId)) {
    return errorResponse("Identificatorul utilizatorului destinatar este invalid.");
  }

  const cleanTitle = title.trim();
  if (cleanTitle.length < 2 || cleanTitle.length > 160) {
    return errorResponse(
      "Titlul notificării trebuie să aibă între 2 și 160 de caractere."
    );
  }

  const cleanBody = body.trim();
  if (cleanBody.length < 2 || cleanBody.length > 2000) {
    return errorResponse(
      "Mesajul notificării trebuie să aibă între 2 și 2000 de caractere."
    );
  }

  const cleanActionUrl = actionUrl ? actionUrl.trim() : "";
  if (cleanActionUrl.length > 500) {
    return errorResponse("Link-ul de acțiune nu poate depăși 500 de caractere.");
  }
  const safeActionUrl = cleanActionUrl
    ? sanitizeSafeHref(cleanActionUrl, { allowExternal: true, allowHttp: false })
    : null;
  if (cleanActionUrl && !safeActionUrl) {
    return errorResponse(
      "Link-ul de acțiune trebuie să fie o cale internă (ex. /rezervarile-mele) sau un URL https:// valid."
    );
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const { error } = await ctx.supabase.rpc("admin_send_system_notification", {
    p_target_user_id: targetUserId,
    p_title: cleanTitle,
    p_body: cleanBody,
    p_action_url: safeActionUrl,
  });

  if (error) {
    if (isMissingMigration009Error(error)) {
      return errorResponse(MIGRATION_009_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Eroare la trimiterea notificării de sistem."
    );
  }

  revalidatePath("/admin");
  revalidatePath(`/admin/utilizatori/${targetUserId}`);
  revalidatePath("/dashboard");

  return successResponse(
    "Notificarea de sistem a fost trimisă utilizatorului și înregistrată în audit log.",
    null
  );
}

/**
 * Construiește un DTO gol de tip `AdminUserInspectionData` (echivalent cu un
 * `Optional.empty()` / Null-Object Pattern în Java) atunci când apelantul nu
 * are rol de administrator sau când `targetUserId` nu este valid.
 */
function buildEmptyAdminUserInspectionData(
  authorized: boolean,
  adminUserId: string | null
): AdminUserInspectionData {
  return {
    authorized,
    adminUserId,
    migration011Missing: false,
    isCurrentlyBanned: false,
    user: null,
    payoutAccount: null,
    stats: {
      totalListings: 0,
      activeListings: 0,
      pausedListings: 0,
      archivedListings: 0,
      bookingsAsOwnerCount: 0,
      bookingsAsRenterCount: 0,
      completedBookingsCount: 0,
      totalEarnedAsOwnerRon: 0,
      totalSpentAsRenterRon: 0,
      invoicesCount: 0,
    },
    listings: [],
    bookingsAsOwner: [],
    bookingsAsRenter: [],
    payments: [],
    disputes: [],
    reviews: {
      received: [],
      written: [],
    },
    invoices: [],
    auditLogs: [],
  };
}

/**
 * 10. Admin 360° Account Inspector (`/admin/utilizatori/[id]`):
 *     Încarcă imaginea completă 360° a unui utilizator: profil public + date
 *     private PII & stare suspendare/ban + note interne din `profile_private`,
 *     cont de payout (`payout_accounts`), inventar complet de anunțuri,
 *     rezervări ca proprietar și ca chiriaș, plăți (`payments`), dispute,
 *     recenzii primite & scrise (`reviews`), facturi și jurnal de audit.
 *
 * Analogie C / Java:
 * - În Spring Boot, această funcție este un serviciu `@Transactional(readOnly = true)`
 *   protejat cu `@PreAuthorize("hasRole('ADMIN')")` care agregă printr-un
 *   `CompletableFuture.allOf(...)` (`Promise.all`) datele din toate tabelele
 *   operaționale într-un singur DTO complet (`AdminUserInspectionData`).
 */
export async function getAdminUserInspectionDataAction(
  targetUserId: string
): Promise<AdminUserInspectionData> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return buildEmptyAdminUserInspectionData(false, ctx.userId);
  }

  const cleanTargetId = (targetUserId ?? "").trim();
  if (!UUID_REGEX.test(cleanTargetId)) {
    return buildEmptyAdminUserInspectionData(true, ctx.userId);
  }

  const supabase = ctx.supabase;
  let migration011Missing = false;

  // Faza 1: interogări principale în paralel
  const [
    profileRes,
    privateRes,
    payoutAccountRes,
    listingsRes,
    bookingsRes,
    paymentsRes,
    invoicesRes,
    reviewsRes,
    auditLogsRes,
    platformSettingsProbeRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, display_name, account_type, city, bio, avatar_url, phone_verified, kyb_verified, rating_avg, rating_count, created_at, updated_at, company_name, company_address, kyb_verified_at"
      )
      .eq("id", cleanTargetId)
      .maybeSingle(),
    supabase
      .from("profile_private")
      .select(
        "phone, company_cui, phone_verified, role, is_banned, banned_reason, banned_at, banned_until, admin_notes"
      )
      .eq("id", cleanTargetId)
      .maybeSingle(),
    supabase
      .from("payout_accounts")
      .select(
        "id, user_id, stripe_account_id, mode, onboarding_status, charges_enabled, payouts_enabled, details_submitted, iban_last4, created_at, updated_at"
      )
      .eq("user_id", cleanTargetId)
      .maybeSingle(),
    supabase
      .from("listings")
      .select(
        "id, catalog_code, owner_id, title, description, category, price_per_day, price_per_hour, deposit_ron, min_rental_days, cancellation_policy, rating_avg, rating_count, city, status, is_featured, featured_until, created_at, updated_at, images:listing_images(*)"
      )
      .eq("owner_id", cleanTargetId)
      .order("created_at", { ascending: false }),
    supabase
      .from("bookings")
      .select(
        "id, booking_code, listing_id, renter_id, owner_id, start_date, end_date, total_days, total_price_ron, platform_fee_ron, commission_rate_pct, status, created_at, listings(id, catalog_code, title)"
      )
      .or(`owner_id.eq.${cleanTargetId},renter_id.eq.${cleanTargetId}`)
      .order("created_at", { ascending: false }),
    supabase
      .from("payments")
      .select(
        "id, booking_id, renter_id, owner_id, mode, currency, rental_amount_ron, platform_fee_ron, owner_payout_ron, deposit_amount_ron, captured_deposit_ron, total_charged_ron, stripe_checkout_session_id, stripe_payment_intent_id, stripe_deposit_intent_id, payment_status, deposit_status, paid_at, released_at, created_at, updated_at"
      )
      .or(`owner_id.eq.${cleanTargetId},renter_id.eq.${cleanTargetId}`)
      .order("created_at", { ascending: false }),
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, booking_id, payment_id, owner_id, renter_id, issuer_name, issuer_cui, client_name, client_cui, client_address, subtotal_ron, vat_rate, vat_amount_ron, total_ron, currency, provider, external_invoice_id, efactura_status, issued_at, created_at"
      )
      .or(`owner_id.eq.${cleanTargetId},renter_id.eq.${cleanTargetId}`)
      .order("issued_at", { ascending: false }),
    supabase
      .from("reviews")
      .select(
        "id, booking_id, author_id, target_user_id, listing_id, rating, comment, created_at"
      )
      .or(`target_user_id.eq.${cleanTargetId},author_id.eq.${cleanTargetId}`)
      .order("created_at", { ascending: false }),
    supabase
      .from("admin_audit_logs")
      .select("id, admin_id, action, target_type, target_id, details, created_at")
      .eq("target_id", cleanTargetId)
      .order("created_at", { ascending: false })
      .limit(25),
    supabase.from("platform_settings").select("id").eq("id", true).maybeSingle(),
  ]);

  if (profileRes.error || !profileRes.data) {
    return buildEmptyAdminUserInspectionData(true, ctx.userId);
  }

  if (
    platformSettingsProbeRes.error &&
    isMissingMigration011Error(platformSettingsProbeRes.error)
  ) {
    migration011Missing = true;
  }

  // Fallback-uri grațioase pentru coloanele din Migrația 011
  let privRow: Record<string, unknown> | null =
    !privateRes.error && privateRes.data
      ? (privateRes.data as Record<string, unknown>)
      : null;

  if (privateRes.error && isMissingColumnError(privateRes.error)) {
    migration011Missing = true;
    const legacyPrivRes = await supabase
      .from("profile_private")
      .select("phone, company_cui, phone_verified, role")
      .eq("id", cleanTargetId)
      .maybeSingle();
    if (!legacyPrivRes.error && legacyPrivRes.data) {
      privRow = legacyPrivRes.data as Record<string, unknown>;
    }
  }

  let listingRows: Record<string, unknown>[] =
    !listingsRes.error && Array.isArray(listingsRes.data)
      ? (listingsRes.data as Record<string, unknown>[])
      : [];

  if (listingsRes.error && isMissingColumnError(listingsRes.error)) {
    migration011Missing = true;
    const legacyListingsRes = await supabase
      .from("listings")
      .select(
        "id, catalog_code, owner_id, title, description, category, price_per_day, price_per_hour, deposit_ron, min_rental_days, cancellation_policy, rating_avg, rating_count, city, status, created_at, updated_at, images:listing_images(*)"
      )
      .eq("owner_id", cleanTargetId)
      .order("created_at", { ascending: false });
    if (!legacyListingsRes.error && Array.isArray(legacyListingsRes.data)) {
      listingRows = legacyListingsRes.data as Record<string, unknown>[];
    }
  }

  let rawBookings: Record<string, unknown>[] =
    !bookingsRes.error && Array.isArray(bookingsRes.data)
      ? (bookingsRes.data as Record<string, unknown>[])
      : [];

  if (bookingsRes.error && isMissingColumnError(bookingsRes.error)) {
    migration011Missing = true;
    const legacyBookingsRes = await supabase
      .from("bookings")
      .select(
        "id, booking_code, listing_id, renter_id, owner_id, start_date, end_date, total_days, total_price_ron, platform_fee_ron, status, created_at, listings(id, catalog_code, title)"
      )
      .or(`owner_id.eq.${cleanTargetId},renter_id.eq.${cleanTargetId}`)
      .order("created_at", { ascending: false });
    if (!legacyBookingsRes.error && Array.isArray(legacyBookingsRes.data)) {
      rawBookings = legacyBookingsRes.data as Record<string, unknown>[];
    }
  }

  let rawPayments: Record<string, unknown>[] =
    !paymentsRes.error && Array.isArray(paymentsRes.data)
      ? (paymentsRes.data as Record<string, unknown>[])
      : [];

  if (paymentsRes.error && isMissingColumnError(paymentsRes.error)) {
    migration011Missing = true;
    const legacyPaymentsRes = await supabase
      .from("payments")
      .select(
        "id, booking_id, renter_id, owner_id, mode, currency, rental_amount_ron, platform_fee_ron, owner_payout_ron, deposit_amount_ron, total_charged_ron, stripe_checkout_session_id, stripe_payment_intent_id, stripe_deposit_intent_id, payment_status, deposit_status, paid_at, released_at, created_at, updated_at"
      )
      .or(`owner_id.eq.${cleanTargetId},renter_id.eq.${cleanTargetId}`)
      .order("created_at", { ascending: false });
    if (!legacyPaymentsRes.error && Array.isArray(legacyPaymentsRes.data)) {
      rawPayments = legacyPaymentsRes.data as Record<string, unknown>[];
    }
  }

  const pRow = profileRes.data;
  const rawRole = String(privRow?.role ?? "user") as UserRole;
  const resolvedRole: UserRole = VALID_USER_ROLES.has(rawRole)
    ? rawRole
    : "user";
  const resolvedPhone = privRow?.phone ? String(privRow.phone) : null;
  const resolvedCompanyCui = privRow?.company_cui
    ? String(privRow.company_cui)
    : null;
  const resolvedPhoneVerified =
    Boolean(pRow.phone_verified) || Boolean(privRow?.phone_verified);

  const isBanned = Boolean(privRow?.is_banned ?? false);
  const bannedReason = privRow?.banned_reason
    ? String(privRow.banned_reason)
    : null;
  const bannedAt = privRow?.banned_at ? String(privRow.banned_at) : null;
  const bannedUntil = privRow?.banned_until
    ? String(privRow.banned_until)
    : null;
  const adminNotes = privRow?.admin_notes ? String(privRow.admin_notes) : null;
  const isCurrentlyBanned = isBanCurrentlyActive(isBanned, bannedUntil);

  const inspectedUser: NonNullable<AdminUserInspectionData["user"]> = {
    id: String(pRow.id),
    display_name: String(pRow.display_name ?? ""),
    account_type: String(pRow.account_type ?? "individual") as AccountType,
    city: String(pRow.city ?? ""),
    bio: pRow.bio ? String(pRow.bio) : null,
    avatar_url: pRow.avatar_url ? String(pRow.avatar_url) : null,
    phone_verified: resolvedPhoneVerified,
    kyb_verified: Boolean(pRow.kyb_verified),
    rating_avg: parseOptionalNumber(pRow.rating_avg),
    rating_count: Number(pRow.rating_count ?? 0) || 0,
    created_at: String(pRow.created_at),
    updated_at: String(pRow.updated_at),
    company_name: pRow.company_name ? String(pRow.company_name) : null,
    company_address: pRow.company_address ? String(pRow.company_address) : null,
    kyb_verified_at: pRow.kyb_verified_at ? String(pRow.kyb_verified_at) : null,
    role: resolvedRole,
    phone: resolvedPhone,
    company_cui: resolvedCompanyCui,
    is_banned: isBanned,
    banned_reason: bannedReason,
    banned_at: bannedAt,
    banned_until: bannedUntil,
    admin_notes: adminNotes,
    is_currently_banned: isCurrentlyBanned,
  };

  // Normalizare cont payout
  const payoutAccount =
    !payoutAccountRes.error && payoutAccountRes.data
      ? normalizePayoutAccountRow(
          payoutAccountRes.data as Record<string, unknown>
        )
      : null;

  // Normalizare anunțuri (`ListingWithDetails[]`)
  const ownerSummary: ListingWithDetails["owner"] = {
    id: inspectedUser.id,
    display_name: inspectedUser.display_name,
    account_type: inspectedUser.account_type,
    city: inspectedUser.city,
    bio: inspectedUser.bio,
    avatar_url: inspectedUser.avatar_url,
    phone_verified: inspectedUser.phone_verified,
    kyb_verified: inspectedUser.kyb_verified,
    rating_avg: inspectedUser.rating_avg,
    rating_count: inspectedUser.rating_count,
    company_cui: inspectedUser.company_cui,
    phone: inspectedUser.phone,
  };

  const listings: ListingWithDetails[] = listingRows.map((row) => {
    const rawImages = Array.isArray(row.images) ? row.images : [];
    const sortedImages: ListingImage[] = rawImages
      .map((img: Record<string, unknown>) => ({
        id: String(img.id ?? ""),
        listing_id: String(img.listing_id ?? row.id),
        storage_path: String(img.storage_path ?? ""),
        url: String(img.url ?? ""),
        display_order: Number(img.display_order ?? 0) || 0,
        created_at: String(img.created_at ?? row.created_at),
      }))
      .sort((a, b) => a.display_order - b.display_order);

    const ratingAvg = parseOptionalNumber(row.rating_avg);
    const ratingCount = Number(row.rating_count ?? 0) || 0;

    return {
      id: String(row.id),
      catalog_code: String(row.catalog_code ?? ""),
      owner_id: String(row.owner_id),
      title: String(row.title ?? ""),
      description: String(row.description ?? ""),
      category: String(row.category ?? "altele") as CategorySlug,
      price_per_day: Number(row.price_per_day ?? 0) || 0,
      price_per_hour: parseOptionalNumber(row.price_per_hour),
      deposit_ron: Number(row.deposit_ron ?? 0) || 0,
      min_rental_days: Number(row.min_rental_days ?? 1) || 1,
      cancellation_policy: String(
        row.cancellation_policy ?? "flexible"
      ) as CancellationPolicy,
      rating_avg: ratingAvg,
      rating_count: ratingCount,
      city: String(row.city ?? ""),
      status: String(row.status ?? "available") as ListingStatus,
      is_featured: Boolean(row.is_featured ?? false),
      featured_until: row.featured_until ? String(row.featured_until) : null,
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      owner: ownerSummary,
      images: sortedImages,
      average_rating: ratingAvg,
      reviews_count: ratingCount,
    };
  });

  const listingTitleById = new Map<
    string,
    { title: string; catalog_code: string }
  >();
  for (const item of listings) {
    listingTitleById.set(item.id, {
      title: item.title,
      catalog_code: item.catalog_code,
    });
  }

  // Normalizare plăți și indexare per `booking_id`
  const payments: PaymentRecord[] = rawPayments.map(normalizePaymentRow);
  const paymentByBookingId = new Map<string, PaymentRecord>();
  for (const pay of payments) {
    if (pay.booking_id) {
      paymentByBookingId.set(pay.booking_id, pay);
    }
  }

  // Colectăm toate ID-urile de rezervări și de profiluri asociate (parteneri, autori recenzii, admini)
  const bookingIds: string[] = [];
  const relatedUserIds = new Set<string>();

  for (const bRow of rawBookings) {
    const bId = String(bRow.id ?? "");
    if (bId) bookingIds.push(bId);
    const rId = String(bRow.renter_id ?? "");
    const oId = String(bRow.owner_id ?? "");
    if (rId && rId !== cleanTargetId) relatedUserIds.add(rId);
    if (oId && oId !== cleanTargetId) relatedUserIds.add(oId);
  }

  const rawReviews =
    !reviewsRes.error && Array.isArray(reviewsRes.data)
      ? (reviewsRes.data as Record<string, unknown>[])
      : [];

  for (const rRow of rawReviews) {
    const authorId = String(rRow.author_id ?? "");
    if (authorId && authorId !== cleanTargetId) relatedUserIds.add(authorId);
  }

  const rawAuditLogs =
    !auditLogsRes.error && Array.isArray(auditLogsRes.data)
      ? (auditLogsRes.data as Record<string, unknown>[])
      : [];

  for (const aRow of rawAuditLogs) {
    const adminId = String(aRow.admin_id ?? "");
    if (adminId && adminId !== cleanTargetId) relatedUserIds.add(adminId);
  }

  // Faza 2: interogăm în paralel disputele utilizatorului și profilurile participanților
  const disputeOrFilter =
    bookingIds.length > 0
      ? `opened_by.eq.${cleanTargetId},booking_id.in.(${bookingIds.join(",")})`
      : `opened_by.eq.${cleanTargetId}`;

  const [disputesRes, relatedProfilesRes] = await Promise.all([
    supabase
      .from("disputes")
      .select(
        "id, booking_id, opened_by, reason, description, claimed_amount_ron, status, resolved_amount_ron, resolution_notes, resolved_by, resolved_at, created_at, updated_at, bookings(booking_code)"
      )
      .or(disputeOrFilter)
      .order("created_at", { ascending: false }),
    relatedUserIds.size > 0
      ? supabase
          .from("profiles")
          .select("id, display_name, account_type, city, avatar_url")
          .in("id", Array.from(relatedUserIds))
      : Promise.resolve({ data: [], error: null }),
  ]);

  let rawDisputes: Record<string, unknown>[] =
    !disputesRes.error && Array.isArray(disputesRes.data)
      ? (disputesRes.data as Record<string, unknown>[])
      : [];

  if (disputesRes.error && isMissingColumnError(disputesRes.error)) {
    migration011Missing = true;
    const legacyDisputesRes = await supabase
      .from("disputes")
      .select(
        "id, booking_id, opened_by, reason, description, claimed_amount_ron, status, created_at, updated_at, bookings(booking_code)"
      )
      .or(disputeOrFilter)
      .order("created_at", { ascending: false });
    if (!legacyDisputesRes.error && Array.isArray(legacyDisputesRes.data)) {
      rawDisputes = legacyDisputesRes.data as Record<string, unknown>[];
    }
  }

  const relatedProfileById = new Map<
    string,
    Pick<Profile, "id" | "display_name" | "account_type" | "city" | "avatar_url">
  >();
  relatedProfileById.set(inspectedUser.id, {
    id: inspectedUser.id,
    display_name: inspectedUser.display_name,
    account_type: inspectedUser.account_type,
    city: inspectedUser.city,
    avatar_url: inspectedUser.avatar_url,
  });

  if (
    !relatedProfilesRes.error &&
    Array.isArray(relatedProfilesRes.data)
  ) {
    for (const partRow of relatedProfilesRes.data) {
      const id = String(partRow.id ?? "");
      if (!id) continue;
      relatedProfileById.set(id, {
        id,
        display_name: String(partRow.display_name ?? "Utilizator RentA"),
        account_type: String(partRow.account_type ?? "individual") as AccountType,
        city: String(partRow.city ?? ""),
        avatar_url: partRow.avatar_url ? String(partRow.avatar_url) : null,
      });
    }
  }

  const bookingsAsOwner: AdminBookingRow[] = [];
  const bookingsAsRenter: AdminBookingRow[] = [];

  for (const row of rawBookings) {
    const id = String(row.id);
    const listingId = String(row.listing_id);
    const renterId = String(row.renter_id);
    const ownerId = String(row.owner_id);

    const rawListingsJoin = row.listings as
      | { title?: unknown; catalog_code?: unknown }
      | { title?: unknown; catalog_code?: unknown }[]
      | null
      | undefined;
    const listingJoin = Array.isArray(rawListingsJoin)
      ? rawListingsJoin[0]
      : rawListingsJoin;
    const fallbackListing = listingTitleById.get(listingId);

    const listingTitle = listingJoin?.title
      ? String(listingJoin.title)
      : fallbackListing?.title || "Obiect șters / indisponibil";
    const listingCode = listingJoin?.catalog_code
      ? String(listingJoin.catalog_code)
      : fallbackListing?.catalog_code || "—";

    const payment = paymentByBookingId.get(id);

    const normalizedBooking: AdminBookingRow = {
      id,
      booking_code: String(row.booking_code ?? ""),
      listing_id: listingId,
      listing_title: listingTitle,
      listing_code: listingCode,
      renter_name:
        relatedProfileById.get(renterId)?.display_name || "Chiriaș necunoscut",
      owner_name:
        relatedProfileById.get(ownerId)?.display_name || "Proprietar necunoscut",
      start_date: String(row.start_date),
      end_date: String(row.end_date),
      total_days: Number(row.total_days ?? 1) || 1,
      total_price_ron: Number(row.total_price_ron ?? 0) || 0,
      platform_fee_ron: Number(row.platform_fee_ron ?? 0) || 0,
      commission_rate_pct: parseOptionalNumber(row.commission_rate_pct),
      status: String(row.status ?? "pending") as BookingStatus,
      payment_status: payment?.payment_status ?? null,
      deposit_status: payment?.deposit_status ?? null,
      captured_deposit_ron: payment?.captured_deposit_ron ?? 0,
      created_at: String(row.created_at),
    };

    if (ownerId === cleanTargetId) {
      bookingsAsOwner.push(normalizedBooking);
    }
    if (renterId === cleanTargetId) {
      bookingsAsRenter.push(normalizedBooking);
    }
  }

  // Normalizare dispute aferente utilizatorului
  const disputes: AdminDisputeRow[] = rawDisputes.map((row) => {
    const rawBookingsJoin = row.bookings as
      | { booking_code?: unknown }
      | { booking_code?: unknown }[]
      | null
      | undefined;
    const bookingJoin = Array.isArray(rawBookingsJoin)
      ? rawBookingsJoin[0]
      : rawBookingsJoin;
    const bookingId = String(row.booking_id);
    const payment = paymentByBookingId.get(bookingId);

    return {
      id: String(row.id),
      booking_id: bookingId,
      opened_by: String(row.opened_by),
      reason: String(row.reason) as DisputeReason,
      description: String(row.description ?? ""),
      claimed_amount_ron: Number(row.claimed_amount_ron ?? 0) || 0,
      status: String(row.status) as DisputeStatus,
      resolved_amount_ron: parseOptionalNumber(row.resolved_amount_ron),
      resolution_notes: row.resolution_notes
        ? String(row.resolution_notes)
        : null,
      resolved_by: row.resolved_by ? String(row.resolved_by) : null,
      resolved_at: row.resolved_at ? String(row.resolved_at) : null,
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      booking_code: bookingJoin?.booking_code
        ? String(bookingJoin.booking_code)
        : undefined,
      deposit_amount_ron: payment?.deposit_amount_ron ?? 0,
    };
  });

  // Normalizare recenzii (primite & scrise de utilizator)
  const reviewsReceived: Review[] = [];
  const reviewsWritten: Review[] = [];

  for (const rRow of rawReviews) {
    const authorId = String(rRow.author_id ?? "");
    const targetId = String(rRow.target_user_id ?? "");
    const normalizedReview: Review = {
      id: String(rRow.id),
      booking_id: String(rRow.booking_id),
      author_id: authorId,
      target_user_id: targetId,
      listing_id: String(rRow.listing_id),
      rating: Number(rRow.rating ?? 0) || 0,
      comment: rRow.comment ? String(rRow.comment) : null,
      created_at: String(rRow.created_at),
      author: relatedProfileById.get(authorId),
    };

    if (targetId === cleanTargetId) {
      reviewsReceived.push(normalizedReview);
    }
    if (authorId === cleanTargetId) {
      reviewsWritten.push(normalizedReview);
    }
  }

  // Normalizare facturi
  const invoices: InvoiceRecord[] =
    !invoicesRes.error && Array.isArray(invoicesRes.data)
      ? invoicesRes.data.map((row) => ({
          id: String(row.id),
          invoice_number: String(row.invoice_number ?? ""),
          booking_id: String(row.booking_id),
          payment_id: row.payment_id ? String(row.payment_id) : null,
          owner_id: String(row.owner_id),
          renter_id: String(row.renter_id),
          issuer_name: String(row.issuer_name ?? ""),
          issuer_cui: String(row.issuer_cui ?? ""),
          client_name: String(row.client_name ?? ""),
          client_cui: row.client_cui ? String(row.client_cui) : null,
          client_address: row.client_address
            ? String(row.client_address)
            : null,
          subtotal_ron: Number(row.subtotal_ron ?? 0) || 0,
          vat_rate: Number(row.vat_rate ?? 19) || 0,
          vat_amount_ron: Number(row.vat_amount_ron ?? 0) || 0,
          total_ron: Number(row.total_ron ?? 0) || 0,
          currency: String(row.currency ?? "RON"),
          provider: String(row.provider ?? "internal") as InvoiceProvider,
          external_invoice_id: row.external_invoice_id
            ? String(row.external_invoice_id)
            : null,
          efactura_status: String(
            row.efactura_status ?? "pending_anaf"
          ) as EFacturaStatus,
          issued_at: String(row.issued_at),
          created_at: String(row.created_at),
        }))
      : [];

  // Normalizare jurnal de audit pentru acest utilizator (cu `admin_name` rezolvat)
  const auditLogs: AdminAuditLog[] = rawAuditLogs.map((row) => {
    const adminId = String(row.admin_id ?? "");
    return {
      id: String(row.id),
      admin_id: adminId,
      admin_name: relatedProfileById.get(adminId)?.display_name ?? null,
      action: String(row.action ?? ""),
      target_type: String(row.target_type ?? ""),
      target_id: String(row.target_id ?? ""),
      details:
        row.details &&
        typeof row.details === "object" &&
        !Array.isArray(row.details)
          ? (row.details as Record<string, unknown>)
          : {},
      created_at: String(row.created_at),
    };
  });

  // Calcul statistici 360° ale contului
  const totalListings = listings.length;
  const activeListings = listings.filter(
    (l) => l.status === "available"
  ).length;
  const pausedListings = listings.filter(
    (l) => l.status === "unavailable"
  ).length;
  const archivedListings = listings.filter(
    (l) => l.status === "archived"
  ).length;

  const bookingsAsOwnerCount = bookingsAsOwner.length;
  const bookingsAsRenterCount = bookingsAsRenter.length;

  const completedBookingsCount =
    bookingsAsOwner.filter((b) => b.status === "completed").length +
    bookingsAsRenter.filter((b) => b.status === "completed").length;

  // Câștigul net real al proprietarului = `total_price_ron - platform_fee_ron`
  // (nu multiplicator 0.9 hardcodat, deoarece comisioanele sunt configurabile în Faza 18)
  const totalEarnedAsOwnerRon = roundRon(
    bookingsAsOwner
      .filter((b) => b.status === "confirmed" || b.status === "completed")
      .reduce(
        (sum, b) => sum + Math.max(0, b.total_price_ron - b.platform_fee_ron),
        0
      )
  );

  // Cheltuiala totală ca chiriaș = 100% din valoarea rezervărilor confirmate/finalizate
  const totalSpentAsRenterRon = roundRon(
    bookingsAsRenter
      .filter((b) => b.status === "confirmed" || b.status === "completed")
      .reduce((sum, b) => sum + b.total_price_ron, 0)
  );

  return {
    authorized: true,
    adminUserId: ctx.userId,
    migration011Missing,
    isCurrentlyBanned,
    user: inspectedUser,
    payoutAccount,
    stats: {
      totalListings,
      activeListings,
      pausedListings,
      archivedListings,
      bookingsAsOwnerCount,
      bookingsAsRenterCount,
      completedBookingsCount,
      totalEarnedAsOwnerRon,
      totalSpentAsRenterRon,
      invoicesCount: invoices.length,
    },
    listings,
    bookingsAsOwner,
    bookingsAsRenter,
    payments,
    disputes,
    reviews: {
      received: reviewsReceived,
      written: reviewsWritten,
    },
    invoices,
    auditLogs,
  };
}

/**
 * ============================================================================
 * TAXONOMIE DINAMICĂ ADMIN (`v1.5.0` & Faza 18) — Categorii & Orașe
 * ============================================================================
 */

export interface AdminCategoryUpsertInput {
  id?: string | null;
  slug: string;
  label: string;
  description: string;
  icon_key: string;
  sort_order: number;
  is_active: boolean;
  /** Override opțional de comision (%) pentru categorie (`null` => comision implicit) */
  commission_rate_pct?: number | null;
}

/**
 * 11. Creează sau actualizează o categorie în `public.platform_categories`
 *     prin RPC-ul `admin_upsert_category` (suportă `commission_rate_pct` din
 *     Migrația 011, cu fallback automat la semnătura cu 7 parametri din Migrația 010).
 */
export async function adminSaveCategoryAction(
  input: AdminCategoryUpsertInput
): Promise<ActionResponse<{ id: string }>> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const cleanId =
    input.id && input.id.trim().length > 0 ? input.id.trim() : null;
  if (cleanId && !UUID_REGEX.test(cleanId)) {
    return errorResponse("Identificatorul categoriei este invalid.");
  }

  const cleanSlug = String(input.slug ?? "")
    .trim()
    .toLowerCase();
  if (
    cleanSlug.length < 2 ||
    cleanSlug.length > 60 ||
    !CATEGORY_SLUG_REGEX.test(cleanSlug)
  ) {
    return errorResponse(
      "Slug-ul categoriei trebuie să aibă 2-60 caractere (doar litere mici, cifre și cratime)."
    );
  }

  const cleanLabel = String(input.label ?? "").trim();
  if (cleanLabel.length < 2 || cleanLabel.length > 80) {
    return errorResponse(
      "Numele categoriei trebuie să aibă între 2 și 80 de caractere."
    );
  }

  const cleanDescription = String(input.description ?? "").trim();
  if (cleanDescription.length > 400) {
    return errorResponse(
      "Descrierea categoriei nu poate depăși 400 de caractere."
    );
  }

  const cleanIconKey = String(input.icon_key ?? "").trim() || "package";
  const sortOrder = Number.isFinite(Number(input.sort_order))
    ? Math.trunc(Number(input.sort_order))
    : 100;
  const isActive = Boolean(input.is_active);

  let cleanCommission: number | null = null;
  if (
    input.commission_rate_pct !== undefined &&
    input.commission_rate_pct !== null &&
    String(input.commission_rate_pct).trim() !== ""
  ) {
    const parsedCommission = Number(input.commission_rate_pct);
    if (
      !Number.isFinite(parsedCommission) ||
      parsedCommission < 0 ||
      parsedCommission > 50
    ) {
      return errorResponse(
        "Comisionul categoriei trebuie să fie între 0% și 50% (sau gol pentru comisionul implicit)."
      );
    }
    cleanCommission = roundRon(parsedCommission);
  }

  let usedLegacyFallback = false;
  let { data, error } = await ctx.supabase.rpc("admin_upsert_category", {
    p_id: cleanId,
    p_slug: cleanSlug,
    p_label: cleanLabel,
    p_description: cleanDescription,
    p_icon_key: cleanIconKey,
    p_sort_order: sortOrder,
    p_is_active: isActive,
    p_commission_rate_pct: cleanCommission,
  });

  // Fallback automat la funcția veche din Migrația 010 (7 parametri) fără `p_commission_rate_pct`
  if (error && isMissingRpcSignatureError(error)) {
    const legacyCall = await ctx.supabase.rpc("admin_upsert_category", {
      p_id: cleanId,
      p_slug: cleanSlug,
      p_label: cleanLabel,
      p_description: cleanDescription,
      p_icon_key: cleanIconKey,
      p_sort_order: sortOrder,
      p_is_active: isActive,
    });
    data = legacyCall.data;
    error = legacyCall.error;
    usedLegacyFallback = !error;
  }

  if (error) {
    if (isMissingMigration010Error(error)) {
      return errorResponse(MIGRATION_010_MISSING_MESSAGE);
    }
    if (error.code === "23505") {
      return errorResponse(
        `Există deja o categorie cu slug-ul "${cleanSlug}". Alege un slug unic.`
      );
    }
    return errorResponse(
      `Nu s-a putut salva categoria: ${error.message}`
    );
  }

  revalidatePath("/", "layout");
  revalidatePath("/admin");
  revalidatePath("/catalog");

  const baseMessage = cleanId
    ? `Categoria „${cleanLabel}” a fost actualizată.`
    : `Categoria „${cleanLabel}” a fost adăugată în platformă.`;

  const finalMessage =
    usedLegacyFallback && cleanCommission !== null
      ? `${baseMessage} (Notă: override-ul de comision pe categorie necesită rularea Migrației 011 în Supabase.)`
      : baseMessage;

  return successResponse(finalMessage, { id: String(data ?? cleanId ?? "") });
}

/**
 * Alias async compatibil Next.js `"use server"` pentru `adminSaveCategoryAction`.
 */
export async function adminUpsertCategoryAction(
  input: AdminCategoryUpsertInput
): Promise<ActionResponse<{ id: string }>> {
  return adminSaveCategoryAction(input);
}

/**
 * 12. Șterge (sau dezactivează automat dacă are anunțuri) o categorie
 *     prin RPC-ul `admin_delete_category`.
 */
export async function adminDeleteCategoryAction(
  categoryId: string
): Promise<ActionResponse<{ outcome: "deleted" | "disabled" }>> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const cleanId = String(categoryId ?? "").trim();
  if (!UUID_REGEX.test(cleanId)) {
    return errorResponse("Identificatorul categoriei este invalid.");
  }

  const { data, error } = await ctx.supabase.rpc("admin_delete_category", {
    p_id: cleanId,
  });

  if (error) {
    if (isMissingMigration010Error(error)) {
      return errorResponse(MIGRATION_010_MISSING_MESSAGE);
    }
    return errorResponse(
      `Nu s-a putut șterge categoria: ${error.message}`
    );
  }

  const outcome = data === "disabled" ? "disabled" : "deleted";

  revalidatePath("/", "layout");
  revalidatePath("/admin");

  return successResponse(
    outcome === "disabled"
      ? "Categoria are anunțuri asociate — a fost dezactivată (ascunsă din formularele noi) pentru a păstra integritatea catalogului."
      : "Categoria a fost ștearsă definitiv.",
    { outcome }
  );
}

/**
 * 13. Creează sau actualizează un oraș în `public.platform_cities`
 *     prin RPC-ul `admin_upsert_city`.
 */
export async function adminSaveCityAction(input: {
  id?: string | null;
  name: string;
  county?: string | null;
  sort_order: number;
  is_active: boolean;
}): Promise<ActionResponse<{ id: string }>> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const cleanId =
    input.id && input.id.trim().length > 0 ? input.id.trim() : null;
  if (cleanId && !UUID_REGEX.test(cleanId)) {
    return errorResponse("Identificatorul orașului este invalid.");
  }

  const cleanName = String(input.name ?? "").trim();
  if (cleanName.length < 2 || cleanName.length > 60) {
    return errorResponse(
      "Numele orașului trebuie să aibă între 2 și 60 de caractere."
    );
  }

  const cleanCounty =
    input.county && input.county.trim().length > 0
      ? input.county.trim()
      : null;
  if (cleanCounty && cleanCounty.length > 60) {
    return errorResponse(
      "Numele județului nu poate depăși 60 de caractere."
    );
  }

  const sortOrder = Number.isFinite(Number(input.sort_order))
    ? Math.trunc(Number(input.sort_order))
    : 100;
  const isActive = Boolean(input.is_active);

  const { data, error } = await ctx.supabase.rpc("admin_upsert_city", {
    p_id: cleanId,
    p_name: cleanName,
    p_county: cleanCounty,
    p_sort_order: sortOrder,
    p_is_active: isActive,
  });

  if (error) {
    if (isMissingMigration010Error(error)) {
      return errorResponse(MIGRATION_010_MISSING_MESSAGE);
    }
    if (error.code === "23505") {
      return errorResponse(
        `Orașul „${cleanName}” există deja în nomenclator.`
      );
    }
    return errorResponse(`Nu s-a putut salva orașul: ${error.message}`);
  }

  revalidatePath("/", "layout");
  revalidatePath("/admin");

  return successResponse(
    cleanId
      ? `Orașul „${cleanName}” a fost actualizat.`
      : `Orașul „${cleanName}” a fost adăugat în platformă.`,
    { id: String(data ?? cleanId ?? "") }
  );
}

/**
 * 14. Șterge (sau dezactivează automat dacă are anunțuri) un oraș
 *     prin RPC-ul `admin_delete_city`.
 */
export async function adminDeleteCityAction(
  cityId: string
): Promise<ActionResponse<{ outcome: "deleted" | "disabled" }>> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const cleanId = String(cityId ?? "").trim();
  if (!UUID_REGEX.test(cleanId)) {
    return errorResponse("Identificatorul orașului este invalid.");
  }

  const { data, error } = await ctx.supabase.rpc("admin_delete_city", {
    p_id: cleanId,
  });

  if (error) {
    if (isMissingMigration010Error(error)) {
      return errorResponse(MIGRATION_010_MISSING_MESSAGE);
    }
    return errorResponse(`Nu s-a putut șterge orașul: ${error.message}`);
  }

  const outcome = data === "disabled" ? "disabled" : "deleted";

  revalidatePath("/", "layout");
  revalidatePath("/admin");

  return successResponse(
    outcome === "disabled"
      ? "Orașul are anunțuri asociate — a fost dezactivat (ascuns din selecțiile noi) pentru a păstra integritatea catalogului."
      : "Orașul a fost șters definitiv.",
    { outcome }
  );
}

/**
 * ============================================================================
 * SUPER-ADMIN FULL PLATFORM CONTROL (FAZA 18 / M18.2 — Migrația 011)
 * ============================================================================
 * Analogie C / Java:
 * - Aceste Server Actions reprezintă endpoint-urile de guvernanță de nivel
 *   „root / super-admin”: controlează setările globale live ale platformei,
 *   suspendarea conturilor, editarea directă a profilurilor/anunțurilor,
 *   conturile de payout, promovarea (Featured), moderarea în masă (batch),
 *   ștergerea securizată (cu curățare Storage) și statusul RO e-Factura.
 */

/**
 * 15. Actualizează setările globale ale platformei (`public.platform_settings`)
 *     prin RPC-ul `admin_update_platform_settings(p_settings JSONB)`.
 */
export async function adminUpdatePlatformSettingsAction(
  payload: Partial<PlatformSettings>
): Promise<ActionResponse<PlatformSettings>> {
  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return errorResponse("Setările transmise nu sunt valide.");
  }

  // Filtrăm strict doar câmpurile editabile (whitelisting — ca un DTO dedicat în Spring)
  const sanitized: Record<string, unknown> = {};

  if (payload.default_commission_rate_pct !== undefined) {
    const val = Number(payload.default_commission_rate_pct);
    if (!Number.isFinite(val) || val < 0 || val > 50) {
      return errorResponse("Comisionul implicit trebuie să fie între 0% și 50%.");
    }
    sanitized.default_commission_rate_pct = roundRon(val);
  }

  if (payload.max_images_per_listing !== undefined) {
    const val = Math.trunc(Number(payload.max_images_per_listing));
    if (!Number.isFinite(val) || val < 1 || val > 20) {
      return errorResponse(
        "Numărul maxim de imagini per anunț trebuie să fie între 1 și 20."
      );
    }
    sanitized.max_images_per_listing = val;
  }

  if (payload.max_deposit_ron !== undefined) {
    const val = Number(payload.max_deposit_ron);
    if (!Number.isFinite(val) || val < 0 || val > 500000) {
      return errorResponse(
        "Garanția maximă trebuie să fie între 0 și 500.000 RON."
      );
    }
    sanitized.max_deposit_ron = roundRon(val);
  }

  if (payload.maintenance_mode !== undefined) {
    sanitized.maintenance_mode = Boolean(payload.maintenance_mode);
  }

  if (payload.maintenance_message !== undefined) {
    const msg = String(payload.maintenance_message ?? "").trim();
    if (msg.length < 3 || msg.length > 1000) {
      return errorResponse(
        "Mesajul de mentenanță trebuie să aibă între 3 și 1000 de caractere."
      );
    }
    sanitized.maintenance_message = msg;
  }

  if (payload.block_new_bookings !== undefined) {
    sanitized.block_new_bookings = Boolean(payload.block_new_bookings);
  }

  if (payload.allow_new_registrations !== undefined) {
    sanitized.allow_new_registrations = Boolean(payload.allow_new_registrations);
  }

  if (payload.announcement_enabled !== undefined) {
    sanitized.announcement_enabled = Boolean(payload.announcement_enabled);
  }

  if (payload.announcement_text !== undefined) {
    const text = String(payload.announcement_text ?? "").trim();
    if (text.length > 500) {
      return errorResponse(
        "Textul bannerului de anunț nu poate depăși 500 de caractere."
      );
    }
    sanitized.announcement_text = text;
  }

  if (payload.announcement_url !== undefined) {
    const rawUrl =
      payload.announcement_url === null
        ? ""
        : String(payload.announcement_url).trim();
    if (rawUrl.length > 500) {
      return errorResponse(
        "URL-ul bannerului de anunț nu poate depăși 500 de caractere."
      );
    }
    const safeBannerUrl =
      rawUrl.length > 0
        ? sanitizeSafeHref(rawUrl, { allowExternal: true, allowHttp: false })
        : null;
    if (rawUrl.length > 0 && !safeBannerUrl) {
      return errorResponse(
        "URL-ul bannerului trebuie să fie o cale internă validă (ex. /catalog) sau un URL https://."
      );
    }
    sanitized.announcement_url = safeBannerUrl;
  }

  if (payload.announcement_variant !== undefined) {
    const variant = String(payload.announcement_variant ?? "")
      .trim()
      .toLowerCase() as AnnouncementVariant;
    if (!VALID_ANNOUNCEMENT_VARIANTS.has(variant)) {
      return errorResponse(
        "Varianta bannerului este invalidă (permise: info, promo, warning)."
      );
    }
    sanitized.announcement_variant = variant;
  }

  if (payload.issuer_name !== undefined) {
    const name = String(payload.issuer_name ?? "").trim();
    if (name.length < 2 || name.length > 160) {
      return errorResponse(
        "Denumirea emitentului trebuie să aibă între 2 și 160 de caractere."
      );
    }
    sanitized.issuer_name = name;
  }

  if (payload.issuer_cui !== undefined) {
    const cui = String(payload.issuer_cui ?? "")
      .trim()
      .toUpperCase();
    if (cui.length < 2 || cui.length > 40) {
      return errorResponse(
        "CUI-ul emitentului trebuie să aibă între 2 și 40 de caractere."
      );
    }
    sanitized.issuer_cui = cui;
  }

  if (payload.issuer_address !== undefined) {
    const address = String(payload.issuer_address ?? "").trim();
    if (address.length < 2 || address.length > 240) {
      return errorResponse(
        "Adresa emitentului trebuie să aibă între 2 și 240 de caractere."
      );
    }
    sanitized.issuer_address = address;
  }

  if (payload.issuer_vat_rate !== undefined) {
    const vat = Number(payload.issuer_vat_rate);
    if (!Number.isFinite(vat) || vat < 0 || vat > 50) {
      return errorResponse("Cota TVA trebuie să fie între 0% și 50%.");
    }
    sanitized.issuer_vat_rate = roundRon(vat);
  }

  if (Object.keys(sanitized).length === 0) {
    return errorResponse("Nu ai transmis nicio setare modificată de salvat.");
  }

  const { error } = await ctx.supabase.rpc("admin_update_platform_settings", {
    p_settings: sanitized,
  });

  if (error) {
    if (isMissingMigration011Error(error)) {
      return errorResponse(MIGRATION_011_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Nu s-au putut salva setările globale ale platformei."
    );
  }

  const updatedSettings = await getPlatformSettings();

  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/catalog");

  return successResponse(
    "Setările globale ale platformei au fost actualizate și salvate în jurnalul de audit.",
    updatedSettings
  );
}

/**
 * 16. Suspendă (permanent sau temporar) ori reactivează contul unui utilizator
 *     prin RPC-ul `admin_set_user_ban`. Include protecție anti-self-ban,
 *     pauzare opțională a anunțurilor active, notificare și audit log.
 */
export async function adminSetUserBanAction(input: {
  targetUserId: string;
  isBanned: boolean;
  reason?: string | null;
  bannedUntil?: string | null;
  pauseActiveListings?: boolean;
}): Promise<
  ActionResponse<{
    user_id: string;
    is_banned: boolean;
    banned_until: string | null;
    paused_listings_count: number;
  }>
> {
  if (!UUID_REGEX.test(input.targetUserId ?? "")) {
    return errorResponse("Identificatorul utilizatorului este invalid.");
  }

  if (typeof input.isBanned !== "boolean") {
    return errorResponse("Parametrul stării de suspendare este invalid.");
  }

  const cleanReason =
    input.reason && input.reason.trim().length > 0 ? input.reason.trim() : null;
  if (cleanReason && cleanReason.length > 1000) {
    return errorResponse(
      "Motivul suspendării nu poate depăși 1000 de caractere."
    );
  }

  let cleanBannedUntil: string | null = null;
  if (
    input.isBanned &&
    input.bannedUntil &&
    input.bannedUntil.trim().length > 0
  ) {
    const parsedDate = new Date(input.bannedUntil.trim());
    if (Number.isNaN(parsedDate.getTime())) {
      return errorResponse("Data de expirare a suspendării este invalidă.");
    }
    if (parsedDate.getTime() <= Date.now()) {
      return errorResponse(
        "Data de expirare a suspendării trebuie să fie în viitor."
      );
    }
    cleanBannedUntil = parsedDate.toISOString();
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  if (input.targetUserId === ctx.userId && input.isBanned) {
    return errorResponse(
      "Nu îți poți suspenda propriul cont de administrator."
    );
  }

  const pauseActiveListings = input.pauseActiveListings ?? true;

  const { data, error } = await ctx.supabase.rpc("admin_set_user_ban", {
    p_target_user_id: input.targetUserId,
    p_is_banned: input.isBanned,
    p_reason: cleanReason,
    p_banned_until: cleanBannedUntil,
    p_pause_active_listings: Boolean(pauseActiveListings),
  });

  if (error) {
    if (isMissingMigration011Error(error)) {
      return errorResponse(MIGRATION_011_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Nu s-a putut actualiza starea de suspendare a contului."
    );
  }

  const payload =
    data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const pausedListingsCount = Number(payload.paused_listings_count ?? 0) || 0;

  revalidatePath("/admin");
  revalidatePath(`/admin/utilizatori/${input.targetUserId}`);
  revalidatePath("/catalog");
  revalidatePath("/");

  return successResponse(
    input.isBanned
      ? pausedListingsCount > 0
        ? `Contul utilizatorului a fost suspendat și ${pausedListingsCount} anunț(uri) activ(e) au fost puse pe pauză.`
        : "Contul utilizatorului a fost suspendat și decizia a fost salvată în audit log."
      : "Suspendarea contului a fost ridicată, iar utilizatorul a fost notificat.",
    {
      user_id: input.targetUserId,
      is_banned: input.isBanned,
      banned_until: cleanBannedUntil,
      paused_listings_count: pausedListingsCount,
    }
  );
}

/**
 * 17. Editează direct profilul public + datele private PII + flag-urile
 *     `phone_verified` / `kyb_verified` + notele interne `admin_notes` ale unui
 *     utilizator prin RPC-ul `admin_update_user_profile`.
 */
export async function adminUpdateUserProfileAction(input: {
  targetUserId: string;
  fullName: string;
  city: string;
  accountType: AccountType;
  phone?: string | null;
  companyCui?: string | null;
  companyAddress?: string | null;
  bio?: string | null;
  phoneVerified: boolean;
  kybVerified: boolean;
  adminNotes?: string | null;
}): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(input.targetUserId ?? "")) {
    return errorResponse("Identificatorul utilizatorului este invalid.");
  }

  const cleanFullName = String(input.fullName ?? "").trim();
  if (cleanFullName.length < 2 || cleanFullName.length > 120) {
    return errorResponse(
      "Numele afișat trebuie să aibă între 2 și 120 de caractere."
    );
  }

  const cleanCity = String(input.city ?? "").trim();
  if (cleanCity.length < 2 || cleanCity.length > 60) {
    return errorResponse(
      "Orașul trebuie să aibă între 2 și 60 de caractere."
    );
  }

  if (!VALID_ACCOUNT_TYPES.has(input.accountType)) {
    return errorResponse(
      "Tipul de cont trebuie să fie 'individual' sau 'company'."
    );
  }

  const cleanPhone =
    input.phone && input.phone.trim().length > 0 ? input.phone.trim() : null;
  if (cleanPhone && cleanPhone.length > 30) {
    return errorResponse("Numărul de telefon nu poate depăși 30 de caractere.");
  }

  const cleanCompanyCui =
    input.companyCui && input.companyCui.trim().length > 0
      ? input.companyCui.trim().toUpperCase()
      : null;
  if (cleanCompanyCui && cleanCompanyCui.length > 30) {
    return errorResponse("CUI-ul firmei nu poate depăși 30 de caractere.");
  }

  const cleanCompanyAddress =
    input.companyAddress && input.companyAddress.trim().length > 0
      ? input.companyAddress.trim()
      : null;
  if (cleanCompanyAddress && cleanCompanyAddress.length > 240) {
    return errorResponse(
      "Adresa firmei nu poate depăși 240 de caractere."
    );
  }

  const cleanBio =
    input.bio && input.bio.trim().length > 0 ? input.bio.trim() : null;
  if (cleanBio && cleanBio.length > 500) {
    return errorResponse("Descrierea (bio) nu poate depăși 500 de caractere.");
  }

  const cleanAdminNotes =
    input.adminNotes && input.adminNotes.trim().length > 0
      ? input.adminNotes.trim()
      : null;
  if (cleanAdminNotes && cleanAdminNotes.length > 4000) {
    return errorResponse(
      "Notele interne administrative nu pot depăși 4000 de caractere."
    );
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const { error } = await ctx.supabase.rpc("admin_update_user_profile", {
    p_target_user_id: input.targetUserId,
    p_full_name: cleanFullName,
    p_city: cleanCity,
    p_account_type: input.accountType,
    p_phone: cleanPhone,
    p_company_cui: cleanCompanyCui,
    p_company_address: cleanCompanyAddress,
    p_bio: cleanBio,
    p_phone_verified: Boolean(input.phoneVerified),
    p_kyb_verified: Boolean(input.kybVerified),
    p_admin_notes: cleanAdminNotes,
  });

  if (error) {
    if (isMissingMigration011Error(error)) {
      return errorResponse(MIGRATION_011_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Nu s-a putut actualiza profilul utilizatorului."
    );
  }

  revalidatePath("/admin");
  revalidatePath(`/admin/utilizatori/${input.targetUserId}`);
  revalidatePath(`/profil/${input.targetUserId}`);
  revalidatePath("/catalog");

  return successResponse(
    "Profilul utilizatorului și notele administrative au fost actualizate și consemnate în audit log.",
    null
  );
}

/**
 * 18. Administrează contul de încasări (payout) al unui utilizator:
 *     `reset` (cu gardă anti-reset când există plăți active sau garanții blocate),
 *     `restrict` sau `activate`, prin RPC-ul `admin_manage_payout_account`.
 */
export async function adminManagePayoutAccountAction(input: {
  targetUserId: string;
  action: "reset" | "restrict" | "activate";
  notes?: string | null;
}): Promise<
  ActionResponse<{
    user_id: string;
    action: "reset" | "restrict" | "activate";
    onboarding_status: string;
  }>
> {
  if (!UUID_REGEX.test(input.targetUserId ?? "")) {
    return errorResponse("Identificatorul utilizatorului este invalid.");
  }

  if (!VALID_PAYOUT_ACTIONS.has(input.action)) {
    return errorResponse(
      "Acțiunea asupra contului de încasări este invalidă (permise: reset, restrict, activate)."
    );
  }

  const cleanNotes =
    input.notes && input.notes.trim().length > 0 ? input.notes.trim() : null;
  if (cleanNotes && cleanNotes.length > 1000) {
    return errorResponse(
      "Notele administrative nu pot depăși 1000 de caractere."
    );
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const { data, error } = await ctx.supabase.rpc("admin_manage_payout_account", {
    p_target_user_id: input.targetUserId,
    p_action: input.action,
    p_notes: cleanNotes,
  });

  if (error) {
    if (isMissingMigration011Error(error)) {
      return errorResponse(MIGRATION_011_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Nu s-a putut actualiza contul de încasări (payout)."
    );
  }

  const payload =
    data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const onboardingStatus = String(payload.onboarding_status ?? "not_started");

  revalidatePath("/admin");
  revalidatePath(`/admin/utilizatori/${input.targetUserId}`);
  revalidatePath("/profil/plati");

  const actionMessages: Record<"reset" | "restrict" | "activate", string> = {
    reset:
      "Contul de încasări al utilizatorului a fost resetat, iar proprietarul a fost notificat.",
    restrict:
      "Încasările pentru acest cont au fost restricționate și decizia a fost salvată în audit log.",
    activate:
      "Contul de încasări al utilizatorului a fost activat și decizia a fost salvată în audit log.",
  };

  return successResponse(actionMessages[input.action], {
    user_id: input.targetUserId,
    action: input.action,
    onboarding_status: onboardingStatus,
  });
}

/**
 * 19. Editează direct orice anunț de pe platformă (titlu, descriere, categorie,
 *     oraș, preț/zi, garanție, durată minimă, status și promovare Featured)
 *     prin RPC-ul `admin_update_listing`.
 */
export async function adminUpdateListingAction(input: {
  listingId: string;
  title: string;
  description: string;
  category: string;
  city: string;
  pricePerDay: number;
  depositRon: number;
  minRentalDays: number;
  status: ListingStatus;
  isFeatured: boolean;
  featuredUntil?: string | null;
}): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(input.listingId ?? "")) {
    return errorResponse("Identificatorul anunțului este invalid.");
  }

  const cleanTitle = String(input.title ?? "").trim();
  if (cleanTitle.length < 3 || cleanTitle.length > 120) {
    return errorResponse(
      "Titlul anunțului trebuie să aibă între 3 și 120 de caractere."
    );
  }

  const cleanDescription = String(input.description ?? "").trim();
  if (cleanDescription.length < 3 || cleanDescription.length > 5000) {
    return errorResponse(
      "Descrierea anunțului trebuie să aibă între 3 și 5000 de caractere."
    );
  }

  const cleanCategory = String(input.category ?? "")
    .trim()
    .toLowerCase();
  if (cleanCategory.length < 2 || cleanCategory.length > 60) {
    return errorResponse("Categoria anunțului este invalidă.");
  }

  const cleanCity = String(input.city ?? "").trim();
  if (cleanCity.length < 2 || cleanCity.length > 60) {
    return errorResponse("Orașul anunțului este invalid.");
  }

  const pricePerDay = Number(input.pricePerDay);
  if (!Number.isFinite(pricePerDay) || pricePerDay <= 0) {
    return errorResponse("Prețul pe zi trebuie să fie mai mare ca 0 RON.");
  }

  const depositRon = Number(input.depositRon);
  if (!Number.isFinite(depositRon) || depositRon < 0) {
    return errorResponse("Garanția trebuie să fie cel puțin 0 RON.");
  }

  const minRentalDays = Math.trunc(Number(input.minRentalDays));
  if (!Number.isFinite(minRentalDays) || minRentalDays < 1) {
    return errorResponse(
      "Durata minimă de închiriere trebuie să fie cel puțin 1 zi."
    );
  }

  if (!VALID_LISTING_STATUSES.has(input.status)) {
    return errorResponse("Statusul selectat pentru anunț nu este valid.");
  }

  let cleanFeaturedUntil: string | null = null;
  if (
    input.isFeatured &&
    input.featuredUntil &&
    input.featuredUntil.trim().length > 0
  ) {
    const parsedDate = new Date(input.featuredUntil.trim());
    if (Number.isNaN(parsedDate.getTime())) {
      return errorResponse("Data de expirare a promovării este invalidă.");
    }
    cleanFeaturedUntil = parsedDate.toISOString();
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const { error } = await ctx.supabase.rpc("admin_update_listing", {
    p_listing_id: input.listingId,
    p_title: cleanTitle,
    p_description: cleanDescription,
    p_category: cleanCategory,
    p_city: cleanCity,
    p_price_per_day: roundRon(pricePerDay),
    p_deposit_ron: roundRon(depositRon),
    p_min_rental_days: minRentalDays,
    p_status: input.status,
    p_is_featured: Boolean(input.isFeatured),
    p_featured_until: input.isFeatured ? cleanFeaturedUntil : null,
  });

  if (error) {
    if (isMissingMigration011Error(error)) {
      return errorResponse(MIGRATION_011_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Nu s-au putut salva modificările anunțului."
    );
  }

  revalidatePath("/admin");
  revalidatePath("/catalog");
  revalidatePath("/");
  revalidatePath(`/obiect/${input.listingId}`);
  revalidatePath(`/listings/${input.listingId}`);

  return successResponse(
    "Anunțul a fost actualizat direct de administrator și modificarea a fost consemnată în audit log.",
    null
  );
}

/**
 * 20. Activează sau dezactivează promovarea (Featured) pentru un anunț
 *     prin RPC-ul `admin_set_listing_featured`.
 */
export async function adminSetListingFeaturedAction(input: {
  listingId: string;
  isFeatured: boolean;
  featuredUntil?: string | null;
}): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(input.listingId ?? "")) {
    return errorResponse("Identificatorul anunțului este invalid.");
  }

  if (typeof input.isFeatured !== "boolean") {
    return errorResponse("Parametrul de promovare este invalid.");
  }

  let cleanFeaturedUntil: string | null = null;
  if (
    input.isFeatured &&
    input.featuredUntil &&
    input.featuredUntil.trim().length > 0
  ) {
    const parsedDate = new Date(input.featuredUntil.trim());
    if (Number.isNaN(parsedDate.getTime())) {
      return errorResponse("Data de expirare a promovării este invalidă.");
    }
    if (parsedDate.getTime() <= Date.now()) {
      return errorResponse(
        "Data de expirare a promovării trebuie să fie în viitor."
      );
    }
    cleanFeaturedUntil = parsedDate.toISOString();
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const { error } = await ctx.supabase.rpc("admin_set_listing_featured", {
    p_listing_id: input.listingId,
    p_is_featured: input.isFeatured,
    p_featured_until: input.isFeatured ? cleanFeaturedUntil : null,
  });

  if (error) {
    if (isMissingMigration011Error(error)) {
      return errorResponse(MIGRATION_011_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Nu s-a putut actualiza statutul de promovare al anunțului."
    );
  }

  revalidatePath("/admin");
  revalidatePath("/catalog");
  revalidatePath("/");
  revalidatePath(`/obiect/${input.listingId}`);
  revalidatePath(`/listings/${input.listingId}`);

  return successResponse(
    input.isFeatured
      ? "Anunțul a fost marcat ca Promovat (Featured) și consemnat în audit log."
      : "Promovarea (Featured) a fost eliminată de pe anunț.",
    null
  );
}

/**
 * 21. Moderează în lot (batch) mai multe anunțuri simultan, apelând RPC-ul
 *     `admin_moderate_listing` pentru fiecare ID valid și returnând un raport
 *     complet de succes/eșec.
 */
export async function adminBulkModerateListingsAction(input: {
  listingIds: string[];
  newStatus: "available" | "unavailable" | "archived";
  notes?: string;
  notifyOwners?: boolean;
}): Promise<
  ActionResponse<{
    total: number;
    succeeded: number;
    failed: number;
    failedIds: string[];
    errors: { listingId: string; message: string }[];
  }>
> {
  if (!VALID_LISTING_STATUSES.has(input.newStatus)) {
    return errorResponse("Statusul ales pentru moderarea în lot nu este valid.");
  }

  const uniqueValidIds = Array.from(
    new Set(
      (Array.isArray(input.listingIds) ? input.listingIds : [])
        .map((id) => String(id ?? "").trim())
        .filter((id) => UUID_REGEX.test(id))
    )
  );

  if (uniqueValidIds.length === 0) {
    return errorResponse(
      "Selectează cel puțin un anunț valid pentru moderarea în lot."
    );
  }

  if (uniqueValidIds.length > 100) {
    return errorResponse(
      "Poți modera cel mult 100 de anunțuri într-o singură operațiune."
    );
  }

  const cleanNotes = input.notes ? input.notes.trim() : "";
  if (cleanNotes.length > 1000) {
    return errorResponse("Notele de moderare nu pot depăși 1000 de caractere.");
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const notifyOwners = input.notifyOwners ?? true;
  let useLegacyFourParamRpc = false;

  let succeeded = 0;
  const failedIds: string[] = [];
  const errors: { listingId: string; message: string }[] = [];

  for (const listingId of uniqueValidIds) {
    let error: DbErrorLike = null;

    if (!useLegacyFourParamRpc) {
      const res = await ctx.supabase.rpc("admin_moderate_listing", {
        p_listing_id: listingId,
        p_new_status: input.newStatus,
        p_report_id: null,
        p_notes: cleanNotes || null,
        p_notify_owner: Boolean(notifyOwners),
      });
      error = res.error;

      if (error && isMissingRpcSignatureError(error)) {
        useLegacyFourParamRpc = true;
      }
    }

    if (useLegacyFourParamRpc) {
      const legacyRes = await ctx.supabase.rpc("admin_moderate_listing", {
        p_listing_id: listingId,
        p_new_status: input.newStatus,
        p_report_id: null,
        p_notes: cleanNotes || null,
      });
      error = legacyRes.error;
    }

    if (error) {
      if (isMissingMigration008Error(error)) {
        return errorResponse(MIGRATION_008_MISSING_MESSAGE);
      }
      failedIds.push(listingId);
      errors.push({
        listingId,
        message: error.message || "Eroare la moderarea anunțului.",
      });
    } else {
      succeeded += 1;
    }
  }

  revalidatePath("/admin");
  revalidatePath("/catalog");
  revalidatePath("/");

  const report = {
    total: uniqueValidIds.length,
    succeeded,
    failed: failedIds.length,
    failedIds,
    errors,
  };

  if (succeeded === 0 && failedIds.length > 0) {
    return errorResponse(
      `Niciun anunț nu a putut fi actualizat (${failedIds.length} erori). Primul motiv: ${errors[0]?.message ?? "necunoscut"}`,
      report
    );
  }

  return successResponse(
    failedIds.length === 0
      ? `${succeeded} anunț(uri) au fost actualizate la statusul „${input.newStatus}” și salvate în audit log.`
      : `${succeeded} din ${uniqueValidIds.length} anunțuri au fost actualizate la „${input.newStatus}” (${failedIds.length} eșuate).`,
    report
  );
}

/**
 * 22. Șterge definitiv un anunț (dacă nu are rezervări) sau îl arhivează sigur
 *     (dacă are istoric de rezervări) prin RPC-ul `admin_delete_listing`.
 *     Când rezultatul este `"deleted"`, curăță automat imaginile asociate din
 *     bucket-ul Supabase Storage `listing-images`.
 */
export async function adminDeleteListingAction(input: {
  listingId: string;
  reason?: string | null;
}): Promise<
  ActionResponse<{
    outcome: "deleted" | "archived";
    removedStorageFiles: number;
  }>
> {
  if (!UUID_REGEX.test(input.listingId ?? "")) {
    return errorResponse("Identificatorul anunțului este invalid.");
  }

  const cleanReason =
    input.reason && input.reason.trim().length > 0 ? input.reason.trim() : null;
  if (cleanReason && cleanReason.length > 1000) {
    return errorResponse("Motivul ștergerii nu poate depăși 1000 de caractere.");
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const { data, error } = await ctx.supabase.rpc("admin_delete_listing", {
    p_listing_id: input.listingId,
    p_reason: cleanReason,
  });

  if (error) {
    if (isMissingMigration011Error(error)) {
      return errorResponse(MIGRATION_011_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Nu s-a putut șterge anunțul selectat."
    );
  }

  const payload =
    data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const outcome: "deleted" | "archived" =
    payload.outcome === "deleted" ? "deleted" : "archived";
  const storagePaths = Array.isArray(payload.storage_paths)
    ? payload.storage_paths
        .map((p) => String(p ?? "").trim())
        .filter((p) => p.length > 0)
    : [];

  let removedStorageFiles = 0;
  if (outcome === "deleted" && storagePaths.length > 0) {
    try {
      const { error: storageError } = await ctx.supabase.storage
        .from("listing-images")
        .remove(storagePaths);
      if (!storageError) {
        removedStorageFiles = storagePaths.length;
      }
    } catch {
      // Curățarea Storage este best-effort: ștergerea din baza de date a reușit deja atomic.
    }
  }

  revalidatePath("/admin");
  revalidatePath("/catalog");
  revalidatePath("/");
  revalidatePath(`/obiect/${input.listingId}`);
  revalidatePath(`/listings/${input.listingId}`);

  return successResponse(
    outcome === "deleted"
      ? removedStorageFiles > 0
        ? `Anunțul a fost șters definitiv împreună cu ${removedStorageFiles} imagine/imagini din Storage.`
        : "Anunțul a fost șters definitiv și acțiunea a fost înregistrată în audit log."
      : "Anunțul are rezervări în istoric — a fost arhivat (și scos de la promovare) pentru păstrarea integrității fiscale.",
    { outcome, removedStorageFiles }
  );
}

/**
 * 23. Actualizează statusul RO e-Factura și opțional ID-ul extern de facturare
 *     (Oblio / SmartBill / SPV) pentru o factură prin RPC-ul `admin_update_invoice_efactura`.
 */
export async function adminUpdateInvoiceEFacturaAction(input: {
  invoiceId: string;
  efacturaStatus: EFacturaStatus;
  externalInvoiceId?: string | null;
}): Promise<ActionResponse<null>> {
  if (!UUID_REGEX.test(input.invoiceId ?? "")) {
    return errorResponse("Identificatorul facturii este invalid.");
  }

  if (!VALID_EFACTURA_STATUSES.has(input.efacturaStatus)) {
    return errorResponse("Statusul RO e-Factura selectat este invalid.");
  }

  // Convenție RPC: `NULL` păstrează valoarea anterioară, `""` o șterge, string non-gol o actualizează
  let normalizedExternalId: string | null = null;
  if (typeof input.externalInvoiceId === "string") {
    const trimmed = input.externalInvoiceId.trim();
    if (trimmed.length > 120) {
      return errorResponse(
        "ID-ul extern de factură nu poate depăși 120 de caractere."
      );
    }
    normalizedExternalId = trimmed;
  }

  const ctx = await requireAdminSession();
  if (!ctx.supabase || !ctx.isAdmin) {
    return errorResponse(ctx.error ?? "Acces interzis.");
  }

  const { error } = await ctx.supabase.rpc("admin_update_invoice_efactura", {
    p_invoice_id: input.invoiceId,
    p_efactura_status: input.efacturaStatus,
    p_external_invoice_id: normalizedExternalId,
  });

  if (error) {
    if (isMissingMigration011Error(error)) {
      return errorResponse(MIGRATION_011_MISSING_MESSAGE);
    }
    return errorResponse(
      error.message || "Nu s-a putut actualiza statusul RO e-Factura al facturii."
    );
  }

  revalidatePath("/admin");
  revalidatePath(`/facturi/${input.invoiceId}`);
  revalidatePath("/profil/plati");

  return successResponse(
    `Statusul RO e-Factura a fost actualizat la „${input.efacturaStatus}” și înregistrat în audit log.`,
    null
  );
}
