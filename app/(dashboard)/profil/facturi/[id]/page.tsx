import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, FileX2, Lock } from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getPlatformSettings } from "@/lib/platform/settings";
import { getInvoiceByIdAction } from "@/app/actions/legal";
import { generateEFacturaXmlPreview } from "@/lib/invoicing/provider";
import { InvoicePrintClient } from "@/components/payments/InvoicePrintClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Factură fiscală | RentA",
  description:
    "Vizualizează, tipărește sau descarcă factura fiscală emisă prin platforma RentA.",
};

interface InvoiceDetailPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Pagina de vizualizare și imprimare factură fiscală (`/profil/facturi/[id]`) — Async Server Component.
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Rulează exclusiv pe server (similar unui Controller SSR în Spring Boot):
 *   verifică sesiunea autentificată și citește factura prin `getInvoiceByIdAction(id)`.
 * - Accesul este restricționat în baza de date doar pentru părțile implicate în rezervare.
 * - Generează pe server conținutul XML RO e-Factura și îl pasează ca prop către
 *   componenta interactivă `<InvoicePrintClient />`.
 */
export default async function InvoiceDetailPage({
  params,
}: InvoiceDetailPageProps) {
  if (!isSupabaseConfigured()) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 pb-24 md:pb-12">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 shadow-sm space-y-4">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-ochre-light text-ochre text-xs font-semibold">
            Configurare necesară
          </span>
          <h1 className="font-display text-2xl font-bold text-ink">
            Conexiunea la baza de date nu este activă
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Configurează cheile Supabase în{" "}
            <code className="font-mono">.env.local</code> pentru a vizualiza
            facturile fiscale.
          </p>
          <Link
            href="/status-db"
            className="catalog-btn-primary inline-flex items-center gap-2 rounded-full"
          >
            <span>Mergi la Status Bază de Date</span>
            <ArrowRight
              className="w-4 h-4 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: authData } = supabase
    ? await supabase.auth.getUser()
    : { data: { user: null } };

  if (!authData?.user) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-14 pb-24 md:pb-12">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 shadow-sm space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center mx-auto">
            <Lock
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Autentifică-te pentru a vizualiza factura
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Documentele fiscale sunt private și pot fi accesate doar de părțile
            implicate în rezervare.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link href="/login" className="catalog-btn-primary rounded-full">
              Autentificare
            </Link>
            <Link
              href="/profil/plati"
              className="catalog-btn-secondary rounded-full"
            >
              Înapoi la Plăți
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const [invoice, platformSettings] = await Promise.all([
    getInvoiceByIdAction(decodedId),
    getPlatformSettings(),
  ]);

  if (!invoice) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-14 pb-24 md:pb-12">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 shadow-sm space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-ink-muted flex items-center justify-center mx-auto">
            <FileX2
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Nu am găsit factura solicitată
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Factura nu există sau nu aparține contului tău autentificat.
          </p>
          <div className="pt-2">
            <Link
              href="/profil/plati"
              className="catalog-btn-primary inline-flex items-center gap-2 rounded-full"
            >
              <ArrowLeft
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Înapoi la Plăți și încasări</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const xmlPreview = generateEFacturaXmlPreview(invoice, {
    issuerAddress: platformSettings.issuer_address,
  });

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24 md:pb-12 print:p-0 print:pb-0 print:max-w-none">
      <InvoicePrintClient
        invoice={invoice}
        xmlPreview={xmlPreview}
        issuerAddress={platformSettings.issuer_address}
      />
    </div>
  );
}
