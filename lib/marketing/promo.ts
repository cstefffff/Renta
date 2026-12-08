import type {
  MarketingAudienceSegment,
  MarketingChannel,
  PromoCodeRecord,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (Faza 19 / M19.1) — Funcții Pure Marketing, Cupoane & UTM
 * (`lib/marketing/promo.ts`)
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - Acest fișier este echivalentul unei clase utilitare `public final class PromoUtils`
 *   din Java (doar metode `public static`, fără stare internă și fără I/O către
 *   baza de date).
 * - Pentru că funcțiile sunt 100% pure (aceleași argumente => exact același
 *   rezultat, inclusiv data de referință `now` injectabilă ca parametru), pot fi
 *   testate unitar cu Vitest fără mock-uri de Supabase sau rețea și pot fi
 *   refolosite atât în Server Actions, cât și în previzualizările din UI.
 */

export interface PromoEvaluationResult {
  /** `true` dacă codul promoțional respectă toate regulile de eligibilitate */
  valid: boolean;
  /** Mesaj lizibil în limba română care explică de ce codul a fost respins */
  reason?: string;
  /** Valoarea reducerii calculate în RON (rotunjită la 2 zecimale) */
  discountRon: number;
  /** Suma finală de plată după aplicarea reducerii în RON (protejată >= 0) */
  finalAmountRon: number;
}

export interface UtmUrlParams {
  /** Domeniul de bază (implicit `https://www.rent-a.ro`) */
  baseUrl?: string;
  /** Calea destinație din aplicație (ex. `/catalog` sau `/catalog?category=foto-video`) */
  path: string;
  /** Sursa traficului (`utm_source`, ex. `newsletter`, `instagram`, `facebook`) */
  source: string;
  /** Mediul de distribuție (`utm_medium`, ex. `email`, `social`, `cpc`) */
  medium: string;
  /** Numele campaniei (`utm_campaign`, ex. `primavara_2026`) */
  campaign: string;
  /** Variantă opțională de creativ/link (`utm_content`, ex. `banner_top`) */
  content?: string;
}

export interface MarketingTemplate {
  id: string;
  name: string;
  badge: string;
  title: string;
  subject: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  recommendedChannel: MarketingChannel;
  recommendedSegment: MarketingAudienceSegment;
}

const DEFAULT_BASE_URL = "https://www.rent-a.ro";

/**
 * Rotunjește determinist o sumă în RON la 2 zecimale.
 */
function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Normalizează un cod promoțional introdus de utilizator:
 * - elimină spațiile de la capete (`trim`)
 * - convertește la majuscule (`toUpperCase`)
 * - păstrează strict caracterele permise de constrângerea SQL: `[A-Z0-9_-]`
 *
 * Analogie C: o filtrare caracter cu caracter într-un buffer nou, păstrând
 * doar `isalnum(c) || c == '_' || c == '-'` după `toupper(c)`.
 */
export function normalizePromoCode(raw: string): string {
  if (typeof raw !== "string") {
    return "";
  }
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
}

/**
 * Evaluează eligibilitatea unui cod promoțional și calculează reducerea în RON.
 *
 * Reguli verificate în ordine:
 * 1. Suma de închiriere validă (`> 0`)
 * 2. Activ (`promo.is_active === true`)
 * 3. Neexpirat (`promo.expires_at` lipsește sau este în viitor față de `now`)
 * 4. Sub limita de utilizări (`promo.max_uses === null` sau `uses_count < max_uses`)
 * 5. Eligibil pe categorie (`promo.category_slug` lipsește sau corespunde cu `categorySlug`)
 * 6. Prag comandă minimă (`rentalAmountRon >= promo.min_order_ron`)
 */
export function evaluatePromoCode(
  promo: PromoCodeRecord,
  rentalAmountRon: number,
  categorySlug?: string | null,
  now: Date = new Date()
): PromoEvaluationResult {
  if (!Number.isFinite(rentalAmountRon) || rentalAmountRon <= 0) {
    return {
      valid: false,
      reason: "Suma de închiriere trebuie să fie mai mare decât 0 RON.",
      discountRon: 0,
      finalAmountRon: 0,
    };
  }

  const baseAmount = roundCurrency(rentalAmountRon);

  if (!promo.is_active) {
    return {
      valid: false,
      reason: "Acest cod promoțional nu mai este activ.",
      discountRon: 0,
      finalAmountRon: baseAmount,
    };
  }

  if (promo.expires_at) {
    const expiresAtMs = new Date(promo.expires_at).getTime();
    if (!Number.isNaN(expiresAtMs) && expiresAtMs <= now.getTime()) {
      return {
        valid: false,
        reason: "Codul promoțional a expirat.",
        discountRon: 0,
        finalAmountRon: baseAmount,
      };
    }
  }

  if (promo.max_uses !== null && promo.uses_count >= promo.max_uses) {
    return {
      valid: false,
      reason: "Codul promoțional a atins limita maximă de utilizări.",
      discountRon: 0,
      finalAmountRon: baseAmount,
    };
  }

  const requiredCategory = promo.category_slug?.trim().toLowerCase() ?? "";
  if (requiredCategory.length > 0) {
    const currentCategory = categorySlug?.trim().toLowerCase() ?? "";
    if (currentCategory !== requiredCategory) {
      return {
        valid: false,
        reason: `Acest cod este valabil doar pentru categoria „${promo.category_slug}”.`,
        discountRon: 0,
        finalAmountRon: baseAmount,
      };
    }
  }

  const minOrder = Number(promo.min_order_ron ?? 0);
  if (Number.isFinite(minOrder) && minOrder > 0 && baseAmount < minOrder) {
    return {
      valid: false,
      reason: `Comanda minimă pentru acest cod este de ${minOrder.toFixed(2)} RON.`,
      discountRon: 0,
      finalAmountRon: baseAmount,
    };
  }

  const discountValue = Number(promo.discount_value ?? 0);
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    return {
      valid: false,
      reason: "Valoarea reducerii codului promoțional este invalidă.",
      discountRon: 0,
      finalAmountRon: baseAmount,
    };
  }

  let discountRon: number;
  if (promo.discount_type === "percent") {
    const clampedPct = Math.min(100, Math.max(0, discountValue));
    discountRon = Math.round(baseAmount * (clampedPct / 100) * 100) / 100;
  } else {
    discountRon = Math.min(baseAmount, roundCurrency(discountValue));
  }

  discountRon = Math.max(0, Math.min(baseAmount, discountRon));
  const finalAmountRon = Math.max(
    0,
    Math.round((baseAmount - discountRon) * 100) / 100
  );

  return {
    valid: true,
    discountRon,
    finalAmountRon,
  };
}

/**
 * Curăță o valoare UTM (trim, lowercase, spații convertite în underscore).
 */
function normalizeUtmValue(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "_");
}

/**
 * Construiește un URL complet cu parametri UTM (`utm_source`, `utm_medium`,
 * `utm_campaign` și opțional `utm_content`), păstrând eventualii parametri de
 * query deja prezenți în `path` (ex. `?category=scule-unelte`).
 */
export function buildMarketingUtmUrl(params: UtmUrlParams): string {
  const rawBase = params.baseUrl?.trim() || DEFAULT_BASE_URL;
  let safeBase = DEFAULT_BASE_URL;
  try {
    const parsedBase = new URL(
      /^https?:\/\//i.test(rawBase) ? rawBase : `https://${rawBase}`
    );
    safeBase = parsedBase.origin;
  } catch {
    safeBase = DEFAULT_BASE_URL;
  }

  const rawPath = params.path?.trim() || "/";
  // Prevenim protocol-relative (`//evil.com`), backslash (`/\evil.com`) și inputuri
  // malformate care ar suprascrie originea sau ar arunca TypeError în React `useMemo`.
  let url: URL;
  try {
    if (
      rawPath.startsWith("//") ||
      rawPath.startsWith("/\\") ||
      /[\u0000-\u001F\u007F]/.test(rawPath)
    ) {
      url = new URL("/", safeBase);
    } else if (/^https?:\/\//i.test(rawPath)) {
      const candidate = new URL(rawPath);
      url =
        candidate.origin === safeBase
          ? candidate
          : new URL("/", safeBase);
    } else {
      const normalizedPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
      const candidate = new URL(normalizedPath, safeBase);
      url =
        candidate.origin === safeBase
          ? candidate
          : new URL("/", safeBase);
    }
  } catch {
    url = new URL("/", safeBase);
  }

  const source = normalizeUtmValue(params.source ?? "");
  const medium = normalizeUtmValue(params.medium ?? "");
  const campaign = normalizeUtmValue(params.campaign ?? "");
  const content = params.content ? normalizeUtmValue(params.content) : "";

  if (source) url.searchParams.set("utm_source", source);
  if (medium) url.searchParams.set("utm_medium", medium);
  if (campaign) url.searchParams.set("utm_campaign", campaign);
  if (content) url.searchParams.set("utm_content", content);

  return url.toString();
}

/**
 * 4 șabloane predefinite de campanii în limba română pentru Marketing Hub (`/admin`).
 */
export const MARKETING_TEMPLATES: readonly MarketingTemplate[] = [
  {
    id: "seasonal_launch",
    name: "Lansare / Ofertă sezonieră",
    badge: "Sezonier",
    title: "Începe sezonul proiectelor cu 15% reducere pe RentA",
    subject: "15% reducere la următoarea ta închiriere pe RentA",
    body: "Pregătești un proiect nou, o ieșire în natură sau o ședință foto? Închiriază exact echipamentul de care ai nevoie de la proprietari verificați și firme locale, cu garanție protejată în escrow. Folosește codul promoțional din campanie direct la checkout!",
    ctaLabel: "Explorează catalogul",
    ctaUrl: "/catalog",
    recommendedChannel: "both",
    recommendedSegment: "all",
  },
  {
    id: "reactivate_owners",
    name: "Reactivare proprietari",
    badge: "Supply / Proprietari",
    title: "Cerere ridicată în orașul tău — actualizează-ți inventarul RentA",
    subject: "Echipamentele tale pot genera venit suplimentar săptămâna aceasta",
    body: "În ultimele zile, numărul căutărilor de scule, echipamente foto-video și articole de camping a crescut semnificativ. Verifică disponibilitatea anunțurilor tale sau adaugă un obiect nou pentru a primi rezervări cu plată securizată.",
    ctaLabel: "Publică sau actualizează un anunț",
    ctaUrl: "/adauga-anunt",
    recommendedChannel: "both",
    recommendedSegment: "active_owners",
  },
  {
    id: "b2b_companies",
    name: "Campanie Business / Firme",
    badge: "B2B / Firme",
    title: "Crește vizibilitatea flotei tale de închirieri cu RentA Business",
    subject: "RentA Business: comenzi noi și facturare simplificată pentru firma ta",
    body: "Firmele verificate KYB pe RentA primesc insigna de încredere în catalog, protecție prin protocol foto la predare/primire și evidență automată a rezervărilor. Actualizează-ți catalogul firmei pentru a atrage clienți noi din zona ta.",
    ctaLabel: "Gestionează inventarul firmei",
    ctaUrl: "/dashboard/listings",
    recommendedChannel: "email",
    recommendedSegment: "company",
  },
  {
    id: "weekend_promo",
    name: "Cod promoțional weekend",
    badge: "Promo Weekend",
    title: "Ofertă de weekend: reducere instant la rezervări pe RentA",
    subject: "Reducere specială de weekend — rezervă echipamentul dorit acum",
    body: "Profită de oferta activă până duminică seară! Alege obiectul dorit din catalog, introdu codul promoțional în formularul de rezervare și beneficiezi imediat de reducere la suma de închiriere. Locurile sunt limitate.",
    ctaLabel: "Vezi ofertele disponibile",
    ctaUrl: "/catalog",
    recommendedChannel: "in_app",
    recommendedSegment: "all",
  },
] as const;
