import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Info,
  Megaphone,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import type {
  AnnouncementVariant,
  PlatformSettings,
  UserBanStatus,
} from "@/lib/types/database";

/**
 * Banner Global de Platformă (`components/layout/GlobalPlatformBanner.tsx`) — Server Component.
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Funcționează ca o componentă pură de afișare (fără `"use client"`, deci 0 KB de JavaScript
 *   trimis în browser), care primește prin `props` două DTO-uri citite pe server în `RootLayout`:
 *   1. `settings` (`PlatformSettings`) — configurarea live din `public.platform_settings`.
 *   2. `banStatus` (`UserBanStatus | null`) — starea de suspendare a utilizatorului curent.
 * - Clasa `print:hidden` ascunde automat toate bannerele atunci când utilizatorul imprimă
 *   sau exportă ca PDF o factură fiscală ori un proces-verbal de predare-primire.
 */
interface GlobalPlatformBannerProps {
  settings: PlatformSettings;
  banStatus?: (UserBanStatus & { isCurrentlyBanned?: boolean }) | null;
}

/**
 * Formatează data de expirare a suspendării în fusul orar al României.
 * Returnează `null` dacă ban-ul este permanent sau data nu este validă.
 */
function formatBanExpiryRo(bannedUntil: string | null | undefined): string | null {
  if (!bannedUntil) return null;
  const parsed = new Date(bannedUntil);
  if (Number.isNaN(parsed.getTime())) return null;

  return new Intl.DateTimeFormat("ro-RO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bucharest",
  }).format(parsed);
}

/**
 * Validează minimal că URL-ul de anunț este sigur (rută internă `/` sau HTTP(S)),
 * prevenind protocoale periculoase precum `javascript:`.
 */
function getSafeAnnouncementUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  ) {
    return trimmed;
  }
  return null;
}

function getAnnouncementStyles(variant: AnnouncementVariant): {
  containerClass: string;
  linkClass: string;
} {
  switch (variant) {
    case "promo":
      return {
        containerClass: "bg-ochre text-white",
        linkClass:
          "inline-flex items-center gap-1 underline underline-offset-2 font-semibold hover:opacity-90 transition-opacity shrink-0",
      };
    case "warning":
      return {
        containerClass: "bg-amber-100 text-amber-950 border-b border-amber-200",
        linkClass:
          "inline-flex items-center gap-1 underline underline-offset-2 font-semibold text-amber-950 hover:text-amber-800 transition-colors shrink-0",
      };
    default:
      return {
        containerClass: "bg-slate-900 text-white",
        linkClass:
          "inline-flex items-center gap-1 underline underline-offset-2 font-semibold text-white hover:text-slate-200 transition-colors shrink-0",
      };
  }
}

export function GlobalPlatformBanner({
  settings,
  banStatus,
}: GlobalPlatformBannerProps) {
  const isBannedActive = Boolean(
    banStatus?.isBanned || banStatus?.isCurrentlyBanned
  );
  const showMaintenance = Boolean(settings.maintenance_mode);
  const announcementText = settings.announcement_text?.trim() ?? "";
  const showAnnouncement = Boolean(
    settings.announcement_enabled && announcementText.length > 0
  );

  if (!isBannedActive && !showMaintenance && !showAnnouncement) {
    return null;
  }

  const formattedExpiry = isBannedActive
    ? formatBanExpiryRo(banStatus?.bannedUntil)
    : null;
  const announcementUrl = showAnnouncement
    ? getSafeAnnouncementUrl(settings.announcement_url)
    : null;
  const announcementStyles = getAnnouncementStyles(
    settings.announcement_variant
  );
  const isExternalUrl = Boolean(
    announcementUrl &&
      (announcementUrl.startsWith("http://") ||
        announcementUrl.startsWith("https://"))
  );

  return (
    <div className="print:hidden w-full">
      {/* 1. Banner Suspendare / Ban activ pentru utilizatorul autentificat */}
      {isBannedActive && (
        <div
          role="alert"
          className="bg-rose-600 text-white px-4 sm:px-6 py-2.5 text-xs sm:text-sm"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-center sm:text-left">
            <span className="inline-flex items-center gap-1.5 font-bold shrink-0">
              <ShieldAlert
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>Cont suspendat</span>
            </span>

            {banStatus?.reason && (
              <span className="text-white/95">
                Motiv: <strong className="font-semibold">{banStatus.reason}</strong>
              </span>
            )}

            <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
              {formattedExpiry
                ? `Expiră la ${formattedExpiry}`
                : "Suspendare permanentă"}
            </span>
          </div>
        </div>
      )}

      {/* 2. Banner Mod Mentenanță globală */}
      {showMaintenance && (
        <div
          role="status"
          className="bg-amber-500 text-slate-950 px-4 sm:px-6 py-2.5 text-xs sm:text-sm"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 text-center font-medium">
            <Wrench
              className="w-4 h-4 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>
              {settings.maintenance_message ||
                "Platforma este temporar în mentenanță. Revenim în curând!"}
            </span>
          </div>
        </div>
      )}

      {/* 3. Banner Anunț Global (info / promo / warning) cu link opțional */}
      {showAnnouncement && (
        <div
          role="status"
          className={`${announcementStyles.containerClass} px-4 sm:px-6 py-2 text-xs sm:text-sm`}
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-center">
            {settings.announcement_variant === "promo" ? (
              <Megaphone
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : settings.announcement_variant === "warning" ? (
              <AlertTriangle
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <Info
                className="w-4 h-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            )}

            <span className="font-medium">{announcementText}</span>

            {announcementUrl &&
              (isExternalUrl ? (
                <a
                  href={announcementUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={announcementStyles.linkClass}
                >
                  <span>Află mai multe</span>
                  <ExternalLink
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </a>
              ) : (
                <Link
                  href={announcementUrl}
                  className={announcementStyles.linkClass}
                >
                  <span>Vezi detalii</span>
                  <ArrowRight
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </Link>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
