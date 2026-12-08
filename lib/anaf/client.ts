import type { AnafCompanyResult } from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (M21.7) — Client Reutilizabil pentru Registrul Public ANAF v9
 * (`lib/anaf/client.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Acest modul este echivalentul unei clase de serviciu stateless
 *   (`AnafRegistryClient`) care încapsulează:
 *     1. Curățarea și normalizarea codului fiscal (`normalizeRomanianCui`)
 *     2. Validarea matematică a cifrei de control (`validateRomanianCuiChecksum`)
 *     3. Interogarea HTTP POST către API-ul oficial public ANAF v9
 *        (`lookupCompanyInAnaf`) cu timeout strict (`AbortSignal.timeout(6000)`).
 * - Centralizând această logică într-un singur modul, eliminăm duplicarea dintre
 *   verificarea KYB cu scriere în DB (`verifyCompanyAnafAction`) și auto-completarea
 *   read-only din formularele `/inregistrare` și `/profil` (`lookupCompanyByCuiAction`).
 */

export const ANAF_PUBLIC_API_URL =
  "https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva";

const ANAF_REQUEST_TIMEOUT_MS = 6000;

/**
 * Cuvinte-cheie din câmpul `stare_inregistrare` returnat de ANAF care indică
 * faptul că societatea NU mai este activă comercial.
 */
const INACTIVE_STATUS_KEYWORDS = [
  "RADIAT",
  "RADIERE",
  "INACTIV",
  "DIZOLVARE",
  "FALIMENT",
] as const;

export type AnafLookupErrorCode =
  | "invalid_checksum"
  | "inactive"
  | "not_found"
  | "service_unavailable";

export type AnafLookupOutcome =
  | {
      ok: true;
      data: AnafCompanyResult;
    }
  | {
      ok: false;
      code: AnafLookupErrorCode;
      error: string;
    };

interface AnafV9Payload {
  found?: Array<{
    date_generale?: {
      cui?: number | string;
      denumire?: string;
      adresa?: string;
      stare_inregistrare?: string;
    };
  }>;
  notFound?: Array<number | string>;
}

/**
 * Normalizează un CUI / CIF românesc introdus de utilizator:
 * - elimină spațiile de la capete
 * - elimină prefixul fiscal opțional `RO` (insensibil la majuscule/minuscule)
 * - elimină toate caracterele non-numerice (spații, cratime, puncte etc.)
 *
 * Exemple:
 * - `"RO 14399840"` -> `"14399840"`
 * - `"ro50792837"`  -> `"50792837"`
 * - `"  123-456 "`  -> `"123456"`
 */
export function normalizeRomanianCui(rawCui: string): string {
  return String(rawCui ?? "")
    .trim()
    .replace(/^RO/i, "")
    .replace(/\D+/g, "");
}

/**
 * Algoritmul oficial ANAF de validare a cifrei de control pentru CUI / CIF românesc.
 *
 * Explicație matematică (cheia de test oficială: `753217532`):
 * 1. Primește un șir format exclusiv din 2 până la 10 cifre (și nenul).
 * 2. Ultima cifră este cifra de control `c`.
 * 3. Celelalte cifre se aliniază la dreapta pe 9 poziții (pad cu `'0'` la stânga)
 *    și se înmulțesc pozițional cu ponderile `[7, 5, 3, 2, 1, 7, 5, 3, 2]`.
 * 4. `computed = (sum * 10) % 11`; dacă `computed === 10`, devine `0`.
 * 5. CUI-ul este valid matematic dacă și numai dacă `computed === c`.
 */
export function validateRomanianCuiChecksum(digits: string): boolean {
  if (!/^\d{2,10}$/.test(digits) || /^0+$/.test(digits)) {
    return false;
  }

  const controlDigit = Number(digits[digits.length - 1]);
  const body = digits.slice(0, -1).padStart(9, "0");
  const weights = [7, 5, 3, 2, 1, 7, 5, 3, 2];

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(body[i]) * weights[i];
  }

  let computed = (sum * 10) % 11;
  if (computed === 10) {
    computed = 0;
  }

  return computed === controlDigit;
}

/**
 * Curăță un text oficial primit din ANAF (elimină spații multiple și whitespace la capete).
 */
function collapseWhitespace(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Interoghează Registrul Public ANAF v9 pentru un CUI românesc.
 *
 * Comportament defensiv:
 * - Validează local cifra de control ÎNAINTE de orice apel HTTP (economisește
 *   lățime de bandă și răspunde instant la CUI-uri tastate greșit).
 * - Respinge explicit firmele radiate, inactive, în dizolvare sau în faliment.
 * - Returnează un rezultat discriminat (`ok: true | false`) cu `code` predictibil,
 *   astfel încât apelantul să poată decide politica de eroare (fail-closed la KYB
 *   sau mesaj prietenos la auto-completare).
 */
export async function lookupCompanyInAnaf(
  rawCui: string
): Promise<AnafLookupOutcome> {
  const digits = normalizeRomanianCui(rawCui);

  if (!validateRomanianCuiChecksum(digits)) {
    return {
      ok: false,
      code: "invalid_checksum",
      error: "CUI-ul introdus nu are o cifră de control validă ANAF.",
    };
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  try {
    const response = await fetch(ANAF_PUBLIC_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify([{ cui: Number(digits), data: todayIso }]),
      signal: AbortSignal.timeout(ANAF_REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        code: "service_unavailable",
        error:
          "Serviciul public ANAF nu este disponibil temporar. Te rugăm să încerci din nou peste câteva momente.",
      };
    }

    const payload = (await response.json()) as AnafV9Payload | null;
    const generalData = payload?.found?.[0]?.date_generale;
    const cleanDenumire = collapseWhitespace(generalData?.denumire);

    if (!generalData || !cleanDenumire) {
      return {
        ok: false,
        code: "not_found",
        error: `CUI-ul ${digits} are cifră de control validă, dar nu a fost găsit în registrul public ANAF.`,
      };
    }

    const stare =
      collapseWhitespace(generalData.stare_inregistrare) || "INREGISTRAT";
    const stareUpper = stare.toUpperCase();

    const isInactive = INACTIVE_STATUS_KEYWORDS.some((keyword) =>
      stareUpper.includes(keyword)
    );

    if (isInactive) {
      return {
        ok: false,
        code: "inactive",
        error: `Firma asociată CUI-ului ${digits} apare ca inactivă, dizolvată sau radiată în registrul ANAF (${stare}).`,
      };
    }

    const cleanAdresa =
      collapseWhitespace(generalData.adresa) || "Sediu înregistrat ANAF";
    const resolvedCui =
      normalizeRomanianCui(String(generalData.cui ?? digits)) || digits;

    return {
      ok: true,
      data: {
        cui: resolvedCui,
        denumire: cleanDenumire,
        adresa: cleanAdresa,
        stare,
        active: true,
        source: "anaf_live",
      },
    };
  } catch {
    return {
      ok: false,
      code: "service_unavailable",
      error:
        "Serviciul public ANAF nu a răspuns în timp util. Te rugăm să reîncerci peste câteva momente.",
    };
  }
}
