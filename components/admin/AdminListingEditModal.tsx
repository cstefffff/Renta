"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ExternalLink,
  Pencil,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import { adminUpdateListingAction } from "@/app/actions/admin";
import type {
  AdminListingRow,
  ListingStatus,
  PlatformCategory,
  PlatformCity,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA — Modal de Editare Rapidă Anunț pentru Super-Admin
 * (`components/admin/AdminListingEditModal.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Componentă Client (`"use client"`) care prezintă o fereastră modală
 *   accesibilă (`role="dialog" aria-modal="true"`) pentru modificarea rapidă a
 *   tuturor metadatelor unui anunț direct din `/admin`, fără a părăsi tabelul.
 * - La salvare, trimite valorile validate către `adminUpdateListingAction`,
 *   care apelează RPC-ul atomic `admin_update_listing` și salvează diff-ul în
 *   `public.admin_audit_logs`.
 * - Pentru editarea fotografiilor din Supabase Storage, modalul oferă un link
 *   direct către `/listarile-mele/[id]/editeaza`.
 */

export interface AdminListingEditModalProps {
  listing: AdminListingRow;
  categories: PlatformCategory[];
  cities: PlatformCity[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

/**
 * Convertește un timestamp ISO din DB în formatul acceptat de `<input type="datetime-local">`.
 */
function isoToDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(
    parsed.getDate()
  )}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

export function AdminListingEditModal({
  listing,
  categories,
  cities,
  onClose,
  onSaved,
}: AdminListingEditModalProps) {
  const [title, setTitle] = useState(listing.title);
  const [description, setDescription] = useState(listing.description ?? "");
  const [category, setCategory] = useState(listing.category);
  const [city, setCity] = useState(listing.city);
  const [pricePerDay, setPricePerDay] = useState(String(listing.price_per_day));
  const [depositRon, setDepositRon] = useState(String(listing.deposit_ron));
  const [minRentalDays, setMinRentalDays] = useState(
    String(listing.min_rental_days ?? 1)
  );
  const [status, setStatus] = useState<ListingStatus>(listing.status);
  const [isFeatured, setIsFeatured] = useState(Boolean(listing.is_featured));
  const [featuredUntil, setFeaturedUntil] = useState(() =>
    isoToDateTimeLocal(listing.featured_until)
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Închidere cu tasta Escape (bună practică de accesibilitate pentru modale)
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, saving]);

  // Ne asigurăm că opțiunile curente de categorie / oraș apar în dropdown
  // chiar dacă au fost dezactivate între timp în nomenclator.
  const categoryOptions = useMemo(() => {
    const exists = categories.some((c) => c.slug === listing.category);
    if (exists || !listing.category) return categories;
    return [
      {
        id: `legacy-${listing.category}`,
        slug: listing.category,
        code: "#LEGACY",
        label: `${listing.category} (curent)`,
        description: "",
        icon_key: "package",
        sort_order: 999,
        is_active: false,
        commission_rate_pct: null,
      },
      ...categories,
    ];
  }, [categories, listing.category]);

  const cityOptions = useMemo(() => {
    const exists = cities.some((c) => c.name === listing.city);
    if (exists || !listing.city) return cities;
    return [
      {
        id: `legacy-${listing.city}`,
        name: listing.city,
        county: null,
        sort_order: 999,
        is_active: false,
      },
      ...cities,
    ];
  }, [cities, listing.city]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanTitle = title.trim();
    if (cleanTitle.length < 3 || cleanTitle.length > 120) {
      setError("Titlul anunțului trebuie să aibă între 3 și 120 de caractere.");
      return;
    }

    const cleanDescription = description.trim();
    if (cleanDescription.length < 3) {
      setError("Descrierea anunțului trebuie să aibă cel puțin 3 caractere.");
      return;
    }

    const parsedPrice = Number(pricePerDay);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setError("Prețul pe zi trebuie să fie mai mare ca 0 RON.");
      return;
    }

    const parsedDeposit = Number(depositRon);
    if (!Number.isFinite(parsedDeposit) || parsedDeposit < 0) {
      setError("Garanția trebuie să fie 0 sau un număr pozitiv.");
      return;
    }

    const parsedMinDays = Number.parseInt(minRentalDays, 10);
    if (!Number.isFinite(parsedMinDays) || parsedMinDays < 1) {
      setError("Durata minimă trebuie să fie cel puțin 1 zi.");
      return;
    }

    let resolvedFeaturedUntil: string | null = null;
    if (isFeatured && featuredUntil.trim().length > 0) {
      const parsedDate = new Date(featuredUntil.trim());
      if (Number.isNaN(parsedDate.getTime())) {
        setError("Data de expirare a promovării este invalidă.");
        return;
      }
      resolvedFeaturedUntil = parsedDate.toISOString();
    }

    setSaving(true);
    try {
      const res = await adminUpdateListingAction({
        listingId: listing.id,
        title: cleanTitle,
        description: cleanDescription,
        category,
        city,
        pricePerDay: parsedPrice,
        depositRon: parsedDeposit,
        minRentalDays: parsedMinDays,
        status,
        isFeatured,
        featuredUntil: isFeatured ? resolvedFeaturedUntil : null,
      });

      if (res.success || res.ok) {
        onSaved(
          res.message ||
            `Anunțul ${listing.catalog_code} a fost actualizat cu succes.`
        );
      } else {
        setError(
          res.error || res.message || "Nu am putut salva modificările anunțului."
        );
      }
    } catch {
      setError("A apărut o eroare neașteptată la salvarea anunțului.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-listing-edit-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[2px]"
      onClick={(e) => {
        // Închidem modalul la click pe backdrop (în afara cardului)
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white border border-slate-200/90 shadow-xl">
        {/* Antet Modal */}
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-ochre-light text-ochre font-mono text-[11px] font-bold">
                <Pencil
                  className="w-3 h-3 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>{listing.catalog_code}</span>
              </span>
              <span className="text-xs text-ink-muted truncate">
                Proprietar: <strong className="text-ink">{listing.owner_name}</strong>
              </span>
            </div>
            <h2
              id="admin-listing-edit-title"
              className="font-display text-lg font-extrabold text-ink truncate"
            >
              Editare rapidă anunț
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Închide fereastra de editare"
            className="p-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-ink-muted hover:text-ink transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        {/* Formular Editare */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              <AlertTriangle
                className="w-4 h-4 shrink-0 mt-0.5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {/* Titlu */}
          <div className="space-y-1">
            <label
              htmlFor="admin-edit-listing-title"
              className="block text-xs font-semibold text-ink"
            >
              Titlu anunț <span className="text-rose-600">*</span>
            </label>
            <input
              id="admin-edit-listing-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              minLength={3}
              maxLength={120}
              className="catalog-input text-base sm:text-xs py-2"
            />
          </div>

          {/* Descriere */}
          <div className="space-y-1">
            <label
              htmlFor="admin-edit-listing-desc"
              className="block text-xs font-semibold text-ink"
            >
              Descriere <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="admin-edit-listing-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              rows={4}
              maxLength={5000}
              placeholder="Specificații tehnice, accesorii incluse, condiții de predare..."
              className="catalog-input text-base sm:text-xs py-2"
            />
          </div>

          {/* Categorie & Oraș */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label
                htmlFor="admin-edit-listing-category"
                className="block text-xs font-semibold text-ink"
              >
                Categorie
              </label>
              <select
                id="admin-edit-listing-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="catalog-input text-base sm:text-xs py-2"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {cat.label}
                    {!cat.is_active ? " (inactivă)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="admin-edit-listing-city"
                className="block text-xs font-semibold text-ink"
              >
                Oraș
              </label>
              <select
                id="admin-edit-listing-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="catalog-input text-base sm:text-xs py-2"
              >
                {cityOptions.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                    {!c.is_active ? " (inactiv)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Preț / zi, Garanție, Durată minimă */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1">
              <label
                htmlFor="admin-edit-listing-price"
                className="block text-xs font-semibold text-ink"
              >
                Preț / zi (RON)
              </label>
              <input
                id="admin-edit-listing-price"
                type="number"
                step="0.01"
                min="1"
                value={pricePerDay}
                onChange={(e) => setPricePerDay(e.target.value)}
                required
                className="catalog-input text-base sm:text-xs py-2 font-mono"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="admin-edit-listing-deposit"
                className="block text-xs font-semibold text-ink"
              >
                Garanție (RON)
              </label>
              <input
                id="admin-edit-listing-deposit"
                type="number"
                step="0.01"
                min="0"
                value={depositRon}
                onChange={(e) => setDepositRon(e.target.value)}
                required
                className="catalog-input text-base sm:text-xs py-2 font-mono"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="admin-edit-listing-mindays"
                className="block text-xs font-semibold text-ink"
              >
                Durată minimă (zile)
              </label>
              <input
                id="admin-edit-listing-mindays"
                type="number"
                step="1"
                min="1"
                value={minRentalDays}
                onChange={(e) => setMinRentalDays(e.target.value)}
                required
                className="catalog-input text-base sm:text-xs py-2 font-mono"
              />
            </div>
          </div>

          {/* Status & Promovare (Featured) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
            <div className="space-y-1">
              <label
                htmlFor="admin-edit-listing-status"
                className="block text-xs font-semibold text-ink"
              >
                Status publicare
              </label>
              <select
                id="admin-edit-listing-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ListingStatus)}
                className="catalog-input text-base sm:text-xs py-2"
              >
                <option value="available">Activ (Disponibil)</option>
                <option value="unavailable">Pe pauză (Indisponibil)</option>
                <option value="archived">Arhivat</option>
              </select>
            </div>

            <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Sparkles
                    className="w-4 h-4 text-ochre shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Promovat (Featured)</span>
                </span>
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-ochre focus:ring-ochre"
                />
              </label>

              {isFeatured && (
                <div className="space-y-1">
                  <label
                    htmlFor="admin-edit-listing-featured-until"
                    className="block text-[11px] text-ink-muted"
                  >
                    Promovat până la (opțional — gol pentru nelimitat):
                  </label>
                  <input
                    id="admin-edit-listing-featured-until"
                    type="datetime-local"
                    value={featuredUntil}
                    onChange={(e) => setFeaturedUntil(e.target.value)}
                    className="catalog-input text-base sm:text-xs py-1.5 bg-white font-mono"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Subsol Acțiuni + Link către editare completă cu poze */}
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <Link
              href={`/listarile-mele/${listing.id}/editeaza`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ochre hover:underline"
            >
              <span>Editează complet (inclusiv poze)</span>
              <ExternalLink
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </Link>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors disabled:opacity-50"
              >
                Anulează
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
              >
                <Save
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>{saving ? "Se salvează..." : "Salvează"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
