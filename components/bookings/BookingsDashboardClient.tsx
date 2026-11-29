"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  Clock,
  Compass,
  Filter,
  Inbox,
  Package,
  Plus,
  Send,
  Wallet,
  X,
} from "lucide-react";
import { BookingCard } from "@/components/bookings/BookingCard";
import {
  BookingsCalendar,
  type CalendarRole,
} from "@/components/bookings/BookingsCalendar";
import {
  bookingCoversDate,
  formatDateRoFull,
} from "@/lib/utils/booking-dates";
import type { BookingWithDetails } from "@/lib/types/database";

/**
 * ============================================================================
 * Panoul Interactiv „Rezervările Mele” (`components/bookings/BookingsDashboardClient.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Datele (`incoming` și `outgoing`) sunt preluate pe server în
 *   `app/(dashboard)/rezervarile-mele/page.tsx` și transmise aici ca props
 *   (echivalentul unui ViewModel injectat într-un ecran).
 * - Această componentă Client (`"use client"`) gestionează starea locală UI:
 *   tab-ul activ (`incoming` | `outgoing` | `calendar`), filtrul de status,
 *   ziua selectată din calendar (`selectedDate`) și filtrul de rol pentru
 *   calendarul lunar complet.
 * - `useMemo` păstrează în cache KPI-urile și listele filtrate, recalculându-le
 *   doar când se schimbă datele sau filtrele active.
 */
interface BookingsDashboardClientProps {
  incoming: BookingWithDetails[];
  outgoing: BookingWithDetails[];
}

type DashboardTab = "incoming" | "outgoing" | "calendar";
type StatusFilter = "all" | "pending" | "confirmed" | "completed" | "closed";

const STATUS_FILTER_OPTIONS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "Toate" },
  { id: "pending", label: "În așteptare" },
  { id: "confirmed", label: "Confirmate" },
  { id: "completed", label: "Finalizate" },
  { id: "closed", label: "Anulate / Refuzate" },
];

function formatRon(amount: number): string {
  return new Intl.NumberFormat("ro-RO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

function matchesStatusFilter(
  booking: BookingWithDetails,
  filter: StatusFilter
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "pending":
      return booking.status === "pending";
    case "confirmed":
      return booking.status === "confirmed";
    case "completed":
      return booking.status === "completed";
    case "closed":
      return booking.status === "cancelled" || booking.status === "rejected";
    default:
      return true;
  }
}

export function BookingsDashboardClient({
  incoming,
  outgoing,
}: BookingsDashboardClientProps) {
  // Dacă utilizatorul are doar cereri trimise și 0 primite, pornim direct pe tab-ul relevant
  const [activeTab, setActiveTab] = useState<DashboardTab>(
    incoming.length === 0 && outgoing.length > 0 ? "outgoing" : "incoming"
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [calendarRoleFilter, setCalendarRoleFilter] = useState<
    "all" | CalendarRole
  >("all");

  // Referințe către butoanele de tab pentru navigare accesibilă cu săgețile (ARIA tablist)
  const tabRefs = useRef<Record<DashboardTab, HTMLButtonElement | null>>({
    incoming: null,
    outgoing: null,
    calendar: null,
  });

  // Calcul KPI-uri globale (memoizat)
  const stats = useMemo(() => {
    const pendingIncoming = incoming.filter((b) => b.status === "pending").length;
    const pendingOutgoing = outgoing.filter((b) => b.status === "pending").length;
    const confirmedIncoming = incoming.filter(
      (b) => b.status === "confirmed"
    ).length;
    const confirmedOutgoing = outgoing.filter(
      (b) => b.status === "confirmed"
    ).length;
    const completedIncoming = incoming.filter(
      (b) => b.status === "completed"
    ).length;
    const completedOutgoing = outgoing.filter(
      (b) => b.status === "completed"
    ).length;

    const revenueBookings = incoming.filter(
      (b) => b.status === "confirmed" || b.status === "completed"
    );
    const netOwnerRevenueRon = revenueBookings.reduce((acc, b) => {
      const net =
        Math.max(0, Number(b.total_price_ron) - Number(b.platform_fee_ron));
      return acc + net;
    }, 0);

    return {
      pendingTotal: pendingIncoming + pendingOutgoing,
      pendingIncoming,
      pendingOutgoing,
      confirmedTotal: confirmedIncoming + confirmedOutgoing,
      confirmedIncoming,
      confirmedOutgoing,
      completedTotal: completedIncoming + completedOutgoing,
      revenueCount: revenueBookings.length,
      netOwnerRevenueRon,
    };
  }, [incoming, outgoing]);

  // Lista curentă pentru tab-ul de listă activ (`incoming` sau `outgoing`)
  const currentList = activeTab === "outgoing" ? outgoing : incoming;
  const currentRole: CalendarRole =
    activeTab === "outgoing" ? "renter" : "owner";

  // Lista filtrată după status și eventual după ziua selectată din calendar
  const filteredBookings = useMemo(() => {
    return currentList.filter((booking) => {
      if (!matchesStatusFilter(booking, statusFilter)) {
        return false;
      }
      if (selectedDate && !bookingCoversDate(booking, selectedDate)) {
        return false;
      }
      return true;
    });
  }, [currentList, statusFilter, selectedDate]);

  // Definiția celor 3 tab-uri pill
  const tabItems: {
    id: DashboardTab;
    tabDomId: string;
    label: string;
    icon: typeof Inbox;
    showPendingDot?: boolean;
  }[] = [
    {
      id: "incoming",
      tabDomId: "tab-cereri-primite",
      label: `Cereri primite (${incoming.length})`,
      icon: Inbox,
      showPendingDot: stats.pendingIncoming > 0,
    },
    {
      id: "outgoing",
      tabDomId: "tab-cereri-trimise",
      label: `Cereri trimise (${outgoing.length})`,
      icon: Send,
    },
    {
      id: "calendar",
      tabDomId: "tab-calendar-lunar",
      label: "Calendar lunar",
      icon: CalendarDays,
    },
  ];

  // Suport tastatură standard pentru ARIA tablist (ArrowLeft, ArrowRight, Home, End)
  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) {
    const order: DashboardTab[] = ["incoming", "outgoing", "calendar"];
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % order.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + order.length) % order.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = order.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const nextTab = order[nextIndex];
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  }

  // Salt rapid dintr-un element din calendar direct pe tab-ul listei corespunzătoare
  function handleJumpToBooking(
    booking: BookingWithDetails,
    role: CalendarRole
  ) {
    setActiveTab(role === "owner" ? "incoming" : "outgoing");
    setStatusFilter("all");
    setSelectedDate((prev) => prev || booking.start_date);
  }

  function handleResetListFilters() {
    setStatusFilter("all");
    setSelectedDate(null);
  }

  const activeTabDomId =
    tabItems.find((t) => t.id === activeTab)?.tabDomId ?? "tab-cereri-primite";

  const hasActiveFilters = statusFilter !== "all" || selectedDate !== null;

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* 1. HERO HEADER — Estetică Modern Storefront (identică cu Homepage și /profil) */}
      <section className="relative overflow-hidden rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-7 shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-ochre-light/50 blur-3xl"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-ochre-light text-ochre text-xs font-semibold">
              <span
                className="w-2 h-2 rounded-full bg-ochre"
                aria-hidden="true"
              />
              <span>Program &amp; închirieri</span>
            </span>

            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
              Rezervările mele
            </h1>

            <p className="text-sm text-ink-muted leading-relaxed">
              Aprobă cererile primite pentru echipamentele tale, urmărește
              închirierile trimise și vezi imediat în calendar zilele ocupate.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/catalog"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-ink text-xs font-semibold transition-all"
            >
              <Compass
                className="w-4 h-4 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Explorează catalogul</span>
            </Link>

            <Link
              href="/listarile-mele"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-sm transition-all"
            >
              <Package
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Inventarul meu</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. BANDA DE 4 CARDURI KPI */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* KPI 1: În așteptare */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <span className="text-xs text-ink-muted font-medium">
              În așteptare
            </span>
            <div className="font-display text-2xl font-extrabold text-ink">
              {stats.pendingTotal}
            </div>
            <span className="block text-[11px] text-ink-muted truncate">
              {stats.pendingIncoming} primite &middot; {stats.pendingOutgoing}{" "}
              trimise
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock
              className="w-5 h-5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* KPI 2: Confirmate / Active */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <span className="text-xs text-ink-muted font-medium">
              Confirmate / Active
            </span>
            <div className="font-display text-2xl font-extrabold text-ink">
              {stats.confirmedTotal}
            </div>
            <span className="block text-[11px] text-ink-muted truncate">
              {stats.confirmedIncoming} date în chirie &middot;{" "}
              {stats.confirmedOutgoing} închiriate
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0">
            <CheckCircle2
              className="w-5 h-5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* KPI 3: Finalizate */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <span className="text-xs text-ink-muted font-medium">
              Finalizate
            </span>
            <div className="font-display text-2xl font-extrabold text-ink">
              {stats.completedTotal}
            </div>
            <span className="block text-[11px] text-ink-muted truncate">
              Închirieri încheiate cu succes
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <CheckCheck
              className="w-5 h-5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* KPI 4: Venituri din închirieri */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <span className="text-xs text-ink-muted font-medium">
              Venituri din închirieri
            </span>
            <div className="font-display text-2xl font-extrabold text-ink">
              {formatRon(stats.netOwnerRevenueRon)}{" "}
              <span className="text-sm font-bold text-ink-muted">RON</span>
            </div>
            <span className="block text-[11px] text-ink-muted truncate">
              {stats.revenueCount === 0
                ? "Din echipamentele date în chirie"
                : `Încasări nete din ${stats.revenueCount} ${
                    stats.revenueCount === 1 ? "rezervare" : "rezervări"
                  }`}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Wallet
              className="w-5 h-5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
        </div>
      </section>

      {/* 3. BARA DE TAB-URI PILL + FILTRE RAPIDE DE STATUS */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2.5">
        {/* Cele 3 tab-uri principale */}
        <div
          role="tablist"
          aria-label="Secțiuni rezervări"
          className="flex flex-wrap items-center gap-2"
        >
          {tabItems.map((tab, index) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={tab.tabDomId}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className={`rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-all cursor-pointer border ${
                  isActive
                    ? "bg-ochre text-white border-ochre shadow-sm"
                    : "bg-white text-ink-muted hover:text-ink hover:bg-slate-50 border-slate-200/90"
                }`}
              >
                <Icon
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                {tab.showPendingDot && !isActive && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Filtre rapide de status (vizibile pe tab-urile de listă) */}
        {activeTab !== "calendar" && (
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filtrează după status"
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted mr-1">
              <Filter
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Status:</span>
            </span>

            {STATUS_FILTER_OPTIONS.map((option) => {
              const isSelected = statusFilter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setStatusFilter(option.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all border ${
                    isSelected
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-ink-muted hover:text-ink hover:bg-slate-100 border-slate-200/80"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. CONȚINUTUL TAB-ULUI ACTIV */}
      <div role="tabpanel" aria-labelledby={activeTabDomId}>
        {activeTab === "calendar" ? (
          /* TAB 3: CALENDAR LUNAR COMPLET */
          <BookingsCalendar
            incoming={incoming}
            outgoing={outgoing}
            variant="full"
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            roleFilter={calendarRoleFilter}
            onRoleFilterChange={setCalendarRoleFilter}
            onJumpToBooking={handleJumpToBooking}
          />
        ) : (
          /* TAB 1 & TAB 2: LISTĂ REZERVĂRI (8 col) + CALENDAR COMPACT STICKY (4 col) */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Coloana Stânga: Lista de carduri */}
            <div className="lg:col-span-8 space-y-4">
              {/* Banner discret când utilizatorul a filtrat o zi din calendar */}
              {selectedDate && (
                <div className="rounded-xl bg-ochre-light/70 border border-ochre/25 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-medium text-ink">
                    <CalendarDays
                      className="w-4 h-4 text-ochre shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>
                      Filtrat pentru data:{" "}
                      <strong className="font-bold">
                        {formatDateRoFull(selectedDate)}
                      </strong>
                    </span>
                  </span>

                  <button
                    type="button"
                    onClick={() => setSelectedDate(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 border border-ochre/25 text-ochre font-semibold transition-colors"
                  >
                    <X
                      className="w-3.5 h-3.5"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Arată toate zilele</span>
                  </button>
                </div>
              )}

              {filteredBookings.length === 0 ? (
                /* Empty State curat și contextual */
                <div className="bg-white border border-slate-200/90 rounded-2xl p-8 sm:p-10 text-center shadow-sm space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-ink-muted flex items-center justify-center mx-auto">
                    {activeTab === "incoming" ? (
                      <Inbox
                        className="w-6 h-6"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    ) : (
                      <Send
                        className="w-6 h-6"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  {hasActiveFilters ? (
                    <div className="space-y-1.5 max-w-md mx-auto">
                      <h2 className="font-display text-lg font-bold text-ink">
                        Nicio rezervare nu corespunde filtrelor alese
                      </h2>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        {selectedDate
                          ? `Nu ai ${
                              activeTab === "incoming"
                                ? "cereri primite"
                                : "cereri trimise"
                            } pentru ${formatDateRoFull(selectedDate)} cu filtrul curent.`
                          : "Încearcă să schimbi filtrul de status pentru a vedea celelalte rezervări."}
                      </p>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={handleResetListFilters}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-sm transition-colors"
                        >
                          <X
                            className="w-3.5 h-3.5"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          <span>Resetează filtrele</span>
                        </button>
                      </div>
                    </div>
                  ) : activeTab === "incoming" ? (
                    <div className="space-y-1.5 max-w-md mx-auto">
                      <h2 className="font-display text-lg font-bold text-ink">
                        Nu ai primit cereri de închiriere încă
                      </h2>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        Când cineva solicită unul dintre echipamentele tale din
                        catalog, cererea va apărea aici pentru confirmare.
                      </p>
                      <div className="pt-2">
                        <Link
                          href="/listarile-mele/nou"
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-sm transition-colors"
                        >
                          <Plus
                            className="w-4 h-4"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          <span>Listează un echipament</span>
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-w-md mx-auto">
                      <h2 className="font-display text-lg font-bold text-ink">
                        Nu ai trimis nicio cerere de rezervare încă
                      </h2>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        Alege un echipament din catalogul public și selectează
                        perioada dorită pentru a trimite prima ta rezervare.
                      </p>
                      <div className="pt-2">
                        <Link
                          href="/catalog"
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-sm transition-colors"
                        >
                          <span>Caută în catalog</span>
                          <ArrowRight
                            className="w-3.5 h-3.5"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredBookings.map((booking) => (
                    <BookingCard
                      key={booking.id}
                      booking={booking}
                      role={currentRole}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Coloana Dreapta: Calendar Lunar Compact (sticky pe desktop) */}
            <div className="lg:col-span-4 lg:sticky lg:top-20">
              <BookingsCalendar
                incoming={incoming}
                outgoing={outgoing}
                variant="compact"
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                onOpenFullCalendar={() => setActiveTab("calendar")}
                onJumpToBooking={handleJumpToBooking}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
