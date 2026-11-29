import { createClient } from "@/lib/supabase/server";
import { LISTING_CATEGORIES } from "@/lib/constants/categories";
import {
  RENTA_CITIES,
  type PlatformCategory,
  type PlatformCity,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (v1.5.0) — Serviciu Server-Side de Taxonomie Dinamică
 * (`lib/taxonomy/server.ts`)
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - Echivalentul unui `TaxonomyService` din Spring Boot care citește categoriile
 *   și orașele active din PostgreSQL (`public.platform_categories` și
 *   `public.platform_cities`).
 * - Include un mecanism de fallback garantat (Circuit Breaker / default static):
 *   dacă Supabase nu este configurat, dacă Migrația `010_dynamic_taxonomy.sql`
 *   nu a fost rulată încă (SQLSTATE `42P01` / PostgREST `PGRST205`), sau dacă
 *   tabelele sunt goale, returnează instantaneu nomenclatorul implicit derivat
 *   din `LISTING_CATEGORIES` și `RENTA_CITIES` — zero erori în UI sau server!
 */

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
 * ordonate după `sort_order ASC` și apoi alfabetic, cu fallback garantat.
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
          "id, slug, code, label, description, icon_key, sort_order, is_active"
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

    const categories: PlatformCategory[] =
      !categoriesRes.error &&
      Array.isArray(categoriesRes.data) &&
      categoriesRes.data.length > 0
        ? categoriesRes.data.map((row) => ({
            id: String(row.id),
            slug: String(row.slug),
            code: String(row.code ?? "#CAT-00"),
            label: String(row.label ?? ""),
            description: String(row.description ?? ""),
            icon_key: String(row.icon_key ?? "package"),
            sort_order: Number(row.sort_order ?? 100) || 0,
            is_active: Boolean(row.is_active ?? true),
          }))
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
