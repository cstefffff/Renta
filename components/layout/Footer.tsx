import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

/**
 * Subsolul global al aplicației (`Footer.tsx` — Server Component).
 * Afișează identitatea RentA, linkurile rapide, linkurile legale obligatorii
 * (Termeni și Condiții, Politica de Confidențialitate, Politica Cookie) și
 * linkurile pentru protecția consumatorilor (ANPC — SAL, SOL / ODR UE).
 */
export function Footer() {
  const isDev = process.env.NODE_ENV !== "production";

  return (
    <footer className="border-t border-slate-200 bg-white mt-16 print:hidden">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-24 md:pb-8 space-y-6">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          {/* Stânga: Brand & descriere naturală */}
          <div className="space-y-1.5 max-w-lg">
            <Link
              href="/"
              className="inline-flex items-center font-display text-lg font-extrabold text-ink tracking-tight hover:opacity-90 transition-opacity"
            >
              Rent<span className="text-ochre">A.</span>
            </Link>
            <p className="text-xs text-ink-muted font-sans leading-relaxed">
              Platformă de închiriere echipamente și obiecte în România — de la
              persoane fizice și firme verificate.
            </p>
          </div>

          {/* Dreapta: link-uri rapide și orașe active */}
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
            <Link
              href="/catalog"
              className="text-ink-muted hover:text-ochre transition-colors"
            >
              Catalog
            </Link>
            <span className="text-slate-300" aria-hidden="true">
              &bull;
            </span>
            <Link
              href="/listarile-mele/nou"
              className="text-ink-muted hover:text-ochre transition-colors"
            >
              Listează obiect
            </Link>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-ink-muted">
              București &bull; Cluj &bull; Timișoara &bull; Iași &bull; Brașov
            </span>
            {isDev && (
              <Link
                href="/status-db"
                className="rounded-lg bg-ochre-light/60 px-2.5 py-1 font-mono text-[11px] text-ochre hover:bg-ochre-light transition-colors"
              >
                Diagnostic DB
              </Link>
            )}
          </div>
        </div>

        {/* Rândul 2: Linkuri Legale & Protecția Consumatorilor (ANPC / SOL UE) */}
        <div className="border-t border-slate-100 pt-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 text-xs">
          {/* Linkuri legale interne */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-ink-muted">
            <Link
              href="/termeni-si-conditii"
              className="hover:text-ochre transition-colors font-medium"
            >
              Termeni și Condiții
            </Link>
            <span className="text-slate-300" aria-hidden="true">
              &bull;
            </span>
            <Link
              href="/confidentialitate"
              className="hover:text-ochre transition-colors font-medium"
            >
              Politica de Confidențialitate
            </Link>
            <span className="text-slate-300" aria-hidden="true">
              &bull;
            </span>
            <Link
              href="/politica-cookie"
              className="hover:text-ochre transition-colors font-medium"
            >
              Politica Cookie
            </Link>
          </div>

          {/* Linkuri obligatorii România: ANPC — SAL și SOL / ODR UE */}
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="https://anpc.ro/ce-este-sal/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ochre hover:text-ochre transition-colors"
            >
              <span>ANPC — SAL</span>
              <ArrowUpRight
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </a>
            <a
              href="https://ec.europa.eu/consumers/odr"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ochre hover:text-ochre transition-colors"
            >
              <span>SOL / ODR UE</span>
              <ArrowUpRight
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
