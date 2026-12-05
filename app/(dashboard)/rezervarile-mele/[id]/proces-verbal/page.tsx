import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  getBookingDetailForParticipantAction,
  getHandoverProofsAction,
} from "@/app/actions/trust";
import { HandoverProtocolClient } from "@/components/bookings/HandoverProtocolClient";
import type {
  AccountType,
  BookingStatus,
  BookingWithDetails,
  ListingImage,
  PaymentRecord,
} from "@/lib/types/database";

export const dynamic = "force-dynamic";

const PUBLIC_PARTICIPANT_SELECT =
  "id, display_name, account_type, city, avatar_url, phone_verified, kyb_verified, rating_avg, rating_count";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Helper server-side pentru încărcarea detaliilor unei rezervări de către un administrator
 * (`profile_private.role === "admin"`) atunci când acesta investighează o dispută fără a fi
 * proprietarul sau chiriașul rezervării. Politicile RLS (`bookings_select_admin`,
 * `payments_select_admin`, `handover_proofs_select_admin`) autorizează exclusiv adminii.
 */
async function loadBookingForAdminAudit(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  bookingId: string
): Promise<BookingWithDetails | null> {
  if (!UUID_REGEX.test(bookingId)) {
    return null;
  }

  const selectQuery = `
    *,
    listing:listings(id, catalog_code, title, price_per_day, city, category, images:listing_images(*)),
    renter:profiles!bookings_renter_id_fkey(${PUBLIC_PARTICIPANT_SELECT}),
    owner:profiles!bookings_owner_id_fkey(${PUBLIC_PARTICIPANT_SELECT})
  `;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: row, error } = (await supabase
    .from("bookings")
    .select(selectQuery)
    .eq("id", bookingId)
    .maybeSingle()) as { data: any; error: unknown };

  if (error || !row) {
    return null;
  }

  const rawImages = Array.isArray(row.listing?.images)
    ? ([...row.listing.images] as ListingImage[]).sort(
        (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
      )
    : [];

  let payment: PaymentRecord | null = null;
  try {
    const { data: paymentRow, error: paymentError } = await supabase
      .from("payments")
      .select("*")
      .eq("booking_id", bookingId)
      .maybeSingle();

    if (!paymentError && paymentRow) {
      payment = {
        id: String(paymentRow.id),
        booking_id: String(paymentRow.booking_id),
        renter_id: String(paymentRow.renter_id),
        owner_id: String(paymentRow.owner_id),
        mode: paymentRow.mode === "stripe" ? "stripe" : "sandbox",
        currency: String(paymentRow.currency ?? "RON"),
        rental_amount_ron: Number(paymentRow.rental_amount_ron ?? 0),
        platform_fee_ron: Number(paymentRow.platform_fee_ron ?? 0),
        owner_payout_ron: Number(paymentRow.owner_payout_ron ?? 0),
        deposit_amount_ron: Number(paymentRow.deposit_amount_ron ?? 0),
        total_charged_ron: Number(paymentRow.total_charged_ron ?? 0),
        stripe_checkout_session_id: paymentRow.stripe_checkout_session_id ?? null,
        stripe_payment_intent_id: paymentRow.stripe_payment_intent_id ?? null,
        stripe_deposit_intent_id: paymentRow.stripe_deposit_intent_id ?? null,
        payment_status: paymentRow.payment_status ?? "unpaid",
        deposit_status: paymentRow.deposit_status ?? "none",
        captured_deposit_ron: Number(paymentRow.captured_deposit_ron ?? 0),
        paid_at: paymentRow.paid_at ?? null,
        released_at: paymentRow.released_at ?? null,
        created_at: String(paymentRow.created_at),
        updated_at: String(paymentRow.updated_at),
      };
    }
  } catch {
    payment = null;
  }

  return {
    id: String(row.id),
    booking_code: String(row.booking_code ?? "#REZ-0000"),
    listing_id: String(row.listing_id),
    renter_id: String(row.renter_id),
    owner_id: String(row.owner_id),
    start_date: String(row.start_date),
    end_date: String(row.end_date),
    total_days: Number(row.total_days ?? 1),
    total_price_ron: Number(row.total_price_ron ?? 0),
    platform_fee_ron: Number(row.platform_fee_ron ?? 0),
    commission_rate_pct:
      row.commission_rate_pct !== null && row.commission_rate_pct !== undefined
        ? Number(row.commission_rate_pct)
        : null,
    status: String(row.status ?? "pending") as BookingStatus,
    notes: row.notes ?? null,
    created_at: String(row.created_at),
    listing: {
      id: String(row.listing?.id ?? row.listing_id),
      catalog_code: String(row.listing?.catalog_code ?? "#OBJ-0000"),
      title: String(row.listing?.title ?? "Obiect închiriat"),
      price_per_day: Number(row.listing?.price_per_day ?? 0),
      city: String(row.listing?.city ?? "București"),
      category: String(row.listing?.category ?? "altele"),
      primary_image_url: rawImages[0]?.url ?? null,
      images: rawImages,
    },
    renter: {
      id: String(row.renter?.id ?? row.renter_id),
      display_name: String(row.renter?.display_name ?? "Chiriaș"),
      account_type: (row.renter?.account_type ?? "individual") as AccountType,
      city: String(row.renter?.city ?? "București"),
      avatar_url: row.renter?.avatar_url ?? null,
      phone_verified: Boolean(row.renter?.phone_verified),
      kyb_verified: Boolean(row.renter?.kyb_verified),
      rating_avg:
        row.renter?.rating_avg !== null && row.renter?.rating_avg !== undefined
          ? Number(row.renter.rating_avg)
          : null,
      rating_count: Number(row.renter?.rating_count ?? 0),
      phone: null,
    },
    owner: {
      id: String(row.owner?.id ?? row.owner_id),
      display_name: String(row.owner?.display_name ?? "Proprietar"),
      account_type: (row.owner?.account_type ?? "individual") as AccountType,
      city: String(row.owner?.city ?? "București"),
      avatar_url: row.owner?.avatar_url ?? null,
      phone_verified: Boolean(row.owner?.phone_verified),
      kyb_verified: Boolean(row.owner?.kyb_verified),
      rating_avg:
        row.owner?.rating_avg !== null && row.owner?.rating_avg !== undefined
          ? Number(row.owner.rating_avg)
          : null,
      rating_count: Number(row.owner?.rating_count ?? 0),
      phone: null,
    },
    partner_phone: null,
    payment,
  };
}

/**
 * Pagina Proces-Verbal Digital PDF & Protocol Foto (`/rezervarile-mele/[id]/proces-verbal`).
 *
 * Explicație pentru C/Java:
 * Server Component asincron care încarcă în paralel detaliile rezervării
 * (`getBookingDetailForParticipantAction`) și dovezile foto (`getHandoverProofsAction`).
 * Dacă utilizatorul curent are `role === "admin"` în `public.profile_private`,
 * îi permitem accesul și la procesele-verbale ale altor utilizatori pentru
 * investigarea disputelor și auditul dovezilor foto.
 */
export default async function ProcesVerbalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isSupabaseConfigured()) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="catalog-card p-6 space-y-3">
          <h1 className="font-display text-xl font-bold text-ink">
            Conexiunea Supabase nu este configurată
          </h1>
          <Link href="/status-db" className="catalog-btn-primary">
            Verifică Diagnostic DB &rarr;
          </Link>
        </div>
      </div>
    );
  }

  const [participantBooking, proofsRes, supabase] = await Promise.all([
    getBookingDetailForParticipantAction(id),
    getHandoverProofsAction(id),
    createClient(),
  ]);

  let currentUserId: string | null = null;
  let isAdmin = false;

  if (supabase) {
    const { data: authData } = await supabase.auth.getUser();
    currentUserId = authData.user?.id ?? null;

    if (currentUserId) {
      const { data: privateProfile } = await supabase
        .from("profile_private")
        .select("role")
        .eq("id", currentUserId)
        .maybeSingle();

      isAdmin = privateProfile?.role === "admin";
    }
  }

  let booking: BookingWithDetails | null = participantBooking;

  // Dacă utilizatorul curent este admin și nu este participant direct,
  // încărcăm rezervarea pentru audit și soluționarea disputelor.
  if (!booking && isAdmin && supabase) {
    booking = await loadBookingForAdminAudit(supabase, id);
  }

  if (!booking) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-14">
        <div className="catalog-card p-6 sm:p-8 space-y-4">
          <div className="font-mono text-xs text-ochre font-bold">
            [ACCES RESTRICȚIONAT // #PV-404]
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Rezervarea nu a fost găsită sau nu ai acces la ea
          </h1>
          <p className="text-sm text-ink-muted">
            Procesul-Verbal de Predare-Primire și dovezile foto sunt vizibile
            exclusiv participanților implicați în rezervare (ofertant și chiriaș)
            și administratorilor platformei.
          </p>
          <div className="pt-2">
            <Link href="/rezervarile-mele" className="catalog-btn-primary">
              &larr; Înapoi la Rezervările Mele
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isDirectParticipant = Boolean(
    currentUserId &&
      (booking.owner_id === currentUserId || booking.renter_id === currentUserId)
  );
  const isAdminAuditView = isAdmin && !isDirectParticipant;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-4">
      {isAdminAuditView && (
        <div className="print:hidden rounded-2xl border border-ochre/25 bg-ochre-light/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="inline-flex items-center gap-2 text-ink font-semibold">
            <ShieldCheck
              className="w-4 h-4 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>
              Vizualizare Administrativă — Inspectezi procesul-verbal și dovezile
              foto pentru audit / investigarea disputelor.
            </span>
          </div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1.5 font-semibold text-ink hover:bg-slate-50 transition-colors shrink-0"
          >
            <ArrowLeft
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Înapoi la Admin</span>
          </Link>
        </div>
      )}

      <HandoverProtocolClient
        booking={booking}
        initialProofs={proofsRes.proofs}
        migrationMissing={proofsRes.migrationMissing}
      />
    </div>
  );
}
