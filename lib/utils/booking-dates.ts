/**
 * ============================================================================
 * RentA — Utilitar Pur de Date Calendaristice (`lib/utils/booking-dates.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Gândește-te la acest modul ca la o clasă utilitară `final class BookingDates`
 *   cu metode exclusiv `static` și pure (fără efecte secundare) — similară cu
 *   `java.time.LocalDate` din Java 8+, care manipulează date calendaristice
 *   pure (an, lună, zi) FĂRĂ componentă de oră sau fus orar (timezone).
 * - De ce evităm `new Date("YYYY-MM-DD")` și `.toISOString().split("T")[0]`?
 *   În JavaScript, `new Date("2026-11-23")` interpretează șirul la miezul nopții
 *   UTC, iar pe un dispozitiv aflat în alt fus orar conversia locală poate
 *   decală ziua cu ±1 zi! Aici lucrăm strict cu chei lexicografice `"YYYY-MM-DD"`
 *   și aritmetică sigură în `Date.UTC`.
 */

export const MONTH_NAMES_RO = [
  "Ianuarie",
  "Februarie",
  "Martie",
  "Aprilie",
  "Mai",
  "Iunie",
  "Iulie",
  "August",
  "Septembrie",
  "Octombrie",
  "Noiembrie",
  "Decembrie",
] as const;

const MONTH_NAMES_LOWER_RO = [
  "ianuarie",
  "februarie",
  "martie",
  "aprilie",
  "mai",
  "iunie",
  "iulie",
  "august",
  "septembrie",
  "octombrie",
  "noiembrie",
  "decembrie",
] as const;

export const MONTH_SHORT_RO = [
  "ian.",
  "feb.",
  "mar.",
  "apr.",
  "mai",
  "iun.",
  "iul.",
  "aug.",
  "sep.",
  "oct.",
  "nov.",
  "dec.",
] as const;

/** Zilele săptămânii în format românesc, începând întotdeauna cu Luni. */
export const WEEKDAY_SHORT_RO = [
  "Lu",
  "Ma",
  "Mi",
  "Jo",
  "Vi",
  "Sâ",
  "Du",
] as const;

export interface ParsedDateKey {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export interface MonthGridCell {
  dateKey: string; // "YYYY-MM-DD"
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  isCurrentMonth: boolean;
}

export type BookingCalendarRole = "owner" | "renter";

export interface CalendarBookingEntry<T> {
  booking: T;
  role: BookingCalendarRole;
}

const DATE_KEY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Returnează numărul real de zile dintr-o lună calendaristică (28, 29, 30 sau 31).
 * Truc standard: ziua `0` a lunii următoare în UTC reprezintă ultima zi a lunii `month`.
 */
export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Parsează strict un șir `"YYYY-MM-DD"` în componente numerice `{ year, month, day }`.
 * Validează luna (`1..12`), ziua (`1..31`) și existența zilei în luna respectivă
 * (ex: respinge `"2026-02-30"`). Returnează `null` pentru formate invalide.
 */
export function parseDateKey(dateStr: string): ParsedDateKey | null {
  if (typeof dateStr !== "string") return null;
  const match = DATE_KEY_REGEX.exec(dateStr.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;

  const maxDay = getDaysInMonth(year, month);
  if (day > maxDay) return null;

  return { year, month, day };
}

/**
 * Formatează componentele numerice `{ year, month, day }` în cheia standard `"YYYY-MM-DD"`.
 * Analogie C: `snprintf(buf, sizeof(buf), "%04d-%02d-%02d", year, month, day)`.
 */
export function formatDateKey(
  year: number,
  month: number,
  day: number
): string {
  const y = String(year).padStart(4, "0");
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returnează data locală de azi în format `"YYYY-MM-DD"`, folosind componentele
 * locale ale ceasului dispozitivului (fără trecere prin UTC / `.toISOString()`).
 * Notă Next.js: a se apela în `useEffect` pe client pentru a evita hydration mismatch.
 */
export function getTodayLocalKey(): string {
  const now = new Date();
  return formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Construiește matricea liniarizată (array multiplu de 7) a celulelor pentru
 * un calendar lunar cu săptămâna începând Luni (`Lu .. Du`).
 *
 * Include:
 * - celulele de padding de la finalul lunii anterioare (`isCurrentMonth: false`)
 * - toate zilele lunii cerute `1..daysInMonth` (`isCurrentMonth: true`)
 * - celulele de padding de la începutul lunii următoare până la multiplu de 7
 */
export function getMonthGridCells(
  year: number,
  month: number
): MonthGridCell[] {
  const daysInMonth = getDaysInMonth(year, month);
  // getUTCDay() returnează 0 = Duminică, 1 = Luni .. 6 = Sâmbătă.
  // Formula (getUTCDay() + 6) % 7 mapează Luni -> 0 .. Duminică -> 6.
  const firstDayOffset =
    (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const daysInPrevMonth = getDaysInMonth(prevYear, prevMonth);

  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  const cells: MonthGridCell[] = [];

  // 1. Zilele de completare din luna anterioară
  for (let i = firstDayOffset - 1; i >= 0; i -= 1) {
    const day = daysInPrevMonth - i;
    cells.push({
      dateKey: formatDateKey(prevYear, prevMonth, day),
      year: prevYear,
      month: prevMonth,
      day,
      isCurrentMonth: false,
    });
  }

  // 2. Zilele lunii curente
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      dateKey: formatDateKey(year, month, day),
      year,
      month,
      day,
      isCurrentMonth: true,
    });
  }

  // 3. Zilele de completare din luna următoare până la multiplu de 7
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const trailingCount = 7 - remainder;
    for (let day = 1; day <= trailingCount; day += 1) {
      cells.push({
        dateKey: formatDateKey(nextYear, nextMonth, day),
        year: nextYear,
        month: nextMonth,
        day,
        isCurrentMonth: false,
      });
    }
  }

  return cells;
}

/**
 * Formatează o cheie `"YYYY-MM-DD"` în format scurt românesc: ex. `"23 nov. 2026"`.
 */
export function formatDateRoShort(dateStr: string): string {
  const parsed = parseDateKey(dateStr);
  if (!parsed) return dateStr;
  return `${parsed.day} ${MONTH_SHORT_RO[parsed.month - 1]} ${parsed.year}`;
}

/**
 * Formatează o cheie `"YYYY-MM-DD"` în format lung românesc: ex. `"23 noiembrie 2026"`.
 */
export function formatDateRoFull(dateStr: string): string {
  const parsed = parseDateKey(dateStr);
  if (!parsed) return dateStr;
  return `${parsed.day} ${MONTH_NAMES_LOWER_RO[parsed.month - 1]} ${parsed.year}`;
}

/**
 * Formatează un interval de două date `"YYYY-MM-DD"` natural în limba română:
 * - aceeași zi: `"23 nov. 2026"`
 * - aceeași lună și același an: `"23 – 25 nov. 2026"`
 * - luni diferite în același an: `"30 nov. – 2 dec. 2026"`
 * - ani diferiți: `"30 dec. 2026 – 2 ian. 2027"`
 */
export function formatDateRangeRo(startDate: string, endDate: string): string {
  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);

  if (!start || !end) {
    return startDate === endDate ? startDate : `${startDate} – ${endDate}`;
  }

  if (
    start.year === end.year &&
    start.month === end.month &&
    start.day === end.day
  ) {
    return formatDateRoShort(startDate);
  }

  if (start.year === end.year && start.month === end.month) {
    return `${start.day} – ${end.day} ${MONTH_SHORT_RO[start.month - 1]} ${start.year}`;
  }

  if (start.year === end.year) {
    return `${start.day} ${MONTH_SHORT_RO[start.month - 1]} – ${end.day} ${MONTH_SHORT_RO[end.month - 1]} ${start.year}`;
  }

  return `${formatDateRoShort(startDate)} – ${formatDateRoShort(endDate)}`;
}

/**
 * Formatează corect acordul singular/plural în română pentru durata în zile.
 */
export function formatDaysRo(days: number): string {
  const normalized = Math.max(0, Math.round(Number(days) || 0));
  return normalized === 1 ? "1 zi" : `${normalized} zile`;
}

/**
 * Formatează determinist un timestamp ISO (ex. `booking.created_at`) extrăgând
 * strict prefixul `"YYYY-MM-DD"` pentru a evita discrepanțe SSR/CSR.
 */
export function formatIsoDatePrefixRoShort(isoTimestamp: string): string {
  if (typeof isoTimestamp !== "string") return "";
  const prefix = isoTimestamp.slice(0, 10);
  if (parseDateKey(prefix)) {
    return formatDateRoShort(prefix);
  }
  return isoTimestamp;
}

/**
 * Verifică dacă o rezervare acoperă o anumită zi calendaristică `"YYYY-MM-DD"`.
 * Deoarece formatul `"YYYY-MM-DD"` este sortabil lexicografic, comparația de
 * string-uri `start_date <= dateKey <= end_date` este exactă și O(1).
 */
export function bookingCoversDate(
  booking: { start_date: string; end_date: string },
  dateKey: string
): boolean {
  if (!parseDateKey(dateKey)) return false;
  const start = parseDateKey(booking.start_date);
  const end = parseDateKey(booking.end_date);
  if (!start || !end) return false;
  return booking.start_date <= dateKey && booking.end_date >= dateKey;
}

/**
 * Prioritatea vizuală a statusurilor în celulele calendarului:
 * rezervările confirmate sunt afișate primele, urmate de cele în așteptare,
 * apoi cele finalizate.
 */
function getStatusVisualPriority(status: string): number {
  switch (status) {
    case "confirmed":
      return 0;
    case "pending":
      return 1;
    case "completed":
      return 2;
    default:
      return 3;
  }
}

/**
 * Construiește o hartă `Map<"YYYY-MM-DD", CalendarBookingEntry<T>[]>` pentru
 * toate zilele lunii `(year, month)` acoperite de cel puțin o rezervare eligibilă.
 *
 * Explicație algoritmică (C/Java):
 * - Similar cu construirea unui `HashMap<String, List<Entry>>` prin clamp-uirea
 *   fiecărui interval `[start_date, end_date]` la fereastra `[monthStart, monthEnd]`.
 * - Exclude întotdeauna statusurile `"rejected"` și `"cancelled"`.
 * - Dacă `includeCompleted === false`, exclude și `"completed"`.
 * - Iterează sigur zi cu zi folosind `Date.UTC` + `setUTCDate(getUTCDate() + 1)`
 *   astfel încât trecerile la ora de vară/iarnă (DST) și rezervările multi-zi
 *   care traversează sfârșitul de lună să fie marcate 100% corect.
 */
export function buildMonthBookingsMap<
  T extends { start_date: string; end_date: string; status: string },
>(
  entries: CalendarBookingEntry<T>[],
  year: number,
  month: number,
  includeCompleted = true
): Map<string, CalendarBookingEntry<T>[]> {
  const result = new Map<string, CalendarBookingEntry<T>[]>();
  const daysInMonth = getDaysInMonth(year, month);
  const monthStartKey = formatDateKey(year, month, 1);
  const monthEndKey = formatDateKey(year, month, daysInMonth);

  for (const entry of entries) {
    const { booking } = entry;
    if (booking.status === "rejected" || booking.status === "cancelled") {
      continue;
    }
    if (!includeCompleted && booking.status === "completed") {
      continue;
    }

    const parsedStart = parseDateKey(booking.start_date);
    const parsedEnd = parseDateKey(booking.end_date);
    if (!parsedStart || !parsedEnd) continue;

    // Normalizăm ordinea în cazul improbabil al unui interval inversat
    const normalizedStartKey =
      booking.start_date <= booking.end_date
        ? booking.start_date
        : booking.end_date;
    const normalizedEndKey =
      booking.start_date <= booking.end_date
        ? booking.end_date
        : booking.start_date;

    // Nu se intersectează deloc cu luna țintă
    if (normalizedEndKey < monthStartKey || normalizedStartKey > monthEndKey) {
      continue;
    }

    // Intersectăm (clamp) cu fereastra lunii [monthStartKey, monthEndKey]
    const clampedStartKey =
      normalizedStartKey < monthStartKey ? monthStartKey : normalizedStartKey;
    const clampedEndKey =
      normalizedEndKey > monthEndKey ? monthEndKey : normalizedEndKey;

    const clampedStart = parseDateKey(clampedStartKey);
    const clampedEnd = parseDateKey(clampedEndKey);
    if (!clampedStart || !clampedEnd) continue;

    const cursor = new Date(
      Date.UTC(clampedStart.year, clampedStart.month - 1, clampedStart.day)
    );
    const endUtcMs = Date.UTC(
      clampedEnd.year,
      clampedEnd.month - 1,
      clampedEnd.day
    );

    while (cursor.getTime() <= endUtcMs) {
      const key = formatDateKey(
        cursor.getUTCFullYear(),
        cursor.getUTCMonth() + 1,
        cursor.getUTCDate()
      );
      const list = result.get(key);
      if (list) {
        list.push(entry);
      } else {
        result.set(key, [entry]);
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }

  // Sortăm rezervările din fiecare zi după prioritatea vizuală (confirmate -> în așteptare -> finalizate)
  result.forEach((list) => {
    list.sort(
      (a, b) =>
        getStatusVisualPriority(a.booking.status) -
        getStatusVisualPriority(b.booking.status)
    );
  });

  return result;
}

/**
 * Găsește luna `{ year, month }` cea mai relevantă care conține rezervări eligibile
 * (prioritizând rezervările viitoare/curente față de `referenceDateKey`, apoi cea
 * mai recentă rezervare anterioară). Utilă pentru butonul „Luna cu rezervări”.
 */
export function findNearestBookingMonth<
  T extends { start_date: string; end_date: string; status: string },
>(
  entries: CalendarBookingEntry<T>[],
  referenceDateKey: string | null,
  includeCompleted = true
): { year: number; month: number } | null {
  const eligible = entries.filter(({ booking }) => {
    if (booking.status === "rejected" || booking.status === "cancelled") {
      return false;
    }
    if (!includeCompleted && booking.status === "completed") {
      return false;
    }
    return Boolean(
      parseDateKey(booking.start_date) && parseDateKey(booking.end_date)
    );
  });

  if (eligible.length === 0) return null;

  if (referenceDateKey && parseDateKey(referenceDateKey)) {
    // 1. Căutăm cea mai apropiată rezervare activă sau viitoare (end_date >= azi)
    const upcoming = eligible
      .filter(({ booking }) => booking.end_date >= referenceDateKey)
      .sort((a, b) => a.booking.start_date.localeCompare(b.booking.start_date));

    if (upcoming.length > 0) {
      const targetKey =
        upcoming[0].booking.start_date >= referenceDateKey
          ? upcoming[0].booking.start_date
          : referenceDateKey;
      const parsed = parseDateKey(targetKey);
      if (parsed) return { year: parsed.year, month: parsed.month };
    }
  }

  // 2. Altfel, cea mai recentă rezervare din istoric
  const latest = [...eligible].sort((a, b) =>
    b.booking.start_date.localeCompare(a.booking.start_date)
  )[0];
  const parsed = parseDateKey(latest.booking.start_date);
  return parsed ? { year: parsed.year, month: parsed.month } : null;
}
