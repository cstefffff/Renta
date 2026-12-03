"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Inbox,
  Plus,
  Send,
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
 * Panoul Interactiv „Rezervări” (`components/bookings/BookingsDashboardClient.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Datele (`incoming` și `outgoing`) sunt preluate pe server în
 *   `app/(dashboard)/rezervarile-mele/page.tsx` și transmise aici ca props
 *   (echivalentul unui ViewModel injectat într-un ecran).
 * - Această componentă Client (`"use client"`) gestionează starea locală UI:
 *   1. Mini-cardurile KPI interactive (`pending` | `active` | `completed`) cu
 *      toggle rapid pe click.
 *   2. Calendarul lunar plasat sus pe mobil (cu pliere opțională) și fixat
 *      în stânga pe desktop (`lg:col-span-5`), sincronizat cu rolul activ.
 *   3. Segmented control compact pentru rol (`Toate` | `Primite` | `Trimise`).
 * - `useMemo` păstrează în cache KPI-urile și lista filtrată, recalculându-le
 *   doar când se schimbă datele sau filtrele active.
 */
interface BookingsDashboardClientProps {
  incoming: BookingWithDetails[];
  outgoing: BookingWithDetails[];
}

type RoleTab = "all" | "incoming" | "outgoing";
type KpiStatusFilter = "all" | "pending" | "active" | "completed";

interface BookingListEntry {
  booking: BookingWithDetails;
  role: CalendarRole;
}

const KPI_STATUS_LABELS: Record<Exclude<KpiStatusFilter, "all">, string> = {
  pending: "În așteptare",
  active: "Active",
  completed: "Finalizate",
};

function isActiveBookingStatus(status: BookingWithDetails["status"]): boolean {
  const normalized = status as string;
  return (
    normalized === "confirmed" ||
    normalized === "active" ||
    normalized === "in_progress"
  );
}

function matchesKpiStatus(
  booking: BookingWithDetails,
  filter: KpiStatusFilter
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "pending":
      return booking.status === "pending";
    case "active":
      return isActiveBookingStatus(booking.status);
    case "completed":
      return booking.status === "completed";
    default:
      return true;
  }
}

export function BookingsDashboardClient({
  incoming,
  outgoing,
}: BookingsDashboardClientProps) {
  const [roleTab, setRoleTab] = useState<RoleTab>("all");
  const [statusFilter, setStatusFilter] = useState<KpiStatusFilter>("all");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isMobileCalendarOpen, setIsMobileCalendarOpen] =
    useState<boolean>(true);

  // Referințe pentru navigare cu săgețile între tab-urile de rol (ARIA tablist)
  const tabRefs = useRef<Record<RoleTab, HTMLButtonElement | null>>({
    all: null,
    incoming: null,
    outgoing: null,
  });

  // Combinăm listele cu eticheta rolului și sortăm descrescător după data creării
  const allEntries = useMemo<BookingListEntry[]>(() => {
    const incomingEntries: BookingListEntry[] = incoming.map((booking) => ({
      booking,
      role: "owner",
    }));
    const outgoingEntries: BookingListEntry[] = outgoing.map((booking) => ({
      booking,
      role: "renter",
    }));

    return [...incomingEntries, ...outgoingEntries].sort((a, b) => {
      const timeA = Date.parse(a.booking.created_at || "") || 0;
      const timeB = Date.parse(b.booking.created_at || "") || 0;
      if (timeB !== timeA) return timeB - timeA;
      return b.booking.start_date.localeCompare(a.booking.start_date);
    });
  }, [incoming, outgoing]);

  // Lista curentă în funcție de tab-ul de rol (`Toate` | `Primite` | `Trimise`)
  const roleScopedEntries = useMemo<BookingListEntry[]>(() => {
    if (roleTab === "incoming") {
      return allEntries.filter((entry) => entry.role === "owner");
    }
    if (roleTab === "outgoing") {
      return allEntries.filter((entry) => entry.role === "renter");
    }
    return allEntries;
  }, [allEntries, roleTab]);

  // Calcul KPI-uri compacte pentru lista curentă (astfel cifrele corespund exact cu filtrarea)
  const kpiStats = useMemo(() => {
    let pending = 0;
    let active = 0;
    let completed = 0;

    for (const { booking } of roleScopedEntries) {
      if (booking.status === "pending") {
        pending += 1;
      } else if (isActiveBookingStatus(booking.status)) {
        active += 1;
      } else if (booking.status === "completed") {
        completed += 1;
      }
    }

    const pendingIncoming = incoming.filter(
      (b) => b.status === "pending"
    ).length;

    return {
      pending,
      active,
      completed,
      pendingIncoming,
    };
  }, [roleScopedEntries, incoming]);

  // Lista finală filtrată după mini-card KPI și după ziua selectată din calendar
  const filteredEntries = useMemo(() => {
    return roleScopedEntries.filter(({ booking }) => {
      if (!matchesKpiStatus(booking, statusFilter)) {
        return false;
      }
      if (selectedDate && !bookingCoversDate(booking, selectedDate)) {
        return false;
      }
      return true;
    });
  }, [roleScopedEntries, statusFilter, selectedDate]);

  // Toggle interactiv pe mini-cardurile KPI: al doilea click resetează la „all”
  function handleToggleKpiFilter(target: Exclude<KpiStatusFilter, "all">) {
    setStatusFilter((prev) => (prev === target ? "all" : target));
  }

  function handleResetFilters() {
    setStatusFilter("all");
    setSelectedDate(null);
  }

  // Suport tastatură standard pentru ARIA tablist
  function handleRoleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) {
    const order: RoleTab[] = ["all", "incoming", "outgoing"];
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
      setRoleTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  }

  const calendarRoleFilter: "all" | CalendarRole =
    roleTab === "incoming"
      ? "owner"
      : roleTab === "outgoing"
        ? "renter"
        : "all";

  const kpiCards: {
    id: Exclude<KpiStatusFilter, "all">;
    label: string;
    count: number;
    icon: typeof Clock;
    iconBgClass: string;
  }[] = [
    {
      id: "pending",
      label: "În așteptare",
      count: kpiStats.pending,
      icon: Clock,
      iconBgClass: "bg-amber-50 text-amber-600",
    },
    {
      id: "active",
      label: "Active",
      count: kpiStats.active,
      icon: CheckCircle2,
      iconBgClass: "bg-emerald-50 text-emerald-600",
    },
    {
      id: "completed",
      label: "Finalizate",
      count: kpiStats.completed,
      icon: CheckCheck,
      iconBgClass: "bg-slate-100 text-slate-600",
    },
  ];

  const roleTabs: {
    id: RoleTab;
    domId: string;
    label: string;
    count: number;
    showPendingDot?: boolean;
  }[] = [
    {
      id: "all",
      domId: "tab-rezervari-toate",
      label: "Toate",
      count: allEntries.length,
    },
    {
      id: "incoming",
      domId: "tab-rezervari-primite",
      label: "Primite",
      count: incoming.length,
      showPendingDot: kpiStats.pendingIncoming > 0,
    },
    {
      id: "outgoing",
      domId: "tab-rezervari-trimise",
      label: "Trimise",
      count: outgoing.length,
    },
  ];

  const activeTabDomId =
    roleTabs.find((t) => t.id === roleTab)?.domId ?? "tab-rezervari-toate";
  const hasActiveFilters = statusFilter !== "all" || selectedDate !== null;

  return (
    <div className="space-y-4">
      {/* 1. MINI-CARDURI KPI COMPACTE & INTERACTIVE */}
      <section
        aria-label="Sumar rezervări și filtrare rapidă"
        className="grid grid-cols-3 gap-2 sm:gap-3"
      >
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          const isSelected = statusFilter === kpi.id;

          return (
            <button
              key={kpi.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleToggleKpiFilter(kpi.id)}
              className={`p-2.5 sm:p-3.5 rounded-2xl border transition-all text-left cursor-pointer ${
                isSelected
                  ? "border-ochre bg-ochre-light/25 ring-1 ring-ochre/30"
                  : "bg-white border-slate-200/90 hover:border-slate-300 shadow-2xs"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 ${kpi.iconBgClass}`}
                >
                  <Icon
                    className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </span>
                <span className="text-lg sm:text-xl font-display font-extrabold text-ink leading-none">
                  {kpi.count}
                </span>
              </div>
              <div className="text-[11px] sm:text-xs font-medium text-ink-muted truncate mt-1.5">
                {kpi.label}
              </div>
            </button>
          );
        })}
      </section>

      {/* 2. LAYOUT PRINCIPAL: CALENDAR SUS (STÂNGA PE DESKTOP) + LISTĂ REZERVĂRI (DREAPTA PE DESKTOP) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Coloana Calendar: primul de sus pe mobil, sticky stânga pe desktop */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-2">
          {/* Buton discret de pliere/extindere pe mobil */}
          <div className="flex items-center justify-between lg:hidden">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <CalendarDays
                className="w-3.5 h-3.5 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Calendar lunar</span>
            </span>

            <button
              type="button"
              aria-expanded={isMobileCalendarOpen}
              onClick={() => setIsMobileCalendarOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-50 text-xs font-semibold text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              <span>
                {isMobileCalendarOpen ? "Ascunde calendar" : "Arată calendar"}
              </span>
              {isMobileCalendarOpen ? (
                <ChevronUp
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              ) : (
                <ChevronDown
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              )}
            </button>
          </div>

          <div className={isMobileCalendarOpen ? "block" : "hidden lg:block"}>
            <BookingsCalendar
              incoming={incoming}
              outgoing={outgoing}
              variant="compact"
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              roleFilter={calendarRoleFilter}
              hideSelectedDaySummary
            />
          </div>
        </div>

        {/* Coloana Listă: tab-uri compacte + chip-uri de reset + carduri rezervări */}
        <div className="lg:col-span-7 space-y-3">
          {/* Segmented control compact pentru rol + chip-uri discrete de reset */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div
              role="tablist"
              aria-label="Filtrează rezervările după rol"
              className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/90 border border-slate-200/70"
            >
              {roleTabs.map((tab, index) => {
                const isActive = roleTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    id={tab.domId}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => setRoleTab(tab.id)}
                    onKeyDown={(e) => handleRoleTabKeyDown(e, index)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? "bg-white text-ink shadow-xs"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    <span>
                      {tab.label} ({tab.count})
                    </span>
                    {tab.showPendingDot && !isActive && (
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Chip-uri discrete de reset când sunt active filtre KPI sau de zi */}
            {hasActiveFilters && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {statusFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-ochre-light/70 border border-ochre/25 text-ochre text-xs font-semibold hover:bg-ochre-light transition-colors cursor-pointer"
                  >
                    <span>Filtru: {KPI_STATUS_LABELS[statusFilter]}</span>
                    <X
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </button>
                )}

                {selectedDate && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-ochre-light/70 border border-ochre/25 text-ochre text-xs font-semibold hover:bg-ochre-light transition-colors cursor-pointer"
                  >
                    <CalendarDays
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>{formatDateRoFull(selectedDate)}</span>
                    <X
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Lista de rezervări */}
          <div role="tabpanel" aria-labelledby={activeTabDomId}>
            {filteredEntries.length === 0 ? (
              <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 text-center shadow-2xs space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 text-ink-muted flex items-center justify-center mx-auto">
                  {roleTab === "outgoing" ? (
                    <Send
                      className="w-5 h-5"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  ) : (
                    <Inbox
                      className="w-5 h-5"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  )}
                </div>

                {hasActiveFilters ? (
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <h2 className="font-display text-base font-bold text-ink">
                      Nicio rezervare nu corespunde filtrelor alese
                    </h2>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      {selectedDate
                        ? `Nu există rezervări pentru ${formatDateRoFull(selectedDate)} cu selecția curentă.`
                        : "Încearcă să elimini filtrul activ pentru a vedea toate rezervările."}
                    </p>
                    <div className="pt-1.5">
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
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
                ) : roleTab === "incoming" ? (
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <h2 className="font-display text-base font-bold text-ink">
                      Nu ai primit cereri încă
                    </h2>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      Când cineva solicită unul dintre echipamentele tale din
                      catalog, cererea va apărea aici.
                    </p>
                    <div className="pt-1.5">
                      <Link
                        href="/listarile-mele/nou"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-2xs transition-colors"
                      >
                        <Plus
                          className="w-3.5 h-3.5"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Listează un echipament</span>
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <h2 className="font-display text-base font-bold text-ink">
                      {roleTab === "outgoing"
                        ? "Nu ai trimis nicio cerere încă"
                        : "Nu ai rezervări încă"}
                    </h2>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      Alege un echipament din catalogul public și selectează
                      perioada dorită pentru prima ta rezervare.
                    </p>
                    <div className="pt-1.5">
                      <Link
                        href="/catalog"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-2xs transition-colors"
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
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredEntries.map((entry) => (
                  <BookingCard
                    key={`${entry.role}-${entry.booking.id}`}
                    booking={entry.booking}
                    role={entry.role}
                    showRoleBadge={roleTab === "all"}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
