import { describe, expect, it } from "vitest";
import {
  bookingCoversDate,
  buildMonthBookingsMap,
  findNearestBookingMonth,
  formatDateKey,
  formatDateRangeRo,
  formatDateRoFull,
  formatDateRoShort,
  formatDaysRo,
  getDaysInMonth,
  getMonthGridCells,
  parseDateKey,
  type CalendarBookingEntry,
} from "@/lib/utils/booking-dates";

interface MockBooking {
  id: string;
  start_date: string;
  end_date: string;
  status: string;
}

describe("lib/utils/booking-dates — Pure Calendar Utilities", () => {
  describe("parseDateKey & getDaysInMonth", () => {
    it("parsează corect date calendaristice valide YYYY-MM-DD", () => {
      expect(parseDateKey("2026-11-29")).toEqual({
        year: 2026,
        month: 11,
        day: 29,
      });
      expect(parseDateKey("  2026-01-05 ")).toEqual({
        year: 2026,
        month: 1,
        day: 5,
      });
    });

    it("validează corect 29 februarie în an bisect vs an non-bisect", () => {
      // 2024 și 2028 sunt ani bisecți (29 zile în februarie)
      expect(getDaysInMonth(2024, 2)).toBe(29);
      expect(parseDateKey("2024-02-29")).toEqual({
        year: 2024,
        month: 2,
        day: 29,
      });

      // 2026 nu este an bisect (28 zile în februarie)
      expect(getDaysInMonth(2026, 2)).toBe(28);
      expect(parseDateKey("2026-02-29")).toBeNull();
    });

    it("respinge formate invalide sau zile inexistente în lună", () => {
      expect(parseDateKey("")).toBeNull();
      expect(parseDateKey("2026/11/29")).toBeNull();
      expect(parseDateKey("29-11-2026")).toBeNull();
      expect(parseDateKey("2026-00-10")).toBeNull();
      expect(parseDateKey("2026-13-10")).toBeNull();
      expect(parseDateKey("2026-04-31")).toBeNull();
      expect(parseDateKey("2026-11-31")).toBeNull();
    });
  });

  describe("getMonthGridCells", () => {
    it("generează o grilă multiplu de 7 cu săptămâna începând Luni și toate zilele lunii 1..daysInMonth", () => {
      // Noiembrie 2026: 1 nov 2026 este Duminică -> 6 celule de padding din octombrie (Lu 26 .. Sâ 31 oct)
      const cells = getMonthGridCells(2026, 11);

      expect(cells.length % 7).toBe(0);
      // Prima celulă este Luni, 26 octombrie 2026
      expect(cells[0]).toEqual({
        dateKey: "2026-10-26",
        year: 2026,
        month: 10,
        day: 26,
        isCurrentMonth: false,
      });

      const currentMonthCells = cells.filter((c) => c.isCurrentMonth);
      expect(currentMonthCells).toHaveLength(30);
      expect(currentMonthCells[0].dateKey).toBe("2026-11-01");
      expect(currentMonthCells[29].dateKey).toBe("2026-11-30");
    });

    it("gestionează corect trecerea dintre ani (Ianuarie și Decembrie)", () => {
      const janCells = getMonthGridCells(2026, 1);
      expect(janCells.length % 7).toBe(0);
      expect(janCells[0].year).toBe(2025);
      expect(janCells[0].month).toBe(12);

      const decCells = getMonthGridCells(2026, 12);
      expect(decCells.length % 7).toBe(0);
      const lastCell = decCells[decCells.length - 1];
      expect(lastCell.year).toBe(2027);
      expect(lastCell.month).toBe(1);
    });
  });

  describe("buildMonthBookingsMap & bookingCoversDate", () => {
    it("marchează corect o rezervare de o singură zi", () => {
      const entries: CalendarBookingEntry<MockBooking>[] = [
        {
          role: "owner",
          booking: {
            id: "b-single",
            start_date: "2026-11-15",
            end_date: "2026-11-15",
            status: "confirmed",
          },
        },
      ];

      const map = buildMonthBookingsMap(entries, 2026, 11, true);
      expect(map.size).toBe(1);
      expect(map.get("2026-11-15")).toHaveLength(1);
      expect(bookingCoversDate(entries[0].booking, "2026-11-15")).toBe(true);
      expect(bookingCoversDate(entries[0].booking, "2026-11-16")).toBe(false);
    });

    it("marchează corect o rezervare multi-zi care traversează sfârșitul de lună (cross-month)", () => {
      const entries: CalendarBookingEntry<MockBooking>[] = [
        {
          role: "renter",
          booking: {
            id: "b-cross-month",
            start_date: "2026-11-30",
            end_date: "2026-12-02",
            status: "confirmed",
          },
        },
      ];

      const novMap = buildMonthBookingsMap(entries, 2026, 11, true);
      expect(Array.from(novMap.keys())).toEqual(["2026-11-30"]);

      const decMap = buildMonthBookingsMap(entries, 2026, 12, true);
      expect(Array.from(decMap.keys())).toEqual([
        "2026-12-01",
        "2026-12-02",
      ]);
    });

    it("marchează corect o rezervare care traversează sfârșitul de an (cross-year)", () => {
      const entries: CalendarBookingEntry<MockBooking>[] = [
        {
          role: "owner",
          booking: {
            id: "b-cross-year",
            start_date: "2026-12-30",
            end_date: "2027-01-02",
            status: "pending",
          },
        },
      ];

      const dec2026 = buildMonthBookingsMap(entries, 2026, 12, true);
      expect(Array.from(dec2026.keys())).toEqual([
        "2026-12-30",
        "2026-12-31",
      ]);

      const jan2027 = buildMonthBookingsMap(entries, 2027, 1, true);
      expect(Array.from(jan2027.keys())).toEqual([
        "2027-01-01",
        "2027-01-02",
      ]);
    });

    it("exclude întotdeauna statusurile rejected și cancelled și respectă flag-ul includeCompleted", () => {
      const entries: CalendarBookingEntry<MockBooking>[] = [
        {
          role: "owner",
          booking: {
            id: "b-rejected",
            start_date: "2026-11-10",
            end_date: "2026-11-12",
            status: "rejected",
          },
        },
        {
          role: "renter",
          booking: {
            id: "b-cancelled",
            start_date: "2026-11-10",
            end_date: "2026-11-12",
            status: "cancelled",
          },
        },
        {
          role: "owner",
          booking: {
            id: "b-completed",
            start_date: "2026-11-10",
            end_date: "2026-11-10",
            status: "completed",
          },
        },
        {
          role: "renter",
          booking: {
            id: "b-confirmed",
            start_date: "2026-11-10",
            end_date: "2026-11-10",
            status: "confirmed",
          },
        },
      ];

      const mapWithCompleted = buildMonthBookingsMap(entries, 2026, 11, true);
      const dayWithCompleted = mapWithCompleted.get("2026-11-10") ?? [];
      expect(dayWithCompleted.map((e) => e.booking.id)).toEqual([
        "b-confirmed",
        "b-completed",
      ]);

      const mapWithoutCompleted = buildMonthBookingsMap(
        entries,
        2026,
        11,
        false
      );
      const dayWithoutCompleted = mapWithoutCompleted.get("2026-11-10") ?? [];
      expect(dayWithoutCompleted.map((e) => e.booking.id)).toEqual([
        "b-confirmed",
      ]);
    });

    it("găsește cea mai apropiată lună cu rezervări prin findNearestBookingMonth", () => {
      const entries: CalendarBookingEntry<MockBooking>[] = [
        {
          role: "owner",
          booking: {
            id: "b-past",
            start_date: "2026-08-10",
            end_date: "2026-08-12",
            status: "completed",
          },
        },
        {
          role: "renter",
          booking: {
            id: "b-future",
            start_date: "2026-12-05",
            end_date: "2026-12-08",
            status: "confirmed",
          },
        },
      ];

      expect(findNearestBookingMonth(entries, "2026-11-29", true)).toEqual({
        year: 2026,
        month: 12,
      });
    });
  });

  describe("formatDateRangeRo, formatDaysRo & helperii de formatare", () => {
    it("formatează corect intervale de 1 zi, aceeași lună, cross-month și cross-year", () => {
      expect(formatDateKey(2026, 3, 7)).toBe("2026-03-07");
      expect(formatDateRoShort("2026-11-23")).toBe("23 nov. 2026");
      expect(formatDateRoFull("2026-11-23")).toBe("23 noiembrie 2026");

      // Aceeași zi
      expect(formatDateRangeRo("2026-11-23", "2026-11-23")).toBe(
        "23 nov. 2026"
      );
      // Aceeași lună și același an
      expect(formatDateRangeRo("2026-11-23", "2026-11-25")).toBe(
        "23 – 25 nov. 2026"
      );
      // Luni diferite în același an
      expect(formatDateRangeRo("2026-11-30", "2026-12-02")).toBe(
        "30 nov. – 2 dec. 2026"
      );
      // Ani diferiți
      expect(formatDateRangeRo("2026-12-30", "2027-01-02")).toBe(
        "30 dec. 2026 – 2 ian. 2027"
      );
    });

    it("formatează corect singularul și pluralul în română pentru zile", () => {
      expect(formatDaysRo(1)).toBe("1 zi");
      expect(formatDaysRo(3)).toBe("3 zile");
      expect(formatDaysRo(0)).toBe("0 zile");
    });
  });
});
