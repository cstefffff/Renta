"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  validateSafeExternalImageUrl,
  validateUploadedImageFile,
} from "@/lib/security/file-validation";
import { formatZodIssues } from "@/lib/validations/profile";
import {
  buildCreateListingSchema,
  buildUpdateListingSchema,
} from "@/lib/validations/listings";
import {
  assertAccountActiveForWrite,
  getPlatformSettings,
  isActiveAdminUser,
} from "@/lib/platform/settings";
import { getActiveCategorySlugs } from "@/lib/taxonomy/server";
import { getCategoryLabel } from "@/lib/constants/categories";
import { scoreListingSearchMatch } from "@/lib/utils/smart-search";
import type {
  AccountType,
  ActionResponse,
  CancellationPolicy,
  CatalogFilters,
  Listing,
  ListingImage,
  ListingStatus,
  ListingWithDetails,
  PaginatedCatalogResult,
  Profile,
  UnavailableDateRange,
} from "@/lib/types/database";

export type { CatalogFilters };

/**
 * ============================================================================
 * RentA (Valul 1 Comercial) — Server Actions pentru Obiecte Listate
 * (`app/actions/listings.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java (Faza 10):
 * - Toate interogările pe `owner:profiles(...)` selectează EXCLUSIV coloanele
 *   publice (`id`, `display_name`, `account_type`, `city`, `bio`, `avatar_url`,
 *   `phone_verified`, `kyb_verified`, `rating_avg`, `rating_count`).
 * - La ștergerea unui anunț (`deleteListingAction`), dacă motorul PostgreSQL
 *   returnează codul SQLSTATE `23503` (`foreign_key_violation` — anunțul are
 *   rezervări istorice în `public.bookings`), executăm automat un Soft Delete
 *   (`status = 'archived'`), păstrând integritatea contabilă a rezervărilor.
 */

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const FEATURED_SEARCH_SCORE_BONUS = 15;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PUBLIC_OWNER_SELECT =
  "id, display_name, account_type, city, bio, avatar_url, phone_verified, kyb_verified, rating_avg, rating_count";

/**
 * Verifică din `public.profile_private` dacă utilizatorul autentificat are rol ACTIV
 * de administrator (`role === 'admin'` ȘI nu este suspendat/banat).
 */
async function isUserAdmin(
  _supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  userId: string
): Promise<boolean> {
  return await isActiveAdminUser(userId);
}

/**
 * Evaluează dacă un anunț are promovarea (`is_featured`) activă în prezent
 * (fără dată de expirare sau cu `featured_until` în viitor).
 */
function isListingCurrentlyFeatured(
  listing: Pick<Listing, "is_featured" | "featured_until">
): boolean {
  if (!listing.is_featured) {
    return false;
  }
  if (!listing.featured_until) {
    return true;
  }
  const until = new Date(listing.featured_until);
  if (Number.isNaN(until.getTime())) {
    return true;
  }
  return until.getTime() > Date.now();
}

/**
 * Detectează erorile PostgreSQL / PostgREST (`42703` / `PGRST204`) atunci când
 * coloanele `is_featured` / `featured_until` din Migrația 011 nu există încă.
 */
function isMissingFeaturedColumnError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    msg.includes("is_featured") ||
    msg.includes("featured_until")
  );
}

function errorResponse<T = unknown>(
  message: string,
  fieldErrors?: Record<string, string[]>
): ActionResponse<T> {
  return {
    success: false,
    ok: false,
    error: message,
    message,
    fieldErrors,
  };
}

function successResponse<T = unknown>(
  message: string,
  data?: T
): ActionResponse<T> {
  return {
    success: true,
    ok: true,
    message,
    data,
  };
}

function sanitizeFileName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .toLowerCase();
}

/**
 * Helper intern: normalizează un rând brut din `public.listings` într-un `ListingWithDetails`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRowToListingWithDetails(row: any): ListingWithDetails {
  const rawOwner = Array.isArray(row.owner) ? row.owner[0] : row.owner;
  const rawImages: ListingImage[] = Array.isArray(row.images)
    ? [...(row.images as ListingImage[])].sort(
        (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
      )
    : [];

  const ownerFallback: Pick<
    Profile,
    | "id"
    | "display_name"
    | "account_type"
    | "city"
    | "bio"
    | "avatar_url"
    | "phone_verified"
    | "kyb_verified"
    | "rating_avg"
    | "rating_count"
    | "company_cui"
    | "phone"
  > = rawOwner
    ? {
        id: rawOwner.id,
        display_name: rawOwner.display_name ?? "Proprietar RentA",
        account_type:
          rawOwner.account_type === "company" ? "company" : "individual",
        city: rawOwner.city ?? row.city ?? "București",
        bio: rawOwner.bio ?? null,
        avatar_url: rawOwner.avatar_url ?? null,
        phone_verified: Boolean(rawOwner.phone_verified ?? false),
        kyb_verified: Boolean(rawOwner.kyb_verified ?? false),
        rating_avg:
          rawOwner.rating_avg !== null && rawOwner.rating_avg !== undefined
            ? Number(rawOwner.rating_avg)
            : null,
        rating_count: Number(rawOwner.rating_count ?? 0),
      }
    : {
        id: row.owner_id,
        display_name: "Proprietar RentA",
        account_type: "individual",
        city: row.city ?? "București",
        bio: null,
        avatar_url: null,
        phone_verified: false,
        kyb_verified: false,
        rating_avg: null,
        rating_count: 0,
      };

  const ratingAvg =
    row.rating_avg !== null && row.rating_avg !== undefined
      ? Number(row.rating_avg)
      : null;
  const ratingCount = Number(row.rating_count ?? 0);

  return {
    id: row.id,
    catalog_code: row.catalog_code,
    owner_id: row.owner_id,
    title: row.title,
    description: row.description,
    category: row.category,
    price_per_day: Number(row.price_per_day),
    price_per_hour:
      row.price_per_hour !== null && row.price_per_hour !== undefined
        ? Number(row.price_per_hour)
        : null,
    deposit_ron: Number(row.deposit_ron ?? 0),
    min_rental_days: Number(row.min_rental_days ?? 1),
    cancellation_policy:
      (row.cancellation_policy as CancellationPolicy) ?? "moderate",
    rating_avg: ratingAvg,
    rating_count: ratingCount,
    city: row.city,
    status: row.status,
    is_featured: Boolean(row.is_featured ?? false),
    featured_until: row.featured_until ? String(row.featured_until) : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    owner: ownerFallback,
    images: rawImages,
    average_rating: ratingAvg,
    reviews_count: ratingCount,
  };
}

/**
 * 1. PUBLICARE OBIECT NOU ÎN CATALOG (`createListingAction`)
 */
export async function createListingAction(
  formData: FormData
): Promise<ActionResponse<Listing>> {
  const { isConfigured } = getSupabaseEnv();

  if (!isConfigured) {
    return errorResponse(
      "Conexiunea Supabase nu este configurată în .env.local."
    );
  }

  const supabase = await createClient();
  if (!supabase) {
    return errorResponse("Clientul Supabase nu a putut fi inițializat pe server.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return errorResponse(
      "Trebuie să fii autentificat pentru a publica un obiect în catalog."
    );
  }

  // Gardă de securitate Faza 18: conturile suspendate/banate nu pot publica anunțuri noi
  const writeGuard = await assertAccountActiveForWrite(user.id);
  if (!writeGuard.allowed) {
    return errorResponse(
      writeGuard.error ??
        "Contul tău este suspendat și nu poate publica anunțuri noi."
    );
  }

  const rl = checkRateLimit(`listing:create:${user.id}`, 10, 60_000);
  if (!rl.allowed) {
    return errorResponse(
      `Ai publicat prea multe anunțuri într-un timp scurt. Așteaptă ${rl.retryAfterSeconds} secunde.`
    );
  }

  // Safety upsert pe `public.profiles` (doar coloane publice!)
  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("id, city")
    .eq("id", user.id)
    .maybeSingle();

  const meta = user.user_metadata ?? {};
  const fallbackCity =
    (typeof existingProfile?.city === "string" && existingProfile.city) ||
    (typeof meta.city === "string" && meta.city) ||
    "București";

  if (!existingProfile) {
    const rawAccountType =
      meta.account_type === "company" ? "company" : "individual";
    const fallbackName =
      (typeof meta.display_name === "string" && meta.display_name.trim()) ||
      (user.email ? user.email.split("@")[0] : "Utilizator RentA");

    await supabase.from("profiles").upsert(
      {
        id: user.id,
        display_name: fallbackName,
        account_type: rawAccountType as AccountType,
        city: fallbackCity,
      },
      { onConflict: "id" }
    );
  }

  // Extragem câmpurile din FormData
  const rawTitle = String(formData.get("title") ?? "").trim();
  const rawDescription = String(formData.get("description") ?? "").trim();
  const rawCategory = String(formData.get("category") ?? "").trim();
  const rawCity =
    String(formData.get("city") ?? "").trim() || fallbackCity || "București";
  const rawPricePerDay = String(formData.get("price_per_day") ?? "")
    .trim()
    .replace(",", ".");
  const rawPricePerHour = String(formData.get("price_per_hour") ?? "")
    .trim()
    .replace(",", ".");
  const rawDepositRon = String(formData.get("deposit_ron") ?? "0")
    .trim()
    .replace(",", ".");
  const rawMinRentalDays = String(formData.get("min_rental_days") ?? "1").trim();
  const rawCancellationPolicy = String(
    formData.get("cancellation_policy") ?? "moderate"
  ).trim();
  const externalImageUrl = String(formData.get("image_url") ?? "").trim();

  const [activeCategorySlugs, settings] = await Promise.all([
    getActiveCategorySlugs(),
    getPlatformSettings(),
  ]);
  const parsed = buildCreateListingSchema(activeCategorySlugs, {
    maxDepositRon: settings.max_deposit_ron,
  }).safeParse({
    title: rawTitle,
    description: rawDescription,
    category: rawCategory,
    city: rawCity,
    price_per_day: Number(rawPricePerDay),
    price_per_hour:
      rawPricePerHour.length > 0 ? Number(rawPricePerHour) : null,
    deposit_ron: rawDepositRon.length > 0 ? Number(rawDepositRon) : 0,
    min_rental_days:
      rawMinRentalDays.length > 0 ? Number(rawMinRentalDays) : 1,
    cancellation_policy:
      rawCancellationPolicy === "flexible" ||
      rawCancellationPolicy === "strict"
        ? rawCancellationPolicy
        : "moderate",
  });

  if (!parsed.success) {
    const { firstMessage, fieldErrors } = formatZodIssues(parsed.error.issues);
    return errorResponse(firstMessage, fieldErrors);
  }

  const {
    title,
    description,
    category,
    city,
    price_per_day: pricePerDay,
    price_per_hour: pricePerHour,
    deposit_ron: depositRon,
    min_rental_days: minRentalDays,
    cancellation_policy: cancellationPolicy,
  } = parsed.data;

  // Verificare explicită a plafonului de garanție configurat în `platform_settings`
  if (depositRon > settings.max_deposit_ron) {
    return errorResponse(
      `Garanția returnabilă (${depositRon} RON) depășește plafonul maxim permis pe platformă (${settings.max_deposit_ron.toLocaleString("ro-RO")} RON).`
    );
  }

  // Validăm fișierele foto pe server prin magic bytes (anti SVG/HTML/MIME spoofing)
  const maxImagesPerListing = settings.max_images_per_listing;
  const rawFiles = formData.getAll("images");
  const candidateFiles = rawFiles
    .filter((item): item is File => item instanceof File && item.size > 0)
    .slice(0, maxImagesPerListing);

  const validatedFiles: Array<{
    buffer: Buffer;
    contentType: "image/jpeg" | "image/png" | "image/webp";
    ext: "jpg" | "png" | "webp";
  }> = [];

  for (const item of candidateFiles) {
    const validated = await validateUploadedImageFile(item, MAX_IMAGE_SIZE_BYTES);
    if (!validated.ok) {
      return errorResponse(validated.error);
    }
    validatedFiles.push(validated);
  }

  let validatedExternalUrl: string | null = null;
  if (externalImageUrl.length > 0) {
    const extCheck = validateSafeExternalImageUrl(externalImageUrl);
    if (!extCheck.ok) {
      return errorResponse(extCheck.error);
    }
    validatedExternalUrl = extCheck.url;
  }

  const { data: createdListing, error: insertError } = await supabase
    .from("listings")
    .insert({
      owner_id: user.id,
      title,
      description,
      category,
      price_per_day: Math.round(pricePerDay * 100) / 100,
      price_per_hour:
        pricePerHour !== null && pricePerHour !== undefined
          ? Math.round(pricePerHour * 100) / 100
          : null,
      deposit_ron: Math.round(depositRon * 100) / 100,
      min_rental_days: minRentalDays,
      cancellation_policy: cancellationPolicy,
      city,
      status: "available",
    })
    .select("*")
    .single();

  if (insertError || !createdListing) {
    return errorResponse(
      "Nu am putut salva anunțul în acest moment. Te rugăm să încerci din nou."
    );
  }

  const listing = createdListing as Listing;
  let currentDisplayOrder = 0;
  const imageRowsToInsert: {
    listing_id: string;
    storage_path: string;
    url: string;
    display_order: number;
  }[] = [];

  if (validatedExternalUrl) {
    imageRowsToInsert.push({
      listing_id: listing.id,
      storage_path: "external-url",
      url: validatedExternalUrl,
      display_order: currentDisplayOrder++,
    });
  }

  for (const validated of validatedFiles) {
    const storagePath = `${user.id}/${listing.id}/${randomUUID()}.${validated.ext}`;

    const { error: uploadError } = await supabase.storage
      .from("listing-images")
      .upload(storagePath, validated.buffer, {
        cacheControl: "3600",
        upsert: false,
        contentType: validated.contentType,
      });

    if (!uploadError) {
      const { data: publicUrlData } = supabase.storage
        .from("listing-images")
        .getPublicUrl(storagePath);

      if (publicUrlData?.publicUrl) {
        imageRowsToInsert.push({
          listing_id: listing.id,
          storage_path: storagePath,
          url: publicUrlData.publicUrl,
          display_order: currentDisplayOrder++,
        });
      }
    }
  }

  if (imageRowsToInsert.length > 0) {
    await supabase.from("listing_images").insert(imageRowsToInsert);
  }

  revalidatePath("/listarile-mele");
  revalidatePath("/catalog");
  revalidatePath("/");

  return successResponse(
    `Anunțul „${listing.title}” a fost publicat cu succes!`,
    listing
  );
}

/**
 * 2. ACTUALIZARE COMPLETĂ ANUNȚ & GALERIE FOTO (`updateListingAction`)
 */
export async function updateListingAction(
  listingId: string,
  formData: FormData
): Promise<ActionResponse<Listing>> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return errorResponse("Conexiunea Supabase nu este configurată.");
  }

  const supabase = await createClient();
  if (!supabase) {
    return errorResponse("Clientul Supabase nu este disponibil.");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return errorResponse("Trebuie să fii autentificat pentru a edita un anunț.");
  }

  if (!listingId) {
    return errorResponse("ID-ul anunțului lipsește.");
  }

  const [{ data: existingListing }, isAdmin] = await Promise.all([
    supabase
      .from("listings")
      .select("id, owner_id, catalog_code")
      .eq("id", listingId)
      .maybeSingle(),
    isUserAdmin(supabase, user.id),
  ]);

  if (!existingListing || (existingListing.owner_id !== user.id && !isAdmin)) {
    return errorResponse(
      "Nu ai permisiunea de a edita acest obiect din catalog."
    );
  }

  // Utilizatorii obișnuiți (non-admin) nu pot modifica anunțuri cât timp contul e suspendat
  if (!isAdmin) {
    const writeGuard = await assertAccountActiveForWrite(user.id);
    if (!writeGuard.allowed) {
      return errorResponse(
        writeGuard.error ??
          "Contul tău este suspendat și nu poate modifica anunțuri."
      );
    }
  }

  const rawTitle = String(formData.get("title") ?? "").trim();
  const rawDescription = String(formData.get("description") ?? "").trim();
  const rawCategory = String(formData.get("category") ?? "").trim();
  const rawCity = String(formData.get("city") ?? "București").trim();
  const rawPricePerDay = String(formData.get("price_per_day") ?? "")
    .trim()
    .replace(",", ".");
  const rawPricePerHour = String(formData.get("price_per_hour") ?? "")
    .trim()
    .replace(",", ".");
  const rawDepositRon = String(formData.get("deposit_ron") ?? "0")
    .trim()
    .replace(",", ".");
  const rawMinRentalDays = String(formData.get("min_rental_days") ?? "1").trim();
  const rawCancellationPolicy = String(
    formData.get("cancellation_policy") ?? "moderate"
  ).trim();
  const rawStatus = String(formData.get("status") ?? "").trim();

  const [activeCategorySlugs, settings] = await Promise.all([
    getActiveCategorySlugs(),
    getPlatformSettings(),
  ]);
  const parsed = buildUpdateListingSchema(activeCategorySlugs, {
    maxDepositRon: settings.max_deposit_ron,
  }).safeParse({
    title: rawTitle,
    description: rawDescription,
    category: rawCategory,
    city: rawCity,
    price_per_day: Number(rawPricePerDay),
    price_per_hour:
      rawPricePerHour.length > 0 ? Number(rawPricePerHour) : null,
    deposit_ron: rawDepositRon.length > 0 ? Number(rawDepositRon) : 0,
    min_rental_days:
      rawMinRentalDays.length > 0 ? Number(rawMinRentalDays) : 1,
    cancellation_policy:
      rawCancellationPolicy === "flexible" ||
      rawCancellationPolicy === "strict"
        ? rawCancellationPolicy
        : "moderate",
    status:
      rawStatus === "available" ||
      rawStatus === "unavailable" ||
      rawStatus === "archived"
        ? (rawStatus as ListingStatus)
        : undefined,
  });

  if (!parsed.success) {
    const { firstMessage, fieldErrors } = formatZodIssues(parsed.error.issues);
    return errorResponse(firstMessage, fieldErrors);
  }

  const {
    title,
    description,
    category,
    city,
    price_per_day: pricePerDay,
    price_per_hour: pricePerHour,
    deposit_ron: depositRon,
    min_rental_days: minRentalDays,
    cancellation_policy: cancellationPolicy,
    status,
  } = parsed.data;

  if (depositRon > settings.max_deposit_ron) {
    return errorResponse(
      `Garanția returnabilă (${depositRon} RON) depășește plafonul maxim permis pe platformă (${settings.max_deposit_ron.toLocaleString("ro-RO")} RON).`
    );
  }

  const updatePayload: Record<string, unknown> = {
    title,
    description,
    category,
    city,
    price_per_day: Math.round(pricePerDay * 100) / 100,
    price_per_hour:
      pricePerHour !== null && pricePerHour !== undefined
        ? Math.round(pricePerHour * 100) / 100
        : null,
    deposit_ron: Math.round(depositRon * 100) / 100,
    min_rental_days: minRentalDays,
    cancellation_policy: cancellationPolicy,
    updated_at: new Date().toISOString(),
  };

  if (status) {
    updatePayload.status = status;
  }

  let updateQuery = supabase
    .from("listings")
    .update(updatePayload)
    .eq("id", listingId);

  // Pentru proprietari obișnuiți filtrăm explicit și după `owner_id`; administratorii pot edita orice anunț (RLS `listings_update_admin`).
  if (!isAdmin) {
    updateQuery = updateQuery.eq("owner_id", user.id);
  }

  const { data: updatedListing, error: updateErr } = await updateQuery
    .select("*")
    .single();

  if (updateErr || !updatedListing) {
    return errorResponse(
      `Eroare la actualizarea obiectului: ${
        updateErr?.message ?? "Răspuns gol"
      }`
    );
  }

  // 1. Ștergem imaginile marcate pentru eliminare (`remove_image_ids`)
  const removeImageIds = formData
    .getAll("remove_image_ids")
    .map((v) => String(v).trim())
    .filter(Boolean);

  if (removeImageIds.length > 0) {
    const { data: imagesToDelete } = await supabase
      .from("listing_images")
      .select("id, storage_path")
      .eq("listing_id", listingId)
      .in("id", removeImageIds);

    if (imagesToDelete && imagesToDelete.length > 0) {
      const storagePaths = imagesToDelete
        .map((img) => img.storage_path as string)
        .filter((p) => Boolean(p) && p !== "external-url");

      if (storagePaths.length > 0) {
        await supabase.storage.from("listing-images").remove(storagePaths);
      }

      await supabase
        .from("listing_images")
        .delete()
        .eq("listing_id", listingId)
        .in("id", removeImageIds);
    }
  }

  // 2. Verificăm câte imagini mai are obiectul și încărcăm eventuale imagini noi (până la limita din `platform_settings`)
  const { data: remainingImages } = await supabase
    .from("listing_images")
    .select("id, display_order")
    .eq("listing_id", listingId)
    .order("display_order", { ascending: true });

  const currentCount = remainingImages?.length ?? 0;
  const maxOrder =
    remainingImages && remainingImages.length > 0
      ? Math.max(...remainingImages.map((img) => Number(img.display_order ?? 0)))
      : -1;

  let nextDisplayOrder = maxOrder + 1;
  const slotsAvailable = Math.max(
    0,
    settings.max_images_per_listing - currentCount
  );

  if (slotsAvailable > 0) {
    const rawFiles = formData.getAll("images");
    const candidateFiles = rawFiles
      .filter((item): item is File => item instanceof File && item.size > 0)
      .slice(0, slotsAvailable);

    const validatedFiles: Array<{
      buffer: Buffer;
      contentType: "image/jpeg" | "image/png" | "image/webp";
      ext: "jpg" | "png" | "webp";
    }> = [];

    for (const item of candidateFiles) {
      const validated = await validateUploadedImageFile(
        item,
        MAX_IMAGE_SIZE_BYTES
      );
      if (!validated.ok) {
        return errorResponse(validated.error);
      }
      validatedFiles.push(validated);
    }

    const newImageRows: {
      listing_id: string;
      storage_path: string;
      url: string;
      display_order: number;
    }[] = [];

    const storageOwnerPrefix = String(existingListing.owner_id || user.id);

    for (const validated of validatedFiles) {
      const storagePath = `${storageOwnerPrefix}/${listingId}/${randomUUID()}.${validated.ext}`;

      const { error: uploadError } = await supabase.storage
        .from("listing-images")
        .upload(storagePath, validated.buffer, {
          cacheControl: "3600",
          upsert: false,
          contentType: validated.contentType,
        });

      if (!uploadError) {
        const { data: publicUrlData } = supabase.storage
          .from("listing-images")
          .getPublicUrl(storagePath);

        if (publicUrlData?.publicUrl) {
          newImageRows.push({
            listing_id: listingId,
            storage_path: storagePath,
            url: publicUrlData.publicUrl,
            display_order: nextDisplayOrder++,
          });
        }
      }
    }

    const externalImageUrl = String(formData.get("image_url") ?? "").trim();
    if (newImageRows.length < slotsAvailable && externalImageUrl.length > 0) {
      const extCheck = validateSafeExternalImageUrl(externalImageUrl);
      if (!extCheck.ok) {
        return errorResponse(extCheck.error);
      }
      newImageRows.push({
        listing_id: listingId,
        storage_path: "external-url",
        url: extCheck.url,
        display_order: nextDisplayOrder++,
      });
    }

    if (newImageRows.length > 0) {
      await supabase.from("listing_images").insert(newImageRows);
    }
  }

  revalidatePath("/listarile-mele");
  revalidatePath("/catalog");
  revalidatePath(`/obiect/${listingId}`);
  revalidatePath("/admin");
  revalidatePath("/");

  return successResponse(
    `Anunțul „${updatedListing.title}” a fost actualizat cu succes!`,
    updatedListing as Listing
  );
}

/**
 * 3. COMUTARE STATUS DISPONIBILITATE (`toggleListingStatusAction`)
 */
export async function toggleListingStatusAction(
  listingId: string,
  nextStatus: "available" | "unavailable" | "archived"
): Promise<ActionResponse> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return errorResponse("Conexiunea Supabase nu este configurată.");
  }

  const supabase = await createClient();
  if (!supabase) {
    return errorResponse("Clientul Supabase nu este disponibil.");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return errorResponse("Trebuie să fii autentificat pentru această acțiune.");
  }

  // Gardă critică anti-bypass ban: un utilizator suspendat nu își poate reactiva anunțurile!
  const writeGuard = await assertAccountActiveForWrite(user.id);
  if (!writeGuard.allowed) {
    return errorResponse(
      writeGuard.error ??
        "Contul tău este suspendat și nu poate modifica statusul anunțurilor."
    );
  }

  const rl = checkRateLimit(`listing:toggle:${user.id}`, 20, 60_000);
  if (!rl.allowed) {
    return errorResponse(
      `Prea multe modificări de status într-un timp scurt. Așteaptă ${rl.retryAfterSeconds} secunde.`
    );
  }

  if (!listingId || !UUID_REGEX.test(listingId.trim())) {
    return errorResponse("Identificatorul anunțului este invalid.");
  }

  if (
    nextStatus !== "available" &&
    nextStatus !== "unavailable" &&
    nextStatus !== "archived"
  ) {
    return errorResponse("Status invalid.");
  }

  const { data: updatedRows, error } = await supabase
    .from("listings")
    .update({
      status: nextStatus,
      updated_at: new Date().toISOString(),
    })
    .eq("id", listingId.trim())
    .eq("owner_id", user.id)
    .select("id");

  if (error) {
    return errorResponse(
      "Nu s-a putut actualiza statusul obiectului. Încearcă din nou."
    );
  }

  if (!updatedRows || updatedRows.length === 0) {
    return errorResponse(
      "Anunțul nu a fost găsit sau nu ai permisiunea de a-l modifica."
    );
  }

  revalidatePath("/listarile-mele");
  revalidatePath("/catalog");
  revalidatePath(`/obiect/${listingId}`);
  revalidatePath("/admin");
  revalidatePath("/");

  const messages: Record<"available" | "unavailable" | "archived", string> = {
    available: "Obiectul este acum marcat ca DISPONIBIL în catalog.",
    unavailable: "Obiectul a fost trecut în starea INDISPONIBIL temporar.",
    archived: "Obiectul a fost ARHIVAT și ascuns din catalogul public.",
  };

  return successResponse(messages[nextStatus]);
}

/**
 * 4. ȘTERGERE SAU ARHIVARE AUTOMATĂ OBIECT (`deleteListingAction`)
 *
 * Dacă obiectul NU are rezervări în istoric, îl șterge definitiv și îi curăță
 * imaginile din Storage.
 * Dacă obiectul ARE rezervări în istoric (eroare PostgreSQL `23503` de la
 * `ON DELETE RESTRICT`), îl trece automat în `status = 'archived'` (Soft Delete)!
 */
export async function deleteListingAction(
  listingId: string
): Promise<ActionResponse<{ mode: "deleted" | "archived" }>> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return errorResponse("Conexiunea Supabase nu este configurată.");
  }

  const supabase = await createClient();
  if (!supabase) {
    return errorResponse("Clientul Supabase nu este disponibil.");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return errorResponse("Trebuie să fii autentificat pentru această acțiune.");
  }

  if (!listingId) {
    return errorResponse("ID-ul listării lipsește.");
  }

  // Verificăm dreptul de acces: proprietarul anunțului SAU administratorul platformei
  const [{ data: existingListing }, isAdmin] = await Promise.all([
    supabase
      .from("listings")
      .select("id, owner_id")
      .eq("id", listingId)
      .maybeSingle(),
    isUserAdmin(supabase, user.id),
  ]);

  if (!existingListing || (existingListing.owner_id !== user.id && !isAdmin)) {
    return errorResponse(
      "Nu ai permisiunea de a șterge acest obiect din catalog."
    );
  }

  if (!isAdmin) {
    const writeGuard = await assertAccountActiveForWrite(user.id);
    if (!writeGuard.allowed) {
      return errorResponse(
        writeGuard.error ??
          "Contul tău este suspendat și nu poate șterge anunțuri."
      );
    }
  }

  // Încercăm mai întâi ștergerea rândului din `public.listings`
  const { data: existingImages } = await supabase
    .from("listing_images")
    .select("storage_path")
    .eq("listing_id", listingId);

  let deleteQuery = supabase.from("listings").delete().eq("id", listingId);
  if (!isAdmin) {
    deleteQuery = deleteQuery.eq("owner_id", user.id);
  }
  const { error } = await deleteQuery;

  if (error) {
    // Codul SQLSTATE 23503 = Foreign Key Violation (obiectul are rezervări în public.bookings)
    // Aplicăm automat Soft Delete: arhivăm anunțul (`status = 'archived'`)
    if (error.code === "23503") {
      let archiveQuery = supabase
        .from("listings")
        .update({
          status: "archived",
          updated_at: new Date().toISOString(),
        })
        .eq("id", listingId);

      if (!isAdmin) {
        archiveQuery = archiveQuery.eq("owner_id", user.id);
      }

      const { error: archiveErr } = await archiveQuery;

      if (archiveErr) {
        return errorResponse(
          `Obiectul are rezervări în istoric și nu a putut fi arhivat: ${archiveErr.message}`
        );
      }

      revalidatePath("/listarile-mele");
      revalidatePath("/catalog");
      revalidatePath(`/obiect/${listingId}`);
      revalidatePath("/admin");
      revalidatePath("/");

      return successResponse(
        "Obiectul are rezervări în istoric, așa că a fost ARHIVAT automat (ascuns din catalogul public, dar păstrat pentru evidența rezervărilor).",
        { mode: "archived" }
      );
    }

    return errorResponse(`Eroare la ștergerea obiectului: ${error.message}`);
  }

  // Dacă ștergerea fizică a reușit, curățăm și fișierele din Supabase Storage
  if (existingImages && existingImages.length > 0) {
    const storagePaths = existingImages
      .map((img) => img.storage_path as string)
      .filter((p) => Boolean(p) && p !== "external-url");

    if (storagePaths.length > 0) {
      await supabase.storage.from("listing-images").remove(storagePaths);
    }
  }

  revalidatePath("/listarile-mele");
  revalidatePath("/catalog");
  revalidatePath("/admin");
  revalidatePath("/");

  return successResponse("Obiectul a fost șters definitiv din inventarul tău.", {
    mode: "deleted",
  });
}

export const deleteOrArchiveListingAction = deleteListingAction;

/**
 * 5. INTEROGARE LISTĂRI PROPRII (`getMyListingsAction`)
 */
export async function getMyListingsAction(): Promise<ListingWithDetails[]> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return [];
  }

  const supabase = await createClient();
  if (!supabase) {
    return [];
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return [];
  }

  const { data, error } = await supabase
    .from("listings")
    .select(
      `
      *,
      images:listing_images(*),
      owner:profiles!listings_owner_id_fkey(${PUBLIC_OWNER_SELECT})
    `
    )
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  if (error || !data) {
    return [];
  }

  return data.map(mapRowToListingWithDetails);
}

/**
 * 6. INTEROGARE CATALOG PUBLIC PAGINAT ȘI SORTAT (`getPaginatedPublicListingsAction`)
 *
 * Suportă filtrare după segment (`individual` vs `company`), căutare text (`q`),
 * categorie, oraș, interval de preț, sortare (`newest`, `price_asc`, `price_desc`,
 * `rating_desc`) și paginare (`page`, `pageSize = 9`).
 */
export async function getPaginatedPublicListingsAction(
  filters: CatalogFilters = {}
): Promise<PaginatedCatalogResult> {
  const page = Math.max(1, Math.floor(Number(filters.page ?? 1) || 1));
  const pageSize = Math.max(
    1,
    Math.min(50, Math.floor(Number(filters.pageSize ?? 9) || 9))
  );

  const emptyResult: PaginatedCatalogResult = {
    items: [],
    totalCount: 0,
    page,
    pageSize,
    totalPages: 1,
  };

  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return emptyResult;
  }

  const supabase = await createClient();
  if (!supabase) {
    return emptyResult;
  }

  const hasSegmentFilter =
    filters.segment === "individual" || filters.segment === "company";

  const ownerRelation = hasSegmentFilter
    ? `owner:profiles!listings_owner_id_fkey!inner(${PUBLIC_OWNER_SELECT})`
    : `owner:profiles!listings_owner_id_fkey(${PUBLIC_OWNER_SELECT})`;

  const safeQ = filters.q ? filters.q.trim() : "";
  const hasSearchQuery = safeQ.length > 0;

  // Factory intern pentru construirea interogării filtrate, permițând fallback automat
  // dacă coloanele `is_featured` / `featured_until` din Migrația 011 nu există încă.
  const buildFilteredQuery = (includeFeaturedColumns: boolean) => {
    // Pe paginile 2+ fără căutare text (`skipCount === true`), selectăm doar coloanele
    // afișate pe ObjectCard (fără `description`) și nu forțăm `COUNT(*)` în PostgreSQL.
    // Când există `q`, selectăm întotdeauna `*` pentru a include și `description` în scoring.
    const listingColumns =
      !hasSearchQuery && filters.skipCount
        ? includeFeaturedColumns
          ? "id, catalog_code, owner_id, title, category, price_per_day, price_per_hour, deposit_ron, min_rental_days, cancellation_policy, rating_avg, rating_count, city, status, is_featured, featured_until, created_at, updated_at"
          : "id, catalog_code, owner_id, title, category, price_per_day, price_per_hour, deposit_ron, min_rental_days, cancellation_policy, rating_avg, rating_count, city, status, created_at, updated_at"
        : "*";

    let q = supabase
      .from("listings")
      .select(
        `
        ${listingColumns},
        images:listing_images(id, listing_id, storage_path, url, display_order),
        ${ownerRelation}
      `,
        !hasSearchQuery && !filters.skipCount ? { count: "exact" } : {}
      )
      .eq("status", "available");

    if (hasSegmentFilter && filters.segment) {
      q = q.eq("owner.account_type", filters.segment);
    }

    if (filters.category && filters.category !== "all") {
      q = q.eq("category", filters.category);
    }

    if (filters.city && filters.city !== "all") {
      q = q.eq("city", filters.city);
    }

    if (
      typeof filters.minPrice === "number" &&
      Number.isFinite(filters.minPrice) &&
      filters.minPrice > 0
    ) {
      q = q.gte("price_per_day", filters.minPrice);
    }

    if (
      typeof filters.maxPrice === "number" &&
      Number.isFinite(filters.maxPrice) &&
      filters.maxPrice > 0
    ) {
      q = q.lte("price_per_day", filters.maxPrice);
    }

    return q;
  };

  const sort = filters.sort ?? "newest";
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  // ==========================================================================
  // RAMURA A: Căutare Inteligentă în Limba Română (`hasSearchQuery === true`)
  // ==========================================================================
  // Încărcăm anunțurile eligibile filtrate structural în SQL (limit 500) și
  // rulăm motorul `scoreListingSearchMatch` (fără diacritice, stemming românesc,
  // toleranță la typo Levenshtein, căutare multi-cuvânt), adăugând un mic bonus
  // de relevanță pentru anunțurile promovate (`is_featured` activ).
  if (hasSearchQuery) {
    const { data, error } = await buildFilteredQuery(true)
      .order("created_at", { ascending: false })
      .limit(500);

    if (error || !data) {
      return emptyResult;
    }

    const mapped = data.map(mapRowToListingWithDetails);

    const scored = mapped
      .map((item) => {
        const baseScore = scoreListingSearchMatch(
          {
            title: item.title,
            description: item.description,
            city: item.city,
            category: item.category,
            categoryLabel: getCategoryLabel(item.category),
            catalog_code: item.catalog_code,
          },
          safeQ
        );
        const featuredBonus =
          baseScore > 0 && isListingCurrentlyFeatured(item)
            ? FEATURED_SEARCH_SCORE_BONUS
            : 0;
        return {
          item,
          baseScore,
          score: baseScore + featuredBonus,
        };
      })
      .filter((entry) => entry.baseScore > 0);

    const compareCreatedDesc = (
      a: ListingWithDetails,
      b: ListingWithDetails
    ) => (b.created_at ?? "").localeCompare(a.created_at ?? "");

    scored.sort((a, b) => {
      if (sort === "price_asc") {
        const diff = a.item.price_per_day - b.item.price_per_day;
        if (diff !== 0) return diff;
        if (b.score !== a.score) return b.score - a.score;
        return compareCreatedDesc(a.item, b.item);
      }

      if (sort === "price_desc") {
        const diff = b.item.price_per_day - a.item.price_per_day;
        if (diff !== 0) return diff;
        if (b.score !== a.score) return b.score - a.score;
        return compareCreatedDesc(a.item, b.item);
      }

      if (sort === "rating_desc") {
        const ratingA = a.item.rating_avg ?? -1;
        const ratingB = b.item.rating_avg ?? -1;
        if (ratingB !== ratingA) return ratingB - ratingA;
        const countDiff = (b.item.rating_count ?? 0) - (a.item.rating_count ?? 0);
        if (countDiff !== 0) return countDiff;
        if (b.score !== a.score) return b.score - a.score;
        return compareCreatedDesc(a.item, b.item);
      }

      // Implicit (`newest`): ordonare după relevanța căutării descrescător, apoi cele mai noi
      if (b.score !== a.score) return b.score - a.score;
      return compareCreatedDesc(a.item, b.item);
    });

    const totalCount = scored.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const items = scored.slice(from, to + 1).map((entry) => entry.item);

    return {
      items,
      totalCount,
      page,
      pageSize,
      totalPages,
    };
  }

  // ==========================================================================
  // RAMURA B: Navigare standard fără `q` (100% SQL paginat, zero overhead)
  // ==========================================================================
  const applySort = (
    q: ReturnType<typeof buildFilteredQuery>,
    useFeaturedOrder: boolean
  ) => {
    if (sort === "price_asc") {
      return q
        .order("price_per_day", { ascending: true })
        .order("created_at", { ascending: false });
    }
    if (sort === "price_desc") {
      return q
        .order("price_per_day", { ascending: false })
        .order("created_at", { ascending: false });
    }
    if (sort === "rating_desc") {
      return q
        .order("rating_avg", { ascending: false, nullsFirst: false })
        .order("rating_count", { ascending: false })
        .order("created_at", { ascending: false });
    }
    if (useFeaturedOrder) {
      return q
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false });
    }
    return q.order("created_at", { ascending: false });
  };

  let { data, count, error } = await applySort(
    buildFilteredQuery(true),
    true
  ).range(from, to);

  // Fallback grațios înainte de aplicarea Migrației 011 (când `is_featured` nu există încă)
  if (error && isMissingFeaturedColumnError(error)) {
    const fallbackRes = await applySort(
      buildFilteredQuery(false),
      false
    ).range(from, to);
    data = fallbackRes.data;
    count = fallbackRes.count;
    error = fallbackRes.error;
  }

  if (error || !data) {
    return emptyResult;
  }

  const items = data.map(mapRowToListingWithDetails);
  const totalCount = count ?? items.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    items,
    totalCount,
    page,
    pageSize,
    totalPages,
  };
}

/**
 * 7. INTEROGARE CATALOG PUBLIC (`getPublicListingsAction` — păstrează semnătura compatibilă)
 */
export async function getPublicListingsAction(
  filters: CatalogFilters = {}
): Promise<ListingWithDetails[]> {
  const res = await getPaginatedPublicListingsAction({
    ...filters,
    page: filters.page ?? 1,
    pageSize: filters.pageSize ?? 50,
  });
  return res.items;
}

/**
 * 8. INTEROGARE FIȘĂ TEHNICĂ OBIECT DUPĂ ID (`getListingByIdAction`)
 */
export async function getListingByIdAction(
  listingId: string
): Promise<ListingWithDetails | null> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured || !listingId) {
    return null;
  }

  const supabase = await createClient();
  if (!supabase) {
    return null;
  }

  const cleanId = listingId.trim();
  if (!cleanId) {
    return null;
  }

  const baseQuery = supabase.from("listings").select(
    `
      *,
      images:listing_images(*),
      owner:profiles!listings_owner_id_fkey(${PUBLIC_OWNER_SELECT})
    `
  );

  const { data, error } = cleanId.toUpperCase().startsWith("#OBJ-")
    ? await baseQuery.eq("catalog_code", cleanId.toUpperCase()).maybeSingle()
    : await baseQuery.eq("id", cleanId).maybeSingle();

  if (error || !data) {
    return null;
  }

  return mapRowToListingWithDetails(data);
}

/**
 * 9. INTEROGARE INTERVALE INDISPONIBILE PENTRU UN OBIECT (`getUnavailableDateRangesAction`)
 *
 * Apelează funcția RPC `get_listing_unavailable_ranges` definită în `003_commercial_hardening.sql`
 * pentru a afișa perioadele deja confirmate fără a expune identitatea chiriașilor.
 */
export async function getUnavailableDateRangesAction(
  listingId: string
): Promise<UnavailableDateRange[]> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured || !listingId) {
    return [];
  }

  const supabase = await createClient();
  if (!supabase) {
    return [];
  }

  const { data, error } = await supabase.rpc(
    "get_listing_unavailable_ranges",
    {
      p_listing_id: listingId,
    }
  );

  if (error || !Array.isArray(data)) {
    return [];
  }

  return data.map((row: { start_date: string; end_date: string }) => ({
    start_date: String(row.start_date),
    end_date: String(row.end_date),
  }));
}

/**
 * Helper intern pentru curățarea și deduplicarea unei liste de ID-uri de anunțuri
 * (analog cu filtrarea unui `List<String>` prin `LinkedHashSet<String>` în Java,
 * păstrând ordinea de inserție și limitând capacitatea la 50 de elemente).
 */
function sanitizeFavoriteIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) {
    return [];
  }

  const seen = new Set<string>();
  const cleanIds: string[] = [];

  for (const item of ids) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    // Validăm strict format UUID pentru a preveni umflarea JWT/cookie (431 Request Header Too Large)
    if (!trimmed || !UUID_REGEX.test(trimmed) || seen.has(trimmed)) continue;

    seen.add(trimmed);
    cleanIds.push(trimmed);

    if (cleanIds.length >= 50) {
      break;
    }
  }

  return cleanIds;
}

/**
 * 10. INTEROGARE ANUNȚURI DUPĂ O LISTĂ DE ID-URI (`getListingsByIdsAction`)
 *
 * Folosită de pagina de Anunțuri Apreciate / Favorite pentru a încărca
 * fișele complete ale obiectelor salvate, păstrând ordinea exactă din `ids`
 * (astfel încât obiectele adăugate cel mai recent la favorite să apară primele).
 */
export async function getListingsByIdsAction(
  ids: string[]
): Promise<ListingWithDetails[]> {
  const cleanIds = sanitizeFavoriteIds(ids);
  if (cleanIds.length === 0) {
    return [];
  }

  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return [];
  }

  const supabase = await createClient();
  if (!supabase) {
    return [];
  }

  const { data, error } = await supabase
    .from("listings")
    .select(
      `
      *,
      images:listing_images(*),
      owner:profiles!listings_owner_id_fkey(${PUBLIC_OWNER_SELECT})
    `
    )
    .in("id", cleanIds);

  if (error || !data) {
    return [];
  }

  const byId = new Map<string, ListingWithDetails>();
  for (const row of data) {
    const mapped = mapRowToListingWithDetails(row);
    byId.set(mapped.id, mapped);
  }

  const ordered: ListingWithDetails[] = [];
  for (const id of cleanIds) {
    const item = byId.get(id);
    if (item) {
      ordered.push(item);
    }
  }

  return ordered;
}

/**
 * 11. CITIRE ID-URI FAVORITE DIN METADATELE CONTULUI (`getUserFavoriteIdsAction`)
 *
 * Dacă utilizatorul este autentificat, citește `user.user_metadata.favorite_listing_ids`
 * și returnează lista curățată (max 50 ID-uri). Pentru vizitatori neautentificați
 * returnează `[]`.
 */
export async function getUserFavoriteIdsAction(): Promise<string[]> {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return [];
  }

  const supabase = await createClient();
  if (!supabase) {
    return [];
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return [];
  }

  return sanitizeFavoriteIds(user.user_metadata?.favorite_listing_ids);
}

/**
 * 12. SINCRONIZARE ID-URI FAVORITE ÎN CONTUL UTILIZATORULUI (`syncUserFavoriteIdsAction`)
 *
 * Salvează lista curățată de ID-uri favorite (max 50) în `user_metadata.favorite_listing_ids`
 * prin `supabase.auth.updateUser`, astfel încât favoritele să fie disponibile pe toate
 * dispozitivele utilizatorului fără a necesita o tabelă suplimentară.
 */
export async function syncUserFavoriteIdsAction(
  ids: string[]
): Promise<ActionResponse<string[]>> {
  const cleanIds = sanitizeFavoriteIds(ids);

  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return successResponse("Sincronizat local.", []);
  }

  const supabase = await createClient();
  if (!supabase) {
    return successResponse("Sincronizat local.", []);
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return successResponse("Sincronizat local.", []);
  }

  const rl = checkRateLimit(`favorites:sync:${user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return errorResponse(
      `Prea multe sincronizări consecutive. Așteaptă ${rl.retryAfterSeconds} secunde.`
    );
  }

  const { error: updateError } = await supabase.auth.updateUser({
    data: {
      favorite_listing_ids: cleanIds,
    },
  });

  if (updateError) {
    return errorResponse(
      "Nu s-a putut sincroniza lista de favorite. Încearcă din nou."
    );
  }

  return successResponse(
    "Lista de favorite a fost sincronizată în cont.",
    cleanIds
  );
}

