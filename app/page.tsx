import Link from "next/link";
import { Building2, Search, User } from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getActiveTaxonomy } from "@/lib/taxonomy/server";
import { getPaginatedPublicListingsAction } from "@/app/actions/listings";
import { EndlessCatalogGrid } from "@/components/catalog/EndlessCatalogGrid";
import { HeroCategorySelect } from "@/components/catalog/HeroCategorySelect";
import { HeroCitySelect } from "@/components/catalog/HeroCitySelect";
import type { ListingWithDetails } from "@/lib/types/database";

export const dynamic = "force-dynamic";

/**
 * Pașii secțiunii „Cum funcționează RentA în 3 pași simpli”.
 * Structură statică de tip array de obiecte (echivalentul unui array de struct-uri
 * constante în C sau `List.of(...)` în Java).
 */
const HOW_IT_WORKS_STEPS = [
  {
    step: "1",
    title: "Găsești și rezervi online",
    description:
      "Alegi perioada dorită și vezi clar prețul total și garanția returnabilă, fără costuri ascunse.",
  },
  {
    step: "2",
    title: "Predare simplă și sigură",
    description:
      "Te întâlnești cu proprietarul, verificați împreună echipamentul și confirmați preluarea cu câteva poze direct din aplicație.",
  },
  {
    step: "3",
    title: "Folosești și returnezi fără griji",
    description:
      "După ce returnezi obiectul în stare bună, primești garanția integral înapoi și poți lăsa o recenzie.",
  },
] as const;

/**
 * Pagina Principală (Homepage) — `app/page.tsx`
 *
 * Explicație pentru C/Java:
 * Homepage-ul este un Async Server Component (rulează exclusiv pe server, nu trimite
 * cod JavaScript inutil în browser). Citește opțional parametrul `?segment=` din URL
 * (`all`, `individual`, `company`) și interoghează direct PostgreSQL prin Server Action-ul
 * `getPublicListingsAction`, apoi trimite HTML gata randat către vizitator.
 */
interface HomePageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const configured = isSupabaseConfigured();
  const resolvedParams = searchParams ? await searchParams : {};
  const rawSegment = Array.isArray(resolvedParams.segment)
    ? resolvedParams.segment[0]
    : resolvedParams.segment;

  const activeSegment: "all" | "individual" | "company" =
    rawSegment === "individual" || rawSegment === "company"
      ? rawSegment
      : "all";

  const [paginated, taxonomy] = await Promise.all([
    configured
      ? getPaginatedPublicListingsAction({
          segment: activeSegment,
          page: 1,
          pageSize: 12,
        })
      : Promise.resolve({
          items: [],
          totalCount: 0,
          page: 1,
          pageSize: 12,
          totalPages: 1,
        }),
    getActiveTaxonomy(),
  ]);

  const { categories, cities } = taxonomy;
  const cityNames = cities.map((c) => c.name);

  const items: ListingWithDetails[] = Array.isArray(paginated.items)
    ? paginated.items
    : [];
  const totalCount = paginated.totalCount ?? items.length;

  const catalogHref =
    activeSegment === "all" ? "/catalog" : `/catalog?segment=${activeSegment}`;

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-8">
      {/* Banner de avertizare dacă .env.local nu este încă completat */}
      {!configured && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-800">
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-mono">
                #CFG-00
              </span>
              <span>Conexiunea Supabase nu este configurată în .env.local</span>
            </div>
            <p className="text-sm text-ink">
              Pentru a încărca inventarul din PostgreSQL, configurează cheile în{" "}
              <code className="font-mono text-xs bg-white px-2 py-0.5 rounded-md border border-amber-200">
                .env.local
              </code>
              .
            </p>
          </div>
          <Link
            href="/status-db"
            className="bg-ochre hover:bg-ochre-hover text-white font-semibold text-sm px-4 py-2.5 rounded-xl shadow-sm transition-all shrink-0"
          >
            Deschide Diagnostic DB &rarr;
          </Link>
        </div>
      )}

      {/* 1. Hero Banner Compact & Limbaj 100% Natural */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-7 space-y-5 shadow-sm relative">
        {/* Accent decorativ subtil verde-smarald în colțul dreapta-sus (încapsulat în propriul overflow-hidden ca să nu taie dropdown-ul de categorii) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
        >
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-ochre-light/60 blur-3xl" />
        </div>

        <div className="relative">
          <span className="bg-ochre-light text-ochre font-semibold text-xs px-3 py-1 rounded-full inline-flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-ochre" />
            <span>
              Închirieri sigure în toată România &middot; Garanție 100%
              returnabilă
            </span>
          </span>
        </div>

        <div className="relative max-w-3xl space-y-2.5">
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-ink tracking-tight leading-[1.15]">
            Închiriază echipamente verificate, direct din orașul tău.
          </h1>

          <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
            Găsești rapid scule, camere foto, echipament de camping sau articole
            pentru evenimente — de la persoane fizice și firme verificate, la
            preț clar pe zi.
          </p>
        </div>

        {/* Bară compactă de căutare rapidă pe un singur rând pe desktop */}
        <form
          action="/catalog"
          method="GET"
          className="relative bg-slate-50 border border-slate-200/90 rounded-2xl p-2 grid grid-cols-1 sm:grid-cols-12 gap-2"
        >
          <div className="sm:col-span-5">
            {/* text-base (16px) pe mobil previne auto-zoom-ul forțat de iOS Safari la focus */}
            <input
              type="text"
              name="q"
              aria-label="Caută echipamente"
              placeholder="Ce vrei să închiriezi? Ex: bormașină, cameră Sony, cort..."
              className="w-full bg-white border border-slate-200/90 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15 transition-all"
            />
          </div>
          <div className="sm:col-span-3">
            <HeroCategorySelect categories={categories} />
          </div>
          <div className="sm:col-span-2">
            <HeroCitySelect cities={cityNames} />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full h-full bg-ochre hover:bg-ochre-hover text-white font-semibold text-sm py-2.5 px-4 rounded-xl shadow-sm transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Search
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Caută</span>
            </button>
          </div>
        </form>
      </section>

      {/* 2. Secțiune super compactă „Cum funcționează RentA în 3 pași simpli” — deasupra feed-ului endless */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base sm:text-lg font-extrabold text-ink">
              Cum funcționează RentA în 3 pași simpli
            </h2>
            <p className="text-xs text-ink-muted">
              Fără birocrație și fără surprize — tot procesul este clar de la
              rezervare până la returnare.
            </p>
          </div>
          <Link
            href="/listarile-mele/nou"
            className="text-xs font-semibold text-ochre hover:text-ochre-hover transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            + Listează echipamentul tău &rarr;
          </Link>
        </div>

        {/* Pe mobil (< md) afișăm pașii ca un carusel orizontal compact `snap-x` (~140px înălțime),
            astfel încât primele echipamente din feed să apară imediat pe ecran; pe desktop (`md:`)
            revine la grila clasică pe 3 coloane. */}
        <div className="flex md:grid md:grid-cols-3 gap-3 overflow-x-auto md:overflow-visible snap-x snap-mandatory no-scrollbar -mx-4 px-4 md:mx-0 md:px-0 pb-1 md:pb-0">
          {HOW_IT_WORKS_STEPS.map((item) => (
            <div
              key={item.step}
              className="min-w-[260px] w-[82%] sm:w-[68%] md:w-auto shrink-0 md:shrink snap-start bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex items-start gap-3"
            >
              <span className="w-7 h-7 rounded-full bg-ochre text-white font-display font-bold text-xs inline-flex items-center justify-center shadow-xs shrink-0 mt-0.5">
                {item.step}
              </span>
              <div className="space-y-1 min-w-0">
                <h3 className="font-display text-sm font-bold text-ink leading-snug">
                  {item.title}
                </h3>
                <p className="text-xs text-ink-muted leading-relaxed">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Feed-ul Endless „Echipamente disponibile acum” (gen OLX / Vinted) */}
      <section className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-ink">
                Echipamente disponibile acum
              </h2>
              <Link
                href={catalogHref}
                className="text-xs sm:text-sm font-semibold text-ochre hover:text-ochre-hover transition-colors inline-flex items-center gap-1"
              >
                <span>Filtre avansate</span>
                <span aria-hidden="true">&rarr;</span>
              </Link>
            </div>
            <p className="text-xs sm:text-sm text-ink-muted">
              <span className="font-semibold text-ink">{totalCount}</span>{" "}
              anunțuri active, gata de rezervare
            </p>
          </div>

          {/* Filtre segment în limbaj natural */}
          <div className="inline-flex flex-wrap items-center gap-1.5 bg-white border border-slate-200/90 p-1 rounded-xl shadow-2xs self-start lg:self-auto">
            <Link
              href="/"
              scroll={false}
              className={`px-3.5 py-1.5 text-xs font-semibold transition-all rounded-lg ${
                activeSegment === "all"
                  ? "bg-ochre text-white shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Toate
            </Link>

            <Link
              href="/?segment=individual"
              scroll={false}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold transition-all rounded-lg ${
                activeSegment === "individual"
                  ? "bg-ochre text-white shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <User
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Personal</span>
            </Link>

            <Link
              href="/?segment=company"
              scroll={false}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold transition-all rounded-lg ${
                activeSegment === "company"
                  ? "bg-ochre text-white shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Building2
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Business</span>
            </Link>
          </div>
        </div>

        {/* Grila continuă cu Infinite Scroll sau Empty State */}
        {items.length === 0 ? (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-10 text-center space-y-4 shadow-sm">
            <h3 className="font-display text-xl font-bold text-ink">
              Nu există încă anunțuri în această categorie
            </h3>
            <p className="text-sm text-ink-muted max-w-md mx-auto">
              Poți reveni la toate anunțurile sau poți publica chiar acum primul
              echipament disponibil pentru închiriere.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              {activeSegment !== "all" && (
                <Link
                  href="/"
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-all"
                >
                  Vezi toate anunțurile
                </Link>
              )}
              <Link
                href="/listarile-mele/nou"
                className="px-5 py-2.5 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-sm transition-all"
              >
                + Listează primul tău obiect
              </Link>
            </div>
          </div>
        ) : (
          <EndlessCatalogGrid
            key={activeSegment}
            initialItems={items}
            totalCount={totalCount}
            pageSize={12}
            filters={{ segment: activeSegment }}
          />
        )}
      </section>
    </div>
  );
}
