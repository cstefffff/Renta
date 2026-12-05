"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  CheckCircle2,
  ShieldCheck,
  X,
} from "lucide-react";
import { adminSetUserBanAction } from "@/app/actions/admin";

/**
 * ============================================================================
 * RentA — Panou Reutilizabil de Suspendare / Deblocare Utilizator
 * (`components/admin/AdminUserBanPanel.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Componentă modulară React (`"use client"`) reutilizată atât inline în tab-ul
 *   `Utilizatori` din `/admin`, cât și în Inspectorul 360° (`/admin/utilizatori/[id]`).
 * - E analogul unui widget de formular (`UserSuspensionDialog`) care colectează
 *   parametrii de suspendare (motiv obligatoriu, durată rapidă sau dată exactă,
 *   pauzare automată a anunțurilor active) și invocă Server Action-ul protejat
 *   `adminSetUserBanAction`.
 * - Toate verificările critice (rol `admin`, anti-self-ban, protecție alți admini,
 *   notificare și jurnalizare în `admin_audit_logs`) se execută atomic în PostgreSQL.
 */

export interface AdminUserBanPanelProps {
  userId: string;
  userName: string;
  isCurrentlyBanned: boolean;
  bannedReason?: string | null;
  bannedUntil?: string | null;
  bannedAt?: string | null;
  /** Callback opțional pentru închiderea panoului când este deschis inline într-un tabel */
  onClose?: () => void;
  /** Callback apelat după o acțiune reușită (pentru feedback global și `router.refresh()`) */
  onSuccess?: (message: string) => void;
  /** Callback opțional de eroare */
  onError?: (message: string) => void;
  /** Mod vizual mai compact atunci când este randat în interiorul unui rând de tabel */
  compact?: boolean;
}

type BanDurationPreset = "permanent" | "7d" | "30d" | "custom";

function formatDateTimeRo(iso: string | null | undefined): string {
  if (!iso) return "—";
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
 * Calculează valoarea implicită pentru `<input type="datetime-local">` (peste 7 zile)
 * în formatul local `YYYY-MM-DDTHH:mm`.
 */
function buildDefaultCustomDateLocal(): string {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(
    future.getDate()
  )}T${pad(future.getHours())}:${pad(future.getMinutes())}`;
}

export function AdminUserBanPanel({
  userId,
  userName,
  isCurrentlyBanned,
  bannedReason,
  bannedUntil,
  bannedAt,
  onClose,
  onSuccess,
  onError,
  compact = false,
}: AdminUserBanPanelProps) {
  const [reason, setReason] = useState("");
  const [durationPreset, setDurationPreset] =
    useState<BanDurationPreset>("permanent");
  const [customUntil, setCustomUntil] = useState<string>(() =>
    buildDefaultCustomDateLocal()
  );
  const [pauseActiveListings, setPauseActiveListings] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSuspendSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);

    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      const msg =
        "Introdu un motiv clar pentru suspendarea contului (minim 3 caractere).";
      setLocalError(msg);
      onError?.(msg);
      return;
    }

    let resolvedBannedUntil: string | null = null;
    if (durationPreset === "7d") {
      resolvedBannedUntil = new Date(
        Date.now() + 7 * 24 * 60 * 60 * 1000
      ).toISOString();
    } else if (durationPreset === "30d") {
      resolvedBannedUntil = new Date(
        Date.now() + 30 * 24 * 60 * 60 * 1000
      ).toISOString();
    } else if (durationPreset === "custom") {
      if (!customUntil.trim()) {
        const msg = "Selectează data și ora de expirare a suspendării.";
        setLocalError(msg);
        onError?.(msg);
        return;
      }
      const parsed = new Date(customUntil);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        const msg =
          "Data de expirare a suspendării trebuie să fie validă și în viitor.";
        setLocalError(msg);
        onError?.(msg);
        return;
      }
      resolvedBannedUntil = parsed.toISOString();
    }

    setSubmitting(true);
    try {
      const res = await adminSetUserBanAction({
        targetUserId: userId,
        isBanned: true,
        reason: cleanReason,
        bannedUntil: resolvedBannedUntil,
        pauseActiveListings,
      });

      if (res.success || res.ok) {
        const msg =
          res.message ||
          `Contul utilizatorului ${userName} a fost suspendat cu succes.`;
        setReason("");
        onSuccess?.(msg);
        onClose?.();
      } else {
        const msg =
          res.error ||
          res.message ||
          "Nu am putut suspenda contul utilizatorului.";
        setLocalError(msg);
        onError?.(msg);
      }
    } catch {
      const msg = "A apărut o eroare neașteptată la suspendarea contului.";
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLiftBan() {
    setLocalError(null);
    setSubmitting(true);
    try {
      const res = await adminSetUserBanAction({
        targetUserId: userId,
        isBanned: false,
      });

      if (res.success || res.ok) {
        const msg =
          res.message ||
          `Suspendarea pentru contul ${userName} a fost ridicată.`;
        onSuccess?.(msg);
        onClose?.();
      } else {
        const msg =
          res.error ||
          res.message ||
          "Nu am putut ridica suspendarea contului.";
        setLocalError(msg);
        onError?.(msg);
      }
    } catch {
      const msg = "A apărut o eroare neașteptată la ridicarea suspendării.";
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setSubmitting(false);
    }
  }

  // Cazul 1: Utilizatorul ESTE suspendat activ — afișăm detaliile și butonul de deblocare
  if (isCurrentlyBanned) {
    return (
      <div
        className={`rounded-xl border border-rose-200 bg-rose-50/70 ${
          compact ? "p-3.5" : "p-4"
        } space-y-3`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="p-1.5 rounded-lg bg-rose-100 text-rose-700 shrink-0 mt-0.5">
              <Ban className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-display text-xs sm:text-sm font-bold text-rose-900">
                  Cont suspendat activ — {userName}
                </h4>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 border border-rose-200 text-rose-800 font-mono text-[10px] font-semibold">
                  {bannedUntil ? "Temporar" : "Permanent"}
                </span>
              </div>
              <p className="text-xs text-rose-900/90 leading-relaxed">
                <strong className="font-semibold">Motiv:</strong>{" "}
                {bannedReason || "Nespecificat în jurnal"}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-rose-800/90">
                {bannedAt && (
                  <span>Aplicat la: {formatDateTimeRo(bannedAt)}</span>
                )}
                <span className="inline-flex items-center gap-1">
                  <CalendarClock
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>
                    Expiră:{" "}
                    {bannedUntil
                      ? formatDateTimeRo(bannedUntil)
                      : "Permanent (fără expirare)"}
                  </span>
                </span>
              </div>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Închide panoul de suspendare"
              className="p-1 rounded-lg text-rose-700/80 hover:text-rose-900 hover:bg-rose-100 transition-colors shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
            </button>
          )}
        </div>

        {localError && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs text-rose-700 font-medium">
            <AlertTriangle
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>{localError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors disabled:opacity-50"
            >
              Închide
            </button>
          )}
          <button
            type="button"
            onClick={handleLiftBan}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50"
          >
            <ShieldCheck
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>
              {submitting ? "Se procesează..." : "Ridică suspendarea"}
            </span>
          </button>
        </div>
      </div>
    );
  }

  // Cazul 2: Utilizatorul NU este suspendat — formular complet de suspendare
  return (
    <form
      onSubmit={handleSuspendSubmit}
      className={`rounded-xl border border-rose-200/90 bg-rose-50/40 ${
        compact ? "p-3.5" : "p-4"
      } space-y-3`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-ink">
          <Ban
            className="w-4 h-4 text-rose-600 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>
            Suspendă contul:{" "}
            <span className="text-rose-700">{userName}</span>
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide panoul de suspendare"
            className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-white/80 transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Motiv obligatoriu */}
      <div className="space-y-1">
        <label
          htmlFor={`ban-reason-${userId}`}
          className="block text-[11px] font-semibold text-ink"
        >
          Motiv suspendare <span className="text-rose-600">*</span>
        </label>
        <input
          id={`ban-reason-${userId}`}
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ex: Încălcare termeni / nepredare echipament"
          required
          maxLength={1000}
          className="catalog-input text-base sm:text-xs py-2 bg-white"
        />
      </div>

      {/* Durată rapidă */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-semibold text-ink">
          Durată suspendare
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "permanent", label: "Permanent" },
              { id: "7d", label: "7 zile" },
              { id: "30d", label: "30 zile" },
              { id: "custom", label: "Dată personalizată" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDurationPreset(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                durationPreset === opt.id
                  ? "bg-rose-600 text-white border-rose-600 shadow-2xs"
                  : "bg-white text-ink border-slate-200 hover:bg-slate-50"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {durationPreset === "custom" && (
          <div className="pt-1 max-w-xs">
            <label
              htmlFor={`ban-until-${userId}`}
              className="block text-[11px] text-ink-muted mb-1"
            >
              Suspendat până la (data și ora locală):
            </label>
            <input
              id={`ban-until-${userId}`}
              type="datetime-local"
              value={customUntil}
              onChange={(e) => setCustomUntil(e.target.value)}
              required
              className="catalog-input text-base sm:text-xs py-1.5 bg-white font-mono"
            />
          </div>
        )}
      </div>

      {/* Checkbox pauzare automată anunțuri active */}
      <label className="flex items-start gap-2.5 cursor-pointer select-none pt-0.5">
        <input
          type="checkbox"
          checked={pauseActiveListings}
          onChange={(e) => setPauseActiveListings(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-ochre focus:ring-ochre"
        />
        <span className="text-xs text-ink leading-snug">
          Pune automat pe pauză anunțurile active ale utilizatorului
        </span>
      </label>

      {localError && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs text-rose-700 font-medium">
          <AlertTriangle
            className="w-3.5 h-3.5 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>{localError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
          <CheckCircle2
            className="w-3.5 h-3.5 text-ochre shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>Utilizatorul va fi notificat și decizia va fi salvată în audit.</span>
        </span>
        <div className="flex items-center gap-2">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors disabled:opacity-50"
            >
              Anulează
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-2xs transition-colors disabled:opacity-50"
          >
            <Ban className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{submitting ? "Se suspendă..." : "Suspendă cont"}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
