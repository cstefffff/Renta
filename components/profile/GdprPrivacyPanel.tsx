"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Mail, Shield, Trash2 } from "lucide-react";
import {
  anonymizeMyAccountAction,
  exportMyGdprDataAction,
} from "@/app/actions/legal";
import { updateMyMarketingOptInAction } from "@/app/actions/marketing";

/**
 * Panou Controale GDPR & Confidențialitate (`components/profile/GdprPrivacyPanel.tsx`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Componentă Client (`"use client"`) cu stare locală (`useState`) pentru
 *   acțiunile GDPR ale utilizatorului autentificat:
 *   1. Art. 20 GDPR — Portabilitatea datelor: descarcă o arhivă JSON completă
 *      folosind `Blob` și `URL.createObjectURL` direct în browser.
 *   2. Art. 17 GDPR — Dreptul la ștergere / anonimizare: cere confirmare explicită
 *      prin tastarea frazei `STERGE CONTUL` înainte de apelul ireversibil către server.
 */
interface GdprPrivacyPanelProps {
  /** Preferința GDPR curentă de primire comunicări promoționale (citită pe server). */
  initialMarketingOptIn?: boolean;
}

export function GdprPrivacyPanel({
  initialMarketingOptIn = true,
}: GdprPrivacyPanelProps) {
  // Stare pentru preferința GDPR comunicări promoționale (Faza 19 / M19.3)
  const [marketingOptIn, setMarketingOptIn] = useState<boolean>(
    initialMarketingOptIn
  );
  const [optInBusy, setOptInBusy] = useState(false);
  const [optInMsg, setOptInMsg] = useState<string | null>(null);
  const [optInError, setOptInError] = useState<string | null>(null);

  // Stare pentru export JSON (Art. 20)
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Stare pentru anonimizare cont (Art. 17)
  const [showDeleteZone, setShowDeleteZone] = useState(false);
  const [confirmationText, setConfirmationText] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleToggleMarketingOptIn() {
    const nextValue = !marketingOptIn;
    setOptInBusy(true);
    setOptInMsg(null);
    setOptInError(null);

    try {
      const res = await updateMyMarketingOptInAction(nextValue);
      if (!res.success) {
        setOptInError(
          res.error || "Nu am putut salva preferința de comunicare."
        );
        return;
      }

      setMarketingOptIn(res.data?.optIn ?? nextValue);
      setOptInMsg(
        res.message ||
          (nextValue
            ? "Preferința salvată: vei primi oferte și coduri promoționale RentA."
            : "Preferința salvată: te-ai dezabonat de la comunicările promoționale.")
      );
    } catch {
      setOptInError(
        "Eroare la comunicarea cu serverul. Încearcă din nou."
      );
    } finally {
      setOptInBusy(false);
    }
  }

  async function handleExportData() {
    setExportBusy(true);
    setExportMsg(null);
    setExportError(null);

    try {
      const res = await exportMyGdprDataAction();
      if (!res.success || !res.data) {
        setExportError(
          res.error || "Nu am putut genera arhiva datelor tale personale."
        );
        return;
      }

      const jsonContent = JSON.stringify(res.data, null, 2);
      const blob = new Blob([jsonContent], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const today = new Date().toISOString().slice(0, 10);

      const link = document.createElement("a");
      link.href = url;
      link.download = `renta-gdpr-export-${today}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setExportMsg(
        "Copia datelor tale personale a fost generată și descărcată."
      );
    } catch {
      setExportError(
        "Eroare la comunicarea cu serverul în timpul descărcării datelor."
      );
    } finally {
      setExportBusy(false);
    }
  }

  async function handleAnonymizeAccount(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setDeleteError(null);

    if (confirmationText.trim() !== "STERGE CONTUL") {
      setDeleteError(
        'Pentru a confirma acțiunea ireversibilă, tastează exact "STERGE CONTUL".'
      );
      return;
    }

    setDeleteBusy(true);

    try {
      const res = await anonymizeMyAccountAction(confirmationText.trim());
      if (!res.success) {
        setDeleteError(
          res.error ||
            "Nu am putut anonimiza contul. Verifică să nu ai rezervări active."
        );
        return;
      }

      // Redirect complet la prima pagină după închiderea și delogarea contului
      window.location.href = "/";
    } catch {
      setDeleteError(
        "Eroare de rețea în timpul anonimizării contului. Încearcă din nou."
      );
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <section
      id="gdpr-privacy"
      className="bg-white border border-slate-200/90 rounded-2xl px-5 py-4 shadow-sm space-y-3"
    >
      {/* Rând principal compact, orizontal pe desktop */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Stânga: Iconiță Shield + Titlu + 1 rând text */}
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-slate-100 text-ink-muted flex items-center justify-center shrink-0">
            <Shield
              className="w-4 h-4"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-ink">
              Controlul datelor tale
            </h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              Poți descărca o copie a datelor tale sau poți solicita închiderea
              contului.{" "}
              <Link
                href="/confidentialitate"
                className="text-ochre font-semibold hover:underline whitespace-nowrap"
              >
                Politica de confidențialitate &rarr;
              </Link>
            </p>
          </div>
        </div>

        {/* Dreapta: Cele 2 butoane compacte aliniate orizontal */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportData}
            disabled={exportBusy}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-ink transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download
              className="w-3.5 h-3.5 text-ochre shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>{exportBusy ? "Se pregătește..." : "Descarcă datele"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowDeleteZone((prev) => !prev);
              setDeleteError(null);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>{showDeleteZone ? "Anulează" : "Șterge contul"}</span>
          </button>
        </div>
      </div>

      {/* Rând dedicat GDPR Marketing Opt-In (Comunicări promoționale) */}
      <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-ochre-light/70 text-ochre flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-xs sm:text-sm font-bold text-ink">
                Comunicări promoționale
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  marketingOptIn
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-slate-100 text-ink-muted border-slate-200"
                }`}
              >
                {marketingOptIn ? "Activat" : "Dezabonat"}
              </span>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Primește oferte, noutăți și coduri promoționale RentA.
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={marketingOptIn}
          aria-label="Primește oferte, noutăți și coduri promoționale RentA"
          disabled={optInBusy}
          onClick={() => void handleToggleMarketingOptIn()}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-ochre/30 disabled:opacity-50 cursor-pointer ${
            marketingOptIn ? "bg-ochre" : "bg-slate-300"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
              marketingOptIn ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {/* Feedback preferință GDPR marketing */}
      {optInMsg && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800"
        >
          {optInMsg}
        </div>
      )}

      {optInError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800"
        >
          {optInError}
        </div>
      )}

      {/* Feedback export date */}
      {exportMsg && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800"
        >
          {exportMsg}
        </div>
      )}

      {exportError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800"
        >
          {exportError}
        </div>
      )}

      {/* Zona compactă de confirmare pentru ștergerea contului (deschisă doar la click) */}
      {showDeleteZone && (
        <form
          onSubmit={handleAnonymizeAccount}
          className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-3"
        >
          <p className="text-xs text-ink-muted leading-relaxed">
            Acțiune ireversibilă: datele tale personale vor fi anonimizate,
            listările active vor fi dezactivate, iar sesiunea va fi închisă.
            Pentru confirmare, tastează exact{" "}
            <strong className="font-mono text-rose-700">STERGE CONTUL</strong>:
          </p>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <input
              type="text"
              value={confirmationText}
              onChange={(e) => setConfirmationText(e.target.value)}
              placeholder="STERGE CONTUL"
              disabled={deleteBusy}
              aria-label="Confirmare ștergere cont"
              className="catalog-input max-w-xs font-mono"
            />

            <button
              type="submit"
              disabled={
                deleteBusy || confirmationText.trim() !== "STERGE CONTUL"
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              <Trash2
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>
                {deleteBusy ? "Se închide contul..." : "Confirmă ștergerea"}
              </span>
            </button>
          </div>

          {deleteError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800"
            >
              {deleteError}
            </div>
          )}
        </form>
      )}
    </section>
  );
}
