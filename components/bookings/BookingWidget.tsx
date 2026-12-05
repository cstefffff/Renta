"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Tag,
  X,
} from "lucide-react";
import { createBookingAction } from "@/app/actions/bookings";
import { validatePromoCodeForBookingAction } from "@/app/actions/marketing";
import { DateRangePicker } from "@/components/bookings/DateRangePicker";
import { formatDateRangeRo, getTodayLocalKey } from "@/lib/utils/booking-dates";
import type {
  CancellationPolicy,
  PromoCodeValidationData,
  UnavailableDateRange,
} from "@/lib/types/database";

/**
 * Calculatorul și Formularul de Rezervare (`components/bookings/BookingWidget.tsx`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Este un Client Component (`"use client"`) care calculează în timp real prin `useMemo`:
 *   1. Dacă durata selectată respectă durata minimă impusă de proprietar (`minRentalDays`).
 *   2. Dacă intervalul `[startDate, endDate]` se intersectează matematic (`start <= r.end && end >= r.start`)
 *      cu vreun interval deja confirmat din `unavailableRanges`.
 *   3. Costul total al închirierii și comisionul inclus.
 * - La trimitere apelează Server Action-ul `createBookingAction(formData)` și
 *   afișează instant confirmarea sau mesajul de eroare fără a reîncărca pagina.
 */
interface BookingWidgetProps {
  listingId: string;
  /** Slug-ul categoriei anunțului — folosit la validarea codurilor promoționale pe categorie. */
  categorySlug?: string;
  pricePerDay: number;
  /** Păstrat opțional pentru compatibilitate viitoare; platforma afișează exclusiv tariful pe zi. */
  pricePerHour?: number | null;
  depositRon?: number;
  minRentalDays?: number;
  cancellationPolicy?: CancellationPolicy;
  unavailableRanges?: UnavailableDateRange[];
  isOwner: boolean;
  isLoggedIn: boolean;
  isAvailable: boolean;
  /** Rata efectivă de comision (%) pentru categoria anunțului (default 10%). */
  commissionRatePct?: number;
  /** `true` când platforma este în mentenanță sau rezervările noi sunt blocate global. */
  bookingsBlocked?: boolean;
}

function formatDaysLabel(days: number): string {
  return days === 1 ? "1 zi" : `${days} zile`;
}

function getCancellationLabel(policy: CancellationPolicy): string {
  switch (policy) {
    case "flexible":
      return "Flexibilă (anulare gratuită cu min. 24h înainte)";
    case "strict":
      return "Strictă (anulare gratuită cu min. 7 zile înainte)";
    default:
      return "Moderată (anulare gratuită cu min. 48h înainte)";
  }
}

export function BookingWidget({
  listingId,
  categorySlug,
  pricePerDay,
  depositRon = 0,
  minRentalDays = 1,
  cancellationPolicy = "flexible",
  unavailableRanges = [],
  isOwner,
  isLoggedIn,
  isAvailable,
  commissionRatePct = 10,
  bookingsBlocked = false,
}: BookingWidgetProps) {
  const router = useRouter();
  const [startDate, setStartDate] = useState<string>(() => getTodayLocalKey());
  const [endDate, setEndDate] = useState<string>(() => getTodayLocalKey());
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    message: string;
  } | null>(null);

  // Stare opțională pentru aplicarea unui cod promoțional (Faza 19 / M19.3)
  const [promoExpanded, setPromoExpanded] = useState<boolean>(false);
  const [promoInput, setPromoInput] = useState<string>("");
  const [promoBusy, setPromoBusy] = useState<boolean>(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [appliedPromo, setAppliedPromo] =
    useState<PromoCodeValidationData | null>(null);

  const effectiveCommissionPct =
    Number.isFinite(commissionRatePct) && commissionRatePct >= 0
      ? Math.round(commissionRatePct * 100) / 100
      : 10;

  // Calculăm în timp real numărul de zile, costul (inclusiv eventuala reducere promo)
  // și verificăm suprapunerile calendaristice
  const calculation = useMemo(() => {
    if (!startDate || !endDate) {
      return {
        valid: false,
        totalDays: 0,
        rawTotalRon: 0,
        discountRon: 0,
        totalRon: 0,
        feeRon: 0,
        belowMinDays: false,
        overlappingRange: null as UnavailableDateRange | null,
      };
    }

    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    const diffMs = end.getTime() - start.getTime();
    if (diffMs < 0 || Number.isNaN(diffMs)) {
      return {
        valid: false,
        totalDays: 0,
        rawTotalRon: 0,
        discountRon: 0,
        totalRon: 0,
        feeRon: 0,
        belowMinDays: false,
        overlappingRange: null as UnavailableDateRange | null,
      };
    }

    const totalDays = Math.max(
      1,
      Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1
    );

    const belowMinDays = totalDays < minRentalDays;

    // Două intervale [A, B] și [C, D] în format YYYY-MM-DD se intersectează dacă A <= D && B >= C
    const overlappingRange =
      unavailableRanges.find(
        (r) => startDate <= r.end_date && endDate >= r.start_date
      ) ?? null;

    const rawTotalRon = Math.round(totalDays * pricePerDay * 100) / 100;
    const discountRon = appliedPromo
      ? Math.max(
          0,
          Math.min(rawTotalRon, Math.round(appliedPromo.discountRon * 100) / 100)
        )
      : 0;
    const totalRon = Math.max(
      0,
      Math.round((rawTotalRon - discountRon) * 100) / 100
    );
    // Comisionul platformei se calculează asupra sumei finale reduse (identic cu server-ul)
    const feeRon =
      Math.round(totalRon * (effectiveCommissionPct / 100) * 100) / 100;

    return {
      valid: !belowMinDays && !overlappingRange,
      totalDays,
      rawTotalRon,
      discountRon,
      totalRon,
      feeRon,
      belowMinDays,
      overlappingRange,
    };
  }, [
    startDate,
    endDate,
    pricePerDay,
    minRentalDays,
    unavailableRanges,
    effectiveCommissionPct,
    appliedPromo,
  ]);

  async function handleApplyPromo() {
    const cleanCode = promoInput.trim().toUpperCase();
    if (!cleanCode) {
      setPromoError("Introdu un cod promoțional.");
      return;
    }
    if (calculation.rawTotalRon <= 0) {
      setPromoError("Selectează mai întâi o perioadă validă de închiriere.");
      return;
    }

    setPromoBusy(true);
    setPromoError(null);
    try {
      const res = await validatePromoCodeForBookingAction({
        code: cleanCode,
        rentalAmountRon: calculation.rawTotalRon,
        categorySlug: categorySlug ?? null,
      });

      if (!res.success || !res.data || !res.data.valid) {
        setAppliedPromo(null);
        setPromoError(res.error || "Codul promoțional nu este valid.");
        return;
      }

      setAppliedPromo(res.data);
      setPromoInput(res.data.code);
      setPromoExpanded(false);
    } catch {
      setPromoError("Nu am putut verifica codul promoțional. Încearcă din nou.");
    } finally {
      setPromoBusy(false);
    }
  }

  function handleRemovePromo() {
    setAppliedPromo(null);
    setPromoInput("");
    setPromoError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (bookingsBlocked) {
      setErrorMsg(
        "Rezervările noi sunt temporar suspendate pe platformă. Încearcă din nou mai târziu."
      );
      return;
    }
    if (calculation.belowMinDays) {
      setErrorMsg(
        `Durata minimă de închiriere pentru acest obiect este de ${formatDaysLabel(
          minRentalDays
        )}.`
      );
      return;
    }
    if (calculation.overlappingRange) {
      setErrorMsg(
        `Perioada selectată se suprapune cu o rezervare confirmată (${formatDateRangeRo(
          calculation.overlappingRange.start_date,
          calculation.overlappingRange.end_date
        )}).`
      );
      return;
    }
    if (!calculation.valid) {
      setErrorMsg(
        "Data de returnare trebuie să fie după sau egală cu data de preluare."
      );
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSuccessInfo(null);

    const formData = new FormData(event.currentTarget);
    formData.set("listing_id", listingId);
    formData.set("start_date", startDate);
    formData.set("end_date", endDate);
    if (appliedPromo) {
      formData.set("promo_code", appliedPromo.code);
    }

    try {
      const result = await createBookingAction(formData);
      if (result && !result.success) {
        setErrorMsg(result.error || "Nu s-a putut înregistra rezervarea.");
      } else {
        setAppliedPromo(null);
        setPromoInput("");
        setPromoExpanded(false);
        setPromoError(null);
        setSuccessInfo({
          message:
            result?.message ||
            "Cererea de rezervare a fost înregistrată și trimisă proprietarului.",
        });
        router.refresh();
      }
    } catch {
      setErrorMsg("Eroare de comunicare la trimiterea cererii de rezervare.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <aside className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 sm:p-6 space-y-5">
      {/* Antet tarifar */}
      <div className="border-b border-slate-100 pb-4 flex items-baseline justify-between gap-3">
        <div>
          <div className="font-display text-2xl sm:text-3xl font-extrabold text-ink tracking-tight leading-none">
            {Number(pricePerDay).toFixed(0)} RON
            <span className="text-sm font-normal text-ink-muted"> / zi</span>
          </div>
          {depositRon > 0 && (
            <p className="text-xs text-ink-muted mt-1.5">
              Garanție returnabilă:{" "}
              <span className="font-semibold text-ink">
                {Number(depositRon).toFixed(0)} RON
              </span>
            </p>
          )}
        </div>
      </div>

      {/* Avertisment dacă rezervările noi sunt blocate la nivel de platformă */}
      {bookingsBlocked && (
        <div
          role="status"
          className="p-3.5 rounded-xl border border-amber-200/90 bg-amber-50/90 text-xs text-amber-950 font-medium flex items-start gap-2"
        >
          <AlertTriangle
            className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>
            Rezervările noi sunt temporar suspendate pe platformă. Te rugăm să
            revii în curând.
          </span>
        </div>
      )}

      {/* Avertisment dacă obiectul este indisponibil */}
      {!isAvailable && (
        <div className="p-3.5 rounded-xl border border-amber-200/90 bg-amber-50/80 text-xs text-amber-900 font-medium">
          Acest obiect este marcat ca indisponibil temporar de către proprietar.
        </div>
      )}

      {/* Stare: Proprietar / Confirmare / Formular */}
      {isOwner ? (
        <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-3">
          <div className="text-xs font-bold text-ink">
            Acesta este anunțul tău
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            Poți actualiza detaliile anunțului sau poți verifica cererile de
            rezervare primite.
          </p>
          <div className="flex flex-col gap-2 pt-1">
            <Link
              href={`/listarile-mele/${listingId}/editeaza`}
              className="w-full bg-ochre hover:bg-ochre-hover text-white font-semibold py-2.5 px-4 rounded-xl shadow-xs transition-colors text-center text-xs"
            >
              Editează anunțul
            </Link>
            <Link
              href="/rezervarile-mele"
              className="w-full bg-white hover:bg-slate-50 text-ink border border-slate-200 font-semibold py-2.5 px-4 rounded-xl transition-colors text-center text-xs"
            >
              Vezi cererile primite
            </Link>
          </div>
        </div>
      ) : successInfo ? (
        <div className="p-4 rounded-xl border border-emerald-200/90 bg-emerald-50/70 space-y-3 text-xs text-emerald-950">
          <div className="inline-flex items-center gap-1.5 font-bold text-emerald-800">
            <CheckCircle2
              className="w-4 h-4 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Cerere trimisă</span>
          </div>
          <p className="text-xs leading-relaxed text-emerald-900">
            {successInfo.message}
          </p>
          <div className="pt-1 flex flex-col gap-2">
            <Link
              href="/rezervarile-mele"
              className="w-full inline-flex items-center justify-center gap-1.5 bg-ochre hover:bg-ochre-hover text-white font-semibold py-2.5 px-4 rounded-xl shadow-xs transition-colors"
            >
              <span>Vezi în Rezervările Mele</span>
              <ArrowRight
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </Link>
            <button
              type="button"
              onClick={() => setSuccessInfo(null)}
              className="w-full bg-white hover:bg-slate-50 text-ink border border-slate-200 font-semibold py-2 px-4 rounded-xl transition-colors cursor-pointer"
            >
              Trimite altă cerere
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-800 font-medium">
              {errorMsg}
            </div>
          )}

          {calculation.overlappingRange && (
            <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-800">
              Zilele selectate se suprapun cu rezervarea confirmată{" "}
              <strong>
                {formatDateRangeRo(
                  calculation.overlappingRange.start_date,
                  calculation.overlappingRange.end_date
                )}
              </strong>
              . Alege alte date.
            </div>
          )}

          {calculation.belowMinDays && (
            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900">
              Durata minimă este de{" "}
              <strong>{formatDaysLabel(minRentalDays)}</strong> (ai selectat{" "}
              {formatDaysLabel(calculation.totalDays)}).
            </div>
          )}

          {/* Selector custom de interval: Preluare & Returnare */}
          <input type="hidden" name="start_date" value={startDate} />
          <input type="hidden" name="end_date" value={endDate} />
          {appliedPromo && (
            <input type="hidden" name="promo_code" value={appliedPromo.code} />
          )}
          <DateRangePicker
            startDate={startDate}
            endDate={endDate}
            onChange={(nextStart, nextEnd) => {
              setStartDate(nextStart);
              setEndDate(nextEnd);
              setErrorMsg(null);
              if (appliedPromo) {
                setAppliedPromo(null);
                setPromoExpanded(true);
                setPromoError(
                  "Perioada s-a modificat — apasă „Aplică” pentru a recalcula reducerea."
                );
              }
            }}
            unavailableRanges={unavailableRanges}
            minRentalDays={minRentalDays}
            disabled={!isAvailable || bookingsBlocked || loading}
          />

          {/* Cod promoțional opțional — colapsabil pentru a păstra formularul minimalist */}
          {isLoggedIn && isAvailable && !bookingsBlocked && (
            <div className="space-y-1.5">
              {appliedPromo ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-xs text-emerald-800">
                  <div className="inline-flex items-center gap-1.5 min-w-0">
                    <Tag
                      className="w-3.5 h-3.5 shrink-0 text-emerald-700"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span className="font-mono font-bold truncate">
                      {appliedPromo.code}
                    </span>
                    <span className="font-semibold tabular-nums whitespace-nowrap">
                      &middot; -{calculation.discountRon} RON
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemovePromo}
                    className="p-0.5 rounded-md text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer shrink-0"
                    aria-label="Elimină codul promoțional"
                    title="Elimină codul promoțional"
                  >
                    <X
                      className="w-3.5 h-3.5"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              ) : !promoExpanded ? (
                <button
                  type="button"
                  onClick={() => {
                    setPromoExpanded(true);
                    setPromoError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-ochre hover:text-ochre-hover transition-colors cursor-pointer"
                >
                  <Tag
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Ai un cod promoțional?</span>
                </button>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        if (promoError) setPromoError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleApplyPromo();
                        }
                      }}
                      placeholder="Cod promo (ex: RENTA10)"
                      disabled={promoBusy || loading}
                      aria-label="Cod promoțional"
                      className="min-w-0 flex-1 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono font-semibold uppercase text-ink placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:text-ink-muted/70 focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
                    />
                    <button
                      type="button"
                      onClick={() => void handleApplyPromo()}
                      disabled={promoBusy || loading || !promoInput.trim()}
                      className="px-3 py-1.5 rounded-xl bg-ink hover:bg-ink/90 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      {promoBusy ? "..." : "Aplică"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPromoExpanded(false);
                        setPromoError(null);
                      }}
                      disabled={promoBusy}
                      className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-ink-muted hover:text-ink transition-colors cursor-pointer shrink-0"
                      aria-label="Închide câmpul de cod promoțional"
                    >
                      <X
                        className="w-3.5 h-3.5"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                  {promoError && (
                    <p
                      role="alert"
                      className="text-[11px] font-medium text-rose-700 leading-snug"
                    >
                      {promoError}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Sumar preț calculat în timp real */}
          <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-2 text-xs">
            <div className="flex items-center justify-between text-ink-muted">
              <span>
                {calculation.totalDays > 0
                  ? `${formatDaysLabel(calculation.totalDays)} × ${Number(
                      pricePerDay
                    ).toFixed(0)} RON`
                  : "Închiriere"}
              </span>
              <span className="text-ink font-semibold tabular-nums">
                {calculation.totalDays > 0
                  ? `${calculation.rawTotalRon} RON`
                  : "—"}
              </span>
            </div>

            {appliedPromo && calculation.discountRon > 0 && (
              <div className="flex items-center justify-between text-[11px] text-emerald-700 font-semibold">
                <span>Reducere ({appliedPromo.code})</span>
                <span className="tabular-nums">
                  -{calculation.discountRon} RON
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] text-ink-muted">
              <span>Comision platformă inclus ({effectiveCommissionPct}%)</span>
              <span className="tabular-nums">
                {calculation.totalDays > 0 ? `${calculation.feeRon} RON` : "—"}
              </span>
            </div>

            {depositRon > 0 && (
              <div className="flex items-center justify-between text-[11px] text-ink">
                <span>Garanție returnabilă la predare</span>
                <span className="font-semibold tabular-nums">
                  {Number(depositRon).toFixed(0)} RON
                </span>
              </div>
            )}

            <div className="pt-2.5 border-t border-slate-200/80 flex items-center justify-between text-sm font-bold text-ink">
              <span>Total închiriere</span>
              <span className="text-ochre tabular-nums text-base inline-flex items-baseline gap-1.5">
                {calculation.totalDays > 0 ? (
                  <>
                    {calculation.discountRon > 0 && (
                      <span className="text-xs font-normal text-ink-muted line-through">
                        {calculation.rawTotalRon} RON
                      </span>
                    )}
                    <span>{calculation.totalRon} RON</span>
                  </>
                ) : (
                  "Dată invalidă"
                )}
              </span>
            </div>
          </div>

          {/* Condiții de anulare și durată minimă */}
          <div className="text-[11px] text-ink-muted space-y-1">
            <div>
              Durată minimă:{" "}
              <strong className="text-ink">
                {formatDaysLabel(minRentalDays)}
              </strong>
            </div>
            <div>
              Anulare:{" "}
              <strong className="text-ink">
                {getCancellationLabel(cancellationPolicy)}
              </strong>
            </div>
          </div>

          {/* Notă opțională către proprietar */}
          <div className="space-y-1.5">
            <label
              htmlFor="notes"
              className="block text-xs text-ink font-semibold"
            >
              Mesaj către proprietar (opțional)
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={2}
              placeholder="Ex: Pot ridica obiectul dimineața la 09:30?"
              className="min-w-0 w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm placeholder:text-xs text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15 transition-all resize-none"
            />
          </div>

          {/* Buton Submit sau Autentificare */}
          {isLoggedIn ? (
            <button
              type="submit"
              disabled={
                loading || !isAvailable || bookingsBlocked || !calculation.valid
              }
              className="w-full bg-ochre hover:bg-ochre-hover disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-3 px-5 rounded-xl shadow-xs transition-colors text-sm cursor-pointer"
            >
              {bookingsBlocked
                ? "Rezervări temporar suspendate"
                : loading
                ? "Se trimite cererea..."
                : "Trimite cerere de rezervare"}
            </button>
          ) : (
            <Link
              href="/login"
              className="w-full inline-flex items-center justify-center gap-1.5 bg-ochre hover:bg-ochre-hover text-white font-semibold py-3 px-5 rounded-xl shadow-xs transition-colors text-sm"
            >
              <span>Autentifică-te pentru a rezerva</span>
              <ArrowRight
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </Link>
          )}
        </form>
      )}

      {/* Notă discretă de protecție */}
      <div className="pt-4 border-t border-slate-100 flex items-start gap-2.5">
        <ShieldCheck
          className="w-4 h-4 text-ochre shrink-0 mt-0.5"
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <p className="text-[11px] text-ink-muted leading-relaxed">
          Datele de contact ale proprietarului devin vizibile în{" "}
          <strong className="text-ink font-semibold">Rezervările Mele</strong>{" "}
          imediat ce cererea este confirmată.
        </p>
      </div>
    </aside>
  );
}
