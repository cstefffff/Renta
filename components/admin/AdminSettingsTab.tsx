"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  Info,
  Megaphone,
  Percent,
  RotateCcw,
  Save,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  adminSaveCategoryAction,
  adminUpdatePlatformSettingsAction,
} from "@/app/actions/admin";
import type {
  AnnouncementVariant,
  PlatformCategory,
  PlatformSettings,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA — Tab #8: Setări Globale Platformă (`components/admin/AdminSettingsTab.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Această componentă (`"use client"`) este echivalentul unui formular de
 *   configurare administrativă (`PlatformConfigController` + View în Spring).
 * - Primește DTO-ul inițial `initialSettings` (citit securizat pe server din
 *   tabelul singleton `public.platform_settings`) și păstrează o copie editabilă
 *   în starea locală React (`useState`).
 * - La salvare, trimite valorile validate către Server Action-ul protejat
 *   `adminUpdatePlatformSettingsAction`, care execută RPC-ul atomic PostgreSQL
 *   `admin_update_platform_settings` și consemnează automat modificarea în
 *   `public.admin_audit_logs`.
 */
interface AdminSettingsTabProps {
  initialSettings: PlatformSettings;
  categories?: PlatformCategory[];
  migration011Missing: boolean;
  onSaved: () => void;
}

interface SettingsFormState {
  default_commission_rate_pct: string;
  max_images_per_listing: string;
  max_deposit_ron: string;
  maintenance_mode: boolean;
  maintenance_message: string;
  block_new_bookings: boolean;
  allow_new_registrations: boolean;
  announcement_enabled: boolean;
  announcement_text: string;
  announcement_url: string;
  announcement_variant: AnnouncementVariant;
  issuer_name: string;
  issuer_cui: string;
  issuer_address: string;
  issuer_vat_rate: string;
}

function mapSettingsToForm(settings: PlatformSettings): SettingsFormState {
  return {
    default_commission_rate_pct: String(
      settings.default_commission_rate_pct ?? 10
    ),
    max_images_per_listing: String(settings.max_images_per_listing ?? 8),
    max_deposit_ron: String(settings.max_deposit_ron ?? 10000),
    maintenance_mode: Boolean(settings.maintenance_mode),
    maintenance_message: settings.maintenance_message ?? "",
    block_new_bookings: Boolean(settings.block_new_bookings),
    allow_new_registrations: Boolean(settings.allow_new_registrations),
    announcement_enabled: Boolean(settings.announcement_enabled),
    announcement_text: settings.announcement_text ?? "",
    announcement_url: settings.announcement_url ?? "",
    announcement_variant: settings.announcement_variant ?? "info",
    issuer_name: settings.issuer_name ?? "",
    issuer_cui: settings.issuer_cui ?? "",
    issuer_address: settings.issuer_address ?? "",
    issuer_vat_rate: String(settings.issuer_vat_rate ?? 19),
  };
}

/**
 * Construiește dicționarul local (echivalentul unui `Map<String, String>` în Java)
 * cu valorile editabile ale comisioanelor pe categorie: șir gol `""` înseamnă
 * moștenirea comisionului implicit global (`null` în PostgreSQL).
 */
function mapCategoriesToCommissionDrafts(
  categories: PlatformCategory[]
): Record<string, string> {
  const drafts: Record<string, string> = {};
  for (const cat of categories) {
    drafts[cat.id] =
      cat.commission_rate_pct === null || cat.commission_rate_pct === undefined
        ? ""
        : String(cat.commission_rate_pct);
  }
  return drafts;
}

/**
 * Validează și parsează valoarea din input-ul de comision personalizat pe categorie.
 * - Șir gol => `null` (revine la comisionul implicit global).
 * - Număr valid în intervalul `[0, 50]` => rotunjit la maximum 2 zecimale.
 */
function parseCategoryCommissionDraft(raw: string): {
  valid: boolean;
  value: number | null;
} {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { valid: true, value: null };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50) {
    return { valid: false, value: null };
  }
  return { valid: true, value: Math.round(parsed * 100) / 100 };
}

/**
 * Verifică dacă valoarea editată în UI pentru o categorie diferă de cea
 * salvată în baza de date (`cat.commission_rate_pct`).
 */
function isCategoryCommissionChanged(
  cat: PlatformCategory,
  rawDraft: string
): boolean {
  const dbVal =
    cat.commission_rate_pct === null || cat.commission_rate_pct === undefined
      ? null
      : Math.round(Number(cat.commission_rate_pct) * 100) / 100;
  const parsed = parseCategoryCommissionDraft(rawDraft);
  if (!parsed.valid) return true;
  return parsed.value !== dbVal;
}

function formatDateTimeRo(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString("ro-RO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getPreviewStyles(variant: AnnouncementVariant): {
  containerClass: string;
  label: string;
} {
  switch (variant) {
    case "promo":
      return {
        containerClass: "bg-ochre text-white",
        label: "Promo (Ochre)",
      };
    case "warning":
      return {
        containerClass: "bg-amber-100 text-amber-950 border border-amber-200",
        label: "Avertisment (Amber)",
      };
    default:
      return {
        containerClass: "bg-slate-900 text-white",
        label: "Informare (Ink)",
      };
  }
}

/**
 * Switch reutilizabil accesibil (`role="switch"`) pentru setările booleene
 * operaționale din panoul Super-Admin.
 */
function AdminToggleRow({
  id,
  label,
  description,
  checked,
  onChange,
  danger = false,
  disabled = false,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const activeBg = danger ? "bg-rose-600" : "bg-ochre";

  return (
    <div className="flex items-start justify-between gap-4 p-3 rounded-xl border border-slate-200/80 bg-slate-50/50">
      <div className="min-w-0 space-y-0.5">
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-ink cursor-pointer"
        >
          {label}
        </label>
        <p className="text-[11px] text-ink-muted leading-relaxed">
          {description}
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
          checked ? activeBg : "bg-slate-300"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

export function AdminSettingsTab({
  initialSettings,
  categories = [],
  migration011Missing,
  onSaved,
}: AdminSettingsTabProps) {
  const [form, setForm] = useState<SettingsFormState>(() =>
    mapSettingsToForm(initialSettings)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Stare locală separată pentru editarea rapidă în batch a comisioanelor pe categorii
  const [categoryCommissions, setCategoryCommissions] = useState<
    Record<string, string>
  >(() => mapCategoriesToCommissionDrafts(categories));
  const [isSavingCategories, setIsSavingCategories] = useState(false);
  const [categoryFeedback, setCategoryFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Sincronizăm formularul atunci când Server Component-ul trimite date actualizate după `router.refresh()`
  useEffect(() => {
    setForm(mapSettingsToForm(initialSettings));
  }, [initialSettings]);

  // Sincronizăm și valorile comisioanelor pe categorii la fiecare reîmprospătare din server
  useEffect(() => {
    setCategoryCommissions(mapCategoriesToCommissionDrafts(categories));
  }, [categories]);

  const initialSnapshot = useMemo(
    () => mapSettingsToForm(initialSettings),
    [initialSettings]
  );

  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(initialSnapshot),
    [form, initialSnapshot]
  );

  // Sortăm categoriile determinist după `sort_order` (și alfabetic ca tiebreaker)
  const sortedCategories = useMemo(
    () =>
      [...categories].sort(
        (a, b) =>
          (a.sort_order ?? 100) - (b.sort_order ?? 100) ||
          a.label.localeCompare(b.label, "ro")
      ),
    [categories]
  );

  // Valoarea curentă a comisionului implicit global (folosită la hint & placeholder)
  const defaultCommissionPct = useMemo(() => {
    const trimmed = form.default_commission_rate_pct.trim();
    if (trimmed !== "") {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 50) {
        return parsed;
      }
    }
    return initialSettings.default_commission_rate_pct ?? 10;
  }, [
    form.default_commission_rate_pct,
    initialSettings.default_commission_rate_pct,
  ]);

  // Lista categoriilor care au comisionul modificat față de baza de date
  const changedCategories = useMemo(
    () =>
      sortedCategories.filter((cat) =>
        isCategoryCommissionChanged(cat, categoryCommissions[cat.id] ?? "")
      ),
    [sortedCategories, categoryCommissions]
  );

  const lastUpdatedLabel = useMemo(
    () => formatDateTimeRo(initialSettings.updated_at),
    [initialSettings.updated_at]
  );

  const previewMeta = getPreviewStyles(form.announcement_variant);
  const trimmedPreviewText = form.announcement_text.trim();
  const trimmedPreviewUrl = form.announcement_url.trim();
  const isExternalPreviewUrl =
    trimmedPreviewUrl.startsWith("http://") ||
    trimmedPreviewUrl.startsWith("https://");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const commission = Number(form.default_commission_rate_pct);
    if (!Number.isFinite(commission) || commission < 0 || commission > 50) {
      setFeedback({
        type: "error",
        text: "Comisionul implicit global trebuie să fie un număr între 0% și 50%.",
      });
      return;
    }

    const maxImages = Number.parseInt(form.max_images_per_listing, 10);
    if (!Number.isFinite(maxImages) || maxImages < 1 || maxImages > 20) {
      setFeedback({
        type: "error",
        text: "Limita maximă de poze per anunț trebuie să fie între 1 și 20.",
      });
      return;
    }

    const maxDeposit = Number(form.max_deposit_ron);
    if (!Number.isFinite(maxDeposit) || maxDeposit < 0 || maxDeposit > 500000) {
      setFeedback({
        type: "error",
        text: "Plafonul maxim al garanției trebuie să fie între 0 și 500.000 RON.",
      });
      return;
    }

    const maintenanceMsg = form.maintenance_message.trim();
    if (maintenanceMsg.length < 3) {
      setFeedback({
        type: "error",
        text: "Mesajul de mentenanță trebuie să conțină cel puțin 3 caractere.",
      });
      return;
    }

    const vatRate = Number(form.issuer_vat_rate);
    if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 50) {
      setFeedback({
        type: "error",
        text: "Cota TVA trebuie să fie un procent între 0% și 50%.",
      });
      return;
    }

    const issuerName = form.issuer_name.trim();
    const issuerCui = form.issuer_cui.trim();
    const issuerAddress = form.issuer_address.trim();
    if (issuerName.length < 2 || issuerCui.length < 2 || issuerAddress.length < 2) {
      setFeedback({
        type: "error",
        text: "Completează toate datele fiscale ale emitentului SRL (Denumire, CUI și Sediu social).",
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await adminUpdatePlatformSettingsAction({
        default_commission_rate_pct: commission,
        max_images_per_listing: maxImages,
        max_deposit_ron: maxDeposit,
        maintenance_mode: form.maintenance_mode,
        maintenance_message: maintenanceMsg,
        block_new_bookings: form.block_new_bookings,
        allow_new_registrations: form.allow_new_registrations,
        announcement_enabled: form.announcement_enabled,
        announcement_text: form.announcement_text.trim(),
        announcement_url: form.announcement_url.trim() || null,
        announcement_variant: form.announcement_variant,
        issuer_name: issuerName,
        issuer_cui: issuerCui,
        issuer_address: issuerAddress,
        issuer_vat_rate: vatRate,
      });

      if (res.success || res.ok) {
        setFeedback({
          type: "success",
          text:
            res.message ||
            "Setările globale ale platformei au fost salvate cu succes.",
        });
        onSaved();
      } else {
        setFeedback({
          type: "error",
          text:
            res.error ||
            res.message ||
            "Nu am putut salva setările globale ale platformei.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la salvarea setărilor platformei.",
      });
    } finally {
      setIsSaving(false);
    }
  }

  /**
   * Salvează în batch toate categoriile al căror comision (%) a fost modificat,
   * apelând Server Action-ul `adminSaveCategoryAction` pentru fiecare categorie
   * și păstrând intacte celelalte metadate (`slug`, `label`, `icon_key`, etc.).
   */
  async function handleSaveCategoryCommissions() {
    if (changedCategories.length === 0) return;
    setCategoryFeedback(null);

    // Validare prealabilă pe toate categoriile modificate înainte de a trimite spre server
    const validatedBatch: {
      cat: PlatformCategory;
      commissionRatePct: number | null;
    }[] = [];

    for (const cat of changedCategories) {
      const raw = categoryCommissions[cat.id] ?? "";
      const parsed = parseCategoryCommissionDraft(raw);
      if (!parsed.valid) {
        setCategoryFeedback({
          type: "error",
          text: `Comisionul pentru categoria „${cat.label}” trebuie să fie un număr între 0% și 50% (sau gol pentru implicit).`,
        });
        return;
      }
      validatedBatch.push({ cat, commissionRatePct: parsed.value });
    }

    setIsSavingCategories(true);
    let savedCount = 0;
    const errors: string[] = [];
    let migrationWarning: string | null = null;

    try {
      for (const item of validatedBatch) {
        const res = await adminSaveCategoryAction({
          id: item.cat.id,
          slug: item.cat.slug,
          label: item.cat.label,
          description: item.cat.description ?? "",
          icon_key: item.cat.icon_key || "package",
          sort_order: item.cat.sort_order,
          is_active: item.cat.is_active,
          commission_rate_pct: item.commissionRatePct,
        });

        if (res.success || res.ok) {
          savedCount += 1;
          if (res.message && res.message.includes("Migrației 011")) {
            migrationWarning = res.message;
          }
        } else {
          errors.push(
            `${item.cat.label}: ${res.error || res.message || "eroare la salvare"}`
          );
        }
      }

      if (errors.length === 0) {
        const defaultMsg =
          savedCount === 1
            ? `Comisionul pentru categoria „${validatedBatch[0].cat.label}” a fost salvat.`
            : `Au fost salvate comisioanele pentru ${savedCount} categorii.`;
        setCategoryFeedback({
          type: "success",
          text: migrationWarning ?? defaultMsg,
        });
        onSaved();
      } else {
        setCategoryFeedback({
          type: "error",
          text:
            savedCount > 0
              ? `Au fost salvate ${savedCount} categorii, dar au apărut erori: ${errors.join("; ")}`
              : `Nu am putut salva comisioanele modificate: ${errors.join("; ")}`,
        });
        if (savedCount > 0) {
          onSaved();
        }
      }
    } catch {
      setCategoryFeedback({
        type: "error",
        text: "A apărut o eroare neașteptată la salvarea comisioanelor pe categorii.",
      });
    } finally {
      setIsSavingCategories(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Banner informativ dacă Migrația 011 nu a fost rulată încă în Supabase */}
      {migration011Missing && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center gap-2 text-amber-900 font-display font-bold text-sm">
            <Info
              className="w-4 h-4 shrink-0 text-amber-700"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Mod de previzualizare (Migrația 011 lipsește)</span>
          </div>
          <p className="text-xs text-amber-900/90 leading-relaxed">
            Pentru a salva persistent setările globale ale platformei, rulează
            fișierul{" "}
            <code className="font-mono font-semibold bg-white/80 px-1.5 py-0.5 rounded border border-amber-200 break-all">
              supabase/migrations/011_admin_full_control.sql
            </code>{" "}
            în Supabase SQL Editor, apoi reîncarcă pagina.
          </p>
        </div>
      )}

      {/* Feedback local pentru salvare */}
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
            className="inline-flex items-center gap-1 text-xs underline opacity-80 hover:opacity-100 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
            <span>Închide</span>
          </button>
        </div>
      )}

      {/* Grid 2x2 cu cele 4 carduri de configurare globală */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* CARD 1: Comisioane & Limite */}
        <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-2xs space-y-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="space-y-0.5">
              <h2 className="font-display font-bold text-sm text-ink flex items-center gap-2">
                <Percent
                  className="w-4 h-4 text-ochre shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Comisioane &amp; Limite</span>
              </h2>
              <p className="text-xs text-ink-muted">
                Reguli financiare și limite globale aplicate pe toate anunțurile
                și rezervările noi.
              </p>
            </div>
            <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-ink-muted shrink-0">
              FINANCIAR
            </span>
          </div>

          <div className="space-y-3.5">
            <div className="space-y-1">
              <label
                htmlFor="settings-default-commission"
                className="block text-xs font-semibold text-ink"
              >
                Comision implicit global (%)
              </label>
              <input
                id="settings-default-commission"
                type="number"
                min={0}
                max={50}
                step={0.5}
                required
                value={form.default_commission_rate_pct}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    default_commission_rate_pct: e.target.value,
                  }))
                }
                className="catalog-input text-base sm:text-xs py-2 font-mono bg-white"
              />
              <p className="text-[11px] text-ink-muted">
                Aplicat rezervărilor noi dacă categoria obiectului nu are un
                comision personalizat (interval: 0% – 50%).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="settings-max-images"
                  className="block text-xs font-semibold text-ink"
                >
                  Limită maximă poze/anunț
                </label>
                <input
                  id="settings-max-images"
                  type="number"
                  min={1}
                  max={20}
                  step={1}
                  required
                  value={form.max_images_per_listing}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      max_images_per_listing: e.target.value,
                    }))
                  }
                  className="catalog-input text-base sm:text-xs py-2 font-mono bg-white"
                />
                <p className="text-[11px] text-ink-muted">Interval: 1 – 20 imagini.</p>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="settings-max-deposit"
                  className="block text-xs font-semibold text-ink"
                >
                  Plafon maxim garanție (RON)
                </label>
                <input
                  id="settings-max-deposit"
                  type="number"
                  min={0}
                  max={500000}
                  step={50}
                  required
                  value={form.max_deposit_ron}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      max_deposit_ron: e.target.value,
                    }))
                  }
                  className="catalog-input text-base sm:text-xs py-2 font-mono bg-white"
                />
                <p className="text-[11px] text-ink-muted">
                  Plafon validat la publicarea anunțurilor.
                </p>
              </div>
            </div>

            {/* Sub-secțiune: Editare directă comision personalizat pe categorie (%) */}
            <div className="border-t border-slate-100 pt-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-xs font-semibold text-ink">
                    Comision personalizat pe categorie (%)
                  </h3>
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    Lasă gol pentru a moșteni comisionul implicit global (
                    <span className="font-mono font-semibold text-ink">
                      {defaultCommissionPct}%
                    </span>
                    ).
                  </p>
                </div>
                {sortedCategories.length > 0 && (
                  <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-ink-muted shrink-0">
                    {sortedCategories.length}{" "}
                    {sortedCategories.length === 1 ? "categorie" : "categorii"}
                  </span>
                )}
              </div>

              {sortedCategories.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-3 py-4 text-center text-[11px] text-ink-muted">
                  Nu există categorii configurate momentan în platformă.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white overflow-hidden max-h-80 overflow-y-auto">
                  {sortedCategories.map((cat) => {
                    const draftValue = categoryCommissions[cat.id] ?? "";
                    const hasCustomValue = draftValue.trim() !== "";
                    const isRowChanged = isCategoryCommissionChanged(
                      cat,
                      draftValue
                    );

                    return (
                      <div
                        key={cat.id}
                        className={`flex items-center justify-between gap-3 px-3 py-2 transition-colors ${
                          isRowChanged
                            ? "bg-ochre-light/30"
                            : "bg-white hover:bg-slate-50/70"
                        }`}
                      >
                        <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                          <label
                            htmlFor={`settings-cat-commission-${cat.id}`}
                            className={`text-xs font-medium truncate cursor-pointer ${
                              cat.is_active ? "text-ink" : "text-ink-muted"
                            }`}
                          >
                            {cat.label}
                          </label>
                          <span
                            className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${
                              hasCustomValue
                                ? "bg-ochre-light text-ochre"
                                : "bg-slate-100 text-ink-muted"
                            }`}
                          >
                            {hasCustomValue ? "Personalizat" : "Implicit"}
                          </span>
                          {!cat.is_active && (
                            <span className="font-mono text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-slate-100 text-ink-muted border border-slate-200/80 shrink-0">
                              Inactivă
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {hasCustomValue && (
                            <button
                              type="button"
                              disabled={isSavingCategories}
                              onClick={() => {
                                setCategoryCommissions((prev) => ({
                                  ...prev,
                                  [cat.id]: "",
                                }));
                                if (categoryFeedback) setCategoryFeedback(null);
                              }}
                              title="Revino la comisionul implicit global"
                              aria-label={`Resetează comisionul pentru ${cat.label} la implicit`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-ink-muted hover:text-ink transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              <RotateCcw
                                className="w-3 h-3 shrink-0"
                                strokeWidth={1.8}
                                aria-hidden="true"
                              />
                              <span className="hidden sm:inline">Reset</span>
                            </button>
                          )}

                          <input
                            id={`settings-cat-commission-${cat.id}`}
                            type="number"
                            min={0}
                            max={50}
                            step={0.5}
                            disabled={isSavingCategories}
                            value={draftValue}
                            onChange={(e) => {
                              setCategoryCommissions((prev) => ({
                                ...prev,
                                [cat.id]: e.target.value,
                              }));
                              if (categoryFeedback) setCategoryFeedback(null);
                            }}
                            placeholder={`${defaultCommissionPct}%`}
                            aria-label={`Comision personalizat pentru categoria ${cat.label} (%)`}
                            className="w-24 text-right font-mono text-sm px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-ink placeholder:text-ink-muted/60 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all disabled:opacity-50"
                          />
                          <span
                            aria-hidden="true"
                            className="font-mono text-xs font-medium text-ink-muted select-none"
                          >
                            %
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Feedback dedicat salvării comisioanelor pe categorii */}
              {categoryFeedback && (
                <div
                  role="status"
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 ${
                    categoryFeedback.type === "success"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border-rose-200 text-rose-700"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {categoryFeedback.type === "success" ? (
                      <CheckCircle2
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    )}
                    <span>{categoryFeedback.text}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCategoryFeedback(null)}
                    aria-label="Închide mesajul"
                    className="inline-flex items-center text-[11px] opacity-75 hover:opacity-100 shrink-0 cursor-pointer"
                  >
                    <X
                      className="w-3.5 h-3.5"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              )}

              {/* Acțiune rapidă batch pentru salvarea categoriilor modificate */}
              {changedCategories.length > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isSavingCategories}
                    onClick={() => {
                      setCategoryCommissions(
                        mapCategoriesToCommissionDrafts(categories)
                      );
                      setCategoryFeedback(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>Anulează</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSavingCategories}
                    onClick={handleSaveCategoryCommissions}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Save
                      className="w-3.5 h-3.5 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>
                      {isSavingCategories
                        ? "Se salvează..."
                        : `Salvează comisioanele modificate (${changedCategories.length})`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* CARD 2: Control Operațional & Acces */}
        <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-2xs space-y-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="space-y-0.5">
              <h2 className="font-display font-bold text-sm text-ink flex items-center gap-2">
                <ShieldAlert
                  className="w-4 h-4 text-rose-600 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Control Operațional &amp; Acces</span>
              </h2>
              <p className="text-xs text-ink-muted">
                Comutatoare rapide de protecție pentru mentenanță, rezervări și
                înregistrări noi.
              </p>
            </div>
            <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-ink-muted shrink-0">
              GUARD
            </span>
          </div>

          <div className="space-y-3">
            <AdminToggleRow
              id="settings-maintenance-mode"
              label="Mod mentenanță"
              description="Afișează bannerul global de mentenanță și limitează acțiunile critice pentru utilizatorii non-admin."
              checked={form.maintenance_mode}
              onChange={(next) =>
                setForm((prev) => ({ ...prev, maintenance_mode: next }))
              }
              danger
            />

            <div className="space-y-1">
              <label
                htmlFor="settings-maintenance-msg"
                className="block text-xs font-semibold text-ink"
              >
                Mesaj mentenanță
              </label>
              <textarea
                id="settings-maintenance-msg"
                rows={2}
                maxLength={1000}
                required
                value={form.maintenance_message}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    maintenance_message: e.target.value,
                  }))
                }
                placeholder="Ex: Platforma RentA este în mentenanță programată. Revenim în câteva minute."
                className="catalog-input text-base sm:text-xs py-2 bg-white"
              />
            </div>

            <AdminToggleRow
              id="settings-block-bookings"
              label="Blochează rezervările noi"
              description="Oprește temporar crearea de rezervări noi, păstrând accesul la rezervările deja existente."
              checked={form.block_new_bookings}
              onChange={(next) =>
                setForm((prev) => ({ ...prev, block_new_bookings: next }))
              }
              danger
            />

            <AdminToggleRow
              id="settings-allow-registrations"
              label="Permite înregistrări noi"
              description="Când este dezactivat, formularul de creare cont este suspendat temporar pentru vizitatori."
              checked={form.allow_new_registrations}
              onChange={(next) =>
                setForm((prev) => ({ ...prev, allow_new_registrations: next }))
              }
            />
          </div>
        </section>

        {/* CARD 3: Announcement Bar Global */}
        <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-2xs space-y-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="space-y-0.5">
              <h2 className="font-display font-bold text-sm text-ink flex items-center gap-2">
                <Megaphone
                  className="w-4 h-4 text-ochre shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Announcement Bar Global</span>
              </h2>
              <p className="text-xs text-ink-muted">
                Banner afișat în partea de sus a tuturor paginilor publice și
                din dashboard.
              </p>
            </div>
            <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-ink-muted shrink-0">
              COMUNICARE
            </span>
          </div>

          <div className="space-y-3.5">
            <AdminToggleRow
              id="settings-announcement-enabled"
              label="Activează banner global"
              description="Afișează mesajul de mai jos tuturor vizitatorilor imediat după salvare."
              checked={form.announcement_enabled}
              onChange={(next) =>
                setForm((prev) => ({ ...prev, announcement_enabled: next }))
              }
            />

            <div className="space-y-1">
              <label
                htmlFor="settings-announcement-text"
                className="block text-xs font-semibold text-ink"
              >
                Mesaj anunț
              </label>
              <input
                id="settings-announcement-text"
                type="text"
                maxLength={500}
                value={form.announcement_text}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    announcement_text: e.target.value,
                  }))
                }
                placeholder="Ex: Comision redus la echipamente Foto-Video până duminică!"
                className="catalog-input text-base sm:text-xs py-2 bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="settings-announcement-url"
                  className="block text-xs font-semibold text-ink"
                >
                  Link opțional
                </label>
                <input
                  id="settings-announcement-url"
                  type="text"
                  maxLength={500}
                  value={form.announcement_url}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      announcement_url: e.target.value,
                    }))
                  }
                  placeholder="/catalog sau https://..."
                  className="catalog-input text-base sm:text-xs py-2 font-mono bg-white"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="settings-announcement-variant"
                  className="block text-xs font-semibold text-ink"
                >
                  Stil banner
                </label>
                <select
                  id="settings-announcement-variant"
                  value={form.announcement_variant}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      announcement_variant: e.target
                        .value as AnnouncementVariant,
                    }))
                  }
                  className="catalog-input text-base sm:text-xs py-2 bg-white"
                >
                  <option value="info">info — Informare (Ink)</option>
                  <option value="promo">promo — Promoțional (Ochre)</option>
                  <option value="warning">warning — Avertisment (Amber)</option>
                </select>
              </div>
            </div>

            {/* Previzualizare live discretă */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span className="font-semibold">Previzualizare live banner</span>
                <span className="font-mono">
                  {form.announcement_enabled ? "Activ" : "Dezactivat"} &middot;{" "}
                  {previewMeta.label}
                </span>
              </div>
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-center gap-2 transition-colors ${
                  previewMeta.containerClass
                } ${form.announcement_enabled ? "opacity-100" : "opacity-60"}`}
              >
                <Megaphone
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span className="font-medium text-center">
                  {trimmedPreviewText ||
                    "Introdu un mesaj mai sus pentru a previzualiza bannerul global."}
                </span>
                {trimmedPreviewUrl && (
                  <span className="inline-flex items-center gap-1 underline underline-offset-2 font-semibold shrink-0">
                    <span>Detalii</span>
                    {isExternalPreviewUrl ? (
                      <ExternalLink
                        className="w-3 h-3 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    ) : (
                      <ArrowRight
                        className="w-3 h-3 shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* CARD 4: Date Fiscale Emitent SRL (Facturi) */}
        <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-2xs space-y-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="space-y-0.5">
              <h2 className="font-display font-bold text-sm text-ink flex items-center gap-2">
                <Building2
                  className="w-4 h-4 text-ochre shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Date Fiscale Emitent SRL (Facturi)</span>
              </h2>
              <p className="text-xs text-ink-muted">
                Datele societății emitente tipărite automat pe facturile fiscale
                generate pentru comisionul platformei.
              </p>
            </div>
            <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-ink-muted shrink-0">
              FACTURARE
            </span>
          </div>

          <div className="space-y-3.5">
            <div className="space-y-1">
              <label
                htmlFor="settings-issuer-name"
                className="block text-xs font-semibold text-ink"
              >
                Denumire SRL
              </label>
              <input
                id="settings-issuer-name"
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={form.issuer_name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, issuer_name: e.target.value }))
                }
                placeholder="Ex: RENTA PLATFORM S.R.L."
                className="catalog-input text-base sm:text-xs py-2 bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="settings-issuer-cui"
                  className="block text-xs font-semibold text-ink"
                >
                  CUI / CIF
                </label>
                <input
                  id="settings-issuer-cui"
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={form.issuer_cui}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      issuer_cui: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="Ex: RO48123456"
                  className="catalog-input text-base sm:text-xs py-2 font-mono bg-white"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="settings-issuer-vat"
                  className="block text-xs font-semibold text-ink"
                >
                  Cotă TVA (%)
                </label>
                <input
                  id="settings-issuer-vat"
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  required
                  value={form.issuer_vat_rate}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      issuer_vat_rate: e.target.value,
                    }))
                  }
                  className="catalog-input text-base sm:text-xs py-2 font-mono bg-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="settings-issuer-address"
                className="block text-xs font-semibold text-ink"
              >
                Sediu social
              </label>
              <input
                id="settings-issuer-address"
                type="text"
                required
                minLength={2}
                maxLength={240}
                value={form.issuer_address}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    issuer_address: e.target.value,
                  }))
                }
                placeholder="Ex: Str. Exemplului nr. 10, Sector 1, București"
                className="catalog-input text-base sm:text-xs py-2 bg-white"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Bară de acțiune salvare */}
      <div className="rounded-2xl bg-slate-50/70 border border-slate-200/90 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-ink-muted">
          {lastUpdatedLabel ? (
            <span>
              Ultima actualizare:{" "}
              <strong className="font-mono text-ink">{lastUpdatedLabel}</strong>
            </span>
          ) : (
            <span>Configurație implicită activă.</span>
          )}
          {isDirty && (
            <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
              Modificări nesalvate
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDirty && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setForm(initialSnapshot);
                setFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Resetează</span>
            </button>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Save
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>{isSaving ? "Se salvează..." : "Salvează setările"}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
