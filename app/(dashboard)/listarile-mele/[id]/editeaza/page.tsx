import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ExternalLink,
  Package,
  ShieldCheck,
} from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getPlatformSettings } from "@/lib/platform/settings";
import { getActiveTaxonomy } from "@/lib/taxonomy/server";
import { getListingByIdAction } from "@/app/actions/listings";
import { ListingForm } from "@/components/listings/ListingForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Editează anunțul | RentA",
  description:
    "Actualizează detaliile, prețul, condițiile de închiriere sau fotografiile anunțului tău pe RentA.",
};

/**
 * Pagina de Editare Anunț (`/listarile-mele/[id]/editeaza`) — Async Server Component.
 *
 * Explicație pentru dezvoltatori C / Java:
 * Verifică pe server că utilizatorul este autentificat și că este fie proprietarul
 * anunțului (`listing.owner_id === user.id`), fie administrator (`profile_private.role === "admin"`),
 * citește limitele globale din `platform_settings` și randează formularul pre-populat
 * `<ListingForm mode="edit" initialListing={listing} />`.
 */
interface EditListingPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditListingPage({
  params,
}: EditListingPageProps) {
  const { id } = await params;

  if (!isSupabaseConfigured()) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 pb-24 md:pb-12">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-6 sm:p-8 shadow-2xs space-y-4">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-ochre-light text-ochre text-xs font-semibold">
            Configurare necesară
          </span>
          <h1 className="font-display text-2xl font-bold text-ink">
            Conexiunea la baza de date nu este activă
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Configurează variabilele de conectare Supabase pentru a putea edita
            anunțurile tale.
          </p>
          <Link
            href="/status-db"
            className="inline-flex items-center gap-2 rounded-full bg-ochre hover:bg-ochre-hover text-white font-semibold px-5 py-2.5 text-sm shadow-2xs transition-colors"
          >
            <span>Verifică starea conexiunii</span>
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

  const user = authData?.user;

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-14 pb-24 md:pb-12">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-6 sm:p-8 shadow-2xs space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center mx-auto">
            <Package
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Autentifică-te pentru a edita anunțul
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Intră în contul tău RentA pentru a actualiza detaliile și
            fotografiile obiectelor publicate.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-full bg-ochre hover:bg-ochre-hover text-white font-semibold px-5 py-2.5 text-sm shadow-2xs transition-colors"
            >
              Autentificare
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const [listing, taxonomy, platformSettings, privateProfileRes] =
    await Promise.all([
      getListingByIdAction(decodeURIComponent(id)),
      getActiveTaxonomy(),
      getPlatformSettings(),
      supabase
        ? supabase
            .from("profile_private")
            .select("role")
            .eq("id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const isAdmin = privateProfileRes?.data?.role === "admin";
  const isOwner = Boolean(listing && listing.owner_id === user.id);

  if (!listing || (!isOwner && !isAdmin)) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-14 pb-24 md:pb-12">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-6 sm:p-8 shadow-2xs space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-ochre-light text-ochre flex items-center justify-center mx-auto">
            <Package
              className="w-6 h-6"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Anunțul nu a fost găsit
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Acest anunț nu există sau nu aparține contului tău. Poți edita doar
            obiectele publicate de tine.
          </p>
          <div className="pt-1">
            <Link
              href="/listarile-mele"
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-ink font-semibold px-5 py-2.5 text-sm transition-colors"
            >
              <ArrowLeft
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Înapoi la anunțurile mele</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-24 md:pb-12 space-y-4">
      {/* Breadcrumb discret */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs font-medium text-ink-muted"
      >
        <Link href="/" className="hover:text-ochre transition-colors">
          Acasă
        </Link>
        <ChevronRight
          className="w-3.5 h-3.5 text-slate-400 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <Link
          href="/listarile-mele"
          className="hover:text-ochre transition-colors"
        >
          Anunțurile mele
        </Link>
        <ChevronRight
          className="w-3.5 h-3.5 text-slate-400 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <span className="text-ink font-semibold">Editează</span>
      </nav>

      {/* Antet compact pe un singur rând */}
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
              Editează anunțul
            </h1>
            {isAdmin && !isOwner && (
              <span className="inline-flex items-center gap-1 rounded-full bg-ochre-light text-ochre border border-ochre/25 px-2.5 py-0.5 text-[11px] font-semibold">
                <ShieldCheck
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span>Editare Admin</span>
              </span>
            )}
          </div>
          <p className="text-xs text-ink-muted truncate mt-0.5">
            {listing.title}
          </p>
        </div>

        <Link
          href={`/obiect/${listing.id}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50 transition-colors shrink-0"
        >
          <span>Vezi anunțul</span>
          <ExternalLink
            className="w-3.5 h-3.5 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
        </Link>
      </header>

      <ListingForm
        mode="edit"
        initialListing={listing}
        defaultCity={listing.city}
        categories={taxonomy.categories}
        cities={taxonomy.cities}
        maxImages={platformSettings.max_images_per_listing}
        maxDepositRon={platformSettings.max_deposit_ron}
      />
    </div>
  );
}
