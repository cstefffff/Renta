"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Link2,
  MailCheck,
  Megaphone,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Send,
  Settings,
  Sparkles,
  TicketPercent,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  adminDeletePromoCodeAction,
  adminSavePromoCodeAction,
  adminSendMarketingCampaignAction,
  adminTogglePromoCodeAction,
} from "@/app/actions/marketing";
import {
  MARKETING_TEMPLATES,
  buildMarketingUtmUrl,
  normalizePromoCode,
  type MarketingTemplate,
} from "@/lib/marketing/promo";
import type {
  AdminMarketingData,
  MarketingAudienceSegment,
  MarketingChannel,
  MarketingDeliveryMode,
  PlatformCategory,
  PlatformCity,
  PlatformSettings,
  PromoCodeRecord,
  PromoDiscountType,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA — Tab #9: Marketing & Growth Hub (`components/admin/AdminMarketingTab.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Componentă Client (`"use client"`) echivalentă cu un modul complet
 *   `MarketingHubView` din Spring MVC, care consumă DTO-ul pre-încărcat pe server
 *   `initialData: AdminMarketingData` și apelează Server Actions protejate din
 *   `app/actions/marketing.ts`.
 * - Filtrarea audienței pentru preview-ul live de destinatari și pentru exportul
 *   CSV folosește `useMemo` (un cache în memorie recalculat automat doar când se
 *   schimbă segmentul, orașul sau bifa GDPR).
 * - După fiecare mutație (salvare/activare/ștergere cupon sau trimitere campanie),
 *   invocăm callback-ul `onRefresh()` (`router.refresh()`) pentru a reîncărca
 *   datele reale din PostgreSQL / Supabase.
 */
interface AdminMarketingTabProps {
  initialData: AdminMarketingData;
  categories: PlatformCategory[];
  cities: PlatformCity[];
  platformSettings: PlatformSettings;
  onOpenSettingsTab?: () => void;
  onRefresh: () => void;
}

const SEGMENT_LABELS: Record<MarketingAudienceSegment, string> = {
  all: "Toți utilizatorii",
  individual: "Doar Personal",
  company: "Doar Business",
  active_owners: "Proprietari cu anunțuri active",
  city: "După oraș",
};

const CHANNEL_LABELS: Record<MarketingChannel, string> = {
  both: "In-App + Email",
  in_app: "Doar Notificare In-App",
  email: "Doar Email",
};

const DELIVERY_MODE_META: Record<
  MarketingDeliveryMode,
  { label: string; badgeClass: string }
> = {
  resend: {
    label: "Resend Live",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  sandbox: {
    label: "Sandbox",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  in_app_only: {
    label: "Doar In-App",
    badgeClass: "bg-slate-100 text-ink-muted border-slate-200",
  },
};

const UTM_DESTINATION_PRESETS = [
  { value: "/catalog", label: "Catalog public (/catalog)" },
  { value: "/", label: "Pagina principală (/)" },
  { value: "/inregistrare", label: "Înregistrare cont (/inregistrare)" },
  { value: "/listarile-mele/nou", label: "Listează obiect (/listarile-mele/nou)" },
  { value: "__custom__", label: "Cale personalizată..." },
] as const;

const UTM_SOURCE_OPTIONS = [
  { value: "facebook", label: "Facebook (facebook)" },
  { value: "instagram", label: "Instagram (instagram)" },
  { value: "tiktok", label: "TikTok (tiktok)" },
  { value: "google", label: "Google Ads (google)" },
  { value: "newsletter", label: "Newsletter (newsletter)" },
] as const;

const UTM_MEDIUM_OPTIONS = [
  { value: "social", label: "Social organic / paid (social)" },
  { value: "cpc", label: "Cost per Click (cpc)" },
  { value: "email", label: "Email Marketing (email)" },
  { value: "influencer", label: "Influencer / Parteneri (influencer)" },
] as const;

function formatDateTimeRo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString("ro-RO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDateShortRo(iso: string | null | undefined): string {
  if (!iso) return "Fără expirare";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function isoToDateInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

/**
 * Helper pur pentru exportul CSV cu BOM UTF-8 (compatibil Excel / Meta Ads /
 * Brevo / Mailchimp cu diacritice românești corecte).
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

export function AdminMarketingTab({
  initialData,
  categories,
  cities,
  platformSettings,
  onOpenSettingsTab,
  onRefresh,
}: AdminMarketingTabProps) {
  // Feedback global pentru acțiunile din tab-ul Marketing
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // ==========================================================================
  // STARE CARD 1: Campanii Broadcast (In-App & Email)
  // ==========================================================================
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [audienceSegment, setAudienceSegment] =
    useState<MarketingAudienceSegment>("all");
  const [audienceCity, setAudienceCity] = useState<string>(
    cities[0]?.name || initialData.audienceStats.byCity[0]?.city || "București"
  );
  const [channel, setChannel] = useState<MarketingChannel>("both");
  const [respectOptIn, setRespectOptIn] = useState<boolean>(true);
  const [campaignTitle, setCampaignTitle] = useState<string>("");
  const [campaignSubject, setCampaignSubject] = useState<string>("");
  const [campaignBody, setCampaignBody] = useState<string>("");
  const [campaignCtaLabel, setCampaignCtaLabel] = useState<string>("");
  const [campaignCtaUrl, setCampaignCtaUrl] = useState<string>("/catalog");
  const [showEmailPreview, setShowEmailPreview] = useState<boolean>(false);
  const [confirmSendCampaign, setConfirmSendCampaign] =
    useState<boolean>(false);

  // ==========================================================================
  // STARE CARD 2: Coduri Promoționale & Cupoane
  // ==========================================================================
  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [promoCode, setPromoCode] = useState<string>("");
  const [promoDescription, setPromoDescription] = useState<string>("");
  const [promoDiscountType, setPromoDiscountType] =
    useState<PromoDiscountType>("percent");
  const [promoDiscountValue, setPromoDiscountValue] = useState<string>("10");
  const [promoMinOrderRon, setPromoMinOrderRon] = useState<string>("0");
  const [promoMaxUses, setPromoMaxUses] = useState<string>("");
  const [promoCategorySlug, setPromoCategorySlug] = useState<string>("");
  const [promoExpiresDate, setPromoExpiresDate] = useState<string>("");
  const [promoIsActive, setPromoIsActive] = useState<boolean>(true);
  const [confirmDeletePromoId, setConfirmDeletePromoId] = useState<
    string | null
  >(null);

  // ==========================================================================
  // STARE CARD 3: Generator Link-uri UTM
  // ==========================================================================
  const [utmDestinationPreset, setUtmDestinationPreset] =
    useState<string>("/catalog");
  const [utmCustomPath, setUtmCustomPath] = useState<string>(
    "/catalog?category=foto-video"
  );
  const [utmSource, setUtmSource] = useState<string>("facebook");
  const [utmMedium, setUtmMedium] = useState<string>("social");
  const [utmCampaign, setUtmCampaign] = useState<string>("lansare-primavara");
  const [utmContent, setUtmContent] = useState<string>("");
  const [copiedUtm, setCopiedUtm] = useState<boolean>(false);

  // Lista unificată de orașe (din taxonomie + din audiența existentă)
  const availableCityNames = useMemo(() => {
    const names = new Set<string>();
    for (const c of cities) {
      if (c.name.trim()) names.add(c.name.trim());
    }
    for (const stat of initialData.audienceStats.byCity) {
      if (stat.city.trim()) names.add(stat.city.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, "ro"));
  }, [cities, initialData.audienceStats.byCity]);

  // Hartă slug -> denumire categorie pentru afișare lizibilă în tabelul de cupoane
  const categoryLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.slug.toLowerCase(), cat.label);
    }
    return map;
  }, [categories]);

  // Destinatarii eligibili calculați live din `audienceRows` (identic cu filtrarea server-side)
  const eligibleRecipients = useMemo(() => {
    const cleanCity = audienceCity.trim().toLowerCase();
    return initialData.audience.audienceRows.filter((user) => {
      if (respectOptIn && user.marketing_opt_in === false) {
        return false;
      }
      switch (audienceSegment) {
        case "all":
          return true;
        case "individual":
          return user.account_type === "individual";
        case "company":
          return user.account_type === "company";
        case "active_owners":
          return user.has_active_listings;
        case "city":
          return (
            cleanCity.length > 0 &&
            user.city.trim().toLowerCase() === cleanCity
          );
        default:
          return false;
      }
    });
  }, [
    initialData.audience.audienceRows,
    audienceSegment,
    audienceCity,
    respectOptIn,
  ]);

  // Calcul procent Opt-In pentru KPI 2
  const optInPercent = useMemo(() => {
    const total = initialData.audience.totalAudienceCount;
    if (total <= 0) return 0;
    return Math.round((initialData.audience.optedInCount / total) * 100);
  }, [
    initialData.audience.totalAudienceCount,
    initialData.audience.optedInCount,
  ]);

  // URL UTM generat în timp real
  const generatedUtmUrl = useMemo(() => {
    const path =
      utmDestinationPreset === "__custom__"
        ? utmCustomPath.trim() || "/"
        : utmDestinationPreset;
    return buildMarketingUtmUrl({
      path,
      source: utmSource,
      medium: utmMedium,
      campaign: utmCampaign,
      content: utmContent,
    });
  }, [
    utmDestinationPreset,
    utmCustomPath,
    utmSource,
    utmMedium,
    utmCampaign,
    utmContent,
  ]);

  // --- Handlere Card 1 (Campanii) ---
  function handleApplyTemplate(template: MarketingTemplate) {
    setActiveTemplateId(template.id);
    setCampaignTitle(template.title);
    setCampaignSubject(template.subject);
    setCampaignBody(template.body);
    setCampaignCtaLabel(template.ctaLabel);
    setCampaignCtaUrl(template.ctaUrl);
    setChannel(template.recommendedChannel);
    setAudienceSegment(template.recommendedSegment);
    setConfirmSendCampaign(false);
    setFeedback(null);
  }

  function handleExportAudienceCsv() {
    if (eligibleRecipients.length === 0) {
      setFeedback({
        type: "error",
        text: "Nu există destinatari în segmentul selectat pentru export CSV.",
      });
      return;
    }

    exportRowsToCsv(
      `renta-audienta-marketing-${audienceSegment}-${todayStamp()}.csv`,
      [
        "Nume",
        "Email",
        "Tip Cont",
        "Oras",
        "Opt-In Marketing",
        "Proprietar Activ",
      ],
      eligibleRecipients.map((u) => [
        u.full_name,
        u.email ?? "",
        u.account_type === "company" ? "Business" : "Personal",
        u.city,
        u.marketing_opt_in ? "Da" : "Nu",
        u.has_active_listings ? "Da" : "Nu",
      ])
    );

    setFeedback({
      type: "success",
      text: `Audiența filtrată (${eligibleRecipients.length} ${
        eligibleRecipients.length === 1 ? "contact" : "contacte"
      }) a fost exportată în format CSV.`,
    });
  }

  function handleRequestSendCampaign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (campaignTitle.trim().length < 2) {
      setFeedback({
        type: "error",
        text: "Completează titlul campaniei (minim 2 caractere).",
      });
      return;
    }
    if (campaignBody.trim().length < 2) {
      setFeedback({
        type: "error",
        text: "Completează mesajul campaniei (minim 2 caractere).",
      });
      return;
    }
    if (eligibleRecipients.length === 0) {
      setFeedback({
        type: "error",
        text: "Nu există destinatari eligibili în segmentul curent.",
      });
      return;
    }

    setConfirmSendCampaign(true);
  }

  async function handleConfirmSendCampaign() {
    setBusyKey("campaign:send");
    setFeedback(null);

    try {
      const res = await adminSendMarketingCampaignAction({
        title: campaignTitle.trim(),
        subject: campaignSubject.trim() || campaignTitle.trim(),
        body: campaignBody.trim(),
        ctaLabel: campaignCtaLabel.trim() || null,
        ctaUrl: campaignCtaUrl.trim() || null,
        channel,
        audienceSegment,
        audienceCity: audienceSegment === "city" ? audienceCity : null,
        respectOptIn,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: res.message || "Campania a fost trimisă cu succes.",
        });
        setConfirmSendCampaign(false);
        onRefresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut trimite campania de marketing.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Eroare neașteptată la trimiterea campaniei de marketing.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handlere Card 2 (Cupoane Promoționale) ---
  function resetPromoForm() {
    setEditingPromoId(null);
    setPromoCode("");
    setPromoDescription("");
    setPromoDiscountType("percent");
    setPromoDiscountValue("10");
    setPromoMinOrderRon("0");
    setPromoMaxUses("");
    setPromoCategorySlug("");
    setPromoExpiresDate("");
    setPromoIsActive(true);
  }

  function startEditPromo(promo: PromoCodeRecord) {
    setEditingPromoId(promo.id);
    setPromoCode(promo.code);
    setPromoDescription(promo.description ?? "");
    setPromoDiscountType(promo.discount_type);
    setPromoDiscountValue(String(promo.discount_value));
    setPromoMinOrderRon(String(promo.min_order_ron ?? 0));
    setPromoMaxUses(promo.max_uses !== null ? String(promo.max_uses) : "");
    setPromoCategorySlug(promo.category_slug ?? "");
    setPromoExpiresDate(isoToDateInput(promo.expires_at));
    setPromoIsActive(promo.is_active);
    setConfirmDeletePromoId(null);
    setFeedback(null);
  }

  async function handleSavePromo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const normalized = normalizePromoCode(promoCode);
    if (normalized.length < 3) {
      setFeedback({
        type: "error",
        text: "Codul promoțional trebuie să conțină cel puțin 3 caractere alfanumerice (ex. RENTA10).",
      });
      return;
    }

    const parsedValue = Number(promoDiscountValue);
    if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
      setFeedback({
        type: "error",
        text: "Valoarea reducerii trebuie să fie un număr pozitiv.",
      });
      return;
    }

    const parsedMinOrder =
      promoMinOrderRon.trim() === "" ? 0 : Number(promoMinOrderRon);
    const parsedMaxUses =
      promoMaxUses.trim() === "" ? null : Math.trunc(Number(promoMaxUses));

    // Dacă adminul a ales o dată calendaristică, facem cuponul valabil până la 23:59:59 UTC
    const expiresAtIso = promoExpiresDate.trim()
      ? `${promoExpiresDate.trim()}T23:59:59.000Z`
      : null;

    setBusyKey("promo:save");
    try {
      const res = await adminSavePromoCodeAction({
        id: editingPromoId,
        code: normalized,
        description: promoDescription.trim(),
        discountType: promoDiscountType,
        discountValue: parsedValue,
        minOrderRon: Number.isFinite(parsedMinOrder) ? parsedMinOrder : 0,
        maxUses: parsedMaxUses,
        categorySlug: promoCategorySlug.trim() || null,
        expiresAt: expiresAtIso,
        isActive: promoIsActive,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            (editingPromoId
              ? `Codul „${normalized}” a fost actualizat.`
              : `Codul „${normalized}” a fost creat.`),
        });
        resetPromoForm();
        onRefresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut salva codul promoțional.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Eroare neașteptată la salvarea codului promoțional.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTogglePromo(promo: PromoCodeRecord) {
    setBusyKey(`promo:toggle:${promo.id}`);
    setFeedback(null);
    try {
      const res = await adminTogglePromoCodeAction(promo.id, !promo.is_active);
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: res.message || "Starea codului promoțional a fost actualizată.",
        });
        onRefresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut actualiza starea codului promoțional.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Eroare neașteptată la schimbarea stării cuponului.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeletePromo(promoId: string) {
    setBusyKey(`promo:delete:${promoId}`);
    setFeedback(null);
    try {
      const res = await adminDeletePromoCodeAction(promoId);
      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text: res.message || "Codul promoțional a fost procesat.",
        });
        setConfirmDeletePromoId(null);
        if (editingPromoId === promoId) {
          resetPromoForm();
        }
        onRefresh();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut șterge codul promoțional.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Eroare neașteptată la ștergerea codului promoțional.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  // --- Handler Card 3 (Copiere URL UTM) ---
  async function handleCopyUtmUrl() {
    try {
      await navigator.clipboard.writeText(generatedUtmUrl);
      setCopiedUtm(true);
      window.setTimeout(() => setCopiedUtm(false), 2000);
    } catch {
      setFeedback({
        type: "error",
        text: "Nu am putut accesa clipboard-ul. Copiază manual link-ul generat.",
      });
    }
  }

  const nowMs = Date.now();

  return (
    <div className="space-y-6">
      {/* Banner discret dacă Migrația 012 nu a fost încă rulată */}
      {initialData.migration012Missing && (
        <div
          role="status"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5 space-y-2"
        >
          <div className="flex items-center gap-2 text-amber-900 font-display font-bold text-sm">
            <AlertTriangle
              className="w-4 h-4 text-amber-700 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>
              Migrația SQL 012 (Marketing &amp; Growth Hub) nu este încă
              aplicată în Supabase
            </span>
          </div>
          <p className="text-xs text-amber-900/90 leading-relaxed">
            Pentru a salva coduri promoționale, a trimite campanii broadcast și
            a înregistra preferințele GDPR{" "}
            <code className="font-mono font-semibold">marketing_opt_in</code>,
            rulează fișierul{" "}
            <code className="font-mono font-semibold bg-amber-100/80 px-1.5 py-0.5 rounded">
              supabase/migrations/012_marketing_hub.sql
            </code>{" "}
            în Supabase SQL Editor, apoi reîmprospătează pagina.
          </p>
        </div>
      )}

      {/* Feedback global de acțiune */}
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === "success" ? (
              <CheckCircle2
                className="w-4 h-4 shrink-0 text-emerald-600"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="w-4 h-4 shrink-0 text-rose-600"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            )}
            <span className="leading-relaxed">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 transition-colors cursor-pointer shrink-0"
            aria-label="Închide mesajul"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ====================================================================
          BANDĂ 4 CARDURI KPI MARKETING
          ==================================================================== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* KPI 1: Audiență totală */}
        <div className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              Audiență totală
            </span>
            <span className="w-8 h-8 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0">
              <Users
                className="w-4 h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
          </div>
          <div className="font-display text-2xl font-extrabold text-ink leading-none tabular-nums">
            {initialData.audience.totalAudienceCount}
          </div>
          <p className="text-[11px] text-ink-muted">
            <strong className="text-ink font-semibold">
              {initialData.audience.activeOwnersCount}
            </strong>{" "}
            proprietari cu anunțuri active
          </p>
        </div>

        {/* KPI 2: Abonați Marketing (Opt-In) */}
        <div className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              Abonați Marketing (Opt-In)
            </span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <MailCheck
                className="w-4 h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
          </div>
          <div className="font-display text-2xl font-extrabold text-ink leading-none tabular-nums">
            {initialData.audience.optedInCount}
          </div>
          <p className="text-[11px] text-ink-muted">
            <strong className="text-emerald-700 font-semibold">
              {optInPercent}%
            </strong>{" "}
            rată de consimțământ GDPR
          </p>
        </div>

        {/* KPI 3: Campanii trimise */}
        <div className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              Campanii trimise
            </span>
            <span className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <Megaphone
                className="w-4 h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
          </div>
          <div className="font-display text-2xl font-extrabold text-ink leading-none tabular-nums">
            {initialData.campaigns.length}
          </div>
          <p className="text-[11px] text-ink-muted">
            Mod livrare:{" "}
            <strong
              className={
                initialData.resendConfigured
                  ? "text-emerald-700 font-semibold"
                  : "text-amber-700 font-semibold"
              }
            >
              {initialData.resendConfigured ? "Resend Live" : "Sandbox + In-App"}
            </strong>
          </p>
        </div>

        {/* KPI 4: Cupoane active */}
        <div className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              Cupoane active
            </span>
            <span className="w-8 h-8 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0">
              <TicketPercent
                className="w-4 h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
          </div>
          <div className="font-display text-2xl font-extrabold text-ink leading-none tabular-nums">
            {initialData.promoStats.activeCodes}
          </div>
          <p className="text-[11px] text-ink-muted">
            <strong className="text-ink font-semibold">
              {initialData.promoStats.totalRedemptions}
            </strong>{" "}
            utilizări totale
            {initialData.promoStats.totalDiscountGivenRon > 0
              ? ` · ${initialData.promoStats.totalDiscountGivenRon.toFixed(0)} RON reduși`
              : ""}
          </p>
        </div>
      </div>

      {/* ====================================================================
          CARD 1: CAMPANII EMAIL & NOTIFICĂRI IN-APP (BROADCAST)
          ==================================================================== */}
      <section className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-ink">
                Campanii Email &amp; Notificări In-App (Broadcast)
              </h2>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  initialData.resendConfigured
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
              >
                {initialData.resendConfigured
                  ? "Resend Live activ"
                  : "Email Sandbox + In-App real"}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              Segmentează utilizatorii eligibili, încarcă un șablon rapid și
              trimite campanii promoționale sau anunțuri direct în cont și pe
              email.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportAudienceCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors cursor-pointer"
          >
            <Download
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Export Audiență CSV ({eligibleRecipients.length})</span>
          </button>
        </div>

        {/* 4 Șabloane 1-click din MARKETING_TEMPLATES */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Sparkles
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Șabloane rapide (completare 1-click)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {MARKETING_TEMPLATES.map((tpl) => {
              const isSelected = activeTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleApplyTemplate(tpl)}
                  className={`text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1 ${
                    isSelected
                      ? "border-ochre bg-ochre-light/40 shadow-2xs"
                      : "border-slate-200/90 bg-slate-50/50 hover:bg-white hover:border-ochre/40"
                  }`}
                >
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-slate-200/80 text-[10px] font-mono font-semibold text-ochre">
                    {tpl.badge}
                  </span>
                  <div className="text-xs font-bold text-ink leading-snug">
                    {tpl.name}
                  </div>
                  <div className="text-[11px] text-ink-muted line-clamp-1">
                    {SEGMENT_LABELS[tpl.recommendedSegment]} &middot;{" "}
                    {CHANNEL_LABELS[tpl.recommendedChannel]}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleRequestSendCampaign} className="space-y-4">
          {/* Rând 1: Segment audiență + Oraș (condiționat) + Canal livrare */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="mkt-segment"
                className="block text-xs font-semibold text-ink"
              >
                Segment audiență
              </label>
              <select
                id="mkt-segment"
                value={audienceSegment}
                onChange={(e) => {
                  setAudienceSegment(
                    e.target.value as MarketingAudienceSegment
                  );
                  setConfirmSendCampaign(false);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              >
                <option value="all">Toți utilizatorii</option>
                <option value="individual">Doar Personal</option>
                <option value="company">Doar Business</option>
                <option value="active_owners">
                  Proprietari cu anunțuri active
                </option>
                <option value="city">După oraș</option>
              </select>
            </div>

            {audienceSegment === "city" && (
              <div className="space-y-1.5">
                <label
                  htmlFor="mkt-city"
                  className="block text-xs font-semibold text-ink"
                >
                  Oraș țintă
                </label>
                <select
                  id="mkt-city"
                  value={audienceCity}
                  onChange={(e) => {
                    setAudienceCity(e.target.value);
                    setConfirmSendCampaign(false);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
                >
                  {availableCityNames.length === 0 ? (
                    <option value="București">București</option>
                  ) : (
                    availableCityNames.map((cityName) => (
                      <option key={cityName} value={cityName}>
                        {cityName}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="mkt-channel"
                className="block text-xs font-semibold text-ink"
              >
                Canal livrare
              </label>
              <select
                id="mkt-channel"
                value={channel}
                onChange={(e) => {
                  setChannel(e.target.value as MarketingChannel);
                  setConfirmSendCampaign(false);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              >
                <option value="both">In-App + Email</option>
                <option value="in_app">Doar Notificare In-App</option>
                <option value="email">Doar Email</option>
              </select>
            </div>
          </div>

          {/* Bandă GDPR + contor live destinatari eligibili */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-ink font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={respectOptIn}
                onChange={(e) => {
                  setRespectOptIn(e.target.checked);
                  setConfirmSendCampaign(false);
                }}
                className="w-4 h-4 rounded border-slate-300 accent-ochre cursor-pointer"
              />
              <span>
                Respectă preferința GDPR{" "}
                <code className="font-mono text-[11px] text-ink-muted">
                  marketing_opt_in
                </code>
              </span>
            </label>

            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                eligibleRecipients.length > 0
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-slate-100 text-ink-muted border-slate-200"
              }`}
            >
              <Users
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="tabular-nums">
                {eligibleRecipients.length}{" "}
                {eligibleRecipients.length === 1
                  ? "destinatar eligibil"
                  : "destinatari eligibili"}
              </span>
            </span>
          </div>

          {/* Rând 2: Titlu & Subiect email */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="mkt-title"
                className="block text-xs font-semibold text-ink"
              >
                Titlu campanie *
              </label>
              <input
                id="mkt-title"
                type="text"
                maxLength={140}
                value={campaignTitle}
                onChange={(e) => setCampaignTitle(e.target.value)}
                placeholder="Ex: 15% reducere la închirierile de weekend"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mkt-subject"
                className="block text-xs font-semibold text-ink"
              >
                Subiect email
              </label>
              <input
                id="mkt-subject"
                type="text"
                maxLength={180}
                value={campaignSubject}
                onChange={(e) => setCampaignSubject(e.target.value)}
                placeholder="Implicit preia titlul campaniei"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>
          </div>

          {/* Rând 3: Mesaj */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="mkt-body"
                className="block text-xs font-semibold text-ink"
              >
                Mesaj campanie *
              </label>
              <span className="font-mono text-[11px] text-ink-muted">
                {campaignBody.length} / 2000
              </span>
            </div>
            <textarea
              id="mkt-body"
              rows={4}
              maxLength={2000}
              value={campaignBody}
              onChange={(e) => setCampaignBody(e.target.value)}
              placeholder="Scrie mesajul clar și concis al campaniei pentru utilizatorii RentA..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15 resize-y"
            />
          </div>

          {/* Rând 4: CTA Label & URL */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="mkt-cta-label"
                className="block text-xs font-semibold text-ink"
              >
                Text buton CTA (opțional)
              </label>
              <input
                id="mkt-cta-label"
                type="text"
                maxLength={60}
                value={campaignCtaLabel}
                onChange={(e) => setCampaignCtaLabel(e.target.value)}
                placeholder="Ex: Explorează catalogul"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mkt-cta-url"
                className="block text-xs font-semibold text-ink"
              >
                Link destinație (opțional, ex. /catalog)
              </label>
              <input
                id="mkt-cta-url"
                type="text"
                value={campaignCtaUrl}
                onChange={(e) => setCampaignCtaUrl(e.target.value)}
                placeholder="/catalog"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>
          </div>

          {/* Toggle Previzualizare Email */}
          {showEmailPreview && (
            <div className="rounded-2xl border border-slate-200/90 bg-slate-100/80 p-4 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                <span className="font-semibold text-ink">
                  Previzualizare Email HTML RentA
                </span>
                <span className="font-mono">
                  Subiect:{" "}
                  <strong className="text-ink">
                    {campaignSubject.trim() ||
                      campaignTitle.trim() ||
                      "(fără subiect)"}
                  </strong>
                </span>
              </div>

              <div className="max-w-lg mx-auto rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
                {/* Header Emerald Teal identic cu template-ul Resend (`#109E82`) */}
                <div className="bg-[#109E82] px-6 py-4 flex items-center justify-between">
                  <span className="font-display font-extrabold text-white text-base tracking-tight">
                    RentA
                  </span>
                  <span className="text-[11px] text-white/85 font-medium">
                    Notificare oficială
                  </span>
                </div>

                <div className="p-6 space-y-4">
                  <h3 className="font-display text-lg font-bold text-ink leading-snug">
                    {campaignTitle.trim() || "Titlul campaniei tale apare aici"}
                  </h3>
                  <p className="text-xs sm:text-sm text-ink-muted leading-relaxed whitespace-pre-line">
                    {campaignBody.trim() ||
                      "Conținutul mesajului tău promoțional sau de informare va fi afișat în această zonă."}
                  </p>

                  {campaignCtaLabel.trim() && campaignCtaUrl.trim() && (
                    <div className="pt-1">
                      <span className="inline-flex items-center px-4 py-2.5 rounded-lg bg-[#109E82] text-white text-xs font-semibold">
                        {campaignCtaLabel.trim()}
                      </span>
                      <div className="mt-1.5 font-mono text-[10px] text-ink-muted">
                        Destinație: {campaignCtaUrl.trim()}
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-slate-50 border-t border-slate-100 px-6 py-3 text-[10px] text-ink-muted leading-relaxed">
                  Primești acest mesaj deoarece ai un cont activ pe RentA
                  {respectOptIn
                    ? " și opțiunea de comunicări promoționale activată în /profil."
                    : "."}
                </div>
              </div>
            </div>
          )}

          {/* Bară acțiuni + confirmare scurtă inline */}
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowEmailPreview((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors cursor-pointer"
            >
              {showEmailPreview ? (
                <EyeOff
                  className="w-3.5 h-3.5 text-ochre shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              ) : (
                <Eye
                  className="w-3.5 h-3.5 text-ochre shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              )}
              <span>
                {showEmailPreview
                  ? "Ascunde previzualizarea"
                  : "Previzualizare Email"}
              </span>
            </button>

            {confirmSendCampaign ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-ochre/40 bg-ochre-light/40 px-3.5 py-2">
                <span className="text-xs font-semibold text-ink">
                  Confirmi trimiterea către{" "}
                  <strong className="text-ochre tabular-nums">
                    {eligibleRecipients.length}
                  </strong>{" "}
                  {eligibleRecipients.length === 1
                    ? "destinatar"
                    : "destinatari"}
                  ?
                </span>
                <button
                  type="button"
                  onClick={handleConfirmSendCampaign}
                  disabled={busyKey === "campaign:send"}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Send
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>
                    {busyKey === "campaign:send"
                      ? "Se trimite..."
                      : "Confirmă trimiterea"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSendCampaign(false)}
                  disabled={busyKey === "campaign:send"}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors cursor-pointer"
                >
                  Anulează
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={
                  busyKey === "campaign:send" || eligibleRecipients.length === 0
                }
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-ochre hover:bg-ochre-hover disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
              >
                <Send
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Trimite campania</span>
              </button>
            )}
          </div>
        </form>
      </section>

      {/* ====================================================================
          CARD 2: CODURI PROMOȚIONALE & CUPOANE DE REDUCERE
          ==================================================================== */}
      <section className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-ink">
              Coduri Promoționale &amp; Cupoane de Reducere
            </h2>
            <p className="text-xs text-ink-muted">
              Creează reduceri procentuale sau fixe validate automat pe server
              în formularul de rezervare (`BookingWidget`).
            </p>
          </div>
          <span className="font-mono text-xs text-ink-muted bg-slate-100 px-2.5 py-1 rounded-lg">
            Total cupoane: {initialData.promoCodes.length}
          </span>
        </div>

        {/* Formular compact creare / editare cupon */}
        <form
          onSubmit={handleSavePromo}
          className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <TicketPercent
                className="w-4 h-4 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>
                {editingPromoId
                  ? `Editează cuponul „${promoCode}”`
                  : "Creează cod promoțional nou"}
              </span>
            </div>
            {editingPromoId && (
              <button
                type="button"
                onClick={resetPromoForm}
                className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
              >
                <X
                  className="w-3.5 h-3.5"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Anulează editarea</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Cod */}
            <div className="space-y-1">
              <label
                htmlFor="promo-code"
                className="block text-[11px] font-semibold text-ink"
              >
                Cod promoțional *
              </label>
              <input
                id="promo-code"
                type="text"
                maxLength={32}
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="Ex: RENTA10"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono font-bold uppercase text-ink placeholder:font-normal placeholder:text-ink-muted/70 focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>

            {/* Tip reducere */}
            <div className="space-y-1">
              <label
                htmlFor="promo-type"
                className="block text-[11px] font-semibold text-ink"
              >
                Tip reducere *
              </label>
              <select
                id="promo-type"
                value={promoDiscountType}
                onChange={(e) =>
                  setPromoDiscountType(e.target.value as PromoDiscountType)
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              >
                <option value="percent">Procent (%)</option>
                <option value="fixed">Sumă fixă (RON)</option>
              </select>
            </div>

            {/* Valoare */}
            <div className="space-y-1">
              <label
                htmlFor="promo-value"
                className="block text-[11px] font-semibold text-ink"
              >
                Valoare ({promoDiscountType === "percent" ? "%" : "RON"}) *
              </label>
              <input
                id="promo-value"
                type="number"
                min={1}
                max={promoDiscountType === "percent" ? 100 : 100000}
                step="any"
                value={promoDiscountValue}
                onChange={(e) => setPromoDiscountValue(e.target.value)}
                placeholder={promoDiscountType === "percent" ? "10" : "25"}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>

            {/* Comandă minimă */}
            <div className="space-y-1">
              <label
                htmlFor="promo-min"
                className="block text-[11px] font-semibold text-ink"
              >
                Comandă minimă (RON)
              </label>
              <input
                id="promo-min"
                type="number"
                min={0}
                step="any"
                value={promoMinOrderRon}
                onChange={(e) => setPromoMinOrderRon(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>

            {/* Limită utilizări */}
            <div className="space-y-1">
              <label
                htmlFor="promo-max-uses"
                className="block text-[11px] font-semibold text-ink"
              >
                Limită utilizări (gol = nelimitat)
              </label>
              <input
                id="promo-max-uses"
                type="number"
                min={1}
                step={1}
                value={promoMaxUses}
                onChange={(e) => setPromoMaxUses(e.target.value)}
                placeholder="Nelimitat"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-ink placeholder:font-sans placeholder:text-ink-muted/70 focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>

            {/* Categorie */}
            <div className="space-y-1">
              <label
                htmlFor="promo-category"
                className="block text-[11px] font-semibold text-ink"
              >
                Categorie eligibilă
              </label>
              <select
                id="promo-category"
                value={promoCategorySlug}
                onChange={(e) => setPromoCategorySlug(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              >
                <option value="">Toate categoriile</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.slug}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Data expirării */}
            <div className="space-y-1">
              <label
                htmlFor="promo-expires"
                className="block text-[11px] font-semibold text-ink"
              >
                Data expirării (opțional)
              </label>
              <input
                id="promo-expires"
                type="date"
                value={promoExpiresDate}
                onChange={(e) => setPromoExpiresDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>

            {/* Descriere scurtă */}
            <div className="space-y-1">
              <label
                htmlFor="promo-desc"
                className="block text-[11px] font-semibold text-ink"
              >
                Descriere internă / afișată
              </label>
              <input
                id="promo-desc"
                type="text"
                maxLength={200}
                value={promoDescription}
                onChange={(e) => setPromoDescription(e.target.value)}
                placeholder="Ex: Campania de primăvară"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-ink font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={promoIsActive}
                onChange={(e) => setPromoIsActive(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-ochre cursor-pointer"
              />
              <span>Cupon activ imediat după salvare</span>
            </label>

            <button
              type="submit"
              disabled={busyKey === "promo:save"}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ochre hover:bg-ochre-hover disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            >
              <Plus
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>
                {busyKey === "promo:save"
                  ? "Se salvează..."
                  : editingPromoId
                    ? "Salvează modificările"
                    : "Creează cod promoțional"}
              </span>
            </button>
          </div>
        </form>

        {/* Tabel cupoane existente */}
        {initialData.promoCodes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-8 px-4 text-center text-xs text-ink-muted">
            Nu există încă niciun cod promoțional creat. Adaugă primul cupon
            folosind formularul de mai sus.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200/90">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-semibold text-ink-muted">
                  <th className="py-2.5 px-3">Cod</th>
                  <th className="py-2.5 px-3">Reducere</th>
                  <th className="py-2.5 px-3">Condiții</th>
                  <th className="py-2.5 px-3">Utilizări</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Acțiuni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {initialData.promoCodes.map((promo) => {
                  const isExpired =
                    Boolean(promo.expires_at) &&
                    !Number.isNaN(new Date(promo.expires_at!).getTime()) &&
                    new Date(promo.expires_at!).getTime() <= nowMs;
                  const isExhausted =
                    promo.max_uses !== null &&
                    promo.uses_count >= promo.max_uses;
                  const isRowBusy =
                    busyKey === `promo:toggle:${promo.id}` ||
                    busyKey === `promo:delete:${promo.id}`;

                  return (
                    <tr key={promo.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-mono font-bold text-ink">
                          {promo.code}
                        </div>
                        {promo.description && (
                          <div className="text-[11px] text-ink-muted mt-0.5 max-w-xs truncate">
                            {promo.description}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-ochre-light text-ochre font-mono font-bold">
                          {promo.discount_type === "percent"
                            ? `-${promo.discount_value}%`
                            : `-${promo.discount_value} RON`}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 align-top text-[11px] text-ink-muted space-y-0.5">
                        <div>
                          Min:{" "}
                          <strong className="text-ink font-mono">
                            {promo.min_order_ron > 0
                              ? `${promo.min_order_ron} RON`
                              : "Fără prag"}
                          </strong>
                        </div>
                        <div>
                          Cat.:{" "}
                          <strong className="text-ink">
                            {promo.category_slug
                              ? categoryLabelMap.get(
                                  promo.category_slug.toLowerCase()
                                ) || promo.category_slug
                              : "Toate"}
                          </strong>
                        </div>
                        <div>
                          Expirare:{" "}
                          <span
                            className={
                              isExpired
                                ? "text-rose-700 font-semibold"
                                : "text-ink"
                            }
                          >
                            {formatDateShortRo(promo.expires_at)}
                          </span>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top font-mono text-ink whitespace-nowrap">
                        {promo.uses_count} /{" "}
                        {promo.max_uses !== null ? promo.max_uses : "∞"}
                      </td>

                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        {!promo.is_active ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-slate-100 text-ink-muted border-slate-200">
                            Inactiv
                          </span>
                        ) : isExpired ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-rose-50 text-rose-700 border-rose-200">
                            Expirat
                          </span>
                        ) : isExhausted ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-amber-50 text-amber-800 border-amber-200">
                            Epuizat
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200">
                            Activ
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                        {confirmDeletePromoId === promo.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeletePromo(promo.id)}
                              disabled={isRowBusy}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              {busyKey === `promo:delete:${promo.id}`
                                ? "..."
                                : "Confirmă"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePromoId(null)}
                              disabled={isRowBusy}
                              className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-ink cursor-pointer"
                            >
                              Anulează
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEditPromo(promo)}
                              disabled={isRowBusy}
                              title="Editează cuponul"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-ink transition-colors cursor-pointer"
                            >
                              <Pencil
                                className="w-3 h-3 shrink-0"
                                strokeWidth={1.8}
                                aria-hidden="true"
                              />
                              <span>Editează</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleTogglePromo(promo)}
                              disabled={isRowBusy}
                              title={
                                promo.is_active
                                  ? "Dezactivează cuponul"
                                  : "Activează cuponul"
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                                promo.is_active
                                  ? "border-amber-200 bg-amber-50/70 hover:bg-amber-100/80 text-amber-800"
                                  : "border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-800"
                              }`}
                            >
                              {promo.is_active ? (
                                <PauseCircle
                                  className="w-3 h-3 shrink-0"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                              ) : (
                                <PlayCircle
                                  className="w-3 h-3 shrink-0"
                                  strokeWidth={1.8}
                                  aria-hidden="true"
                                />
                              )}
                              <span>
                                {promo.is_active ? "Dezactivează" : "Activează"}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setConfirmDeletePromoId(promo.id)}
                              disabled={isRowBusy}
                              title="Șterge cuponul"
                              className="inline-flex items-center justify-center p-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 transition-colors cursor-pointer"
                              aria-label={`Șterge cuponul ${promo.code}`}
                            >
                              <Trash2
                                className="w-3.5 h-3.5"
                                strokeWidth={1.8}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ====================================================================
          CARD 3: GENERATOR LINK-URI UTM + SCURTĂTURĂ BANNER PROMO GLOBAL
          ==================================================================== */}
      <section className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-5">
        <div className="space-y-1 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <Link2
              className="w-4 h-4 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-bold text-ink">
              Generator Link-uri UTM (Meta / TikTok / Google / Newsletter)
            </h2>
          </div>
          <p className="text-xs text-ink-muted">
            Construiește rapid link-uri de campanie etichetate UTM pentru
            măsurarea corectă a traficului din social media, reclame plătite și
            newsletter.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {/* Pagina destinație */}
          <div className="space-y-1">
            <label
              htmlFor="utm-dest"
              className="block text-[11px] font-semibold text-ink"
            >
              Pagină destinație
            </label>
            <select
              id="utm-dest"
              value={utmDestinationPreset}
              onChange={(e) => setUtmDestinationPreset(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
            >
              {UTM_DESTINATION_PRESETS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Cale personalizată (doar dacă e selectat __custom__) */}
          {utmDestinationPreset === "__custom__" && (
            <div className="space-y-1">
              <label
                htmlFor="utm-custom-path"
                className="block text-[11px] font-semibold text-ink"
              >
                Cale personalizată
              </label>
              <input
                id="utm-custom-path"
                type="text"
                value={utmCustomPath}
                onChange={(e) => setUtmCustomPath(e.target.value)}
                placeholder="/catalog?category=foto-video"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
              />
            </div>
          )}

          {/* Sursă */}
          <div className="space-y-1">
            <label
              htmlFor="utm-source"
              className="block text-[11px] font-semibold text-ink"
            >
              Sursă (utm_source)
            </label>
            <select
              id="utm-source"
              value={utmSource}
              onChange={(e) => setUtmSource(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
            >
              {UTM_SOURCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Mediu */}
          <div className="space-y-1">
            <label
              htmlFor="utm-medium"
              className="block text-[11px] font-semibold text-ink"
            >
              Mediu (utm_medium)
            </label>
            <select
              id="utm-medium"
              value={utmMedium}
              onChange={(e) => setUtmMedium(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
            >
              {UTM_MEDIUM_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Campanie */}
          <div className="space-y-1">
            <label
              htmlFor="utm-campaign"
              className="block text-[11px] font-semibold text-ink"
            >
              Campanie (utm_campaign)
            </label>
            <input
              id="utm-campaign"
              type="text"
              value={utmCampaign}
              onChange={(e) => setUtmCampaign(e.target.value)}
              placeholder="lansare-primavara"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
            />
          </div>

          {/* Conținut */}
          <div className="space-y-1">
            <label
              htmlFor="utm-content"
              className="block text-[11px] font-semibold text-ink"
            >
              Conținut (opțional, utm_content)
            </label>
            <input
              id="utm-content"
              type="text"
              value={utmContent}
              onChange={(e) => setUtmContent(e.target.value)}
              placeholder="Ex: reel_1, banner_hero"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-ink focus:outline-none focus:border-ochre focus:ring-2 focus:ring-ochre/15"
            />
          </div>
        </div>

        {/* Rezultat URL live + Copiază link */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <code className="font-mono text-xs text-ink break-all select-all">
            {generatedUtmUrl}
          </code>
          <button
            type="button"
            onClick={handleCopyUtmUrl}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors shrink-0 cursor-pointer"
          >
            {copiedUtm ? (
              <>
                <Check
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Copiat!</span>
              </>
            ) : (
              <>
                <Copy
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Copiază link</span>
              </>
            )}
          </button>
        </div>

        {/* Mini-bandă status Announcement Bar Global + scurtătură Setări */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                platformSettings.announcement_enabled
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-slate-100 text-ink-muted border-slate-200"
              }`}
            >
              {platformSettings.announcement_enabled
                ? "Banner Activ"
                : "Banner Inactiv"}
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-ink">
                Announcement Bar Global (top site)
              </div>
              <p className="text-[11px] text-ink-muted truncate">
                {platformSettings.announcement_text?.trim()
                  ? platformSettings.announcement_text
                  : "Nu există text configurat momentan pentru bara globală de anunțuri."}
              </p>
            </div>
          </div>

          {onOpenSettingsTab && (
            <button
              type="button"
              onClick={onOpenSettingsTab}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-ink transition-colors shrink-0 cursor-pointer"
            >
              <Settings
                className="w-3.5 h-3.5 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Configurează banner în Setări</span>
            </button>
          )}
        </div>
      </section>

      {/* ====================================================================
          CARD 4: ISTORIC CAMPANII TRIMISE
          ==================================================================== */}
      <section className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Istoric Campanii Trimise
            </h2>
            <p className="text-xs text-ink-muted">
              Ultimele 50 de campanii broadcast înregistrate în baza de date și
              jurnalul de audit.
            </p>
          </div>
          <span className="font-mono text-xs text-ink-muted bg-slate-100 px-2.5 py-1 rounded-lg">
            {initialData.campaigns.length} campanii
          </span>
        </div>

        {initialData.campaigns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-8 px-4 text-center text-xs text-ink-muted">
            Nu a fost trimisă încă nicio campanie de marketing.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200/90">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-semibold text-ink-muted">
                  <th className="py-2.5 px-3">Dată</th>
                  <th className="py-2.5 px-3">Titlu</th>
                  <th className="py-2.5 px-3">Segment</th>
                  <th className="py-2.5 px-3">Canal</th>
                  <th className="py-2.5 px-3">Destinatari</th>
                  <th className="py-2.5 px-3">In-App / Email</th>
                  <th className="py-2.5 px-3">Mod</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {initialData.campaigns.map((camp) => {
                  const deliveryMeta =
                    DELIVERY_MODE_META[camp.delivery_mode] ??
                    DELIVERY_MODE_META.sandbox;
                  return (
                    <tr key={camp.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                        {formatDateTimeRo(camp.created_at)}
                      </td>
                      <td className="py-2.5 px-3 max-w-xs">
                        <div className="font-semibold text-ink truncate">
                          {camp.title}
                        </div>
                        {camp.subject && camp.subject !== camp.title && (
                          <div className="text-[11px] text-ink-muted truncate">
                            Subiect: {camp.subject}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-ink">
                        <span>
                          {SEGMENT_LABELS[camp.audience_segment] ??
                            camp.audience_segment}
                        </span>
                        {camp.audience_segment === "city" &&
                          camp.audience_city && (
                            <span className="ml-1 font-mono text-[11px] text-ochre">
                              ({camp.audience_city})
                            </span>
                          )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-ink-muted">
                        {CHANNEL_LABELS[camp.channel] ?? camp.channel}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-ink whitespace-nowrap">
                        {camp.recipients_count}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-ink whitespace-nowrap">
                        {camp.in_app_sent_count} / {camp.email_sent_count}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${deliveryMeta.badgeClass}`}
                        >
                          {deliveryMeta.label}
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
    </div>
  );
}
