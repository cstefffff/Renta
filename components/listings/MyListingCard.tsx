"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Loader2,
  MapPin,
  Package,
  Pause,
  Pencil,
  Play,
  Trash2,
} from "lucide-react";
import {
  toggleListingStatusAction,
  deleteListingAction,
} from "@/app/actions/listings";
import { getCategoryLabel } from "@/lib/constants/categories";

/**
 * Interfața unui anunț (Listing) afișat în lista proprietarului.
 * Analog C/Java: un DTO (Data Transfer Object) primit din Server Component.
 */
export interface MyListingItem {
  id: string;
  catalog_code: string | null;
  title: string;
  description: string;
  category: string;
  price_per_day: number;
  price_per_hour: number | null;
  deposit_ron?: number;
  min_rental_days?: number;
  city: string;
  status: "available" | "unavailable" | "archived" | string;
  created_at: string;
  images?: {
    id: string;
    url?: string;
    image_url?: string;
    display_order: number;
  }[];
  listing_images?: {
    id: string;
    url?: string;
    image_url?: string;
    display_order: number;
  }[];
}

/**
 * Card interactiv de anunț pentru proprietar — Client Component (`"use client"`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * Folosește `useState` pentru starea locală a acțiunilor (loading, confirmare ștergere,
 * mesaje de feedback) și apelează Server Actions (`toggleListingStatusAction`,
 * `deleteListingAction`), urmate de `router.refresh()` pentru reîmprospătarea datelor
 * de pe server fără reload complet de pagină.
 */
export function MyListingCard({ item }: { item: MyListingItem }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const isAvailable = item.status === "available";
  const isArchived = item.status === "archived";

  const rawImageList = item.images || item.listing_images || [];
  const sortedImages = [...rawImageList].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  );
  const coverImage =
    sortedImages[0]?.url || sortedImages[0]?.image_url || null;
  const categoryLabel = getCategoryLabel(item.category);

  async function handleToggleStatus() {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    const nextStatus = isAvailable ? "unavailable" : "available";

    try {
      const res = await toggleListingStatusAction(item.id, nextStatus);
      if (res && !res.success) {
        setErrorMsg(res.error || "Nu s-a putut actualiza statusul.");
      } else {
        router.refresh();
      }
    } catch {
      setErrorMsg("Nu s-a putut schimba statusul anunțului.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const res = await deleteListingAction(item.id);
      if (res && !res.success) {
        setErrorMsg(res.error || "Eroare la ștergere.");
        setBusy(false);
      } else {
        if (res?.data?.mode === "archived") {
          setInfoMsg(res.message || "Anunțul a fost arhivat automat.");
          setConfirmDelete(false);
          setBusy(false);
        }
        router.refresh();
      }
    } catch {
      setErrorMsg("Eroare la ștergerea anunțului.");
      setBusy(false);
    }
  }

  return (
    <article className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-3.5 flex flex-col">
      {/* Zona superioară orizontală compactă: thumbnail pătrat + detalii esențiale */}
      <div className="flex items-start gap-3">
        <Link
          href={`/obiect/${item.id}`}
          className="group w-20 h-20 rounded-xl bg-slate-100 overflow-hidden shrink-0 block"
        >
          {coverImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverImage}
              alt={item.title}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-400">
              <Package
                className="w-6 h-6 text-slate-300"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>
          )}
        </Link>

        <div className="min-w-0 flex-1 flex flex-col gap-1">
          {/* Rând 1: titlu + badge status */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <Link
              href={`/obiect/${item.id}`}
              className="font-display font-bold text-sm text-ink hover:text-ochre truncate transition-colors"
            >
              {item.title}
            </Link>

            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 border ${
                isAvailable
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                  : "bg-slate-100 text-slate-600 border-slate-200/80"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isAvailable
                    ? "bg-emerald-500"
                    : isArchived
                    ? "bg-slate-500"
                    : "bg-slate-400"
                }`}
                aria-hidden="true"
              />
              {isAvailable ? "Disponibil" : isArchived ? "Arhivat" : "Pe pauză"}
            </span>
          </div>

          {/* Rând 2: locație + categorie (o singură dată) */}
          <div className="flex items-center gap-1 text-xs text-ink-muted min-w-0">
            <MapPin
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="truncate">
              {item.city} &middot; {categoryLabel}
            </span>
          </div>

          {/* Rând 3: preț pe zi + garanție discretă */}
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 pt-0.5">
            <span className="font-display font-extrabold text-sm text-ink">
              {Number(item.price_per_day).toFixed(0)} RON
            </span>
            <span className="text-xs text-ink-muted">/ zi</span>
            {item.deposit_ron && Number(item.deposit_ron) > 0 ? (
              <span className="text-[11px] text-ink-muted">
                &middot; Garanție {Number(item.deposit_ron).toFixed(0)} RON
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Mesaje de eroare sau informare (ex. arhivare automată) */}
      {errorMsg && (
        <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}
      {infoMsg && (
        <div className="mt-2.5 rounded-xl border border-ochre/30 bg-ochre-light px-3 py-2 text-xs text-ink">
          {infoMsg}
        </div>
      )}

      {/* Bară compactă de acțiuni rapide */}
      <div className="pt-2.5 mt-2.5 border-t border-slate-100 flex items-center gap-2">
        {!confirmDelete ? (
          <>
            <Link
              href={`/listarile-mele/${item.id}/editeaza`}
              className="rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink px-3 py-1.5 flex-1 inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Pencil
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Editează</span>
            </Link>

            <button
              type="button"
              disabled={busy}
              onClick={handleToggleStatus}
              className="rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink px-3 py-1.5 flex-1 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {busy ? (
                <Loader2
                  className="w-3.5 h-3.5 animate-spin shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              ) : isAvailable ? (
                <Pause
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              ) : (
                <Play
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              )}
              <span>
                {busy ? "Se aplică..." : isAvailable ? "Pauză" : "Activează"}
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              aria-label="Șterge anunțul"
              title="Șterge anunțul"
              className="w-8 h-8 shrink-0 rounded-full border border-rose-200/80 bg-rose-50/60 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center transition-colors disabled:opacity-50"
            >
              <Trash2
                className="w-3.5 h-3.5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </button>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-medium text-rose-700">
              Ștergi anunțul?
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={handleDelete}
                className="rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold px-3 py-1.5 transition-colors disabled:opacity-50"
              >
                {busy ? "Se șterge..." : "Confirmă"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
                className="rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink px-3 py-1.5 transition-colors disabled:opacity-50"
              >
                Nu
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
