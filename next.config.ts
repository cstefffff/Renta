import type { NextConfig } from "next";

/**
 * ============================================================================
 * RentA (Valul 1 Comercial) — Configurare Next.js & Headere HTTP de Securitate
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - În Spring Security (Java), configurezi headerele de protecție prin
 *   `http.headers(headers -> headers.frameOptions(FrameOptionsConfig::deny)...)`.
 * - În Next.js, metoda `async headers()` aplică aceste antete HTTP la nivel de
 *   server/edge pentru toate răspunsurile (`/(.*)`), protejând aplicația împotriva
 *   atacurilor de tip Clickjacking (`X-Frame-Options: DENY`), MIME-sniffing
 *   (`X-Content-Type-Options: nosniff`) și downgrade HTTPS (`Strict-Transport-Security`).
 */
function getSupabaseHostname(): string | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return null;
  try {
    return new URL(raw).hostname;
  } catch {
    return null;
  }
}

const supabaseHost = getSupabaseHostname();
const isProd = process.env.NODE_ENV === "production";

const supabaseImgOrigin = supabaseHost
  ? `https://${supabaseHost}`
  : "https://*.supabase.co";
const supabaseConnectOrigins = supabaseHost
  ? `https://${supabaseHost} wss://${supabaseHost}`
  : "https://*.supabase.co wss://*.supabase.co";

const cspDirectives = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  // În dev Next.js necesită 'unsafe-eval' pentru HMR / Fast Refresh; în producție îl eliminăm.
  isProd
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  `img-src 'self' data: blob: ${supabaseImgOrigin} https://images.unsplash.com https://plus.unsplash.com`,
  `connect-src 'self' ${supabaseConnectOrigins} https://*.ingest.sentry.io https://*.ingest.de.sentry.io`,
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const nextConfig: NextConfig = {
  // Ascunde header-ul `X-Powered-By: Next.js` pentru a reduce amprenta de recunoaștere
  poweredByHeader: false,
  // Permite încărcarea mai multor fotografii într-un singur Server Action
  // (limita implicită Next.js este 1 MB, insuficientă pentru imagini din formular).
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: supabaseHost ?? "**.supabase.co",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "plus.unsplash.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: cspDirectives,
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
