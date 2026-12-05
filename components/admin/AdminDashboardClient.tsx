"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  BadgeCheck,
  Ban,
  Building2,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Info,
  LayoutDashboard,
  MapPin,
  Megaphone,
  Package,
  PauseCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Save,
  ScrollText,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Tags,
  Trash2,
  TrendingUp,
  User,
  Users,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import {
  adminBulkModerateListingsAction,
  adminDeleteCategoryAction,
  adminDeleteCityAction,
  adminDeleteListingAction,
  adminForceBookingStatusAction,
  adminModerateListingAction,
  adminResolveDisputeAction,
  adminSaveCategoryAction,
  adminSaveCityAction,
  adminSendSystemNotificationAction,
  adminSetListingFeaturedAction,
  adminSetUserRoleAction,
  adminUpdateInvoiceEFacturaAction,
  adminVerifyCompanyAction,
} from "@/app/actions/admin";
import { AdminSettingsTab } from "./AdminSettingsTab";
import { AdminMarketingTab } from "./AdminMarketingTab";
import { AdminUserBanPanel } from "./AdminUserBanPanel";
import { AdminListingEditModal } from "./AdminListingEditModal";
import {
  AVAILABLE_CATEGORY_ICON_KEYS,
  type CategoryIconKey,
} from "@/lib/constants/categories";
import { getCategoryIconComponent } from "@/lib/constants/category-icons";
import type {
  AdminBookingRow,
  AdminBreakdownItem,
  AdminDashboardData,
  AdminListingRow,
  AdminMarketingData,
  BookingStatus,
  DepositStatus,
  DisputeReason,
  DisputeStatus,
  EFacturaStatus,
  ListingReportStatus,
  ListingStatus,
  PaymentStatus,
  PlatformCategory,
  PlatformCity,
  UserRole,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA — Super-Admin Command Center (`/admin`) — Client Component
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Datele inițiale (`initialData`) sunt încărcate securizat pe server de
 *   `app/(dashboard)/admin/page.tsx` (echivalentul unui Model injectat într-un
 *   View în Spring MVC).
 * - Această componentă gestionează starea locală a UI-ului (tab activ, filtre
 *   de căutare, panou inline de notificare, busy state per acțiune) și invocă
 *   Server Actions protejate pe server (`app/actions/admin.ts`).
 * - Filtrarea tabelelor folosește `useMemo` (ca un cache în memorie recalculat
 *   doar când se schimbă lista sursă sau criteriul de căutare).
 * - După fiecare mutație reușită, apelăm `router.refresh()` pentru a sincroniza
 *   KPI-urile, tabelele și Jurnalul de Audit direct din PostgreSQL / Supabase.
 */
interface AdminDashboardClientProps {
  initialData: AdminDashboardData;
  marketingData: AdminMarketingData;
}

type AdminTab =
  | "overview"
  | "users"
  | "listings"
  | "bookings"
  | "moderation"
  | "taxonomy"
  | "audit"
  | "settings"
  | "marketing";

type UserFilterSegment =
  | "all"
  | "individual"
  | "company"
  | "admins"
  | "banned";
type ListingFilterStatus = "all" | ListingStatus;
type BookingFilterStatus = "all" | BookingStatus;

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

const REPORT_STATUS_META: Record<
  ListingReportStatus,
  { label: string; badgeClass: string }
> = {
  open: {
    label: "Deschis",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  dismissed: {
    label: "Respins",
    badgeClass: "bg-slate-100 text-ink-muted border-slate-200",
  },
  action_taken: {
    label: "Măsură aplicată",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
};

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
 * Generează și descarcă un fișier CSV compatibil Excel (UTF-8 cu BOM)
 * direct în browser, fără a solicita serverul.
 */
function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
) {
  const escapeCell = (
    value: string | number | boolean | null | undefined
  ): string => {
    const str = value === null || value === undefined ? "" : String(value);
    if (/[",\n\r;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvContent =
    "\uFEFF" +
    [
      headers.map(escapeCell).join(","),
      ...rows.map((row) => row.map(escapeCell).join(",")),
    ].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Convertește o denumire de categorie românească într-un slug URL sigur
 * (elimină diacriticele ă/â/î/ș/ț, convertește la lowercase și înlocuiește
 * spațiile/simbolurile cu cratimă). Analog unui helper static `StringUtils.slugify` în Java.
 */
function slugifyRo(input: string): string {
  return input
    .toLowerCase()
    .replace(/[ăâ]/g, "a")
    .replace(/î/g, "i")
    .replace(/[șş]/g, "s")
    .replace(/[țţ]/g, "t")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/**
 * Card reutilizabil pentru cele 3 diagrame de distribuție (CSS Progress Bars)
 * din tab-ul Overview.
 */
function BreakdownChartCard({
  title,
  subtitle,
  items,
  barColorClass,
}: {
  title: string;
  subtitle: string;
  items: AdminBreakdownItem[];
  barColorClass: string;
}) {
  const totalCount = items.reduce((acc, item) => acc + item.count, 0);

  return (
    <div className="min-w-0 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display font-bold text-sm text-ink">{title}</h3>
          <p className="text-xs text-ink-muted mt-0.5">{subtitle}</p>
        </div>
        <span className="font-mono text-[11px] font-semibold text-ink bg-slate-100 px-2 py-0.5 rounded-md shrink-0">
          Total: {totalCount}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-ink-muted border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
          Nu există încă date suficiente pentru această distribuție.
        </div>
      ) : (
        <div className="space-y-3">
          {items.slice(0, 8).map((item) => {
            const safePercent = Math.max(0, Math.min(100, item.percentage));
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-ink truncate">
                    {item.label}
                  </span>
                  <span className="font-mono text-[11px] text-ink-muted shrink-0">
                    <strong className="text-ink">{item.count}</strong> (
                    {safePercent.toFixed(0)}%)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
                    style={{ width: `${Math.max(safePercent, 2)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AdminDashboardClient({
  initialData,
  marketingData,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const [data, setData] = useState<AdminDashboardData>(initialData);
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Stări de filtrare per tab
  const [userSearch, setUserSearch] = useState("");
  const [userSegment, setUserSegment] = useState<UserFilterSegment>("all");
  // ID-ul utilizatorului pentru care este deschis inline panoul de suspendare/deblocare
  const [banTargetUserId, setBanTargetUserId] = useState<string | null>(null);

  const [listingSearch, setListingSearch] = useState("");
  const [listingStatusFilter, setListingStatusFilter] =
    useState<ListingFilterStatus>("all");
  const [listingCategoryFilter, setListingCategoryFilter] =
    useState<string>("all");
  const [listingCityFilter, setListingCityFilter] = useState<string>("all");
  const [listingFeaturedOnly, setListingFeaturedOnly] = useState(false);

  // Multi-select & Bulk Actions pe tab-ul Anunțuri (M18.5)
  const [selectedListingIds, setSelectedListingIds] = useState<string[]>([]);
  const [bulkNotes, setBulkNotes] = useState("");
  const [bulkNotifyOwners, setBulkNotifyOwners] = useState(true);

  // Modal de editare rapidă & mini-confirmare inline pentru ștergere anunț
  const [editingListing, setEditingListing] = useState<AdminListingRow | null>(
    null
  );
  const [deleteListingTargetId, setDeleteListingTargetId] = useState<
    string | null
  >(null);
  const [deleteListingReason, setDeleteListingReason] = useState("");

  const [bookingSearch, setBookingSearch] = useState("");
  const [bookingStatusFilter, setBookingStatusFilter] =
    useState<BookingFilterStatus>("all");

  // Stare pentru panoul inline de intervenție pe rezervare (motiv real + refund/eliberare garanție)
  const [bookingActionTarget, setBookingActionTarget] = useState<{
    booking: AdminBookingRow;
    targetStatus: "completed" | "cancelled";
  } | null>(null);
  const [bookingActionNotes, setBookingActionNotes] = useState("");
  const [bookingActionRefund, setBookingActionRefund] = useState(false);

  // Stare pentru soluționarea parțială a disputelor (`resolved_partial`)
  const [openPartialDisputeId, setOpenPartialDisputeId] = useState<
    string | null
  >(null);
  const [partialDisputeAmounts, setPartialDisputeAmounts] = useState<
    Record<string, string>
  >({});

  const [auditSearch, setAuditSearch] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState("all");
  const [auditTargetFilter, setAuditTargetFilter] = useState("all");

  // Stare pentru panoul inline de trimitere notificare oficială către un utilizator
  const [notifyTarget, setNotifyTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [notifyTitle, setNotifyTitle] = useState("");
  const [notifyBody, setNotifyBody] = useState("");
  const [notifyUrl, setNotifyUrl] = useState("");

  // Stări pentru gestionarea dinamică a Categoriilor (v1.5.0)
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null
  );
  const [catLabel, setCatLabel] = useState("");
  const [catSlug, setCatSlug] = useState("");
  const [catSlugManual, setCatSlugManual] = useState(false);
  const [catDescription, setCatDescription] = useState("");
  const [catSortOrder, setCatSortOrder] = useState("90");
  const [catCommissionRate, setCatCommissionRate] = useState("");
  const [catIconKey, setCatIconKey] = useState<CategoryIconKey>("package");
  const [catIsActive, setCatIsActive] = useState(true);
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<string | null>(
    null
  );

  // Stări pentru gestionarea dinamică a Orașelor (v1.5.0)
  const [editingCityId, setEditingCityId] = useState<string | null>(null);
  const [cityName, setCityName] = useState("");
  const [cityCounty, setCityCounty] = useState("");
  const [citySortOrder, setCitySortOrder] = useState("90");
  const [cityIsActive, setCityIsActive] = useState(true);
  const [confirmDeleteCityId, setConfirmDeleteCityId] = useState<string | null>(
    null
  );

  // Sincronizăm starea locală când Server Component-ul trimite date noi după `router.refresh()`
  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  // Curățăm automat selecția Bulk dacă un anunț a fost șters după refresh
  useEffect(() => {
    const validIds = new Set((initialData.allListings ?? []).map((l) => l.id));
    setSelectedListingIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [initialData.allListings]);

  const {
    kpis,
    users = [],
    allListings = [],
    allBookings = [],
    invoices = [],
    categoryBreakdown = [],
    cityBreakdown = [],
    bookingStatusBreakdown = [],
    disputes = [],
    reports = [],
    auditLogs = [],
    categories = [],
    cities = [],
    platformSettings,
    migrationMissing,
    taxonomyMigrationMissing,
    migration011Missing,
  } = data;

  const defaultCommissionPct =
    platformSettings?.default_commission_rate_pct ?? 10;

  const openModerationCount = kpis.openDisputes + kpis.openReports;

  const bannedUsersCount = useMemo(
    () => users.filter((u) => u.is_currently_banned).length,
    [users]
  );

  const categoryLabelBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.slug, cat.label);
    }
    return map;
  }, [categories]);

  // --- Liste filtrate cu `useMemo` ---
  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userSegment === "individual" && u.account_type !== "individual") {
        return false;
      }
      if (userSegment === "company" && u.account_type !== "company") {
        return false;
      }
      if (
        userSegment === "admins" &&
        u.role !== "admin" &&
        u.role !== "moderator"
      ) {
        return false;
      }
      if (userSegment === "banned" && !u.is_currently_banned) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        u.display_name,
        u.company_name ?? "",
        u.city,
        u.company_cui ?? "",
        u.phone ?? "",
        u.role,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [users, userSearch, userSegment]);

  const filteredListings = useMemo(() => {
    const q = listingSearch.trim().toLowerCase();
    return allListings.filter((item) => {
      if (
        listingStatusFilter !== "all" &&
        item.status !== listingStatusFilter
      ) {
        return false;
      }
      if (
        listingCategoryFilter !== "all" &&
        item.category !== listingCategoryFilter
      ) {
        return false;
      }
      if (listingCityFilter !== "all" && item.city !== listingCityFilter) {
        return false;
      }
      if (listingFeaturedOnly && !item.is_featured) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.title,
        item.catalog_code,
        item.city,
        item.category,
        categoryLabelBySlug.get(item.category) ?? "",
        item.owner_name,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [
    allListings,
    listingSearch,
    listingStatusFilter,
    listingCategoryFilter,
    listingCityFilter,
    listingFeaturedOnly,
    categoryLabelBySlug,
  ]);

  const allFilteredSelected =
    filteredListings.length > 0 &&
    filteredListings.every((item) => selectedListingIds.includes(item.id));

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return allBookings.filter((b) => {
      if (
        bookingStatusFilter !== "all" &&
        b.status !== bookingStatusFilter
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        b.booking_code,
        b.listing_title,
        b.listing_code,
        b.renter_name,
        b.owner_name,
        b.status,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allBookings, bookingSearch, bookingStatusFilter]);

  const auditActionOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const log of auditLogs) {
      if (log.action) unique.add(log.action);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [auditLogs]);

  const auditTargetOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const log of auditLogs) {
      if (log.target_type) unique.add(log.target_type);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActionFilter !== "all" && log.action !== auditActionFilter) {
        return false;
      }
      if (
        auditTargetFilter !== "all" &&
        log.target_type !== auditTargetFilter
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        log.action,
        log.target_type,
        log.target_id,
        log.admin_id,
        log.admin_name ?? "",
        JSON.stringify(log.details ?? {}),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [auditLogs, auditSearch, auditActionFilter, auditTargetFilter]);

  // --- Handler 1: Rezolvare Dispută (inclusiv reținere parțială garanție) ---
  async function handleResolveDispute(
    disputeId: string,
    resolution:
      | "resolved_owner"
      | "resolved_renter"
      | "resolved_partial"
      | "closed",
    capturedAmountRon?: number | null
  ) {
    if (resolution === "resolved_partial") {
      if (
        capturedAmountRon === null ||
        capturedAmountRon === undefined ||
        !Number.isFinite(capturedAmountRon) ||
        capturedAmountRon <= 0
      ) {
        setFeedback({
          type: "error",
          text: "Introdu o sumă validă (mai mare decât 0 RON) pentru reținerea parțială din garanție.",
        });
        return;
      }
    }

    setBusyKey(`dispute:${disputeId}:${resolution}`);
    setFeedback(null);
    try {
      const notes = disputeNotes[disputeId]?.trim() || undefined;
      const res = await adminResolveDisputeAction(
        disputeId,
        resolution,
        notes,
        resolution === "resolved_partial" ? capturedAmountRon : null
      );
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: res.message || "Disputa a fost actualizată cu succes.",
        });
        if (openPartialDisputeId === disputeId) {
          setOpenPartialDisputeId(null);
        }
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut actualiza disputa selectată.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la rezolvarea disputei.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler 2: Aprobare / Revocare KYB Firmă B2C ---
  async function handleVerifyCompany(userId: string, approve: boolean) {
    setBusyKey(`company:${userId}`);
    setFeedback(null);
    try {
      const res = await adminVerifyCompanyAction(userId, approve);
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            (approve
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
            "Nu am putut actualiza statusul KYB al firmei.",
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

  // --- Handler 3: Moderare Anunț (direct din tab Anunțuri sau din Rapoarte) ---
  async function handleModerateListing(
    listingId: string,
    newStatus: ListingStatus,
    reportId?: string,
    actionLabel = "moderate",
    notes?: string
  ) {
    setBusyKey(
      reportId
        ? `report:${reportId}:${actionLabel}`
        : `listing:${listingId}:${newStatus}`
    );
    setFeedback(null);
    try {
      const res = await adminModerateListingAction(
        listingId,
        newStatus,
        reportId,
        notes
      );
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: res.message || "Acțiunea de moderare a fost aplicată.",
        });
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut aplica acțiunea de moderare.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la moderarea anunțului.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler 3.B: Toggle 1-Click Promovat (Featured) pe un anunț ---
  async function handleToggleListingFeatured(item: AdminListingRow) {
    setBusyKey(`listing:${item.id}:featured`);
    setFeedback(null);
    try {
      const res = await adminSetListingFeaturedAction({
        listingId: item.id,
        isFeatured: !item.is_featured,
      });
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            (!item.is_featured
              ? `Anunțul ${item.catalog_code} a fost marcat ca Promovat.`
              : `Promovarea a fost eliminată de pe ${item.catalog_code}.`),
        });
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut actualiza statusul de promovare al anunțului.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la actualizarea promovării.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler 3.C: Moderare în masă (Bulk Actions) pentru anunțurile selectate ---
  function toggleListingSelection(listingId: string) {
    setSelectedListingIds((prev) =>
      prev.includes(listingId)
        ? prev.filter((id) => id !== listingId)
        : [...prev, listingId]
    );
  }

  function toggleSelectAllFilteredListings() {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredListings.map((l) => l.id));
      setSelectedListingIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedListingIds((prev) => {
        const merged = new Set(prev);
        for (const l of filteredListings) {
          merged.add(l.id);
        }
        return Array.from(merged);
      });
    }
  }

  async function handleBulkModerateListings(newStatus: ListingStatus) {
    if (selectedListingIds.length === 0) return;

    setBusyKey(`bulk:${newStatus}`);
    setFeedback(null);
    try {
      const res = await adminBulkModerateListingsAction({
        listingIds: selectedListingIds,
        newStatus,
        notes: bulkNotes.trim() || undefined,
        notifyOwners: bulkNotifyOwners,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            `Acțiunea în masă a fost aplicată pe ${selectedListingIds.length} anunțuri.`,
        });
        setSelectedListingIds([]);
        setBulkNotes("");
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut aplica acțiunea în masă asupra anunțurilor selectate.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la moderarea în masă.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler 3.D: Ștergere / Arhivare securizată anunț cu motiv ---
  async function handleDeleteListing(listingId: string) {
    setBusyKey(`listing:${listingId}:delete`);
    setFeedback(null);
    try {
      const res = await adminDeleteListingAction({
        listingId,
        reason: deleteListingReason.trim() || null,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: res.message || "Anunțul a fost procesat cu succes.",
        });
        setDeleteListingTargetId(null);
        setDeleteListingReason("");
        setSelectedListingIds((prev) => prev.filter((id) => id !== listingId));
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error || res.message || "Nu am putut șterge anunțul selectat.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la ștergerea anunțului.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler 4: Schimbare Rol Utilizator ---
  async function handleSetUserRole(targetUserId: string, newRole: UserRole) {
    setBusyKey(`role:${targetUserId}`);
    setFeedback(null);
    try {
      const res = await adminSetUserRoleAction(targetUserId, newRole);
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message || `Rolul utilizatorului a fost schimbat în ${newRole}.`,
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

  // --- Handler 5: Trimitere Notificare Oficială ---
  async function handleSendNotification(e: React.FormEvent) {
    e.preventDefault();
    if (!notifyTarget) return;

    const cleanTitle = notifyTitle.trim();
    const cleanBody = notifyBody.trim();
    const cleanUrl = notifyUrl.trim() || undefined;

    if (cleanTitle.length < 3 || cleanBody.length < 5) {
      setFeedback({
        type: "error",
        text: "Completează titlul (min. 3 caractere) și mesajul notificării (min. 5 caractere).",
      });
      return;
    }

    setBusyKey(`notify:${notifyTarget.id}`);
    setFeedback(null);
    try {
      const res = await adminSendSystemNotificationAction(
        notifyTarget.id,
        cleanTitle,
        cleanBody,
        cleanUrl
      );
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            `Notificarea oficială a fost trimisă către ${notifyTarget.name}.`,
        });
        setNotifyTarget(null);
        setNotifyTitle("");
        setNotifyBody("");
        setNotifyUrl("");
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut trimite notificarea oficială.",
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

  // --- Handler 6: Intervenție Admin Status Rezervare (motiv real + refund/garanție) ---
  function openBookingIntervention(
    booking: AdminBookingRow,
    targetStatus: "completed" | "cancelled"
  ) {
    setBookingActionTarget({ booking, targetStatus });
    setBookingActionNotes("");
    const hasEscrowOrDeposit =
      booking.payment_status === "paid" ||
      booking.payment_status === "authorized" ||
      booking.deposit_status === "held";
    setBookingActionRefund(targetStatus === "cancelled" && hasEscrowOrDeposit);
  }

  async function handleForceBookingStatus(e: React.FormEvent) {
    e.preventDefault();
    if (!bookingActionTarget) return;

    const { booking, targetStatus } = bookingActionTarget;
    const cleanNotes = bookingActionNotes.trim();
    if (cleanNotes.length < 3) {
      setFeedback({
        type: "error",
        text: "Te rugăm să introduci un motiv clar (min. 3 caractere) pentru jurnalul de audit.",
      });
      return;
    }

    setBusyKey(`booking:${booking.id}:${targetStatus}`);
    setFeedback(null);
    try {
      const res = await adminForceBookingStatusAction(
        booking.id,
        targetStatus,
        cleanNotes,
        bookingActionRefund
      );
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: res.message || "Statusul rezervării a fost actualizat.",
        });
        setBookingActionTarget(null);
        setBookingActionNotes("");
        setBookingActionRefund(false);
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut actualiza statusul rezervării.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la actualizarea rezervării.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler 6b: Actualizare status RO e-Factura ---
  async function handleUpdateInvoiceEFactura(
    invoiceId: string,
    efacturaStatus: EFacturaStatus
  ) {
    setBusyKey(`efactura:${invoiceId}`);
    setFeedback(null);
    try {
      const res = await adminUpdateInvoiceEFacturaAction({
        invoiceId,
        efacturaStatus,
      });
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            "Statusul RO e-Factura al facturii a fost actualizat.",
        });
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut actualiza statusul RO e-Factura.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la actualizarea statusului RO e-Factura.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handlere Taxonomie Dinamică (v1.5.0 & Faza 18): Categorii & Orașe ---
  function resetCategoryForm() {
    setEditingCategoryId(null);
    setCatLabel("");
    setCatSlug("");
    setCatSlugManual(false);
    setCatDescription("");
    setCatSortOrder("90");
    setCatCommissionRate("");
    setCatIconKey("package");
    setCatIsActive(true);
  }

  function startEditCategory(cat: PlatformCategory) {
    setEditingCategoryId(cat.id);
    setCatLabel(cat.label);
    setCatSlug(cat.slug);
    setCatSlugManual(true);
    setCatDescription(cat.description ?? "");
    setCatSortOrder(String(cat.sort_order ?? 90));
    setCatCommissionRate(
      cat.commission_rate_pct !== null && cat.commission_rate_pct !== undefined
        ? String(cat.commission_rate_pct)
        : ""
    );
    const validIcon = AVAILABLE_CATEGORY_ICON_KEYS.some(
      (item) => item.key === cat.icon_key
    )
      ? (cat.icon_key as CategoryIconKey)
      : "package";
    setCatIconKey(validIcon);
    setCatIsActive(Boolean(cat.is_active));
    setConfirmDeleteCatId(null);
  }

  async function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    const cleanLabel = catLabel.trim();
    const cleanSlug = (catSlug.trim() || slugifyRo(cleanLabel)).toLowerCase();

    if (cleanLabel.length < 2) {
      setFeedback({
        type: "error",
        text: "Denumirea categoriei trebuie să aibă cel puțin 2 caractere.",
      });
      return;
    }

    if (cleanSlug.length < 2) {
      setFeedback({
        type: "error",
        text: "Slug-ul URL al categoriei trebuie să aibă cel puțin 2 caractere.",
      });
      return;
    }

    let parsedCommission: number | null = null;
    const rawCommission = catCommissionRate.trim();
    if (rawCommission !== "") {
      const numVal = Number(rawCommission);
      if (!Number.isFinite(numVal) || numVal < 0 || numVal > 50) {
        setFeedback({
          type: "error",
          text: "Comisionul categoriei trebuie să fie între 0% și 50% (sau lăsat gol pentru implicit).",
        });
        return;
      }
      parsedCommission = numVal;
    }

    setBusyKey(editingCategoryId ? `cat:save:${editingCategoryId}` : "cat:create");
    setFeedback(null);
    try {
      const parsedOrder = Number.parseInt(catSortOrder, 10);
      const res = await adminSaveCategoryAction({
        id: editingCategoryId,
        slug: cleanSlug,
        label: cleanLabel,
        description: catDescription.trim(),
        icon_key: catIconKey,
        sort_order: Number.isFinite(parsedOrder) ? parsedOrder : 90,
        is_active: catIsActive,
        commission_rate_pct: parsedCommission,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            (editingCategoryId
              ? "Categoria a fost actualizată."
              : "Categoria a fost adăugată."),
        });
        resetCategoryForm();
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut salva categoria selectată.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la salvarea categoriei.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleCategoryActive(cat: PlatformCategory) {
    setBusyKey(`cat:toggle:${cat.id}`);
    setFeedback(null);
    try {
      const res = await adminSaveCategoryAction({
        id: cat.id,
        slug: cat.slug,
        label: cat.label,
        description: cat.description,
        icon_key: cat.icon_key,
        sort_order: cat.sort_order,
        is_active: !cat.is_active,
        commission_rate_pct: cat.commission_rate_pct,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: !cat.is_active
            ? `Categoria „${cat.label}” a fost activată în dropdown-uri.`
            : `Categoria „${cat.label}” a fost ascunsă din dropdown-uri.`,
        });
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut actualiza vizibilitatea categoriei.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la schimbarea statusului categoriei.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteCategory(categoryId: string) {
    setBusyKey(`cat:delete:${categoryId}`);
    setFeedback(null);
    try {
      const res = await adminDeleteCategoryAction(categoryId);
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: res.message || "Categoria a fost procesată.",
        });
        setConfirmDeleteCatId(null);
        if (editingCategoryId === categoryId) {
          resetCategoryForm();
        }
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text: res.error || res.message || "Nu am putut șterge categoria.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la ștergerea categoriei.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  function resetCityForm() {
    setEditingCityId(null);
    setCityName("");
    setCityCounty("");
    setCitySortOrder("90");
    setCityIsActive(true);
  }

  function startEditCity(city: PlatformCity) {
    setEditingCityId(city.id);
    setCityName(city.name);
    setCityCounty(city.county ?? "");
    setCitySortOrder(String(city.sort_order ?? 90));
    setCityIsActive(Boolean(city.is_active));
    setConfirmDeleteCityId(null);
  }

  async function handleSaveCity(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = cityName.trim();
    if (cleanName.length < 2) {
      setFeedback({
        type: "error",
        text: "Numele orașului trebuie să aibă cel puțin 2 caractere.",
      });
      return;
    }

    setBusyKey(editingCityId ? `city:save:${editingCityId}` : "city:create");
    setFeedback(null);
    try {
      const parsedOrder = Number.parseInt(citySortOrder, 10);
      const res = await adminSaveCityAction({
        id: editingCityId,
        name: cleanName,
        county: cityCounty.trim() || null,
        sort_order: Number.isFinite(parsedOrder) ? parsedOrder : 90,
        is_active: cityIsActive,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            (editingCityId
              ? "Orașul a fost actualizat."
              : "Orașul a fost adăugat."),
        });
        resetCityForm();
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text: res.error || res.message || "Nu am putut salva orașul.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la salvarea orașului.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleCityActive(city: PlatformCity) {
    setBusyKey(`city:toggle:${city.id}`);
    setFeedback(null);
    try {
      const res = await adminSaveCityAction({
        id: city.id,
        name: city.name,
        county: city.county,
        sort_order: city.sort_order,
        is_active: !city.is_active,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: !city.is_active
            ? `Orașul „${city.name}” a fost activat în dropdown-uri.`
            : `Orașul „${city.name}” a fost ascuns din dropdown-uri.`,
        });
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut actualiza vizibilitatea orașului.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la schimbarea statusului orașului.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteCity(cityId: string) {
    setBusyKey(`city:delete:${cityId}`);
    setFeedback(null);
    try {
      const res = await adminDeleteCityAction(cityId);
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: res.message || "Orașul a fost procesat.",
        });
        setConfirmDeleteCityId(null);
        if (editingCityId === cityId) {
          resetCityForm();
        }
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text: res.error || res.message || "Nu am putut șterge orașul.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la ștergerea orașului.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Export CSV Helpers ---
  function handleExportUsersCsv() {
    exportRowsToCsv(
      `renta-utilizatori-${todayStamp()}.csv`,
      [
        "ID",
        "Nume Afisat",
        "Firma",
        "CUI",
        "Tip Cont",
        "Rol",
        "Oras",
        "Telefon Verificat",
        "KYB Verificat",
        "Suspendat",
        "Anunturi",
        "Rating Mediu",
        "Nr Recenzii",
        "Data Inregistrare",
      ],
      filteredUsers.map((u) => [
        u.id,
        u.display_name,
        u.company_name ?? "",
        u.company_cui ?? "",
        u.account_type === "company" ? "Business" : "Personal",
        u.role,
        u.city,
        u.phone_verified ? "Da" : "Nu",
        u.kyb_verified ? "Da" : "Nu",
        u.is_currently_banned ? "Da" : "Nu",
        u.listings_count,
        u.rating_avg !== null ? u.rating_avg.toFixed(2) : "",
        u.rating_count,
        formatDateTimeRo(u.created_at),
      ])
    );
  }

  function handleExportListingsCsv() {
    exportRowsToCsv(
      `renta-anunturi-${todayStamp()}.csv`,
      [
        "Cod Catalog",
        "Titlu",
        "Categorie",
        "Oras",
        "Proprietar",
        "Tip Proprietar",
        "Pret/Zi (RON)",
        "Garantie (RON)",
        "Status",
        "Rating",
        "Creat La",
      ],
      filteredListings.map((l) => [
        l.catalog_code,
        l.title,
        l.category,
        l.city,
        l.owner_name,
        l.owner_type === "company" ? "Business" : "Personal",
        l.price_per_day,
        l.deposit_ron,
        LISTING_STATUS_META[l.status]?.label ?? l.status,
        l.rating_avg !== null ? l.rating_avg.toFixed(2) : "",
        formatDateTimeRo(l.created_at),
      ])
    );
  }

  function handleExportBookingsCsv() {
    exportRowsToCsv(
      `renta-tranzactii-${todayStamp()}.csv`,
      [
        "Cod Rezervare",
        "Cod Obiect",
        "Obiect",
        "Chirias",
        "Ofertant",
        "Data Start",
        "Data Final",
        "Zile",
        "Total (RON)",
        "Comision (RON)",
        "Rata Comision (%)",
        "Status Rezervare",
        "Status Plata",
        "Status Garantie",
        "Creat La",
      ],
      filteredBookings.map((b) => [
        b.booking_code,
        b.listing_code,
        b.listing_title,
        b.renter_name,
        b.owner_name,
        b.start_date,
        b.end_date,
        b.total_days,
        b.total_price_ron,
        b.platform_fee_ron,
        b.commission_rate_pct ?? defaultCommissionPct,
        BOOKING_STATUS_META[b.status]?.label ?? b.status,
        b.payment_status
          ? PAYMENT_STATUS_META[b.payment_status]?.label ?? b.payment_status
          : "Neplătită",
        b.deposit_status
          ? DEPOSIT_STATUS_LABELS[b.deposit_status] ?? b.deposit_status
          : "—",
        formatDateTimeRo(b.created_at),
      ])
    );
  }

  function handleExportInvoicesCsv() {
    exportRowsToCsv(
      `renta-facturi-${todayStamp()}.csv`,
      [
        "Nr. Factura",
        "Client",
        "CUI Client",
        "Subtotal (RON)",
        "Cota TVA (%)",
        "TVA (RON)",
        "Total (RON)",
        "Moneda",
        "Status RO e-Factura",
        "Emisa La",
      ],
      invoices.map((inv) => [
        inv.invoice_number,
        inv.client_name,
        inv.client_cui || "Persoana Fizica",
        inv.subtotal_ron,
        inv.vat_rate,
        inv.vat_amount_ron,
        inv.total_ron,
        inv.currency,
        EFACTURA_STATUS_META[inv.efactura_status]?.label ?? inv.efactura_status,
        formatDateTimeRo(inv.issued_at),
      ])
    );
  }

  function handleExportAuditCsv() {
    exportRowsToCsv(
      `renta-audit-log-${todayStamp()}.csv`,
      [
        "Data & Ora",
        "Administrator",
        "Admin ID",
        "Actiune",
        "Tip Tinta",
        "ID Tinta",
        "Detalii",
      ],
      filteredAuditLogs.map((log) => [
        formatDateTimeRo(log.created_at),
        log.admin_name || `Admin ${log.admin_id.slice(0, 8)}`,
        log.admin_id,
        log.action,
        log.target_type,
        log.target_id,
        log.details && Object.keys(log.details).length > 0
          ? JSON.stringify(log.details)
          : "",
      ])
    );
  }

  const tabs: {
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    badgeAlert?: boolean;
  }[] = [
    {
      id: "overview",
      label: "Overview & Metrici",
      icon: LayoutDashboard,
    },
    {
      id: "users",
      label: `Utilizatori (${users.length})`,
      icon: Users,
    },
    {
      id: "listings",
      label: `Anunțuri (${allListings.length})`,
      icon: Package,
    },
    {
      id: "bookings",
      label: `Rezervări & Facturi (${allBookings.length})`,
      icon: CalendarCheck,
    },
    {
      id: "moderation",
      label: `Dispute & Rapoarte (${openModerationCount})`,
      icon: ShieldAlert,
      badge: openModerationCount > 0 ? openModerationCount : undefined,
      badgeAlert: openModerationCount > 0,
    },
    {
      id: "taxonomy",
      label: `Categorii & Orașe (${categories.length + cities.length})`,
      icon: Tags,
    },
    {
      id: "audit",
      label: `Audit Log (${auditLogs.length})`,
      icon: ScrollText,
    },
    {
      id: "settings",
      label: "Setări Platformă",
      icon: Settings,
    },
    {
      id: "marketing",
      label: "Marketing",
      icon: Megaphone,
    },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6 overflow-x-clip">
      {/* Antet Super-Admin Command Center */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-ochre-light text-ochre font-semibold text-xs">
              <ShieldCheck
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Super-Admin Command Center</span>
            </span>
            <span className="font-mono text-xs text-ink-muted bg-slate-100 px-2.5 py-1 rounded-lg">
              #ADMIN-OPS
            </span>
            {openModerationCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab("moderation")}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 font-semibold text-xs hover:bg-rose-100 transition-colors"
              >
                <ShieldAlert
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>{openModerationCount} alerte active</span>
              </button>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
            Centru de Comandă Operațională RentA
          </h1>
          <p className="text-sm text-ink-muted">
            Control complet asupra utilizatorilor, catalogului, fluxului
            financiar Escrow, facturării SRL și moderării platformei.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors"
          >
            <RefreshCw
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Reîmprospătează</span>
          </button>
          <Link
            href="/catalog"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-ochre-light text-xs font-semibold text-ink hover:text-ochre transition-colors"
          >
            <span>Catalog Public</span>
            <ExternalLink
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>

      {/* Avertisment dacă migrația 008 nu a fost rulată încă în Supabase */}
      {migrationMissing && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-amber-900 font-display font-bold text-sm">
            <AlertTriangle
              className="w-4 h-4 shrink-0 text-amber-700"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>
              Migrația SQL pentru Panoul Admin lipsește din baza de date
            </span>
          </div>
          <p className="text-xs text-amber-900/90 leading-relaxed">
            Tabelele{" "}
            <code className="font-mono font-semibold">admin_audit_logs</code>{" "}
            și/sau{" "}
            <code className="font-mono font-semibold">listing_reports</code> nu
            au fost detectate în Supabase. Rulează fișierul de migrație de mai
            jos în <strong>Supabase SQL Editor</strong>, apoi reîncarcă pagina:
          </p>
          <div className="bg-white/90 border border-amber-200 rounded-xl px-4 py-2.5 font-mono text-xs text-ink select-all break-all">
            supabase/migrations/008_admin_panel_and_audit.sql
          </div>
        </div>
      )}

      {/* Banner discret dacă Migrația 011 (Faza 18 — Super-Admin Control) lipsește */}
      {migration011Missing && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center gap-2 text-amber-900 font-display font-bold text-sm">
            <Info
              className="w-4 h-4 shrink-0 text-amber-700"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>
              Funcțiile avansate Super-Admin (Faza 18) rulează în mod de
              compatibilitate
            </span>
          </div>
          <p className="text-xs text-amber-900/90 leading-relaxed">
            Pentru a activa setările globale ale platformei, comisionul variabil
            per categorie, rambursările automate, reținerea parțială a garanției
            și statusul RO e-Factura, rulează{" "}
            <code className="font-mono font-semibold bg-white/80 px-1.5 py-0.5 rounded border border-amber-200 break-all">
              supabase/migrations/011_admin_full_control.sql
            </code>{" "}
            în <strong>Supabase SQL Editor</strong>. Celelalte funcții rămân
            disponibile.
          </p>
        </div>
      )}

      {/* Banner feedback acțiuni */}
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

      {/* Container Principal cu 8 Tab-uri */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
        {/* Bara de navigare Tab-uri — scroll orizontal curat pe mobil, wrap pe desktop */}
        <div
          role="tablist"
          aria-label="Secțiuni Command Center RentA"
          className="flex items-center gap-1.5 overflow-x-auto md:flex-wrap no-scrollbar p-3 border-b border-slate-200 bg-slate-50/70"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 whitespace-nowrap min-h-[40px] md:min-h-0 ${
                  isActive
                    ? "bg-ochre text-white shadow-xs"
                    : "bg-white text-ink-muted hover:text-ink hover:bg-slate-100 border border-slate-200/80"
                }`}
              >
                <Icon
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                {tab.badgeAlert && !isActive && (
                  <span className="inline-block w-2 h-2 rounded-full bg-rose-500" />
                )}
              </button>
            );
          })}
        </div>

        {/* Conținut Tab Activ */}
        <div className="p-4 sm:p-6">
          {/* ==============================================================
              TAB 1: OVERVIEW & METRICI (IMPLICIT)
              ============================================================== */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {/* 8 Carduri KPI (2 coloane compacte pe mobil, 4 coloane pe desktop lg) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {/* KPI 1: GMV Total & Comisioane (variabil) */}
                <div className="min-w-0 bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted truncate">
                      GMV Total
                    </span>
                    <span className="p-1.5 rounded-lg bg-ochre-light text-ochre shrink-0">
                      <TrendingUp
                        className="w-4 h-4"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div className="font-display text-xl sm:text-2xl font-extrabold text-ink break-words">
                    {formatRon(kpis.totalGmvRon)}{" "}
                    <span className="text-xs sm:text-sm font-semibold text-ink-muted">
                      RON
                    </span>
                  </div>
                  <div className="text-xs text-ink-muted flex flex-wrap items-center justify-between gap-1 pt-2 border-t border-slate-100">
                    <span>
                      Comisioane RentA (variabil &middot; implicit{" "}
                      {defaultCommissionPct}%)
                    </span>
                    <strong className="font-mono text-ochre font-semibold">
                      {formatRon(kpis.totalCommissionRon)} RON
                    </strong>
                  </div>
                </div>

                {/* KPI 2: Fonduri în Escrow + Valoare Medie (AOV) */}
                <div className="min-w-0 bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted truncate">
                      Fonduri în Escrow
                    </span>
                    <span className="p-1.5 rounded-lg bg-sky-50 text-sky-700 shrink-0">
                      <Wallet
                        className="w-4 h-4"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div className="font-display text-xl sm:text-2xl font-extrabold text-ink break-words">
                    {formatRon(kpis.escrowHeldRon)}{" "}
                    <span className="text-xs sm:text-sm font-semibold text-ink-muted">
                      RON
                    </span>
                  </div>
                  <div className="text-xs text-ink-muted flex flex-wrap items-center justify-between gap-1 pt-2 border-t border-slate-100">
                    <span>Valoare Medie (AOV)</span>
                    <strong className="font-mono text-ink font-semibold">
                      {formatRon(kpis.averageBookingValueRon)} RON
                    </strong>
                  </div>
                </div>

                {/* KPI 3: Utilizatori (Personal vs Business + Verificări) */}
                <div className="min-w-0 bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted truncate">
                      Utilizatori
                    </span>
                    <span className="p-1.5 rounded-lg bg-slate-100 text-ink shrink-0">
                      <Users
                        className="w-4 h-4"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                    <div className="font-display text-xl sm:text-2xl font-extrabold text-ink">
                      {kpis.totalUsers}
                    </div>
                    <div className="font-mono text-[11px] text-ink-muted">
                      {kpis.personalUsers} Pers. / {kpis.businessUsers} Bus.
                    </div>
                  </div>
                  <div className="text-xs text-ink-muted flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                    <span className="inline-flex items-center gap-1">
                      <Phone
                        className="w-3 h-3 text-emerald-600 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Tel: {kpis.verifiedPhones}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <BadgeCheck
                        className="w-3 h-3 text-ochre shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>KYB: {kpis.verifiedBusinesses}</span>
                    </span>
                  </div>
                </div>

                {/* KPI 4: Anunțuri (Active / Pe pauză / Arhivate) */}
                <div className="min-w-0 bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted truncate">
                      Anunțuri Catalog
                    </span>
                    <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 shrink-0">
                      <Package
                        className="w-4 h-4"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div className="font-display text-xl sm:text-2xl font-extrabold text-ink">
                    {kpis.totalListings}
                  </div>
                  <div className="text-[11px] font-mono text-ink-muted flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-2 border-t border-slate-100">
                    <span className="text-emerald-700 font-semibold">
                      Active: {kpis.activeListings}
                    </span>
                    <span className="text-amber-700">
                      Pauză: {kpis.pausedListings}
                    </span>
                    <span>Arh.: {kpis.archivedListings}</span>
                  </div>
                </div>

                {/* KPI 5: Rezervări (Finalizate / Active / Conversie %) */}
                <div className="min-w-0 bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted truncate">
                      Rezervări
                    </span>
                    <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 shrink-0">
                      <CalendarCheck
                        className="w-4 h-4"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                    <div className="font-display text-xl sm:text-2xl font-extrabold text-ink">
                      {kpis.totalBookings}
                    </div>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-semibold">
                      Conv. {kpis.conversionRatePercent}%
                    </span>
                  </div>
                  <div className="text-xs text-ink-muted flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                    <span>
                      Finalizate:{" "}
                      <strong className="font-mono text-ink">
                        {kpis.completedBookings}
                      </strong>
                    </span>
                    <span>
                      Active:{" "}
                      <strong className="font-mono text-ink">
                        {kpis.activeBookings}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* KPI 6: Facturi SRL Emise */}
                <div className="min-w-0 bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted truncate">
                      Facturi SRL Emise
                    </span>
                    <span className="p-1.5 rounded-lg bg-slate-100 text-ink shrink-0">
                      <FileText
                        className="w-4 h-4"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div className="font-display text-xl sm:text-2xl font-extrabold text-ink">
                    {kpis.totalInvoices}
                  </div>
                  <div className="text-xs flex flex-wrap items-center justify-between gap-1 pt-2 border-t border-slate-100">
                    <span className="text-ink-muted">Evidență RO e-Factura</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("bookings")}
                      className="inline-flex items-center gap-1 font-semibold text-ochre hover:underline"
                    >
                      <span>Vezi facturi</span>
                      <ArrowRight
                        className="w-3 h-3 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                {/* KPI 7: Rating Mediu Platformă */}
                <div className="min-w-0 bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted truncate">
                      Rating Mediu Platformă
                    </span>
                    <span className="p-1.5 rounded-lg bg-amber-50 text-amber-500 shrink-0">
                      <Star
                        className="w-4 h-4 fill-amber-400 text-amber-500"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-display text-xl sm:text-2xl font-extrabold text-ink">
                      {kpis.avgPlatformRating !== null
                        ? kpis.avgPlatformRating.toFixed(2)
                        : "—"}
                    </span>
                    <span className="text-xs font-mono text-ink-muted">
                      / 5.00
                    </span>
                  </div>
                  <div className="text-xs text-ink-muted flex flex-wrap items-center justify-between gap-1 pt-2 border-t border-slate-100">
                    <span>Calitate recenzii</span>
                    <span className="font-mono text-[11px] font-semibold text-amber-700">
                      {kpis.avgPlatformRating !== null
                        ? "Activ"
                        : "Fără recenzii"}
                    </span>
                  </div>
                </div>

                {/* KPI 8: Alertă Operațională */}
                <div
                  className={`min-w-0 border rounded-2xl p-3.5 sm:p-5 shadow-sm space-y-2.5 ${
                    openModerationCount > 0
                      ? "bg-rose-50/40 border-rose-200"
                      : "bg-white border-slate-200/90"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted truncate">
                      Alertă Operațională
                    </span>
                    <span
                      className={`p-1.5 rounded-lg shrink-0 ${
                        openModerationCount > 0
                          ? "bg-rose-100 text-rose-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      <ShieldAlert
                        className="w-4 h-4"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                    <div className="font-display text-xl sm:text-2xl font-extrabold text-ink">
                      {openModerationCount}
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("moderation")}
                      className={`font-mono text-[11px] px-2 py-0.5 rounded-md font-semibold ${
                        openModerationCount > 0
                          ? "bg-rose-100 text-rose-700 hover:bg-rose-200"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {openModerationCount > 0 ? "MODERARE" : "CURAT"}
                    </button>
                  </div>
                  <div className="text-xs text-ink-muted flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-200/60">
                    <span>
                      Dispute:{" "}
                      <strong className="font-mono text-ink">
                        {kpis.openDisputes}
                      </strong>
                    </span>
                    <span>
                      Rapoarte:{" "}
                      <strong className="font-mono text-ink">
                        {kpis.openReports}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* 3 Diagrame Vizuale Curate (CSS Progress Bars) */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <BreakdownChartCard
                  title="Distribuție pe Categorii"
                  subtitle="Ponderea anunțurilor active și arhivate per categorie"
                  items={categoryBreakdown}
                  barColorClass="bg-ochre"
                />
                <BreakdownChartCard
                  title="Distribuție pe Orașe"
                  subtitle="Acoperirea geografică a catalogului RentA"
                  items={cityBreakdown}
                  barColorClass="bg-sky-600"
                />
                <BreakdownChartCard
                  title="Status Rezervări"
                  subtitle="Conversia fluxului de închiriere pe stări"
                  items={bookingStatusBreakdown}
                  barColorClass="bg-indigo-600"
                />
              </div>
            </div>
          )}

          {/* ==============================================================
              TAB 2: UTILIZATORI (Căutare, Filtre, Roluri, KYB, Notifică, CSV)
              ============================================================== */}
          {activeTab === "users" && (
            <div className="space-y-4">
              {/* Bară controale & filtrare */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                  <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-sm">
                    <Search
                      className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Caută după nume, firmă, CUI sau oraș..."
                      className="catalog-input pl-9 text-base sm:text-xs py-2"
                    />
                  </div>

                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1 max-w-full overflow-x-auto no-scrollbar">
                    {(
                      [
                        { id: "all", label: "Toți" },
                        { id: "individual", label: "Personal" },
                        { id: "company", label: "Business" },
                        { id: "admins", label: "Admini" },
                        {
                          id: "banned",
                          label:
                            bannedUsersCount > 0
                              ? `Suspendați (${bannedUsersCount})`
                              : "Suspendați",
                        },
                      ] as const
                    ).map((seg) => (
                      <button
                        key={seg.id}
                        type="button"
                        onClick={() => setUserSegment(seg.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors shrink-0 whitespace-nowrap ${
                          userSegment === seg.id
                            ? seg.id === "banned"
                              ? "bg-rose-600 text-white shadow-xs"
                              : "bg-white text-ink shadow-xs"
                            : seg.id === "banned" && bannedUsersCount > 0
                              ? "text-rose-700 hover:bg-rose-50"
                              : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {seg.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleExportUsersCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors shrink-0"
                >
                  <Download
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Export CSV Utilizatori</span>
                </button>
              </div>

              {/* Panou inline pentru trimitere notificare oficială */}
              {notifyTarget && (
                <form
                  onSubmit={handleSendNotification}
                  className="p-4 rounded-xl border border-ochre/30 bg-ochre-light/40 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-ink">
                      <Send
                        className="w-4 h-4 text-ochre shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>
                        Trimite notificare oficială către{" "}
                        <span className="text-ochre">{notifyTarget.name}</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNotifyTarget(null)}
                      className="text-ink-muted hover:text-ink p-1 rounded-lg"
                      aria-label="Închide formular notificare"
                    >
                      <X
                        className="w-4 h-4"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={notifyTitle}
                      onChange={(e) => setNotifyTitle(e.target.value)}
                      placeholder="Titlu notificare (ex: Verificare cont finalizată)"
                      required
                      maxLength={120}
                      className="catalog-input text-base sm:text-xs py-2"
                    />
                    <input
                      type="text"
                      value={notifyUrl}
                      onChange={(e) => setNotifyUrl(e.target.value)}
                      placeholder="Link acțiune opțional (ex: /profil)"
                      maxLength={200}
                      className="catalog-input text-base sm:text-xs py-2"
                    />
                  </div>

                  <textarea
                    value={notifyBody}
                    onChange={(e) => setNotifyBody(e.target.value)}
                    placeholder="Mesajul complet pe care îl va primi utilizatorul în centrul de notificări..."
                    required
                    rows={2}
                    maxLength={600}
                    className="catalog-input text-base sm:text-xs py-2"
                  />

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setNotifyTarget(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-ink hover:bg-slate-50"
                    >
                      Anulează
                    </button>
                    <button
                      type="submit"
                      disabled={busyKey === `notify:${notifyTarget.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <Send
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>
                        {busyKey === `notify:${notifyTarget.id}`
                          ? "Se trimite..."
                          : "Trimite Notificare"}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {/* Tabel Utilizatori */}
              {filteredUsers.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-sm text-ink-muted">
                  Niciun utilizator nu corespunde filtrelor selectate.
                </div>
              ) : (
                <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                  <div className="inline-block min-w-full align-middle rounded-xl border border-slate-200/90 overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-ink-muted font-mono uppercase text-[11px]">
                        <th className="py-3 px-3.5">Utilizator &amp; Tip</th>
                        <th className="py-3 px-3">Oraș</th>
                        <th className="py-3 px-3">Verificări</th>
                        <th className="py-3 px-3 text-center">Anunțuri</th>
                        <th className="py-3 px-3">Rating</th>
                        <th className="py-3 px-3">Rol Sistem</th>
                        <th className="py-3 px-3.5 text-right">Acțiuni</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredUsers.map((u) => {
                        const isSelf = u.id === data.currentUserId;
                        const isBusiness = u.account_type === "company";
                        const isRoleBusy = busyKey === `role:${u.id}`;
                        const isKybBusy = busyKey === `company:${u.id}`;
                        const canManageBan = !isSelf && u.role !== "admin";
                        const isBanOpen = banTargetUserId === u.id;
                        const banTooltip = u.is_currently_banned
                          ? [
                              u.banned_reason
                                ? `Motiv: ${u.banned_reason}`
                                : "Cont suspendat",
                              u.banned_until
                                ? `Expiră: ${formatDateTimeRo(u.banned_until)}`
                                : "Suspendare permanentă",
                            ].join(" • ")
                          : undefined;

                        return (
                          <Fragment key={u.id}>
                            <tr
                              className={`hover:bg-slate-50/70 ${
                                u.is_currently_banned ? "bg-rose-50/25" : ""
                              }`}
                            >
                              <td className="py-3 px-3.5">
                                <div className="flex items-start gap-2.5">
                                  <span
                                    className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                                      u.is_currently_banned
                                        ? "bg-rose-100 text-rose-700"
                                        : isBusiness
                                          ? "bg-ochre-light text-ochre"
                                          : "bg-slate-100 text-ink-muted"
                                    }`}
                                  >
                                    {isBusiness ? (
                                      <Building2
                                        className="w-3.5 h-3.5"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <User
                                        className="w-3.5 h-3.5"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                                      <span className="truncate max-w-[200px]">
                                        {u.company_name || u.display_name}
                                      </span>
                                      {isSelf && (
                                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-ochre-light text-ochre">
                                          TU
                                        </span>
                                      )}
                                      {u.is_currently_banned && (
                                        <span
                                          title={banTooltip}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold"
                                        >
                                          <Ban
                                            className="w-2.5 h-2.5 shrink-0"
                                            strokeWidth={1.8}
                                            aria-hidden="true"
                                          />
                                          <span>Suspendat</span>
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted mt-0.5">
                                      <span>
                                        {isBusiness ? "Business" : "Personal"}
                                      </span>
                                      {u.company_cui && (
                                        <span className="font-mono text-[10px] bg-slate-100 text-ink px-1.5 py-0.5 rounded">
                                          CUI: {u.company_cui}
                                        </span>
                                      )}
                                      {u.is_currently_banned &&
                                        u.banned_until && (
                                          <span className="font-mono text-[10px] text-rose-700">
                                            până la{" "}
                                            {formatDateRo(u.banned_until)}
                                          </span>
                                        )}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap text-ink-muted">
                                <span className="inline-flex items-center gap-1">
                                  <MapPin
                                    className="w-3.5 h-3.5 shrink-0"
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                  />
                                  <span>{u.city || "—"}</span>
                                </span>
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                                      u.phone_verified
                                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                        : "bg-slate-50 border-slate-200 text-ink-muted"
                                    }`}
                                  >
                                    <Phone
                                      className="w-3 h-3 shrink-0"
                                      strokeWidth={1.8}
                                      aria-hidden="true"
                                    />
                                    <span>
                                      {u.phone_verified ? "Tel OK" : "Fără tel"}
                                    </span>
                                  </span>

                                  {isBusiness && (
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                                        u.kyb_verified
                                          ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                          : "bg-amber-50 border-amber-200 text-amber-700"
                                      }`}
                                    >
                                      {u.kyb_verified ? (
                                        <BadgeCheck
                                          className="w-3 h-3 shrink-0"
                                          strokeWidth={1.8}
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <Clock
                                          className="w-3 h-3 shrink-0"
                                          strokeWidth={1.8}
                                          aria-hidden="true"
                                        />
                                      )}
                                      <span>
                                        {u.kyb_verified
                                          ? "KYB OK"
                                          : "KYB Pending"}
                                      </span>
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="py-3 px-3 text-center font-mono font-semibold text-ink">
                                {u.listings_count}
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap">
                                {u.rating_avg !== null ? (
                                  <span className="inline-flex items-center gap-1 font-mono text-ink font-semibold">
                                    <Star
                                      className="w-3.5 h-3.5 fill-amber-400 text-amber-500 shrink-0"
                                      strokeWidth={1.8}
                                      aria-hidden="true"
                                    />
                                    <span>{u.rating_avg.toFixed(1)}</span>
                                    <span className="text-ink-muted font-normal">
                                      ({u.rating_count})
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-ink-muted">—</span>
                                )}
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap">
                                <select
                                  aria-label={`Rol sistem pentru ${u.display_name}`}
                                  value={u.role}
                                  disabled={isSelf || isRoleBusy}
                                  onChange={(e) =>
                                    handleSetUserRole(
                                      u.id,
                                      e.target.value as UserRole
                                    )
                                  }
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-base sm:text-xs font-mono font-semibold text-ink focus:border-ochre focus:outline-none disabled:opacity-50"
                                >
                                  <option value="user">user</option>
                                  <option value="moderator">moderator</option>
                                  <option value="admin">admin</option>
                                </select>
                              </td>

                              <td className="py-3 px-3.5 whitespace-nowrap text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <Link
                                    href={`/admin/utilizatori/${u.id}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-ochre-light hover:border-ochre/30 text-ink hover:text-ochre text-[11px] font-semibold transition-colors"
                                    title="Deschide Inspectorul 360° al contului"
                                  >
                                    <Eye
                                      className="w-3 h-3 shrink-0"
                                      strokeWidth={1.8}
                                      aria-hidden="true"
                                    />
                                    <span>Vezi Cont</span>
                                  </Link>

                                  {isBusiness && (
                                    <button
                                      type="button"
                                      disabled={isKybBusy}
                                      onClick={() =>
                                        handleVerifyCompany(
                                          u.id,
                                          !u.kyb_verified
                                        )
                                      }
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                                        u.kyb_verified
                                          ? "border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                                          : "bg-ochre hover:bg-ochre-hover text-white"
                                      }`}
                                    >
                                      {isKybBusy
                                        ? "..."
                                        : u.kyb_verified
                                          ? "Revocă KYB"
                                          : "Aprobă KYB"}
                                    </button>
                                  )}

                                  {canManageBan && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setBanTargetUserId(
                                          isBanOpen ? null : u.id
                                        )
                                      }
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                                        u.is_currently_banned
                                          ? "border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                                          : isBanOpen
                                            ? "border-rose-600 bg-rose-600 text-white"
                                            : "border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                                      }`}
                                    >
                                      <Ban
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                      <span>
                                        {u.is_currently_banned
                                          ? "Deblochează"
                                          : "Suspendă"}
                                      </span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setNotifyTarget({
                                        id: u.id,
                                        name: u.company_name || u.display_name,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-ink text-[11px] font-semibold transition-colors"
                                  >
                                    <Send
                                      className="w-3 h-3 shrink-0"
                                      strokeWidth={1.8}
                                      aria-hidden="true"
                                    />
                                    <span>Notifică</span>
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {/* Panou inline reutilizabil pentru suspendare / ridicare suspendare */}
                            {isBanOpen && canManageBan && (
                              <tr className="bg-slate-50/70">
                                <td colSpan={7} className="p-3.5">
                                  <AdminUserBanPanel
                                    userId={u.id}
                                    userName={u.company_name || u.display_name}
                                    isCurrentlyBanned={u.is_currently_banned}
                                    bannedReason={u.banned_reason}
                                    bannedUntil={u.banned_until}
                                    bannedAt={u.banned_at}
                                    compact
                                    onClose={() => setBanTargetUserId(null)}
                                    onSuccess={(msg) => {
                                      setFeedback({
                                        type: "success",
                                        text: msg,
                                      });
                                      setBanTargetUserId(null);
                                      router.refresh();
                                    }}
                                    onError={(msg) =>
                                      setFeedback({ type: "error", text: msg })
                                    }
                                  />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==============================================================
              TAB 3: ANUNȚURI (Filtre, Bulk Actions, Featured, Editare, Ștergere)
              ============================================================== */}
          {activeTab === "listings" && (
            <div className="space-y-4">
              {/* Bară filtre primare & Export CSV */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                    <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-sm">
                      <Search
                        className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={listingSearch}
                        onChange={(e) => setListingSearch(e.target.value)}
                        placeholder="Caută după titlu, #OBJ, oraș sau proprietar..."
                        className="catalog-input pl-9 text-base sm:text-xs py-2"
                      />
                    </div>

                    <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1 max-w-full overflow-x-auto no-scrollbar">
                      {(
                        [
                          { id: "all", label: "Toate" },
                          { id: "available", label: "Active" },
                          { id: "unavailable", label: "Pe pauză" },
                          { id: "archived", label: "Arhivate" },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setListingStatusFilter(st.id)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors shrink-0 whitespace-nowrap ${
                            listingStatusFilter === st.id
                              ? "bg-white text-ink shadow-xs"
                              : "text-ink-muted hover:text-ink"
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleExportListingsCsv}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors shrink-0"
                  >
                    <Download
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Export CSV Anunțuri</span>
                  </button>
                </div>

                {/* Filtre secundare: Categorie, Oraș & Doar promovate */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filtrează după categorie"
                    value={listingCategoryFilter}
                    onChange={(e) => setListingCategoryFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-base sm:text-xs font-medium text-ink focus:border-ochre focus:outline-none"
                  >
                    <option value="all">Toate categoriile</option>
                    {categories.map((cat) => (
                      <option key={cat.slug} value={cat.slug}>
                        {cat.label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filtrează după oraș"
                    value={listingCityFilter}
                    onChange={(e) => setListingCityFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-base sm:text-xs font-medium text-ink focus:border-ochre focus:outline-none"
                  >
                    <option value="all">Toate orașele</option>
                    {cities.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setListingFeaturedOnly((prev) => !prev)}
                    aria-pressed={listingFeaturedOnly}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                      listingFeaturedOnly
                        ? "bg-ochre text-white border-ochre shadow-2xs"
                        : "bg-white text-ink border-slate-200 hover:bg-ochre-light hover:text-ochre hover:border-ochre/30"
                    }`}
                  >
                    <Sparkles
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Doar promovate</span>
                  </button>

                  {(listingCategoryFilter !== "all" ||
                    listingCityFilter !== "all" ||
                    listingFeaturedOnly ||
                    listingStatusFilter !== "all" ||
                    listingSearch.trim().length > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setListingSearch("");
                        setListingStatusFilter("all");
                        setListingCategoryFilter("all");
                        setListingCityFilter("all");
                        setListingFeaturedOnly(false);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-ink-muted hover:text-ink hover:bg-slate-100 transition-colors"
                    >
                      <X
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Resetează filtrele</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Bară compactă de Bulk Actions când cel puțin un anunț este selectat */}
              {selectedListingIds.length > 0 && (
                <div className="rounded-xl border border-ochre/30 bg-ochre-light/40 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-ochre text-white font-mono font-bold">
                        {selectedListingIds.length} selectate
                      </span>
                      <span className="font-semibold text-ink">
                        Acțiuni în masă asupra anunțurilor bifate
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedListingIds([])}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink"
                    >
                      <X
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Deselectează</span>
                    </button>
                  </div>

                  <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                    <input
                      type="text"
                      value={bulkNotes}
                      onChange={(e) => setBulkNotes(e.target.value)}
                      placeholder="Motiv moderare în masă (opțional, salvat în audit log)..."
                      maxLength={1000}
                      className="catalog-input text-base sm:text-xs py-1.5 bg-white flex-1"
                    />

                    <label className="inline-flex items-center gap-2 text-xs text-ink font-medium cursor-pointer select-none shrink-0">
                      <input
                        type="checkbox"
                        checked={bulkNotifyOwners}
                        onChange={(e) => setBulkNotifyOwners(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-ochre focus:ring-ochre"
                      />
                      <span>Notifică proprietarii</span>
                    </label>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyKey?.startsWith("bulk:")}
                        onClick={() => handleBulkModerateListings("available")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        <CheckCircle2
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>
                          {busyKey === "bulk:available"
                            ? "Se aplică..."
                            : "Activează"}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={busyKey?.startsWith("bulk:")}
                        onClick={() =>
                          handleBulkModerateListings("unavailable")
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        <PauseCircle
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>
                          {busyKey === "bulk:unavailable"
                            ? "Se aplică..."
                            : "Pune pe pauză"}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={busyKey?.startsWith("bulk:")}
                        onClick={() => handleBulkModerateListings("archived")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        <Archive
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>
                          {busyKey === "bulk:archived"
                            ? "Se aplică..."
                            : "Arhivează"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {filteredListings.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-sm text-ink-muted">
                  Nu există anunțuri care să corespundă criteriilor selectate.
                </div>
              ) : (
                <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                  <div className="inline-block min-w-full align-middle rounded-xl border border-slate-200/90 overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-ink-muted font-mono uppercase text-[11px]">
                          <th className="py-3 pl-3.5 pr-2 w-9">
                            <input
                              type="checkbox"
                              checked={allFilteredSelected}
                              onChange={toggleSelectAllFilteredListings}
                              aria-label="Selectează toate anunțurile filtrate"
                              title="Selectează tot filtrat"
                              className="h-4 w-4 rounded border-slate-300 text-ochre focus:ring-ochre cursor-pointer"
                            />
                          </th>
                          <th className="py-3 px-3">Cod</th>
                          <th className="py-3 px-3">Anunț</th>
                          <th className="py-3 px-3">Proprietar</th>
                          <th className="py-3 px-3">Oraș</th>
                          <th className="py-3 px-3">Tarif &amp; Garanție</th>
                          <th className="py-3 px-3">Status</th>
                          <th className="py-3 px-3.5 text-right">
                            Control &amp; Moderare
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {filteredListings.map((item) => {
                          const statusMeta =
                            LISTING_STATUS_META[item.status] ??
                            LISTING_STATUS_META.available;
                          const isRowBusy =
                            busyKey?.startsWith(`listing:${item.id}:`) ?? false;
                          const isSelected = selectedListingIds.includes(
                            item.id
                          );
                          const isDeleteOpen =
                            deleteListingTargetId === item.id;
                          const categoryLabel =
                            categoryLabelBySlug.get(item.category) ??
                            item.category;

                          return (
                            <Fragment key={item.id}>
                              <tr
                                className={`hover:bg-slate-50/70 ${
                                  isSelected ? "bg-ochre-light/25" : ""
                                }`}
                              >
                                <td className="py-3 pl-3.5 pr-2">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() =>
                                      toggleListingSelection(item.id)
                                    }
                                    aria-label={`Selectează anunțul ${item.title}`}
                                    className="h-4 w-4 rounded border-slate-300 text-ochre focus:ring-ochre cursor-pointer"
                                  />
                                </td>

                                <td className="py-3 px-3 font-mono font-bold text-ink whitespace-nowrap">
                                  {item.catalog_code}
                                </td>

                                <td className="py-3 px-3">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Link
                                      href={`/obiect/${item.id}`}
                                      target="_blank"
                                      className="inline-flex items-center gap-1 font-semibold text-ochre hover:underline max-w-[220px]"
                                    >
                                      <span className="truncate">
                                        {item.title}
                                      </span>
                                      <ExternalLink
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                    </Link>

                                    {item.is_featured && (
                                      <span
                                        title={
                                          item.featured_until
                                            ? `Promovat până la ${formatDateTimeRo(
                                                item.featured_until
                                              )}`
                                            : "Anunț promovat (nelimitat)"
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-ochre-light border border-ochre/30 text-ochre text-[10px] font-semibold"
                                      >
                                        <Sparkles
                                          className="w-2.5 h-2.5 shrink-0"
                                          strokeWidth={1.8}
                                          aria-hidden="true"
                                        />
                                        <span>Promovat</span>
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-ink-muted mt-0.5">
                                    {categoryLabel}
                                  </div>
                                </td>

                                <td className="py-3 px-3 whitespace-nowrap">
                                  <Link
                                    href={`/admin/utilizatori/${item.owner_id}`}
                                    className="inline-flex items-center gap-1.5 text-ink hover:text-ochre hover:underline"
                                  >
                                    {item.owner_type === "company" ? (
                                      <Building2
                                        className="w-3.5 h-3.5 text-ochre shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <User
                                        className="w-3.5 h-3.5 text-ink-muted shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span>{item.owner_name}</span>
                                  </Link>
                                </td>

                                <td className="py-3 px-3 whitespace-nowrap text-ink-muted">
                                  {item.city}
                                </td>

                                <td className="py-3 px-3 whitespace-nowrap">
                                  <div className="font-mono font-semibold text-ink">
                                    {formatRon(item.price_per_day)} RON/zi
                                  </div>
                                  <div className="font-mono text-[11px] text-ink-muted">
                                    Gar: {formatRon(item.deposit_ron)} RON
                                  </div>
                                </td>

                                <td className="py-3 px-3 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${statusMeta.badgeClass}`}
                                  >
                                    {statusMeta.label}
                                  </span>
                                </td>

                                <td className="py-3 px-3.5 whitespace-nowrap text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    {/* Toggle 1-click Promovat (Featured) */}
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() =>
                                        handleToggleListingFeatured(item)
                                      }
                                      title={
                                        item.is_featured
                                          ? "Elimină promovarea (Featured)"
                                          : "Marchează ca Promovat (Featured)"
                                      }
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                                        item.is_featured
                                          ? "bg-ochre text-white border-ochre hover:bg-ochre-hover"
                                          : "border-slate-200 bg-white hover:bg-ochre-light hover:text-ochre hover:border-ochre/30 text-ink"
                                      }`}
                                    >
                                      <Sparkles
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                      <span className="hidden xl:inline">
                                        {item.is_featured
                                          ? "Promovat"
                                          : "Promovează"}
                                      </span>
                                    </button>

                                    {/* Buton Editare Rapidă (Modal) */}
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() => setEditingListing(item)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-ink text-[11px] font-semibold transition-colors disabled:opacity-40"
                                      title="Editare rapidă metadate anunț"
                                    >
                                      <Pencil
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                      <span>Editează</span>
                                    </button>

                                    {/* Link discret către pagina completă (inclusiv poze) */}
                                    <Link
                                      href={`/listarile-mele/${item.id}/editeaza`}
                                      title="Editează complet (inclusiv poze)"
                                      aria-label={`Editează complet (inclusiv poze) pentru ${item.title}`}
                                      className="inline-flex items-center justify-center p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-ochre-light hover:text-ochre hover:border-ochre/30 text-ink-muted transition-colors"
                                    >
                                      <ExternalLink
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                    </Link>

                                    {/* Moderare rapidă status */}
                                    <button
                                      type="button"
                                      disabled={
                                        isRowBusy || item.status === "available"
                                      }
                                      onClick={() =>
                                        handleModerateListing(
                                          item.id,
                                          "available",
                                          undefined,
                                          "activate",
                                          "Anunț activat din panoul admin."
                                        )
                                      }
                                      title="Activează anunțul"
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors disabled:opacity-40"
                                    >
                                      <CheckCircle2
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                      <span className="hidden 2xl:inline">
                                        Activează
                                      </span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={
                                        isRowBusy ||
                                        item.status === "unavailable"
                                      }
                                      onClick={() =>
                                        handleModerateListing(
                                          item.id,
                                          "unavailable",
                                          undefined,
                                          "pause",
                                          "Anunț pus pe pauză din panoul admin."
                                        )
                                      }
                                      title="Pune anunțul pe pauză"
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold transition-colors disabled:opacity-40"
                                    >
                                      <PauseCircle
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                      <span className="hidden 2xl:inline">
                                        Pauză
                                      </span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={
                                        isRowBusy || item.status === "archived"
                                      }
                                      onClick={() =>
                                        handleModerateListing(
                                          item.id,
                                          "archived",
                                          undefined,
                                          "archive",
                                          "Anunț arhivat din panoul admin."
                                        )
                                      }
                                      title="Arhivează anunțul"
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-slate-100 hover:bg-slate-200 text-ink text-[11px] font-semibold transition-colors disabled:opacity-40"
                                    >
                                      <Archive
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                      <span className="hidden 2xl:inline">
                                        Arhivează
                                      </span>
                                    </button>

                                    {/* Ștergere / Arhivare cu motiv + notificare */}
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() => {
                                        if (isDeleteOpen) {
                                          setDeleteListingTargetId(null);
                                          setDeleteListingReason("");
                                        } else {
                                          setDeleteListingTargetId(item.id);
                                          setDeleteListingReason("");
                                        }
                                      }}
                                      title="Șterge anunțul (cu motiv & notificare)"
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                                        isDeleteOpen
                                          ? "border-rose-600 bg-rose-600 text-white"
                                          : "border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                                      }`}
                                    >
                                      <Trash2
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                      <span>Șterge</span>
                                    </button>
                                  </div>
                                </td>
                              </tr>

                              {/* Mini-confirmare inline pentru ștergere / arhivare anunț cu motiv */}
                              {isDeleteOpen && (
                                <tr className="bg-rose-50/40">
                                  <td colSpan={8} className="p-3.5">
                                    <div className="rounded-xl border border-rose-200 bg-white p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                      <div className="space-y-1.5 flex-1 min-w-0">
                                        <div className="flex items-center gap-2 text-xs font-bold text-rose-800">
                                          <AlertTriangle
                                            className="w-4 h-4 shrink-0 text-rose-600"
                                            strokeWidth={1.8}
                                            aria-hidden="true"
                                          />
                                          <span>
                                            Confirmă ștergerea anunțului{" "}
                                            <span className="font-mono">
                                              {item.catalog_code}
                                            </span>{" "}
                                            — „{item.title}”
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-ink-muted">
                                          Dacă anunțul nu are rezervări, va fi
                                          șters definitiv (inclusiv imaginile
                                          din Storage). Dacă are istoric de
                                          rezervări, va fi arhivat securizat și
                                          proprietarul va primi notificare.
                                        </p>
                                        <input
                                          type="text"
                                          value={deleteListingReason}
                                          onChange={(e) =>
                                            setDeleteListingReason(
                                              e.target.value
                                            )
                                          }
                                          placeholder="Motiv ștergere / arhivare (trimis proprietarului și salvat în audit log)..."
                                          maxLength={1000}
                                          className="catalog-input text-base sm:text-xs py-1.5"
                                        />
                                      </div>

                                      <div className="flex items-center justify-end gap-2 shrink-0">
                                        <button
                                          type="button"
                                          disabled={isRowBusy}
                                          onClick={() => {
                                            setDeleteListingTargetId(null);
                                            setDeleteListingReason("");
                                          }}
                                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors disabled:opacity-50"
                                        >
                                          Anulează
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isRowBusy}
                                          onClick={() =>
                                            handleDeleteListing(item.id)
                                          }
                                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50"
                                        >
                                          <Trash2
                                            className="w-3.5 h-3.5 shrink-0"
                                            strokeWidth={1.8}
                                            aria-hidden="true"
                                          />
                                          <span>
                                            {busyKey ===
                                            `listing:${item.id}:delete`
                                              ? "Se șterge..."
                                              : "Confirmă ștergerea"}
                                          </span>
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==============================================================
              TAB 4: REZERVĂRI & FACTURI SRL
              ============================================================== */}
          {activeTab === "bookings" && (
            <div className="space-y-8">
              {/* Secțiunea A: Rezervări */}
              <div className="space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                    <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-sm">
                      <Search
                        className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={bookingSearch}
                        onChange={(e) => setBookingSearch(e.target.value)}
                        placeholder="Caută #REZ, obiect, chiriaș sau ofertant..."
                        className="catalog-input pl-9 text-base sm:text-xs py-2"
                      />
                    </div>

                    <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1 max-w-full overflow-x-auto no-scrollbar">
                      {(
                        [
                          { id: "all", label: "Toate" },
                          { id: "pending", label: "În așteptare" },
                          { id: "confirmed", label: "Confirmate" },
                          { id: "completed", label: "Finalizate" },
                          { id: "cancelled", label: "Anulate" },
                          { id: "rejected", label: "Refuzate" },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setBookingStatusFilter(st.id)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                            bookingStatusFilter === st.id
                              ? "bg-white text-ink shadow-xs"
                              : "text-ink-muted hover:text-ink"
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleExportBookingsCsv}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors shrink-0 cursor-pointer"
                  >
                    <Download
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Export CSV Tranzacții</span>
                  </button>
                </div>

                {/* Mini-panou inline pentru intervenția administrativă pe rezervare */}
                {bookingActionTarget && (
                  <form
                    onSubmit={handleForceBookingStatus}
                    className={`p-4 rounded-xl border space-y-3 ${
                      bookingActionTarget.targetStatus === "cancelled"
                        ? "border-rose-200 bg-rose-50/50"
                        : "border-emerald-200 bg-emerald-50/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink">
                        {bookingActionTarget.targetStatus === "cancelled" ? (
                          <XCircle
                            className="w-4 h-4 text-rose-600 shrink-0"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        ) : (
                          <CheckCircle2
                            className="w-4 h-4 text-emerald-600 shrink-0"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {bookingActionTarget.targetStatus === "cancelled"
                            ? "Anulare administrativă pentru rezervarea"
                            : "Finalizare administrativă pentru rezervarea"}{" "}
                          <span className="font-mono text-ochre">
                            {bookingActionTarget.booking.booking_code}
                          </span>
                        </span>
                        <span className="font-normal text-ink-muted">
                          ({bookingActionTarget.booking.listing_title})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBookingActionTarget(null)}
                        className="text-ink-muted hover:text-ink p-1 rounded-lg cursor-pointer"
                        aria-label="Închide panoul de intervenție"
                      >
                        <X
                          className="w-4 h-4"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="admin-booking-action-notes"
                        className="block text-xs font-semibold text-ink"
                      >
                        Motiv intervenție (înregistrat în Jurnalul de Audit) *
                      </label>
                      <input
                        id="admin-booking-action-notes"
                        type="text"
                        required
                        minLength={3}
                        maxLength={1000}
                        value={bookingActionNotes}
                        onChange={(e) => setBookingActionNotes(e.target.value)}
                        placeholder={
                          bookingActionTarget.targetStatus === "cancelled"
                            ? "Ex: Anulare la cererea ambelor părți înainte de predare..."
                            : "Ex: Predare și retur confirmate telefonic de ambele părți..."
                        }
                        className="catalog-input text-base sm:text-xs py-2 bg-white"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={bookingActionRefund}
                          onChange={(e) =>
                            setBookingActionRefund(e.target.checked)
                          }
                          className="w-4 h-4 rounded border-slate-300 accent-ochre cursor-pointer"
                        />
                        <span>Refund plată / eliberează garanția</span>
                      </label>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setBookingActionTarget(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-ink hover:bg-slate-50 cursor-pointer"
                        >
                          Renunță
                        </button>
                        <button
                          type="submit"
                          disabled={
                            busyKey ===
                            `booking:${bookingActionTarget.booking.id}:${bookingActionTarget.targetStatus}`
                          }
                          className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                            bookingActionTarget.targetStatus === "cancelled"
                              ? "bg-rose-600 hover:bg-rose-700"
                              : "bg-emerald-600 hover:bg-emerald-700"
                          }`}
                        >
                          <span>
                            {busyKey ===
                            `booking:${bookingActionTarget.booking.id}:${bookingActionTarget.targetStatus}`
                              ? "Se procesează..."
                              : bookingActionTarget.targetStatus === "cancelled"
                                ? "Confirmă anularea"
                                : "Confirmă finalizarea"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {filteredBookings.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-sm text-ink-muted">
                    Nu există rezervări înregistrate conform filtrului curent.
                  </div>
                ) : (
                  <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                    <div className="inline-block min-w-full align-middle rounded-xl border border-slate-200/90 overflow-hidden">
                      <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-ink-muted font-mono uppercase text-[11px]">
                          <th className="py-3 px-3.5">Cod</th>
                          <th className="py-3 px-3">Obiect</th>
                          <th className="py-3 px-3">Chiriaș &rarr; Ofertant</th>
                          <th className="py-3 px-3">Perioadă</th>
                          <th className="py-3 px-3">Total &amp; Comision</th>
                          <th className="py-3 px-3">Status &amp; Escrow</th>
                          <th className="py-3 px-3.5 text-right">
                            Intervenție Admin
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {filteredBookings.map((b) => {
                          const bookingMeta =
                            BOOKING_STATUS_META[b.status] ??
                            BOOKING_STATUS_META.pending;
                          const paymentMeta = b.payment_status
                            ? PAYMENT_STATUS_META[b.payment_status]
                            : null;
                          const isRowBusy =
                            busyKey?.startsWith(`booking:${b.id}:`) ?? false;
                          const canIntervene =
                            b.status !== "completed" &&
                            b.status !== "cancelled";

                          return (
                            <tr key={b.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-3.5 font-mono font-bold text-ink whitespace-nowrap">
                                {b.booking_code}
                              </td>

                              <td className="py-3 px-3">
                                <Link
                                  href={`/obiect/${b.listing_id}`}
                                  target="_blank"
                                  className="inline-flex items-center gap-1 font-semibold text-ochre hover:underline max-w-[200px]"
                                >
                                  <span className="truncate">
                                    {b.listing_title}
                                  </span>
                                  <ExternalLink
                                    className="w-3 h-3 shrink-0"
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                  />
                                </Link>
                                <div className="font-mono text-[10px] text-ink-muted">
                                  {b.listing_code}
                                </div>
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap">
                                <span className="font-medium text-ink">
                                  {b.renter_name}
                                </span>
                                <span className="mx-1.5 text-ink-muted">
                                  &rarr;
                                </span>
                                <span className="text-ink-muted">
                                  {b.owner_name}
                                </span>
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap font-mono text-[11px] text-ink-muted">
                                <div>
                                  {formatDateRo(b.start_date)} –{" "}
                                  {formatDateRo(b.end_date)}
                                </div>
                                <div className="text-[10px]">
                                  {b.total_days}{" "}
                                  {b.total_days === 1 ? "zi" : "zile"}
                                </div>
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-mono font-bold text-ink">
                                  {formatRon(b.total_price_ron)} RON
                                </div>
                                <div className="font-mono text-[11px] text-ochre">
                                  Comision: {formatRon(b.platform_fee_ron)} RON
                                  {b.commission_rate_pct !== null &&
                                    b.commission_rate_pct !== undefined && (
                                      <span className="ml-1 text-[10px] text-ink-muted">
                                        ({b.commission_rate_pct}%)
                                      </span>
                                    )}
                                </div>
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap">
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
                                  {b.deposit_status &&
                                    b.deposit_status !== "none" && (
                                      <span className="text-[10px] font-mono text-ink-muted">
                                        {DEPOSIT_STATUS_LABELS[b.deposit_status]}
                                      </span>
                                    )}
                                </div>
                              </td>

                              <td className="py-3 px-3.5 whitespace-nowrap text-right">
                                {canIntervene ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() =>
                                        openBookingIntervention(b, "completed")
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                    >
                                      <CheckCircle2
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                      <span>Marchează finalizată</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() =>
                                        openBookingIntervention(b, "cancelled")
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                    >
                                      <XCircle
                                        className="w-3 h-3 shrink-0"
                                        strokeWidth={1.8}
                                        aria-hidden="true"
                                      />
                                      <span>Anulează</span>
                                    </button>
                                  </div>
                                ) : (
                                  <span className="font-mono text-[11px] text-ink-muted">
                                    Închisă
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Secțiunea B: Facturi Fiscale SRL Emise */}
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText
                      className="w-4 h-4 text-ochre shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <h2 className="font-display font-bold text-base text-ink">
                      Facturi Fiscale SRL Emise ({invoices.length})
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-[11px] text-ink-muted">
                      Seria RNT &bull; RO e-Factura
                    </span>
                    <button
                      type="button"
                      disabled={invoices.length === 0}
                      onClick={handleExportInvoicesCsv}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      <Download
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Export CSV Facturi</span>
                    </button>
                  </div>
                </div>

                {invoices.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-sm text-ink-muted">
                    Nu există încă facturi fiscale emise în platformă.
                  </div>
                ) : (
                  <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                    <div className="inline-block min-w-full align-middle rounded-xl border border-slate-200/90 overflow-hidden">
                      <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-ink-muted font-mono uppercase text-[11px]">
                          <th className="py-3 px-3.5">Nr. Factură</th>
                          <th className="py-3 px-3">Client</th>
                          <th className="py-3 px-3">CUI Client</th>
                          <th className="py-3 px-3">Total (RON)</th>
                          <th className="py-3 px-3">Status RO e-Factura</th>
                          <th className="py-3 px-3">Emisă La</th>
                          <th className="py-3 px-3.5 text-right">Document</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {invoices.map((inv) => {
                          const efMeta =
                            EFACTURA_STATUS_META[inv.efactura_status] ??
                            EFACTURA_STATUS_META.not_applicable;
                          return (
                            <tr key={inv.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-3.5 font-mono font-bold text-ink whitespace-nowrap">
                                {inv.invoice_number}
                              </td>
                              <td className="py-3 px-3 font-medium text-ink">
                                {inv.client_name}
                              </td>
                              <td className="py-3 px-3 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                                {inv.client_cui || "Persoană Fizică"}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-mono font-bold text-ink">
                                  {formatRon(inv.total_ron)} RON
                                </div>
                                <div className="font-mono text-[10px] text-ink-muted">
                                  TVA {inv.vat_rate}%:{" "}
                                  {formatRon(inv.vat_amount_ron)} RON
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <select
                                  aria-label={`Status RO e-Factura pentru factura ${inv.invoice_number}`}
                                  value={inv.efactura_status}
                                  disabled={busyKey === `efactura:${inv.id}`}
                                  onChange={(e) =>
                                    handleUpdateInvoiceEFactura(
                                      inv.id,
                                      e.target.value as EFacturaStatus
                                    )
                                  }
                                  className={`rounded-lg border px-2.5 py-1 text-base sm:text-[11px] font-semibold focus:border-ochre focus:outline-none disabled:opacity-50 cursor-pointer ${efMeta.badgeClass}`}
                                >
                                  <option
                                    value="not_applicable"
                                    className="bg-white text-ink"
                                  >
                                    B2C (Neaplicabil)
                                  </option>
                                  <option
                                    value="pending_anaf"
                                    className="bg-white text-ink"
                                  >
                                    În așteptare ANAF
                                  </option>
                                  <option
                                    value="submitted"
                                    className="bg-white text-ink"
                                  >
                                    Trimisă SPV
                                  </option>
                                  <option
                                    value="accepted"
                                    className="bg-white text-ink"
                                  >
                                    Acceptată ANAF
                                  </option>
                                  <option
                                    value="rejected"
                                    className="bg-white text-ink"
                                  >
                                    Respinsă ANAF
                                  </option>
                                </select>
                              </td>
                              <td className="py-3 px-3 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                                {formatDateTimeRo(inv.issued_at)}
                              </td>
                              <td className="py-3 px-3.5 text-right whitespace-nowrap">
                                <Link
                                  href={`/profil/facturi/${inv.id}`}
                                  target="_blank"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-ochre-light hover:text-ochre hover:border-ochre/30 text-ink text-[11px] font-semibold transition-colors"
                                >
                                  <span>Deschide</span>
                                  <ExternalLink
                                    className="w-3 h-3 shrink-0"
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                  />
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==============================================================
              TAB 5: MODERARE (DISPUTE + RAPOARTE ANUNȚURI)
              ============================================================== */}
          {activeTab === "moderation" && (
            <div className="space-y-8">
              {/* Sub-secțiunea 1: Dispute */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert
                      className="w-4 h-4 text-rose-600 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <h2 className="font-display font-bold text-base text-ink">
                      Coada de Dispute ({disputes.length})
                    </h2>
                  </div>
                  <span className="font-mono text-[11px] text-ink-muted">
                    Deschise: {kpis.openDisputes}
                  </span>
                </div>

                {disputes.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-sm text-ink-muted">
                    Nu există dispute înregistrate în platformă.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {disputes.map((dispute) => {
                      const statusMeta =
                        DISPUTE_STATUS_META[dispute.status] ??
                        DISPUTE_STATUS_META.open;
                      const isActionable =
                        dispute.status === "open" ||
                        dispute.status === "under_review";
                      const isRowBusy =
                        busyKey?.startsWith(`dispute:${dispute.id}:`) ?? false;

                      return (
                        <div
                          key={dispute.id}
                          className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/50 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-bold text-ink bg-white border border-slate-200 px-2.5 py-0.5 rounded-lg">
                                {dispute.booking_code ||
                                  `#REZ-${dispute.booking_id.slice(0, 6).toUpperCase()}`}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-white border border-slate-200 font-semibold text-ink">
                                {DISPUTE_REASON_LABELS[dispute.reason] ||
                                  dispute.reason}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full border font-semibold ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.label}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-lg">
                                Revendicat:{" "}
                                {formatRon(dispute.claimed_amount_ron)} RON
                              </span>
                              {dispute.resolved_amount_ron !== null &&
                                dispute.resolved_amount_ron !== undefined && (
                                  <span className="font-mono font-bold text-ochre bg-ochre-light border border-ochre/30 px-2.5 py-0.5 rounded-lg">
                                    Reținut:{" "}
                                    {formatRon(dispute.resolved_amount_ron)} RON
                                  </span>
                                )}
                              <Link
                                href={`/rezervarile-mele/${dispute.booking_id}/proces-verbal`}
                                target="_blank"
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border border-slate-200 bg-white hover:bg-ochre-light hover:text-ochre hover:border-ochre/30 text-ink font-semibold transition-colors"
                              >
                                <FileText
                                  className="w-3 h-3 shrink-0"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                                <span>Vezi Proces-Verbal &amp; Poze</span>
                                <ExternalLink
                                  className="w-3 h-3 shrink-0"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                              </Link>
                              <span className="font-mono text-[11px] text-ink-muted">
                                {formatDateTimeRo(dispute.created_at)}
                              </span>
                            </div>
                          </div>

                          <p className="text-sm text-ink leading-relaxed bg-white p-3 rounded-xl border border-slate-200/70">
                            {dispute.description}
                          </p>

                          {!isActionable && dispute.resolution_notes && (
                            <div className="text-xs text-ink-muted bg-white/80 px-3 py-2 rounded-xl border border-slate-200/70">
                              <strong className="text-ink">
                                Notă rezoluție:{" "}
                              </strong>
                              <span>{dispute.resolution_notes}</span>
                            </div>
                          )}

                          {isActionable && (
                            <div className="space-y-2.5 pt-1">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <input
                                  type="text"
                                  value={disputeNotes[dispute.id] ?? ""}
                                  onChange={(e) =>
                                    setDisputeNotes((prev) => ({
                                      ...prev,
                                      [dispute.id]: e.target.value,
                                    }))
                                  }
                                  disabled={isRowBusy}
                                  placeholder="Notă internă de rezoluție (opțional)..."
                                  className="catalog-input text-base sm:text-xs py-2 sm:max-w-sm bg-white"
                                />

                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() =>
                                      handleResolveDispute(
                                        dispute.id,
                                        "resolved_owner"
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                  >
                                    Acordă Ofertantului
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => {
                                      setOpenPartialDisputeId((prev) =>
                                        prev === dispute.id ? null : dispute.id
                                      );
                                      if (!partialDisputeAmounts[dispute.id]) {
                                        setPartialDisputeAmounts((prev) => ({
                                          ...prev,
                                          [dispute.id]: String(
                                            dispute.claimed_amount_ron > 0
                                              ? dispute.claimed_amount_ron
                                              : ""
                                          ),
                                        }));
                                      }
                                    }}
                                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                                      openPartialDisputeId === dispute.id
                                        ? "bg-ochre text-white border-ochre"
                                        : "border-ochre/40 bg-ochre-light text-ochre hover:bg-ochre hover:text-white"
                                    }`}
                                  >
                                    Reținere parțială garanție
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() =>
                                      handleResolveDispute(
                                        dispute.id,
                                        "resolved_renter"
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                  >
                                    Rambursează Chiriașul
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() =>
                                      handleResolveDispute(dispute.id, "closed")
                                    }
                                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-ink text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                  >
                                    Închide
                                  </button>
                                </div>
                              </div>

                              {/* Panou inline pentru reținerea parțială din garanție */}
                              {openPartialDisputeId === dispute.id && (
                                <div className="p-3 rounded-xl border border-ochre/30 bg-white flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                                  <div className="space-y-1 flex-1 max-w-xs">
                                    <label
                                      htmlFor={`dispute-partial-${dispute.id}`}
                                      className="block text-xs font-semibold text-ink"
                                    >
                                      Sumă reținută (RON) *
                                    </label>
                                    <input
                                      id={`dispute-partial-${dispute.id}`}
                                      type="number"
                                      min={1}
                                      max={
                                        dispute.deposit_amount_ron &&
                                        dispute.deposit_amount_ron > 0
                                          ? dispute.deposit_amount_ron
                                          : undefined
                                      }
                                      step={0.5}
                                      value={
                                        partialDisputeAmounts[dispute.id] ?? ""
                                      }
                                      onChange={(e) =>
                                        setPartialDisputeAmounts((prev) => ({
                                          ...prev,
                                          [dispute.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="Ex: 150"
                                      className="catalog-input text-base sm:text-xs py-1.5 font-mono bg-white"
                                    />
                                    {dispute.deposit_amount_ron !== undefined &&
                                      dispute.deposit_amount_ron > 0 && (
                                        <p className="text-[11px] font-mono text-ink-muted">
                                          Garanție disponibilă:{" "}
                                          {formatRon(
                                            dispute.deposit_amount_ron
                                          )}{" "}
                                          RON
                                        </p>
                                      )}
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenPartialDisputeId(null)
                                      }
                                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink cursor-pointer"
                                    >
                                      Anulează
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() =>
                                        handleResolveDispute(
                                          dispute.id,
                                          "resolved_partial",
                                          Number(
                                            partialDisputeAmounts[dispute.id]
                                          )
                                        )
                                      }
                                      className="px-3.5 py-1.5 rounded-lg bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                    >
                                      Confirmă reținere parțială
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Sub-secțiunea 2: Anunțuri Raportate */}
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle
                      className="w-4 h-4 text-amber-600 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <h2 className="font-display font-bold text-base text-ink">
                      Anunțuri Raportate ({reports.length})
                    </h2>
                  </div>
                  <span className="font-mono text-[11px] text-ink-muted">
                    Deschise: {kpis.openReports}
                  </span>
                </div>

                {reports.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-sm text-ink-muted">
                    Nu există anunțuri raportate de utilizatori.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {reports.map((report) => {
                      const reportMeta =
                        REPORT_STATUS_META[report.status] ??
                        REPORT_STATUS_META.open;
                      const listingMeta = report.listing_status
                        ? LISTING_STATUS_META[report.listing_status]
                        : null;
                      const isRowBusy =
                        busyKey?.startsWith(`report:${report.id}:`) ?? false;

                      return (
                        <div
                          key={report.id}
                          className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/50 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {report.listing_catalog_code && (
                                <span className="font-mono font-bold text-ink bg-white border border-slate-200 px-2 py-0.5 rounded-lg">
                                  {report.listing_catalog_code}
                                </span>
                              )}
                              <Link
                                href={`/obiect/${report.listing_id}`}
                                target="_blank"
                                className="inline-flex items-center gap-1 font-display font-bold text-sm text-ochre hover:underline"
                              >
                                <span>
                                  {report.listing_title ||
                                    `Anunț ${report.listing_id.slice(0, 8)}`}
                                </span>
                                <ExternalLink
                                  className="w-3.5 h-3.5 shrink-0"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                              </Link>
                              <span
                                className={`px-2.5 py-0.5 rounded-full border font-semibold ${reportMeta.badgeClass}`}
                              >
                                Raport: {reportMeta.label}
                              </span>
                              {listingMeta && (
                                <span
                                  className={`px-2.5 py-0.5 rounded-full border font-semibold ${listingMeta.badgeClass}`}
                                >
                                  Anunț: {listingMeta.label}
                                </span>
                              )}
                            </div>

                            <span className="font-mono text-[11px] text-ink-muted">
                              {formatDateTimeRo(report.created_at)}
                            </span>
                          </div>

                          <div className="text-xs text-ink bg-white p-3 rounded-xl border border-slate-200/70 space-y-1">
                            <div>
                              <span className="text-ink-muted font-medium">
                                Motiv:{" "}
                              </span>
                              <strong className="font-semibold text-ink">
                                {report.reason}
                              </strong>
                            </div>
                            {report.details && (
                              <p className="text-ink-muted leading-relaxed">
                                {report.details}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {report.listing_status !== "archived" && (
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() =>
                                  handleModerateListing(
                                    report.listing_id,
                                    "archived",
                                    report.id,
                                    "archive",
                                    "Anunț arhivat de admin în urma raportului."
                                  )
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                              >
                                <Archive
                                  className="w-3.5 h-3.5 shrink-0"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                                <span>Arhivează Anunț</span>
                              </button>
                            )}
                            {report.status === "open" && (
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() =>
                                  handleModerateListing(
                                    report.listing_id,
                                    report.listing_status === "unavailable"
                                      ? "unavailable"
                                      : "available",
                                    report.id,
                                    "dismiss",
                                    "Raport respins de admin."
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-ink text-xs font-semibold transition-colors disabled:opacity-50"
                              >
                                Respinge Raport
                              </button>
                            )}
                            {report.listing_status !== "available" && (
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() =>
                                  handleModerateListing(
                                    report.listing_id,
                                    "available",
                                    report.id,
                                    "reactivate",
                                    "Anunț reactivat de admin."
                                  )
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                              >
                                <Check
                                  className="w-3.5 h-3.5 shrink-0"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                                <span>Reactivează</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==============================================================
              TAB 6: CATEGORII & ORAȘE (Taxonomie Dinamică v1.5.0)
              ============================================================== */}
          {activeTab === "taxonomy" && (
            <div className="space-y-6">
              {/* Banner informativ dacă Migrația 010 nu a fost rulată încă în Supabase */}
              {taxonomyMigrationMissing && (
                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 sm:p-5 space-y-2">
                  <div className="flex items-center gap-2 text-amber-900 font-display font-bold text-sm">
                    <Info
                      className="w-4 h-4 shrink-0 text-amber-700"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>
                      Mod de previzualizare (date implicite active)
                    </span>
                  </div>
                  <p className="text-xs text-amber-900/90 leading-relaxed">
                    Pentru a salva modificări persistente pe categorii și orașe,
                    rulează fișierul{" "}
                    <code className="font-mono font-semibold bg-white/80 px-1.5 py-0.5 rounded border border-amber-200 break-all">
                      supabase/migrations/010_dynamic_taxonomy.sql
                    </code>{" "}
                    în Supabase SQL Editor.
                  </p>
                </div>
              )}

              {/* Grid responsiv pe 2 secțiuni: Stânga Categorii (7 col) | Dreapta Orașe (5 col) */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* ============================================================
                    SECȚIUNEA A: CATEGORII PLATFORMĂ
                    ============================================================ */}
                <section className="xl:col-span-7 space-y-4 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
                        <Tags
                          className="w-4 h-4 text-ochre shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Categorii Platformă ({categories.length})</span>
                      </h2>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Categoriile active apar imediat în Homepage, Catalog și
                        formularul de listare.
                      </p>
                    </div>
                    {editingCategoryId && (
                      <button
                        type="button"
                        onClick={resetCategoryForm}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors cursor-pointer"
                      >
                        <X
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Anulează editarea</span>
                      </button>
                    )}
                  </div>

                  {/* Formular Adăugare / Editare Categorie */}
                  <form
                    onSubmit={handleSaveCategory}
                    className="bg-slate-50/70 border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink font-display">
                        {editingCategoryId
                          ? "Editează categoria selectată"
                          : "Adaugă o categorie nouă"}
                      </span>
                      {editingCategoryId && (
                        <span className="font-mono text-[11px] text-ochre bg-ochre-light px-2 py-0.5 rounded-md font-semibold">
                          Mod editare
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor="admin-cat-label"
                          className="block text-xs font-semibold text-ink"
                        >
                          Denumire categorie *
                        </label>
                        <input
                          id="admin-cat-label"
                          type="text"
                          required
                          minLength={2}
                          maxLength={80}
                          value={catLabel}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCatLabel(val);
                            if (!editingCategoryId && !catSlugManual) {
                              setCatSlug(slugifyRo(val));
                            }
                          }}
                          placeholder="Ex: Auto & Remorci"
                          className="catalog-input text-base sm:text-xs py-2 bg-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="admin-cat-slug"
                          className="block text-xs font-semibold text-ink"
                        >
                          Slug URL *
                        </label>
                        <input
                          id="admin-cat-slug"
                          type="text"
                          required
                          minLength={2}
                          maxLength={60}
                          value={catSlug}
                          onChange={(e) => {
                            setCatSlugManual(true);
                            setCatSlug(e.target.value.toLowerCase());
                          }}
                          placeholder="Ex: auto-remorci"
                          className="catalog-input text-base sm:text-xs py-2 font-mono bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-6 space-y-1">
                        <label
                          htmlFor="admin-cat-desc"
                          className="block text-xs font-semibold text-ink"
                        >
                          Descriere scurtă
                        </label>
                        <input
                          id="admin-cat-desc"
                          type="text"
                          maxLength={400}
                          value={catDescription}
                          onChange={(e) => setCatDescription(e.target.value)}
                          placeholder="Ex: Remorci auto, platforme, portbagaje plafon, suporți biciclete"
                          className="catalog-input text-base sm:text-xs py-2 bg-white"
                        />
                      </div>

                      <div className="sm:col-span-3 space-y-1">
                        <label
                          htmlFor="admin-cat-order"
                          className="block text-xs font-semibold text-ink"
                        >
                          Ordine afișare
                        </label>
                        <input
                          id="admin-cat-order"
                          type="number"
                          value={catSortOrder}
                          onChange={(e) => setCatSortOrder(e.target.value)}
                          placeholder="90"
                          className="catalog-input text-base sm:text-xs py-2 font-mono bg-white"
                        />
                      </div>

                      <div className="sm:col-span-3 space-y-1">
                        <label
                          htmlFor="admin-cat-commission"
                          className="block text-xs font-semibold text-ink"
                        >
                          Comision (%)
                        </label>
                        <input
                          id="admin-cat-commission"
                          type="number"
                          min={0}
                          max={50}
                          step={0.5}
                          value={catCommissionRate}
                          onChange={(e) => setCatCommissionRate(e.target.value)}
                          placeholder={`Implicit (${defaultCommissionPct}%)`}
                          className="catalog-input text-base sm:text-xs py-2 font-mono bg-white"
                        />
                      </div>
                    </div>

                    {/* Selector Vizual de Iconiță (16 iconițe lucide-react) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          Iconiță categorie
                        </span>
                        <span className="font-mono text-[11px] text-ink-muted">
                          Selectată: {catIconKey}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                        {AVAILABLE_CATEGORY_ICON_KEYS.map((item) => {
                          const IconComp = getCategoryIconComponent(item.key);
                          const isSelected = catIconKey === item.key;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => setCatIconKey(item.key)}
                              title={item.label}
                              aria-label={item.label}
                              aria-pressed={isSelected}
                              className={`h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
                                isSelected
                                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 ring-2 ring-emerald-500/20 shadow-2xs"
                                  : "border-slate-200 bg-white text-ink-muted hover:text-ink hover:border-slate-300"
                              }`}
                            >
                              <IconComp
                                className="w-4 h-4 shrink-0"
                                strokeWidth={1.8}
                                aria-hidden="true"
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={catIsActive}
                          onChange={(e) => setCatIsActive(e.target.checked)}
                          className="w-4 h-4 rounded border-slate-300 accent-ochre cursor-pointer"
                        />
                        <span>Activă în dropdown-uri</span>
                      </label>

                      <div className="flex items-center gap-2">
                        {editingCategoryId && (
                          <button
                            type="button"
                            onClick={resetCategoryForm}
                            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors cursor-pointer"
                          >
                            Anulează editarea
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={
                            busyKey === "cat:create" ||
                            busyKey === `cat:save:${editingCategoryId}`
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {editingCategoryId ? (
                            <Save
                              className="w-3.5 h-3.5 shrink-0"
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                          ) : (
                            <Plus
                              className="w-3.5 h-3.5 shrink-0"
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {editingCategoryId
                              ? "Salvează categoria"
                              : "Adaugă categorie"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </form>

                  {/* Lista categoriilor existente */}
                  <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden divide-y divide-slate-100">
                    {categories.length === 0 ? (
                      <div className="p-6 text-center text-xs text-ink-muted">
                        Nu există categorii definite încă.
                      </div>
                    ) : (
                      categories.map((cat) => {
                        const CatIcon = getCategoryIconComponent(cat.icon_key);
                        const isEditing = editingCategoryId === cat.id;
                        const isBusy =
                          busyKey === `cat:toggle:${cat.id}` ||
                          busyKey === `cat:delete:${cat.id}`;
                        const isConfirmingDelete =
                          confirmDeleteCatId === cat.id;

                        return (
                          <div
                            key={cat.id}
                            className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                              isEditing ? "bg-emerald-50/40" : "hover:bg-slate-50/60"
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                  cat.is_active
                                    ? "bg-ochre-light text-ochre"
                                    : "bg-slate-100 text-ink-muted"
                                }`}
                              >
                                <CatIcon
                                  className="w-4 h-4"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-display font-bold text-sm text-ink truncate">
                                    {cat.label}
                                  </span>
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                                      cat.is_active
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : "bg-slate-100 text-ink-muted border-slate-200"
                                    }`}
                                  >
                                    {cat.is_active ? "Activă" : "Ascunsă"}
                                  </span>
                                  {cat.commission_rate_pct !== null &&
                                  cat.commission_rate_pct !== undefined ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold bg-ochre-light text-ochre border-ochre/30">
                                      {cat.commission_rate_pct}%
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-mono font-medium bg-slate-50 text-ink-muted border-slate-200">
                                      {defaultCommissionPct}% (implicit)
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-muted">
                                  <span>/{cat.slug}</span>
                                  <span>&middot;</span>
                                  <span>Ordine: {cat.sort_order}</span>
                                </div>
                                {cat.description && (
                                  <p className="text-xs text-ink-muted line-clamp-1">
                                    {cat.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => startEditCategory(cat)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-ink text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                <Pencil
                                  className="w-3.5 h-3.5 shrink-0"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                                <span>Editează</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleCategoryActive(cat)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-ink text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {cat.is_active ? (
                                  <>
                                    <EyeOff
                                      className="w-3.5 h-3.5 shrink-0 text-amber-600"
                                      strokeWidth={1.8}
                                      aria-hidden="true"
                                    />
                                    <span>Ascunde</span>
                                  </>
                                ) : (
                                  <>
                                    <Eye
                                      className="w-3.5 h-3.5 shrink-0 text-emerald-600"
                                      strokeWidth={1.8}
                                      aria-hidden="true"
                                    />
                                    <span>Activează</span>
                                  </>
                                )}
                              </button>

                              {isConfirmingDelete ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteCategory(cat.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                  >
                                    Confirmă
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmDeleteCatId(null)}
                                    className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-ink text-xs font-semibold transition-colors cursor-pointer"
                                  >
                                    Nu
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteCatId(cat.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  <Trash2
                                    className="w-3.5 h-3.5 shrink-0"
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                  />
                                  <span>Șterge</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>

                {/* ============================================================
                    SECȚIUNEA B: ORAȘE DISPONIBILE
                    ============================================================ */}
                <section className="xl:col-span-5 space-y-4 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
                        <MapPin
                          className="w-4 h-4 text-ochre shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Orașe Disponibile ({cities.length})</span>
                      </h2>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Orașele active sunt disponibile în căutare, catalog,
                        profil și listarea obiectelor.
                      </p>
                    </div>
                    {editingCityId && (
                      <button
                        type="button"
                        onClick={resetCityForm}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors cursor-pointer"
                      >
                        <X
                          className="w-3.5 h-3.5 shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Anulează</span>
                      </button>
                    )}
                  </div>

                  {/* Formular Adăugare / Editare Oraș */}
                  <form
                    onSubmit={handleSaveCity}
                    className="bg-slate-50/70 border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink font-display">
                        {editingCityId
                          ? "Editează orașul selectat"
                          : "Adaugă un oraș nou"}
                      </span>
                      {editingCityId && (
                        <span className="font-mono text-[11px] text-ochre bg-ochre-light px-2 py-0.5 rounded-md font-semibold">
                          Mod editare
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor="admin-city-name"
                          className="block text-xs font-semibold text-ink"
                        >
                          Nume oraș *
                        </label>
                        <input
                          id="admin-city-name"
                          type="text"
                          required
                          minLength={2}
                          maxLength={60}
                          value={cityName}
                          onChange={(e) => setCityName(e.target.value)}
                          placeholder="Ex: Alba Iulia"
                          className="catalog-input text-base sm:text-xs py-2 bg-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="admin-city-county"
                          className="block text-xs font-semibold text-ink"
                        >
                          Județ (opțional)
                        </label>
                        <input
                          id="admin-city-county"
                          type="text"
                          maxLength={60}
                          value={cityCounty}
                          onChange={(e) => setCityCounty(e.target.value)}
                          placeholder="Ex: Alba"
                          className="catalog-input text-base sm:text-xs py-2 bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div className="space-y-1">
                        <label
                          htmlFor="admin-city-order"
                          className="block text-xs font-semibold text-ink"
                        >
                          Ordine afișare
                        </label>
                        <input
                          id="admin-city-order"
                          type="number"
                          value={citySortOrder}
                          onChange={(e) => setCitySortOrder(e.target.value)}
                          placeholder="90"
                          className="catalog-input text-base sm:text-xs py-2 font-mono bg-white"
                        />
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer select-none pb-2">
                        <input
                          type="checkbox"
                          checked={cityIsActive}
                          onChange={(e) => setCityIsActive(e.target.checked)}
                          className="w-4 h-4 rounded border-slate-300 accent-ochre cursor-pointer"
                        />
                        <span>Activ în dropdown-uri</span>
                      </label>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      {editingCityId && (
                        <button
                          type="button"
                          onClick={resetCityForm}
                          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors cursor-pointer"
                        >
                          Anulează editarea
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={
                          busyKey === "city:create" ||
                          busyKey === `city:save:${editingCityId}`
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {editingCityId ? (
                          <Save
                            className="w-3.5 h-3.5 shrink-0"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        ) : (
                          <Plus
                            className="w-3.5 h-3.5 shrink-0"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {editingCityId ? "Salvează orașul" : "Adaugă oraș"}
                        </span>
                      </button>
                    </div>
                  </form>

                  {/* Lista orașelor existente */}
                  <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden divide-y divide-slate-100">
                    {cities.length === 0 ? (
                      <div className="p-6 text-center text-xs text-ink-muted">
                        Nu există orașe definite încă.
                      </div>
                    ) : (
                      cities.map((city) => {
                        const isEditing = editingCityId === city.id;
                        const isBusy =
                          busyKey === `city:toggle:${city.id}` ||
                          busyKey === `city:delete:${city.id}`;
                        const isConfirmingDelete =
                          confirmDeleteCityId === city.id;

                        return (
                          <div
                            key={city.id}
                            className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                              isEditing ? "bg-emerald-50/40" : "hover:bg-slate-50/60"
                            }`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-display font-bold text-sm text-ink truncate">
                                  {city.name}
                                </span>
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                                    city.is_active
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : "bg-slate-100 text-ink-muted border-slate-200"
                                  }`}
                                >
                                  {city.is_active ? "Activ" : "Ascuns"}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-muted">
                                <span>{city.county || "Fără județ"}</span>
                                <span>&middot;</span>
                                <span>Ordine: {city.sort_order}</span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => startEditCity(city)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-ink text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                <Pencil
                                  className="w-3.5 h-3.5 shrink-0"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                                <span>Editează</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleCityActive(city)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-ink text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {city.is_active ? (
                                  <>
                                    <EyeOff
                                      className="w-3.5 h-3.5 shrink-0 text-amber-600"
                                      strokeWidth={1.8}
                                      aria-hidden="true"
                                    />
                                    <span>Ascunde</span>
                                  </>
                                ) : (
                                  <>
                                    <Eye
                                      className="w-3.5 h-3.5 shrink-0 text-emerald-600"
                                      strokeWidth={1.8}
                                      aria-hidden="true"
                                    />
                                    <span>Activează</span>
                                  </>
                                )}
                              </button>

                              {isConfirmingDelete ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteCity(city.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                  >
                                    Confirmă
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmDeleteCityId(null)}
                                    className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-ink text-xs font-semibold transition-colors cursor-pointer"
                                  >
                                    Nu
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteCityId(city.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  <Trash2
                                    className="w-3.5 h-3.5 shrink-0"
                                    strokeWidth={1.8}
                                    aria-hidden="true"
                                  />
                                  <span>Șterge</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ==============================================================
              TAB 7: AUDIT LOG (Filtre, Export CSV & Jurnal cronologic)
              ============================================================== */}
          {activeTab === "audit" && (
            <div className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                  <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-xs">
                    <Search
                      className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Filtrează după admin, acțiune, țintă sau detalii..."
                      className="catalog-input pl-9 text-base sm:text-xs py-2"
                    />
                  </div>

                  <select
                    aria-label="Filtrează după acțiune"
                    value={auditActionFilter}
                    onChange={(e) => setAuditActionFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium text-ink focus:border-ochre focus:outline-none"
                  >
                    <option value="all">Toate acțiunile</option>
                    {auditActionOptions.map((act) => (
                      <option key={act} value={act}>
                        {act}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filtrează după tip țintă"
                    value={auditTargetFilter}
                    onChange={(e) => setAuditTargetFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium text-ink focus:border-ochre focus:outline-none"
                  >
                    <option value="all">Toate tipurile țintă</option>
                    {auditTargetOptions.map((tgt) => (
                      <option key={tgt} value={tgt}>
                        {tgt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <span className="font-mono text-[11px] text-ink-muted">
                    Afișate: {filteredAuditLogs.length} / {auditLogs.length}
                  </span>
                  <button
                    type="button"
                    disabled={filteredAuditLogs.length === 0}
                    onClick={handleExportAuditCsv}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    <Download
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Export CSV Audit Log</span>
                  </button>
                </div>
              </div>

              {filteredAuditLogs.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-sm text-ink-muted">
                  {auditLogs.length === 0
                    ? "Jurnalul de audit este gol. Orice acțiune efectuată din acest panou va fi înregistrată cronologic aici."
                    : "Nicio înregistrare din jurnalul de audit nu corespunde filtrelor selectate."}
                </div>
              ) : (
                <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                  <div className="inline-block min-w-full align-middle rounded-xl border border-slate-200/90 overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-ink-muted font-mono uppercase text-[11px]">
                          <th className="py-2.5 px-3">Data &amp; Ora</th>
                          <th className="py-2.5 px-3">Administrator</th>
                          <th className="py-2.5 px-3">Acțiune</th>
                          <th className="py-2.5 px-3">Țintă</th>
                          <th className="py-2.5 px-3">Detalii</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {filteredAuditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                              {formatDateTimeRo(log.created_at)}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className="font-semibold text-ink">
                                {log.admin_name ||
                                  `Admin ${log.admin_id.slice(0, 8)}…`}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className="font-mono font-semibold text-ochre bg-ochre-light px-2 py-0.5 rounded-md">
                                {log.action}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-ink whitespace-nowrap">
                              <span className="text-ink-muted">
                                {log.target_type}:
                              </span>{" "}
                              {log.target_type === "profile" &&
                              log.target_id.length >= 32 ? (
                                <Link
                                  href={`/admin/utilizatori/${log.target_id}`}
                                  className="font-semibold text-ink hover:text-ochre hover:underline"
                                  title={`Vezi contul utilizatorului ${log.target_id}`}
                                >
                                  {log.target_id.slice(0, 12)}…
                                </Link>
                              ) : log.target_type === "listing" &&
                                log.target_id.length >= 32 ? (
                                <Link
                                  href={`/obiect/${log.target_id}`}
                                  className="font-semibold text-ink hover:text-ochre hover:underline"
                                  title={`Vezi anunțul ${log.target_id}`}
                                >
                                  {log.target_id.slice(0, 12)}…
                                </Link>
                              ) : (
                                <>
                                  {log.target_id.slice(0, 12)}
                                  {log.target_id.length > 12 ? "…" : ""}
                                </>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-ink-muted max-w-md break-all">
                              {log.details && Object.keys(log.details).length > 0
                                ? JSON.stringify(log.details)
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==============================================================
              TAB 8: SETĂRI PLATFORMĂ (Configurare globală Super-Admin)
              ============================================================== */}
          {activeTab === "settings" && (
            <AdminSettingsTab
              initialSettings={platformSettings}
              categories={data.categories}
              migration011Missing={Boolean(migration011Missing)}
              onSaved={() => router.refresh()}
            />
          )}

          {/* ==============================================================
              TAB 9: MARKETING & GROWTH HUB (Campanii, Cupoane, UTM)
              ============================================================== */}
          {activeTab === "marketing" && (
            <AdminMarketingTab
              initialData={marketingData}
              categories={data.categories}
              cities={data.cities}
              platformSettings={platformSettings}
              onOpenSettingsTab={() => setActiveTab("settings")}
              onRefresh={() => router.refresh()}
            />
          )}
        </div>
      </div>

      {/* Modal Editare Rapidă Anunț */}
      {editingListing && (
        <AdminListingEditModal
          listing={editingListing}
          categories={categories}
          cities={cities}
          onClose={() => setEditingListing(null)}
          onSaved={(msg) => {
            setEditingListing(null);
            setFeedback({ type: "success", text: msg });
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
