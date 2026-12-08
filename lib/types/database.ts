/**
 * ============================================================================
 * RentA (Valul 1 Comercial) — Tipuri și Contracte de Date TypeScript (`lib/types/database.ts`)
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - În C, definești structuri de date într-un fișier header (`.h`) folosind `struct`
 *   și `enum`.
 * - În Java (Spring Boot), definești clase POJO / `record` / DTO (Data Transfer Objects)
 *   și `enum`-uri pentru a transporta datele între stratul de Repository, Service
 *   și Controller.
 * - În Faza 10 (Hardening Comercial), am separat strict `Profile` (date publice
 *   sigure pentru afișarea în catalog) de `ProfilePrivate` (date PII: telefon,
 *   CUI, rol de sistem), exact ca separarea câmpurilor `public` vs. `private` în Java.
 */

export type AccountType = "individual" | "company";
export type UserRole = "user" | "moderator" | "admin";
export type ListingStatus = "available" | "unavailable" | "archived";
export type CancellationPolicy = "flexible" | "moderate" | "strict";

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "rejected"
  | "completed"
  | "cancelled";

export type CatalogSortOption =
  | "newest"
  | "price_asc"
  | "price_desc"
  | "rating_desc";

export type CategorySlug =
  | "scule-unelte"
  | "scule-bricolaj"
  | "foto-video"
  | "camping-outdoor"
  | "evenimente-party"
  | "evenimente"
  | "electronice"
  | "gaming-tech"
  | "vestimentar"
  | "sport-timp-liber"
  | "sport-auto"
  | "sport-mobilitate"
  | "altele"
  | (string & {});

export const RENTA_CITIES = [
  "București",
  "Cluj-Napoca",
  "Timișoara",
  "Iași",
  "Brașov",
  "Constanța",
  "Sibiu",
  "Oradea",
] as const;

export interface ActionResponse<T = unknown> {
  /** `true` dacă operația pe server s-a finalizat cu succes */
  success: boolean;
  /** Alias pentru `success` (pentru ergonomie în formularele UI) */
  ok: boolean;
  /** Mesaj informativ (de succes sau de eroare) afișabil direct utilizatorului */
  message?: string;
  /** Mesaj de eroare (populat când `success === false`) */
  error?: string;
  /** Datele returnate de Server Action (echivalentul payload-ului din DTO) */
  data?: T;
  /** Erori de validare per câmp de formular */
  fieldErrors?: Record<string, string[]>;
}

/**
 * Reprezentarea unui rând din tabelul public `public.profiles` (100% sigur GDPR).
 * Câmpurile `phone` și `company_cui` sunt opționale în interfața TypeScript
 * și sunt atașate pe server din `public.profile_private` doar pentru propriul cont.
 */
export interface Profile {
  id: string;
  display_name: string;
  account_type: AccountType;
  city: string;
  bio: string | null;
  avatar_url: string | null;
  phone_verified: boolean;
  kyb_verified: boolean;
  rating_avg: number | null;
  rating_count: number;
  created_at: string;
  updated_at: string;
  // Câmpuri opționale provenite din `public.profile_private` (doar pt. contul propriu):
  phone?: string | null;
  company_cui?: string | null;
  // Câmpuri publice KYB (Faza 12 — Verificare Firme ANAF CUI):
  company_name?: string | null;
  company_address?: string | null;
  kyb_verified_at?: string | null;
}

/**
 * Reprezentarea unui rând din tabelul izolat `public.profile_private`
 * (accesibil prin RLS strict doar proprietarului contului: `auth.uid() = id`).
 */
export interface ProfilePrivate {
  id: string;
  phone: string | null;
  company_cui: string | null;
  phone_verified: boolean;
  role: UserRole;
  updated_at: string;
  // Câmpuri administrative adăugate în Faza 18 (Migrația 011):
  is_banned?: boolean;
  banned_reason?: string | null;
  banned_at?: string | null;
  banned_until?: string | null;
  banned_by?: string | null;
  admin_notes?: string | null;
  // Preferință GDPR comunicări comerciale (Faza 19 / Migrația 012):
  marketing_opt_in?: boolean;
  marketing_opt_in_updated_at?: string | null;
  // Câmpuri KYB agregate opțional pe server din `public.profiles` pentru formularul `/profil`:
  company_legal_name?: string | null;
  company_address?: string | null;
}

/**
 * Starea evaluată de suspendare/ban pentru un utilizator (Faza 18 / M18.1).
 */
export interface UserBanStatus {
  isBanned: boolean;
  reason: string | null;
  bannedAt: string | null;
  bannedUntil: string | null;
  bannedBy?: string | null;
}

/**
 * Reprezentarea unui rând din tabelul `public.listings` (extins în Faza 10).
 */
export interface Listing {
  id: string;
  catalog_code: string; // ex. "#OBJ-0001"
  owner_id: string;
  title: string;
  description: string;
  category: CategorySlug;
  price_per_day: number; // RON / zi
  price_per_hour: number | null; // RON / oră (opțional)
  deposit_ron: number; // Garanție returnabilă în RON (0 = fără garanție)
  min_rental_days: number; // Durata minimă de închiriere (implicit 1 zi)
  cancellation_policy: CancellationPolicy; // 'flexible' | 'moderate' | 'strict'
  rating_avg: number | null;
  rating_count: number;
  city: string;
  status: ListingStatus;
  /** Promovare (Featured) gestionată exclusiv de administrator (Faza 18) */
  is_featured?: boolean;
  featured_until?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Reprezentarea unui rând din tabelul `public.listing_images`.
 */
export interface ListingImage {
  id: string;
  listing_id: string;
  storage_path: string;
  url: string;
  display_order: number;
  created_at: string;
}

/**
 * DTO îmbogățit pentru afișarea unui anunț în UI (include JOIN cu proprietarul și galeria foto).
 */
export interface ListingWithDetails extends Listing {
  owner: Pick<
    Profile,
    | "id"
    | "display_name"
    | "account_type"
    | "city"
    | "bio"
    | "avatar_url"
    | "phone_verified"
    | "kyb_verified"
    | "rating_avg"
    | "rating_count"
    | "company_cui"
    | "phone"
  >;
  images: ListingImage[];
  average_rating?: number | null;
  reviews_count?: number;
}

/**
 * Interval ocupat returnat de funcția RPC `get_listing_unavailable_ranges`.
 */
export interface UnavailableDateRange {
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
}

/**
 * Reprezentarea unui rând din tabelul `public.bookings`.
 */
export interface Booking {
  id: string;
  booking_code: string; // ex. "#REZ-0001"
  listing_id: string;
  renter_id: string;
  owner_id: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  total_days: number;
  total_price_ron: number;
  platform_fee_ron: number;
  /** Rata de comision (%) aplicată la crearea rezervării (Faza 18) */
  commission_rate_pct?: number | null;
  /** Cod promoțional aplicat la crearea rezervării (Faza 19 / Migrația 012) */
  promo_code?: string | null;
  /** Reducerea aplicată în RON prin cod promoțional (Faza 19 / Migrația 012) */
  discount_ron?: number;
  status: BookingStatus;
  notes: string | null;
  created_at: string;
}

/**
 * DTO îmbogățit pentru afișarea unei rezervări în panoul utilizatorului.
 * Câmpul `partner_phone` este populat pe server prin RPC-ul `get_booking_partner_phone`
 * EXCLUSIV când rezervarea este în starea `'confirmed'` sau `'completed'`.
 */
export interface BookingWithDetails extends Booking {
  listing: Pick<
    Listing,
    "id" | "catalog_code" | "title" | "price_per_day" | "city" | "category"
  > & {
    primary_image_url?: string | null;
    images?: ListingImage[];
  };
  renter: Pick<
    Profile,
    | "id"
    | "display_name"
    | "account_type"
    | "city"
    | "avatar_url"
    | "phone_verified"
    | "kyb_verified"
    | "rating_avg"
    | "rating_count"
    | "company_cui"
    | "phone"
  >;
  owner: Pick<
    Profile,
    | "id"
    | "display_name"
    | "account_type"
    | "city"
    | "avatar_url"
    | "phone_verified"
    | "kyb_verified"
    | "rating_avg"
    | "rating_count"
    | "company_cui"
    | "phone"
  >;
  partner_phone?: string | null;
  payment?: PaymentRecord | null;
}

/**
 * Tipuri pentru sistemul de Plăți Stripe Connect & Escrow (Faza 11).
 */
export type PaymentMode = "stripe" | "sandbox";
export type PayoutOnboardingStatus =
  | "not_started"
  | "pending"
  | "active"
  | "restricted";
export type PaymentStatus =
  | "unpaid"
  | "authorized"
  | "paid"
  | "released"
  | "refunded"
  | "disputed";
export type DepositStatus = "none" | "held" | "released" | "captured";

/**
 * Reprezentarea unui rând din tabelul `public.payout_accounts`.
 */
export interface PayoutAccount {
  id: string;
  user_id: string;
  stripe_account_id: string | null;
  mode: PaymentMode;
  onboarding_status: PayoutOnboardingStatus;
  charges_enabled: boolean;
  payouts_enabled: boolean;
  details_submitted: boolean;
  iban_last4: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Reprezentarea unui rând din tabelul `public.payments`.
 */
export interface PaymentRecord {
  id: string;
  booking_id: string;
  renter_id: string;
  owner_id: string;
  mode: PaymentMode;
  currency: string;
  rental_amount_ron: number;
  platform_fee_ron: number;
  owner_payout_ron: number;
  deposit_amount_ron: number;
  total_charged_ron: number;
  stripe_checkout_session_id: string | null;
  stripe_payment_intent_id: string | null;
  stripe_deposit_intent_id: string | null;
  payment_status: PaymentStatus;
  deposit_status: DepositStatus;
  /** Suma capturată din garanție (total sau parțial la dispute — Faza 18) */
  captured_deposit_ron?: number;
  paid_at: string | null;
  released_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Reprezentarea unui rând din tabelul `public.reviews`.
 */
export interface Review {
  id: string;
  booking_id: string;
  author_id: string;
  target_user_id: string;
  listing_id: string;
  rating: number; // Întreg între 1 și 5
  comment: string | null;
  created_at: string;
  author?: Pick<
    Profile,
    "id" | "display_name" | "account_type" | "city" | "avatar_url"
  >;
}

/**
 * Parametrii de filtrare, sortare și paginare pentru catalogul public (`/catalog`).
 */
export interface CatalogFilters {
  segment?: "all" | "individual" | "company";
  q?: string;
  category?: string;
  city?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: CatalogSortOption;
  page?: number;
  pageSize?: number;
  /** Când e `true` (paginile 2+ la Infinite Scroll), sare peste `COUNT(*)` și `description` pentru viteză maximă. */
  skipCount?: boolean;
}

/**
 * Rezultatul paginat returnat de `getPaginatedPublicListingsAction`.
 */
export interface PaginatedCatalogResult {
  items: ListingWithDetails[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Tipuri pentru Încredere, Verificare & Siguranță Comercială (Faza 12):
 * M12.2 ANAF CUI / KYB, M12.3 Protocol Foto Check-in/out, M12.4 Dispute.
 */
export type HandoverPhase = "checkin" | "checkout";
export type DisputeReason =
  | "damage"
  | "missing_accessories"
  | "late_return"
  | "not_as_described"
  | "other";
export type DisputeStatus =
  | "open"
  | "under_review"
  | "resolved_renter"
  | "resolved_owner"
  | "resolved_partial"
  | "closed";

export interface HandoverProof {
  id: string;
  booking_id: string;
  uploaded_by: string;
  phase: HandoverPhase;
  storage_path: string;
  signed_url?: string | null;
  notes: string | null;
  created_at: string;
}

export interface DisputeRecord {
  id: string;
  booking_id: string;
  opened_by: string;
  reason: DisputeReason;
  description: string;
  claimed_amount_ron: number;
  status: DisputeStatus;
  // Metadate rezoluție administrativă (Faza 18 / Migrația 011):
  resolved_amount_ron?: number | null;
  resolution_notes?: string | null;
  resolved_by?: string | null;
  resolved_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AnafCompanyResult {
  cui: string;
  denumire: string;
  adresa: string;
  stare: string;
  active: boolean;
  source: "anaf_live" | "checksum_fallback";
}

/**
 * Tipuri pentru Sistemul de Notificări In-App & Emailuri Tranzacționale (Faza 13 / M13.2).
 */
export type NotificationType =
  | "booking_created"
  | "booking_confirmed"
  | "booking_rejected"
  | "booking_completed"
  | "booking_cancelled"
  | "payment_paid"
  | "payment_released"
  | "dispute_opened"
  | "review_received"
  | "system";

export interface NotificationRecord {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  action_url: string | null;
  booking_id: string | null;
  is_read: boolean;
  email_sent: boolean;
  created_at: string;
}

/**
 * Tipuri pentru Conformitate Legală, GDPR & Facturare SRL / RO e-Factura (Faza 14).
 */
export type InvoiceProvider = "internal" | "oblio" | "smartbill";
export type EFacturaStatus =
  | "not_applicable"
  | "pending_anaf"
  | "submitted"
  | "accepted"
  | "rejected";

export interface InvoiceRecord {
  id: string;
  invoice_number: string;
  booking_id: string;
  payment_id: string | null;
  owner_id: string;
  renter_id: string;
  issuer_name: string;
  issuer_cui: string;
  client_name: string;
  client_cui: string | null;
  client_address: string | null;
  subtotal_ron: number;
  vat_rate: number;
  vat_amount_ron: number;
  total_ron: number;
  currency: string;
  provider: InvoiceProvider;
  external_invoice_id: string | null;
  efactura_status: EFacturaStatus;
  issued_at: string;
  created_at: string;
}

export interface GdprExportPayload {
  exported_at: string;
  user_id: string;
  email: string | null;
  profile: Record<string, unknown> | null;
  profile_private: Record<string, unknown> | null;
  listings: Record<string, unknown>[];
  bookings_as_renter: Record<string, unknown>[];
  bookings_as_owner: Record<string, unknown>[];
  payments: Record<string, unknown>[];
  invoices: Record<string, unknown>[];
  notifications: Record<string, unknown>[];
}

/**
 * Tipuri pentru Panoul de Administrare `/admin` & Audit Log (Faza 15 / M15.1).
 */
export type ListingReportStatus = "open" | "dismissed" | "action_taken";

export interface AdminAuditLog {
  id: string;
  admin_id: string;
  admin_name: string | null;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

export type AdminAuditLogRow = AdminAuditLog;

export interface ListingReportRecord {
  id: string;
  listing_id: string;
  reporter_id: string;
  reason: string;
  details: string | null;
  status: ListingReportStatus;
  created_at: string;
  listing_title?: string;
  listing_catalog_code?: string;
  listing_status?: ListingStatus;
}

export interface AdminUserRow extends Profile {
  role: UserRole;
  listings_count: number;
  /** Stare administrativă de suspendare/ban & note interne (Faza 18 / Migrația 011) */
  is_banned: boolean;
  banned_reason: string | null;
  banned_at: string | null;
  banned_until: string | null;
  admin_notes: string | null;
  /** Evaluat dinamic prin `isBanCurrentlyActive(is_banned, banned_until)` */
  is_currently_banned: boolean;
}

export interface AdminListingRow {
  id: string;
  catalog_code: string;
  title: string;
  description?: string;
  category: string;
  city: string;
  price_per_day: number;
  deposit_ron: number;
  min_rental_days?: number;
  status: ListingStatus;
  /** Promovare (Featured) gestionată de Super-Admin (Faza 18) */
  is_featured: boolean;
  featured_until: string | null;
  rating_avg: number | null;
  rating_count: number;
  owner_id: string;
  owner_name: string;
  owner_type: AccountType;
  created_at: string;
}

export interface AdminBookingRow {
  id: string;
  booking_code: string;
  listing_id: string;
  listing_title: string;
  listing_code: string;
  renter_name: string;
  owner_name: string;
  start_date: string;
  end_date: string;
  total_days: number;
  total_price_ron: number;
  platform_fee_ron: number;
  /** Rata de comision (%) aplicată la crearea rezervării (Faza 18) */
  commission_rate_pct?: number | null;
  /** Cod promoțional și reducere aplicată la rezervare (Faza 19) */
  promo_code?: string | null;
  discount_ron?: number;
  status: BookingStatus;
  payment_status: PaymentStatus | null;
  deposit_status: DepositStatus | null;
  /** Suma capturată din garanție (total sau parțial — Faza 18) */
  captured_deposit_ron?: number;
  created_at: string;
}

export interface AdminDisputeRow extends DisputeRecord {
  booking_code?: string;
  deposit_amount_ron?: number;
}

export interface AdminBreakdownItem {
  label: string;
  count: number;
  percentage: number;
}

/**
 * Reprezentarea unei categorii dinamice din tabelul `public.platform_categories`
 * (gestionabilă la cald din Panoul Admin `/admin` — v1.5.0 & Faza 18).
 */
export interface PlatformCategory {
  id: string;
  slug: string;
  code: string;
  label: string;
  description: string;
  icon_key: string;
  sort_order: number;
  is_active: boolean;
  /** Override opțional de comision (%) pentru categorie; `null` => comision implicit platformă */
  commission_rate_pct: number | null;
}

/**
 * Varianta vizuală a bannerului global de anunț din `public.platform_settings` (Faza 18).
 */
export type AnnouncementVariant = "info" | "promo" | "warning";

/**
 * Reprezentarea rândului singleton din tabelul `public.platform_settings`
 * (Configurație globală live gestionată din Super-Admin `/admin` — Faza 18).
 */
export interface PlatformSettings {
  default_commission_rate_pct: number;
  max_images_per_listing: number;
  max_deposit_ron: number;
  maintenance_mode: boolean;
  maintenance_message: string;
  block_new_bookings: boolean;
  allow_new_registrations: boolean;
  announcement_enabled: boolean;
  announcement_text: string;
  announcement_url: string | null;
  announcement_variant: AnnouncementVariant;
  issuer_name: string;
  issuer_cui: string;
  issuer_address: string;
  issuer_vat_rate: number;
  updated_by: string | null;
  updated_at: string;
}

/**
 * Reprezentarea unui oraș dinamic din tabelul `public.platform_cities`
 * (gestionabil la cald din Panoul Admin `/admin` — v1.5.0).
 */
export interface PlatformCity {
  id: string;
  name: string;
  county: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface AdminDashboardData {
  authorized: boolean;
  currentUserId: string | null;
  migrationMissing?: boolean;
  taxonomyMigrationMissing?: boolean;
  migration011Missing: boolean;
  platformSettings: PlatformSettings;
  kpis: {
    totalUsers: number;
    personalUsers: number;
    businessUsers: number;
    verifiedPhones: number;
    verifiedBusinesses: number;
    totalListings: number;
    activeListings: number;
    pausedListings: number;
    archivedListings: number;
    totalBookings: number;
    completedBookings: number;
    activeBookings: number;
    conversionRatePercent: number;
    openDisputes: number;
    openReports: number;
    totalCommissionRon: number;
    totalGmvRon: number;
    escrowHeldRon: number;
    averageBookingValueRon: number;
    totalInvoices: number;
    avgPlatformRating: number | null;
  };
  users: AdminUserRow[];
  allListings: AdminListingRow[];
  allBookings: AdminBookingRow[];
  invoices: InvoiceRecord[];
  categoryBreakdown: AdminBreakdownItem[];
  cityBreakdown: AdminBreakdownItem[];
  bookingStatusBreakdown: AdminBreakdownItem[];
  disputes: AdminDisputeRow[];
  companies: Profile[];
  reports: ListingReportRecord[];
  auditLogs: AdminAuditLog[];
  categories: PlatformCategory[];
  cities: PlatformCity[];
}

/**
 * DTO pentru funcționalitatea Admin 360° Account Inspector (`/admin/utilizatori/[id]`).
 *
 * Analogie C / Java:
 * - În Java (Spring Boot), acesta este un DTO agregat (`AdminUserInspectionData`)
 *   returnat de un serviciu protejat prin `@PreAuthorize("hasRole('ADMIN')")`.
 * - Oferă imaginea completă 360° asupra unui cont: profil public + date private
 *   (telefon, CUI, rol, stare ban, note interne), cont de payout, statistici
 *   financiare reale (`total_price_ron - platform_fee_ron`), inventar complet,
 *   rezervări ca proprietar și chiriaș, plăți, dispute, recenzii (primite & scrise),
 *   facturi și jurnalul de audit administrativ.
 */
export interface AdminUserInspectionData {
  authorized: boolean;
  adminUserId: string | null;
  migration011Missing: boolean;
  isCurrentlyBanned: boolean;
  user:
    | (Profile & {
        role: UserRole;
        phone: string | null;
        company_cui: string | null;
        is_banned: boolean;
        banned_reason: string | null;
        banned_at: string | null;
        banned_until: string | null;
        admin_notes: string | null;
        is_currently_banned: boolean;
      })
    | null;
  payoutAccount: PayoutAccount | null;
  stats: {
    totalListings: number;
    activeListings: number;
    pausedListings: number;
    archivedListings: number;
    bookingsAsOwnerCount: number;
    bookingsAsRenterCount: number;
    completedBookingsCount: number;
    totalEarnedAsOwnerRon: number;
    totalSpentAsRenterRon: number;
    invoicesCount: number;
  };
  listings: ListingWithDetails[];
  bookingsAsOwner: AdminBookingRow[];
  bookingsAsRenter: AdminBookingRow[];
  payments: PaymentRecord[];
  disputes: AdminDisputeRow[];
  reviews: {
    received: Review[];
    written: Review[];
  };
  invoices: InvoiceRecord[];
  auditLogs: AdminAuditLog[];
}

/**
 * ============================================================================
 * Tipuri pentru Marketing & Growth Hub (Faza 19 / Migrația 012)
 * ============================================================================
 * Analogie C / Java:
 * - `PromoDiscountType`, `MarketingChannel`, `MarketingAudienceSegment` sunt
 *   echivalentul `enum`-urilor Java care constrâng valorile acceptate în DTO-uri
 *   și în constrângerile SQL `CHECK (...)`.
 * - `PromoCodeRecord` și `MarketingCampaignRecord` mapează 1-la-1 rândurile
 *   din tabelele `public.promo_codes` și `public.marketing_campaigns`.
 */
export type PromoDiscountType = "percent" | "fixed";

export interface PromoCodeRecord {
  id: string;
  code: string;
  description: string;
  discount_type: PromoDiscountType;
  discount_value: number;
  min_order_ron: number;
  max_uses: number | null;
  uses_count: number;
  category_slug: string | null;
  expires_at: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type MarketingChannel = "in_app" | "email" | "both";

export type MarketingAudienceSegment =
  | "all"
  | "individual"
  | "company"
  | "active_owners"
  | "city";

export type MarketingDeliveryMode = "resend" | "sandbox" | "in_app_only";

export interface MarketingCampaignRecord {
  id: string;
  title: string;
  subject: string;
  body: string;
  cta_label: string | null;
  cta_url: string | null;
  channel: MarketingChannel;
  audience_segment: MarketingAudienceSegment;
  audience_city: string | null;
  respect_opt_in: boolean;
  recipients_count: number;
  in_app_sent_count: number;
  email_sent_count: number;
  delivery_mode: MarketingDeliveryMode;
  created_by: string | null;
  created_at: string;
}

export interface MarketingAudienceRow {
  id: string;
  email: string | null;
  full_name: string;
  account_type: AccountType;
  city: string;
  marketing_opt_in: boolean;
  has_active_listings: boolean;
}

export interface PromoCodeValidationData {
  valid: boolean;
  code: string;
  discountRon: number;
  finalAmountRon: number;
  description: string;
  discountType: PromoDiscountType;
  discountValue: number;
}

export interface AdminMarketingData {
  authorized: boolean;
  migration012Missing: boolean;
  resendConfigured: boolean;
  emailMode: "resend" | "sandbox";
  promoCodes: PromoCodeRecord[];
  campaigns: MarketingCampaignRecord[];
  audience: {
    totalAudienceCount: number;
    optedInCount: number;
    activeOwnersCount: number;
    emailMode: "resend" | "sandbox";
    audienceRows: MarketingAudienceRow[];
  };
  audienceStats: {
    totalUsers: number;
    optInUsers: number;
    optOutUsers: number;
    individualUsers: number;
    companyUsers: number;
    activeOwners: number;
    byCity: {
      city: string;
      total: number;
      optIn: number;
    }[];
  };
  promoStats: {
    totalCodes: number;
    activeCodes: number;
    totalRedemptions: number;
    totalDiscountGivenRon: number;
  };
}
