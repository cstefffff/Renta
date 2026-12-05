import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CalendarClock,
  ChevronRight,
  Clock,
  MapPin,
  Shield,
  Star,
  User,
} from "lucide-react";
import {
  getListingByIdAction,
  getUnavailableDateRangesAction,
} from "@/app/actions/listings";
import { getListingReviewsAction } from "@/app/actions/reviews";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  getEffectiveCommissionRateForCategory,
  getPlatformSettings,
} from "@/lib/platform/settings";
import { getCategoryLabel } from "@/lib/constants/categories";
import { BookingWidget } from "@/components/bookings/BookingWidget";
import { MobileStickyBookingBar } from "@/components/bookings/MobileStickyBookingBar";
import { FavoriteButton } from "@/components/catalog/FavoriteButton";
import { ProductGallery } from "@/components/listings/ProductGallery";
import { ReportListingButton } from "@/components/listings/ReportListingButton";
import type { CancellationPolicy } from "@/lib/types/database";

export const dynamic = "force-dynamic";

/**
 * Pagina de Detaliu Obiect (`/obiect/[id]`) — Async Server Component.
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Încarcă în paralel prin `Promise.all` recenziile (`getListingReviewsAction`),
 *   intervalele deja ocupate (`getUnavailableDateRangesAction`) și sesiunea curentă.
 * - Folosește CSS Grid (`lg:grid-cols-12`) cu `lg:row-span-2` pe coloana de rezervare
 *   astfel încât pe mobil `BookingWidget` să apară natural între Proprietar și Recenzii,
 *   iar pe desktop să rămână sticky pe dreapta fără a duplica componenta în DOM.
 */
interface ObjectDetailPageProps {
  params: Promise<{ id: string }>;
}

/** Extrage inițialele (maxim 2 caractere) din numele proprietarului pentru avatar. */
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "R";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getShortCancellationLabel(policy: CancellationPolicy): string {
  switch (policy) {
    case "flexible":
      return "Flexibilă";
    case "strict":
      return "Strictă";
    default:
      return "Moderată";
  }
}

export default async function ObjectDetailPage({
  params,
}: ObjectDetailPageProps) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);

  const listing = await getListingByIdAction(decodedId);

  if (!listing) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-ink">
            Anunțul nu a fost găsit
          </h1>
          <p className="text-sm text-ink-muted">
            Acest obiect nu mai este disponibil sau a fost arhivat de către
            proprietar.
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <Link
              href="/catalog"
              className="inline-flex items-center gap-1.5 bg-ochre hover:bg-ochre-hover text-white font-semibold text-xs px-5 py-2.5 rounded-xl shadow-xs transition-colors"
            >
              <ArrowLeft
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Înapoi la catalog</span>
            </Link>
            <Link
              href="/"
              className="bg-white hover:bg-slate-50 text-ink border border-slate-200 font-semibold text-xs px-5 py-2.5 rounded-xl transition-colors"
            >
              Acasă
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Încărcăm în paralel recenziile, intervalele indisponibile, sesiunea,
  // rata efectivă de comision pentru categorie și setările globale ale platformei
  const [
    reviewsData,
    unavailableRanges,
    supabase,
    commissionRatePct,
    platformSettings,
  ] = await Promise.all([
    getListingReviewsAction(listing.id),
    getUnavailableDateRangesAction(listing.id),
    isSupabaseConfigured() ? createClient() : Promise.resolve(null),
    getEffectiveCommissionRateForCategory(listing.category),
    getPlatformSettings(),
  ]);

  const bookingsBlocked =
    platformSettings.maintenance_mode || platformSettings.block_new_bookings;

  let currentUserId: string | null = null;
  if (supabase) {
    const { data } = await supabase.auth.getUser();
    currentUserId = data.user?.id ?? null;
  }

  const reviews = reviewsData?.reviews ?? [];
  const averageRating = reviewsData?.averageRating ?? listing.rating_avg ?? null;
  const totalReviewsCount =
    reviewsData?.totalCount ?? listing.rating_count ?? reviews.length;

  const isOwner = Boolean(currentUserId && currentUserId === listing.owner_id);
  const isLoggedIn = Boolean(currentUserId);
  const isAvailable = listing.status === "available";
  const isCompany = listing.owner?.account_type === "company";
  const categoryLabel = getCategoryLabel(listing.category);
  const minDays = Number(listing.min_rental_days || 1);
  const minDaysLabel = minDays === 1 ? "1 zi" : `${minDays} zile`;
  const depositRon = Number(listing.deposit_ron ?? 0);
  const cancellationPolicy: CancellationPolicy =
    listing.cancellation_policy ?? "flexible";

  const ownerName = listing.owner?.display_name || "Membru RentA";
  const ownerInitials = getInitials(ownerName);
  const isOwnerVerified = Boolean(
    listing.owner?.kyb_verified || listing.owner?.phone_verified
  );

  const sortedImages = [...(listing.images || [])].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-12 space-y-5">
      {/* 1. Breadcrumb discret fără card alb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs text-ink-muted min-w-0"
      >
        <Link
          href="/catalog"
          className="hover:text-ink transition-colors shrink-0"
        >
          Catalog
        </Link>
        <ChevronRight
          className="w-3.5 h-3.5 text-ink-muted/60 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <Link
          href={`/catalog?category=${listing.category}`}
          className="font-medium text-ink hover:text-ochre transition-colors truncate"
        >
          {categoryLabel}
        </Link>
      </nav>

      {/* Layout 2 coloane pe desktop (`lg:grid-cols-12 gap-8`), ordine naturală pe mobil */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Coloana stângă — partea principală: Galerie -> Antet -> Detalii -> Descriere -> Proprietar */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-5">
          {/* 2. Galeria Foto — PRIMA, imediat vizibilă */}
          <ProductGallery images={sortedImages} title={listing.title} />

          {/* 3. Antet produs (sub poză) */}
          <header className="space-y-2.5 pt-1">
            {/* Rând discret de badge-uri */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold ${
                  isAvailable
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                    : "bg-slate-100 text-ink-muted border border-slate-200/80"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isAvailable ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                />
                <span>{isAvailable ? "Disponibil" : "Indisponibil"}</span>
              </span>

              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold ${
                  isCompany
                    ? "bg-ochre-light text-ochre"
                    : "bg-slate-100 text-ink"
                }`}
              >
                {isCompany ? (
                  <Building2
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                ) : (
                  <User
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                )}
                <span>{isCompany ? "Business" : "Personal"}</span>
              </span>

              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white border border-slate-200/80 text-ink-muted font-medium">
                {categoryLabel}
              </span>
            </div>

            {/* Titlu produs */}
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink tracking-tight leading-tight">
              {listing.title}
            </h1>

            {/* Rând meta compact sub titlu: oraș + rating/recenzii în stânga, Favorite în dreapta */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                <span className="inline-flex items-center gap-1.5 text-ink font-medium">
                  <MapPin
                    className="w-4 h-4 text-ochre shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>{listing.city}</span>
                </span>

                {totalReviewsCount > 0 && averageRating !== null && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">
                      &middot;
                    </span>
                    <span className="inline-flex items-center gap-1 text-ink font-medium">
                      <Star
                        className="w-4 h-4 fill-amber-400 text-amber-400 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>{Number(averageRating).toFixed(1)}</span>
                      <span className="text-ink-muted font-normal">
                        ({totalReviewsCount}{" "}
                        {totalReviewsCount === 1 ? "recenzie" : "recenzii"})
                      </span>
                    </span>
                  </>
                )}
              </div>

              <div className="shrink-0">
                <FavoriteButton
                  listingId={listing.id}
                  listingTitle={listing.title}
                  variant="icon-md"
                />
              </div>
            </div>
          </header>

          {/* 4. Detalii esențiale (bandă compactă fără dublarea informațiilor) */}
          <section
            aria-label="Detalii esențiale"
            className="rounded-2xl bg-white border border-slate-200/80 p-3.5 sm:p-4 grid grid-cols-2 sm:grid-cols-3 gap-3 shadow-2xs"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-slate-50 border border-slate-200/70 text-ochre flex items-center justify-center shrink-0">
                <Shield
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] text-ink-muted">
                  Garanție
                </span>
                <strong className="block text-xs sm:text-sm font-semibold text-ink truncate">
                  {depositRon > 0
                    ? `${depositRon.toFixed(0)} RON`
                    : "Fără garanție"}
                </strong>
              </div>
            </div>

            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-slate-50 border border-slate-200/70 text-ochre flex items-center justify-center shrink-0">
                <CalendarClock
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] text-ink-muted">
                  Durată minimă
                </span>
                <strong className="block text-xs sm:text-sm font-semibold text-ink truncate">
                  {minDaysLabel}
                </strong>
              </div>
            </div>

            <div className="flex items-start gap-2.5 min-w-0 col-span-2 sm:col-span-1">
              <div className="w-8 h-8 rounded-xl bg-slate-50 border border-slate-200/70 text-ochre flex items-center justify-center shrink-0">
                <Clock
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] text-ink-muted">
                  Anulare
                </span>
                <strong className="block text-xs sm:text-sm font-semibold text-ink truncate">
                  {getShortCancellationLabel(cancellationPolicy)}
                </strong>
              </div>
            </div>
          </section>

          {/* 5. Descriere */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-2xs space-y-2.5">
            <h2 className="font-display text-base sm:text-lg font-bold text-ink">
              Descriere
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed whitespace-pre-line font-sans">
              {listing.description}
            </p>
          </section>

          {/* 6. Proprietar */}
          <section className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-2xs space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  aria-hidden="true"
                  className="w-11 h-11 rounded-full bg-ochre-light text-ochre font-display font-bold text-sm flex items-center justify-center shrink-0"
                >
                  {ownerInitials}
                </div>

                <div className="min-w-0 space-y-1">
                  <Link
                    href={`/profil/${listing.owner_id}`}
                    className="font-display text-sm sm:text-base font-bold text-ink hover:text-ochre transition-colors block truncate"
                  >
                    {ownerName}
                  </Link>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-ink font-semibold">
                      {isCompany ? "Business" : "Personal"}
                    </span>

                    {isOwnerVerified && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-semibold">
                        <BadgeCheck
                          className="w-3 h-3 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Verificat</span>
                      </span>
                    )}

                    {listing.owner?.rating_count &&
                    listing.owner.rating_count > 0 ? (
                      <span className="inline-flex items-center gap-1 text-ink-muted font-medium pl-0.5">
                        <Star
                          className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span className="text-ink font-semibold">
                          {Number(listing.owner.rating_avg ?? 0).toFixed(1)}
                        </span>
                        <span>({listing.owner.rating_count})</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <Link
                href={`/profil/${listing.owner_id}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-ochre hover:text-ochre-hover transition-colors shrink-0"
              >
                <span>Vezi profil</span>
                <ChevronRight
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </Link>
            </div>

            {listing.owner?.bio && (
              <p className="text-xs text-ink-muted leading-relaxed">
                {listing.owner.bio}
              </p>
            )}

            {!isOwner && (
              <div className="pt-2.5 border-t border-slate-100">
                <ReportListingButton
                  listingId={listing.id}
                  isLoggedIn={isLoggedIn}
                  isOwner={isOwner}
                />
              </div>
            )}
          </section>
        </div>

        {/* 7. Widget Rezervare: pe mobil apare între Proprietar și Recenzii; pe desktop este sticky pe dreapta */}
        <div
          id="booking-widget"
          className="lg:col-span-5 xl:col-span-4 lg:row-span-2 lg:sticky lg:top-24 scroll-mt-20"
        >
          <BookingWidget
            listingId={listing.id}
            categorySlug={listing.category}
            pricePerDay={Number(listing.price_per_day)}
            depositRon={depositRon}
            minRentalDays={minDays}
            cancellationPolicy={cancellationPolicy}
            unavailableRanges={unavailableRanges}
            isOwner={isOwner}
            isLoggedIn={isLoggedIn}
            isAvailable={isAvailable}
            commissionRatePct={commissionRatePct}
            bookingsBlocked={bookingsBlocked}
          />
        </div>

        {/* 8. Recenzii: pe mobil apar ultimele; pe desktop continuă în coloana stângă sub Proprietar */}
        <section className="lg:col-span-7 xl:col-span-8 rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-ink">
                Recenzii
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-ink-muted font-semibold text-xs">
                {totalReviewsCount}
              </span>
            </div>

            {totalReviewsCount > 0 && averageRating !== null && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink">
                <Star
                  className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>{Number(averageRating).toFixed(1)}</span>
              </span>
            )}
          </div>

          {totalReviewsCount === 0 ? (
            <p className="text-xs text-ink-muted leading-relaxed">
              Nu există încă recenzii pentru acest obiect. Recenziile pot fi
              adăugate după finalizarea unei rezervări în{" "}
              <Link
                href="/rezervarile-mele"
                className="text-ochre font-semibold hover:underline"
              >
                Rezervările Mele
              </Link>
              .
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {reviews.map((rev) => (
                <article
                  key={rev.id}
                  className="py-3.5 first:pt-0 last:pb-0 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink">
                        {rev.author?.display_name || "Membru verificat"}
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((starIndex) => (
                          <Star
                            key={starIndex}
                            className={`w-3 h-3 shrink-0 ${
                              starIndex <= rev.rating
                                ? "fill-amber-400 text-amber-400"
                                : "text-slate-200"
                            }`}
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        ))}
                      </span>
                    </div>

                    <time
                      dateTime={rev.created_at}
                      className="text-[11px] text-ink-muted"
                    >
                      {new Date(rev.created_at).toLocaleDateString("ro-RO")}
                    </time>
                  </div>

                  {rev.comment && (
                    <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                      {rev.comment}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bară fixă jos de rezervare pe mobil (< lg) */}
      <MobileStickyBookingBar
        pricePerDay={Number(listing.price_per_day)}
        depositRon={depositRon}
        isAvailable={isAvailable}
        isOwner={isOwner}
        listingId={listing.id}
      />
    </div>
  );
}
