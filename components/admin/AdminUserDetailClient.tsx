"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Ban,
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Info,
  Landmark,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  Pencil,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  ScrollText,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  User,
  Wallet,
  X,
} from "lucide-react";
import {
  adminManagePayoutAccountAction,
  adminSendSystemNotificationAction,
  adminSetUserRoleAction,
  adminUpdateUserProfileAction,
  adminVerifyCompanyAction,
} from "@/app/actions/admin";
import { AdminUserBanPanel } from "./AdminUserBanPanel";
import { getCategoryLabel } from "@/lib/constants/categories";
import type {
  AccountType,
  AdminBookingRow,
  AdminUserInspectionData,
  BookingStatus,
  CategorySlug,
  DepositStatus,
  DisputeReason,
  DisputeStatus,
  EFacturaStatus,
  ListingStatus,
  PaymentStatus,
  PayoutOnboardingStatus,
  PlatformCategory,
  PlatformCity,
  UserRole,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA — Inspector 360° Interactiv Utilizator (`components/admin/AdminUserDetailClient.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Componentă Client (`"use client"`) care primește DTO-ul complet 360°
 *   (`AdminUserInspectionData`) încărcat securizat pe server de
 *   `app/(dashboard)/admin/utilizatori/[id]/page.tsx`.
 * - Transformă Inspectorul 360° dintr-o pagină statică într-un panou interactiv
 *   complet pentru Super-Admin: editare profil & verificări manuale + note
 *   interne private (`admin_notes`), suspendare/deblocare (`AdminUserBanPanel`),
 *   schimbare rol (cu protecție anti-self-demote), trimitere notificare directă,
 *   administrare cont bancar/payout (`activate` / `restrict` / `reset`) și
 *   transparență financiară/operațională 360° (rezervări cu rate reale de
 *   comision, plăți detaliate, dispute, recenzii primite & scrise, facturi și
 *   jurnal de audit).
 * - După fiecare mutație reușită, apelează `router.refresh()` pentru a sincroniza
 *   DTO-ul direct din baza de date PostgreSQL / Supabase.
 */

export interface AdminUserDetailClientProps {
  initialData: AdminUserInspectionData;
  categories: PlatformCategory[];
  cities: PlatformCity[];
  defaultCommissionPct: number;
}

const LISTING_STATUS_META: Record<
  ListingStatus,
  { label: string; badgeClass: string }
> = {
  available: {
    label: "Activ",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  unavailable: {
    label: "Pe pauză",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  archived: {
    label: "Arhivat",
    badgeClass: "bg-slate-100 text-ink-muted border-slate-200",
  },
};

const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; badgeClass: string }
> = {
  pending: {
    label: "În așteptare",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  confirmed: {
    label: "Confirmată",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  completed: {
    label: "Finalizată",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  rejected: {
    label: "Respinsă",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  cancelled: {
    label: "Anulată",
    badgeClass: "bg-slate-100 text-ink-muted border-slate-200",
  },
};

const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; badgeClass: string }
> = {
  unpaid: {
    label: "Neplătită",
    badgeClass: "bg-slate-100 text-ink-muted border-slate-200",
  },
  authorized: {
    label: "Autorizată",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  paid: {
    label: "Escrow Activ",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  released: {
    label: "Eliberată",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  refunded: {
    label: "Rambursată",
    badgeClass: "bg-slate-100 text-ink-muted border-slate-200",
  },
  disputed: {
    label: "În Dispută",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

const DEPOSIT_STATUS_LABELS: Record<DepositStatus, string> = {
  none: "Fără garanție",
  held: "Garanție blocată",
  released: "Garanție eliberată",
  captured: "Garanție reținută",
};

const EFACTURA_STATUS_META: Record<
  EFacturaStatus,
  { label: string; badgeClass: string }
> = {
  not_applicable: {
    label: "B2C (Neaplicabil)",
    badgeClass: "bg-slate-100 text-ink-muted border-slate-200",
  },
  pending_anaf: {
    label: "În așteptare ANAF",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  submitted: {
    label: "Trimisă SPV",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  accepted: {
    label: "Acceptată ANAF",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  rejected: {
    label: "Respinsă ANAF",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

const PAYOUT_STATUS_META: Record<
  PayoutOnboardingStatus,
  { label: string; badgeClass: string }
> = {
  not_started: {
    label: "Neconfigurat",
    badgeClass: "bg-slate-100 text-ink-muted border-slate-200",
  },
  pending: {
    label: "În verificare",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  active: {
    label: "Activ",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  restricted: {
    label: "Restricționat",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

const DISPUTE_REASON_LABELS: Record<DisputeReason, string> = {
  damage: "Deteriorare obiect",
  missing_accessories: "Accesorii lipsă",
  late_return: "Întârziere returnare",
  not_as_described: "Neconform descrierii",
  other: "Alt motiv",
};

const DISPUTE_STATUS_META: Record<
  DisputeStatus,
  { label: string; badgeClass: string }
> = {
  open: {
    label: "Deschisă",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  under_review: {
    label: "În analiză",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  resolved_owner: {
    label: "Acordată Ofertantului",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  resolved_renter: {
    label: "Rambursată Chiriașului",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  resolved_partial: {
    label: "Captură Parțială",
    badgeClass: "bg-ochre/10 text-ochre border-ochre/30",
  },
  closed: {
    label: "Închisă",
    badgeClass: "bg-slate-100 text-ink-muted border-slate-200",
  },
};

function formatRon(amount: number): string {
  return new Intl.NumberFormat("ro-RO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

function formatDateRo(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("ro-RO", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function formatDateTimeRo(iso: string): string {
  try {
    return new Date(iso).toLocaleString("ro-RO", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

/**
 * Calculează rata reală de comision (%) pentru o rezervare, fără hardcodări.
 */
function resolveBookingCommissionRate(
  booking: AdminBookingRow,
  defaultCommissionPct: number
): number {
  if (
    booking.commission_rate_pct !== null &&
    booking.commission_rate_pct !== undefined &&
    Number.isFinite(Number(booking.commission_rate_pct))
  ) {
    return Math.round(Number(booking.commission_rate_pct) * 10) / 10;
  }
  if (booking.total_price_ron > 0) {
    return (
      Math.round((booking.platform_fee_ron / booking.total_price_ron) * 1000) /
      10
    );
  }
  return defaultCommissionPct;
}

/**
 * Tabel reutilizabil pentru rezervări (ca Proprietar sau ca Chiriaș) cu sume
 * nete reale (`total_price_ron - platform_fee_ron`) și rată reală de comision.
 */
function BookingsInspectionTable({
  bookings,
  perspective,
  emptyText,
  defaultCommissionPct,
}: {
  bookings: AdminBookingRow[];
  perspective: "owner" | "renter";
  emptyText: string;
  defaultCommissionPct: number;
}) {
  if (bookings.length === 0) {
    return (
      <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-xs text-ink-muted">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200/90">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200 text-ink-muted font-mono uppercase text-[11px]">
            <th className="py-2.5 px-3">Cod</th>
            <th className="py-2.5 px-3">Obiect</th>
            <th className="py-2.5 px-3">
              {perspective === "owner"
                ? "Chiriaș (Partener)"
                : "Proprietar (Partener)"}
            </th>
            <th className="py-2.5 px-3">Perioadă</th>
            <th className="py-2.5 px-3">Sumă, Comision &amp; Net</th>
            <th className="py-2.5 px-3">Status &amp; Escrow</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {bookings.map((b) => {
            const bookingMeta =
              BOOKING_STATUS_META[b.status] ?? BOOKING_STATUS_META.pending;
            const paymentMeta = b.payment_status
              ? PAYMENT_STATUS_META[b.payment_status]
              : null;
            const partnerName =
              perspective === "owner" ? b.renter_name : b.owner_name;
            const ratePct = resolveBookingCommissionRate(
              b,
              defaultCommissionPct
            );
            const netOwnerRon = Math.max(
              0,
              Number(b.total_price_ron) - Number(b.platform_fee_ron)
            );

            return (
              <tr key={b.id} className="hover:bg-slate-50/70">
                <td className="py-2.5 px-3 font-mono font-bold text-ink whitespace-nowrap">
                  {b.booking_code}
                </td>
                <td className="py-2.5 px-3">
                  <Link
                    href={`/obiect/${b.listing_id}`}
                    className="inline-flex items-center gap-1 font-semibold text-ink hover:text-ochre hover:underline max-w-[200px]"
                  >
                    <span className="truncate">{b.listing_title}</span>
                    <ExternalLink
                      className="w-3 h-3 shrink-0 text-ink-muted"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </Link>
                  <div className="font-mono text-[10px] text-ink-muted">
                    {b.listing_code}
                  </div>
                </td>
                <td className="py-2.5 px-3 font-medium text-ink whitespace-nowrap">
                  {partnerName}
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-ink-muted">
                  <div>
                    {formatDateRo(b.start_date)} – {formatDateRo(b.end_date)}
                  </div>
                  <div className="text-[10px]">
                    {b.total_days} {b.total_days === 1 ? "zi" : "zile"}
                  </div>
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap">
                  <div className="font-mono font-bold text-ink">
                    {formatRon(b.total_price_ron)} RON
                  </div>
                  <div className="font-mono text-[10px] text-ochre">
                    Com. {ratePct}%: {formatRon(b.platform_fee_ron)} RON
                  </div>
                  <div className="font-mono text-[10px] text-emerald-700">
                    Net proprietar: {formatRon(netOwnerRon)} RON
                  </div>
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap">
                  <div className="flex flex-col gap-1 items-start">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold ${bookingMeta.badgeClass}`}
                    >
                      {bookingMeta.label}
                    </span>
                    {paymentMeta ? (
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${paymentMeta.badgeClass}`}
                      >
                        {paymentMeta.label}
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono text-ink-muted">
                        Fără plată
                      </span>
                    )}
                    {b.deposit_status && b.deposit_status !== "none" && (
                      <span className="text-[10px] font-mono text-ink-muted">
                        {DEPOSIT_STATUS_LABELS[b.deposit_status]}
                        {b.captured_deposit_ron && b.captured_deposit_ron > 0
                          ? ` (${formatRon(b.captured_deposit_ron)} RON)`
                          : ""}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AdminUserDetailClient({
  initialData,
  categories,
  cities,
  defaultCommissionPct,
}: AdminUserDetailClientProps) {
  const router = useRouter();
  const [data, setData] = useState<AdminUserInspectionData>(initialData);

  // Sincronizăm starea locală când Server Component-ul reîncarcă datele după `router.refresh()`
  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const user = data.user;

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Panouri colapsabile de acțiuni rapide Admin
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [banPanelOpen, setBanPanelOpen] = useState(false);

  // Form Editare Profil & Note Admin
  const [fullName, setFullName] = useState(user?.display_name ?? "");
  const [city, setCity] = useState(user?.city ?? "");
  const [accountType, setAccountType] = useState<AccountType>(
    user?.account_type ?? "individual"
  );
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [companyCui, setCompanyCui] = useState(user?.company_cui ?? "");
  const [companyAddress, setCompanyAddress] = useState(
    user?.company_address ?? ""
  );
  const [bio, setBio] = useState(user?.bio ?? "");
  const [phoneVerified, setPhoneVerified] = useState(
    Boolean(user?.phone_verified)
  );
  const [kybVerified, setKybVerified] = useState(Boolean(user?.kyb_verified));
  const [adminNotes, setAdminNotes] = useState(user?.admin_notes ?? "");

  // Sincronizăm câmpurile formularului când se actualizează `user` din server
  useEffect(() => {
    if (!user) return;
    setFullName(user.display_name ?? "");
    setCity(user.city ?? "");
    setAccountType(user.account_type ?? "individual");
    setPhone(user.phone ?? "");
    setCompanyCui(user.company_cui ?? "");
    setCompanyAddress(user.company_address ?? "");
    setBio(user.bio ?? "");
    setPhoneVerified(Boolean(user.phone_verified));
    setKybVerified(Boolean(user.kyb_verified));
    setAdminNotes(user.admin_notes ?? "");
  }, [user]);

  // Form Notificare Directă
  const [notifyTitle, setNotifyTitle] = useState("");
  const [notifyBody, setNotifyBody] = useState("");
  const [notifyUrl, setNotifyUrl] = useState("");

  // Mini-confirmare pentru acțiunile asupra Contului Bancar (Payout)
  const [pendingPayoutAction, setPendingPayoutAction] = useState<
    "activate" | "restrict" | "reset" | null
  >(null);
  const [payoutActionNotes, setPayoutActionNotes] = useState("");

  // Tab intern pentru Recenzii (Primite vs Scrise)
  const [reviewsTab, setReviewsTab] = useState<"received" | "written">(
    "received"
  );

  const categoryLabelBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.slug, cat.label);
    }
    return map;
  }, [categories]);

  const cityOptions = useMemo(() => {
    const current = (user?.city ?? "").trim();
    if (!current || cities.some((c) => c.name === current)) {
      return cities;
    }
    return [
      {
        id: `legacy-${current}`,
        name: current,
        county: null,
        sort_order: 999,
        is_active: false,
      },
      ...cities,
    ];
  }, [cities, user?.city]);

  if (!user) return null;

  const {
    stats,
    listings,
    bookingsAsOwner,
    bookingsAsRenter,
    payments,
    disputes,
    reviews,
    invoices,
    auditLogs,
    payoutAccount,
    isCurrentlyBanned,
    migration011Missing,
  } = data;

  const isCompany = user.account_type === "company";
  const isSelf = user.id === data.adminUserId;
  const canManageBan = !isSelf && user.role !== "admin";

  // --- Handler 1: Salvare Profil, Verificări & Note Private Admin ---
  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setBusyKey("profile");
    setFeedback(null);

    try {
      const res = await adminUpdateUserProfileAction({
        targetUserId: user.id,
        fullName: fullName.trim(),
        city: city.trim(),
        accountType,
        phone: phone.trim() || null,
        companyCui: companyCui.trim() || null,
        companyAddress: companyAddress.trim() || null,
        bio: bio.trim() || null,
        phoneVerified,
        kybVerified,
        adminNotes: adminNotes.trim() || null,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            "Profilul utilizatorului și notele administrative au fost salvate.",
        });
        setEditProfileOpen(false);
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut salva modificările profilului.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la salvarea profilului.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler 2: Schimbare Rol Sistem (cu protecție anti-self-demote) ---
  async function handleChangeRole(newRole: UserRole) {
    if (!user || isSelf) return;
    setBusyKey("role");
    setFeedback(null);
    try {
      const res = await adminSetUserRoleAction(user.id, newRole);
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            `Rolul utilizatorului a fost actualizat la „${newRole}”.`,
        });
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut actualiza rolul utilizatorului.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la schimbarea rolului.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler 3: Aprobare / Revocare rapidă KYB Firmă ---
  async function handleQuickKybToggle() {
    if (!user) return;
    setBusyKey("kyb");
    setFeedback(null);
    try {
      const res = await adminVerifyCompanyAction(user.id, !user.kyb_verified);
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            (!user.kyb_verified
              ? "Firma a fost marcată ca verificată KYB."
              : "Verificarea KYB a fost revocată."),
        });
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut actualiza verificarea KYB.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la actualizarea KYB.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler 4: Trimitere Notificare Directă ---
  async function handleSendNotification(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;

    const cleanTitle = notifyTitle.trim();
    const cleanBody = notifyBody.trim();
    const cleanUrl = notifyUrl.trim() || undefined;

    if (cleanTitle.length < 2 || cleanBody.length < 2) {
      setFeedback({
        type: "error",
        text: "Completează titlul și mesajul notificării înainte de trimitere.",
      });
      return;
    }

    setBusyKey("notify");
    setFeedback(null);
    try {
      const res = await adminSendSystemNotificationAction(
        user.id,
        cleanTitle,
        cleanBody,
        cleanUrl
      );
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message || "Notificarea a fost trimisă către utilizator.",
        });
        setNotifyTitle("");
        setNotifyBody("");
        setNotifyUrl("");
        setNotifyOpen(false);
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error || res.message || "Nu am putut trimite notificarea.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la trimiterea notificării.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler 5: Administrare Cont Bancar / Încasări (Payout) ---
  async function handleConfirmPayoutAction() {
    if (!user || !pendingPayoutAction) return;

    setBusyKey(`payout:${pendingPayoutAction}`);
    setFeedback(null);
    try {
      const res = await adminManagePayoutAccountAction({
        targetUserId: user.id,
        action: pendingPayoutAction,
        notes: payoutActionNotes.trim() || null,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            "Acțiunea asupra contului bancar a fost aplicată cu succes.",
        });
        setPendingPayoutAction(null);
        setPayoutActionNotes("");
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut actualiza contul de încasări.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la gestionarea contului bancar.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  const activeReviews =
    reviewsTab === "received" ? reviews.received : reviews.written;

  const payoutStatusMeta = payoutAccount
    ? PAYOUT_STATUS_META[payoutAccount.onboarding_status] ??
      PAYOUT_STATUS_META.not_started
    : PAYOUT_STATUS_META.not_started;

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* 1. BANNER TOP: PANOU INTERACTIV ADMINISTRARE 360° */}
      <div className="rounded-2xl bg-slate-900 text-white p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-ochre text-white font-mono text-[11px] font-bold tracking-wide">
              <ShieldCheck
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>INSPECTOR 360° &bull; CONTROL SUPER-ADMIN</span>
            </span>
            <span className="font-mono text-xs text-slate-300">
              Audit automat activ
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
            Administrezi direct contul, verificările, suspendările, contul
            bancar de încasări și istoricul financiar complet. Toate intervențiile
            sunt consemnate în <code className="font-mono text-ochre-light">admin_audit_logs</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-semibold transition-colors"
          >
            <RefreshCw
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Reîmprospătează</span>
          </button>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-semibold transition-colors"
          >
            <span>&larr; Înapoi la Admin</span>
          </Link>
          <Link
            href={`/profil/${user.id}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre hover:bg-ochre/90 text-white text-xs font-semibold shadow-xs transition-colors"
          >
            <span>Vitrină Publică</span>
            <ExternalLink
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>

      {/* Avertisment compatibilitate Migrația 011 */}
      {migration011Missing && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-amber-900 font-display font-bold text-sm">
            <Info
              className="w-4 h-4 shrink-0 text-amber-700"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Mod de compatibilitate — Migrația 011 lipsește</span>
          </div>
          <p className="text-xs text-amber-900/90 leading-relaxed">
            Pentru editarea directă a profilului, notele interne admin,
            suspendarea contului și administrarea contului bancar, rulează{" "}
            <code className="font-mono font-semibold bg-white/80 px-1.5 py-0.5 rounded border border-amber-200">
              supabase/migrations/011_admin_full_control.sql
            </code>{" "}
            în Supabase SQL Editor.
          </p>
        </div>
      )}

      {/* Banner feedback global */}
      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            )}
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="inline-flex items-center gap-1 text-xs underline opacity-80 hover:opacity-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
            <span>Închide</span>
          </button>
        </div>
      )}

      {/* 2. HERO CARD UTILIZATOR + CONTROALE RAPIDE ADMIN */}
      <section className="relative overflow-hidden rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-7 shadow-sm space-y-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-ochre-light/50 blur-3xl"
        />

        <div className="relative flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          {/* Stânga: Avatar rounded-2xl + Identitate + Insigne */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5">
            <div className="relative w-20 h-20 rounded-2xl border border-slate-200 bg-ochre-light/70 text-ochre ring-4 ring-slate-100 overflow-hidden flex items-center justify-center shrink-0 font-display text-2xl font-extrabold shadow-xs">
              {user.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatar_url}
                  alt={user.display_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>
                  {(user.display_name || "R").slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {/* Rândul de insigne (Pills) */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-ochre-light text-ochre font-semibold">
                  {isCompany ? (
                    <Building2
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  ) : (
                    <User
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  )}
                  <span>{isCompany ? "Business" : "Personal"}</span>
                </span>

                {isCurrentlyBanned && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600 text-white font-semibold">
                    <Ban
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>CONT SUSPENDAT</span>
                  </span>
                )}

                {user.phone_verified ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                    <BadgeCheck
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Telefon verificat</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                    <Clock
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Telefon neverificat</span>
                  </span>
                )}

                {isCompany && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-semibold ${
                      user.kyb_verified
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}
                  >
                    {user.kyb_verified ? (
                      <BadgeCheck
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    ) : (
                      <Clock
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {user.kyb_verified
                        ? "Business verificat ANAF"
                        : "KYB în așteptare"}
                    </span>
                  </span>
                )}

                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900 text-white font-mono text-[11px] font-semibold">
                  <ShieldCheck
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Rol: {user.role.toUpperCase()}</span>
                </span>
              </div>

              {/* Numele utilizatorului / firmei */}
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
                {user.company_name || user.display_name}
              </h1>

              {/* Meta informații: Oraș, Telefon privat, CUI, Data înregistrării */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin
                    className="w-3.5 h-3.5 text-ochre shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <strong className="text-ink font-medium">
                    {user.city || "Nespecificat"}
                  </strong>
                </span>

                <span className="inline-flex items-center gap-1.5">
                  <Phone
                    className="w-3.5 h-3.5 text-ochre shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-ink font-medium">
                    {user.phone || "Necompletat"}
                  </span>
                </span>

                {user.company_cui && (
                  <span className="font-mono text-[11px] bg-slate-100 text-ink px-2 py-0.5 rounded-md">
                    CUI: {user.company_cui}
                  </span>
                )}

                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays
                    className="w-3.5 h-3.5 text-ink-muted shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Înregistrat la {formatDateRo(user.created_at)}</span>
                </span>
              </div>

              {user.bio && (
                <p className="text-xs text-ink-muted max-w-2xl leading-relaxed pt-0.5">
                  {user.bio}
                </p>
              )}
            </div>
          </div>

          {/* Dreapta: Acțiuni Rapide Admin & Rol Sistem */}
          <div className="flex flex-col xl:items-end justify-center gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setEditProfileOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  editProfileOpen
                    ? "bg-ochre text-white border-ochre shadow-xs"
                    : "bg-white hover:bg-ochre-light border-slate-200 text-ink hover:text-ochre hover:border-ochre/30"
                }`}
              >
                <Pencil
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Editează profil &amp; note</span>
              </button>

              <button
                type="button"
                onClick={() => setNotifyOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  notifyOpen
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white hover:bg-slate-100 border-slate-200 text-ink"
                }`}
              >
                <Send
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Trimite notificare</span>
              </button>

              {canManageBan && !isCurrentlyBanned && (
                <button
                  type="button"
                  onClick={() => setBanPanelOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    banPanelOpen
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700"
                  }`}
                >
                  <Ban
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Suspendă cont</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="inspector-role-select"
                className="text-[11px] font-mono text-ink-muted"
              >
                Rol sistem:
              </label>
              <select
                id="inspector-role-select"
                value={user.role}
                disabled={isSelf || busyKey === "role"}
                onChange={(e) => handleChangeRole(e.target.value as UserRole)}
                title={
                  isSelf
                    ? "Nu îți poți modifica propriul rol de administrator"
                    : "Schimbă rolul utilizatorului"
                }
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-base sm:text-xs font-mono font-semibold text-ink focus:border-ochre focus:outline-none disabled:opacity-50"
              >
                <option value="user">user</option>
                <option value="moderator">moderator</option>
                <option value="admin">admin</option>
              </select>

              {isCompany && (
                <button
                  type="button"
                  disabled={busyKey === "kyb"}
                  onClick={handleQuickKybToggle}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                    user.kyb_verified
                      ? "border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                      : "bg-ochre hover:bg-ochre-hover text-white"
                  }`}
                >
                  {busyKey === "kyb"
                    ? "..."
                    : user.kyb_verified
                      ? "Revocă KYB"
                      : "Aprobă KYB"}
                </button>
              )}
            </div>

            <span className="font-mono text-[11px] text-ink-muted">
              UUID: {user.id}
            </span>
          </div>
        </div>

        {/* Panou Suspendare / Deblocare: vizibil automat dacă utilizatorul e suspendat sau dacă adminul îl deschide */}
        {(isCurrentlyBanned || (banPanelOpen && canManageBan)) && (
          <div className="relative pt-2 border-t border-slate-100">
            <AdminUserBanPanel
              userId={user.id}
              userName={user.company_name || user.display_name}
              isCurrentlyBanned={isCurrentlyBanned}
              bannedReason={user.banned_reason}
              bannedUntil={user.banned_until}
              bannedAt={user.banned_at}
              onClose={!isCurrentlyBanned ? () => setBanPanelOpen(false) : undefined}
              onSuccess={(msg) => {
                setFeedback({ type: "success", text: msg });
                setBanPanelOpen(false);
                router.refresh();
              }}
              onError={(msg) => setFeedback({ type: "error", text: msg })}
            />
          </div>
        )}

        {/* Formular colapsabil: Trimitere Notificare Directă */}
        {notifyOpen && (
          <form
            onSubmit={handleSendNotification}
            className="relative pt-4 border-t border-slate-100"
          >
            <div className="rounded-xl border border-ochre/30 bg-ochre-light/35 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-ink">
                  <Send
                    className="w-4 h-4 text-ochre shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>
                    Trimite notificare directă către{" "}
                    <span className="text-ochre">
                      {user.company_name || user.display_name}
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setNotifyOpen(false)}
                  aria-label="Închide formular notificare"
                  className="p-1 rounded-lg text-ink-muted hover:text-ink"
                >
                  <X className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={notifyTitle}
                  onChange={(e) => setNotifyTitle(e.target.value)}
                  placeholder="Titlu notificare (ex: Actualizare verificare cont)"
                  required
                  maxLength={160}
                  className="catalog-input text-base sm:text-xs py-2 bg-white"
                />
                <input
                  type="text"
                  value={notifyUrl}
                  onChange={(e) => setNotifyUrl(e.target.value)}
                  placeholder="Link acțiune opțional (ex: /profil/plati)"
                  maxLength={500}
                  className="catalog-input text-base sm:text-xs py-2 bg-white"
                />
              </div>

              <textarea
                value={notifyBody}
                onChange={(e) => setNotifyBody(e.target.value)}
                placeholder="Mesajul complet pe care îl va primi utilizatorul în centrul de notificări..."
                required
                rows={2}
                maxLength={2000}
                className="catalog-input text-base sm:text-xs py-2 bg-white"
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNotifyOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  disabled={busyKey === "notify"}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <Send
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>
                    {busyKey === "notify"
                      ? "Se trimite..."
                      : "Trimite Notificare"}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Formular colapsabil: Editare Profil, Verificări & Note Private Admin */}
        {editProfileOpen && (
          <form
            onSubmit={handleSaveProfile}
            className="relative pt-4 border-t border-slate-100"
          >
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
                <div className="space-y-0.5">
                  <h2 className="font-display text-base font-bold text-ink">
                    Editare Profil, Verificări Manuale &amp; Note Interne Admin
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Actualizează direct câmpurile din{" "}
                    <code className="font-mono">profiles</code> și{" "}
                    <code className="font-mono">profile_private</code> (jurnalizat
                    în audit).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(false)}
                  aria-label="Închide formularul de editare profil"
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-ink-muted hover:text-ink"
                >
                  <X className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div className="space-y-1">
                  <label
                    htmlFor="admin-user-fullname"
                    className="block text-xs font-semibold text-ink"
                  >
                    Nume afișat / Denumire <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="admin-user-fullname"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    minLength={2}
                    maxLength={120}
                    className="catalog-input text-base sm:text-xs py-2 bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="admin-user-city"
                    className="block text-xs font-semibold text-ink"
                  >
                    Oraș <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="admin-user-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    required
                    className="catalog-input text-base sm:text-xs py-2 bg-white"
                  >
                    {cityOptions.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="admin-user-account-type"
                    className="block text-xs font-semibold text-ink"
                  >
                    Tip cont
                  </label>
                  <select
                    id="admin-user-account-type"
                    value={accountType}
                    onChange={(e) =>
                      setAccountType(e.target.value as AccountType)
                    }
                    className="catalog-input text-base sm:text-xs py-2 bg-white"
                  >
                    <option value="individual">
                      Personal (Persoană Fizică)
                    </option>
                    <option value="company">
                      Business (Persoană Juridică)
                    </option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="admin-user-phone"
                    className="block text-xs font-semibold text-ink"
                  >
                    Telefon (PII)
                  </label>
                  <input
                    id="admin-user-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    maxLength={30}
                    placeholder="Ex: +40722123456"
                    className="catalog-input text-base sm:text-xs py-2 bg-white font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="admin-user-cui"
                    className="block text-xs font-semibold text-ink"
                  >
                    CUI / CIF Firmă
                  </label>
                  <input
                    id="admin-user-cui"
                    type="text"
                    value={companyCui}
                    onChange={(e) => setCompanyCui(e.target.value)}
                    maxLength={30}
                    placeholder="Ex: RO12345678"
                    className="catalog-input text-base sm:text-xs py-2 bg-white font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="admin-user-company-address"
                    className="block text-xs font-semibold text-ink"
                  >
                    Adresă / Sediu Firmă
                  </label>
                  <input
                    id="admin-user-company-address"
                    type="text"
                    value={companyAddress}
                    onChange={(e) => setCompanyAddress(e.target.value)}
                    maxLength={240}
                    placeholder="Ex: Str. Exemplu nr. 10, București"
                    className="catalog-input text-base sm:text-xs py-2 bg-white"
                  />
                </div>
              </div>

              {/* Bio */}
              <div className="space-y-1">
                <label
                  htmlFor="admin-user-bio"
                  className="block text-xs font-semibold text-ink"
                >
                  Bio / Descriere &amp; Program Predare
                </label>
                <textarea
                  id="admin-user-bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={2}
                  maxLength={500}
                  className="catalog-input text-base sm:text-xs py-2 bg-white"
                />
              </div>

              {/* Toggle-uri manuale de verificare */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 cursor-pointer select-none">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                    <Phone
                      className="w-4 h-4 text-emerald-600 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Telefon verificat (override manual)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={phoneVerified}
                    onChange={(e) => setPhoneVerified(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-ochre focus:ring-ochre"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 cursor-pointer select-none">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                    <BadgeCheck
                      className="w-4 h-4 text-ochre shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>KYB ANAF verificat (override manual)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={kybVerified}
                    onChange={(e) => setKybVerified(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-ochre focus:ring-ochre"
                  />
                </label>
              </div>

              {/* Note interne private Admin */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="admin-user-notes"
                    className="text-xs font-semibold text-ink"
                  >
                    Note interne private Admin
                  </label>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 text-white font-mono text-[10px] font-semibold">
                    <Lock
                      className="w-2.5 h-2.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Privat Admin</span>
                  </span>
                </div>
                <textarea
                  id="admin-user-notes"
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  rows={3}
                  maxLength={4000}
                  placeholder="Observații interne pentru echipa de suport/moderare (nu sunt vizibile niciodată utilizatorului)..."
                  className="catalog-input text-base sm:text-xs py-2 bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(false)}
                  disabled={busyKey === "profile"}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors disabled:opacity-50"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  disabled={busyKey === "profile"}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
                >
                  <Save
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>
                    {busyKey === "profile"
                      ? "Se salvează..."
                      : "Salvează modificările"}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* 3. BANDA DE 4 CARDURI KPI (fără hardcodări 90%) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* KPI 1: Inventar Complet */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs text-ink-muted font-medium">
              Inventar Complet
            </span>
            <div className="font-display text-2xl font-extrabold text-ink">
              {stats.activeListings} active
            </div>
            <span className="block text-[11px] font-mono text-ink-muted">
              {stats.pausedListings} pauză &bull; {stats.archivedListings}{" "}
              arhivate din {stats.totalListings} total
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
        </div>

        {/* KPI 2: Încasări Nete ca Proprietar (calcul real `total_price_ron - platform_fee_ron`) */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs text-ink-muted font-medium">
              Încasări Nete Proprietar
            </span>
            <div className="font-display text-2xl font-extrabold text-ink">
              {formatRon(stats.totalEarnedAsOwnerRon)} RON
            </div>
            <span className="block text-[11px] text-ink-muted">
              net după comision din {stats.bookingsAsOwnerCount} rezervări
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <TrendingUp
              className="w-5 h-5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* KPI 3: Rulaj ca Chiriaș */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs text-ink-muted font-medium">
              Rulaj ca Chiriaș
            </span>
            <div className="font-display text-2xl font-extrabold text-ink">
              {formatRon(stats.totalSpentAsRenterRon)} RON
            </div>
            <span className="block text-[11px] text-ink-muted">
              din {stats.bookingsAsRenterCount} închirieri plasate
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
        </div>

        {/* KPI 4: Reputație & Facturi */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs text-ink-muted font-medium">
              Reputație &amp; Facturi
            </span>
            <div className="font-display text-2xl font-extrabold text-ink flex items-center gap-1.5">
              <span>
                {user.rating_avg !== null
                  ? Number(user.rating_avg).toFixed(1)
                  : "—"}
              </span>
              <span className="text-xs font-normal text-ink-muted">
                ({user.rating_count} recenzii)
              </span>
            </div>
            <span className="block text-[11px] font-mono text-ink-muted">
              {stats.invoicesCount} facturi &bull; {disputes.length} dispute
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-500 flex items-center justify-center shrink-0">
            <Star
              className="w-5 h-5 fill-amber-400 text-amber-400"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
        </div>
      </section>

      {/* 4. SECȚIUNI DETALIATE (7 / 12 + 5 / 12) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* COLOANA STÂNGA (7 / 12): Fișa de Date + Anunțurile Utilizatorului */}
        <div className="lg:col-span-7 space-y-6">
          {/* 4.A. Fișa de Date a Contului (Public + Privat GDPR + Note Admin) */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-5">
            <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-ochre-light px-2.5 py-0.5 text-[11px] font-semibold text-ochre">
                  <Lock
                    className="w-3 h-3 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Inspecție &amp; Administrare Cont</span>
                </span>
                <h2 className="font-display text-lg sm:text-xl font-bold text-ink mt-1">
                  Fișa de Date a Contului (Public + Privat GDPR)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditProfileOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-ochre-light hover:text-ochre hover:border-ochre/30 text-xs font-semibold text-ink transition-colors"
              >
                <Pencil
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>{editProfileOpen ? "Ascunde editorul" : "Editează"}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                <span className="text-[11px] text-ink-muted font-medium">
                  Nume / Denumire
                </span>
                <div className="font-semibold text-ink text-sm">
                  {user.company_name || user.display_name || "—"}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                <span className="text-[11px] text-ink-muted font-medium">
                  Tip Cont: Personal / Business
                </span>
                <div className="font-semibold text-ink text-sm">
                  {isCompany
                    ? "Business (Persoană Juridică)"
                    : "Personal (Persoană Fizică)"}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                <span className="text-[11px] text-ink-muted font-medium">
                  Oraș
                </span>
                <div className="font-semibold text-ink text-sm">
                  {user.city || "Nespecificat"}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                <span className="text-[11px] text-ink-muted font-medium">
                  Telefon Contact (Privat)
                </span>
                <div className="font-mono font-semibold text-ink text-sm">
                  {user.phone || "Necompletat"}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                <span className="text-[11px] text-ink-muted font-medium">
                  CUI / CIF Firmă
                </span>
                <div className="font-mono font-semibold text-ink text-sm">
                  {user.company_cui ||
                    (isCompany
                      ? "Necompletat"
                      : "Nu se aplică (Cont Personal)")}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                <span className="text-[11px] text-ink-muted font-medium">
                  Rol Sistem
                </span>
                <div className="font-mono font-bold text-ochre text-sm uppercase">
                  {user.role}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                <span className="text-[11px] text-ink-muted font-medium">
                  Verificare Telefon OTP
                </span>
                <div className="font-semibold text-ink">
                  {user.phone_verified
                    ? "Verificat (OTP / Admin confirmat)"
                    : "Neverificat"}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                <span className="text-[11px] text-ink-muted font-medium">
                  Verificare ANAF
                </span>
                <div className="font-semibold text-ink">
                  {isCompany
                    ? user.kyb_verified
                      ? `Verificat ANAF${
                          user.kyb_verified_at
                            ? ` (${formatDateRo(user.kyb_verified_at)})`
                            : ""
                        }`
                      : "În așteptare verificare KYB"
                    : "Nu se aplică (Cont Personal)"}
                </div>
              </div>

              <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                <span className="text-[11px] text-ink-muted font-medium">
                  UUID Cont
                </span>
                <div className="font-mono text-xs text-ink select-all break-all">
                  {user.id}
                </div>
              </div>

              {user.company_address && (
                <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                  <span className="text-[11px] text-ink-muted font-medium">
                    Sediu Social Firmă (ANAF)
                  </span>
                  <div className="text-xs text-ink">{user.company_address}</div>
                </div>
              )}

              <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                <span className="text-[11px] text-ink-muted font-medium">
                  Descriere &amp; Program Predare
                </span>
                <p className="text-xs text-ink leading-relaxed whitespace-pre-line">
                  {user.bio ||
                    "Utilizatorul nu a completat încă o descriere sau un program de predare."}
                </p>
              </div>

              {/* Note interne private Admin (vizibile exclusiv adminilor) */}
              <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-900/[0.03] border border-slate-300/80 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-ink font-semibold">
                    Note interne administrative
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 text-white font-mono text-[10px] font-semibold">
                    <Lock
                      className="w-2.5 h-2.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Privat Admin</span>
                  </span>
                </div>
                <p className="text-xs text-ink leading-relaxed whitespace-pre-line">
                  {user.admin_notes ||
                    "Nicio notă internă salvată. Folosește „Editează profil & note” pentru a adăuga observații private."}
                </p>
              </div>
            </div>
          </section>

          {/* 4.B. Toate Anunțurile Utilizatorului */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">
                  Toate Anunțurile Utilizatorului ({listings.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Inventar complet (include anunțurile active, puse pe pauză și
                  arhivate)
                </p>
              </div>
              <span className="font-mono text-xs text-ink-muted bg-slate-100 px-2.5 py-1 rounded-lg">
                {stats.activeListings} active / {stats.pausedListings} pauză /{" "}
                {stats.archivedListings} arhivate
              </span>
            </div>

            {listings.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-xs text-ink-muted">
                Acest utilizator nu are niciun anunț publicat sau arhivat în
                catalog.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {listings.map((l) => {
                  const thumb = l.images?.[0]?.url || null;
                  const statusMeta =
                    LISTING_STATUS_META[l.status] ??
                    LISTING_STATUS_META.available;
                  const catLabel =
                    categoryLabelBySlug.get(l.category) ??
                    getCategoryLabel(l.category as CategorySlug);

                  return (
                    <div
                      key={l.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-14 h-14 rounded-xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200/80 flex items-center justify-center">
                          {thumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={thumb}
                              alt={l.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Package
                              className="w-5 h-5 text-slate-400"
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                          )}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-ink bg-slate-100 px-2 py-0.5 rounded-md">
                              {l.catalog_code}
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                            {l.is_featured && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-ochre-light border border-ochre/30 text-ochre text-[10px] font-semibold">
                                <Sparkles
                                  className="w-2.5 h-2.5 shrink-0"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                                <span>Promovat</span>
                              </span>
                            )}
                          </div>

                          <Link
                            href={`/obiect/${l.id}`}
                            className="font-display text-sm font-bold text-ink hover:text-ochre truncate block"
                          >
                            {l.title}
                          </Link>

                          <div className="text-xs text-ink-muted flex flex-wrap items-center gap-2">
                            <span>{catLabel}</span>
                            <span>&bull;</span>
                            <span>{l.city}</span>
                            <span>&bull;</span>
                            <strong className="font-mono text-ink">
                              {formatRon(l.price_per_day)} RON / zi
                            </strong>
                            <span>&bull;</span>
                            <span className="font-mono text-[11px]">
                              Garanție: {formatRon(l.deposit_ron)} RON
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          href={`/listarile-mele/${l.id}/editeaza`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-ink text-xs font-semibold transition-colors"
                        >
                          <Pencil
                            className="w-3 h-3 shrink-0"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          <span>Editează</span>
                        </Link>
                        <Link
                          href={`/obiect/${l.id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-ochre-light text-ink hover:text-ochre text-xs font-semibold transition-colors"
                        >
                          <span>Vezi anunț</span>
                          <ArrowRight
                            className="w-3.5 h-3.5 shrink-0"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* COLOANA DREAPTA (5 / 12): Cont Bancar & Payout + Facturi Fiscale + Audit Admin */}
        <div className="lg:col-span-5 space-y-6">
          {/* 4.C. Cont Bancar & Încasări (Payout) — Nou M18.5 */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <Landmark
                    className="w-4 h-4"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-ink">
                    Cont bancar &amp; Încasări (Payout)
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Stare cont Stripe Connect / IBAN &amp; control încasări
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-semibold shrink-0 ${payoutStatusMeta.badgeClass}`}
              >
                {payoutStatusMeta.label}
              </span>
            </div>

            {payoutAccount ? (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-0.5">
                  <span className="text-[11px] text-ink-muted">IBAN</span>
                  <div className="font-mono font-bold text-ink">
                    {payoutAccount.iban_last4
                      ? `•••• ${payoutAccount.iban_last4}`
                      : "Necompletat"}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-0.5">
                  <span className="text-[11px] text-ink-muted">
                    Încasări active (Payouts)
                  </span>
                  <div
                    className={`font-semibold ${
                      payoutAccount.payouts_enabled
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {payoutAccount.payouts_enabled ? "Activat" : "Dezactivat"}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-0.5">
                  <span className="text-[11px] text-ink-muted">Mod / Mediu</span>
                  <div className="font-mono font-semibold text-ink uppercase">
                    {payoutAccount.mode}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-0.5">
                  <span className="text-[11px] text-ink-muted">
                    Actualizat la
                  </span>
                  <div className="font-mono text-[11px] text-ink">
                    {payoutAccount.updated_at
                      ? formatDateRo(payoutAccount.updated_at)
                      : "—"}
                  </div>
                </div>
                {payoutAccount.stripe_account_id && (
                  <div className="col-span-2 p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-0.5">
                    <span className="text-[11px] text-ink-muted">
                      ID Cont Procesator
                    </span>
                    <div className="font-mono text-[11px] text-ink break-all">
                      {payoutAccount.stripe_account_id}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-xs text-ink-muted">
                Utilizatorul nu a configurat încă un cont bancar de încasări.
              </div>
            )}

            {/* Butoane Admin pentru administrare Payout */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={busyKey?.startsWith("payout:")}
                onClick={() => {
                  setPendingPayoutAction(
                    pendingPayoutAction === "activate" ? null : "activate"
                  );
                  setPayoutActionNotes("");
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <CheckCircle2
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Activează</span>
              </button>

              <button
                type="button"
                disabled={busyKey?.startsWith("payout:")}
                onClick={() => {
                  setPendingPayoutAction(
                    pendingPayoutAction === "restrict" ? null : "restrict"
                  );
                  setPayoutActionNotes("");
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <ShieldAlert
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Restricționează</span>
              </button>

              <button
                type="button"
                disabled={busyKey?.startsWith("payout:")}
                onClick={() => {
                  setPendingPayoutAction(
                    pendingPayoutAction === "reset" ? null : "reset"
                  );
                  setPayoutActionNotes("");
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <RotateCcw
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Resetează cont bancar</span>
              </button>
            </div>

            {/* Confirmare inline + motiv pentru acțiunea Payout selectată */}
            {pendingPayoutAction && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-ink">
                  <span>
                    {pendingPayoutAction === "activate"
                      ? "Confirmă activarea contului de încasări"
                      : pendingPayoutAction === "restrict"
                        ? "Confirmă restricționarea încasărilor"
                        : "Confirmă resetarea completă a contului bancar"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingPayoutAction(null)}
                    aria-label="Anulează acțiunea payout"
                    className="p-0.5 text-ink-muted hover:text-ink"
                  >
                    <X
                      className="w-3.5 h-3.5"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {pendingPayoutAction === "reset" && (
                  <p className="text-[11px] text-rose-700 leading-relaxed">
                    Resetarea șterge configurarea IBAN curentă și notifică
                    proprietarul să reconfigureze contul. Operațiunea este
                    blocată automat pe server dacă există fonduri în Escrow sau
                    garanții active.
                  </p>
                )}

                <input
                  type="text"
                  value={payoutActionNotes}
                  onChange={(e) => setPayoutActionNotes(e.target.value)}
                  placeholder="Motiv / note administrative (salvate în audit log)..."
                  maxLength={1000}
                  className="catalog-input text-base sm:text-xs py-1.5 bg-white"
                />

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingPayoutAction(null)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink"
                  >
                    Anulează
                  </button>
                  <button
                    type="button"
                    disabled={busyKey?.startsWith("payout:")}
                    onClick={handleConfirmPayoutAction}
                    className={`px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold transition-colors disabled:opacity-50 ${
                      pendingPayoutAction === "reset"
                        ? "bg-rose-600 hover:bg-rose-700"
                        : pendingPayoutAction === "restrict"
                          ? "bg-amber-600 hover:bg-amber-700"
                          : "bg-emerald-600 hover:bg-emerald-700"
                    }`}
                  >
                    {busyKey?.startsWith("payout:")
                      ? "Se procesează..."
                      : "Confirmă acțiunea"}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 4.D. Facturi Fiscale ale Contului */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0">
                  <FileText
                    className="w-4 h-4"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-ink">
                    Facturi Fiscale ({invoices.length})
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Facturi de comision și RO e-Factura asociate contului
                  </p>
                </div>
              </div>
              <CreditCard
                className="w-4 h-4 text-ink-muted shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>

            {invoices.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-xs text-ink-muted">
                Nu există facturi fiscale emise pentru acest cont.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {invoices.map((inv) => {
                  const efMeta =
                    EFACTURA_STATUS_META[inv.efactura_status] ??
                    EFACTURA_STATUS_META.not_applicable;
                  return (
                    <div
                      key={inv.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-ink">
                            {inv.invoice_number}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${efMeta.badgeClass}`}
                          >
                            {efMeta.label}
                          </span>
                        </div>
                        <div className="text-ink-muted truncate">
                          {inv.client_name} &bull;{" "}
                          <span className="font-mono">
                            {formatDateRo(inv.issued_at)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-mono font-bold text-ink">
                          {Number(inv.total_ron).toFixed(2)} RON
                        </span>
                        <Link
                          href={`/profil/facturi/${inv.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-ochre-light hover:text-ochre text-ink text-[11px] font-semibold transition-colors"
                        >
                          <span>Factură</span>
                          <ExternalLink
                            className="w-3 h-3 shrink-0"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4.E. Istoric Audit Admin pentru acest Cont */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-ink flex items-center justify-center shrink-0">
                  <ScrollText
                    className="w-4 h-4"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-ink">
                    Istoric Audit Admin ({auditLogs.length})
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Acțiuni administrative înregistrate în{" "}
                    <code className="font-mono">admin_audit_logs</code>
                  </p>
                </div>
              </div>
            </div>

            {auditLogs.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-xs text-ink-muted">
                Nicio intervenție administrativă înregistrată asupra acestui
                cont.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="py-3 first:pt-0 last:pb-0 space-y-1 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-ochre bg-ochre-light px-2 py-0.5 rounded-md">
                        {log.action}
                      </span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {formatDateTimeRo(log.created_at)}
                      </span>
                    </div>
                    {log.admin_name && (
                      <div className="text-[11px] text-ink-muted">
                        Operator:{" "}
                        <strong className="text-ink font-medium">
                          {log.admin_name}
                        </strong>
                      </div>
                    )}
                    {log.details && Object.keys(log.details).length > 0 && (
                      <div className="font-mono text-[11px] text-ink-muted bg-slate-50 p-2 rounded-lg border border-slate-200/70 break-all">
                        {JSON.stringify(log.details)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* 5. REZERVĂRI CA PROPRIETAR & REZERVĂRI CA CHIRIAȘ (fără hardcodări 90%/10%) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card 1: Rezervări ca Proprietar */}
        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <CalendarCheck
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Rezervări ca Proprietar ({bookingsAsOwner.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Cereri de închiriere primite pentru echipamentele proprii
                </p>
              </div>
            </div>
            <span className="font-mono text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
              Net: {formatRon(stats.totalEarnedAsOwnerRon)} RON
            </span>
          </div>

          <BookingsInspectionTable
            bookings={bookingsAsOwner}
            perspective="owner"
            defaultCommissionPct={defaultCommissionPct}
            emptyText="Utilizatorul nu a primit încă nicio rezervare în calitate de proprietar."
          />
        </section>

        {/* Card 2: Rezervări ca Chiriaș */}
        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                <CalendarDays
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Rezervări ca Chiriaș ({bookingsAsRenter.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Închirieri plasate de acest utilizator de la alți proprietari
                </p>
              </div>
            </div>
            <span className="font-mono text-xs font-semibold text-sky-700 bg-sky-50 px-2.5 py-1 rounded-lg">
              Rulaj: {formatRon(stats.totalSpentAsRenterRon)} RON
            </span>
          </div>

          <BookingsInspectionTable
            bookings={bookingsAsRenter}
            perspective="renter"
            defaultCommissionPct={defaultCommissionPct}
            emptyText="Utilizatorul nu a plasat încă nicio rezervare în calitate de chiriaș."
          />
        </section>
      </div>

      {/* 6. TRANSPARENȚĂ FINANCIARĂ 360°: PLĂȚI DETALIATE */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0">
              <CreditCard
                className="w-4 h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Plăți Detaliate &amp; Escrow ({payments.length})
              </h2>
              <p className="text-xs text-ink-muted">
                Istoricul complet al plăților, comisioanelor, încasărilor nete și
                garanțiilor blocate/capturate
              </p>
            </div>
          </div>
          <span className="font-mono text-xs text-ink-muted bg-slate-100 px-2.5 py-1 rounded-lg">
            public.payments
          </span>
        </div>

        {payments.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-xs text-ink-muted">
            Nu există înregistrări de plată asociate acestui cont.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200/90">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-ink-muted font-mono uppercase text-[11px]">
                  <th className="py-2.5 px-3">Dată &amp; Mod</th>
                  <th className="py-2.5 px-3">Rol</th>
                  <th className="py-2.5 px-3">Chirie Brută</th>
                  <th className="py-2.5 px-3">Comision</th>
                  <th className="py-2.5 px-3">Net Proprietar</th>
                  <th className="py-2.5 px-3">Garanție</th>
                  <th className="py-2.5 px-3">Total Încasat</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {payments.map((pay) => {
                  const pMeta =
                    PAYMENT_STATUS_META[pay.payment_status] ??
                    PAYMENT_STATUS_META.unpaid;
                  const roleLabel =
                    pay.owner_id === user.id ? "Proprietar" : "Chiriaș";
                  const realRate =
                    pay.rental_amount_ron > 0
                      ? Math.round(
                          (pay.platform_fee_ron / pay.rental_amount_ron) * 1000
                        ) / 10
                      : defaultCommissionPct;

                  return (
                    <tr key={pay.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono text-[11px] text-ink">
                          {formatDateTimeRo(pay.paid_at || pay.created_at)}
                        </div>
                        <span className="font-mono text-[10px] uppercase text-ink-muted">
                          {pay.mode}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                            pay.owner_id === user.id
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-sky-50 text-sky-700 border-sky-200"
                          }`}
                        >
                          {roleLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-ink whitespace-nowrap">
                        {formatRon(pay.rental_amount_ron)} {pay.currency}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-ochre">
                          {formatRon(pay.platform_fee_ron)} {pay.currency}
                        </div>
                        <div className="font-mono text-[10px] text-ink-muted">
                          {realRate}%
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-emerald-700 whitespace-nowrap">
                        {formatRon(pay.owner_payout_ron)} {pay.currency}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono text-ink">
                          {formatRon(pay.deposit_amount_ron)} {pay.currency}
                        </div>
                        <div className="text-[10px] font-mono text-ink-muted">
                          {DEPOSIT_STATUS_LABELS[pay.deposit_status]}
                        </div>
                        {(pay.captured_deposit_ron ?? 0) > 0 && (
                          <div className="text-[10px] font-mono font-semibold text-rose-700">
                            Capturat: {formatRon(pay.captured_deposit_ron ?? 0)}{" "}
                            RON
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-ink whitespace-nowrap">
                        {formatRon(pay.total_charged_ron)} {pay.currency}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${pMeta.badgeClass}`}
                        >
                          {pMeta.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 7. DISPUTE & RECENZII (PRIMITE / SCRISE) — 2 Carduri 360° */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card A: Dispute */}
        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                <Scale
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Dispute ({disputes.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Incidente deschise de sau împotriva acestui utilizator
                </p>
              </div>
            </div>
            <Link
              href="/admin"
              className="text-xs font-semibold text-ochre hover:underline"
            >
              Moderare &rarr;
            </Link>
          </div>

          {disputes.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-xs text-ink-muted">
              Nicio dispută înregistrată pentru acest cont.
            </div>
          ) : (
            <div className="space-y-3">
              {disputes.map((d) => {
                const statusMeta =
                  DISPUTE_STATUS_META[d.status] ?? DISPUTE_STATUS_META.open;
                const openedByUser = d.opened_by === user.id;

                return (
                  <div
                    key={d.id}
                    className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/50 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-ink">
                          {d.booking_code || d.booking_id.slice(0, 8)}
                        </span>
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        <span className="text-[11px] font-medium text-ink-muted">
                          {openedByUser ? "Deschisă de cont" : "Împotriva contului"}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {formatDateRo(d.created_at)}
                      </span>
                    </div>

                    <div className="font-semibold text-ink">
                      Motiv: {DISPUTE_REASON_LABELS[d.reason] ?? d.reason}
                    </div>
                    <p className="text-ink-muted leading-relaxed">
                      {d.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] pt-1 border-t border-slate-200/70">
                      <span>
                        Revendicat:{" "}
                        <strong className="text-ink">
                          {formatRon(d.claimed_amount_ron)} RON
                        </strong>
                      </span>
                      {d.deposit_amount_ron !== undefined &&
                        d.deposit_amount_ron > 0 && (
                          <span>
                            Garanție:{" "}
                            <strong className="text-ink">
                              {formatRon(d.deposit_amount_ron)} RON
                            </strong>
                          </span>
                        )}
                      {d.resolved_amount_ron !== null &&
                        d.resolved_amount_ron !== undefined && (
                          <span className="text-ochre font-semibold">
                            Sumă reținută: {formatRon(d.resolved_amount_ron)} RON
                          </span>
                        )}
                    </div>

                    {d.resolution_notes && (
                      <div className="text-[11px] text-ink bg-white p-2.5 rounded-lg border border-slate-200/80">
                        <strong className="font-semibold">
                          Decizie Admin:
                        </strong>{" "}
                        {d.resolution_notes}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Card B: Recenzii (Primite & Scrise) */}
        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <MessageSquare
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Recenzii ({reviews.received.length + reviews.written.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Reputația primită și recenziile acordate altor membri
                </p>
              </div>
            </div>

            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1">
              <button
                type="button"
                onClick={() => setReviewsTab("received")}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  reviewsTab === "received"
                    ? "bg-white text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Primite ({reviews.received.length})
              </button>
              <button
                type="button"
                onClick={() => setReviewsTab("written")}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  reviewsTab === "written"
                    ? "bg-white text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Scrise ({reviews.written.length})
              </button>
            </div>
          </div>

          {activeReviews.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-xs text-ink-muted">
              {reviewsTab === "received"
                ? "Acest utilizator nu a primit încă nicio recenzie."
                : "Acest utilizator nu a scris încă nicio recenzie."}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="py-3 first:pt-0 last:pb-0 space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-0.5 text-amber-500 font-mono font-bold">
                        <Star
                          className="w-3.5 h-3.5 fill-amber-400 text-amber-500 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span className="text-ink">
                          {Number(rev.rating).toFixed(1)}
                        </span>
                      </span>
                      <span className="font-semibold text-ink">
                        {reviewsTab === "received"
                          ? rev.author?.display_name || "Utilizator RentA"
                          : `Către cont ${rev.target_user_id.slice(0, 8)}`}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-ink-muted">
                      {formatDateRo(rev.created_at)}
                    </span>
                  </div>
                  <p className="text-ink-muted leading-relaxed">
                    {rev.comment || "Fără comentariu text."}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
