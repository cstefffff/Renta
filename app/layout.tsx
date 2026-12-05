import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { SidebarRail } from "@/components/layout/SidebarRail";
import { GlobalPlatformBanner } from "@/components/layout/GlobalPlatformBanner";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { CookieConsentBanner } from "@/components/layout/CookieConsentBanner";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  buildDefaultPlatformSettings,
  getPlatformSettings,
  getUserBanStatus,
} from "@/lib/platform/settings";
import type { PlatformSettings, UserBanStatus } from "@/lib/types/database";

/**
 * Configurarea fonturilor locale self-hosted prin `next/font/local`.
 *
 * Avantaje pentru producție & GDPR:
 * - Fonturile (`Archivo`, `JetBrains Mono`, `Inter` cu suport complet pentru
 *   diacriticele românești `latin-ext`) sunt incluse direct în pachetul aplicației
 *   (zero cereri către Google Fonts API în runtime sau la build-time).
 */
const archivo = localFont({
  src: [
    {
      path: "../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource-variable/archivo/files/archivo-latin-ext-standard-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-display",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: [
    {
      path: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
      weight: "100 800",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-ext-wght-normal.woff2",
      weight: "100 800",
      style: "normal",
    },
  ],
  variable: "--font-mono",
  display: "swap",
});

const inter = localFont({
  src: [
    {
      path: "../node_modules/@fontsource-variable/inter/files/inter-latin-standard-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource-variable/inter/files/inter-latin-ext-standard-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "RentA Store — Catalog & Închirieri (Peer-to-Peer & Firme Locale)",
  description:
    "Platformă modernă de închirieri obiecte, unelte și echipamente în București, Cluj-Napoca, Timișoara, Iași și Brașov.",
};

/**
 * Configurarea viewport-ului pentru dispozitive mobile (`viewportFit: "cover"`
 * activează variabilele CSS `env(safe-area-inset-*)` pe iOS cu notch / Dynamic Island).
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#109E82",
};

/**
 * RootLayout este șablonul părinte asincron (Server Component) care învelește toate
 * paginile aplicației.
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Citește pe server setările globale (`getPlatformSettings()`) și, dacă există
 *   un utilizator autentificat, verifică starea de suspendare (`getUserBanStatus`),
 *   cu degradare grațioasă în caz de eroare de rețea/configurare.
 * - În noul design Storefront Dashboard, afișează `SidebarRail` în stânga și
 *   coloana principală (`GlobalPlatformBanner` + `Header` + `main` + `Footer`) în dreapta.
 */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let platformSettings: PlatformSettings = buildDefaultPlatformSettings();
  let userBanStatus: UserBanStatus | null = null;

  try {
    const [settings, supabase] = await Promise.all([
      getPlatformSettings(),
      isSupabaseConfigured() ? createClient() : Promise.resolve(null),
    ]);
    platformSettings = settings;

    if (supabase) {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        userBanStatus = await getUserBanStatus(data.user.id);
      }
    }
  } catch {
    // Fallback sigur: nu blocăm randarea aplicației dacă sesiunea sau setările nu pot fi citite
  }

  return (
    <html
      lang="ro"
      className={`${archivo.variable} ${jetbrainsMono.variable} ${inter.variable}`}
    >
      <body className="bg-cream text-ink font-sans antialiased selection:bg-ochre selection:text-cream-light">
        <div className="min-h-dvh flex bg-cream text-ink">
          <SidebarRail />
          <div className="flex-1 flex flex-col min-w-0">
            <GlobalPlatformBanner
              settings={platformSettings}
              banStatus={userBanStatus}
            />
            <Header />
            <main className="flex-1">{children}</main>
            <Footer />
          </div>
        </div>
        <MobileBottomNav />
        <CookieConsentBanner />
      </body>
    </html>
  );
}
