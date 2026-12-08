"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  FileText,
  Landmark,
  Loader2,
  Pencil,
  Receipt,
  ShieldCheck,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  removePayoutAccountAction,
  startPayoutOnboardingAction,
  updatePayoutAccountAction,
} from "@/app/actions/payments";
import { isSafeExternalRedirectUrl } from "@/lib/security/url";
import type {
  DepositStatus,
  EFacturaStatus,
  InvoiceRecord,
  PaymentMode,
  PaymentRecord,
  PaymentStatus,
  PayoutAccount,
  PayoutOnboardingStatus,
} from "@/lib/types/database";

/**
 * Panou Interactiv de Plăți și Încasări (`components/payments/PayoutOnboardingPanel.tsx`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Aceasta este o componentă Client (`"use client"`), echivalentul unui Controller UI
 *   cu stare locală (`useState`) care primește datele inițiale de la Server Component
 *   (`app/(dashboard)/profil/plati/page.tsx`) prin `props` (ca parametrii unui constructor).
 * - La activarea contului bancar, apelează Server Action-ul `startPayoutOnboardingAction`
 *   (apel securizat pe server) și actualizează interfața prin `router.refresh()`.
 */
interface PayoutOnboardingPanelProps {
  mode: PaymentMode;
  initialAccount: PayoutAccount | null;
  payments: PaymentRecord[];
  invoices?: InvoiceRecord[];
  invoicesMigrationMissing?: boolean;
  migrationMissing?: boolean;
  currentUserId: string;
}

/** Formatează sumele în RON curat (ex: "120" sau "120,50") pentru o citire rapidă. */
function formatRon(value: number): string {
  const num = Number(value || 0);
  return Number.isInteger(num)
    ? num.toLocaleString("ro-RO")
    : num.toLocaleString("ro-RO", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
}

/** Formatează data calendaristică în format românesc scurt (ex: "12 apr. 2026"). */
function formatDateRo(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("ro-RO", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getOnboardingBadge(status: PayoutOnboardingStatus | null) {
  switch (status) {
    case "active":
      return {
        label: "Activ și verificat",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dotClass: "bg-emerald-500",
      };
    case "pending":
      return {
        label: "În verificare",
        className: "bg-amber-50 text-amber-800 border-amber-200",
        dotClass: "bg-amber-500",
      };
    case "restricted":
      return {
        label: "Necesită atenție",
        className: "bg-rose-50 text-rose-700 border-rose-200",
        dotClass: "bg-rose-500",
      };
    default:
      return {
        label: "Neconfigurat",
        className: "bg-amber-50 text-amber-800 border-amber-200",
        dotClass: "bg-amber-500",
      };
  }
}

function getPaymentStatusBadge(status: PaymentStatus) {
  switch (status) {
    case "released":
      return {
        label: "Decontată",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "paid":
      return {
        label: "Plată protejată",
        className: "bg-ochre-light text-ochre border-ochre/25",
      };
    case "authorized":
      return {
        label: "Autorizată",
        className: "bg-sky-50 text-sky-700 border-sky-200",
      };
    case "refunded":
      return {
        label: "Rambursată",
        className: "bg-slate-100 text-slate-600 border-slate-200",
      };
    case "disputed":
      return {
        label: "În verificare",
        className: "bg-rose-50 text-rose-700 border-rose-200",
      };
    default:
      return {
        label: "În așteptare",
        className: "bg-amber-50 text-amber-800 border-amber-200",
      };
  }
}

function getDepositStatusBadge(status: DepositStatus) {
  switch (status) {
    case "held":
      return {
        label: "Garanție returnabilă",
        className: "bg-amber-50 text-amber-800 border-amber-200",
      };
    case "released":
      return {
        label: "Garanție returnată",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "captured":
      return {
        label: "Garanție reținută",
        className: "bg-rose-50 text-rose-700 border-rose-200",
      };
    default:
      return null;
  }
}

function getEFacturaBadge(status: EFacturaStatus) {
  switch (status) {
    case "accepted":
      return {
        label: "e-Factura acceptată",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "submitted":
      return {
        label: "e-Factura transmisă",
        className: "bg-sky-50 text-sky-700 border-sky-200",
      };
    case "pending_anaf":
      return {
        label: "În așteptare ANAF",
        className: "bg-ochre-light text-ochre border-ochre/25",
      };
    case "rejected":
      return {
        label: "Necesită revizuire",
        className: "bg-rose-50 text-rose-700 border-rose-200",
      };
    default:
      return {
        label: "Factură standard",
        className: "bg-slate-100 text-slate-600 border-slate-200",
      };
  }
}

export function PayoutOnboardingPanel({
  mode,
  initialAccount,
  payments,
  invoices = [],
  invoicesMigrationMissing = false,
  migrationMissing = false,
  currentUserId,
}: PayoutOnboardingPanelProps) {
  const router = useRouter();
  const [account, setAccount] = useState<PayoutAccount | null>(initialAccount);
  const [ibanLast4, setIbanLast4] = useState<string>(
    initialAccount?.iban_last4 ?? ""
  );
  const [busy, setBusy] = useState(false);
  const [isEditingAccount, setIsEditingAccount] = useState(false);
  const [editIbanInput, setEditIbanInput] = useState("");
  const [isOpeningPortal, setIsOpeningPortal] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isAccountActive = account?.onboarding_status === "active";
  const statusBadge = getOnboardingBadge(account?.onboarding_status ?? null);

  // Calculăm indicatorii financiari sumari (KPI) din istoricul tranzacțiilor
  const totalEarnedAsOwner = payments
    .filter(
      (p) => p.owner_id === currentUserId && p.payment_status === "released"
    )
    .reduce((sum, p) => sum + Number(p.owner_payout_ron || 0), 0);

  const totalInProgress = payments
    .filter(
      (p) => p.payment_status === "paid" || p.payment_status === "authorized"
    )
    .reduce((sum, p) => sum + Number(p.total_charged_ron || 0), 0);

  async function handleStartOnboarding(
    event?: React.FormEvent<HTMLFormElement>
  ) {
    if (event) event.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const sanitizedIban = ibanLast4.replace(/\D/g, "").slice(0, 4);

    try {
      const res = await startPayoutOnboardingAction(
        mode === "sandbox" && sanitizedIban.length > 0
          ? sanitizedIban
          : undefined
      );

      if (!res.success) {
        setErrorMsg(
          res.error || "Nu s-a putut activa contul bancar pentru încasări."
        );
        return;
      }

      if (res.data?.onboardingUrl) {
        if (isSafeExternalRedirectUrl(res.data.onboardingUrl, ["stripe.com"])) {
          window.location.href = res.data.onboardingUrl;
          return;
        }
        setErrorMsg("Link-ul de activare returnat de procesator este invalid.");
        return;
      }

      if (res.data?.account) {
        setAccount(res.data.account);
      }

      setSuccessMsg(
        "Contul tău bancar pentru încasări a fost activat și verificat cu succes."
      );
      router.refresh();
    } catch {
      setErrorMsg("Eroare la comunicarea cu serverul. Încearcă din nou.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Deschide editarea contului bancar:
   * - În modul cu portal extern (`mode === "stripe"`), apelează direct Server Action-ul
   *   pentru a obține link-ul securizat de administrare.
   * - În modul standard, deschide formularul inline de actualizare/eliminare IBAN.
   */
  async function handleOpenEdit() {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (mode === "stripe") {
      setIsOpeningPortal(true);
      try {
        const res = await updatePayoutAccountAction();
        if (!res.success) {
          setErrorMsg(
            res.error ||
              "Nu s-a putut deschide panoul de administrare a contului bancar."
          );
          return;
        }
        if (res.data?.portalUrl) {
          if (isSafeExternalRedirectUrl(res.data.portalUrl, ["stripe.com"])) {
            window.location.href = res.data.portalUrl;
            return;
          }
          setErrorMsg("Link-ul portalului bancar este invalid.");
          return;
        }
        // Fallback dacă nu există un portal extern asociat contului
        setEditIbanInput("");
        setConfirmingRemove(false);
        setIsEditingAccount(true);
      } catch {
        setErrorMsg("Eroare la comunicarea cu serverul. Încearcă din nou.");
      } finally {
        setIsOpeningPortal(false);
      }
      return;
    }

    setEditIbanInput("");
    setConfirmingRemove(false);
    setIsEditingAccount(true);
  }

  /** Salvează noul IBAN (sau ultimele 4 cifre) prin Server Action. */
  async function handleSaveIban(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSavingEdit(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await updatePayoutAccountAction(editIbanInput);

      if (!res.success) {
        setErrorMsg(
          res.error || "Nu s-a putut actualiza contul bancar pentru încasări."
        );
        return;
      }

      if (res.data?.portalUrl) {
        if (isSafeExternalRedirectUrl(res.data.portalUrl, ["stripe.com"])) {
          window.location.href = res.data.portalUrl;
          return;
        }
        setErrorMsg("Link-ul portalului bancar este invalid.");
        return;
      }

      if (res.data?.account) {
        setAccount(res.data.account);
        setIbanLast4(res.data.account.iban_last4 ?? "");
      }

      setIsEditingAccount(false);
      setEditIbanInput("");
      setConfirmingRemove(false);
      setSuccessMsg(
        res.message || "Contul bancar pentru încasări a fost actualizat."
      );
      router.refresh();
    } catch {
      setErrorMsg("Eroare la comunicarea cu serverul. Încearcă din nou.");
    } finally {
      setIsSavingEdit(false);
    }
  }

  function handleCancelEdit() {
    setIsEditingAccount(false);
    setEditIbanInput("");
    setConfirmingRemove(false);
    setErrorMsg(null);
  }

  /** Elimină contul bancar configurat după confirmarea inline în 2 pași. */
  async function handleRemoveAccount() {
    setIsRemoving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await removePayoutAccountAction();

      if (!res.success) {
        setErrorMsg(
          res.error || "Nu s-a putut elimina contul bancar pentru încasări."
        );
        return;
      }

      if (res.data?.account) {
        setAccount(res.data.account);
      }

      setIbanLast4("");
      setIsEditingAccount(false);
      setEditIbanInput("");
      setConfirmingRemove(false);
      setSuccessMsg(res.message || "Contul bancar a fost eliminat.");
      router.refresh();
    } catch {
      setErrorMsg("Eroare la comunicarea cu serverul. Încearcă din nou.");
    } finally {
      setIsRemoving(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* 1. RÂND COMPACT KPI (identic cu mini-cardurile din /profil și /rezervarile-mele) */}
      <section
        aria-label="Sumar financiar"
        className="grid grid-cols-3 gap-2 sm:gap-3"
      >
        {/* KPI 1: Total încasat */}
        <div className="p-2.5 sm:p-3.5 rounded-2xl border bg-white border-slate-200/80 shadow-2xs">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Wallet
                className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
            <span className="text-base sm:text-xl font-display font-extrabold text-ink leading-none truncate">
              {formatRon(totalEarnedAsOwner)}{" "}
              <span className="text-[10px] sm:text-xs font-mono font-semibold text-ink-muted">
                RON
              </span>
            </span>
          </div>
          <div className="text-[11px] sm:text-xs font-medium text-ink-muted truncate mt-1.5">
            Total încasat
          </div>
        </div>

        {/* KPI 2: Plăți în curs */}
        <div className="p-2.5 sm:p-3.5 rounded-2xl border bg-white border-slate-200/80 shadow-2xs">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-ochre-light text-ochre flex items-center justify-center shrink-0">
              <ShieldCheck
                className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
            <span className="text-base sm:text-xl font-display font-extrabold text-ink leading-none truncate">
              {formatRon(totalInProgress)}{" "}
              <span className="text-[10px] sm:text-xs font-mono font-semibold text-ink-muted">
                RON
              </span>
            </span>
          </div>
          <div className="text-[11px] sm:text-xs font-medium text-ink-muted truncate mt-1.5">
            Plăți în curs
          </div>
        </div>

        {/* KPI 3: Tranzacții */}
        <div className="p-2.5 sm:p-3.5 rounded-2xl border bg-white border-slate-200/80 shadow-2xs">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <Receipt
                className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </span>
            <span className="text-base sm:text-xl font-display font-extrabold text-ink leading-none">
              {payments.length}
            </span>
          </div>
          <div className="text-[11px] sm:text-xs font-medium text-ink-muted truncate mt-1.5">
            Tranzacții
          </div>
        </div>
      </section>

      {/* Avertizare discretă dacă serviciul de plăți nu este inițializat în baza de date */}
      {migrationMissing && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-xs text-amber-950">
          <AlertTriangle
            className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            Serviciul de plăți nu este încă activat pe acest mediu. Contactează
            administratorul sau rulează actualizarea bazei de date pentru
            modulul de plăți.
          </p>
        </div>
      )}

      {/* 2. CARD CONT BANCAR PENTRU ÎNCASĂRI */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 shadow-2xs space-y-3.5">
        {/* Antet card */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0">
                <Landmark
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </span>
              <h2 className="font-display text-base font-bold text-ink truncate">
                Cont bancar
              </h2>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 ${statusBadge.className}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${statusBadge.dotClass}`}
                aria-hidden="true"
              />
              <span>{statusBadge.label}</span>
            </span>
          </div>

          <p className="text-xs text-ink-muted">
            Primești 90% din fiecare închiriere finalizată, direct în cont.
          </p>
        </div>

        {/* Casetă compactă curată pentru IBAN */}
        <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-ink-muted">
            <CreditCard
              className="w-3.5 h-3.5 text-ink-muted shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>
              {account?.iban_last4 ? (
                <>
                  IBAN configurat:{" "}
                  <strong className="font-mono text-ink">
                    RO•• •••• •••• •••• {account.iban_last4}
                  </strong>
                </>
              ) : (
                "Niciun IBAN configurat încă"
              )}
            </span>
          </div>

          {isAccountActive && (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                <CheckCircle2
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Transfer automat activ</span>
              </span>

              {!isEditingAccount && (
                <button
                  type="button"
                  onClick={handleOpenEdit}
                  disabled={isOpeningPortal || migrationMissing}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-ink transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isOpeningPortal ? (
                    <>
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Se deschide...</span>
                    </>
                  ) : (
                    <>
                      <Pencil
                        className="w-3.5 h-3.5"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      <span>Modifică</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Mesaje de feedback */}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
          >
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
          >
            {successMsg}
          </div>
        )}

        {/* Formular inline de editare / eliminare cont bancar */}
        {isEditingAccount && isAccountActive && (
          <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-3">
            <form onSubmit={handleSaveIban} className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="edit-iban-input"
                  className="block text-xs font-semibold text-ink"
                >
                  IBAN nou (sau ultimele 4 cifre)
                </label>
                <input
                  id="edit-iban-input"
                  type="text"
                  autoComplete="off"
                  value={editIbanInput}
                  onChange={(e) => setEditIbanInput(e.target.value)}
                  placeholder="Ex: RO49AAAA...4242 sau 4242"
                  disabled={isSavingEdit || isRemoving || migrationMissing}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm placeholder:text-xs font-mono text-ink placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-ochre/30 focus:border-ochre"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={isSavingEdit || isRemoving || migrationMissing}
                  className="inline-flex items-center gap-1.5 bg-ochre hover:bg-ochre-hover text-white rounded-full px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSavingEdit && (
                    <Loader2
                      className="w-3.5 h-3.5 animate-spin"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  )}
                  <span>{isSavingEdit ? "Se salvează..." : "Salvează"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={isSavingEdit || isRemoving}
                  className="rounded-full border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-ink transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Anulează
                </button>
              </div>
            </form>

            {/* Separator discret + eliminare cont bancar cu confirmare în 2 pași */}
            <div className="pt-2.5 border-t border-slate-200/80">
              {!confirmingRemove ? (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setConfirmingRemove(true);
                  }}
                  disabled={isSavingEdit || isRemoving || migrationMissing}
                  className="inline-flex items-center gap-1.5 text-rose-600 hover:text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Trash2
                    className="w-3.5 h-3.5"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Elimină contul bancar</span>
                </button>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2.5">
                  <p className="text-xs font-medium text-rose-900">
                    Sigur vrei să elimini contul bancar?
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRemoveAccount}
                      disabled={isRemoving}
                      className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {isRemoving && (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {isRemoving ? "Se elimină..." : "Confirmă eliminarea"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingRemove(false)}
                      disabled={isRemoving}
                      className="rounded-full border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-ink transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      Renunță
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Acțiune activare / configurare cont dacă nu este activ */}
        {!isAccountActive &&
          (mode === "sandbox" ? (
            <form
              onSubmit={handleStartOnboarding}
              className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1"
            >
              <div className="flex-1 space-y-1">
                <label
                  htmlFor="iban-last4"
                  className="block text-xs font-semibold text-ink"
                >
                  Ultimele 4 cifre ale contului IBAN (opțional)
                </label>
                <input
                  id="iban-last4"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  value={ibanLast4}
                  onChange={(e) =>
                    setIbanLast4(e.target.value.replace(/\D/g, "").slice(0, 4))
                  }
                  placeholder="ex: 4242"
                  disabled={busy || migrationMissing}
                  className="catalog-input max-w-xs text-sm placeholder:text-xs font-mono"
                />
              </div>

              <button
                type="submit"
                disabled={busy || migrationMissing}
                className="catalog-btn-primary whitespace-nowrap text-xs sm:text-sm"
              >
                {busy
                  ? "Se activează contul..."
                  : "Activează contul pentru încasări"}
              </button>
            </form>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-xs text-ink-muted leading-relaxed">
                Finalizează configurarea contului bancar pentru a încasa automat
                veniturile din închirieri.
              </p>
              <button
                type="button"
                disabled={busy || migrationMissing}
                onClick={() => handleStartOnboarding()}
                className="catalog-btn-primary whitespace-nowrap shrink-0 text-xs sm:text-sm"
              >
                {busy ? "Se deschide configurarea..." : "Configurează contul bancar"}
              </button>
            </div>
          ))}
      </section>

      {/* 3. ISTORIC TRANZACȚII (Listă compactă tip inbox) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 className="font-display text-sm sm:text-base font-bold text-ink">
            Istoric tranzacții
          </h2>
          {payments.length > 0 && (
            <span className="text-xs text-ink-muted font-medium">
              {payments.length}{" "}
              {payments.length === 1 ? "tranzacție" : "tranzacții"}
            </span>
          )}
        </div>

        {payments.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200/80 p-8 text-center shadow-2xs space-y-2">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <Receipt
                className="w-5 h-5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>
            <p className="text-sm font-semibold text-ink">
              Nu ai încă tranzacții înregistrate
            </p>
            <p className="text-xs text-ink-muted max-w-sm mx-auto leading-relaxed">
              După confirmarea și plata unei rezervări, sumele încasate și
              statusul garanțiilor returnabile vor apărea automat aici.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {payments.map((payment) => {
              const isOwner = payment.owner_id === currentUserId;
              const pBadge = getPaymentStatusBadge(payment.payment_status);
              const dBadge =
                Number(payment.deposit_amount_ron) > 0
                  ? getDepositStatusBadge(payment.deposit_status)
                  : null;
              const primaryAmount = isOwner
                ? Number(payment.owner_payout_ron)
                : Number(payment.total_charged_ron);

              return (
                <div
                  key={payment.id}
                  className="p-3.5 sm:p-4 hover:bg-slate-50/60 transition-colors space-y-2"
                >
                  {/* Rând principal: iconiță + titlu + dată | sumă */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                          isOwner
                            ? "bg-emerald-50 text-emerald-600"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {isOwner ? (
                          <ArrowDownLeft
                            className="w-4 h-4"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        ) : (
                          <ArrowUpRight
                            className="w-4 h-4"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        )}
                      </span>

                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">
                          {isOwner ? "Încasare închiriere" : "Plată închiriere"}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {formatDateRo(payment.created_at)}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono text-sm font-bold ${
                          isOwner ? "text-emerald-700" : "text-ink"
                        }`}
                      >
                        {isOwner ? "+" : ""}
                        {formatRon(primaryAmount)} RON
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {isOwner ? "Încasare netă" : "Total plătit"}
                      </div>
                    </div>
                  </div>

                  {/* Rând 2: badge-uri status pe propria linie */}
                  <div className="flex flex-wrap items-center gap-1.5 pl-10">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${pBadge.className}`}
                    >
                      {pBadge.label}
                    </span>
                    {dBadge && (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${dBadge.className}`}
                      >
                        {dBadge.label}
                      </span>
                    )}
                  </div>

                  {/* Rând 3: defalcare sume mereu pe propria linie jos, aliniată la stânga */}
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pl-10 text-[11px] text-ink-muted">
                    <span>
                      Chirie:{" "}
                      <span className="font-mono font-semibold text-ink">
                        {formatRon(Number(payment.rental_amount_ron))} RON
                      </span>
                    </span>
                    {Number(payment.deposit_amount_ron) > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Garanție:{" "}
                          <span className="font-mono font-semibold text-ink">
                            {formatRon(Number(payment.deposit_amount_ron))} RON
                          </span>
                        </span>
                      </>
                    )}
                    {isOwner && Number(payment.platform_fee_ron) > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Comision:{" "}
                          <span className="font-mono font-semibold text-ink">
                            {formatRon(Number(payment.platform_fee_ron))} RON
                          </span>
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. FACTURI FISCALE (Listă compactă tip inbox) */}
      {!invoicesMigrationMissing && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2 className="font-display text-sm sm:text-base font-bold text-ink">
              Facturi fiscale
            </h2>
            {invoices.length > 0 && (
              <span className="text-xs text-ink-muted font-medium">
                {invoices.length}{" "}
                {invoices.length === 1 ? "factură" : "facturi"}
              </span>
            )}
          </div>

          {invoices.length === 0 ? (
            <div className="rounded-2xl bg-white border border-slate-200/80 p-6 text-center shadow-2xs space-y-1.5">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <FileText
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <p className="text-sm font-semibold text-ink">
                Nicio factură emisă încă
              </p>
              <p className="text-xs text-ink-muted max-w-sm mx-auto leading-relaxed">
                Facturile pentru comisionul platformei apar automat aici și pot
                fi descărcate în format PDF.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-2xs">
              {invoices.map((invoice) => {
                const eBadge = getEFacturaBadge(invoice.efactura_status);
                return (
                  <Link
                    key={invoice.id}
                    href={`/profil/facturi/${invoice.id}`}
                    className="p-3.5 sm:p-4 hover:bg-slate-50/70 transition-colors flex items-center justify-between gap-3 group"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-ochre-light text-ochre flex items-center justify-center shrink-0 mt-0.5">
                        <FileText
                          className="w-4 h-4"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-sm font-bold text-ink group-hover:text-ochre transition-colors">
                            {invoice.invoice_number}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${eBadge.className}`}
                          >
                            {eBadge.label}
                          </span>
                        </div>
                        <div className="text-xs text-ink-muted truncate">
                          {invoice.client_name}
                          {invoice.client_cui ? ` (${invoice.client_cui})` : ""}{" "}
                          · {formatDateRo(invoice.issued_at)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="font-mono text-sm font-bold text-ink">
                          {formatRon(Number(invoice.total_ron))}{" "}
                          {invoice.currency || "RON"}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          TVA {Number(invoice.vat_rate).toFixed(0)}%
                        </div>
                      </div>
                      <ChevronRight
                        className="w-4 h-4 text-slate-400 group-hover:text-ochre transition-colors shrink-0"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
