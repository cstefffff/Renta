"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Package,
  Phone,
  ShieldCheck,
  Star,
  User,
  X,
  XCircle,
} from "lucide-react";
import { updateBookingStatusAction } from "@/app/actions/bookings";
import {
  initiateBookingCheckoutAction,
  releaseEscrowAndDepositAction,
} from "@/app/actions/payments";
import { createReviewAction } from "@/app/actions/reviews";
import {
  formatDateRangeRo,
  formatDaysRo,
} from "@/lib/utils/booking-dates";
import { isSafeExternalRedirectUrl } from "@/lib/security/url";
import type {
  BookingStatus,
  BookingWithDetails,
  PaymentStatus,
} from "@/lib/types/database";

/**
 * ============================================================================
 * Cardul unei Rezervări (`components/bookings/BookingCard.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Aceasta este o componentă client (`"use client"`) care gestionează starea
 *   interactivă (loading, feedback succes/eroare, formular de recenzie) pentru
 *   automatul de stări (State Machine) al unei rezervări:
 *   `pending` -> `confirmed` -> `completed` (sau `rejected` / `cancelled`).
 * - Toate operațiile de scriere (schimbare status, plată, decontare garanție,
 *   publicare recenzie) apelează Server Actions securizate pe server, apoi
 *   sincronizează pagina prin `router.refresh()`.
 */
export interface BookingCardProps {
  booking: BookingWithDetails;
  role: "owner" | "renter";
  /** Afișează un badge discret cu rolul („Dat în chirie” / „Închiriat de tine”), util în calendar. */
  showRoleBadge?: boolean;
}

function getStatusBadge(status: BookingStatus) {
  switch (status) {
    case "pending":
      return {
        label: "În așteptare",
        className: "bg-amber-50 text-amber-800 border-amber-200",
        Icon: Clock,
      };
    case "confirmed":
      return {
        label: "Activă",
        className: "bg-emerald-50 text-emerald-800 border-emerald-200",
        Icon: CheckCircle2,
      };
    case "completed":
      return {
        label: "Finalizată",
        className: "bg-slate-900 text-white border-slate-900",
        Icon: Check,
      };
    case "rejected":
      return {
        label: "Refuzată",
        className: "bg-rose-50 text-rose-700 border-rose-200",
        Icon: XCircle,
      };
    case "cancelled":
      return {
        label: "Anulată",
        className: "bg-slate-100 text-slate-600 border-slate-200",
        Icon: XCircle,
      };
    default:
      return {
        label: String(status),
        className: "bg-slate-100 text-slate-700 border-slate-200",
        Icon: Clock,
      };
  }
}

function getFallbackPaymentStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case "authorized":
      return "Plată autorizată";
    case "refunded":
      return "Plată rambursată";
    case "disputed":
      return "Plată în analiză";
    case "unpaid":
      return "Așteaptă plata";
    case "paid":
      return "Plată protejată";
    case "released":
      return "Plată decontată";
    default:
      return "Status plată actualizat";
  }
}

function formatRon(amount: number): string {
  return new Intl.NumberFormat("ro-RO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

export function BookingCard({
  booking,
  role,
  showRoleBadge = false,
}: BookingCardProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Stări locale pentru formularul de recenzie (activ doar când status === "completed")
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [rating, setRating] = useState<number>(5);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  // Stări locale pentru fluxul de plată protejată și eliberare garanție
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentSuccess, setPaymentSuccess] = useState<string | null>(null);

  const payment = booking.payment ?? null;
  const badge = getStatusBadge(booking.status);
  const thumbUrl =
    booking.listing?.primary_image_url ||
    booking.listing?.images?.[0]?.url ||
    null;

  const partnerId =
    role === "owner"
      ? booking.renter?.id || booking.renter_id
      : booking.owner?.id || booking.owner_id;
  const partnerName =
    role === "owner"
      ? booking.renter?.display_name || "Chiriaș RentA"
      : booking.owner?.display_name || "Proprietar RentA";
  const partnerPhone =
    booking.partner_phone ||
    (role === "owner" ? booking.renter?.phone : booking.owner?.phone) ||
    null;

  const formattedPeriod = formatDateRangeRo(
    booking.start_date,
    booking.end_date
  );
  const formattedDays = formatDaysRo(booking.total_days);
  const ownerNetRon =
    payment?.owner_payout_ron ??
    Math.max(
      0,
      Number(booking.total_price_ron) - Number(booking.platform_fee_ron)
    );
  const depositAmountRon = Number(payment?.deposit_amount_ron) || 0;

  const hasSecondaryActions =
    booking.status === "confirmed" || booking.status === "completed";
  const hasPrimaryActions =
    (role === "owner" &&
      (booking.status === "pending" || booking.status === "confirmed")) ||
    (role === "renter" && booking.status === "pending") ||
    (role === "renter" &&
      booking.status === "confirmed" &&
      (!payment || payment.payment_status === "unpaid")) ||
    (booking.status === "completed" && !reviewSuccess);

  async function handleCheckout() {
    setPaymentBusy(true);
    setPaymentError(null);
    setPaymentSuccess(null);

    try {
      const res = await initiateBookingCheckoutAction(booking.id);
      if (!res.success) {
        setPaymentError(
          res.error || "Nu s-a putut iniția plata pentru această rezervare."
        );
        return;
      }

      if (res.data?.checkoutUrl) {
        if (isSafeExternalRedirectUrl(res.data.checkoutUrl, ["stripe.com"])) {
          window.location.href = res.data.checkoutUrl;
          return;
        }
        setPaymentError("Link-ul de plată returnat de procesator este invalid.");
        return;
      }

      if (res.data?.simulated) {
        setPaymentSuccess(
          "Plata și garanția returnabilă au fost înregistrate și protejate cu succes."
        );
        router.refresh();
      } else {
        setPaymentSuccess("Plata a fost procesată cu succes.");
        router.refresh();
      }
    } catch {
      setPaymentError("Eroare la comunicarea cu serverul de plăți.");
    } finally {
      setPaymentBusy(false);
    }
  }

  async function handleDepositSettlement(
    decision: "release_all" | "retain_deposit"
  ) {
    setPaymentBusy(true);
    setPaymentError(null);
    setPaymentSuccess(null);

    try {
      const res = await releaseEscrowAndDepositAction(booking.id, decision);
      if (!res.success) {
        setPaymentError(
          res.error ||
            "Nu s-a putut finaliza decontarea pentru această rezervare."
        );
        return;
      }

      setPaymentSuccess(
        decision === "release_all"
          ? "Suma cuvenită a fost decontată, iar garanția returnabilă a fost eliberată chiriașului."
          : "Decontarea a fost procesată, iar garanția a fost reținută conform deciziei tale."
      );
      router.refresh();
    } catch {
      setPaymentError("Eroare la comunicarea cu serverul de plăți.");
    } finally {
      setPaymentBusy(false);
    }
  }

  async function handleTransition(
    nextStatus: "confirmed" | "rejected" | "completed" | "cancelled"
  ) {
    setBusy(true);
    setErrorMsg(null);

    try {
      const res = await updateBookingStatusAction(booking.id, nextStatus);
      if (res && !res.success) {
        setErrorMsg(res.error || "Nu s-a putut actualiza starea rezervării.");
      } else {
        router.refresh();
      }
    } catch {
      setErrorMsg("Eroare la comunicarea cu serverul. Încearcă din nou.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReviewBusy(true);
    setReviewError(null);
    setReviewSuccess(null);

    const formData = new FormData(event.currentTarget);
    formData.set("booking_id", booking.id);
    formData.set("rating", String(rating));

    try {
      const res = await createReviewAction(formData);
      if (res && !res.success) {
        setReviewError(res.error || "Recenzia nu a putut fi salvată.");
      } else {
        setReviewSuccess(
          res?.message || "Îți mulțumim! Recenzia ta a fost publicată."
        );
        setShowReviewForm(false);
        router.refresh();
      }
    } catch {
      setReviewError("Eroare la trimiterea recenziei către server.");
    } finally {
      setReviewBusy(false);
    }
  }

  const reviewErrorId = `review-error-${booking.id}`;

  return (
    <article className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-xs hover:border-slate-300 transition-all space-y-3">
      {/* Corp compact: Miniatură + Titlu clicabil & badge-uri pe un singur rând + Perioadă + Partener & Telefon */}
      <div className="flex items-start gap-3">
        <Link
          href={`/obiect/${booking.listing_id}`}
          className="w-14 h-14 rounded-xl overflow-hidden border border-slate-200/80 bg-slate-100 shrink-0 flex items-center justify-center hover:opacity-90 transition-opacity"
        >
          {thumbUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbUrl}
              alt={booking.listing?.title || "Echipament închiriat"}
              className="w-full h-full object-cover"
            />
          ) : (
            <Package
              className="w-5 h-5 text-slate-400"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          )}
        </Link>

        <div className="min-w-0 flex-1 space-y-1">
          {/* Antet compact pe un singur rând: titlu clicabil + badge rol (opțional) + badge status */}
          <div className="flex items-start justify-between gap-2">
            <Link
              href={`/obiect/${booking.listing_id}`}
              className="font-display text-sm sm:text-base font-bold text-ink hover:text-ochre transition-colors leading-snug line-clamp-1"
            >
              {booking.listing?.title || "Echipament din catalogul RentA"}
            </Link>

            <div className="flex items-center gap-1.5 shrink-0">
              {showRoleBadge && (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    role === "owner"
                      ? "bg-ochre-light text-ochre border-ochre/25"
                      : "bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  {role === "owner" ? "Dat în chirie" : "Închiriat"}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${badge.className}`}
              >
                <badge.Icon
                  className="w-3 h-3 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>{badge.label}</span>
              </span>
            </div>
          </div>

          {/* Perioadă pe un rând */}
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Calendar
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="font-medium text-ink">{formattedPeriod}</span>
            <span className="text-slate-300" aria-hidden="true">
              &middot;
            </span>
            <span>{formattedDays}</span>
          </div>

          {/* Partener și telefon clicabil pe un singur rând */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1 min-w-0">
              <User
                className="w-3.5 h-3.5 text-ink-muted shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>{role === "owner" ? "Chiriaș:" : "Proprietar:"}</span>
              <Link
                href={`/profil/${partnerId}`}
                className="font-semibold text-ink hover:text-ochre hover:underline transition-colors truncate"
              >
                {partnerName}
              </Link>
            </span>

            {partnerPhone ? (
              <>
                <span className="text-slate-300" aria-hidden="true">
                  &middot;
                </span>
                <a
                  href={`tel:${partnerPhone.replace(/[^\d+]/g, "")}`}
                  className="inline-flex items-center gap-1 text-ochre font-semibold hover:underline shrink-0"
                >
                  <Phone
                    className="w-3 h-3 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>{partnerPhone}</span>
                </a>
              </>
            ) : booking.status === "pending" ? (
              <>
                <span className="text-slate-300" aria-hidden="true">
                  &middot;
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                  <Phone
                    className="w-3 h-3 shrink-0 text-slate-400"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Telefon vizibil după confirmare</span>
                </span>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {/* Notă atașată de chiriaș */}
      {booking.notes && (
        <div className="rounded-xl bg-slate-50/90 border border-slate-100 px-3 py-1.5 text-xs text-ink-muted leading-relaxed">
          <span className="font-semibold text-ink">Mesaj: </span>
          <span>&ldquo;{booking.notes}&rdquo;</span>
        </div>
      )}

      {/* Bandă unificată: Preț total + detaliu inline (stânga) și status plată (dreapta) */}
      <div className="px-3 py-2 rounded-xl bg-slate-50/90 border border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          <span className="font-display text-sm font-extrabold text-ink">
            {formatRon(booking.total_price_ron)} RON
          </span>
          {role === "owner" && (
            <span className="text-[11px] text-ink-muted">
              &middot; net {formatRon(ownerNetRon)} RON
            </span>
          )}
          {depositAmountRon > 0 && (
            <span className="text-[11px] text-ink-muted">
              &middot; garanție {formatRon(depositAmountRon)} RON
            </span>
          )}
        </div>

        {(booking.status === "confirmed" || booking.status === "completed") && (
          <div className="flex flex-wrap items-center gap-1.5">
            {!payment || payment.payment_status === "unpaid" ? (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full text-[11px]">
                <CreditCard
                  className="w-3 h-3 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>De achitat</span>
              </span>
            ) : payment.payment_status === "paid" ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[11px]">
                <ShieldCheck
                  className="w-3 h-3 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Plată protejată</span>
              </span>
            ) : payment.payment_status === "released" ? (
              <>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[11px]">
                  <Check
                    className="w-3 h-3 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Plată decontată</span>
                </span>
                {payment.deposit_status === "released" && (
                  <span className="text-[11px] text-emerald-700 font-medium">
                    &middot; garanție returnată
                  </span>
                )}
                {payment.deposit_status === "captured" && (
                  <span className="text-[11px] text-rose-700 font-medium">
                    &middot; garanție reținută
                  </span>
                )}
              </>
            ) : (
              <span className="inline-flex items-center font-semibold text-slate-700 bg-white border border-slate-200 px-2.5 py-0.5 rounded-full text-[11px]">
                {getFallbackPaymentStatusLabel(payment.payment_status)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Panou Decontare și eliberare garanție pentru proprietar după finalizare */}
      {role === "owner" &&
        booking.status === "completed" &&
        payment?.payment_status === "paid" && (
          <div className="rounded-xl border border-ochre/25 bg-ochre-light/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <h3 className="text-xs font-bold text-ink">
                Decontare și eliberare garanție
              </h3>
              <p className="text-[11px] text-ink-muted leading-snug">
                Confirmă returnarea în stare bună pentru a elibera garanția și a
                încasa suma cuvenită.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                disabled={paymentBusy}
                onClick={() => handleDepositSettlement("release_all")}
                className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
              >
                {paymentBusy ? (
                  "Se procesează..."
                ) : (
                  <>
                    <Check
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>
                      Eliberează și încasează (
                      {formatRon(payment.owner_payout_ron)} RON)
                    </span>
                  </>
                )}
              </button>
              {depositAmountRon > 0 && (
                <button
                  type="button"
                  disabled={paymentBusy}
                  onClick={() => handleDepositSettlement("retain_deposit")}
                  className="w-full sm:w-auto justify-center inline-flex items-center px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 font-semibold text-xs transition-colors disabled:opacity-50"
                >
                  Reține garanția ({formatRon(depositAmountRon)} RON)
                </button>
              )}
            </div>
          </div>
        )}

      {/* Mesaje de feedback (eroare / succes) */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 flex items-center gap-2"
        >
          <AlertTriangle
            className="w-3.5 h-3.5 shrink-0 text-rose-600"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>{errorMsg}</span>
        </div>
      )}

      {paymentError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 flex items-center gap-2"
        >
          <AlertTriangle
            className="w-3.5 h-3.5 shrink-0 text-rose-600"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>{paymentError}</span>
        </div>
      )}

      {paymentSuccess && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2
            className="w-3.5 h-3.5 shrink-0 text-emerald-600"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>{paymentSuccess}</span>
        </div>
      )}

      {reviewSuccess && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2
            className="w-3.5 h-3.5 shrink-0 text-emerald-600"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>{reviewSuccess}</span>
        </div>
      )}

      {/* Bară compactă de acțiuni (randată doar dacă există acțiuni disponibile) */}
      {(hasSecondaryActions || hasPrimaryActions) && (
        <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2">
          {hasSecondaryActions ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href={`/rezervarile-mele/${booking.id}/proces-verbal`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-ink text-xs font-semibold transition-colors"
              >
                <Camera
                  className="w-3.5 h-3.5 shrink-0 text-ochre"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Predare &amp; poze</span>
              </Link>
              <Link
                href={`/rezervarile-mele/${booking.id}/disputa`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-200 text-ink-muted hover:text-amber-900 text-xs font-semibold transition-colors"
              >
                <AlertTriangle
                  className="w-3.5 h-3.5 shrink-0 text-amber-600"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Raportează o problemă</span>
              </Link>
            </div>
          ) : (
            <div className="hidden sm:block" />
          )}

          {hasPrimaryActions && (
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
              {/* Acțiuni disponibile pentru PROPRIETAR */}
              {role === "owner" && booking.status === "pending" && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleTransition("confirmed")}
                    className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
                  >
                    {busy ? (
                      "Se procesează..."
                    ) : (
                      <>
                        <Check
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Acceptă rezervarea</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleTransition("rejected")}
                    className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <X
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Refuză</span>
                  </button>
                </>
              )}

              {role === "owner" && booking.status === "confirmed" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleTransition("completed")}
                  className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
                >
                  <CheckCircle2
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>
                    {busy ? "Se finalizează..." : "Finalizează închirierea"}
                  </span>
                </button>
              )}

              {/* Acțiuni disponibile pentru CHIRIAȘ */}
              {role === "renter" && booking.status === "pending" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleTransition("cancelled")}
                  className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-ink text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <X
                    className="w-3.5 h-3.5 shrink-0 text-ink-muted"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>{busy ? "Se anulează..." : "Anulează cererea"}</span>
                </button>
              )}

              {role === "renter" &&
                booking.status === "confirmed" &&
                (!payment || payment.payment_status === "unpaid") && (
                  <button
                    type="button"
                    disabled={paymentBusy}
                    onClick={handleCheckout}
                    className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
                  >
                    {paymentBusy ? (
                      "Se inițiază plata..."
                    ) : (
                      <>
                        <CreditCard
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Plătește și protejează garanția</span>
                      </>
                    )}
                  </button>
                )}

              {/* Buton recenzie pentru rezervările finalizate */}
              {booking.status === "completed" && !reviewSuccess && (
                <button
                  type="button"
                  aria-expanded={showReviewForm}
                  onClick={() => setShowReviewForm((prev) => !prev)}
                  className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors"
                >
                  {showReviewForm ? (
                    <>
                      <X
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Închide formularul</span>
                    </>
                  ) : (
                    <>
                      <Star
                        className="w-3.5 h-3.5 fill-amber-300 text-amber-300 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Lasă o recenzie</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Formular modern expandabil de recenzie (1–5 stele) */}
      {booking.status === "completed" && showReviewForm && (
        <form
          onSubmit={handleReviewSubmit}
          className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80">
            <div>
              <h3 className="font-display text-sm font-bold text-ink">
                Evaluează această închiriere
              </h3>
              <p className="text-xs text-ink-muted">
                Ajută ceilalți membri RentA cu părerea ta sinceră.
              </p>
            </div>
            <span className="text-xs font-semibold text-ochre bg-ochre-light px-2.5 py-0.5 rounded-full">
              {rating} {rating === 1 ? "stea" : "stele"} din 5
            </span>
          </div>

          {reviewError && (
            <div
              id={reviewErrorId}
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
            >
              {reviewError}
            </div>
          )}

          <input type="hidden" name="booking_id" value={booking.id} />
          <input type="hidden" name="rating" value={rating} />

          {/* Selector interactiv 1..5 stele */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-ink">
              Notă acordată
            </legend>
            <div className="flex flex-wrap items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => {
                const isSelected = rating === star;
                const isFilled = star <= rating;
                return (
                  <button
                    key={star}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setRating(star)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
                      isSelected
                        ? "bg-ochre text-white border-ochre shadow-sm"
                        : "bg-white text-ink border-slate-200 hover:border-ochre/40 hover:bg-ochre-light/40"
                    }`}
                  >
                    <span>{star}</span>
                    <Star
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected
                          ? "fill-amber-300 text-amber-300"
                          : isFilled
                            ? "fill-amber-400 text-amber-400"
                            : "text-slate-300"
                      }`}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Comentariu recenzie */}
          <div className="space-y-1.5">
            <label
              htmlFor={`comment-${booking.id}`}
              className="block text-xs font-semibold text-ink"
            >
              Experiența ta
            </label>
            <textarea
              id={`comment-${booking.id}`}
              name="comment"
              rows={3}
              required
              minLength={3}
              aria-describedby={reviewError ? reviewErrorId : undefined}
              placeholder="Cum a decurs predarea, comunicarea și în ce stare a fost echipamentul?"
              className="catalog-input"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowReviewForm(false)}
              className="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 inline-flex items-center px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-ink text-xs font-semibold transition-colors"
            >
              Renunță
            </button>
            <button
              type="submit"
              disabled={reviewBusy}
              className="w-full sm:w-auto justify-center min-h-[44px] sm:min-h-0 inline-flex items-center px-4 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              {reviewBusy ? "Se publică..." : "Publică recenzia"}
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
