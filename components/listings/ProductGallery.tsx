"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ImageOff } from "lucide-react";

/**
 * Componenta `ProductGallery` — Galerie Foto Curată și Interactivă pentru `/obiect/[id]`.
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Este un Client Component (`"use client"`) deoarece gestionează starea locală
 *   a indexului fotografiei active (`activeIndex` prin hook-ul `useState(0)`).
 * - Folosim `useRef` (`touchStartRef`) pentru a reține coordonatele `(x, y)` ale atingerii
 *   inițiale fără a declanșa re-randări inutile — analog unui câmp privat de instanță în Java
 *   care păstrează stare tranzitorie între evenimente (`onTouchStart` -> `onTouchEnd`).
 * - Când un anunț are mai multe fotografii (`images.length > 1`), utilizatorul poate
 *   naviga prin touch swipe stânga/dreapta, butoanele circulare sau miniaturile dedesubt.
 */
export interface ProductGalleryProps {
  images: { id?: string; url: string; display_order?: number | null }[];
  title: string;
}

const SWIPE_THRESHOLD_PX = 40;

export function ProductGallery({ images, title }: ProductGalleryProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const totalImages = images.length;
  const safeIndex =
    totalImages > 0 ? Math.min(activeIndex, totalImages - 1) : 0;
  const currentImage = totalImages > 0 ? images[safeIndex] : null;

  function handlePrev() {
    if (totalImages <= 1) return;
    setActiveIndex((prev) => (prev - 1 + totalImages) % totalImages);
  }

  function handleNext() {
    if (totalImages <= 1) return;
    setActiveIndex((prev) => (prev + 1) % totalImages);
  }

  function handleTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    if (totalImages <= 1 || event.touches.length !== 1) return;
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(event: React.TouchEvent<HTMLDivElement>) {
    if (totalImages <= 1 || !touchStartRef.current) return;
    const touch = event.changedTouches[0];
    if (!touch) {
      touchStartRef.current = null;
      return;
    }

    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    // Declanșăm navigarea doar dacă mișcarea este predominant orizontală și depășește pragul de 40px
    if (
      Math.abs(deltaX) >= SWIPE_THRESHOLD_PX &&
      Math.abs(deltaX) > Math.abs(deltaY)
    ) {
      if (deltaX < 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
  }

  if (!currentImage) {
    return (
      <div className="h-64 sm:h-80 w-full rounded-2xl border border-slate-200/80 bg-slate-100/80 shadow-2xs flex flex-col items-center justify-center p-6 text-center space-y-2.5">
        <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200/80 text-ink-muted flex items-center justify-center">
          <ImageOff
            className="w-5 h-5"
            strokeWidth={1.8}
            aria-hidden="true"
          />
        </div>
        <p className="text-sm font-semibold text-ink">
          Fără fotografie atașată
        </p>
        <p className="text-xs text-ink-muted max-w-xs">
          Proprietarul nu a adăugat încă imagini pentru acest anunț.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Fotografia principală cu suport nativ de touch swipe */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative aspect-[4/3] sm:aspect-[16/10] w-full bg-slate-100 rounded-2xl overflow-hidden border border-slate-200/80 shadow-2xs group touch-pan-y select-none"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={currentImage.url}
          alt={`${title} - fotografia ${safeIndex + 1} din ${totalImages}`}
          draggable={false}
          className="w-full h-full object-cover transition-opacity duration-200"
        />

        {/* Săgeți de navigare — afișate doar când există mai mult de o imagine */}
        {totalImages > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Fotografia anterioară"
              className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/90 hover:bg-white text-ink shadow-md flex items-center justify-center transition-all cursor-pointer"
            >
              <ChevronLeft
                className="w-5 h-5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={handleNext}
              aria-label="Fotografia următoare"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/90 hover:bg-white text-ink shadow-md flex items-center justify-center transition-all cursor-pointer"
            >
              <ChevronRight
                className="w-5 h-5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </button>
          </>
        )}

        {/* Badge discret `1 / N` în colțul din dreapta-jos */}
        {totalImages > 1 && (
          <span className="absolute bottom-3 right-3 bg-slate-900/75 backdrop-blur-sm text-white text-[11px] font-medium tabular-nums px-2.5 py-1 rounded-full">
            {safeIndex + 1} / {totalImages}
          </span>
        )}
      </div>

      {/* Miniaturi interactive — afișate doar când există mai mult de o imagine */}
      {totalImages > 1 && (
        <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
          {images.map((img, idx) => {
            const isSelected = idx === safeIndex;
            return (
              <button
                key={img.id || `${img.url}-${idx}`}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Selectează fotografia ${idx + 1}`}
                aria-current={isSelected ? "true" : undefined}
                className={`relative aspect-[4/3] bg-slate-100 rounded-xl overflow-hidden border transition-all cursor-pointer ${
                  isSelected
                    ? "ring-2 ring-ochre border-ochre opacity-100"
                    : "border-slate-200/80 opacity-70 hover:opacity-100"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.url}
                  alt={`${title} - miniatură ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
