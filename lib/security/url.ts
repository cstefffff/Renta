/**
 * ============================================================================
 * RentA — Sanitizare & Validare URL-uri Sigure (Anti Open-Redirect & XSS)
 * (`lib/security/url.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Modul pur, izomorf (poate fi importat atât în Server Components / Server
 *   Actions / Route Handlers, cât și în Client Components).
 * - Elimină două clase majore de vulnerabilități:
 *   1. Open Redirect (ex: `?next=//evil.com`, `?next=@evil.com`, `?next=.evil.com`,
 *      `?next=/\evil.com`), forțând căile interne să înceapă strict cu un singur `/`
 *      și să rămână pe aceeași origine după parsarea cu `new URL(...)`.
 *   2. Scheme URI periculoase (`javascript:`, `data:`, `vbscript:`) în link-uri
 *      provenite din baza de date (bannere globale, notificări, campanii, redirect-uri).
 */

const INTERNAL_ORIGIN_SENTINEL = "https://renta.internal";

/**
 * Verifică și curăță o cale de redirecționare strict INTERNĂ (ex: `/profil`,
 * `/rezervarile-mele?tab=active`).
 *
 * Respinge:
 * - URL-uri absolute (`https://...`, `http://...`)
 * - URL-uri protocol-relative (`//evil.com`) sau backslash (`/\evil.com`)
 * - Trucuri de concatenare origin (`@evil.com`, `.evil.com`)
 * - Scheme periculoase (`javascript:`, `data:`) și caractere de control (`\r`, `\n`, `\0`)
 */
export function sanitizeInternalRedirect(
  raw: string | null | undefined,
  fallback = "/profil"
): string {
  if (!raw || typeof raw !== "string") {
    return fallback;
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return fallback;
  }

  // Respingem caracterele de control (CRLF / null byte / tab)
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
    return fallback;
  }

  // Trebuie să înceapă cu exact un `/` și NU cu `//` sau `/\`
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, INTERNAL_ORIGIN_SENTINEL);
    if (parsed.origin !== INTERNAL_ORIGIN_SENTINEL) {
      return fallback;
    }
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (
      !normalized.startsWith("/") ||
      normalized.startsWith("//") ||
      normalized.startsWith("/\\")
    ) {
      return fallback;
    }
    return normalized;
  } catch {
    return fallback;
  }
}

/**
 * Verifică dacă o cale internă este sigură pentru `router.push(...)` sau `<Link>`.
 * Returnează `null` dacă valoarea este invalidă sau externă.
 */
export function sanitizeSafeInternalPath(
  raw: string | null | undefined
): string | null {
  if (!raw || typeof raw !== "string") {
    return null;
  }
  const sentinel = "__INVALID_INTERNAL_PATH__";
  const result = sanitizeInternalRedirect(raw, sentinel);
  return result === sentinel ? null : result;
}

/**
 * Validează un URL pentru link-uri UI (bannere globale, CTA campanii etc.).
 * - Dacă `allowExternal` este `false`, permite exclusiv căi interne relative (`/catalog`).
 * - Dacă `allowExternal` este `true`, permite căi interne relative SAU URL-uri
 *   absolute cu protocol `https:` (și opțional `http:` dacă `allowHttp` este `true`).
 * - Respinge categoric `//...`, `/\...`, `javascript:`, `data:`, `vbscript:`.
 */
export function sanitizeSafeHref(
  raw: string | null | undefined,
  options?: { allowExternal?: boolean; allowHttp?: boolean }
): string | null {
  if (!raw || typeof raw !== "string") {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return null;
  }

  // Cale internă relativă
  if (trimmed.startsWith("/")) {
    return sanitizeSafeInternalPath(trimmed);
  }

  if (!options?.allowExternal) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const allowedProtocols = options?.allowHttp
      ? ["https:", "http:"]
      : ["https:"];
    if (!allowedProtocols.includes(parsed.protocol)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Verifică dacă un URL extern (ex. Stripe Checkout / Stripe Express Portal)
 * folosește strict HTTPS și un host din lista permisă.
 */
export function isSafeExternalRedirectUrl(
  raw: string | null | undefined,
  allowedHostSuffixes?: readonly string[]
): boolean {
  if (!raw || typeof raw !== "string") {
    return false;
  }
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return false;
    }
    if (!allowedHostSuffixes || allowedHostSuffixes.length === 0) {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    return allowedHostSuffixes.some((suffix) => {
      const clean = suffix.toLowerCase();
      return host === clean || host.endsWith(`.${clean}`);
    });
  } catch {
    return false;
  }
}
