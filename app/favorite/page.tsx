"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, Heart, Trash2 } from "lucide-react";
import { useFavorites } from "@/lib/favorites/useFavorites";
import { getListingsByIdsAction } from "@/app/actions/listings";
import { ObjectCard } from "@/components/catalog/ObjectCard";
import type { ListingWithDetails } from "@/lib/types/database";

/**
 * Pagina `Favorite` (`app/favorite/page.tsx` — Client Component).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Această pagină se abonează la colecția de ID-uri salvate prin hook-ul `useFavorites()`.
 * - Ori de câte ori utilizatorul adaugă sau elimină un obiect din favorite,
 *   încarcă detaliile live ale anunțurilor din baza de date Supabase prin
 *   Server Action-ul `getListingsByIdsAction(favoriteIds)` și le afișează în grilă
 *   folosind componenta standard `<ObjectCard />`.
 * - Dacă utilizatorul apasă pe inimioara unui card direct din `/favorite`,
 *   anunțul este scos instantaneu din listă prin filtrare locală pe `favoriteIds`.
 */
type SegmentFilter = "all" | "individual" | "company";

export default function FavoritesPage() {
  const { favoriteIds, clearFavorites, count, hydrated } = useFavorites();
  const [listings, setListings] = useState<ListingWithDetails[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilter>("all");

  // Cheie stabilă bazată pe lista de ID-uri pentru a reîncărca din DB doar când se schimbă colecția
  const favoriteIdsKey = favoriteIds.join(",");

  useEffect(() => {
    if (!hydrated) return;

    if (favoriteIds.length === 0) {
      setListings([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    getListingsByIdsAction(favoriteIds)
      .then((items) => {
        if (!cancelled) {
          setListings(Array.isArray(items) ? items : []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setListings([]);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, favoriteIdsKey]);

  // Păstrăm doar anunțurile al căror ID se află încă în `favoriteIds` (scoatere instant la click pe inimioară)
  const activeFavoriteListings = useMemo(() => {
    const idSet = new Set(favoriteIds);
    return listings.filter((item) => idSet.has(item.id));
  }, [listings, favoriteIds]);

  const filteredListings = useMemo(() => {
    if (segmentFilter === "all") return activeFavoriteListings;
    return activeFavoriteListings.filter((item) => {
      const accountType = item.owner?.account_type ?? "individual";
      return accountType === segmentFilter;
    });
  }, [activeFavoriteListings, segmentFilter]);

  const p2pCount = useMemo(
    () =>
      activeFavoriteListings.filter(
        (item) => (item.owner?.account_type ?? "individual") === "individual"
      ).length,
    [activeFavoriteListings]
  );

  const companyCount = useMemo(
    () =>
      activeFavoriteListings.filter(
        (item) => item.owner?.account_type === "company"
      ).length,
    [activeFavoriteListings]
  );

  const hasFavorites = hydrated && count > 0;
  const totalDisplayedCount =
    loading && activeFavoriteListings.length === 0
      ? count
      : activeFavoriteListings.length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24 md:pb-12 space-y-4">
      {/* 1. Breadcrumb discret */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs text-ink-muted"
      >
        <Link href="/" className="hover:text-ink transition-colors">
          Acasă
        </Link>
        <ChevronRight
          className="w-3.5 h-3.5 text-ink-muted/60 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <span className="font-medium text-ink">Favorite</span>
      </nav>

      {/* 2. Antet compact pe un singur rând */}
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
          Favorite
        </h1>

        {hasFavorites && (
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/catalog"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors"
            >
              <span>Catalog</span>
              <ArrowRight
                className="w-3.5 h-3.5 text-ink-muted shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </Link>

            <button
              type="button"
              onClick={clearFavorites}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200/80 bg-white hover:bg-rose-50 text-xs font-semibold text-rose-600 transition-colors cursor-pointer"
            >
              <Trash2
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Golește</span>
            </button>
          </div>
        )}
      </header>

      {/* 3. Bară de filtre compactă pe un singur rând (doar când există favorite) */}
      {hasFavorites && (
        <div className="flex items-center">
          <div
            role="tablist"
            aria-label="Filtrează favoritele după tip"
            className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/90 border border-slate-200/70 max-w-full overflow-x-auto no-scrollbar"
          >
            <button
              type="button"
              role="tab"
              aria-selected={segmentFilter === "all"}
              onClick={() => setSegmentFilter("all")}
              className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                segmentFilter === "all"
                  ? "bg-white text-ink shadow-2xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Toate ({totalDisplayedCount})
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={segmentFilter === "individual"}
              onClick={() => setSegmentFilter("individual")}
              className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                segmentFilter === "individual"
                  ? "bg-white text-ink shadow-2xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Personal ({p2pCount})
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={segmentFilter === "company"}
              onClick={() => setSegmentFilter("company")}
              className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                segmentFilter === "company"
                  ? "bg-white text-ink shadow-2xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Business ({companyCount})
            </button>
          </div>
        </div>
      )}

      {/* 4. Starea de încărcare / Starea goală / Grila de carduri */}
      {!hydrated ||
      (loading && count > 0 && activeFavoriteListings.length === 0) ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
          {[1, 2, 3, 4].map((skeleton) => (
            <div
              key={skeleton}
              className="bg-white border border-slate-200/80 rounded-2xl p-3 sm:p-4 h-64 sm:h-80 animate-pulse flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="aspect-[4/3] w-full rounded-xl bg-slate-100" />
                <div className="h-4 bg-slate-100 rounded w-3/4" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
              </div>
              <div className="h-8 bg-slate-100 rounded-lg w-full" />
            </div>
          ))}
        </div>
      ) : count === 0 || activeFavoriteListings.length === 0 ? (
        <section className="bg-white border border-slate-200/90 rounded-2xl p-8 sm:p-12 text-center shadow-sm max-w-lg mx-auto space-y-3.5">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200/70 text-rose-500 mx-auto flex items-center justify-center">
            <Heart
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>

          <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
            Nu ai salvat încă niciun obiect
          </h2>

          <p className="text-sm text-ink-muted">
            Apasă pe inimioara de pe orice anunț pentru a-l păstra aici.
          </p>

          <div className="pt-1">
            <Link
              href="/catalog"
              className="inline-flex items-center gap-1.5 bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold px-5 py-2.5 rounded-xl shadow-xs transition-colors"
            >
              <span>Explorează catalogul</span>
              <ArrowRight
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </Link>
          </div>
        </section>
      ) : filteredListings.length === 0 ? (
        <section className="bg-white border border-slate-200/90 rounded-2xl p-8 text-center shadow-sm space-y-3">
          <p className="text-sm font-medium text-ink">
            Nu ai obiecte salvate în această categorie.
          </p>
          <button
            type="button"
            onClick={() => setSegmentFilter("all")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Afișează toate ({activeFavoriteListings.length})
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
          {filteredListings.map((item) => (
            <ObjectCard key={item.id} listing={item} />
          ))}
        </div>
      )}
    </div>
  );
}
