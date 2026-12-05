import { z } from "zod";
import { isValidCategory } from "@/lib/constants/categories";

/**
 * ============================================================================
 * RentA (Valul 1 Comercial) — Scheme de Validare Zod pentru Listări de Obiecte
 * (`lib/validations/listings.ts`)
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - Echivalentul unui DTO de intrare `CreateListingRequest` / `UpdateListingRequest`
 *   validat cu `@Valid` în Spring Boot înainte de apelul către `ListingService`.
 */

export const CATEGORY_SLUG_REGEX = /^[a-z0-9-]+$/;

/**
 * Validare de format pentru slug-urile de categorii dinamice create din `/admin`
 * (ex: `scule-unelte`, `drone-agricole`, `utilaje-2026`).
 */
export const dynamicCategorySlugSchema = z
  .string()
  .trim()
  .min(2, "Slug-ul categoriei trebuie să conțină cel puțin 2 caractere.")
  .max(60, "Slug-ul categoriei nu poate depăși 60 de caractere.")
  .regex(
    CATEGORY_SLUG_REGEX,
    "Slug-ul categoriei poate conține doar litere mici, cifre și cratime."
  );

export interface ListingSchemaOptions {
  /** Plafonul maxim permis pentru garanția returnabilă (din `platform_settings.max_deposit_ron`) */
  maxDepositRon?: number;
}

/**
 * Construiește schema Zod de validare pentru crearea unui anunț.
 *
 * Analogie C / Java:
 * - Echivalentul unui Factory Method (`ListingValidator.forAllowedCategories(Set<String> slugs)`).
 * - Dacă `allowedCategorySlugs` este pasat (încărcat pe server din `platform_categories`
 *   cu fallback la `LISTING_CATEGORIES`), acceptă toate categoriile active din platformă,
 *   inclusiv pe cele adăugate dinamic din `/admin`.
 * - Dacă `options.maxDepositRon` este pasat (încărcat din `platform_settings`), validează
 *   dinamic plafonul garanției configurat de administrator.
 * - Fără argumente, folosește nomenclatorul static (`isValidCategory`) și plafonul implicit
 *   (`100.000 RON`) pentru validare sincronă (utilă în client și în testele unitare).
 */
export function buildCreateListingSchema(
  allowedCategorySlugs?: readonly string[],
  options?: ListingSchemaOptions
) {
  const allowedSet =
    allowedCategorySlugs && allowedCategorySlugs.length > 0
      ? new Set(allowedCategorySlugs)
      : null;

  const maxDepositRon =
    options?.maxDepositRon !== undefined &&
    Number.isFinite(options.maxDepositRon) &&
    options.maxDepositRon >= 0
      ? Math.round(options.maxDepositRon * 100) / 100
      : 100000;

  return z.object({
    title: z
      .string()
      .trim()
      .min(3, "Titlul obiectului trebuie să conțină între 3 și 120 de caractere.")
      .max(120, "Titlul obiectului nu poate depăși 120 de caractere."),
    description: z
      .string()
      .trim()
      .min(
        10,
        "Descrierea tehnică trebuie să conțină cel puțin 10 caractere (stare, accesorii incluse, condiții)."
      )
      .max(4000, "Descrierea tehnică nu poate depăși 4000 de caractere."),
    category: z
      .string()
      .trim()
      .refine(
        (val) => {
          if (
            val.length < 2 ||
            val.length > 60 ||
            !CATEGORY_SLUG_REGEX.test(val)
          ) {
            return false;
          }
          return allowedSet ? allowedSet.has(val) : isValidCategory(val);
        },
        "Te rugăm să selectezi o categorie validă din nomenclatorul RentA."
      ),
    city: z
      .string()
      .trim()
      .min(2, "Te rugăm să selectezi un oraș valid.")
      .max(60, "Numele orașului este prea lung."),
    price_per_day: z
      .number()
      .refine((n) => Number.isFinite(n) && n > 0, {
        message: "Prețul pe zi (RON/zi) trebuie să fie un număr strict pozitiv (> 0).",
      })
      .refine((n) => n <= 50000, {
        message: "Prețul pe zi nu poate depăși 50.000 RON.",
      }),
    price_per_hour: z
      .number()
      .refine((n) => Number.isFinite(n) && n > 0, {
        message: "Prețul pe oră trebuie să fie un număr strict pozitiv (> 0).",
      })
      .refine((n) => n <= 10000, {
        message: "Prețul pe oră nu poate depăși 10.000 RON.",
      })
      .nullable()
      .optional(),
    deposit_ron: z
      .number()
      .refine((n) => Number.isFinite(n) && n >= 0, {
        message: "Garanția returnabilă (RON) trebuie să fie 0 sau un număr pozitiv.",
      })
      .refine((n) => n <= maxDepositRon, {
        message: `Garanția returnabilă nu poate depăși limita de ${maxDepositRon.toLocaleString("ro-RO")} RON.`,
      })
      .default(0),
    min_rental_days: z
      .number()
      .int("Durata minimă de închiriere trebuie să fie un număr întreg de zile.")
      .min(1, "Durata minimă de închiriere este de cel puțin 1 zi.")
      .max(365, "Durata minimă nu poate depăși 365 de zile.")
      .default(1),
    cancellation_policy: z
      .enum(["flexible", "moderate", "strict"])
      .default("moderate"),
  });
}

export function buildUpdateListingSchema(
  allowedCategorySlugs?: readonly string[],
  options?: ListingSchemaOptions
) {
  return buildCreateListingSchema(allowedCategorySlugs, options).extend({
    status: z.enum(["available", "unavailable", "archived"]).optional(),
  });
}

export const createListingSchema = buildCreateListingSchema();

export const updateListingSchema = buildUpdateListingSchema();
