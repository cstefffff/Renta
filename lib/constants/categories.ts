import type { CategorySlug } from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (MVP) — Nomenclatorul Oficial de Categorii (`lib/constants/categories.ts`)
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - În Java, ai folosi un `enum Category { SCULE_UNELTE("scule-unelte", "Scule & Unelte"), ... }`
 *   cu câmpuri asociate și metode getter.
 * - În Next.js, fișierele marcate cu `"use server"` pot exporta EXCLUSIV funcții
 *   `async` (deoarece compilatorul le transformă în endpoint-uri RPC). De aceea,
 *   constantele partajate între Server Actions și Componentele UI (Client/Server)
 *   se păstrează într-un modul separat din `lib/constants/`.
 */

/**
 * Lista oficială de chei de iconițe Lucide disponibile pentru categoriile
 * gestionate dinamic din Panoul Admin (`/admin` — v1.5.0).
 */
export const AVAILABLE_CATEGORY_ICON_KEYS = [
  { key: "wrench", label: "Cheie / Scule" },
  { key: "camera", label: "Cameră Foto/Video" },
  { key: "tent", label: "Cort / Camping" },
  { key: "party-popper", label: "Petrecere / Evenimente" },
  { key: "gamepad-2", label: "Gamepad / Gaming" },
  { key: "shirt", label: "Vestimentație / Ocazii" },
  { key: "bike", label: "Bicicletă / Sport" },
  { key: "package", label: "Pachet / Altele" },
  { key: "car", label: "Auto / Mobilitate" },
  { key: "home", label: "Casă & Grădină" },
  { key: "music", label: "Muzică & Audio" },
  { key: "laptop", label: "IT & Laptopuri" },
  { key: "hammer", label: "Construcții & Renovări" },
  { key: "sparkles", label: "Curățenie & Îngrijire" },
  { key: "dumbbell", label: "Fitness & Antrenament" },
  { key: "briefcase", label: "Office & Business" },
] as const;

export type CategoryIconKey = (typeof AVAILABLE_CATEGORY_ICON_KEYS)[number]["key"];

export interface CategoryOption {
  slug: CategorySlug;
  code: string;
  label: string;
  description: string;
  icon_key: CategoryIconKey;
  /** Override opțional de comision (%) din `platform_categories.commission_rate_pct` (Faza 18) */
  commissionRatePct?: number | null;
}

/**
 * Lista completă de categorii implicite (fallback) din catalogul RentA.
 */
export const LISTING_CATEGORIES: readonly CategoryOption[] = [
  {
    slug: "scule-unelte",
    code: "#CAT-01",
    label: "Scule & Unelte Bricolaj",
    description: "Bormașini, rotopercutoare, polizoare, scări, compresoare, aparate de sudură",
    icon_key: "wrench",
    commissionRatePct: null,
  },
  {
    slug: "foto-video",
    code: "#CAT-02",
    label: "Foto, Video & Audio",
    description: "Aparate mirrorless/DSLR, obiective, lumini studio, microfoane, drone",
    icon_key: "camera",
    commissionRatePct: null,
  },
  {
    slug: "camping-outdoor",
    code: "#CAT-03",
    label: "Camping & Outdoor",
    description: "Corturi, saci de dormit, lăzi frigorifice, suporturi auto/bicicletă",
    icon_key: "tent",
    commissionRatePct: null,
  },
  {
    slug: "evenimente-party",
    code: "#CAT-04",
    label: "Evenimente & Party",
    description: "Boxe active, proiectoare, mașini de fum, pavilioane, mese pliante",
    icon_key: "party-popper",
    commissionRatePct: null,
  },
  {
    slug: "electronice",
    code: "#CAT-05",
    label: "Electronice & Gaming",
    description: "Console PS5/Xbox, ochelari VR, proiectoare 4K, stații de energie portabile",
    icon_key: "gamepad-2",
    commissionRatePct: null,
  },
  {
    slug: "vestimentar",
    code: "#CAT-06",
    label: "Vestimentar & Ocazii",
    description: "Costume de gală, smochinguri, rochii de eveniment, echipamente tematice",
    icon_key: "shirt",
    commissionRatePct: null,
  },
  {
    slug: "sport-timp-liber",
    code: "#CAT-07",
    label: "Sport & Timp Liber",
    description: "Biciclete, plăci SUP/caiac, echipament schi/snowboard, role",
    icon_key: "bike",
    commissionRatePct: null,
  },
  {
    slug: "altele",
    code: "#CAT-08",
    label: "Alte Echipamente",
    description: "Aparate de curățat cu abur/presiune, dezumidificatoare, instrumente muzicale",
    icon_key: "package",
    commissionRatePct: null,
  },
] as const;

/**
 * Array simplu cu slug-urile valide, folosit pentru validare rapidă `O(1)` / `.includes()`
 * în Server Actions.
 */
export const VALID_CATEGORY_SLUGS: readonly string[] = LISTING_CATEGORIES.map(
  (cat) => cat.slug
);

/**
 * Verifică dacă un string primit din `FormData` este o categorie validă.
 */
export function isValidCategory(slug: string): slug is CategorySlug {
  return VALID_CATEGORY_SLUGS.includes(slug);
}

/**
 * Returnează eticheta lizibilă în română pentru un slug de categorie.
 */
export function getCategoryLabel(slug: string): string {
  const found = LISTING_CATEGORIES.find((c) => c.slug === slug);
  return found ? found.label : slug;
}

/**
 * Returnează codul tehnic de catalog (ex: `#CAT-01`) pentru un slug de categorie.
 */
export function getCategoryCode(slug: string): string {
  const found = LISTING_CATEGORIES.find((c) => c.slug === slug);
  return found ? found.code : "#CAT-00";
}
