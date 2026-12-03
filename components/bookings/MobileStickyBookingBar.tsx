"use client";

import Link from "next/link";

/**
 * Componenta `MobileStickyBookingBar` — Bară Fixă Jos de Rezervare pe Mobil (`< lg`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Este un Client Component (`"use client"`) deoarece butonul „Rezervă acum”
 *   interacționează cu DOM-ul din browser (`document.getElementById("booking-widget")`)
 *   pentru a derula lin (smooth scroll) până la calculatorul de rezervare.
 * - Pe ecrane mari (`lg:` și peste), bara este ascunsă prin CSS (`lg:hidden`) deoarece
 *   `BookingWidget` este deja vizibil permanent în coloana din dreapta (`sticky top-24`).
 */
export interface MobileStickyBookingBarProps {
  pricePerDay: number;
  depositRon: number;
  isAvailable: boolean;
  isOwner: boolean;
  listingId: string;
}

export function MobileStickyBookingBar({
  pricePerDay,
  depositRon,
  isAvailable,
  isOwner,
  listingId,
}: MobileStickyBookingBarProps) {
  function handleScrollToBooking() {
    const widget = document.getElementById("booking-widget");
    widget?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] pb-safe print:hidden"
      role="region"
      aria-label="Rezervare rapidă"
    >
      <div className="px-4 py-3 flex items-center justify-between gap-3">
        {/* Stânga: Tarif zilnic + informație garanție */}
        <div className="min-w-0">
          <div className="flex items-baseline gap-1">
            <span className="font-display text-lg font-extrabold text-ink leading-none">
              {Number(pricePerDay).toFixed(0)} RON
            </span>
            <span className="text-xs text-ink-muted font-medium">/ zi</span>
          </div>
          <p className="text-[11px] text-ink-muted truncate mt-1">
            {depositRon > 0
              ? `Garanție ${Number(depositRon).toFixed(0)} RON`
              : "Fără garanție"}
          </p>
        </div>

        {/* Dreapta: CTA contextual (Proprietar / Indisponibil / Rezervă acum) */}
        {isOwner ? (
          <Link
            href={`/listarile-mele/${listingId}/editeaza`}
            className="min-h-[44px] inline-flex items-center justify-center px-5 rounded-xl bg-ochre hover:bg-ochre-hover text-white font-semibold text-sm shadow-sm transition-all shrink-0"
          >
            Editează anunțul
          </Link>
        ) : !isAvailable ? (
          <button
            type="button"
            disabled
            className="min-h-[44px] px-5 rounded-xl bg-slate-100 text-ink-muted border border-slate-200 font-semibold text-sm cursor-not-allowed shrink-0"
          >
            Indisponibil
          </button>
        ) : (
          <button
            type="button"
            onClick={handleScrollToBooking}
            className="min-h-[44px] px-5 rounded-xl bg-ochre hover:bg-ochre-hover text-white font-semibold text-sm shadow-sm transition-all shrink-0 cursor-pointer"
          >
            Rezervă acum
          </button>
        )}
      </div>
    </div>
  );
}
