"use server";

import { createClient } from "@/lib/supabase/server";
import { isActiveAdminUser } from "@/lib/platform/settings";
import type {
  AdminFinancialKpiDataset,
  RawKpiBooking,
  RawKpiDispute,
  RawKpiHandoverProof,
  RawKpiListing,
  RawKpiProfile,
  RawKpiReview,
} from "@/lib/admin/kpi-targets";

/**
 * ============================================================================
 * RentA (Faza 21 / M21.1) — Server Action Date Live KPI Financiar (`/admin`)
 * (`app/actions/financial-kpi.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Protejat strict prin verificarea sesiunii + `isActiveAdminUser(user.id)`
 *   (echivalent `@PreAuthorize("hasRole('ADMIN')")` cu verificare anti-ban).
 * - Extrage strict coloanele analitice ne-PII (fără email, telefon, CUI sau
 *   note interne) în paralel prin `Promise.all` (echivalent `CompletableFuture.allOf`),
 *   cu degradare grațioasă dacă vreun tabel opțional (`disputes`, `handover_proofs`,
 *   `reviews`) lipsește încă din baza de date.
 */

function buildEmptyDataset(authorized: boolean): AdminFinancialKpiDataset {
  return {
    authorized,
    generatedAt: new Date().toISOString(),
    profiles: [],
    listings: [],
    bookings: [],
    disputes: [],
    handoverProofs: [],
    reviews: [],
  };
}

export async function getAdminFinancialKpiDataAction(): Promise<AdminFinancialKpiDataset> {
  const supabase = await createClient();
  if (!supabase) {
    return buildEmptyDataset(false);
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return buildEmptyDataset(false);
  }

  const isAdmin = await isActiveAdminUser(user.id);
  if (!isAdmin) {
    return buildEmptyDataset(false);
  }

  const [
    profilesRes,
    listingsRes,
    bookingsRes,
    disputesRes,
    proofsRes,
    reviewsRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, account_type, phone_verified, kyb_verified, created_at")
      .limit(2000),
    supabase
      .from("listings")
      .select("id, owner_id, city, status, created_at")
      .limit(5000),
    supabase
      .from("bookings")
      .select(
        "id, listing_id, renter_id, owner_id, total_price_ron, platform_fee_ron, status, created_at, updated_at"
      )
      .order("created_at", { ascending: false })
      .limit(5000),
    // Fallback grațios pentru coloana `resolved_amount_ron` (Migrația 011)
    (async () => {
      const full = await supabase
        .from("disputes")
        .select(
          "id, booking_id, status, claimed_amount_ron, resolved_amount_ron, created_at"
        )
        .limit(2000);
      if (
        full.error &&
        (full.error.code === "42703" || full.error.code === "PGRST204")
      ) {
        return supabase
          .from("disputes")
          .select("id, booking_id, status, claimed_amount_ron, created_at")
          .limit(2000);
      }
      return full;
    })(),
    supabase
      .from("handover_proofs")
      .select("booking_id, phase")
      .limit(10000),
    supabase
      .from("reviews")
      .select("rating, created_at")
      .limit(5000),
  ]);

  const profiles: RawKpiProfile[] =
    !profilesRes.error && Array.isArray(profilesRes.data)
      ? profilesRes.data.map((row) => ({
          id: String(row.id),
          account_type: row.account_type === "company" ? "company" : "individual",
          phone_verified: Boolean(row.phone_verified),
          kyb_verified: Boolean(row.kyb_verified),
          created_at: String(row.created_at ?? ""),
        }))
      : [];

  const listings: RawKpiListing[] =
    !listingsRes.error && Array.isArray(listingsRes.data)
      ? listingsRes.data.map((row) => ({
          id: String(row.id),
          owner_id: String(row.owner_id),
          city: String(row.city ?? "").trim() || "Necunoscut",
          status: String(row.status ?? "available"),
          created_at: String(row.created_at ?? ""),
        }))
      : [];

  const bookings: RawKpiBooking[] =
    !bookingsRes.error && Array.isArray(bookingsRes.data)
      ? bookingsRes.data.map((row) => ({
          id: String(row.id),
          listing_id: String(row.listing_id),
          renter_id: String(row.renter_id),
          owner_id: String(row.owner_id),
          total_price_ron: Number(row.total_price_ron ?? 0) || 0,
          platform_fee_ron: Number(row.platform_fee_ron ?? 0) || 0,
          status: String(row.status ?? "pending"),
          created_at: String(row.created_at ?? ""),
          updated_at: row.updated_at ? String(row.updated_at) : null,
        }))
      : [];

  const disputes: RawKpiDispute[] =
    !disputesRes.error && Array.isArray(disputesRes.data)
      ? disputesRes.data.map((row) => {
          const rec = row as Record<string, unknown>;
          return {
            id: String(rec.id),
            booking_id: String(rec.booking_id),
            status: String(rec.status ?? "open"),
            claimed_amount_ron: Number(rec.claimed_amount_ron ?? 0) || 0,
            resolved_amount_ron:
              rec.resolved_amount_ron !== null &&
              rec.resolved_amount_ron !== undefined
                ? Number(rec.resolved_amount_ron)
                : null,
            created_at: String(rec.created_at ?? ""),
          };
        })
      : [];

  const handoverProofs: RawKpiHandoverProof[] =
    !proofsRes.error && Array.isArray(proofsRes.data)
      ? proofsRes.data
          .filter((row) => row.phase === "checkin" || row.phase === "checkout")
          .map((row) => ({
            booking_id: String(row.booking_id),
            phase: row.phase === "checkout" ? "checkout" : "checkin",
          }))
      : [];

  const reviews: RawKpiReview[] =
    !reviewsRes.error && Array.isArray(reviewsRes.data)
      ? reviewsRes.data.map((row) => ({
          rating: Number(row.rating ?? 0) || 0,
          created_at: String(row.created_at ?? ""),
        }))
      : [];

  return {
    authorized: true,
    generatedAt: new Date().toISOString(),
    profiles,
    listings,
    bookings,
    disputes,
    handoverProofs,
    reviews,
  };
}
