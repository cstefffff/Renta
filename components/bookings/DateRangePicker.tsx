"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import {
  MONTH_NAMES_RO,
  WEEKDAY_SHORT_RO,
  formatDateRoFull,
  formatDateRoShort,
  getMonthGridCells,
  getTodayLocalKey,
  parseDateKey,
} from "@/lib/utils/booking-dates";
import type { UnavailableDateRange } from "@/lib/types/database";

/**
 * ============================================================================
 * Calendar Custom RentA de Selecție Interval (`components/bookings/DateRangePicker.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Este un Client Component (`"use client"`) controlat de părinte (`BookingWidget`):
 *   primește valorile curente `startDate` și `endDate` (șiruri `"YYYY-MM-DD"`)
 *   și notifică schimbările prin callback-ul `onChange(nextStart, nextEnd)`
 *   (exact ca un listener `BiConsumer<String, String>` în Java).
 * - Toate comparațiile calendaristice sunt făcute pe șiruri locale `"YYYY-MM-DD"`
 *   (ordonabile lexicografic în O(1)), evitând complet erorile de fus orar UTC
 *   (`±1 zi`).
 * - Panoul calendarului se deschide inline sub caseta compactă Preluare / Returnare,
 *   astfel încât pe ecrane mobile înguste nu produce overflow orizontal.
 */
export interface DateRangePickerProps {
  /** Data de preluare în format `"YYYY-MM-DD"`. */
  startDate: string;
  /** Data de returnare în format `"YYYY-MM-DD"`. */
  endDate: string;
  /** Callback apelat la orice actualizare a intervalului selectat. */
  onChange: (nextStart: string, nextEnd: string) => void;
  /** Intervale deja rezervate/confirmate care vor fi blocate vizual în calendar. */
  unavailableRanges?: UnavailableDateRange[];
  /** Durata minimă de închiriere impusă de proprietar (implicit 1 zi). */
  minRentalDays?: number;
  /** Dezactivează interacțiunea (ex. când obiectul este indisponibil sau se trimite formularul). */
  disabled?: boolean;
}

type ActiveField = "start" | "end";

/**
 * Verifică dacă o singură zi (`dateKey`) cade într-un interval indisponibil.
 * Condiție matematică: `r.start_date <= dateKey <= r.end_date`.
 */
function isDateUnavailable(
  dateKey: string,
  unavailableRanges: UnavailableDateRange[]
): boolean {
  return unavailableRanges.some(
    (range) => range.start_date <= dateKey && dateKey <= range.end_date
  );
}

/**
 * Verifică dacă intervalul închis `[fromKey, toKey]` conține cel puțin o zi
 * ocupată din `unavailableRanges`.
 * Două intervale `[A, B]` și `[C, D]` se intersectează dacă `A <= D && B >= C`.
 */
function rangeIntersectsUnavailable(
  fromKey: string,
  toKey: string,
  unavailableRanges: UnavailableDateRange[]
): boolean {
  return unavailableRanges.some(
    (range) => fromKey <= range.end_date && toKey >= range.start_date
  );
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
  unavailableRanges = [],
  minRentalDays = 1,
  disabled = false,
}: DateRangePickerProps) {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [activeField, setActiveField] = useState<ActiveField>("start");
  const [todayKey, setTodayKey] = useState<string | null>(null);
  const [hintMsg, setHintMsg] = useState<string | null>(null);

  // Inițializăm luna afișată determinist din `startDate` pentru a evita hydration mismatch
  const initialMonth = useMemo(() => {
    const parsedStart = parseDateKey(startDate);
    if (parsedStart) {
      return { year: parsedStart.year, month: parsedStart.month };
    }
    return { year: 2026, month: 1 };
  }, [startDate]);

  const [viewMonthState, setViewMonthState] = useState<{
    year: number;
    month: number;
  }>(initialMonth);

  // La montarea pe client citim data locală reală (fără trecere prin UTC)
  useEffect(() => {
    const localToday = getTodayLocalKey();
    setTodayKey(localToday);

    const parsedStart = parseDateKey(startDate);
    const parsedToday = parseDateKey(localToday);
    if (!parsedStart && parsedToday) {
      setViewMonthState({ year: parsedToday.year, month: parsedToday.month });
    }
    // Rulăm intenționat o singură dată la hidratarea pe client
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { year: viewYear, month: viewMonth } = viewMonthState;

  // Grila lunară (Luni .. Duminică, multiplu de 7) — recalculată doar când se schimbă luna
  const gridCells = useMemo(
    () => getMonthGridCells(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  // Determinăm dacă utilizatorul este deja pe luna curentă (pentru a bloca navigarea în trecut)
  const isAtOrBeforeCurrentMonth = useMemo(() => {
    if (!todayKey) return false;
    const parsedToday = parseDateKey(todayKey);
    if (!parsedToday) return false;
    if (viewYear < parsedToday.year) return true;
    return viewYear === parsedToday.year && viewMonth <= parsedToday.month;
  }, [todayKey, viewYear, viewMonth]);

  function openForField(field: ActiveField) {
    if (disabled) return;
    setHintMsg(null);

    // Dacă panoul este deja deschis pe același câmp, îl închidem (toggle natural)
    if (isOpen && activeField === field) {
      setIsOpen(false);
      return;
    }

    setActiveField(field);
    setIsOpen(true);

    // Sincronizăm luna afișată cu data câmpului apăsat (dacă există și nu e în trecut)
    const targetKey = field === "end" ? endDate || startDate : startDate;
    const parsedTarget = parseDateKey(targetKey);
    const parsedToday = todayKey ? parseDateKey(todayKey) : null;

    if (parsedTarget) {
      const targetBeforeCurrentMonth =
        parsedToday !== null &&
        (parsedTarget.year < parsedToday.year ||
          (parsedTarget.year === parsedToday.year &&
            parsedTarget.month < parsedToday.month));

      if (!targetBeforeCurrentMonth) {
        setViewMonthState({
          year: parsedTarget.year,
          month: parsedTarget.month,
        });
      }
    }
  }

  function handlePrevMonth() {
    if (isAtOrBeforeCurrentMonth) return;
    setViewMonthState((prev) =>
      prev.month === 1
        ? { year: prev.year - 1, month: 12 }
        : { year: prev.year, month: prev.month - 1 }
    );
  }

  function handleNextMonth() {
    setViewMonthState((prev) =>
      prev.month === 12
        ? { year: prev.year + 1, month: 1 }
        : { year: prev.year, month: prev.month + 1 }
    );
  }

  function handleGoToday() {
    const localToday = todayKey || getTodayLocalKey();
    const parsed = parseDateKey(localToday);
    if (parsed) {
      setViewMonthState({ year: parsed.year, month: parsed.month });
    }
  }

  function handleDayClick(dateKey: string, isCurrentMonth: boolean) {
    if (disabled) return;
    if (todayKey && dateKey < todayKey) return;
    if (isDateUnavailable(dateKey, unavailableRanges)) return;

    setHintMsg(null);

    // Dacă utilizatorul dă click pe o zi disponibilă din luna următoare, mutăm vederea acolo
    if (!isCurrentMonth) {
      const parsed = parseDateKey(dateKey);
      if (parsed) {
        setViewMonthState({ year: parsed.year, month: parsed.month });
      }
    }

    // Caz 1: Se selectează data de Preluare (sau nu există încă o dată de start)
    if (activeField === "start" || !startDate) {
      onChange(dateKey, dateKey);
      setActiveField("end");
      return;
    }

    // Caz 2: Se selectează data de Returnare, dar utilizatorul a apăsat o zi anterioară preluării
    if (dateKey < startDate) {
      onChange(dateKey, dateKey);
      setActiveField("end");
      return;
    }

    // Caz 3: Click pe aceeași zi ca data de preluare (închiriere de 1 zi)
    if (dateKey === startDate) {
      onChange(dateKey, dateKey);
      if (minRentalDays > 1) {
        setHintMsg(
          `Durata minimă este de ${minRentalDays} zile. Alege o dată de returnare ulterioară.`
        );
        setActiveField("end");
      } else {
        setActiveField("start");
      }
      return;
    }

    // Caz 4: Zi ulterioară preluării — verificăm să nu conțină zile ocupate în interior
    if (rangeIntersectsUnavailable(startDate, dateKey, unavailableRanges)) {
      onChange(dateKey, dateKey);
      setActiveField("end");
      setHintMsg(
        "Intervalul conține zile indisponibile. Am setat această zi ca dată de preluare."
      );
      return;
    }

    // Interval valid [startDate, dateKey]
    onChange(startDate, dateKey);
    setActiveField("start");
  }

  const monthTitle = `${MONTH_NAMES_RO[viewMonth - 1]} ${viewYear}`;
  const formattedStart = startDate ? formatDateRoShort(startDate) : "Alege data";
  const formattedEnd = endDate ? formatDateRoShort(endDate) : "Alege data";

  return (
    <div className="space-y-2">
      {/* Trigger compact stil Airbnb: Preluare | Returnare */}
      <div
        className={`grid grid-cols-2 divide-x divide-slate-200 rounded-2xl border bg-white overflow-hidden transition-colors ${
          isOpen ? "border-ochre/60 shadow-xs" : "border-slate-200"
        } ${disabled ? "opacity-60 pointer-events-none" : ""}`}
      >
        <button
          type="button"
          disabled={disabled}
          aria-expanded={isOpen && activeField === "start"}
          onClick={() => openForField("start")}
          className={`min-w-0 px-3.5 py-2.5 text-left transition-colors cursor-pointer focus:outline-none ${
            isOpen && activeField === "start"
              ? "ring-1 ring-inset ring-ochre/40 bg-ochre-light/20"
              : "hover:bg-slate-50/80"
          }`}
        >
          <span className="block text-[11px] font-medium text-ink-muted leading-tight">
            Preluare
          </span>
          <span className="mt-1 flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-ink truncate">
            <Calendar
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="truncate">{formattedStart}</span>
          </span>
        </button>

        <button
          type="button"
          disabled={disabled}
          aria-expanded={isOpen && activeField === "end"}
          onClick={() => openForField("end")}
          className={`min-w-0 px-3.5 py-2.5 text-left transition-colors cursor-pointer focus:outline-none ${
            isOpen && activeField === "end"
              ? "ring-1 ring-inset ring-ochre/40 bg-ochre-light/20"
              : "hover:bg-slate-50/80"
          }`}
        >
          <span className="block text-[11px] font-medium text-ink-muted leading-tight">
            Returnare
          </span>
          <span className="mt-1 block text-xs sm:text-sm font-semibold text-ink truncate">
            {formattedEnd}
          </span>
        </button>
      </div>

      {/* Panou calendar inline — zero overflow pe ecrane mobile */}
      {isOpen && (
        <div
          role="region"
          aria-label="Selector interval de închiriere"
          className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs space-y-3"
        >
          {/* Antet: Luna și anul + navigare */}
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-ink leading-tight truncate">
              {monthTitle}
            </h3>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handlePrevMonth}
                disabled={isAtOrBeforeCurrentMonth}
                aria-label="Luna anterioară"
                className="w-7 h-7 rounded-full border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed text-ink flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={handleGoToday}
                className="px-2.5 h-7 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-ink transition-colors cursor-pointer"
              >
                Azi
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Luna următoare"
                className="w-7 h-7 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-ink flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {/* Mesaj prietenos (ex: dacă intervalul intersecta o zi ocupată) */}
          {hintMsg && (
            <p className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-2.5 py-2 text-[11px] text-amber-900 leading-snug">
              {hintMsg}
            </p>
          )}

          {/* Zilele săptămânii + Grila lunară */}
          <div className="space-y-1">
            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAY_SHORT_RO.map((dayName) => (
                <div
                  key={dayName}
                  className="text-[11px] font-semibold text-ink-muted py-1"
                >
                  {dayName}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {gridCells.map((cell) => {
                const isPast = todayKey !== null && cell.dateKey < todayKey;
                const isOccupied = isDateUnavailable(
                  cell.dateKey,
                  unavailableRanges
                );
                const isCellDisabled = isPast || isOccupied;

                const isStart =
                  Boolean(startDate) && cell.dateKey === startDate;
                const isEnd = Boolean(endDate) && cell.dateKey === endDate;
                const isEdge = isStart || isEnd;
                const isInRange =
                  Boolean(startDate) &&
                  Boolean(endDate) &&
                  cell.dateKey > startDate &&
                  cell.dateKey < endDate;
                const isToday = todayKey === cell.dateKey;

                let cellStyleClass: string;
                if (isOccupied) {
                  cellStyleClass =
                    "text-slate-300 line-through bg-slate-100/70 rounded-lg cursor-not-allowed";
                } else if (isPast) {
                  cellStyleClass =
                    "text-slate-300 rounded-xl cursor-not-allowed";
                } else if (isEdge) {
                  cellStyleClass =
                    "bg-ochre text-white font-bold rounded-xl shadow-2xs cursor-pointer";
                } else if (isInRange) {
                  cellStyleClass = `bg-ochre-light/70 text-ochre font-semibold rounded-lg cursor-pointer ${
                    isToday ? "ring-1 ring-ochre/50" : ""
                  }`;
                } else if (!cell.isCurrentMonth) {
                  cellStyleClass =
                    "text-slate-400 hover:bg-slate-100 rounded-xl cursor-pointer";
                } else if (isToday) {
                  cellStyleClass =
                    "text-ink ring-1 ring-ochre/50 font-semibold hover:bg-ochre-light/40 rounded-xl cursor-pointer";
                } else {
                  cellStyleClass =
                    "text-ink hover:bg-ochre-light/40 hover:text-ochre rounded-xl cursor-pointer";
                }

                const ariaLabel = isOccupied
                  ? `${formatDateRoFull(cell.dateKey)}, indisponibil`
                  : isPast
                    ? `${formatDateRoFull(cell.dateKey)}, în trecut`
                    : formatDateRoFull(cell.dateKey);

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    disabled={isCellDisabled}
                    aria-label={ariaLabel}
                    aria-pressed={isEdge || isInRange}
                    onClick={() =>
                      handleDayClick(cell.dateKey, cell.isCurrentMonth)
                    }
                    className={`aspect-square min-h-[34px] flex items-center justify-center text-xs transition-colors ${cellStyleClass}`}
                  >
                    <span className="leading-none">{cell.day}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer compact: mini-legendă + buton Gata */}
          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-[11px] text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full bg-ochre shrink-0"
                  aria-hidden="true"
                />
                <span>Selectat</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-0.5 bg-slate-400 rounded-full shrink-0"
                  aria-hidden="true"
                />
                <span>Indisponibil</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setHintMsg(null);
                setIsOpen(false);
              }}
              className="px-3 py-1.5 rounded-lg bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Gata
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
