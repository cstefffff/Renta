"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  X,
} from "lucide-react";
import { BookingCard } from "@/components/bookings/BookingCard";
import {
  MONTH_NAMES_RO,
  WEEKDAY_SHORT_RO,
  bookingCoversDate,
  buildMonthBookingsMap,
  findNearestBookingMonth,
  formatDateRangeRo,
  formatDateRoFull,
  formatDaysRo,
  getMonthGridCells,
  getTodayLocalKey,
  parseDateKey,
  type CalendarBookingEntry,
} from "@/lib/utils/booking-dates";
import type { BookingWithDetails } from "@/lib/types/database";

/**
 * ============================================================================
 * Calendar Lunar Interactiv pentru Rezervări (`components/bookings/BookingsCalendar.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Componentă reutilizabilă cu două moduri de afișare (`variant`):
 *   1. `"compact"` — calendar lateral în tab-urile de listă, cu indicatori tip
 *      buline colorate per zi și sumar instant pentru ziua selectată.
 *   2. `"full"` — calendar lunar mare pe toată lățimea paginii, cu numele
 *      echipamentului afișat direct în celulele zilelor și cardurile complete
 *      `<BookingCard />` dedesubt pentru ziua selectată.
 * - Folosește `useMemo` (cache recalculat doar când se schimbă luna, filtrele
 *   sau lista de rezervări) și `useEffect` pentru inițializarea sigură a zilei
 *   curente (`todayKey`) pe client, prevenind React hydration mismatch.
 */
export type CalendarRole = "owner" | "renter";

export interface BookingsCalendarProps {
  incoming: BookingWithDetails[];
  outgoing: BookingWithDetails[];
  variant: "compact" | "full";
  selectedDate: string | null;
  onSelectDate: (dateKey: string | null) => void;
  roleFilter?: "all" | CalendarRole;
  onRoleFilterChange?: (role: "all" | CalendarRole) => void;
  onOpenFullCalendar?: () => void;
  onJumpToBooking?: (booking: BookingWithDetails, role: CalendarRole) => void;
  /** Ascunde sub-lista de carduri a zilei selectate în varianta compactă când lista principală filtrează deja live. */
  hideSelectedDaySummary?: boolean;
}

interface BookingVisualStyle {
  dotClass: string;
  pillClass: string;
  cellTintClass: string;
  label: string;
}

/**
 * Mapează statusul unei rezervări la cele 3 coduri vizuale RentA (1:1 cu cardurile KPI):
 * - Amber (`pending`) -> În așteptare
 * - Emerald (`confirmed` / activă, indiferent de rol) -> Activă
 * - Slate (`completed`) -> Finalizată
 */
function getBookingVisualStyle(
  booking: BookingWithDetails
): BookingVisualStyle {
  if (booking.status === "pending") {
    return {
      dotClass: "bg-amber-500",
      pillClass: "bg-amber-50 text-amber-800 border-amber-200",
      cellTintClass: "bg-amber-50/75",
      label: "În așteptare",
    };
  }
  if (booking.status === "completed") {
    return {
      dotClass: "bg-slate-400",
      pillClass: "bg-slate-100 text-slate-600 border-slate-200",
      cellTintClass: "bg-slate-100/75",
      label: "Finalizată",
    };
  }
  // Rezervare activă/confirmată (atât primită cât și trimisă): unificată vizual pe verde emerald
  return {
    dotClass: "bg-emerald-500",
    pillClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    cellTintClass: "bg-emerald-50/75",
    label: "Activă",
  };
}

const LEGEND_ITEMS = [
  { label: "În așteptare", dotClass: "bg-amber-500" },
  { label: "Activă", dotClass: "bg-emerald-500" },
  { label: "Finalizată", dotClass: "bg-slate-400" },
] as const;

export function BookingsCalendar({
  incoming,
  outgoing,
  variant,
  selectedDate,
  onSelectDate,
  roleFilter,
  onRoleFilterChange,
  onOpenFullCalendar,
  onJumpToBooking,
  hideSelectedDaySummary = false,
}: BookingsCalendarProps) {
  // Stare internă de fallback dacă componenta părinte nu controlează `roleFilter`
  const [internalRoleFilter, setInternalRoleFilter] = useState<
    "all" | CalendarRole
  >("all");
  const activeRoleFilter = roleFilter ?? internalRoleFilter;

  function handleRoleChange(next: "all" | CalendarRole) {
    if (onRoleFilterChange) {
      onRoleFilterChange(next);
    } else {
      setInternalRoleFilter(next);
    }
  }

  const [includeCompleted, setIncludeCompleted] = useState<boolean>(true);
  const [todayKey, setTodayKey] = useState<string | null>(null);

  // Combinăm listele cu eticheta rolului pentru procesare unitară
  const allEntries = useMemo<CalendarBookingEntry<BookingWithDetails>[]>(() => {
    const ownerEntries: CalendarBookingEntry<BookingWithDetails>[] =
      incoming.map((booking) => ({ booking, role: "owner" }));
    const renterEntries: CalendarBookingEntry<BookingWithDetails>[] =
      outgoing.map((booking) => ({ booking, role: "renter" }));
    return [...ownerEntries, ...renterEntries];
  }, [incoming, outgoing]);

  // Aplicăm filtrul de rol („all” | „owner” | „renter”)
  const roleFilteredEntries = useMemo(() => {
    if (activeRoleFilter === "all") return allEntries;
    return allEntries.filter((entry) => entry.role === activeRoleFilter);
  }, [allEntries, activeRoleFilter]);

  // Calculăm luna inițială determinist (fără `new Date()` în render) pentru a preveni hydration mismatch
  const initialMonthState = useMemo(() => {
    if (selectedDate) {
      const parsedSelected = parseDateKey(selectedDate);
      if (parsedSelected) {
        return { year: parsedSelected.year, month: parsedSelected.month };
      }
    }
    const nearest = findNearestBookingMonth(allEntries, null, true);
    if (nearest) return nearest;
    return { year: 2026, month: 1 };
  }, [selectedDate, allEntries]);

  const [viewMonthState, setViewMonthState] = useState<{
    year: number;
    month: number;
  }>(initialMonthState);

  // La montarea pe client, citim data locală reală și poziționăm luna implicită pe luna curentă
  useEffect(() => {
    const localToday = getTodayLocalKey();
    setTodayKey(localToday);

    if (!selectedDate) {
      const parsedToday = parseDateKey(localToday);
      if (parsedToday) {
        setViewMonthState({
          year: parsedToday.year,
          month: parsedToday.month,
        });
      }
    }
    // Rulăm intenționat o singură dată la hidratarea pe client
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dacă `selectedDate` se schimbă într-o altă lună, navigăm automat la acea lună
  useEffect(() => {
    if (!selectedDate) return;
    const parsed = parseDateKey(selectedDate);
    if (!parsed) return;
    setViewMonthState((prev) =>
      prev.year === parsed.year && prev.month === parsed.month
        ? prev
        : { year: parsed.year, month: parsed.month }
    );
  }, [selectedDate]);

  const { year: viewYear, month: viewMonth } = viewMonthState;

  // Celulele grilei lunare (Luni .. Duminică, multiplu de 7)
  const gridCells = useMemo(
    () => getMonthGridCells(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  // Harta `Map<"YYYY-MM-DD", entries[]>` pentru luna afișată
  const monthBookingsMap = useMemo(
    () =>
      buildMonthBookingsMap(
        roleFilteredEntries,
        viewYear,
        viewMonth,
        includeCompleted
      ),
    [roleFilteredEntries, viewYear, viewMonth, includeCompleted]
  );

  // Numărul total de zile din luna curentă care au cel puțin o rezervare
  const occupiedDaysCount = monthBookingsMap.size;

  // Cea mai apropiată lună care are rezervări (pentru butonul rapid „Luna cu rezervări”)
  const nearestBookingMonth = useMemo(
    () =>
      findNearestBookingMonth(roleFilteredEntries, todayKey, includeCompleted),
    [roleFilteredEntries, todayKey, includeCompleted]
  );

  const showJumpToBookingsMonth =
    occupiedDaysCount === 0 &&
    nearestBookingMonth !== null &&
    (nearestBookingMonth.year !== viewYear ||
      nearestBookingMonth.month !== viewMonth);

  // Rezervările care acoperă ziua selectată (`selectedDate`)
  const selectedDayEntries = useMemo(() => {
    if (!selectedDate) return [];
    return roleFilteredEntries.filter(({ booking }) => {
      if (booking.status === "rejected" || booking.status === "cancelled") {
        return false;
      }
      if (!includeCompleted && booking.status === "completed") {
        return false;
      }
      return bookingCoversDate(booking, selectedDate);
    });
  }, [roleFilteredEntries, selectedDate, includeCompleted]);

  // Lista unică a rezervărilor care ating luna curentă (utilă în `variant="full"` când nu e selectată o zi)
  const monthUniqueEntries = useMemo(() => {
    const seen = new Set<string>();
    const list: CalendarBookingEntry<BookingWithDetails>[] = [];
    monthBookingsMap.forEach((dayList) => {
      for (const entry of dayList) {
        const key = `${entry.role}:${entry.booking.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push(entry);
        }
      }
    });
    return list.sort((a, b) =>
      a.booking.start_date.localeCompare(b.booking.start_date)
    );
  }, [monthBookingsMap]);

  function handlePrevMonth() {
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
    const targetKey = todayKey || getTodayLocalKey();
    const parsed = parseDateKey(targetKey);
    if (parsed) {
      setViewMonthState({ year: parsed.year, month: parsed.month });
    }
  }

  function handleJumpToBookingsMonth() {
    if (!nearestBookingMonth) return;
    setViewMonthState(nearestBookingMonth);
  }

  function handleDayClick(dateKey: string, cellIsCurrentMonth: boolean) {
    if (!cellIsCurrentMonth) {
      const parsed = parseDateKey(dateKey);
      if (parsed) {
        setViewMonthState({ year: parsed.year, month: parsed.month });
      }
      onSelectDate(dateKey);
      return;
    }

    // Al doilea click pe aceeași zi resetează filtrul de zi
    if (selectedDate === dateKey) {
      onSelectDate(null);
    } else {
      onSelectDate(dateKey);
    }
  }

  const monthTitle = `${MONTH_NAMES_RO[viewMonth - 1]} ${viewYear}`;

  /* ==========================================================================
     VARIANTA 1: COMPACT (Coloana laterală dreapta în tab-urile de listă)
     ========================================================================== */
  if (variant === "compact") {
    return (
      <aside
        aria-label="Calendar rapid al rezervărilor"
        className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-xs space-y-3"
      >
        {/* Antet calendar compact */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-ink leading-tight truncate">
              {monthTitle}
            </h2>
            <p className="text-[11px] text-ink-muted mt-0.5 truncate">
              {occupiedDaysCount === 0
                ? "Nicio zi ocupată în această lună"
                : occupiedDaysCount === 1
                  ? "1 zi ocupată"
                  : `${occupiedDaysCount} zile ocupate`}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Luna anterioară"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-ink flex items-center justify-center transition-colors cursor-pointer"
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
              className="px-2 sm:px-2.5 h-7 sm:h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors cursor-pointer"
            >
              Azi
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Luna următoare"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-ink flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight
                className="w-4 h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {/* Pill rapid către luna cu rezervări, dacă luna curentă este liberă */}
        {showJumpToBookingsMonth && nearestBookingMonth && (
          <button
            type="button"
            onClick={handleJumpToBookingsMonth}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-ochre-light text-ochre hover:bg-ochre/15 border border-ochre/25 text-xs font-semibold transition-colors"
          >
            <Sparkles
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>
              Vezi luna cu rezervări (
              {MONTH_NAMES_RO[nearestBookingMonth.month - 1]}{" "}
              {nearestBookingMonth.year})
            </span>
          </button>
        )}

        {/* Zilele săptămânii (Luni .. Duminică) */}
        <div className="space-y-1.5">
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

          {/* Grila de zile compactă */}
          <div className="grid grid-cols-7 gap-1">
            {gridCells.map((cell) => {
              const dayEntries = cell.isCurrentMonth
                ? monthBookingsMap.get(cell.dateKey) ?? []
                : [];
              const hasBookings = dayEntries.length > 0;
              const isToday = todayKey === cell.dateKey;
              const isSelected = selectedDate === cell.dateKey;
              const primaryStyle = hasBookings
                ? getBookingVisualStyle(dayEntries[0].booking)
                : null;

              const ariaSummary = hasBookings
                ? `${formatDateRoFull(cell.dateKey)}, ${
                    dayEntries.length === 1
                      ? "1 rezervare"
                      : `${dayEntries.length} rezervări`
                  }`
                : `${formatDateRoFull(cell.dateKey)}, nicio rezervare`;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  aria-label={ariaSummary}
                  aria-pressed={isSelected}
                  onClick={() =>
                    handleDayClick(cell.dateKey, cell.isCurrentMonth)
                  }
                  className={`aspect-square min-h-[34px] sm:min-h-[38px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-xs transition-all border cursor-pointer ${
                    isSelected
                      ? "ring-2 ring-ochre ring-offset-1 border-ochre bg-ochre-light text-ink font-bold shadow-sm"
                      : !cell.isCurrentMonth
                        ? "border-transparent text-slate-300 hover:bg-slate-50"
                        : isToday
                          ? `border-ochre ${
                              primaryStyle
                                ? primaryStyle.cellTintClass
                                : "bg-ochre-light/40"
                            } text-ochre font-bold`
                          : primaryStyle
                            ? `border-slate-200/70 ${primaryStyle.cellTintClass} text-ink font-semibold hover:border-ochre/40`
                            : "border-transparent text-ink hover:bg-slate-100"
                  }`}
                >
                  <span className="leading-none">{cell.day}</span>
                  {/* Până la 3 puncte colorate per zi */}
                  <span
                    className="flex items-center justify-center gap-0.5 h-1.5"
                    aria-hidden="true"
                  >
                    {dayEntries.slice(0, 3).map((entry) => {
                      const style = getBookingVisualStyle(entry.booking);
                      return (
                        <span
                          key={`${entry.role}-${entry.booking.id}`}
                          className={`w-1.5 h-1.5 rounded-full ${style.dotClass}`}
                        />
                      );
                    })}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Legendă compactă — 3 coduri pe un singur rând */}
        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 whitespace-nowrap">
          {LEGEND_ITEMS.map((item) => (
            <div
              key={item.label}
              className="flex items-center gap-1.5 text-[11px] text-ink-muted"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${item.dotClass}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </div>
          ))}
        </div>

        {/* Panoul zilei selectate (opțional, ascuns când lista de rezervări alăturată filtrează deja live) */}
        {selectedDate && !hideSelectedDaySummary && (
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-ink-muted">
                  Zi selectată
                </div>
                <div className="text-xs font-bold text-ink truncate">
                  {formatDateRoFull(selectedDate)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectDate(null)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-ochre hover:underline shrink-0"
              >
                <X
                  className="w-3 h-3"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Resetează filtrul de zi</span>
              </button>
            </div>

            {selectedDayEntries.length === 0 ? (
              <p className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 text-xs text-ink-muted">
                Nu există echipamente închiriate în această zi.
              </p>
            ) : (
              <ul className="space-y-2">
                {selectedDayEntries.map((entry) => {
                  const style = getBookingVisualStyle(entry.booking);
                  return (
                    <li
                      key={`${entry.role}-${entry.booking.id}`}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${style.pillClass}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${style.dotClass}`}
                            aria-hidden="true"
                          />
                          <span>{style.label}</span>
                        </span>
                        <span className="text-[11px] text-ink-muted">
                          {formatDaysRo(entry.booking.total_days)}
                        </span>
                      </div>
                      <Link
                        href={`/obiect/${entry.booking.listing_id}`}
                        className="text-xs font-bold text-ink hover:text-ochre transition-colors line-clamp-1 block"
                      >
                        {entry.booking.listing?.title ||
                          "Echipament din catalog"}
                      </Link>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                        <span>
                          {formatDateRangeRo(
                            entry.booking.start_date,
                            entry.booking.end_date
                          )}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {onJumpToBooking && (
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToBooking(entry.booking, entry.role)
                              }
                              className="font-semibold text-ochre hover:underline"
                            >
                              Vezi cererea
                            </button>
                          )}
                          <Link
                            href={`/obiect/${entry.booking.listing_id}`}
                            aria-label={`Deschide anunțul ${entry.booking.listing?.title || ""}`}
                            className="inline-flex items-center text-ink-muted hover:text-ink"
                          >
                            <ArrowUpRight
                              className="w-3.5 h-3.5"
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                          </Link>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Buton deschidere calendar complet */}
        {onOpenFullCalendar && (
          <button
            type="button"
            onClick={onOpenFullCalendar}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-ochre-light text-ink hover:text-ochre text-xs font-semibold transition-colors"
          >
            <CalendarDays
              className="w-4 h-4 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Deschide calendarul complet</span>
            <ArrowRight
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </button>
        )}
      </aside>
    );
  }

  /* ==========================================================================
     VARIANTA 2: FULL (Tab-ul dedicat „Calendar lunar”)
     ========================================================================== */
  const fullRoleOptions: { id: "all" | CalendarRole; label: string }[] = [
    { id: "all", label: "Toate" },
    { id: "owner", label: "Date în chirie" },
    { id: "renter", label: "Închiriate de tine" },
  ];

  const displayedDetailEntries = selectedDate
    ? selectedDayEntries
    : monthUniqueEntries;

  return (
    <div className="space-y-6">
      {/* Cardul calendarului lunar complet */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-6 shadow-sm space-y-5">
        {/* Bară superioară: navigare lună + filtre rapide rol + toggle finalizate */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          {/* Stânga: Titlu lună + săgeți navigare */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Luna anterioară"
                className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-ink flex items-center justify-center transition-colors"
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
                className="px-3.5 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors"
              >
                Azi
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Luna următoare"
                className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-ink flex items-center justify-center transition-colors"
              >
                <ChevronRight
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-ink leading-tight">
                {monthTitle}
              </h2>
              <p className="text-xs text-ink-muted">
                {occupiedDaysCount === 0
                  ? "Nicio rezervare programată în această lună"
                  : occupiedDaysCount === 1
                    ? "1 zi cu echipamente închiriate"
                    : `${occupiedDaysCount} zile cu echipamente închiriate`}
              </p>
            </div>

            {showJumpToBookingsMonth && nearestBookingMonth && (
              <button
                type="button"
                onClick={handleJumpToBookingsMonth}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-ochre-light text-ochre hover:bg-ochre/15 border border-ochre/25 text-xs font-semibold transition-colors"
              >
                <Sparkles
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>
                  Luna cu rezervări (
                  {MONTH_NAMES_RO[nearestBookingMonth.month - 1]}{" "}
                  {nearestBookingMonth.year})
                </span>
              </button>
            )}
          </div>

          {/* Dreapta: Filtre rapide de rol + Toggle Arată și finalizate */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="inline-flex flex-wrap items-center gap-1 bg-slate-100/90 p-1 rounded-full"
              role="group"
              aria-label="Filtrează calendarul după rol"
            >
              {fullRoleOptions.map((opt) => {
                const isActive = activeRoleFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleRoleChange(opt.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      isActive
                        ? "bg-ochre text-white shadow-sm"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={includeCompleted}
              onClick={() => setIncludeCompleted((prev) => !prev)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full border text-xs font-semibold transition-all ${
                includeCompleted
                  ? "bg-white border-ochre/40 text-ink"
                  : "bg-slate-50 border-slate-200 text-ink-muted"
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                  includeCompleted ? "bg-ochre justify-end" : "bg-slate-300 justify-start"
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-white shadow-sm block" />
              </span>
              <span>Arată și finalizate</span>
            </button>
          </div>
        </div>

        {/* Legendă */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {LEGEND_ITEMS.map((item) => (
              <span
                key={item.label}
                className="inline-flex items-center gap-1.5 text-ink-muted font-medium"
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${item.dotClass}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </span>
            ))}
          </div>
          <span className="text-[11px] text-ink-muted">
            Apasă pe orice zi pentru a vedea detaliile și acțiunile rapide
          </span>
        </div>

        {/* Grila lunară adaptivă:
            - Pe mobil (< md): celule compacte touch-friendly (`min-h-[48px] p-1`) cu numărul
              zilei și puncte colorate, astfel încât toate cele 7 coloane încap nativ la 360px
              fără scroll orizontal.
            - Pe tabletă / desktop (`md+`): celule extinse (`md:min-h-[110px] md:p-2`) cu
              pilulele complete ce conțin titlul fiecărui echipament. */}
        <div className="space-y-1.5">
          {/* Antet zile săptămână */}
          <div className="grid grid-cols-7 gap-1 md:gap-2">
            {WEEKDAY_SHORT_RO.map((dayName) => (
              <div
                key={dayName}
                className="text-[11px] md:text-xs font-semibold text-ink-muted text-center py-1 md:py-1.5 bg-slate-50 rounded-lg border border-slate-200/70"
              >
                {dayName}
              </div>
            ))}
          </div>

          {/* Celule zile */}
          <div className="grid grid-cols-7 gap-1 md:gap-2">
            {gridCells.map((cell) => {
              const dayEntries = cell.isCurrentMonth
                ? monthBookingsMap.get(cell.dateKey) ?? []
                : [];
              const isToday = todayKey === cell.dateKey;
              const isSelected = selectedDate === cell.dateKey;
              const visiblePills = dayEntries.slice(0, 2);
              const overflowCount = Math.max(0, dayEntries.length - 2);

              const ariaSummary =
                dayEntries.length > 0
                  ? `${formatDateRoFull(cell.dateKey)}, ${
                      dayEntries.length === 1
                        ? "1 rezervare"
                        : `${dayEntries.length} rezervări`
                    }`
                  : `${formatDateRoFull(cell.dateKey)}, nicio rezervare`;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  aria-label={ariaSummary}
                  aria-pressed={isSelected}
                  onClick={() =>
                    handleDayClick(cell.dateKey, cell.isCurrentMonth)
                  }
                  className={`min-h-[48px] md:min-h-[110px] p-1 md:p-2 rounded-xl border text-center md:text-left flex flex-col items-center md:items-stretch justify-center md:justify-start gap-0.5 md:gap-1.5 transition-all ${
                    isSelected
                      ? "ring-2 ring-ochre border-ochre bg-ochre-light/40 shadow-sm"
                      : !cell.isCurrentMonth
                        ? "border-slate-100 bg-slate-50/50 text-slate-300 hover:bg-slate-50"
                        : isToday
                          ? "border-ochre/60 bg-ochre-light/25 hover:border-ochre"
                          : dayEntries.length > 0
                            ? "border-slate-200/90 bg-white hover:border-ochre/50 hover:shadow-sm"
                            : "border-slate-200/70 bg-white hover:bg-slate-50/80"
                  }`}
                >
                  {/* Numărul zilei + badge Azi (vizibil pe md+) */}
                  <div className="flex items-center justify-center md:justify-between gap-1 w-full">
                    <span
                      className={`text-xs font-bold leading-none ${
                        !cell.isCurrentMonth
                          ? "text-slate-300"
                          : isToday
                            ? "text-ochre"
                            : "text-ink"
                      }`}
                    >
                      {cell.day}
                    </span>
                    {isToday && (
                      <span className="hidden md:inline-flex px-1.5 py-0.5 rounded-full bg-ochre text-white text-[10px] font-semibold leading-none">
                        Azi
                      </span>
                    )}
                  </div>

                  {/* Indicator compact cu puncte colorate pe mobil (< md) */}
                  {dayEntries.length > 0 && (
                    <span
                      className="md:hidden flex items-center justify-center gap-0.5 mt-1 h-1.5"
                      aria-hidden="true"
                    >
                      {dayEntries.slice(0, 3).map((entry) => {
                        const style = getBookingVisualStyle(entry.booking);
                        return (
                          <span
                            key={`${entry.role}-${entry.booking.id}`}
                            className={`w-1.5 h-1.5 rounded-full ${style.dotClass}`}
                          />
                        );
                      })}
                    </span>
                  )}

                  {/* Pastilele cu numele echipamentelor direct în zi (doar md+) */}
                  {visiblePills.length > 0 && (
                    <div className="hidden md:flex flex-col w-full gap-1">
                      {visiblePills.map((entry) => {
                        const style = getBookingVisualStyle(entry.booking);
                        return (
                          <span
                            key={`${entry.role}-${entry.booking.id}`}
                            className={`flex items-center gap-1 w-full rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-tight ${style.pillClass}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dotClass}`}
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {entry.booking.listing?.title || "Echipament"}
                            </span>
                          </span>
                        );
                      })}

                      {overflowCount > 0 && (
                        <span className="inline-flex items-center self-start px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold">
                          +{overflowCount}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Panou detaliat sub calendar: cardurile complete pentru ziua selectată (sau pentru luna curentă) */}
      <section className="space-y-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl px-5 py-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="font-display text-base sm:text-lg font-bold text-ink">
              {selectedDate
                ? `Rezervări pentru ${formatDateRoFull(selectedDate)}`
                : `Rezervările din ${monthTitle}`}
            </h3>
            <p className="text-xs text-ink-muted">
              {displayedDetailEntries.length === 0
                ? selectedDate
                  ? "Nu există echipamente programate în această zi."
                  : "Apasă pe o zi ocupată sau navighează la altă lună pentru a inspecta rezervările."
                : `${displayedDetailEntries.length} ${
                    displayedDetailEntries.length === 1
                      ? "rezervare"
                      : "rezervări"
                  } — poți gestiona acțiunile direct de aici.`}
            </p>
          </div>

          {selectedDate && (
            <button
              type="button"
              onClick={() => onSelectDate(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors"
            >
              <X
                className="w-3.5 h-3.5 text-ink-muted"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Arată toată luna</span>
            </button>
          )}
        </div>

        {displayedDetailEntries.length === 0 ? (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-8 text-center shadow-sm space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-ink-muted flex items-center justify-center mx-auto">
              <CalendarDays
                className="w-6 h-6"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>
            <div className="space-y-1">
              <p className="font-display text-base font-bold text-ink">
                {selectedDate
                  ? "Zi liberă în calendar"
                  : `Nicio rezervare în ${monthTitle}`}
              </p>
              <p className="text-xs text-ink-muted max-w-md mx-auto">
                {selectedDate
                  ? "Nu ai echipamente date în chirie sau închiriate în această zi."
                  : "Când ai cereri în așteptare sau rezervări confirmate, acestea vor apărea automat în zilele corespunzătoare."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {showJumpToBookingsMonth && nearestBookingMonth && (
                <button
                  type="button"
                  onClick={handleJumpToBookingsMonth}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-sm transition-colors"
                >
                  <Sparkles
                    className="w-3.5 h-3.5"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>
                    Mergi la {MONTH_NAMES_RO[nearestBookingMonth.month - 1]}{" "}
                    {nearestBookingMonth.year}
                  </span>
                </button>
              )}
              <Link
                href="/catalog"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-ink text-xs font-semibold transition-colors"
              >
                <span>Explorează catalogul</span>
                <ArrowRight
                  className="w-3.5 h-3.5"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {displayedDetailEntries.map((entry) => (
              <BookingCard
                key={`${entry.role}-${entry.booking.id}`}
                booking={entry.booking}
                role={entry.role}
                showRoleBadge
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
