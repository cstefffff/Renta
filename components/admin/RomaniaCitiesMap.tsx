"use client";

import { useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  Info,
  Loader2,
  Map as MapIcon,
  MapPin,
  MousePointerClick,
  Package,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  ALL_ROMANIA_CITIES,
  getRomaniaCountyRegions,
  normalizeCityKey,
  projectRomaniaPoint,
  ROMANIA_MAP_VIEWBOX,
  type RomaniaCountyRegion,
} from "@/lib/constants/romania-map";
import type { PlatformCity } from "@/lib/types/database";

/**
 * ============================================================================
 * RentA — Hartă Interactivă a României cu Zone Delimitate & Catalog Complet
 * (`components/admin/RomaniaCitiesMap.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Componentă Client React ("View Controller"): nu apelează direct Supabase,
 *   ci primește starea curentă `cities` din `AdminDashboardClient` și declanșează
 *   callback-ul asincron `onToggleCity` (analog unui `Consumer<MapCityTogglePayload>`).
 * - Geometria hărții (cele 41 de contururi reale ale județelor României) este
 *   pre-calculată o singură dată la încărcarea modulului (`static final` în Java),
 *   evitând orice recalculare la re-randările React (hover, click, căutare).
 */

export interface MapCityTogglePayload {
  existingCity?: PlatformCity;
  name: string;
  county: string;
  nextActive: boolean;
  sortOrder: number;
}

interface RomaniaCitiesMapProps {
  cities: PlatformCity[];
  listingsByCity: Record<string, number>;
  migration010Missing?: boolean;
  onToggleCity: (cityData: MapCityTogglePayload) => Promise<void>;
  busyCityKey: string | null;
}

interface IndexedCountyRegion extends RomaniaCountyRegion {
  key: string;
  countyKey: string;
}

interface SearchableCityEntry {
  key: string;
  name: string;
  county: string;
  isCountySeat: boolean;
  defaultSortOrder: number;
  regionKey: string | null;
}

// ============================================================================
// Constante pre-calculate determinist la nivel de modul (O(1) la randare)
// ============================================================================
const COUNTY_REGIONS: readonly IndexedCountyRegion[] =
  getRomaniaCountyRegions().map((region) => ({
    ...region,
    key: normalizeCityKey(region.city.name),
    countyKey: normalizeCityKey(region.city.county),
  }));

const SEAT_KEY_SET: ReadonlySet<string> = new Set(
  COUNTY_REGIONS.map((region) => region.key)
);

// Dicționar `countyKey -> regionKey` pentru a colora zona județului și atunci
// când se activează o localitate non-reședință (ex: Sinaia -> Prahova -> Ploiești).
const REGION_KEY_BY_COUNTY_KEY: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const region of COUNTY_REGIONS) {
    map.set(region.countyKey, region.key);
  }
  // Județul Ilfov și Bucureștiul împart zona metropolitană București pe hartă
  map.set("ilfov", "bucuresti");
  map.set("bucuresti", "bucuresti");
  map.set("municipiul bucuresti", "bucuresti");
  return map;
})();

const CATALOG_COUNTY_BY_CITY_KEY: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const item of ALL_ROMANIA_CITIES) {
    map.set(item.key, item.county);
  }
  return map;
})();

// Linii discrete de graticulă cartografică (paralele și meridiane reale)
const GRATICULE_LATS = [44, 45, 46, 47, 48] as const;
const GRATICULE_LNGS = [21, 22, 23, 24, 25, 26, 27, 28, 29] as const;

const MAX_SEARCH_RESULTS = 24;

function resolveRegionKeyForCounty(county?: string | null): string | null {
  const countyKey = normalizeCityKey(county ?? "");
  if (!countyKey) return null;
  return REGION_KEY_BY_COUNTY_KEY.get(countyKey) ?? null;
}

function formatCountyDisplay(county: string): string {
  const clean = county.trim();
  if (!clean) return "România";
  if (clean.toLowerCase().startsWith("municipiul")) {
    return clean;
  }
  return `Județul ${clean}`;
}

function formatListingsCount(count: number): string {
  if (count === 1) return "1 anunț în catalog";
  return `${count} anunțuri în catalog`;
}

export function RomaniaCitiesMap({
  cities,
  listingsByCity,
  migration010Missing = false,
  onToggleCity,
  busyCityKey,
}: RomaniaCitiesMapProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [hoveredRegionKey, setHoveredRegionKey] = useState<string | null>(null);
  const [selectedRegionKey, setSelectedRegionKey] =
    useState<string>("bucuresti");

  // Index O(1) din lista `platform_cities` după cheia normalizată fără diacritice
  // (echivalentul unui `HashMap<String, PlatformCity>` în Java)
  const cityByKey = useMemo(() => {
    const lookup = new Map<string, PlatformCity>();
    for (const city of cities) {
      const key = normalizeCityKey(city.name);
      if (key && !lookup.has(key)) {
        lookup.set(key, city);
      }
    }
    return lookup;
  }, [cities]);

  // Lista completă de căutare: toate cele ~220+ orașe din catalogul României +
  // eventuale localități custom deja salvate în `platform_cities`.
  const searchableCities = useMemo<SearchableCityEntry[]>(() => {
    const seen = new Set<string>();
    const list: SearchableCityEntry[] = [];

    for (const entry of ALL_ROMANIA_CITIES) {
      seen.add(entry.key);
      const regionKey = entry.isCountySeat
        ? entry.key
        : resolveRegionKeyForCounty(entry.county);
      list.push({
        key: entry.key,
        name: entry.name,
        county: entry.county,
        isCountySeat: entry.isCountySeat,
        defaultSortOrder: entry.defaultSortOrder,
        regionKey,
      });
    }

    for (const dbCity of cities) {
      const key = normalizeCityKey(dbCity.name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        name: dbCity.name,
        county: dbCity.county ?? "",
        isCountySeat: false,
        defaultSortOrder: dbCity.sort_order ?? 900,
        regionKey: resolveRegionKeyForCounty(dbCity.county),
      });
    }

    return list;
  }, [cities]);

  // Orașe suplimentare ACTIVE din `platform_cities` care nu sunt reședințe de județ
  // (ex: Sinaia, Turda, Mediaș, Mamaia sau localități adăugate custom).
  const extraActiveCities = useMemo(() => {
    return cities
      .filter((city) => city.is_active && !SEAT_KEY_SET.has(normalizeCityKey(city.name)))
      .sort(
        (a, b) =>
          a.sort_order - b.sort_order || a.name.localeCompare(b.name, "ro")
      );
  }, [cities]);

  // Mapăm localitățile active non-reședință pe zona județului lor de pe hartă,
  // astfel încât o zonă să devină verde RentA și când are orașe active din acel județ.
  const extraActiveByRegionKey = useMemo(() => {
    const map = new Map<string, PlatformCity[]>();
    for (const city of extraActiveCities) {
      const cityKey = normalizeCityKey(city.name);
      const effectiveCounty =
        city.county || CATALOG_COUNTY_BY_CITY_KEY.get(cityKey) || "";
      const regionKey = resolveRegionKeyForCounty(effectiveCounty);
      if (!regionKey) continue;
      const list = map.get(regionKey) ?? [];
      list.push(city);
      map.set(regionKey, list);
    }
    return map;
  }, [extraActiveCities]);

  // Contor live: câte dintre cele 41 de reședințe de județ sunt active
  const activeSeatsCount = useMemo(() => {
    let count = 0;
    for (const region of COUNTY_REGIONS) {
      if (cityByKey.get(region.key)?.is_active) {
        count += 1;
      }
    }
    return count;
  }, [cityByKey]);

  const trimmedQuery = searchQuery.trim();
  const normalizedQuery = useMemo(
    () => normalizeCityKey(trimmedQuery),
    [trimmedQuery]
  );

  // Rezultatele căutării în TOATE orașele României (~220+) + orașe custom din DB
  const matchedCities = useMemo(() => {
    if (!normalizedQuery) return [];

    const filtered = searchableCities.filter((item) => {
      const countyKey = normalizeCityKey(item.county);
      return (
        item.key.includes(normalizedQuery) ||
        countyKey.includes(normalizedQuery)
      );
    });

    // Prioritizare naturală: potrivire exactă -> prefix -> reședință -> activ -> alfabetic
    return filtered.sort((a, b) => {
      const aExact = a.key === normalizedQuery ? 0 : 1;
      const bExact = b.key === normalizedQuery ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;

      const aStarts = a.key.startsWith(normalizedQuery) ? 0 : 1;
      const bStarts = b.key.startsWith(normalizedQuery) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;

      if (a.isCountySeat !== b.isCountySeat) {
        return a.isCountySeat ? -1 : 1;
      }

      const aActive = cityByKey.get(a.key)?.is_active ? 0 : 1;
      const bActive = cityByKey.get(b.key)?.is_active ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;

      return a.name.localeCompare(b.name, "ro");
    });
  }, [normalizedQuery, searchableCities, cityByKey]);

  // Verificăm dacă textul căutat există deja exact (ca să arătăm butonul de adăugare custom)
  const hasExactCatalogOrDbMatch = useMemo(() => {
    if (!normalizedQuery) return true;
    return searchableCities.some((item) => item.key === normalizedQuery);
  }, [normalizedQuery, searchableCities]);

  // Setul regiunilor de pe hartă evidențiate de căutarea curentă (include și județul
  // localităților non-reședință găsite, ex: căutarea "Sinaia" evidențiază Prahova)
  const matchedRegionKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const item of matchedCities) {
      if (item.regionKey) {
        set.add(item.regionKey);
      }
    }
    return set;
  }, [matchedCities]);

  // Determinăm zona afișată în cardul informativ de sub hartă
  // (prioritate: hover > rezultat căutare > selecție > București)
  const inspectedRegion = useMemo<IndexedCountyRegion>(() => {
    if (hoveredRegionKey) {
      const hovered = COUNTY_REGIONS.find((r) => r.key === hoveredRegionKey);
      if (hovered) return hovered;
    }
    if (normalizedQuery && matchedRegionKeySet.size > 0) {
      if (matchedRegionKeySet.has(selectedRegionKey)) {
        const selected = COUNTY_REGIONS.find(
          (r) => r.key === selectedRegionKey
        );
        if (selected) return selected;
      }
      const firstRegionKey = matchedCities.find((c) => c.regionKey)?.regionKey;
      if (firstRegionKey) {
        const firstRegion = COUNTY_REGIONS.find(
          (r) => r.key === firstRegionKey
        );
        if (firstRegion) return firstRegion;
      }
    }
    const selected = COUNTY_REGIONS.find((r) => r.key === selectedRegionKey);
    return selected ?? COUNTY_REGIONS[0];
  }, [
    hoveredRegionKey,
    normalizedQuery,
    matchedRegionKeySet,
    matchedCities,
    selectedRegionKey,
  ]);

  // Ordinea de randare a pin-urilor în SVG (painter's algorithm):
  // 1. inactive -> 2. active -> 3. căutare -> 4. selectat -> 5. hovered (mereu deasupra!)
  const orderedPinRegions = useMemo(() => {
    const getPriority = (region: IndexedCountyRegion): number => {
      if (region.key === hoveredRegionKey) return 5;
      if (region.key === selectedRegionKey) return 4;
      if (matchedRegionKeySet.has(region.key)) return 3;
      if (
        cityByKey.get(region.key)?.is_active ||
        (extraActiveByRegionKey.get(region.key)?.length ?? 0) > 0
      ) {
        return 2;
      }
      return 1;
    };

    return [...COUNTY_REGIONS].sort(
      (a, b) => getPriority(a) - getPriority(b)
    );
  }, [
    hoveredRegionKey,
    selectedRegionKey,
    matchedRegionKeySet,
    cityByKey,
    extraActiveByRegionKey,
  ]);

  // Click pe o zonă / pin de reședință de județ de pe hartă
  async function handleRegionInteraction(region: IndexedCountyRegion) {
    setSelectedRegionKey(region.key);
    if (migration010Missing || busyCityKey !== null) {
      return;
    }

    const existingCity = cityByKey.get(region.key);
    const currentlyActive = Boolean(existingCity?.is_active);

    await onToggleCity({
      existingCity,
      name: region.city.name,
      county: region.city.county,
      nextActive: !currentlyActive,
      sortOrder: existingCity?.sort_order ?? region.city.defaultSortOrder,
    });
  }

  // Click pe orice localitate din rezultatele căutării (reședință sau non-reședință)
  async function handleCatalogCityToggle(entry: SearchableCityEntry) {
    if (entry.regionKey) {
      setSelectedRegionKey(entry.regionKey);
    }
    if (migration010Missing || busyCityKey !== null) {
      return;
    }

    const existingCity = cityByKey.get(entry.key);
    const currentlyActive = Boolean(existingCity?.is_active);

    await onToggleCity({
      existingCity,
      name: existingCity?.name ?? entry.name,
      county: existingCity?.county || entry.county,
      nextActive: !currentlyActive,
      sortOrder: existingCity?.sort_order ?? entry.defaultSortOrder,
    });
  }

  // Adăugare & activare rapidă pentru o localitate custom care nu apare în catalog
  async function handleAddCustomCity() {
    if (
      migration010Missing ||
      busyCityKey !== null ||
      trimmedQuery.length < 2
    ) {
      return;
    }

    const key = normalizeCityKey(trimmedQuery);
    const existingCity = cityByKey.get(key);

    await onToggleCity({
      existingCity,
      name: existingCity?.name ?? trimmedQuery,
      county: existingCity?.county ?? "",
      nextActive: true,
      sortOrder: existingCity?.sort_order ?? 900,
    });
    setSearchQuery("");
  }

  // Dezactivare rapidă din banda „Alte localități active”
  async function handleDeactivateExtraCity(city: PlatformCity) {
    if (migration010Missing || busyCityKey !== null) {
      return;
    }

    await onToggleCity({
      existingCity: city,
      name: city.name,
      county: city.county ?? "",
      nextActive: false,
      sortOrder: city.sort_order,
    });
  }

  const inspectedExisting = cityByKey.get(inspectedRegion.key);
  const inspectedIsActive = Boolean(inspectedExisting?.is_active);
  const inspectedExtraCities =
    extraActiveByRegionKey.get(inspectedRegion.key) ?? [];
  const inspectedListingsCount = listingsByCity[inspectedRegion.key] ?? 0;
  const inspectedIsBusy = busyCityKey === inspectedRegion.key;

  const visibleSearchResults = matchedCities.slice(0, MAX_SEARCH_RESULTS);
  const hiddenSearchResultsCount = Math.max(
    0,
    matchedCities.length - visibleSearchResults.length
  );
  const showCustomAddButton =
    trimmedQuery.length >= 2 && !hasExactCatalogOrDbMatch;

  return (
    <section
      aria-label="Hartă Interactivă România pentru Activarea Orașelor"
      className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-sm space-y-3.5"
    >
      {/* Antet compact: titlu + contor live + căutare în toate orașele României */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0 mt-0.5">
            <MapIcon
              className="w-4 h-4 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display font-bold text-base sm:text-lg text-ink leading-tight">
                Hartă Interactivă România
              </h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 font-mono text-[11px] font-semibold">
                <MapPin
                  className="w-3 h-3 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>{activeSeatsCount} / 41 reședințe active</span>
              </span>
              {extraActiveCities.length > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full border border-emerald-200/80 bg-emerald-50/50 text-emerald-800 font-mono text-[11px] font-medium">
                  +{extraActiveCities.length}{" "}
                  {extraActiveCities.length === 1
                    ? "altă localitate"
                    : "alte localități"}
                </span>
              )}
            </div>
            <p className="text-xs text-ink-muted mt-0.5">
              Click direct pe orice județ de pe hartă sau caută din peste 220 de
              orașe și stațiuni din România pentru activare instantă.
            </p>
          </div>
        </div>

        {/* Căutare extinsă în toate localitățile României */}
        <div className="relative w-full lg:w-72 shrink-0">
          <Search
            className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Caută oraș, stațiune sau județ..."
            aria-label="Caută oraș sau județ în România"
            className="w-full bg-slate-50/70 focus:bg-white border border-slate-200 rounded-xl pl-8 pr-8 py-2 text-base sm:text-xs text-ink placeholder:text-ink-muted/75 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Șterge căutarea de pe hartă"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              <X
                className="w-3.5 h-3.5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      </div>

      {/* Rezultate rapide de căutare (toate orașele României + adăugare localitate custom) */}
      {normalizedQuery.length > 0 && (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 space-y-2.5">
          {visibleSearchResults.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-ink-muted mr-1">
                Rezultate ({matchedCities.length}):
              </span>
              {visibleSearchResults.map((entry) => {
                const isActive = Boolean(cityByKey.get(entry.key)?.is_active);
                const isBusy = busyCityKey === entry.key;
                const count = listingsByCity[entry.key] ?? 0;

                return (
                  <button
                    key={entry.key}
                    type="button"
                    disabled={migration010Missing || busyCityKey !== null}
                    onMouseEnter={() => {
                      if (entry.regionKey) {
                        setHoveredRegionKey(entry.regionKey);
                      }
                    }}
                    onMouseLeave={() =>
                      setHoveredRegionKey((prev) =>
                        prev === entry.regionKey ? null : prev
                      )
                    }
                    onClick={() => void handleCatalogCityToggle(entry)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                      isActive
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100/70"
                        : "bg-white border-slate-200 text-ink hover:border-emerald-300 hover:bg-emerald-50/50"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isActive ? "bg-[#109E82]" : "bg-slate-400"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="font-semibold">{entry.name}</span>
                    {entry.county && (
                      <span className="text-[11px] text-ink-muted">
                        ({entry.county})
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.2 rounded-full ${
                        isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-ink-muted"
                      }`}
                    >
                      {isActive ? "Activ" : "Inactiv"}
                    </span>
                    {count > 0 && (
                      <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-white/90 border border-slate-200/80 text-ink-muted">
                        {count}
                      </span>
                    )}
                    {isBusy && (
                      <Loader2
                        className="w-3 h-3 animate-spin text-ochre shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}

              {hiddenSearchResultsCount > 0 && (
                <span className="text-[11px] text-ink-muted px-1">
                  +{hiddenSearchResultsCount} alte potriviri — rafinează căutarea
                </span>
              )}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">
              Nu am găsit localitatea „
              <span className="font-semibold text-ink">{trimmedQuery}</span>” în
              catalogul implicit al României.
            </p>
          )}

          {showCustomAddButton && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
              <span className="text-[11px] text-ink-muted">
                Vrei să activezi o localitate nouă care nu este în listă?
              </span>
              <button
                type="button"
                disabled={migration010Missing || busyCityKey !== null}
                onClick={() => void handleAddCustomCity()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busyCityKey === normalizedQuery ? (
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                ) : (
                  <Plus
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                )}
                <span>Adaugă și activează „{trimmedQuery}”</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Container SVG responsive cu cele 41 de județe reale ale României */}
      <div className="bg-slate-50/70 rounded-2xl border border-slate-200/70 p-2 sm:p-3 relative overflow-hidden">
        <svg
          viewBox={`0 0 ${ROMANIA_MAP_VIEWBOX.width} ${ROMANIA_MAP_VIEWBOX.height}`}
          role="img"
          aria-label="Harta interactivă a României cu 41 de zone delimitate pe județe"
          className="w-full h-auto max-h-[460px] mx-auto block select-none"
        >
          <defs>
            <filter
              id="romania-outline-shadow"
              x="-4%"
              y="-4%"
              width="108%"
              height="112%"
            >
              <feDropShadow
                dx="0"
                dy="3"
                stdDeviation="4"
                floodColor="#0F172A"
                floodOpacity="0.06"
              />
            </filter>
          </defs>

          {/* Graticulă cartografică discretă (paralele și meridiane reale) */}
          <g aria-hidden="true">
            {GRATICULE_LATS.map((lat) => {
              const p1 = projectRomaniaPoint(lat, 20.1);
              const p2 = projectRomaniaPoint(lat, 29.85);
              return (
                <line
                  key={`lat-${lat}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#E2E8F0"
                  strokeWidth={0.8}
                  strokeDasharray="3 6"
                  strokeOpacity={0.75}
                />
              );
            })}
            {GRATICULE_LNGS.map((lng) => {
              const p1 = projectRomaniaPoint(48.35, lng);
              const p2 = projectRomaniaPoint(43.55, lng);
              return (
                <line
                  key={`lng-${lng}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#E2E8F0"
                  strokeWidth={0.8}
                  strokeDasharray="3 6"
                  strokeOpacity={0.75}
                />
              );
            })}
          </g>

          {/* Strat de bază: umbra fină și granița exterioară unitară a României */}
          <g filter="url(#romania-outline-shadow)" aria-hidden="true">
            {COUNTY_REGIONS.map((region) => (
              <path
                key={`shadow-${region.key}`}
                d={region.path}
                fill="#FFFFFF"
                fillRule="nonzero"
                stroke="#94A3B8"
                strokeWidth={2.4}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
          </g>

          {/* Stratul 1: Cele 41 de județe reale (inactive -> active -> hover/căutate deasupra) */}
          <g>
            {[...COUNTY_REGIONS]
              .sort((a, b) => {
                const score = (r: IndexedCountyRegion) => {
                  const isH = hoveredRegionKey === r.key;
                  const isM =
                    normalizedQuery.length > 0 && matchedRegionKeySet.has(r.key);
                  if (isH) return 4;
                  if (isM) return 3;
                  const isAct =
                    Boolean(cityByKey.get(r.key)?.is_active) ||
                    (extraActiveByRegionKey.get(r.key)?.length ?? 0) > 0;
                  if (isAct) return 2;
                  if (selectedRegionKey === r.key) return 1;
                  return 0;
                };
                return score(a) - score(b);
              })
              .map((region) => {
                const isSeatActive = Boolean(cityByKey.get(region.key)?.is_active);
                const extraInRegion = extraActiveByRegionKey.get(region.key) ?? [];
                const isRegionActive = isSeatActive || extraInRegion.length > 0;
                const isHovered = hoveredRegionKey === region.key;
                const isSelected = selectedRegionKey === region.key;
                const isMatched =
                  normalizedQuery.length > 0 &&
                  matchedRegionKeySet.has(region.key);
                const isDimmed =
                  normalizedQuery.length > 0 && !isMatched && !isHovered;

                const fill = isRegionActive
                  ? isHovered || isMatched
                    ? "#BBE9DC"
                    : "#D4F1E8"
                  : isHovered || isMatched
                    ? "#ECFDF5"
                    : "#FFFFFF";

                const stroke = isRegionActive
                  ? "#109E82"
                  : isHovered || isMatched
                    ? "#109E82"
                    : "#CBD5E1";

                const strokeWidth = isRegionActive
                  ? isHovered || isSelected || isMatched
                    ? 1.75
                    : 1.4
                  : isHovered || isMatched
                    ? 1.4
                    : 0.95;

                return (
                  <path
                    key={`region-${region.key}`}
                    d={region.path}
                    fill={fill}
                    fillOpacity={isDimmed ? 0.55 : 1}
                    fillRule="nonzero"
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeOpacity={isDimmed ? 0.55 : 1}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    onMouseEnter={() => setHoveredRegionKey(region.key)}
                    onMouseLeave={() =>
                      setHoveredRegionKey((prev) =>
                        prev === region.key ? null : prev
                      )
                    }
                    onClick={() => void handleRegionInteraction(region)}
                    style={{
                      transition:
                        "fill 150ms ease, fill-opacity 150ms ease, stroke 150ms ease",
                    }}
                    className={
                      migration010Missing ? "cursor-default" : "cursor-pointer"
                    }
                  />
                );
              })}
          </g>

          {/* Stratul 3: Pin-urile și etichetele celor 41 de reședințe de județ */}
          <g>
            {orderedPinRegions.map((region) => {
              const seat = region.city;
              const isSeatActive = Boolean(cityByKey.get(region.key)?.is_active);
              const extraInRegion = extraActiveByRegionKey.get(region.key) ?? [];
              const isRegionActive = isSeatActive || extraInRegion.length > 0;
              const isBusy = busyCityKey === region.key;
              const isHovered = hoveredRegionKey === region.key;
              const isSelected = selectedRegionKey === region.key;
              const isMatched =
                normalizedQuery.length > 0 &&
                matchedRegionKeySet.has(region.key);
              const isDimmed =
                normalizedQuery.length > 0 && !isMatched && !isHovered;

              // Afișăm eticheta pentru zone active, căutate, la hover/selectate sau polii majori
              const showLabel =
                isRegionActive ||
                isHovered ||
                isSelected ||
                isMatched ||
                Boolean(seat.isMajor);

              const dx = seat.labelOffset?.dx ?? 10;
              const dy = seat.labelOffset?.dy ?? 4;
              const anchor = seat.labelOffset?.anchor ?? "start";

              const pinRadius = isSeatActive
                ? isHovered || isMatched
                  ? 6.2
                  : 5.2
                : isHovered || isMatched || isRegionActive
                  ? 5.2
                  : 3.8;

              const pinFill = isSeatActive
                ? "#109E82"
                : isHovered || isMatched
                  ? "#109E82"
                  : isRegionActive
                    ? "#FFFFFF"
                    : "#94A3B8";

              const pinStroke = isSeatActive
                ? "#FFFFFF"
                : isRegionActive
                  ? "#109E82"
                  : "#FFFFFF";

              return (
                <g
                  key={region.key}
                  transform={`translate(${region.x}, ${region.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${seat.name}, ${formatCountyDisplay(seat.county)} — ${
                    isSeatActive
                      ? "Activ"
                      : extraInRegion.length > 0
                        ? `Reședință inactivă (${extraInRegion.length} alte localități active în județ)`
                        : "Inactiv"
                  }. ${formatListingsCount(listingsByCity[region.key] ?? 0)}.`}
                  aria-pressed={isSeatActive}
                  aria-busy={isBusy}
                  onMouseEnter={() => setHoveredRegionKey(region.key)}
                  onMouseLeave={() =>
                    setHoveredRegionKey((prev) =>
                      prev === region.key ? null : prev
                    )
                  }
                  onFocus={() => setSelectedRegionKey(region.key)}
                  onClick={() => void handleRegionInteraction(region)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void handleRegionInteraction(region);
                    }
                  }}
                  style={{
                    opacity: isDimmed ? 0.3 : 1,
                    transition: "opacity 150ms ease",
                  }}
                  className={
                    migration010Missing
                      ? "cursor-default focus:outline-none"
                      : "cursor-pointer focus:outline-none"
                  }
                >
                  {/* Zonă transparentă de click/tap pentru precizie pe mobil */}
                  <circle r={12} fill="transparent" />

                  {/* Halou discret pentru reședințele active */}
                  {isSeatActive && (
                    <circle
                      r={isHovered || isMatched ? 12.5 : 10}
                      fill="#109E82"
                      fillOpacity={isHovered || isMatched ? 0.24 : 0.16}
                    />
                  )}

                  {/* Inel de evidențiere la căutare sau selecție */}
                  {(isMatched || isSelected) && !isBusy && (
                    <circle
                      r={isSeatActive ? 10.5 : 8.8}
                      fill="none"
                      stroke="#109E82"
                      strokeWidth={1.5}
                      strokeOpacity={isMatched ? 0.9 : 0.55}
                      strokeDasharray={isMatched ? undefined : "2.5 2.5"}
                    />
                  )}

                  {/* Inel animat discret în timpul salvării în Supabase */}
                  {isBusy && (
                    <>
                      <circle
                        r={14}
                        fill="#109E82"
                        fillOpacity={0.22}
                        className="animate-pulse"
                      />
                      <circle
                        r={10}
                        fill="none"
                        stroke="#109E82"
                        strokeWidth={2}
                        strokeDasharray="5 3"
                        className="animate-pulse"
                      />
                    </>
                  )}

                  {/* Pin-ul propriu-zis */}
                  <circle
                    r={pinRadius}
                    fill={pinFill}
                    stroke={pinStroke}
                    strokeWidth={isSeatActive || isRegionActive ? 2 : 1.5}
                  />

                  {/* Etichetă lizibilă cu halo alb (paintOrder="stroke") */}
                  {showLabel && (
                    <text
                      x={dx}
                      y={dy}
                      textAnchor={anchor}
                      fontSize={
                        isHovered || isMatched
                          ? 12
                          : isRegionActive
                            ? 11
                            : 10
                      }
                      fontWeight={
                        isRegionActive || isHovered || isMatched ? 600 : 500
                      }
                      fill={
                        isRegionActive || isHovered || isMatched
                          ? "#0F172A"
                          : "#64748B"
                      }
                      stroke="#FFFFFF"
                      strokeWidth={3.5}
                      strokeLinejoin="round"
                      paintOrder="stroke"
                      className="pointer-events-none font-sans"
                    >
                      {seat.name}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Bandă discretă „Alte localități active” (apare doar dacă există orașe active non-reședință) */}
      {extraActiveCities.length > 0 && (
        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/35 px-3.5 py-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-emerald-900 mr-1 inline-flex items-center gap-1">
            <MapPin
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Alte localități active ({extraActiveCities.length}):</span>
          </span>
          {extraActiveCities.map((city) => {
            const cityKey = normalizeCityKey(city.name);
            const isBusy = busyCityKey === cityKey;
            const effectiveCounty =
              city.county || CATALOG_COUNTY_BY_CITY_KEY.get(cityKey) || "";
            const regionKey = resolveRegionKeyForCounty(effectiveCounty);
            const count = listingsByCity[cityKey] ?? 0;

            return (
              <span
                key={city.id}
                onMouseEnter={() => {
                  if (regionKey) setHoveredRegionKey(regionKey);
                }}
                onMouseLeave={() =>
                  setHoveredRegionKey((prev) =>
                    prev === regionKey ? null : prev
                  )
                }
                className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-full border border-emerald-200 bg-white text-xs text-ink"
              >
                <span className="font-semibold">{city.name}</span>
                {effectiveCounty && (
                  <span className="text-[10px] text-ink-muted">
                    ({effectiveCounty})
                  </span>
                )}
                {count > 0 && (
                  <span className="font-mono text-[10px] text-ink-muted">
                    &middot; {count}
                  </span>
                )}
                <button
                  type="button"
                  disabled={migration010Missing || busyCityKey !== null}
                  onClick={() => void handleDeactivateExtraCity(city)}
                  aria-label={`Dezactivează localitatea ${city.name}`}
                  title={`Dezactivează ${city.name}`}
                  className="w-4 h-4 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isBusy ? (
                    <Loader2
                      className="w-3 h-3 animate-spin text-ochre"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  ) : (
                    <X
                      className="w-3 h-3"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  )}
                </button>
              </span>
            );
          })}
        </div>
      )}

      {/* Card Info fix jos pentru zona aflată la hover sau selectată (desktop + mobil) */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display font-bold text-sm text-ink">
              {inspectedRegion.city.name}
            </span>
            <span className="text-xs text-ink-muted">&middot;</span>
            <span className="text-xs text-ink-muted">
              {formatCountyDisplay(inspectedRegion.city.county)}
            </span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                inspectedIsActive
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-slate-100 text-ink-muted border-slate-200"
              }`}
            >
              {inspectedIsActive ? "Activ" : "Inactiv"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink">
              <Package
                className="w-3.5 h-3.5 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>{formatListingsCount(inspectedListingsCount)}</span>
            </span>
            <span className="hidden sm:inline text-slate-300">|</span>
            <span className="text-[11px] text-ink-muted">
              {migration010Missing
                ? "Mod previzualizare — rulează Migrația 010 pentru a salva modificările."
                : inspectedIsActive
                  ? "Click pe zonă sau buton pentru a ascunde reședința"
                  : "Click pe zonă sau buton pentru a activa reședința"}
            </span>
          </div>

          {inspectedExtraCities.length > 0 && (
            <p className="text-[11px] text-emerald-800">
              Alte localități active în zonă:{" "}
              <span className="font-semibold">
                {inspectedExtraCities.map((c) => c.name).join(", ")}
              </span>
            </p>
          )}
        </div>

        {/* Buton rapid de acțiune (ideal pentru utilizatorii de mobil/touch) */}
        <button
          type="button"
          disabled={migration010Missing || busyCityKey !== null}
          onClick={() => void handleRegionInteraction(inspectedRegion)}
          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            inspectedIsActive
              ? "border border-slate-200 bg-white hover:bg-slate-100 text-ink"
              : "bg-ochre hover:bg-ochre-hover text-white shadow-xs"
          }`}
        >
          {inspectedIsBusy ? (
            <>
              <Loader2
                className="w-3.5 h-3.5 animate-spin shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Se salvează...</span>
            </>
          ) : inspectedIsActive ? (
            <>
              <EyeOff
                className="w-3.5 h-3.5 text-amber-600 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Ascunde</span>
            </>
          ) : (
            <>
              <Eye
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Activează</span>
            </>
          )}
        </button>
      </div>

      {/* Legendă curată jos */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3.5 h-3.5 rounded-sm border border-[#109E82] bg-[#109E82]/25 inline-flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#109E82] block" />
            </span>
            <span>Zonă / oraș activ pe platformă</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3.5 h-3.5 rounded-sm border border-slate-300 bg-white inline-flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400 block" />
            </span>
            <span>Zonă inactivă</span>
          </span>
        </div>

        <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
          {migration010Missing ? (
            <>
              <Info
                className="w-3.5 h-3.5 text-amber-600 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Salvare disponibilă după Migrația 010</span>
            </>
          ) : (
            <>
              <MousePointerClick
                className="w-3.5 h-3.5 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Click oriunde pe județ sau caută orice localitate</span>
            </>
          )}
        </span>
      </div>
    </section>
  );
}
