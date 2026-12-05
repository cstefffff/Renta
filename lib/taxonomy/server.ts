import { createClient } from "@/lib/supabase/server";
import {
  LISTING_CATEGORIES,
  type CategoryOption as BaseCategoryOption,
} from "@/lib/constants/categories";
import {
  RENTA_CITIES,
  type PlatformCategory,
  type PlatformCity,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (v1.5.0 & Faza 18) — Serviciu Server-Side de Taxonomie Dinamică
 * (`lib/taxonomy/server.ts`)
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - Echivalentul unui `TaxonomyService` din Spring Boot care citește categoriile
 *   și orașele active din PostgreSQL (`public.platform_categories` și
 *   `public.platform_cities`).
 * - Include un mecanism dublu de fallback garantat (Circuit Breaker):
 *   1. Dacă coloana `commission_rate_pct` (din Migrația 011) nu există încă în DB
 *      (`42703` / `PGRST204`), re-interoghează automat `platform_categories` fără
 *      această coloană, păstrând categoriile dinamice din Migrația 010!
 *   2. Dacă tabelele din Migrația 010 lipsesc (`42P01` / `PGRST205`) sau Supabase
 *      nu este configurat, returnează nomenclatorul static derivat din
 *      `LISTING_CATEGORIES` și `RENTA_CITIES`.
 */

/**
 * Contract de categorie folosit în UI & server, extins cu `commissionRatePct`
 * (`null` => folosește comisionul implicit al platformei).
 */
export interface CategoryOption extends Omit<BaseCategoryOption, "commissionRatePct"> {
  commissionRatePct: number | null;
}

const FALLBACK_CITY_COUNTIES: Record<string, string> = {
  București: "Municipiul București",
  "Cluj-Napoca": "Cluj",
  Timișoara: "Timiș",
  Iași: "Iași",
  Brașov: "Brașov",
  Constanța: "Constanța",
  Sibiu: "Sibiu",
  Oradea: "Bihor",
};

function isMissingCommissionColumnError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    msg.includes("commission_rate_pct")
  );
}

function normalizeCategoryRow(row: Record<string, unknown>): PlatformCategory {
  const rawCommission = row.commission_rate_pct;
  const parsedCommission =
    rawCommission !== null &&
    rawCommission !== undefined &&
    Number.isFinite(Number(rawCommission))
      ? Number(rawCommission)
      : null;

  return {
    id: String(row.id),
    slug: String(row.slug),
    code: String(row.code ?? "#CAT-00"),
    label: String(row.label ?? ""),
    description: String(row.description ?? ""),
    icon_key: String(row.icon_key ?? "package"),
    sort_order: Number(row.sort_order ?? 100) || 0,
    is_active: Boolean(row.is_active ?? true),
    commission_rate_pct: parsedCommission,
  };
}

/**
 * Construiește lista statică de fallback din constantele aplicației.
 * Folosit atât când Migrația 010 lipsește, cât și în medii offline/demo.
 */
export function getFallbackTaxonomy(): {
  categories: PlatformCategory[];
  cities: PlatformCity[];
} {
  const categories: PlatformCategory[] = LISTING_CATEGORIES.map((cat, idx) => ({
    id: `fallback-cat-${cat.slug}`,
    slug: String(cat.slug),
    code: cat.code,
    label: cat.label,
    description: cat.description,
    icon_key: cat.icon_key,
    sort_order: (idx + 1) * 10,
    is_active: true,
    commission_rate_pct: cat.commissionRatePct ?? null,
  }));

  const cities: PlatformCity[] = RENTA_CITIES.map((name, idx) => ({
    id: `fallback-city-${idx + 1}`,
    name,
    county: FALLBACK_CITY_COUNTIES[name] ?? null,
    sort_order: (idx + 1) * 10,
    is_active: true,
  }));

  return { categories, cities };
}

/**
 * Returnează categoriile și orașele ACTIVE din baza de date Supabase,
 * ordonate după `sort_order ASC` și apoi alfabetic, cu fallback garantat
 * atât pentru lipsa coloanei `commission_rate_pct` (Migrația 011), cât și
 * pentru lipsa tabelelor (Migrația 010).
 */
export async function getActiveTaxonomy(): Promise<{
  categories: PlatformCategory[];
  cities: PlatformCity[];
}> {
  const fallback = getFallbackTaxonomy();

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
    const [categoriesRes, citiesRes] = await Promise.all([
      supabase
        .from("platform_categories")
        .select(
          "id, slug, code, label, description, icon_key, sort_order, is_active, commission_rate_pct"
        )
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("label", { ascending: true }),
      supabase
        .from("platform_cities")
        .select("id, name, county, sort_order, is_active")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
    ]);

    let categoryRows: Record<string, unknown>[] | null =
      !categoriesRes.error && Array.isArray(categoriesRes.data)
        ? (categoriesRes.data as Record<string, unknown>[])
        : null;

    // Fallback grațios: dacă Migrația 011 nu a fost rulată încă și lipsește
    // coloana `commission_rate_pct`, citim schema din Migrația 010.
    if (!categoryRows && isMissingCommissionColumnError(categoriesRes.error)) {
      const legacyCategoriesRes = await supabase
        .from("platform_categories")
        .select(
          "id, slug, code, label, description, icon_key, sort_order, is_active"
        )
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("label", { ascending: true });

      if (
        !legacyCategoriesRes.error &&
        Array.isArray(legacyCategoriesRes.data)
      ) {
        categoryRows = legacyCategoriesRes.data as Record<string, unknown>[];
      }
    }

    const categories: PlatformCategory[] =
      categoryRows && categoryRows.length > 0
        ? categoryRows.map(normalizeCategoryRow)
        : fallback.categories;

    const cities: PlatformCity[] =
      !citiesRes.error &&
      Array.isArray(citiesRes.data) &&
      citiesRes.data.length > 0
        ? citiesRes.data.map((row) => ({
            id: String(row.id),
            name: String(row.name ?? ""),
            county: row.county ? String(row.county) : null,
            sort_order: Number(row.sort_order ?? 100) || 0,
            is_active: Boolean(row.is_active ?? true),
          }))
        : fallback.cities;

    return { categories, cities };
  } catch {
    return fallback;
  }
}

/**
 * Returnează lista slug-urilor de categorii active pentru validare rapidă pe server.
 */
export async function getActiveCategorySlugs(): Promise<string[]> {
  const { categories } = await getActiveTaxonomy();
  return categories.map((cat) => cat.slug);
}

/**
 * Returnează lista numelor de orașe active pentru validare rapidă pe server.
 */
export async function getActiveCityNames(): Promise<string[]> {
  const { cities } = await getActiveTaxonomy();
  return cities.map((city) => city.name);
}
