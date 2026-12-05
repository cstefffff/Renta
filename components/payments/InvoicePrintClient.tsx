"use client";

import Link from "next/link";
import {
  ChevronRight,
  FileCode2,
  Printer,
} from "lucide-react";
import type { InvoiceRecord } from "@/lib/types/database";

interface InvoicePrintClientProps {
  invoice: InvoiceRecord;
  xmlPreview?: string;
  /** Adresa sediului social al emitentului din `platform_settings` (fallback „București, România”). */
  issuerAddress?: string;
}

/**
 * Vizualizare și imprimare Factură Fiscală A4 (`components/payments/InvoicePrintClient.tsx`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Componentă Client (`"use client"`) deoarece accesează API-uri de browser:
 *   `window.print()` (tipărire / export PDF A4) și `Blob` + `URL.createObjectURL`
 *   (descărcare fișier XML pentru contabilitate / RO e-Factura).
 * - Clasa Tailwind `print:hidden` ascunde automat breadcrumb-ul și butoanele
 *   de acțiune atunci când utilizatorul tipărește sau salvează documentul ca PDF.
 */
export function InvoicePrintClient({
  invoice,
  xmlPreview,
  issuerAddress,
}: InvoicePrintClientProps) {
  const currency = invoice.currency || "RON";
  const resolvedIssuerAddress = issuerAddress?.trim() || "București, România";

  const issuedDateFormatted = new Date(invoice.issued_at).toLocaleDateString(
    "ro-RO",
    {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }
  );

  const bookingReference = invoice.booking_id.slice(0, 8).toUpperCase();
  const subtotalFormatted = `${Number(invoice.subtotal_ron).toFixed(2)} ${currency}`;
  const vatRateFormatted = `${Number(invoice.vat_rate).toFixed(0)}%`;
  const vatAmountFormatted = `${Number(invoice.vat_amount_ron).toFixed(2)} ${currency}`;
  const totalFormatted = `${Number(invoice.total_ron).toFixed(2)} ${currency}`;

  function handlePrintPdf() {
    window.print();
  }

  function handleDownloadXml() {
    if (!xmlPreview) return;

    const blob = new Blob([xmlPreview], {
      type: "application/xml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const safeNumber = invoice.invoice_number.replace(/[^a-zA-Z0-9_-]/g, "_");

    const link = document.createElement("a");
    link.href = url;
    link.download = `RO-eFactura-${safeNumber}.xml`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4 print:space-y-0">
      {/* Antet de pagină compact (ascuns la print / export PDF) */}
      <div className="print:hidden space-y-3">
        {/* Breadcrumb discret fără card exterior */}
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs font-medium text-ink-muted"
        >
          <Link href="/profil" className="hover:text-ochre transition-colors">
            Profil
          </Link>
          <ChevronRight
            className="w-3.5 h-3.5 text-slate-400 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <Link
            href="/profil/plati"
            className="hover:text-ochre transition-colors"
          >
            Plăți și încasări
          </Link>
          <ChevronRight
            className="w-3.5 h-3.5 text-slate-400 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="text-ink font-semibold">Factură</span>
        </nav>

        {/* Rând compact cu titlu și acțiuni */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
            Factură{" "}
            <span className="text-ink-muted font-semibold tabular-nums">
              {invoice.invoice_number}
            </span>
          </h1>

          <div className="flex flex-wrap items-center gap-2">
            {xmlPreview && (
              <button
                type="button"
                onClick={handleDownloadXml}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-2xs cursor-pointer"
              >
                <FileCode2
                  className="w-3.5 h-3.5 text-ink-muted shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Descarcă XML</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 rounded-full bg-ochre px-4 py-2 text-xs font-semibold text-white hover:bg-ochre-hover transition-colors shadow-2xs cursor-pointer"
            >
              <Printer
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Printează / PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Documentul de factură fiscală (optimizat mobil + print A4) */}
      <article className="rounded-2xl bg-white border border-slate-200/80 shadow-sm p-5 sm:p-8 md:p-10 print:shadow-none print:border-0 print:rounded-none print:p-0 space-y-6 sm:space-y-8">
        {/* Antet factură */}
        <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-5 border-b border-slate-200/80 pb-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-display text-2xl sm:text-3xl font-extrabold text-ink tracking-tight leading-none">
                Rent<span className="text-ochre">A.</span>
              </span>
              <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
                Factură fiscală
              </span>
            </div>

            <div className="space-y-0.5 pt-0.5">
              <div className="text-sm font-semibold text-ink">
                {invoice.issuer_name}
              </div>
              <div className="text-xs text-ink-muted tabular-nums">
                CUI: <span className="font-medium text-ink">{invoice.issuer_cui}</span>
              </div>
              <div className="text-xs text-ink-muted">
                {resolvedIssuerAddress}
              </div>
            </div>
          </div>

          <div className="space-y-2 sm:min-w-[190px]">
            <div className="flex flex-wrap sm:justify-end items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200/80 px-3 py-1 text-xs sm:text-sm font-bold text-ink tabular-nums">
                {invoice.invoice_number}
              </span>
            </div>

            <div className="space-y-0.5 text-xs text-ink-muted text-left">
              <div className="flex items-center justify-between gap-4">
                <span>Data emiterii:</span>
                <span className="font-semibold text-ink tabular-nums">
                  {issuedDateFormatted}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Monedă:</span>
                <span className="font-semibold text-ink">{currency}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Carduri Furnizor & Beneficiar */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="bg-slate-50/70 border border-slate-200/70 rounded-2xl p-4 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Furnizor
            </div>
            <div className="font-display text-sm font-bold text-ink">
              {invoice.issuer_name}
            </div>
            <div className="text-xs text-ink-muted tabular-nums">
              CUI: <span className="text-ink font-medium">{invoice.issuer_cui}</span>
            </div>
            <div className="text-xs text-ink-muted">
              Sediu social: {resolvedIssuerAddress}
            </div>
          </div>

          <div className="bg-slate-50/70 border border-slate-200/70 rounded-2xl p-4 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Beneficiar
            </div>
            <div className="font-display text-sm font-bold text-ink">
              {invoice.client_name}
            </div>
            <div className="text-xs text-ink-muted tabular-nums">
              CUI / CIF:{" "}
              <span className="text-ink font-medium">
                {invoice.client_cui || "Persoană fizică"}
              </span>
            </div>
            <div className="text-xs text-ink-muted">
              Adresă: {invoice.client_address || "România"}
            </div>
          </div>
        </section>

        {/* Linii factură: card curat pe mobil + tabel fiscal pe ecrane medii/mari și la print A4 */}
        <section aria-label="Detalii produse și servicii">
          {/* Vizualizare compactă pe mobil (ascunsă la print și pe ecrane >= sm) */}
          <div className="sm:hidden print:hidden rounded-2xl border border-slate-200/80 p-4 space-y-3">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-ink">
                Comision intermediere platformă RentA
              </div>
              <div className="text-xs text-ink-muted tabular-nums">
                Rezervare {bookingReference} &middot; 1 buc
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs">
              <div>
                <dt className="text-ink-muted">Bază impozabilă</dt>
                <dd className="font-semibold text-ink whitespace-nowrap tabular-nums mt-0.5">
                  {subtotalFormatted}
                </dd>
              </div>
              <div className="text-right">
                <dt className="text-ink-muted">Cotă TVA</dt>
                <dd className="font-semibold text-ink whitespace-nowrap tabular-nums mt-0.5">
                  {vatRateFormatted}
                </dd>
              </div>
              <div>
                <dt className="text-ink-muted">Valoare TVA</dt>
                <dd className="font-semibold text-ink whitespace-nowrap tabular-nums mt-0.5">
                  {vatAmountFormatted}
                </dd>
              </div>
              <div className="text-right">
                <dt className="text-ink-muted">Total</dt>
                <dd className="font-bold text-ink whitespace-nowrap tabular-nums mt-0.5">
                  {totalFormatted}
                </dd>
              </div>
            </dl>
          </div>

          {/* Tabel fiscal complet (vizibil pe >= sm și întotdeauna la print A4) */}
          <div className="hidden sm:block print:block overflow-x-auto print:overflow-visible rounded-2xl border border-slate-200/80 print:rounded-xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  <th className="py-3 px-3.5 whitespace-nowrap">Nr.</th>
                  <th className="py-3 px-3.5">Denumire serviciu</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">U.M.</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Cant.</th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">
                    Bază impozabilă
                  </th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">
                    Cotă TVA
                  </th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">
                    Valoare TVA
                  </th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-4 px-3.5 text-ink-muted whitespace-nowrap tabular-nums">
                    1
                  </td>
                  <td className="py-4 px-3.5">
                    <div className="font-semibold text-ink">
                      Comision intermediere platformă RentA
                    </div>
                    <div className="text-xs text-ink-muted mt-0.5 tabular-nums">
                      Rezervare {bookingReference}
                    </div>
                  </td>
                  <td className="py-4 px-3 text-center text-ink-muted whitespace-nowrap">
                    buc
                  </td>
                  <td className="py-4 px-3 text-right text-ink whitespace-nowrap tabular-nums">
                    1
                  </td>
                  <td className="py-4 px-3.5 text-right text-ink whitespace-nowrap tabular-nums">
                    {subtotalFormatted}
                  </td>
                  <td className="py-4 px-3 text-right text-ink-muted whitespace-nowrap tabular-nums">
                    {vatRateFormatted}
                  </td>
                  <td className="py-4 px-3.5 text-right text-ink whitespace-nowrap tabular-nums">
                    {vatAmountFormatted}
                  </td>
                  <td className="py-4 px-3.5 text-right font-bold text-ink whitespace-nowrap tabular-nums">
                    {totalFormatted}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Bloc Totaluri */}
        <section className="flex justify-end">
          <div className="w-full sm:w-80 rounded-2xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-4 text-ink-muted">
              <span>Total fără TVA</span>
              <span className="font-medium text-ink whitespace-nowrap tabular-nums">
                {subtotalFormatted}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 text-ink-muted">
              <span>TVA ({vatRateFormatted})</span>
              <span className="font-medium text-ink whitespace-nowrap tabular-nums">
                {vatAmountFormatted}
              </span>
            </div>

            <div className="border-t border-slate-200/80 pt-2.5 flex items-center justify-between gap-4 font-bold text-base text-ink">
              <span>Total de plată</span>
              <span className="text-ochre whitespace-nowrap tabular-nums">
                {totalFormatted}
              </span>
            </div>
          </div>
        </section>

        {/* Mențiuni legale România */}
        <footer className="border-t border-slate-200/80 pt-5 text-xs text-ink-muted leading-relaxed">
          <p>
            Document generat electronic prin platforma RentA. Factura este
            valabilă fără semnătură și ștampilă conform art. 319 alin. (29) din
            Legea nr. 227/2015 privind Codul Fiscal.
          </p>
        </footer>
      </article>
    </div>
  );
}
