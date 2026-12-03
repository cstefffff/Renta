"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Maximize2,
  X,
} from "lucide-react";

/**
 * Componenta `ProductGallery` — Galerie Foto Curată și Interactivă pentru `/obiect/[id]`.
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Este un Client Component (`"use client"`) deoarece gestionează două stări locale
 *   reactive (`useState`): `activeIndex` (poza selectată) și `isLightboxOpen` (dacă
 *   fereastra modală Fullscreen Lightbox este deschisă).
 * - Folosim `useRef` (`touchStartRef` și `didSwipeRef`) pentru a reține date tranzitorii
 *   între evenimente (`onTouchStart` -> `onTouchEnd` -> `onClick`) fără a declanșa
 *   re-randări inutile — analog unor câmpuri private de instanță în Java.
 * - Fotografia principală folosește `object-contain` peste un fundal blurat cu aceeași
 *   imagine (`object-cover blur-2xl`), astfel încât atât pozele portret (verticale),
 *   cât și cele landscape (orizontale) să fie afișate 100% întregi, fără crop.
 * - În modul Lightbox, folosim `useEffect` (analog unui hook de ciclu de viață / listener
 *   înregistrat și dezînregistrat în `finally`) pentru tastatură (`Escape`, `ArrowLeft`,
 *   `ArrowRight`) și pentru blocarea sigură a scroll-ului paginii (`wheel`, `touchmove`
 *   cu `{ passive: false }`), fără a modifica `overflow` pe `html`/`body` (ceea ce ar
 *   strica elementele `position: sticky`).
 */
export interface ProductGalleryProps {
  images: { id?: string; url: string; display_order?: number | null }[];
  title: string;
}

const SWIPE_THRESHOLD_PX = 40;

export function ProductGallery({ images, title }: ProductGalleryProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);

  const totalImages = images.length;
  const safeIndex =
    totalImages > 0 ? Math.min(activeIndex, totalImages - 1) : 0;
  const currentImage = totalImages > 0 ? images[safeIndex] : null;

  const handlePrev = useCallback(() => {
    if (totalImages <= 1) return;
    setActiveIndex((prev) => (prev - 1 + totalImages) % totalImages);
  }, [totalImages]);

  const handleNext = useCallback(() => {
    if (totalImages <= 1) return;
    setActiveIndex((prev) => (prev + 1) % totalImages);
  }, [totalImages]);

  // Efect pentru navigarea cu tastatura și blocarea sigură a scroll-ului când Lightbox-ul este deschis
  useEffect(() => {
    if (!isLightboxOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsLightboxOpen(false);
      } else if (event.key === "ArrowLeft") {
        handlePrev();
      } else if (event.key === "ArrowRight") {
        handleNext();
      }
    }

    function preventBackgroundScroll(event: WheelEvent | TouchEvent) {
      const target = event.target as HTMLElement | null;
      // Permitem scroll-ul orizontal în interiorul benzii de miniaturi din Lightbox
      if (target?.closest('[data-lightbox-thumbs="true"]')) {
        return;
      }
      event.preventDefault();
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("wheel", preventBackgroundScroll, {
      passive: false,
    });
    window.addEventListener("touchmove", preventBackgroundScroll, {
      passive: false,
    });

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("wheel", preventBackgroundScroll);
      window.removeEventListener("touchmove", preventBackgroundScroll);
    };
  }, [isLightboxOpen, handlePrev, handleNext]);

  function handleTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    if (totalImages <= 1 || event.touches.length !== 1) return;
    const touch = event.touches[0];
    didSwipeRef.current = false;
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
      didSwipeRef.current = true;
      if (deltaX < 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
  }

  function handleMainFrameClick() {
    // Dacă utilizatorul tocmai a făcut swipe pe ecran tactil, nu deschidem Lightbox-ul accidental
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    setIsLightboxOpen(true);
  }

  function handleLightboxBackdropClick() {
    // Dacă utilizatorul tocmai a făcut swipe în Lightbox, nu închidem overlay-ul accidental
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    setIsLightboxOpen(false);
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
      {/* Fotografia principală: afișare 100% întreagă (`object-contain`) peste fundal blurat elegant */}
      <div
        onClick={handleMainFrameClick}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative aspect-[4/3] sm:aspect-[16/10] w-full bg-slate-100 rounded-2xl overflow-hidden border border-slate-200/80 shadow-2xs group touch-pan-y select-none cursor-zoom-in"
      >
        {/* Strat fundal decorativ blurat (acoperă marginile laterale la pozele portret) */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={currentImage.url}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-35 pointer-events-none select-none"
        />

        {/* Imaginea principală neîncadrată/fără crop */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={currentImage.url}
          alt={`${title} - fotografia ${safeIndex + 1} din ${totalImages}`}
          draggable={false}
          className="relative z-10 w-full h-full object-contain transition-opacity duration-200"
        />

        {/* Badge discret pentru deschiderea Lightbox-ului Fullscreen */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsLightboxOpen(true);
          }}
          aria-label="Mărește fotografia pe tot ecranul"
          className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 bg-slate-900/70 hover:bg-slate-900/85 backdrop-blur-sm text-white text-[11px] font-medium px-2.5 py-1.5 rounded-full shadow-xs transition-colors cursor-pointer"
        >
          <Maximize2
            className="w-3.5 h-3.5"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Mărește</span>
        </button>

        {/* Săgeți de navigare — afișate doar când există mai mult de o imagine */}
        {totalImages > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handlePrev();
              }}
              aria-label="Fotografia anterioară"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/90 hover:bg-white text-ink shadow-md flex items-center justify-center transition-all cursor-pointer"
            >
              <ChevronLeft
                className="w-5 h-5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleNext();
              }}
              aria-label="Fotografia următoare"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/90 hover:bg-white text-ink shadow-md flex items-center justify-center transition-all cursor-pointer"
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
          <span className="absolute bottom-3 right-3 z-20 pointer-events-none bg-slate-900/75 backdrop-blur-sm text-white text-[11px] font-medium tabular-nums px-2.5 py-1 rounded-full">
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

      {/* Lightbox Fullscreen interactiv (mobil + desktop) */}
      {isLightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Galerie foto mărită: ${title}`}
          onClick={handleLightboxBackdropClick}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="fixed inset-0 z-50 bg-white/95 backdrop-blur-md flex flex-col items-center justify-center p-4"
        >
          {/* Antet sus: contor `1 / N` în stânga și buton rotund `X` în dreapta */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-4 inset-x-4 z-20 flex items-center justify-between"
          >
            <span className="bg-slate-100 border border-slate-200/80 text-ink text-xs font-semibold tabular-nums px-3 py-1.5 rounded-full">
              {safeIndex + 1} / {totalImages}
            </span>

            <button
              type="button"
              onClick={() => setIsLightboxOpen(false)}
              aria-label="Închide galeria foto"
              className="min-w-[44px] min-h-[44px] rounded-full bg-white hover:bg-slate-100 border border-slate-200/90 text-ink shadow-xs flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>

          {/* Săgeți de navigare în Lightbox (doar când există > 1 imagini) */}
          {totalImages > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrev();
                }}
                aria-label="Fotografia anterioară"
                className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 min-w-[44px] min-h-[44px] rounded-full bg-white/95 hover:bg-white border border-slate-200/90 text-ink shadow-md flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft
                  className="w-6 h-6"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNext();
                }}
                aria-label="Fotografia următoare"
                className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 min-w-[44px] min-h-[44px] rounded-full bg-white/95 hover:bg-white border border-slate-200/90 text-ink shadow-md flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight
                  className="w-6 h-6"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </button>
            </>
          )}

          {/* Imaginea mare centrată (click-ul pe ea nu închide Lightbox-ul) */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={currentImage.url}
            alt={`${title} - fotografia mărită ${safeIndex + 1} din ${totalImages}`}
            draggable={false}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[80dvh] max-w-[94vw] object-contain rounded-2xl shadow-xl ring-1 ring-slate-200/80 select-none"
          />

          {/* Miniaturi discrete jos în Lightbox când există > 1 imagini */}
          {totalImages > 1 && (
            <div
              data-lightbox-thumbs="true"
              onClick={(e) => e.stopPropagation()}
              className="mt-4 max-w-[94vw] flex items-center gap-2 overflow-x-auto px-1 py-1 no-scrollbar"
            >
              {images.map((img, idx) => {
                const isSelected = idx === safeIndex;
                return (
                  <button
                    key={img.id || `lightbox-${img.url}-${idx}`}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Selectează fotografia ${idx + 1} în galerie`}
                    aria-current={isSelected ? "true" : undefined}
                    className={`relative shrink-0 w-14 h-10 sm:w-16 sm:h-12 rounded-lg overflow-hidden border transition-all cursor-pointer ${
                      isSelected
                        ? "ring-2 ring-ochre border-ochre opacity-100"
                        : "border-slate-200 opacity-65 hover:opacity-100"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.url}
                      alt={`${title} - miniatură galerie ${idx + 1}`}
                      draggable={false}
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
