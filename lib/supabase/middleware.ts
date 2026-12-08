import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "./config";
import { sanitizeInternalRedirect } from "@/lib/security/url";

/**
 * Rutele protejate ale aplicației RentA care necesită un utilizator autentificat
 * atunci când conexiunea Supabase este activă.
 *
 * NOTĂ: Ruta publică de vitrină `/profil/[uuid]` rămâne accesibilă anonimilor,
 * în timp ce `/profil` (exact), `/profil/plati`, `/profil/facturi/*` și
 * `/profil/confidentialitate` sunt strict protejate.
 */
const PROTECTED_PREFIX_ROUTES = [
  "/admin",
  "/notificari",
  "/listarile-mele",
  "/rezervarile-mele",
  "/dashboard",
];

function isProtectedAppPath(pathname: string): boolean {
  if (
    PROTECTED_PREFIX_ROUTES.some(
      (route) => pathname === route || pathname.startsWith(`${route}/`)
    )
  ) {
    return true;
  }
  if (
    pathname === "/profil" ||
    pathname === "/profil/plati" ||
    pathname.startsWith("/profil/plati/") ||
    pathname === "/profil/facturi" ||
    pathname.startsWith("/profil/facturi/") ||
    pathname === "/profil/confidentialitate" ||
    pathname.startsWith("/profil/confidentialitate/")
  ) {
    return true;
  }
  return false;
}

/**
 * ============================================================================
 * RentA (MVP) — Middleware pentru Sesiune și Protecție Rute
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - Acest fișier este echivalentul unui `OncePerRequestFilter` sau `HandlerInterceptor`
 *   din Java Spring Security.
 * - Se execută automat pe Edge/Server ÎNAINTE ca cererea HTTP să ajungă în
 *   paginile din `app/`.
 * - Are două responsabilități critice:
 *   1. Reîmprospătează automat token-ul JWT expirat (prin `supabase.auth.getUser()`)
 *      și scrie noile cookie-uri atât pe obiectul `request`, cât și pe `response`.
 *   2. Redirecționează vizitatorii neautentificați către `/login` dacă încearcă
 *      să acceseze rute private (`/profil`, `/listarile-mele`, `/rezervarile-mele`).
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const { url, anonKey, isConfigured } = getSupabaseEnv();

  // Dacă .env.local nu este încă completat, lăsăm cererea să treacă mai departe
  // pentru ca utilizatorul să poată vedea interfața și pagina /status-db.
  if (!isConfigured) {
    return supabaseResponse;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // IMPORTANT: Apelăm `supabase.auth.getUser()` (și NU `getSession()`), deoarece
  // `getUser()` revalidează criptografic token-ul JWT direct cu serverul Supabase Auth.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isProtectedRoute = isProtectedAppPath(pathname);

  // Dacă utilizatorul nu este autentificat și încearcă să acceseze o rută protejată:
  if (!user && isProtectedRoute) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set(
      "redirectTo",
      sanitizeInternalRedirect(pathname, "/profil")
    );
    return NextResponse.redirect(loginUrl);
  }

  return supabaseResponse;
}
