# Changelog — Proiectul RentA

Toate modificările notabile, deciziile arhitecturale și validările QA ale platformei **RentA** sunt documentate cronologic în acest fișier.

---

## [v1.9.1-admin-financial-kpi] — 2026-12-08
### Tab Nou „Financiar” în `/admin` (`Faza 21 — M21.1 – M21.7`, conform `ADMIN_KPI_SPEC.md`), Tooltip-uri KPI, Fix Autentificare Single-Click, Pregătire KYC & Auto-Completare ANAF CUI la Înregistrare și Profil
- **`M21.1` — Ținte Master 3 Ani, Contracte KPI & Motor Pur de Calcul (`lib/admin/kpi-targets.ts`, `lib/admin/kpi-calculator.ts`, `app/actions/financial-kpi.ts`)**:
  - Definit contractul complet din `ADMIN_KPI_SPEC.md` (`EUR_TO_RON_RATE = 5`, `KPI_THREE_YEAR_TARGETS` pentru Anul 1 / Anul 2 / Anul 3, `KPI_MILESTONES` cu Break-Even `600 rezervări/lună` și Embedded Insurance Readiness, `SUPPLY_FIRST_CORE_CITIES` pentru cele 6 hub-uri urbane prioritare și `KPI_PERIOD_OPTIONS`).
  - Implementat motorul pur și determinist `computeAdminKpiSnapshot` + `computeOpexSimulation` (Grupa 1: GMV, MoM, Venit Net, Take Rate Efectiv, AOV total & split P2P/B2C, Marjă/Rezervare cu Stripe 1.5% + 1.25 RON / 4% provizion / 2.5 RON KYC, progres Break-Even 600/lună; Grupa 2: Radar Orașe Supply-First cu utilizare, rată acceptare, mix B2C și prag de aprindere Ads `ready`/`almost`/`building`; Grupa 3: Dispute Rate, Loss Ratio `< 2%`, Acoperire Verificare telefon & KYB, Dovadă Predare/Primire `checkin + checkout` și Scor Pregătire Asigurare Embedded `0..3`; Grupa 4: Repeat Renter Rate, Cross-Side Conversion, Timp Mediu Răspuns, Rating Mediu și Simulator OpEx / Marketing / CAC / EBITDA).
  - Creată Server Action-ul protejat `getAdminFinancialKpiDataAction()` (`isActiveAdminUser(user.id)` — zero PII sensibil expus, interogări paralele în Supabase fără nicio migrație SQL suplimentară și degradare grațioasă pe coloane opționale).
- **`M21.2` — Tab #10 „Financiar” în `/admin` (`components/admin/AdminFinancialKpiTab.tsx`, `components/admin/AdminDashboardClient.tsx`, `app/(dashboard)/admin/page.tsx`)**:
  - Integrat tab-ul **`Financiar`** (iconiță `Landmark`, 0 emoji-uri) direct după `Overview & Metrici`, cu: selector rapid de interval (`7 zile` / `Luna curentă` / `30 zile` / `Anul curent` / `Istoric`), switch benchmark (`Anul 1` / `Anul 2` / `Anul 3`), toggle afișare duală `RON / €`, export CSV securizat (`exportRowsToCsv` anti CSV Formula Injection), 4 carduri North Star, tabel interactiv Radar Lichiditate Orașe „Supply-First”, secțiune Risc & Checklist 3 condiții pentru Asigurare Embedded, secțiune Creștere/Retenție/Experiență, tabel comparație Ținte Master 3 Ani și Simulator interactiv OpEx / Marketing / CAC / EBITDA salvat în `localStorage`.
- **`M21.3` — Fix Autentificare Single-Click & Teste Unitare KPI (`app/(auth)/login/page.tsx`, `components/auth/RegisterFormClient.tsx`, `tests/unit/admin-kpi.test.ts`)**:
  - Remediat bug-ul care cerea apăsarea de 2 ori pe butonul „Intră în cont” la `/login` (înlocuit `router.push("/profil"); router.refresh();` din Router Cache cu `window.location.assign(safeTarget)` păstrând starea de loading până la navigarea completă și suportând parametrul `?redirectTo=...` sanitizat).
  - Adăugată suita `tests/unit/admin-kpi.test.ts` (acoperind toate cele 4 grupe KPI, ferestrele de timp, radarul Supply-First, scorul de asigurare 3/3 și simulatorul OpEx/CAC/EBITDA).
- **`M21.4` — Tooltip-uri KPI Discrete pe Iconița `i` în Tab-ul Financiar (`lib/admin/kpi-targets.ts`, `components/admin/AdminFinancialKpiTab.tsx`, `tests/unit/admin-kpi.test.ts`)**:
  - Adăugat dicționarul `KPI_DEFINITIONS` cu toate cele **26 de definiții KPI** (cod, nume complet, explicație scurtă de business și formulă exactă de calcul).
  - Implementată componenta accesibilă `KpiInfoTooltip` (`tabIndex={0}`, `aria-label`, `role="tooltip"`, iconiță `Info` `lucide-react`) declanșată exclusiv la hover/focus pe iconița `i`, cu fundal închis ușor translucid (`bg-slate-900/90 backdrop-blur-md`) și **0 emoji-uri**.
  - Extinsă suita `tests/unit/admin-kpi.test.ts` cu testul de integritate al `KPI_DEFINITIONS` (**12 teste PASS** în fișier).
- **`M21.5` — Separare Câmpuri Obligatorii `Prenume` & `Nume de familie` la Înregistrare pentru KYC (`lib/validations/profile.ts`, `app/actions/auth.ts`, `components/auth/RegisterFormClient.tsx`, `tests/unit/validations.test.ts`)**:
  - Actualizată schema `signUpSchema` cu câmpurile obligatorii `first_name` și `last_name` (`min(2).max(50)`, validare Unicode `PERSON_NAME_REGEX` cu suport pentru diacritice românești `ăâîșț`, spații, cratimă și apostrof).
  - Actualizat `signUpAction` pentru a extrage și normaliza `first_name` + `last_name`, a compune automat `display_name` pentru conturile `individual` (păstrând denumirea firmei pentru `company`) și a salva `first_name` & `last_name` în `user_metadata`.
  - Actualizat `RegisterFormClient.tsx` cu 2 câmpuri distincte obligatorii (`autoComplete="given-name"` / `"family-name"`), etichete adaptate pentru `Personal` vs `Business`, notă informativă KYC și **0 emoji-uri**.
  - Adăugate teste unitare noi în `tests/unit/validations.test.ts` pentru `first_name` și `last_name` valide/invalide.
- **`M21.6` — Separare Câmpuri Obligatorii `Prenume` & `Nume de familie` în Pagina de Profil (`/profil`) (`lib/validations/profile.ts`, `app/actions/auth.ts`, `app/(dashboard)/profil/page.tsx`, `components/profile/ProfileForm.tsx`, `tests/unit/validations.test.ts`)**:
  - Extinsă schema `updateProfileSchema` cu câmpurile obligatorii `first_name` și `last_name` (reutilizând regulile comune `firstNameField` / `lastNameField` cu `min(2).max(50)` și regex Unicode `PERSON_NAME_REGEX`) și adăugat helper-ul pur `splitDisplayName` pentru fallback pe conturile create anterior.
  - Actualizate `getMyFullProfile()` (citește `first_name`/`last_name` din `user_metadata` cu fallback automat `splitDisplayName(profile.display_name)` pentru conturile `individual`) și `updateProfileAction()` (validează server-side cu `updateProfileSchema`, compune automat `display_name` pentru `individual` păstrând denumirea firmei pentru `company`, păstrează izolarea PII în `profile_private` și sincronizează non-blocking `first_name`/`last_name`/`display_name` în Supabase Auth `user_metadata`).
  - Actualizate `app/(dashboard)/profil/page.tsx` și `components/profile/ProfileForm.tsx`: modul View afișează distinct `Prenume` și `Nume de familie` pentru conturile `Personal` (respectiv `Denumire firmă sau atelier` și `Reprezentant` pentru `Business`), iar modul Edit oferă 2 câmpuri distincte obligatorii (`autoComplete="given-name"` / `"family-name"`, `minLength={2}`, `maxLength={50}`) cu **0 emoji-uri**.
  - Extinsă suita `tests/unit/validations.test.ts` cu teste pentru `updateProfileSchema` (`first_name`/`last_name` obligatorii) și `splitDisplayName` (**19 teste PASS** în fișier).
- **`M21.7` — Auto-Completare Automată Denumire Firmă din Registrul Public ANAF pe Baza CUI-ului în `/inregistrare` și `/profil` (`lib/anaf/client.ts`, `lib/types/database.ts`, `app/actions/trust.ts`, `app/actions/auth.ts`, `components/auth/RegisterFormClient.tsx`, `components/profile/ProfileForm.tsx`, `tests/unit/anaf-lookup.test.ts`)**:
  - Creat clientul reutilizabil `lib/anaf/client.ts` (`normalizeRomanianCui`, `validateRomanianCuiChecksum` pe cheia oficială `753217532`, `lookupCompanyInAnaf` către API-ul public ANAF v9 cu timeout `AbortSignal.timeout(6000)`, curățare spații și respingere explicită a firmelor radiate/inactive/dizolvate/în faliment).
  - Extinse tipurile în `lib/types/database.ts` (`AnafCompanyResult.active`, `ProfilePrivate.company_legal_name` / `company_address`) și actualizat `getMyFullProfile()` din `app/actions/auth.ts` pentru a încărca `company_name`, `company_address` și `kyb_verified_at` (cu fallback defensiv dacă coloanele KYB lipsesc).
  - Adăugată Server Action-ul strict read-only `lookupCompanyByCuiAction` în `app/actions/trust.ts` (zero scrieri DB, nu modifică `kyb_verified`, validează local cifra de control înainte de orice apel HTTP extern, rate limiting diferențiat autentificați `20/5min` + anonimi global `40/5min` & per prefix CUI `10/5min`) și refolosit `lookupCompanyInAnaf` în `verifyCompanyAnafAction` (care rămâne strict fail-closed cu `assertAccountActiveForWrite`).
  - Actualizat `components/auth/RegisterFormClient.tsx` (card Business cu câmpul CUI primul, auto-lookup debounce `650ms` + buton `Preia din ANAF`, protecție anti race-condition cu `useRef`, auto-completare editabilă a `Denumire firmă`, 0 emoji-uri).
  - Actualizat `components/profile/ProfileForm.tsx` (state controlat `firstName`/`lastName`/`companyDisplayName`/`editCui` care păstrează intacte `firstName`/`lastName` la trecerea Personal ↔ Business, card Business cu CUI + auto-lookup ANAF `650ms` + buton `Preia din ANAF` + eliminarea duplicării câmpului CUI, 0 emoji-uri).
  - Adăugată suita nouă `tests/unit/anaf-lookup.test.ts` (**9 teste unitare PASS** acoperind normalizarea CUI, cifra de control validă/invalidă și toate cazurile `lookupCompanyInAnaf`: firmă activă, firmă inactivă/radiată, `not_found`, `service_unavailable` și `invalid_checksum` fără apel `fetch`).
- **Validare QA (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: **0 erori TypeScript** (`exit code 0`).
  - `npm.cmd run test`: **113 / 113 teste Vitest PASS** în 10 fișiere (`validations.test.ts` 19, `marketing-promo-and-utm.test.ts` 15, `platform-settings-and-commissions.test.ts` 15, `admin-kpi.test.ts` 12, `booking-dates.test.ts` 12, `anaf-lookup.test.ts` 9, `smart-search.test.ts` 9, `security-hardening.test.ts` 9, `invoicing-and-security.test.ts` 7, `romania-map.test.ts` 6 — `exit code 0`).
  - Audit securitate, accesibilitate & UI: confirmat că `lookupCompanyByCuiAction` este strict read-only (fără scriere DB sau activare `kyb_verified`), validează local cifra de control ANAF înainte de apelul HTTP extern și aplică rate limiting atât pentru utilizatori autentificați, cât și pentru apeluri anonime; confirmat că `verifyCompanyAnafAction` rămâne fail-closed cu `assertAccountActiveForWrite`; validare server-side Zod + autentificare + ban-check + rate-limit + izolare PII (`profiles` vs `profile_private`) active pe `signUpAction` și `updateProfileAction`, **0 chei secrete** în `NEXT_PUBLIC_*`, accesibilitate completă pe tastatură la `KpiInfoTooltip` (`tabIndex`, `role="tooltip"`, `aria-label`) și **0 emoji-uri** în toate fișierele verificate.

---

## [v1.9.0-security-audit-hardening] — 2026-12-08
### Audit Complet de Securitate 360° & Hardening (`Faza 20 — M20.1 – M20.4`: Zero Breșe Critice / Ridicate)
- **`M20.1` — Audit Multi-Agent QA 360° pe 4 Domenii (`renta-qa-tracker` × 4)**:
  - Audit profund read-only realizat în paralel asupra întregii platforme: (1) SQL, Migrații `001`–`012`, RLS, RPC `SECURITY DEFINER`, Trigger-e & Izolare PII; (2) Auth, Middleware, IDOR, Open Redirect, Race Conditions & Rate Limiting; (3) API Routes, Stripe Webhooks, Upload Fișiere, Injecții XML/HTML/CSV & SSRF; (4) Frontend XSS, HTTP Headers, Secrete, RSC PII Leaks, Rute Diagnostice & `npm audit`.
- **`M20.2` — Migrația SQL Idempotentă de Hardening (`supabase/migrations/013_security_hardening.sql`)** (`renta-backend`):
  - **Anti-escaladare `profiles` / `profile_private` (`[CRIT-01]`) & Fix `recalculate_ratings()` (`[MED-07]`)**: eliminată politica `profiles_delete_own`; extinse trigger-ele `protect_profile_private_columns()` și `protect_public_profile_badges()` la `BEFORE INSERT OR UPDATE` (forțare `role='user'`, `is_banned=FALSE`, badge-uri/rating-uri curate la `INSERT`, reset automat `phone_verified`/`kyb_verified` la schimbarea `phone`/`company_cui`/`company_name`/`company_address`); fixat `recalculate_ratings()` cu flag dedicat `renta.trusted_rating_recalc = 'on'` și recalculare `NEW` + `OLD`.
  - **Integritate `bookings` la `INSERT` (`[CRIT-05]`)**: trigger `trg_bookings_insert_integrity` (`BEFORE INSERT`) care forțează `status='pending'`, validează `listings.status='available'`, `owner_id`, `renter_id <> owner_id`, datele (`>= CURRENT_DATE`, `1..365` zile), `platform_settings` (`maintenance_mode` / `block_new_bookings`), și recalculează integral în SQL `total_days`, `commission_rate_pct`, `discount_ron` (din `promo_codes`), `total_price_ron` și `platform_fee_ron`.
  - **Integritate Financiară `payments` & `payout_accounts` (`[CRIT-02]`, `[HIGH-02]`)**: trigger `trg_payments_integrity` (forțare sume exacte din DB la `INSERT`, blocare falsificare plăți `'stripe'` fără `service_role`, imutabilitate coloane financiare la `UPDATE`, blocare ieșire din `released`/`refunded`/`disputed`); trigger `trg_payout_accounts_integrity` (blochează auto-deblocarea conturilor `restricted` și activarea falsă Stripe Connect din client).
  - **Hardening OTP, KYB, Notificări, Facturi, Dispute, Recenzii, Anunțuri, Probe Foto, Storage & Promo (`[CRIT-03/04]`, `[HIGH-01/03..06]`, `[MED-02/03/04/06]`, `[LOW-01..06]`)**: eliminate `phone_otp_codes_select_own`/`update_own` + lock `FOR UPDATE` în `complete_phone_otp_verification`; `REVOKE ALL FROM PUBLIC` pe toate funcțiile `SECURITY DEFINER`; restricționat `create_system_notification` (blocare `type='system'` și verificare participare `booking_id` + URL intern strict); restricționat `invoices_select_owner_or_admin` + `trg_invoices_insert_integrity`; `trg_disputes_insert_integrity` (`status='open'`); `reviews_insert_completed_booking_participant` verifică explicit `listing_id` + `target_user_id` + `trg_reviews_protect_immutable`; ban-check pe `listings`/`listing_images`/Storage + blocare `archived -> available` și protecție `rating_avg`/`rating_count`/`catalog_code`; eliminat `storage_handover_proofs_delete_own` + allowlist MIME strict pe toate 3 bucket-urile Storage; restricționat `promo_codes` la admin + RPC exact `validate_promo_code_exact`; blocat oracolul cross-user din `is_user_currently_banned(UUID)`; separate politicile `anon` vs `authenticated` pe `platform_categories`/`platform_cities` și `*_admin`; întărit `anonymize_my_account_gdpr()` și propagat `renta.trusted_admin_override = 'on'` în RPC-urile admin.
- **`M20.3` — Hardening Backend, API, Upload-uri, Middleware, CSP, CSV & UI (`lib/security/{url,file-validation,rate-limit}.ts`, `lib/notifications/dispatch.ts`, `lib/utils/csv.ts`, `next.config.ts`, `.gitignore`, `middleware.ts`, `lib/supabase/middleware.ts`, `app/auth/callback/route.ts`, `app/api/{webhooks/stripe,health}/route.ts`, `app/actions/*`, `components/*`, `scripts/seed-virtual-data.mjs`)** (`renta-backend` + `renta-frontend`):
  - **Eliminat Open Email Relay**: mutat `dispatchNotification` din `"use server"` (`app/actions/notifications.ts`) în modulul intern server-only `lib/notifications/dispatch.ts` cu sanitizare `actionUrl`.
  - **Validare server-side Magic Bytes la toate upload-urile** (`lib/security/file-validation.ts`): verifică octeții binari reali JPEG/PNG/WebP (respinge SVG/HTML/MIME spoofing) și generează nume `randomUUID()` în `auth.ts` (`avatars`), `listings.ts` (`listing-images`) și `trust.ts` (`handover-proofs`, max 20/rezervare), plus validare strictă HTTPS + allowlist host pe `externalImageUrl`.
  - **Anti Open-Redirect & URL Safety (`lib/security/url.ts`)**: securizate `app/auth/callback/route.ts`, `signInAction`, `lib/supabase/middleware.ts` (protejează `/admin`, `/notificari` și rutele private `/profil*`, lăsând public `/profil/[uuid]`; exclude `/api/webhooks` și `/api/health` din `middleware.ts`), `GlobalPlatformBanner.tsx`, `NotificationBell.tsx`, `NotificationsPageClient.tsx`, `BookingCard.tsx`, `PayoutOnboardingPanel.tsx`, `admin.ts`, `marketing.ts`, `lib/marketing/promo.ts` și `lib/email/resend.ts` (email strict + anti-CRLF).
  - **Stripe Webhook & Plăți (`app/api/webhooks/stripe/route.ts`, `app/actions/payments.ts`)**: fail-closed `HTTP 500` fără `service_role`, verificare `{ error }` pe fiecare update cu rollback idempotență pe `stripe_webhook_events`, verificare `payment_status === "paid"`, `currency === "ron"`, `amount_total`, `session.id`, protecție anti-regresie stări finale, handlere `charge.refunded`/`charge.dispute.created`/`payment_intent.payment_failed`; blocare auto-deblocare payout `restricted` și suprascriere plăți `disputed`; optimistic locking la `releaseEscrowAndDepositAction`.
  - **OTP, KYB, Ban Enforcement, GDPR & Facturi (`trust.ts`, `legal.ts`, `bookings.ts`, `listings.ts`, `auth.ts`, `admin.ts`, `marketing.ts`)**: eliminat `devOtpCode` în producție + HMAC-SHA256; eliminat fail-open ANAF `checksum_fallback` + respingere firme radiate/inactive; adăugat `assertAccountActiveForWrite` și `isActiveAdminUser` (cu ban-check) pe toate mutațiile; eliminat `admin_notes`/`banned_by`/`role` din exportul GDPR (`exportMyGdprDataAction`); restricționat facturile de comision strict la `owner_id` (fără scurgere `client_cui` către chiriaș); verificare suprapuneri rezervări via RPC `get_listing_unavailable_ranges`, respingere date trecute/invalide (`2026-02-31`) și durate > 365 zile; verificare strictă UUID pe favorite + rate limiting per-key window în `rate-limit.ts`; strip caractere control XML 1.0 în `lib/invoicing/provider.ts`.
  - **HTTP Headers, CSP, CSV & Rute Diagnostice (`next.config.ts`, `lib/utils/csv.ts`, `.gitignore`, `app/status-db/page.tsx`, `app/(dashboard)/admin/page.tsx`, `app/api/health/route.ts`, `scripts/seed-virtual-data.mjs`)**: adăugat header `Content-Security-Policy` + `poweredByHeader: false` + hostname exact Supabase în `remotePatterns`; sanitizare anti **CSV Formula Injection** (CWE-1236) pe toate exporturile admin; blocat `/status-db`, ascuns SQL hint în `/admin` (403) și minimizat `/api/health` în producție; adăugat `rel="noopener noreferrer"` pe toate link-urile `target="_blank"`; eliminate credențialele demo hardcodate din `scripts/seed-virtual-data.mjs`; extins `.gitignore` la `.env*` (`!.env.example`).
  - **Offline UX Auth (`app/actions/auth.ts`, `app/(auth)/login/page.tsx`, `components/auth/RegisterFormClient.tsx`)**: tratare prietenoasă a erorilor de rețea/offline (`fetch failed`) și verificare `navigator.onLine`.
- **`M20.4` — Suite Teste Unitare de Securitate & Verificare QA (`tests/unit/security-hardening.test.ts`)** (`renta-qa-tracker`):
  - Adăugată suita `tests/unit/security-hardening.test.ts` (**9 teste noi** acoperind Open Redirect, Magic Bytes vs SVG spoofing, CSV Formula Injection, Rate Limiter, calendar rollover `2026-02-31` & 365-day cap, XML 1.0 control chars și UTM same-origin).
  - `npx.cmd tsc --noEmit`: **0 erori TypeScript** (`exit code 0`).
  - `npm.cmd run test`: **90 / 90 teste Vitest PASS** în 8 fișiere (`exit code 0`).

---

## [v1.8.1-romania-interactive-cities-map] — 2026-12-07
### Adăugat & Validat (Faza 19 — `M19.5`: Hartă Interactivă a României cu 41 Contururi Reale de Județe & Catalog 246 Localități în `/admin`)
- **`M19.5` — Hartă SVG Interactivă a României cu Contururi Reale de Județe, Catalog Complet 246 Localități & Simplificare Tab Taxonomie (`lib/constants/romania-map.ts`, `lib/constants/romania-counties-paths.ts`, `components/admin/RomaniaCitiesMap.tsx`, `components/admin/AdminDashboardClient.tsx`, `tests/unit/romania-map.test.ts`)** (`renta-frontend` + `renta-qa-tracker`):
  - Create modulele geografice pure `lib/constants/romania-map.ts` și `lib/constants/romania-counties-paths.ts` (zero dependențe sau API-uri externe la runtime):
    - Contururile administrative reale, fluide și organice ale tuturor celor **41 de județe ale României** (inclusiv zona metropolitană București–Ilfov), proiectate cu corecție de aspect `cos(46°)` în `viewBox="0 0 800 560"` (simplificare Douglas-Peucker `0.65px` pentru aliniere sub-pixel și orientare unitară clockwise pentru `fillRule="nonzero"`), împreună cu toate cele **41 de reședințe de județ** și offset-uri calibrate pentru etichete.
    - Proiecție deterministă `projectRomaniaPoint`, `getRomaniaOutlineSvgPath`, lookup O(1) `getRomaniaCountyRegions` și helper-ul `normalizeCityKey` (insensibil la diacritice `ă/â/î/ș/ş/ț/ţ`, majuscule, spații multiple și cratime).
    - Catalog complet unificat `ALL_ROMANIA_CITIES` cu **246 de localități unice ale României** (41 reședințe de județ + 205 municipii, orașe și stațiuni precum Sinaia, Turda, Mediaș, Mamaia, Predeal, Poiana Brașov, Sighișoara, Băile Herculane, Vatra Dornei, Voluntari, Otopeni etc., deduplicate determinist prin `normalizeCityKey`).
  - Creată componenta client `components/admin/RomaniaCitiesMap.tsx`:
    - Hartă SVG full-width cu cele **41 de județe reale** care se colorează în verdele **emerald RentA** (`#D4F1E8` / `#BBE9DC` cu contur `#109E82` randat deasupra vecinilor inactivi) când reședința sau localități din acel județ sunt active pe platformă, umbră exterioară unitară a țării, graticulă cartografică discretă, ordonare painter's algorithm pentru pin-uri (inactiv → activ → rezultat căutare → selectat → hover) și etichete lizibile cu halo alb.
    - Bară de căutare în **toate cele 246 de localități ale României** (și după județ) cu pill-uri interactive, opțiune de **adăugare localitate custom** (când termenul căutat nu există încă în catalog/DB), bandă dedicată **„Alte localități active”** pentru gestionarea 1-click a localităților non-reședință, contor live `X / 41 reședințe active` (+ alte localități), card info dedicat cu numărul real de anunțuri per oraș și buton rapid `Activează` / `Ascunde` (desktop & mobil/touch).
    - Accesibilitate completă pe tastatură (`role="button"`, `tabIndex={0}`, `aria-label`, `aria-pressed`, `aria-busy`, `Enter`/`Space`) și degradare grațioasă în mod previzualizare când `migration010Missing === true`.
  - Integrat `RomaniaCitiesMap` full-width în tab-ul **`Categorii & Orașe`** (`taxonomy`) din `components/admin/AdminDashboardClient.tsx`: **eliminată coloana redundantă `Orașe Disponibile`** (întreaga administrare a orașelor se face direct din hartă, bara de căutare a celor 246 localități și banda „Alte localități active”) și **extinsă secțiunea `Categorii Platformă` full-width**, cu agregare live `listingsByCity` și handler-ul `handleMapToggleCity` -> `adminSaveCityAction` (activare/adăugare sau ascundere 1-click cu actualizare instantă a stării locale și `router.refresh()`).
  - Adăugată suita de teste unitare `tests/unit/romania-map.test.ts` (**6 teste Vitest noi**): verifică exact 41 reședințe unice și orașele majore (`ROMANIA_COUNTY_SEATS`), validitatea conturului SVG (`getRomaniaOutlineSvgPath` `M ... Z` în `0..800 × 0..560`) și direcțiile proiecției (`projectRomaniaPoint`), exact 41 județe reale valide cu `>= 10` vârfuri organice fiecare în interiorul `viewBox` (`getRomaniaCountyRegions`), catalogul `ALL_ROMANIA_CITIES` (`>= 200` localități unice — 246 total, 0 duplicate, exact 41 `isCountySeat: true` și prezența `Sinaia`, `Turda`, `Mediaș`, `Mamaia`) și `normalizeCityKey` (`Târgu Mureș` === `targu mures`, `București` === `bucuresti`, `Cluj-Napoca` === `cluj napoca`).
  - **Raport QA & Securitate (`renta-qa-tracker`)**:
    - `npx.cmd tsc --noEmit`: **0 erori TypeScript** (`exit code 0`).
    - `npm.cmd run test`: **81 / 81 teste Vitest PASS** în 7 fișiere (`romania-map.test.ts` 6, `invoicing-and-security.test.ts` 7, `smart-search.test.ts` 9, `booking-dates.test.ts` 12, `marketing-promo-and-utm.test.ts` 15, `platform-settings-and-commissions.test.ts` 15, `validations.test.ts` 17 — `exit code 0`).
    - Audit UI, Accesibilitate & Securitate: confirmate **0 emoji-uri** (exclusiv `lucide-react`), suport complet tastatură pe toate cele 41 de zone/pin-uri SVG, degradare grațioasă completă la `migration010Missing === true`, **0 apeluri/API-uri sau chei externe** (`0` expuneri `NEXT_PUBLIC_*`) și protecție server-side integrală prin `adminSaveCityAction` (`requireAdminSession()` + RLS/RPC din Migrația 010).

---

## [v1.8.0-admin-marketing-hub] — 2026-12-05
### Adăugat & Validat (Faza 19 — `M19.1` – `M19.4`: Marketing & Growth Hub, Cupoane Promoționale, Campanii Broadcast & GDPR Opt-In)
- **`M19.1` — Fundație Bază de Date, RLS & Funcții Pure Marketing (`supabase/migrations/012_marketing_hub.sql`, `lib/marketing/promo.ts`, `lib/types/database.ts`)** (`renta-architect` + `renta-backend`):
  - Creată Migrația SQL idempotentă `012_marketing_hub.sql`:
    - Extins `public.profile_private` cu preferința GDPR `marketing_opt_in` (implicit `TRUE`) și `marketing_opt_in_updated_at`; actualizat trigger-ul `protect_profile_private_columns()` pentru a permite utilizatorului propriu modificarea liberă a `marketing_opt_in` (cu audit timestamp automat `NOW()`), păstrând blocarea strictă pe `role`, `phone_verified`, `is_banned`, `banned_*` și `admin_notes`.
    - Extins `public.bookings` cu coloanele financiare `promo_code` și `discount_ron` (`CHECK >= 0`), protejate la imutabilitate post-creare în trigger-ul `enforce_booking_state_and_immutability()`.
    - Create tabelele `public.promo_codes` (RLS: select coduri active pentru `authenticated` / toate pentru admin; scriere exclusiv admin) și `public.marketing_campaigns` (RLS exclusiv admin).
    - Create **5 funcții RPC `SECURITY DEFINER`** (`REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated`, `SET search_path = public`): `admin_upsert_promo_code`, `admin_delete_promo_code` (hard-delete la `uses_count = 0`, soft-disable contabil altfel), `increment_promo_code_usage` (UPDATE atomic condiționat cu row-level lock anti race-condition), `admin_log_marketing_campaign` și `admin_broadcast_in_app_notifications` (batch set-based SQL `INSERT ... SELECT DISTINCT ... INNER JOIN public.profiles`), toate cele 4 RPC-uri admin verificând `is_current_user_admin()` și scriind dovezi imutabile în `public.admin_audit_logs`.
  - Creat modulul pur `lib/marketing/promo.ts`: `normalizePromoCode`, `evaluatePromoCode`, `buildMarketingUtmUrl` și `MARKETING_TEMPLATES` (4 șabloane de campanii în limba română, 0 emoji-uri) + tipurile aferente în `lib/types/database.ts`.
- **`M19.2` — Server Actions Marketing & Integrare Promoțională la Rezervare (`app/actions/marketing.ts`, `app/actions/bookings.ts`)** (`renta-backend`):
  - Creat modulul `app/actions/marketing.ts` cu 8 Server Actions securizate (`getAdminMarketingDataAction`, `adminSavePromoCodeAction`, `adminTogglePromoCodeAction`, `adminDeletePromoCodeAction`, `adminSendMarketingCampaignAction`, `validatePromoCodeForBookingAction`, `getMyMarketingOptInAction`, `updateMyMarketingOptInAction`): verificare dublă `requireAdminSession()` pe acțiunile administrative, excluderea automată a conturilor suspendate activ, respectarea preferinței GDPR `marketing_opt_in`, livrare Email Mod Dual (Resend Live în loturi de câte 5 în paralel vs. Sandbox simulat) și degradare grațioasă (`migration012Missing: true`) când Migrația 012 lipsește.
  - Integrat codul promoțional în `createBookingAction` (`app/actions/bookings.ts`): re-validare strictă server-side cu `evaluatePromoCode`, aplicarea reducerii înainte de calculul comisionului dinamic, fallback grațios în cascadă dacă Migrația 012/011 nu sunt aplicate și incrementare atomică prin `increment_promo_code_usage`.
- **`M19.3` — Tab #9 Marketing & Growth Hub în `/admin`, Cod Promoțional la Checkout & Toggle GDPR în `/profil` (`components/admin/AdminMarketingTab.tsx`, `components/admin/AdminDashboardClient.tsx`, `app/(dashboard)/admin/page.tsx`, `components/bookings/BookingWidget.tsx`, `components/profile/GdprPrivacyPanel.tsx`, `app/(dashboard)/profil/page.tsx`)** (`renta-frontend`):
  - Creat Tab-ul #9 **`Marketing`** (`AdminMarketingTab.tsx`) în panoul `/admin`: 4 carduri KPI (*Audiență totală*, *Abonați Marketing Opt-In*, *Campanii trimise*, *Cupoane active*), compozitor campanii broadcast cu 4 șabloane 1-click, segmentare dinamică (*Toți*, *Personal*, *Business*, *Proprietari activi*, *După oraș*), bifă GDPR `marketing_opt_in`, contor live destinatari, previzualizare Email HTML, export CSV audiență cu BOM UTF-8, confirmare inline la trimitere, CRUD complet cupoane promoționale, generator live link-uri UTM cu copiere 1-click, shortcut către Announcement Bar Global și tabel istoric ultimele 50 campanii, plus banner fallback grațios când `migration012Missing = true`.
  - Integrat inputul opțional de cod promoțional în `BookingWidget.tsx` (validare live prin `validatePromoCodeForBookingAction`, afișare reducere și sumă finală recalibrate dinamic) și comutatorul GDPR *Comunicări promoționale* (`marketing_opt_in`) în `GdprPrivacyPanel.tsx` pe `/profil`.
- **`M19.4` — Testare Automată Vitest, Audit Securitate/GDPR/RLS și Sincronizare Documentație (`tests/unit/marketing-promo-and-utm.test.ts`, `ARCHITECTURE_SPEC.md`, `CHANGELOG.md`, `PROGRESS_TRACKER.md`)** (`renta-qa-tracker`):
  - Adăugată suita nouă `tests/unit/marketing-promo-and-utm.test.ts` (**15 teste Vitest noi**): `normalizePromoCode` (trim, uppercase, filtrare `[A-Z0-9_-]`, lungime, edge cases), `evaluatePromoCode` (reducere procentuală `15%` din `200 RON` -> `30`/`170 RON`, reducere fixă `50 RON` -> `50`/`150 RON` + clamp `>= 0` când cuponul depășește valoarea, cod inactiv, cod expirat, limită utilizări atinsă, sub `min_order_ron`, categorie incompatibilă vs potrivită case-insensitive, sume/valori invalide), `buildMarketingUtmUrl` (bază implicită `https://renta.ro` + `baseUrl` custom `https://www.rent-a.ro`, păstrare query params existenți `/catalog?category=foto-video`, `utm_source`/`utm_medium`/`utm_campaign`/`utm_content` opțional) și `MARKETING_TEMPLATES` (4 șabloane valide cu toate câmpurile nevide și **0 emoji-uri**).
  - **Raport QA, Securitate & GDPR (`renta-qa-tracker`)**:
    - `npx.cmd tsc --noEmit`: **0 erori TypeScript** (`exit code 0`).
    - `npm.cmd run test`: **75 / 75 teste Vitest PASS** în 6 fișiere (`invoicing-and-security.test.ts` 7, `smart-search.test.ts` 9, `booking-dates.test.ts` 12, `marketing-promo-and-utm.test.ts` 15, `platform-settings-and-commissions.test.ts` 15, `validations.test.ts` 17 — `exit code 0`).
    - Audit SQL, GDPR & RLS (`012_marketing_hub.sql`): confirmat că `protect_profile_private_columns()` permite modificarea `marketing_opt_in` de către utilizator (cu timestamp automat), păstrând blocarea strictă pe `role`, `phone_verified`, `is_banned`, `banned_*` și `admin_notes`; toate cele 4 RPC-uri admin verifică `is_current_user_admin()` și scriu în `admin_audit_logs`; `increment_promo_code_usage` execută `UPDATE` atomic condiționat; `promo_code` și `discount_ron` sunt imutabile după crearea rezervării în `enforce_booking_state_and_immutability()`.
    - Audit UI & Variabile de Mediu (`app/actions/marketing.ts`, `AdminMarketingTab.tsx`, `BookingWidget.tsx`, `GdprPrivacyPanel.tsx`): confirmate **0 emoji-uri** (exclusiv `lucide-react`), **0 chei secrete** expuse în `NEXT_PUBLIC_*` (`SUPABASE_SERVICE_ROLE_KEY` strict server-side cu degradare silențioasă), degradare grațioasă completă la `migration012Missing = true` și respectare implicită a preferinței GDPR `marketing_opt_in` la campanii.

---

## [v1.7.0-super-admin-full-control] — 2026-12-05
### Adăugat & Întărit (Faza 18 — `M18.1` – `M18.6`: Super-Admin Full Platform Control & Governance)
- **`M18.1` — Fundație Bază de Date, RLS & Configurație Globală (`supabase/migrations/011_admin_full_control.sql`, `lib/types/database.ts`, `lib/platform/settings.ts`, `lib/taxonomy/server.ts`, `lib/constants/categories.ts`)** (`renta-backend` + `renta-architect`):
  - Creată Migrația SQL idempotentă `011_admin_full_control.sql`:
    - Tabelul singleton `public.platform_settings` (`id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE)`) pentru comision implicit global (`0..50%`), limite globale (`max_images_per_listing`, `max_deposit_ron`), mod mentenanță, blocare rezervări/înregistrări noi, Announcement Bar global (`info`/`promo`/`warning`) și date fiscale SRL emitent (`issuer_name`, `issuer_cui`, `issuer_address`, `issuer_vat_rate`).
    - Extinderi coloane cu constrângeri `CHECK`: `platform_categories.commission_rate_pct`, `bookings.commission_rate_pct` (protejat în `enforce_booking_state_and_immutability`), `profile_private.{is_banned, banned_reason, banned_at, banned_until, banned_by, admin_notes}`, `listings.{is_featured, featured_until}`, `disputes.{resolved_amount_ron, resolution_notes, resolved_by, resolved_at}` + status `'resolved_partial'`, `payments.captured_deposit_ron`.
    - Trigger-e de securitate: `protect_profile_private_columns()` (protejează `role`, `phone_verified`, `is_banned`, `banned_*`, `admin_notes`) și `protect_listing_admin_columns()` (protejează `is_featured` / `featured_until` la `INSERT`/`UPDATE`).
    - Funcția `public.is_user_currently_banned()`, hardening pe `public.is_current_user_admin()` (admin suspendat își pierde privilegiile), enforcement ban în politicile RLS `INSERT` (`listings`, `bookings`, `payments`, `reviews`, `listing_reports`) și acces Admin extins pe `listings`, `listing_images`, `storage.objects` (`listing-images` & `handover-proofs`), `payout_accounts` și `handover_proofs`.
    - **13 funcții RPC `SECURITY DEFINER`** (`REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated`, `SET search_path = public`), fiecare cu verificare `is_current_user_admin()` și jurnalizare obligatorie în `public.admin_audit_logs`: `admin_update_platform_settings`, `admin_upsert_category`, `admin_set_user_role`, `admin_set_user_ban`, `admin_update_user_profile`, `admin_manage_payout_account`, `admin_update_listing`, `admin_set_listing_featured`, `admin_moderate_listing`, `admin_delete_listing`, `admin_force_booking_status`, `admin_resolve_dispute`, `admin_update_invoice_efactura`.
  - Creat serviciul `lib/platform/settings.ts` cu funcții pure (`resolveEffectiveCommissionRate`, `computeBookingFinancials`, `isBanCurrentlyActive`, `formatBanMessage`, `buildDefaultPlatformSettings`) și servicii server-side cu *Circuit Breaker* (`getPlatformSettings`, `getEffectiveCommissionRateForCategory`, `getUserBanStatus`, `assertAccountActiveForWrite`).
- **`M18.2` — Enforcement Backend, Comisioane Dinamice pe Categorii & Server Actions Super-Admin (`app/actions/admin.ts`, `app/actions/auth.ts`, `app/actions/bookings.ts`, `app/actions/listings.ts`, `app/actions/payments.ts`, `app/actions/reviews.ts`, `app/actions/trust.ts`, `app/actions/legal.ts`, `lib/invoicing/provider.ts`, `lib/validations/listings.ts`)** (`renta-backend`):
  - Conectată garda `assertAccountActiveForWrite` în toate fluxurile de scriere (publicare/editare anunțuri, rezervări, plăți, recenzii, raportări, dispute) și gărzi operaționale `maintenance_mode`, `block_new_bookings`, `allow_new_registrations` în `auth.ts` / `bookings.ts` / `listings.ts`.
  - Eliminat comisionul hardcodat 10%: rezervările și plățile folosesc rata efectivă dinamică (`getEffectiveCommissionRateForCategory` + `computeBookingFinancials`), salvată ca snapshot imutabil în `bookings.commission_rate_pct`.
  - Actualizate `getIssuerConfig(overrides?)` și `generateEFacturaXmlPreview(invoice, issuerOverrides?)` din `lib/invoicing/provider.ts` pentru a injecta dinamic adresa sediului social, denumirea, CUI-ul și cota TVA din `platform_settings` cu XML escaping strict (eliminând placeholder-ul hardcodat `"Sediu Social Operator Marketplace"`).
  - Adăugate în `app/actions/admin.ts` toate Server Actions Super-Admin protejate de `requireAdminSession()` (`adminUpdatePlatformSettingsAction`, `adminSetUserBanAction`, `adminUpdateUserProfileAction`, `adminManagePayoutAccountAction`, `adminUpdateListingAction`, `adminSetListingFeaturedAction`, `adminBulkModerateListingsAction`, `adminDeleteListingAction`, `adminUpdateInvoiceEFacturaAction`) cu fallback grațios pentru signaturile vechi dacă Migrația 011 lipsește.
- **`M18.3` — Banner Global de Platformă, Guard Înregistrări, Promovare Anunțuri (`Featured`) & Tab #8 Setări Globale (`components/layout/GlobalPlatformBanner.tsx`, `app/layout.tsx`, `app/(auth)/inregistrare/page.tsx`, `components/admin/AdminSettingsTab.tsx`, `components/catalog/ObjectCard.tsx`, `app/obiect/[id]/page.tsx`, `components/bookings/BookingWidget.tsx`, `components/listings/ListingForm.tsx`, `app/(dashboard)/profil/facturi/[id]/page.tsx`, `components/payments/InvoicePrintClient.tsx`)** (`renta-frontend`):
  - Creată componenta Server `GlobalPlatformBanner.tsx` (0 KB JS client, `print:hidden`, 0 emoji-uri) montată în `app/layout.tsx` pentru afișarea bannerelor de cont suspendat, mod mentenanță și Announcement Bar global (`info`/`promo`/`warning`) cu validare sigură URL.
  - Creat Tab-ul #8 `AdminSettingsTab.tsx` (grid 2×2: *Comisioane & Limite*, *Control Operațional & Acces*, *Announcement Bar Global* cu previzualizare live, *Date Fiscale Emitent SRL*), cu banner de previzualizare grațioasă când `migration011Missing = true`.
  - Afișate badge-urile `Promovat` pe anunțurile `is_featured` în catalog, limitele dinamice (`max_images_per_listing`, `max_deposit_ron`) în `ListingForm.tsx`, comisionul efectiv în `BookingWidget.tsx` și adresa emitentului SRL dinamică în pagina de factură `/profil/facturi/[id]`.
- **`M18.4` — Extindere Panou `/admin`: Suspendare Utilizatori, Editare & Promovare Anunțuri, Moderare Bulk, Dispute Parțiale & Control e-Factura (`components/admin/AdminDashboardClient.tsx`, `components/admin/AdminSettingsTab.tsx`, `components/admin/AdminUserBanPanel.tsx`, `components/admin/AdminListingEditModal.tsx`, `components/bookings/DisputeFormClient.tsx`, `app/(dashboard)/rezervarile-mele/[id]/proces-verbal/page.tsx`)** (`renta-frontend`):
  - Create componentele modulare `AdminUserBanPanel.tsx` (suspendare permanentă / 7 zile / 30 zile / dată custom + pauzare automată anunțuri active + ridicare suspendare) și `AdminListingEditModal.tsx` (editare completă metadate + toggle `Promovat` cu dată de expirare + link editare poze).
  - Extins `AdminDashboardClient.tsx` cu Tab #8 *Setări Globale*, acțiuni bulk pe anunțuri, ștergere/arhivare sigură anunțuri, câmp de comision personalizat per categorie, soluționare dispute cu **captură parțială din garanție** (`resolved_partial`) + inspectare dovezi foto, rambursare forțată pe rezervări și actualizare status RO e-Factura pe facturi.
  - Adăugat în `AdminSettingsTab.tsx` (cardul *Comisioane & Limite* din *Setări Platformă*) editorul direct de comisioane personalizate pe fiecare categorie (`%`, interval `0..50%`) cu salvare batch prin `adminSaveCategoryAction` și buton de reset per categorie la comisionul implicit global.
- **`M18.5` — Upgrade Inspector 360° Utilizator (`/admin/utilizatori/[id]`) la Consolă Interactivă Super-Admin (`app/(dashboard)/admin/utilizatori/[id]/page.tsx`, `components/admin/AdminUserDetailClient.tsx`)** (`renta-frontend` + `renta-backend`):
  - Transformat `/admin/utilizatori/[id]` într-o consolă completă interactivă: editare profil/verificări manuale (`phone_verified`, `kyb_verified`) + note interne private `admin_notes`, suspendare/deblocare integrată (`AdminUserBanPanel`), schimbare rol cu protecție anti-self-demote, trimitere notificare directă, administrare cont bancar/payout (`activate`/`restrict`/`reset` cu confirmare inline), tabele 360° pentru anunțuri, rezervări cu rate reale de comision, plăți, dispute, recenzii primite & scrise, facturi și audit log, plus fallback grațios când `migration011Missing = true`.
- **`M18.6` — Testare Automată Vitest, Audit Securitate & RLS și Sincronizare Documentație (`tests/unit/platform-settings-and-commissions.test.ts`, `ARCHITECTURE_SPEC.md`, `CHANGELOG.md`, `PROGRESS_TRACKER.md`)** (`renta-qa-tracker`):
  - Adăugată suita nouă `tests/unit/platform-settings-and-commissions.test.ts` (**15 teste Vitest noi**): `resolveEffectiveCommissionRate` (rate personalizate `12%`/`0%`/`15.5%`, fallback `null`, clamp `0..50`, valori `NaN`/`Infinity`), `computeBookingFinancials` (`250 RON @ 12%`, `100 RON @ 0%`, `99.99 RON @ 15%`, identitate contabilă & edge cases), `isBanCurrentlyActive` (ne-banat, permanent, temporar activ vs expirat, fail-closed string invalid), `formatBanMessage` (mesaje curate în română) și `getIssuerConfig(overrides)` + `generateEFacturaXmlPreview(invoice, { issuerAddress })` (adresă dinamică, fără placeholder hardcodat `"Sediu Social Operator Marketplace"`, XML escaping strict).
  - **Raport QA & Securitate (`renta-qa-tracker`)**:
    - `npx.cmd tsc --noEmit`: **0 erori TypeScript** (`exit code 0`).
    - `npm.cmd run test`: **60 / 60 teste Vitest PASS** în 5 fișiere (`smart-search.test.ts` 9, `booking-dates.test.ts` 12, `invoicing-and-security.test.ts` 7, `validations.test.ts` 17, `platform-settings-and-commissions.test.ts` 15 — `exit code 0`).
    - Audit SQL & RLS (`011_admin_full_control.sql`): confirmate toate cele **13 RPC-uri `SECURITY DEFINER`** cu verificare `is_current_user_admin()` și jurnalizare în `admin_audit_logs`, protecțiile anti-self-demote, ultimul Super-Admin activ, anti-self-ban, anti-ban admin, garda financiară la reset payout, trigger-ele `protect_profile_private_columns()` & `protect_listing_admin_columns()`, enforcement ban în politicile RLS `INSERT` și accesul Admin extins pe `listings`, `listing_images`, `payout_accounts`, `handover_proofs` și Storage.
    - Audit UI & Variabile de Mediu: confirmate **0 emoji-uri** (exclusiv `lucide-react`) în `AdminSettingsTab.tsx`, `AdminUserBanPanel.tsx`, `AdminListingEditModal.tsx`, `AdminUserDetailClient.tsx`, `AdminDashboardClient.tsx` și `GlobalPlatformBanner.tsx`, fallback grațios `migration011Missing` și **0 chei secrete** expuse în `NEXT_PUBLIC_*`.

---

## [v1.6.3-payments-minimalist-redesign] — 2026-12-04
### Adăugat & Rafinat (Faza 17 — `M17.12` – `M17.14`: Redesign Minimalist `/profil/plati`, Editare & Eliminare Cont Bancar + Redesign Factură Fiscală `/profil/facturi/[id]`)
- **Redesign Minimalist Pagină Factură Fiscală A4 (`M17.14` — `app/(dashboard)/profil/facturi/[id]/page.tsx`, `components/payments/InvoicePrintClient.tsx`)** (`renta-frontend`):
  - Redesenată pagina `/profil/facturi/[id]` cu antet compact ascuns la imprimare (`print:hidden`: breadcrumb discret `Profil > Plăți și încasări > Factură`, titlu cu numărul facturii și butoane pill `Descarcă XML` + `Printează / PDF`) și spațiere `pb-24 md:pb-12 print:p-0 print:pb-0 print:max-w-none` (compatibilă cu `MobileBottomNav` și print A4).
  - Păstrate 100% intacte toate datele fiscale legale obligatorii (Seria & Nr., Data emiterii, Monedă, Furnizor + CUI + Sediu, Beneficiar + CUI/CIF + Adresă, Bază impozabilă, Cotă TVA, Valoare TVA, Total, mențiune art. 319 alin. (29) din Legea nr. 227/2015), funcționalitățile de Print/PDF (`window.print()`) și descărcare XML RO e-Factura, precum și autentificarea/autorizarea server-side (`force-dynamic`, `isSupabaseConfigured()`, `supabase.auth.getUser()`, `getInvoiceByIdAction`, `generateEFacturaXmlPreview`).
  - Optimizat layout-ul pentru mobil (card compact `<dl>` ascuns pe `>= sm` și la print) și desktop/print A4 (tabel fiscal complet `hidden sm:block print:block` cu `whitespace-nowrap tabular-nums` pe toate coloanele de sume și în blocul Totaluri), exclusiv iconițe `lucide-react` (**0 emoji-uri**, **0 jargon tehnic user-facing**).
- **Editare & Eliminare Cont Bancar de Încasări (`M17.13` — `app/actions/payments.ts`, `components/payments/PayoutOnboardingPanel.tsx`)** (`renta-backend` + `renta-frontend`):
  - Adăugate în `app/actions/payments.ts` cele două Server Actions securizate:
    - `updatePayoutAccountAction(ibanInput?)`: verifică sesiunea server-side (`supabase.auth.getUser()`) și operează strict pe `user_id = user.id`; în modul live generează link securizat de administrare (`stripe.accounts.createLoginLink`, cu fallback `account_onboarding`), iar în modul standard validează IBAN-ul (min. 4 caractere alfanumerice), salvează ultimele 4 caractere (`iban_last4`) și revalidează `/profil/plati` și `/profil`.
    - `removePayoutAccountAction()`: verifică sesiunea server-side și blochează eliminarea dacă proprietarul are plăți în curs (`payment_status` în `["paid", "authorized"]` pentru `owner_id = user.id`), altfel resetează contul bancar (`onboarding_status = 'not_started'`, `iban_last4 = null`, `payouts_enabled = false`, `charges_enabled = false`, `details_submitted = false`) strict pe `user_id = user.id`.
  - Extins & rafinat `components/payments/PayoutOnboardingPanel.tsx`: buton `Modifică` pentru conturile active, antet *Cont bancar* cu subtitlu full-width, formular inline de actualizare IBAN (`Salvează` / `Anulează`, input IBAN `text-sm placeholder:text-xs` + `autoComplete="off"`), integrare portal securizat live, flux de eliminare cont bancar cu confirmare inline în 2 pași (`Elimină contul bancar` → `Confirmă eliminarea` / `Renunță`) și structură unitară pe 3 niveluri în *Istoric tranzacții* cu stil uniform pe toate sumele, exclusiv iconițe `lucide-react` (**0 emoji-uri**, **0 jargon tehnic user-facing**).
- **Redesign Minimalist Pagina „Plăți și încasări” (`M17.12` — `app/(dashboard)/profil/plati/page.tsx`)** (`renta-frontend`):
  - Înlocuit antetul tehnic cu un breadcrumb discret (`Profil > Plăți și încasări`) și antet compact pe un singur rând (titlu `Plăți și încasări` + buton pill `Rezervări` către `/rezervarile-mele`).
  - Păstrate 100% intacte autentificarea server-side (`force-dynamic`, `isSupabaseConfigured()`, `createClient()`, `supabase.auth.getUser()`), încărcarea paralelă `Promise.all([getMyPayoutAccountAction(), getPaymentsForMyBookingsAction(), getMyInvoicesAction()])` și spațierea `pb-24 md:pb-12` compatibilă cu `MobileBottomNav` pe toate ramurile de randare.
- **Redesign Minimalist Panou Plăți, Încasări & Facturi (`M17.12` — `components/payments/PayoutOnboardingPanel.tsx`)** (`renta-frontend`):
  - Adăugat rând compact de 3 mini-carduri KPI (`grid-cols-3 gap-2 sm:gap-3`: *Total încasat*, *Plăți în curs*, *Tranzacții*) aliniat vizual la `/profil` și `/rezervarile-mele`.
  - Compactat cardul *Cont bancar pentru încasări* (`rounded-2xl`) cu badge de status curat, casetă IBAN mascat (`RO•• •••• •••• •••• XXXX`) și fluxul complet de activare/configurare (`startPayoutOnboardingAction` intact atât pentru modul sandbox cât și live, cu `router.refresh()` și feedback inline).
  - Compactate listele *Istoric tranzacții* și *Facturi fiscale* în stil inbox (`rounded-2xl divide-y`), cu badge-uri naturale pentru plăți, garanții returnabile și status e-Factura, plus link direct către `/profil/facturi/[id]`.
  - Eliminat complet tot jargonul tehnic user-facing (`#PAY-CONNECT`, `Stripe Connect`, `Escrow`, `KYC`, `Payouts`, `SANDBOX`, `acct_sandbox`, `PostgreSQL`, `#REZ-XXXX`) și orice emoji-uri (exclusiv iconițe `lucide-react`).
- **Verificare QA (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: **0 erori TypeScript** (`exit code 0`).
  - `npm.cmd run test`: **45 / 45 teste Vitest PASS** în 4 fișiere (`smart-search.test.ts` 9, `booking-dates.test.ts` 12, `invoicing-and-security.test.ts` 7, `validations.test.ts` 17 — `exit code 0`).
  - Audit UI & Securitate (`M17.12` + `M17.13` + `M17.14`): confirmat **0 emoji-uri**, **0 jargon tehnic user-facing** (`Sandbox`, `Stripe Connect`, `KYC`, `Escrow`, `Provider: INTERNAL`, `#INV-`, `RLS`, `//`, `UBL 2.1`), `pb-24 md:pb-12` (și `print:pb-0` pe factură), `whitespace-nowrap` pe toate coloanele de sume din factură, datele fiscale legale obligatorii + Print/PDF + XML download + autentificare/autorizare server-side (`supabase.auth.getUser()`, `getInvoiceByIdAction`) intacte, izolare strictă `user_id = user.id` în `updatePayoutAccountAction` / `removePayoutAccountAction`, blocare eliminare la încasări active (`paid`/`authorized`), confirmare inline în 2 pași pentru ștergere și `startPayoutOnboardingAction` 100% funcțională.

---

## [v1.6.2-my-listings-minimalist-redesign] — 2026-12-03
### Rafinat (Faza 17 — `M17.8` – `M17.11`: Redesign Minimalist `/listarile-mele`, `MyListingCard`, `ListingForm`, Pagini Creare/Editare, Fix Upload Fotografii & Căutare Inteligentă în Limba Română)
- **Căutare Inteligentă în Limba Română (`M17.11` — `lib/utils/smart-search.ts`, `app/actions/listings.ts`, `tests/unit/smart-search.test.ts`)** (`renta-backend` + `renta-qa-tracker`):
  - Creat modulul pur TypeScript `lib/utils/smart-search.ts` fără dependențe externe: normalizare diacritice românești (`ă/â -> a`, `î -> i`, `ș/ş -> s`, `ț/ţ -> t`, `normalizeRoText`), stemming ușor pentru plurale și forme articulate (`stemRoToken`: ex. `biciclete` ↔ `bicicleta`, `corturi` ↔ `cort`, `bormasini` ↔ `bormasina`), toleranță la greșeli de tastare prin distanța Levenshtein cu oprire rapidă (`levenshteinDistance` cu `maxThreshold`), ignorare stop-words românești la interogări de 3+ cuvinte (`masina de gaurit`) și scoring ponderat pe câmpuri (`title` ×10, `catalog_code` ×8, `categoryLabel`/`city` ×6, `category` ×5, `description` ×3) cu bonus de frază exactă în titlu (`scoreListingSearchMatch`).
  - Integrat în `getPaginatedPublicListingsAction` din `app/actions/listings.ts`: pe ramura cu interogare text (`q`), anunțurile eligibile filtrate structural în SQL (`status = 'available'`, segment, categorie, oraș, preț, limită 500, fără interpolare raw în `.or()` PostgREST) sunt evaluate cu `scoreListingSearchMatch` și ordonate după relevanță (sau criteriul de sortare ales + tie-breaker relevanță/dată), păstrând 100% ramura SQL paginată cu zero overhead când nu există `q`.
  - Adăugată suita de teste unitare `tests/unit/smart-search.test.ts` (**9 teste Vitest** acoperind diacritice, stemming, toleranță typo Levenshtein, multi-cuvânt cu stop-words, relevanță/ponderi și cazuri limită).
- **Fix Upload Fotografii — Eroarea 413/500 `Body exceeded 1 MB limit`, Validare `.HEIC` & Compresie Client-Side (`M17.10` — `next.config.ts`, `lib/utils/image-compress.ts`, `components/listings/ListingForm.tsx`, `app/actions/listings.ts`)** (`renta-backend` + `renta-frontend`):
  - Ridicată limita `experimental.serverActions.bodySizeLimit` la `"10mb"` în `next.config.ts` (față de limita implicită Next.js de 1 MB), prevenind eroarea 413/500 la încărcarea fotografiilor în Server Actions.
  - Creat modulul utilitar client-side `lib/utils/image-compress.ts`: validare strictă JPG/PNG/WEBP (max **8 imagini / anunț**, `MAX_LISTING_IMAGES = 8`, sincronizat cu `MAX_IMAGES_PER_LISTING = 8` în `app/actions/listings.ts`, max 5 MB/fișier), respingere clară și prietenoasă pentru formatele `.HEIC`/`.HEIF` nesuportate în browser și compresie automată Canvas la max `1600px` pe latura mare / JPEG calitate `0.82` (pentru fișiere `> 600 KB` sau `> 1600px`, cu eliberare `URL.revokeObjectURL` și fallback sigur).
  - Integrată în `components/listings/ListingForm.tsx` validarea inline a fotografiilor (cu resetarea input-ului HTML la fișiere invalide), calculul sloturilor disponibile la editare (`MAX_LISTING_IMAGES - remainingExistingCount`), posibilitatea de eliminare individuală a fișierelor selectate înainte de trimitere și compresia automată secvențială înainte de atașarea în `FormData`; inversată poziția `Status anunț` cu `Categorie` în modul editare (`Status anunț` + `Oraș` pe 2 coloane, `Categorie` pe toată lățimea).
  - Curățate mesajele de succes din `app/actions/listings.ts` eliminând codurile tehnice `#OBJ-XXXX` din răspunsurile către utilizator.
- **Redesign Minimalist Pagina „Anunțurile mele” (`app/(dashboard)/listarile-mele/page.tsx`)** (`renta-frontend`):
  - Înlocuit antetul tehnic cu un breadcrumb discret (`Acasă > Anunțurile mele`) și antet compact (titlu `Anunțurile mele` cu sumarul discret `1 activ din 1` / `X active din N` mutat sub titlu pentru prevenirea tăierii butonului pill `Listează` pe mobil).
  - Eliminat tot jargonul tehnic user-facing (`REGISTRU PROPRIETAR`, `#INV-OWN`, `TOTAL FIȘE`, `#OBJ-`) și orice emoji-uri (exclusiv iconițe `lucide-react`: `ArrowRight`, `ChevronRight`, `Package`, `Plus`).
  - Păstrate intacte autentificarea server-side (`force-dynamic`, `isSupabaseConfigured()`, `createClient()`, `supabase.auth.getUser()`, `getMyListingsAction()`), starea goală curată cu CTA `Listează primul obiect`, grila responsive `grid-cols-1 md:grid-cols-2` și spațierea `pb-24 md:pb-12` compatibilă cu `MobileBottomNav` pe toate ramurile de randare.
- **Redesign Minimalist Card Proprietar (`components/listings/MyListingCard.tsx`)** (`renta-frontend`):
  - Card orizontal compact `rounded-2xl` cu thumbnail `80x80px` clicabil spre `/obiect/[id]`, fără descriere redundantă, badge status discret (`Disponibil` / `Pe pauză` / `Arhivat`), rând meta oraș + categorie și tarif exclusiv pe zi (`RON / zi`) + garanție opțională (**0 emoji-uri**, exclusiv `lucide-react`, **0 jargon tehnic**).
  - Păstrate intacte toate acțiunile de business într-o bară compactă: editare (`/listarile-mele/[id]/editeaza`), toggle disponibilitate (`toggleListingStatusAction` cu `router.refresh()`) și ștergere / arhivare automată cu confirmare inline (`deleteListingAction`, tratare `mode === "archived"` cu feedback `infoMsg`).
- **Redesign Complet Formular Listare & Pagini Creare/Editare (`M17.9` — `components/ui/CustomSelect.tsx`, `components/listings/ListingForm.tsx`, `app/(dashboard)/listarile-mele/nou/page.tsx`, `app/(dashboard)/listarile-mele/[id]/editeaza/page.tsx`)** (`renta-frontend`):
  - Creată componenta reutilizabilă dropdown custom RentA `components/ui/CustomSelect.tsx` (aliniată la limbajul vizual `HeroCategorySelect` / `HeroCitySelect`: panou `rounded-2xl shadow-xl`, selecție evidențiată cu `Check`, aliniere `left`/`right`, deschidere inteligentă `openUpward` / auto-detecție spațiu, închidere la `Escape` & click-outside, ARIA complet `listbox`/`option` și `<input type="hidden" name={name} />` pentru compatibilitate nativă `FormData`) și înlocuite toate cele 4 `<select>`-uri native din `ListingForm.tsx` (`category` cu iconițe `lucide-react`, `city`, `status`, `cancellation_policy`).
  - Reorganizat și compactat `ListingForm.tsx` în 3 carduri compacte `rounded-2xl` (Card 1 *Fotografii* plasat sus cu grid `3–4` coloane și upload bar orizontal, Card 2 *Detalii generale*, Card 3 *Preț și condiții* unificat pe 2 coloane), cu inputuri anti-zoom (`text-base sm:text-sm`), feedback pentru fișierele selectate, etichetă `Copertă` și buton discret de marcare/anulare ștergere în modul editare, plus bară de acțiuni pill (`Anulează` / `Publică anunțul` / `Salvează modificările`).
  - Redesenate minimalist paginile `/listarile-mele/nou` și `/listarile-mele/[id]/editeaza` cu breadcrumb discret (`Acasă > Anunțurile mele > Listează obiect` / `Editează`), antet compact pe un singur rând (inclusiv link `Vezi anunțul` în editare) și spațiere `pb-24 md:pb-12` pe toate ramurile de randare.
  - Eliminat tot jargonul tehnic user-facing (`#OBJ-`, `#CAT-`, `FIȘĂ DE INVENTAR`, `REGISTRU`, `DISPONIBIL (Activ)`) și orice emoji-uri (exclusiv iconițe `lucide-react`).
  - Păstrate 100% intacte toate numele câmpurilor de formular (`title`, `status`, `category`, `city`, `price_per_day`, `deposit_ron`, `min_rental_days`, `cancellation_policy`, `description`, `images`, `image_url`, `remove_image_ids`), Server Actions (`createListingAction`, `updateListingAction`) și protecția de autentificare/ownership server-side (`force-dynamic`, `getUser()`, `listing.owner_id === user.id`).
  - Restaurată acolada `}` finală din `lib/invoicing/provider.ts` ștearsă accidental în editor.
- **Compactare Bandă KPI `/profil` (`app/(dashboard)/profil/page.tsx`)** (`renta-frontend`):
  - Aliniată banda de sumar de pe `/profil` la stilul compact din `/rezervarile-mele`: `grid-cols-3 gap-2 sm:gap-3` cu 3 mini-carduri KPI (`Anunțuri` clicabil spre `/listarile-mele`, `Verificat` %, `Rating`), iconițe exclusiv `lucide-react` (**0 emoji-uri**) și restul paginii intact (`ProfileForm`, `Plăți, Încasări & Facturi`, `GdprPrivacyPanel`).
- **Upgrade Galerie Foto `/obiect/[id]` — Fără Crop & Lightbox Fullscreen (`M17.10` — `components/listings/ProductGallery.tsx`)** (`renta-frontend`):
  - Trecută imaginea principală la `object-contain` peste un fundal decorativ blurat cu aceeași imagine (`object-cover scale-110 blur-2xl opacity-35`), astfel încât fotografiile portret și landscape să fie afișate 100% întregi, fără crop.
  - Adăugat **Lightbox Fullscreen** interactiv (`role="dialog"`, `aria-modal="true"`) declanșat la click pe imagine sau pe butonul `Mărește` (`Maximize2`), cu navigare prin gesturi touch swipe (`SWIPE_THRESHOLD_PX = 40`, protecție anti-click accidental după swipe), tastatură (`Escape`, `ArrowLeft`, `ArrowRight`), săgeți cu target tactil `min-w-[44px] min-h-[44px]`, contor `1 / N`, bandă de miniaturi scrollabilă jos și blocare sigură a scroll-ului paginii (`wheel` / `touchmove` `{ passive: false }`, fără `overflow: hidden` pe `html`/`body`), exclusiv `lucide-react` (**0 emoji-uri**).
- **Verificare QA (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: **0 erori TypeScript** (`exit code 0`).
  - `npm.cmd run test`: **45 / 45 teste Vitest PASS** în 4 fișiere (`booking-dates.test.ts` 12, `smart-search.test.ts` 9, `invoicing-and-security.test.ts` 7, `validations.test.ts` 17 — `exit code 0`).
  - Audit UI & Securitate: confirmat **0 emoji-uri**, **0 jargon tehnic** (`REGISTRU PROPRIETAR`, `#INV-OWN`, `TOTAL FIȘE`, `#OBJ-`, `#CAT-`, `FIȘĂ DE INVENTAR`, `REGISTRU`, `DISPONIBIL (Activ)`), `pb-24 md:pb-12`, autentificare și verificare ownership server-side, `ProductGallery.tsx` cu `object-contain` + Lightbox `role="dialog"` + `Escape`/`ArrowLeft`/`ArrowRight` + scroll lock sigur fără `overflow: hidden` pe `html`/`body`, toate câmpurile de formular (`ListingForm.tsx`) și toate acțiunile de business (`createListingAction`, `updateListingAction`, `toggleListingStatusAction`, `deleteListingAction`) intacte, iar motorul `smart-search.ts` + `getPaginatedPublicListingsAction` nu expune PII (`PUBLIC_OWNER_SELECT`) și elimină interpolarea raw în filtre PostgREST.

---

## [v1.6.1-mobile-menu-and-notifications-polish] — 2026-12-03
### Rafinat (Faza 17 — Mobile-First Polish: Meniu Mobil Unitar, `/notificari` & `NotificationBell`)
- **Meniu Mobil Unificat stil Aplicație Nativă (`components/layout/MobileNav.tsx`)** (`renta-frontend`):
  - Grupare unitară a secțiunilor (*Explorează*, *Închiriez*, *Ofer spre închiriere*, *Contul meu*) în carduri `rounded-2xl` cu divizoare fine, toate elementele aliniate la stânga cu target tactil `min-h-[44px]` și indicator `ChevronRight` (`lucide-react`).
  - Optimizare copywriting denumiri în meniul mobil pentru claritate naturală: `Toate obiectele`, `Personal`, `Business`, `Închiriez`, `Favorite`, `Ofer spre închiriere`, `Anunțurile mele`, `Listează un obiect`, `Contul meu`, `Profil și setări`, `Administrare`, `Deconectare`.
  - Card de identitate profil clicabil către `/profil`, eliminată bara de căutare din meniul mobil pentru un meniu mai curat și compact, și buton de delogare cu iconiță `LogOut` (exclusiv `lucide-react`, **0 emoji-uri**).
  - Fix UX scroll & poziționare: sigilat gap-ul de 1px sub header (`top-[63px]`), limită de înălțime sigură `max-h-[calc(100dvh-8.5rem)]` pentru compatibilitate cu `MobileBottomNav` și scroll lock prin interceptare `wheel`/`touchmove` (compatibil cu `position: sticky` pe `Header`).
- **Redesign Modern & Compactare Tip Inbox `/notificari` (`app/(dashboard)/notificari/page.tsx`, `components/notifications/NotificationsPageClient.tsx`)** (`renta-frontend`):
  - Eliminat tot jargonul tehnic user-facing (`#NOTIF-CENTER`, `Escrow`, bannerul `MOD IN-APP SANDBOX GRATUIT / RESEND_API_KEY`) și înlocuit SVG-urile inline cu iconițe `lucide-react` (`Calendar`, `CreditCard`, `AlertTriangle`, `Star`, `Bell`, `CheckCheck`, `Check`, `ChevronRight`, `ArrowRight`).
  - Layout compact tip inbox: antet pe un singur rând fără subtitlu (cu linkuri rapide `Rezervări` și `Profil`), tab-uri segmentate (`Toate` / `Necitite`) inline cu acțiunea `Citește tot` (`Marchează tot ca citit` pe desktop), listă unificată cu divizoare fine (`divide-y`), rânduri clicabile cu suport tastatură (`role="button"`, `tabIndex={0}`, `Enter`/`Space`), indicator `ChevronRight`, actualizare optimistă și `pb-24 md:pb-12`.
- **Dropdown Mobile-Safe `NotificationBell` (`components/layout/NotificationBell.tsx`)** (`renta-frontend`):
  - Trecut la iconițe `lucide-react`, etichete naturale (fără `Escrow`) și ancorare responsive `fixed inset-x-3 top-[4.25rem] sm:absolute ... max-w-[calc(100vw-1.5rem)]` pentru zero overflow orizontal pe ecrane înguste.
- **Curățare Titluri & Texte Notificări Backend + Frontend (`app/actions/bookings.ts`, `app/actions/payments.ts`, `app/actions/reviews.ts`, `app/actions/trust.ts`, `lib/utils/notification-format.ts`, `components/notifications/NotificationsPageClient.tsx`, `components/layout/NotificationBell.tsx`, `components/bookings/BookingWidget.tsx`)** (`renta-backend` + `renta-frontend`):
  - Eliminate codurile `#REZ-XXXX` din titlurile notificărilor, cardul de confirmare rezervare (`BookingWidget.tsx`) și mesajele de status/confirmare din `bookings.ts`, incluzând denumirea produsului (`listing.title`) în mesajul de confirmare a rezervării, plus corectarea acordului gramatical `1 zi` / `N zile` și eliminarea jargonului `Escrow` / `payout net` din mesajele emise pe server pentru toate notificările noi.
  - Adăugat utilitarul pur `lib/utils/notification-format.ts` (`formatNotificationTitle`, `formatNotificationBody`), integrat în `NotificationsPageClient.tsx` și `NotificationBell.tsx`, care normalizează și notificările existente din baza de date la afișare.
- **Simplificare Compactă `/favorite` (`app/favorite/page.tsx`)** (`renta-frontend`):
  - Antet pe un singur rând fără subtitlu (cu acțiuni `Catalog` și `Golește`), tab-uri segmentate naturale (`Toate`, `Personal`, `Business`), stare goală compactă și iconițe exclusiv `lucide-react` (**0 emoji-uri**, fără `COLECȚIA TA // FAVORITE`, `P2P`, `B2C`).
  - Grilă mobilă compactă `grid-cols-2 md:grid-cols-3 xl:grid-cols-4` (inclusiv pe skeleton) și spațiere inferioară `pb-24 md:pb-12` compatibilă cu `MobileBottomNav`.
- **Simplificare & Modernizare Compactă `/rezervarile-mele` (`app/(dashboard)/rezervarile-mele/page.tsx`, `components/bookings/BookingsDashboardClient.tsx`, `components/bookings/BookingsCalendar.tsx`, `components/bookings/BookingCard.tsx`)** (`renta-frontend`):
  - Antet compact pe un singur rând fără Hero uriaș (breadcrumb discret, titlu `Rezervări`, linkuri rapide `Anunțurile mele` / `Catalog`), spațiere `pb-24 md:pb-12` și protecție de autentificare server-side intactă.
  - 3 mini-carduri KPI interactive (`În așteptare`, `Active`, `Finalizate`) cu filtrare rapidă toggle pe click (`aria-pressed`).
  - Calendar lunar (`BookingsCalendar` varianta `compact`, cu `hideSelectedDaySummary`) poziționat direct în partea de sus a paginii pe mobil (cu buton toggle `Ascunde calendar` / `Arată calendar`) și sticky în stânga pe desktop (`lg:col-span-5`), cu filtrare live pe ziua selectată și exact **3 coduri de culoare 1:1 cu KPI-urile** (`În așteptare` amber, `Activă` emerald unificat pentru toate rezervările active, `Finalizată` slate — eliminat codul albastru `Închiriat de tine`).
  - Carduri de rezervare compactate (`BookingCard.tsx`): eliminat `#REZ-XXXX` din antet și butonul separat `Vezi anunțul` (titlul + miniatura duc direct la anunț), bandă unificată pentru preț + status plată (în loc de 2 cutii separate), acțiuni compacte (`py-2 text-xs`), păstrând intacte toate acțiunile de business (acceptă/refuză, finalizează, plată/garanție, proces-verbal, dispută, recenzie).
  - Tab-uri compacte tip segmented control (`Toate`, `Primite`, `Trimise`) cu navigare completă din tastatură (`ARIA tablist`) și chip-uri discrete de reset pentru filtrele active (**0 emoji-uri**, **0 jargon tehnic**).
- **Redesign Complet & Curățare Pagina Anunțului `/obiect/[id]` (`app/obiect/[id]/page.tsx`, `components/catalog/FavoriteButton.tsx`, `components/listings/ProductGallery.tsx`, `components/bookings/BookingWidget.tsx`, `components/bookings/MobileStickyBookingBar.tsx`)** (`renta-frontend`):
  - Ordine naturală mobile-first (fără duplicarea `BookingWidget` în DOM, prin `lg:grid-cols-12` + `lg:row-span-2 lg:sticky lg:top-24`): top bar discret (`Catalog > Categorie`), **Galerie Foto prima** (`ProductGallery`), Antet produs (badge-uri `Disponibil`/`Business`/`Personal`/Categorie, titlu, oraș + rating cu `FavoriteButton` `variant="icon-md"`, buton rotund `40x40px` doar cu inimioară, aliniat în dreapta rândului cu orașul), bandă compactă de Detalii esențiale (Garanție, Durată minimă cu pluralizare corectă `1 zi` / `N zile`, Politică de anulare), Descriere, Card Proprietar (inițiale, link profil, Verificat, rating, bio, `ReportListingButton`), `BookingWidget` (cu font rafinat `text-sm placeholder:text-xs` pe câmpul de mesaj către proprietar) și Recenzii — cu spațiere `pb-24 lg:pb-12` compatibilă cu `MobileStickyBookingBar`.
  - Curățare completă UI în `ProductGallery.tsx`, `BookingWidget.tsx` și `MobileStickyBookingBar.tsx`: **0 emoji-uri** (exclusiv `lucide-react`) și **0 jargon tehnic user-facing** (fără `#OBJ-`, `#CAT-`, `#REV-LOG`, `Escrow`, `Sandbox`, `P2P`, `B2C`), păstrând 100% intactă logica de rezervare (`createBookingAction`, validare `minRentalDays`, detecție suprapuneri `unavailableRanges`, calcul automat total + comision 10% + garanție).
- **Calendar Custom RentA de Selecție Interval (`components/bookings/DateRangePicker.tsx`, `components/bookings/BookingWidget.tsx`)** (`renta-frontend`):
  - Înlocuite `<input type="date">` native din `BookingWidget.tsx` cu componenta controlată `DateRangePicker.tsx` (trigger compact `Preluare | Returnare` + panou calendar inline mobile-safe fără overflow orizontal, navigare pe luni cu blocare în trecut și buton `Azi`, mini-legendă `Selectat` / `Indisponibil` + buton `Gata`, exclusiv `lucide-react`, **0 emoji-uri**, **0 jargon tehnic**).
  - Comparații 100% timezone-safe pe chei locale `YYYY-MM-DD` (fără shift UTC, `getTodayLocalKey()`, `getMonthGridCells()`, `parseDateKey()`), hidratare deterministă fără mismatch SSR, blocare automată a zilelor din trecut și a intervalelor din `unavailableRanges`, protecție împotriva selectării unui interval care traversează zile ocupate și păstrarea intactă a întregii logici de rezervare (`createBookingAction`, `minRentalDays`, calcul total + comision 10% + garanție).
- **Simplificare UI Exclusiv la Tarif pe Zi (`components/catalog/ObjectCard.tsx`, `app/obiect/[id]/page.tsx`, `components/bookings/BookingWidget.tsx`, `components/listings/ListingForm.tsx`, `components/listings/MyListingCard.tsx`)** (`renta-frontend`):
  - Eliminată complet afișarea și introducerea tarifului `RON / oră` din interfața utilizator (carduri catalog, pagina de detaliu `/obiect/[id]`, widget de rezervare, formularul de listare/editare și cardurile din `/listarile-mele`), păstrând o prezentare unitară și clară exclusiv pe tarif/zi (`RON / zi`).
  - Coloana DB `price_per_hour` și tipurile asociate din backend/interfețe rămân păstrate opțional (`nullable`) pentru compatibilitate completă cu datele existente, fără migrație distructivă.
- **Verificare QA (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: **0 erori TypeScript** (`exit code 0`).
  - `npm.cmd run test`: **36 / 36 teste Vitest PASS** (`booking-dates.test.ts` 12, `invoicing-and-security.test.ts` 7, `validations.test.ts` 17 — `exit code 0`).
  - Audit UI & Securitate: confirmat **0 emoji-uri**, **0 jargon tehnic user-facing** (`#OBJ-`, `#CAT-`, `#REV-LOG`, `Escrow`, `payout net`, `Sandbox`, `RESEND_API_KEY`, `#NOTIF`, `#REZ-XXXX` în titluri notificări și antet `BookingCard`, `COLECȚIA TA // FAVORITE`, `P2P`, `B2C`), **0 afișări/input-uri `RON / oră` în UI** (cu `price_per_hour` păstrat opțional în DB pentru compatibilitate), ordinea naturală pe mobil + `pb-24 lg:pb-12` pe `/obiect/[id]`, date timezone-safe `YYYY-MM-DD` + blocare zile din trecut și `unavailableRanges` în `DateRangePicker.tsx`, logica `BookingWidget` (`createBookingAction`, suprapuneri date, calcul preț/garanție) și toate acțiunile de business din `BookingCard` intacte, `pb-24 md:pb-12` și verificare sesiune server-side intactă.

---

## [v1.6.0-mobile-first-experience] — 2026-12-03
### Adăugat & Optimizat (Faza 17: Optimizare & Experiență Mobile-First — `M17.1` – `M17.6`)
- **`M17.1` — Fundație Viewport, Safe-Area iOS & Anti-Zoom Input (`app/layout.tsx`, `app/globals.css`)** (`renta-frontend`):
  - Configurat `export const viewport: Viewport` cu `viewportFit: "cover"` și `themeColor: "#109E82"` în `app/layout.tsx` pentru suport complet pe ecrane cu notch / Dynamic Island.
  - Adăugate utilitarele CSS `.pb-safe` (`padding-bottom: env(safe-area-inset-bottom, 0px)`) și `.no-scrollbar` în `app/globals.css`, iar `.catalog-input` folosește `text-base sm:text-sm` (`16px` pe mobil) pentru a preveni auto-zoom-ul Safari pe iOS la focus.
- **`M17.2` — Navigație Mobilă Globală (`components/layout/MobileBottomNav.tsx`, `components/layout/Header.tsx`, `components/layout/MobileNav.tsx`)** (`renta-frontend`):
  - Creată bara globală de navigare jos `MobileBottomNav.tsx` (`md:hidden`, 5 tab-uri: *Acasă*, *Catalog*, *Listează*, *Rezervări*, *Profil*, cu `.pb-safe`, iconițe `lucide-react`, **0 emoji-uri**), ascunsă automat pe `/obiect/*` (pentru a lăsa loc barei sticky de rezervare) și pe `/login`, `/inregistrare`.
  - Activat clopoțelul `NotificationBell` și pe ecranele mobile în `Header.tsx` și adăugat backdrop semi-transparent + scroll intern (`overflow-y-auto`) în meniul mobil `MobileNav.tsx`.
- **`M17.3` — Homepage & Catalog Mobile-First (`app/page.tsx`, `app/catalog/page.tsx`, `components/catalog/EndlessCatalogGrid.tsx`, `components/catalog/FilterBar.tsx`)** (`renta-frontend`):
  - Trecut feed-ul de produse din `EndlessCatalogGrid.tsx` la grilă compactă `grid-cols-2` pe mobil pentru descoperire rapidă a obiectelor.
  - Adăugat carusel orizontal cu `snap-x` în `app/page.tsx`, bară de căutare dedicată mobilă în `app/catalog/page.tsx` și Bottom Sheet-uri interactive pentru filtre în `FilterBar.tsx`.
- **`M17.4` — Detaliu Obiect: Touch Swipe & Bară Sticky de Rezervare (`components/listings/ProductGallery.tsx`, `components/bookings/MobileStickyBookingBar.tsx`, `app/obiect/[id]/page.tsx`)** (`renta-frontend`):
  - Implementat suport nativ pentru gesturi touch swipe (`onTouchStart` / `onTouchEnd`) în `ProductGallery.tsx`.
  - Creată componenta `MobileStickyBookingBar.tsx` (`lg:hidden`, tarif/zi, informație garanție, CTA contextual cu `min-h-[44px]`, `.pb-safe`, smooth scroll către `#booking-widget`, **0 emoji-uri**) și montată în `app/obiect/[id]/page.tsx`.
- **`M17.5` — Adaptare Mobilă Dashboard Rezervări, Profil & Formular Listare (`BookingsDashboardClient.tsx`, `BookingsCalendar.tsx`, `BookingCard.tsx`, `ProfileForm.tsx`, `ListingForm.tsx`)** (`renta-frontend`):
  - Optimizate tab-urile pill, calendarul lunar interactiv, cardurile de rezervare și formularele de profil și listare pentru ecrane înguste (stack-uri responsive, zone tactile confortabile, fără overflow orizontal).
- **`M17.6` — Adaptare Mobilă Panou Administrare (`components/admin/AdminDashboardClient.tsx`) & Audit Final QA (`renta-qa-tracker`)**:
  - Optimizat panoul `/admin` pentru ecrane mobile (tab-uri și tabele/carduri responsive fără rupere de layout).
  - **Verificare Tehnică & Smoke Test Live**:
    - `npx.cmd tsc --noEmit`: **0 erori TypeScript** (`exit code 0`).
    - `npm.cmd run test`: **36 / 36 teste Vitest PASS** (`booking-dates.test.ts` 12, `invoicing-and-security.test.ts` 7, `validations.test.ts` 17).
    - Smoke Test HTTP `GET` pe `http://localhost:3000`: `/`, `/catalog`, `/rezervarile-mele`, `/profil`, `/admin`, `/login`, `/inregistrare` — **7 / 7 rute `200 OK`**.
    - Audit UI & Securitate: confirmat **0 emoji-uri** în `MobileBottomNav.tsx` și `MobileStickyBookingBar.tsx`, nicio cheie secretă expusă în `NEXT_PUBLIC_*`.

---

## [v1.5.3-modern-auth-and-footer-polish] — 2026-11-29
### Rafinat (Modernizare `/login`, `/inregistrare` & Curățare `Footer.tsx`)
- **Modernizare Pagini Autentificare & Înregistrare (`app/(auth)/login/page.tsx`, `app/(auth)/inregistrare/page.tsx`)** (`renta-frontend`):
  - Aliniate la estetica **Modern Storefront** (`rounded-2xl bg-white border-slate-200/90 shadow-sm`, accent decorativ subtil smarald, inputuri cu iconițe `lucide-react` `Mail`/`Lock`/`MapPin`/`Phone` și toggle `Eye`/`EyeOff` pentru afișarea parolei, **0 emoji-uri**).
  - În `/inregistrare`, selectorul de tip cont folosește aceleași carduri vizuale ca în `ProfileForm.tsx` (**`Personal`** vs **`Business`**), afișând câmpul CUI / CIF exclusiv pentru conturile `Business`.
  - Eliminat tot jargonul tehnic user-facing (`#AUTH-01`, `#AUTH-02`, `SESIUNE SSR`, `PUBLIC.PROFILES`, `SEGMENT A // P2P`, `SEGMENT B // B2C`).
- **Curățare Subsol Global (`components/layout/Footer.tsx`)** (`renta-frontend`):
  - Eliminate etichetele tehnice (`v2.0 Storefront Ready`, `RLS & GDPR Hardened`) și săgețile text în favoarea iconițelor `ArrowUpRight` din `lucide-react` pe butoanele obligatorii `ANPC — SAL` și `SOL / ODR UE`, păstrând linkurile legale (`/termeni-si-conditii`, `/confidentialitate`, `/politica-cookie`) și descrierea în limbaj 100% natural.
- **Verificare QA (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: 0 erori TypeScript (`exit code 0`).
  - `npm.cmd run test`: **36 / 36 teste Vitest PASS** (`exit code 0`).
  - Smoke Test HTTP `GET /login` și `GET /inregistrare`: ambele **`200 OK`**.
  - Audit UI: confirmat 0 apariții user-facing pentru `#AUTH-01`, `#AUTH-02`, `SESIUNE SSR`, `PUBLIC.PROFILES`, `SEGMENT A`, `v2.0 Storefront Ready`, `RLS & GDPR Hardened` și 0 emoji-uri.

---

## [v1.5.2-unified-profile-verification] — 2026-11-29
### Rafinat (Integrare Verificare Telefon & ANAF Inline în `ProfileForm.tsx` & Eliminare Card Separat din `/profil`)
- **Verificare Inline Telefon & CUI ANAF direct în Fișa de Profil (`components/profile/ProfileForm.tsx`)** (`renta-frontend`):
  - În modul vizualizare (`!isEditing`), rândul **`Telefon de contact`** afișează direct badge-ul `Verificat` (verde) sau `Neverificat` (chihlimbar) + butonul compact *„Verifică telefonul”* care deschide un mini-panou inline pentru trimiterea și confirmarea codului de 6 cifre (`requestPhoneOtpAction` / `verifyPhoneOtpAction`), cu închidere automată și refresh la succes.
  - Rândul **`CUI / CIF Firmă`** și butonul inline *„Verifică în ANAF”* (`verifyCompanyAnafAction`, cu afișarea denumirii legale și a sediului social validate) sunt randate **strict condiționat de `profile.account_type === "company"`** (`isCompanyProfile`) — pentru conturile **`Personal`**, secțiunea CUI / ANAF nu apare deloc în interfață.
- **Eliminare Card Separat `TrustVerificationCard` din `/profil` (`app/(dashboard)/profil/page.tsx`)** (`renta-frontend`):
  - Eliminat `<TrustVerificationCard />` din coloana dreaptă a paginii `/profil`, lăsând un layout curat și echilibrat pe 2 coloane: **Stânga (`7 col`)** — *Datele Profilului & Contact* (cu verificările integrate inline), **Dreapta (`5 col`)** — *Plăți, Încasări & Facturi*, iar jos pe toată lățimea — bara orizontală compactă *Controlul datelor tale* (`<GdprPrivacyPanel />`).
  - Actualizat textul cardului KPI *„Nivel de încredere”* pentru a ghida utilizatorul direct către verificarea inline din profil (*„Verifică telefonul în profil”* pentru Personal / *„Verifică telefonul și CUI-ul în profil”* pentru Business).
- **Verificare QA (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: 0 erori TypeScript (`exit code 0`).
  - `npm.cmd run test`: **36 / 36 teste Vitest PASS** (`exit code 0`).
  - Smoke Test HTTP `GET http://localhost:3000/profil`: **`200 OK`**.
  - Audit UI: confirmată eliminarea `<TrustVerificationCard />` din `app/(dashboard)/profil/page.tsx`, condiționarea strictă a blocului CUI/ANAF de `account_type === "company"`, 0 apariții `Escrow` și 0 emoji-uri.

---

## [v1.5.1-profile-simplification] — 2026-11-29
### Rafinat (Simplificare `/profil`, Mod View/Edit cu Auto-Închidere în `ProfileForm.tsx` & Bară Orizontală Compactă `GdprPrivacyPanel.tsx`)
- **Mod Vizualizare / Editare cu Auto-Închidere (`components/profile/ProfileForm.tsx`)** (`renta-frontend`):
  - Formularul de profil pornește implicit în **mod vizualizare curată** (`isEditing = false`), afișând datele salvate într-o grilă lizibilă (`<dl>`) cu avatar, insignă `Personal`/`Business`, oraș, telefon, CUI și descriere de predare + butonul *„Editează informațiile”* (`Pencil`).
  - La activarea editării (`isEditing = true`), utilizatorul poate modifica fotografia, tipul contului, orașul (din taxonomia dinamică), telefonul, CUI-ul și descrierea, având buton de *„Anulează”* și *„Salvează modificările”*. După salvare cu succes (`updateProfileAction`), formularul se închide automat înapoi în modul vizualizare (`setIsEditing(false)`) și afișează bannerul de confirmare.
- **Decongestionare & Limbaj 100% Natural în `/profil` (`app/(dashboard)/profil/page.tsx`, `components/profile/TrustVerificationCard.tsx`)** (`renta-frontend`):
  - Eliminată secțiunea redundantă *„Obiectele tale listate recent”* din coloana stângă a paginii `/profil` (inventarul este deja accesibil din Hero Card și din primul card KPI *„Obiecte în catalog”*).
  - Eliminat tot jargonul tehnic user-facing (`Escrow`, `RO e-Factura`, `OTP SMS`, `KYB`, `Sandbox`) din `/profil` și `TrustVerificationCard.tsx` (**0 emoji-uri**, exclusiv iconițe `lucide-react`).
- **Compactare & Repoziționare `GdprPrivacyPanel` (`components/profile/GdprPrivacyPanel.tsx`, `app/(dashboard)/profil/page.tsx`)** (`renta-frontend`):
  - Mutat `GdprPrivacyPanel` din coloana dreaptă în partea de jos a paginii `/profil`, pe toată lățimea containerului, redesenat ca o bară orizontală compactă (*„Controlul datelor tale”*) cu butoanele *„Descarcă datele”* și *„Șterge contul”* (zona de confirmare `STERGE CONTUL` se extinde doar la click).
- **Verificare QA (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: 0 erori TypeScript (`exit code 0`).
  - `npm.cmd run test`: **36 / 36 teste Vitest PASS** (`exit code 0`).
  - Smoke Test HTTP `GET http://localhost:3000/profil`: **`200 OK`**.
  - Audit UI: confirmat 0 apariții `Escrow`, 0 emoji-uri, absența secțiunii *„Obiectele tale listate recent”*, prezența `isEditing` cu `setIsEditing(false)` după salvare și poziționarea `GdprPrivacyPanel` în partea de jos pe toată lățimea.

---

## [v1.5.0-dynamic-categories-and-cities] — 2026-11-29
### Adăugat (Gestionare Dinamică a Categoriilor & Orașelor în `/admin` + Conectarea Tuturor Selectoarelor Platformei)
- **Migrația SQL 010 & RPC-uri `SECURITY DEFINER` cu Audit Log (`supabase/migrations/010_dynamic_taxonomy.sql`)** (`renta-backend`):
  - Tabelele `public.platform_categories` (`id`, `slug`, `code`, `label`, `description`, `icon_key`, `sort_order`, `is_active`) și `public.platform_cities` (`id`, `name`, `county`, `sort_order`, `is_active`) cu `ENABLE ROW LEVEL SECURITY`, politici de citire publică doar pe elementele active (`is_active = TRUE OR public.is_current_user_admin()`) și politici de scriere exclusiv pentru administratori.
  - Seed idempotent (`ON CONFLICT DO NOTHING`) pentru cele 8 categorii (`#CAT-01` – `#CAT-08`) și 8 orașe inițiale.
  - 4 funcții RPC `SECURITY DEFINER SET search_path = public` cu permisiuni `REVOKE ALL ... FROM PUBLIC` + `GRANT EXECUTE ... TO authenticated` și jurnalizare atomică în `public.admin_audit_logs`:
    - `admin_upsert_category` (generează automat coduri `#CAT-09`, `#CAT-10` la creare).
    - `admin_delete_category` (aplică automat *soft-disable* `is_active = FALSE` dacă există anunțuri asociate în `public.listings`, sau *hard-delete* dacă nu are anunțuri).
    - `admin_upsert_city` și `admin_delete_city` (cu aceeași protecție de integritate referențială).
- **Serviciu Server-Side cu Fallback Garantat & Validare Dinamică (`lib/taxonomy/server.ts`, `lib/types/database.ts`, `app/actions/listings.ts`, `app/actions/profile.ts`, `app/actions/admin.ts`)** (`renta-backend`):
  - Creat `lib/taxonomy/server.ts` (`getActiveTaxonomy()`, `getActiveCategorySlugs()`, `getActiveCityNames()`, `getFallbackTaxonomy()`) care citește categoriile și orașele active din Supabase și revine automat la nomenclatorul static (`LISTING_CATEGORIES` / `RENTA_CITIES`) dacă Migrația 010 nu a fost rulată încă.
  - Extins `AdminDashboardData` cu `categories: PlatformCategory[]`, `cities: PlatformCity[]` și `taxonomyMigrationMissing?: boolean`.
  - Adăugate în `app/actions/admin.ts` cele 4 Server Actions protejate prin `requireAdminContext()` și invalidare globală `revalidatePath("/", "layout")`: `adminSaveCategoryAction`, `adminDeleteCategoryAction`, `adminSaveCityAction`, `adminDeleteCityAction`.
  - Actualizate `createListingAction` / `updateListingAction` (`app/actions/listings.ts`) și `updateProfileAction` (`app/actions/profile.ts`) pentru a valida categoriile și orașele față de nomenclatorul activ din baza de date.
- **Tab-ul 7 „Categorii & Orașe” în `/admin` & Conectarea Tuturor Dropdown-urilor (`components/admin/AdminDashboardClient.tsx`, `lib/constants/categories.ts`, `components/catalog/*`, `components/listings/ListingForm.tsx`, `components/profile/ProfileForm.tsx`)** (`renta-frontend`):
  - Adăugat `AVAILABLE_CATEGORY_ICON_KEYS` (20 de chei de iconițe `lucide-react`) și helper-ul `getCategoryMeta(slug, dynamicCategories?)` în `lib/constants/categories.ts`.
  - Adăugat tab-ul **`Categorii & Orașe`** în `AdminDashboardClient.tsx` (100% fără emoji-uri): CRUD complet pentru Categorii (cu selector vizual de iconițe `lucide-react`, auto-generare slug din nume, ordine de afișare, toggle Activ/Inactiv și contor anunțuri per categorie) și Orașe (nume, județ, ordine, toggle Activ/Inactiv și contor anunțuri per oraș) + banner de ghidare dacă Migrația 010 nu este rulată încă.
  - Conectate la taxonomia dinamică din DB toate paginile și selectoarele: Homepage (`app/page.tsx` -> `HeroCategorySelect.tsx`, `HeroCitySelect.tsx`), Catalog (`app/catalog/page.tsx` -> `FilterBar.tsx`), Detaliu Anunț (`app/obiect/[id]/page.tsx`) și Carduri (`ObjectCard.tsx`), Formular Creare/Editare Anunț (`app/(dashboard)/listarile-mele/nou/page.tsx`, `[id]/editeaza/page.tsx` -> `ListingForm.tsx`) și Formular Profil (`app/(dashboard)/profil/page.tsx` -> `ProfileForm.tsx`).
- **Verificare QA & Audit Securitate / RLS (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: 0 erori TypeScript (`exit code 0`).
  - `npm.cmd run test`: **36 / 36 teste Vitest PASS** (`exit code 0`).
  - Smoke Test HTTP `GET` pe `/`, `/catalog` și `/admin`: toate răspund cu **`200 OK`**.
  - Audit RLS & RPC: confirmat `ENABLE ROW LEVEL SECURITY` pe `platform_categories` și `platform_cities`, `is_current_user_admin()` + `SECURITY DEFINER SET search_path = public` + `REVOKE ALL FROM PUBLIC` pe cele 4 RPC-uri și `requireAdminContext()` pe cele 4 Server Actions.

---

## [v1.4.0-modern-bookings-tabs-and-calendar] — 2026-11-29
### Adăugat & Rafinat (Redesign Modern Storefront `/rezervarile-mele`, Tab-uri Pill & Calendar Lunar Interactiv)
- **Utilitar Pur de Date Calendaristice (`lib/utils/booking-dates.ts`)** (`renta-frontend`):
  - Modul de funcții pure și deterministe (modelat după `java.time.LocalDate`, fără `new Date("YYYY-MM-DD")` și fără `.toISOString().split("T")[0]` pentru a elimina complet bug-urile de fus orar și React hydration mismatch):
    - `parseDateKey`, `formatDateKey`, `getDaysInMonth`, `getTodayLocalKey`, `getMonthGridCells` (săptămâna începe Luni `Lu..Du`, multiplu de 7).
    - `buildMonthBookingsMap` & `bookingCoversDate` (clamp-uiește intervalele multi-zi cross-month și cross-year la fereastra lunii folosind `Date.UTC`, exclude automat `rejected` și `cancelled`, respectă flag-ul `includeCompleted` și sortează după prioritatea vizuală `confirmed -> pending -> completed`).
    - `findNearestBookingMonth`, `formatDateRangeRo`, `formatDateRoShort`, `formatDateRoFull`, `formatDaysRo`, `formatIsoDatePrefixRoShort`.
- **Componentă Calendar Lunar Interactiv (`components/bookings/BookingsCalendar.tsx`)** (`renta-frontend`):
  - Două moduri de afișare (`variant="compact"` în coloana laterală dreapta a tab-urilor de listă și `variant="full"` în tab-ul dedicat *Calendar lunar*):
    - *Compact*: grilă lunară cu până la 3 buline colorate per zi (*Dat în chirie*, *Închiriat de tine*, *În așteptare*, *Finalizată*), buton rapid *„Vezi luna cu rezervări”* când luna curentă este liberă, sumar instant pentru ziua selectată și buton *„Deschide calendarul complet”*.
    - *Full*: grilă lunară mare cu pastilele echipamentelor afișate direct în celulele zilelor (până la 2 pastile + contor `+N`), filtre rapide de rol (*Toate*, *Date în chirie*, *Închiriate de tine*), switch ARIA `role="switch"` *„Arată și finalizate”* și listă de carduri complete `<BookingCard showRoleBadge />` dedesubt pentru ziua sau luna selectată.
- **Panou Interactiv cu 3 Tab-uri Pill & 4 Carduri KPI (`components/bookings/BookingsDashboardClient.tsx`, `app/(dashboard)/rezervarile-mele/page.tsx`)** (`renta-frontend`):
  - Redesign complet al paginii `/rezervarile-mele` aliniat la estetica **Modern Storefront** (`max-w-[1400px]`, carduri `rounded-2xl bg-white border-slate-200/90 shadow-sm`, limbaj 100% natural, **0 emoji-uri**, exclusiv iconițe `lucide-react`):
    - Hero Header cu acțiuni rapide (*Explorează catalogul*, *Inventarul meu*).
    - Bandă de 4 Carduri KPI (*În așteptare*, *Confirmate / Active*, *Finalizate*, *Venituri din închirieri*).
    - Bară de 3 Tab-uri Pill accesibile (`role="tablist"`, navigare cu săgețile `ArrowLeft` / `ArrowRight` / `Home` / `End`): **`Cereri primite (N)`**, **`Cereri trimise (N)`** și **`Calendar lunar`** + filtre rapide de status (*Toate*, *În așteptare*, *Confirmate*, *Finalizate*, *Anulate / Refuzate*).
- **Redesign Card Rezervare în Limbaj 100% Natural (`components/bookings/BookingCard.tsx`)** (`renta-frontend`):
  - Eliminat tot jargonul tehnic user-facing (`Escrow`, `REGISTRU`, `#REZ-DASHBOARD`, `#REZ-401`, `Sandbox`), păstrând intacte toate fluxurile și Server Actions (`updateBookingStatusAction`, `initiateBookingCheckoutAction`, `releaseEscrowAndDepositAction`, `createReviewAction`, link-urile către `/rezervarile-mele/[id]/proces-verbal`, `/rezervarile-mele/[id]/disputa` și `/profil/[partnerId]`).
- **Suită Nouă de Teste Unitare Vitest & Verificare QA (`tests/unit/booking-dates.test.ts`)** (`renta-qa-tracker`):
  - Adăugate **12 teste unitare noi** în `tests/unit/booking-dates.test.ts` pentru `parseDateKey` (inclusiv 29 feb an bisect vs non-bisect), `getMonthGridCells`, `buildMonthBookingsMap` (single-day, cross-month, cross-year, excludere `rejected`/`cancelled`, `includeCompleted`), `findNearestBookingMonth`, `formatDateRangeRo` și `formatDaysRo`.
  - `npx.cmd tsc --noEmit`: 0 erori TypeScript (`exit code 0`).
  - `npm.cmd run test`: **36 / 36 teste Vitest PASS** (3 fișiere de test, `exit code 0`).
  - Smoke Test HTTP `GET http://localhost:3000/rezervarile-mele`: `200 OK`.

---

## [v1.3.2-homepage-header-copy-cleanup] — 2026-11-29
### Rafinat (Decongestionare Header, Căutare Globală Curată & Limbaj 100% Natural pe Homepage)
- **Eliminare Buton Duplicat `+ Listează` din `Header.tsx` (`components/layout/Header.tsx`)** (`renta-frontend`):
  - Eliminat butonul `+ Listează` și badge-ul redundant de favorite din zona dreaptă a header-ului desktop, păstrând acolo exclusiv acțiunile de cont (`<NotificationBell />` și `<UserMenu />` / `Autentificare` + `Cont Nou`), deoarece acțiunea primară `+ Listează` și `Favorite` sunt deja prezente permanent în `SidebarRail.tsx` pe desktop și în `MobileNav.tsx` pe mobil.
- **Curățare & De-duplicare Bară de Căutare Globală (`components/layout/SearchBar.tsx`)** (`renta-frontend`):
  - Înlocuit placeholder-ul tehnic `Caută echipamente, unelte, camere (#OBJ)...` cu textul natural `Caută echipamente, unelte, camere, corturi...`.
  - Eliminat badge-ul vizual tehnic `<kbd>Ctrl K</kbd>` din dreapta inputului, păstrând scurtătura de tastatură `Ctrl + K` / `⌘ + K` activă silențios în `useEffect`.
  - Adăugată detecția rutei curente prin `usePathname()`: pe Pagina Principală (`pathname === "/"`), `<SearchBar />` din Header returnează `null` (respectând strict *Rules of Hooks*: `usePathname`, `useRef` și `useEffect` sunt apelate înainte de `if (isHomePage) return null;`), astfel încât pe `/` să rămână exclusiv bara completă de căutare din Hero, iar pe `/catalog` și paginile secundare să apară automat bara de căutare din Header.
- **Copywriting 100% Natural pe Homepage (`app/page.tsx`)** (`renta-frontend`):
  - Înlocuite expresiile tehnice/juridice (`Garanție protejată în Escrow`, `proces-verbal foto`, `Predare sigură cu Proces-Verbal`, `poze de Check-in`) cu explicații prietenoase și directe pentru utilizatori:
    - Badge Hero: *„Închirieri sigure în toată România · Garanție 100% returnabilă”*.
    - Subtitlu Hero: *„Găsești rapid scule, camere foto, echipament de camping sau articole pentru evenimente — de la persoane fizice și firme verificate, la preț clar pe zi.”*
    - Cei 3 pași „Cum funcționează RentA”: *„1. Găsești și rezervi online”*, *„2. Predare simplă și sigură”*, *„3. Folosești și returnezi fără griji”*.
- **Verificare QA (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: 0 erori TypeScript (`exit code 0`).
  - `npm.cmd run test`: 24 / 24 teste Vitest PASS (`exit code 0`).
  - Audit UI, Hooks & Copywriting: confirmată eliminarea butonului duplicat `+ Listează` din `Header.tsx`, ascunderea automată a `<SearchBar />` din Header pe `/` (cu respectarea Rules of Hooks), eliminarea `#OBJ` și `<kbd>Ctrl K</kbd>` din `SearchBar.tsx`, absența termenilor `Escrow` / `Proces-Verbal` / `Check-in` din `app/page.tsx` și 0 emoji-uri.

---

## [v1.3.1-hero-category-dropdown-with-icons] — 2026-11-22
### Adăugat & Rafinat (Dropdown-uri Custom Categorii cu Iconițe & Orașe Fără Scrollbar în Hero + Simplificare Homepage)
- **Componentă Custom `HeroCategorySelect` (`components/catalog/HeroCategorySelect.tsx`)** (`renta-frontend`):
  - Creat un Client Component custom care înlocuiește `<select name="category">` nativ din bara de căutare a Hero-ului cu un dropdown interactiv dotat cu iconițe vectoriale `lucide-react` (`LayoutGrid` pentru *Toate categoriile*, `Wrench`, `Camera`, `Tent`, `PartyPopper`, `Gamepad2`, `Shirt`, `Bike`, `Package` pentru cele 8 categorii din `LISTING_CATEGORIES`, **0 emoji-uri**).
  - Meniul flotant este stilizat cu `rounded-2xl shadow-xl ring-1 ring-slate-900/5 p-1.5 overflow-hidden` (fără scrollbar vertical, afișând toate opțiunile cu colțuri perfect rotunjite și separator subtil după *Toate categoriile*).
  - Păstrează compatibilitatea 100% cu formularul HTML GET nativ (`<form action="/catalog" method="GET">`) prin `<input type="hidden" name="category" value={selectedSlug} />`.
  - Include atribute complete de accesibilitate ARIA (`aria-haspopup="listbox"`, `aria-expanded={isOpen}`, `role="listbox"`, `role="option"`, `aria-selected={isSelected}`) și închidere automată la tasta `Escape` sau click în afara componentei (`mousedown` / `keydown` în `useEffect`).
- **Componentă Custom `HeroCitySelect` (`components/catalog/HeroCitySelect.tsx`)** (`renta-frontend`):
  - Creat un Client Component custom în același stil vizual unificat (`rounded-2xl shadow-xl ring-1 ring-slate-900/5 p-1.5 overflow-hidden` fără scrollbar și fără iconițe în dreptul opțiunilor) care înlocuiește `<select name="city">` nativ pentru cele 8 orașe din `RENTA_CITIES` + opțiunea *Toate orașele*.
  - Include `<input type="hidden" name="city" value={selectedCity} />`, atributele ARIA (`aria-label="Oraș"`, `aria-haspopup="listbox"`, `aria-expanded={isOpen}`, `role="listbox"`, `role="option"`, `aria-selected={isSelected}`) și închidere automată la `Escape` / click-outside.
- **Decongestionare & Simplificare Homepage (`app/page.tsx`)** (`renta-frontend`):
  - Eliminată bara orizontală glisabilă redundantă `<nav aria-label="Categorii de echipamente">` cu pastilele de categorii de sub secțiunea „Cum funcționează RentA în 3 pași simpli”, concentrând selecția categoriei și a orașului direct în bara de căutare din Hero prin `<HeroCategorySelect />` și `<HeroCitySelect />`.
  - Izolat accentul decorativ (`overflow-hidden rounded-2xl`) din Hero într-un container dedicat `pointer-events-none`, astfel încât meniurile flotante `HeroCategorySelect` și `HeroCitySelect` să se poată deschide liber peste marginea secțiunii fără a fi tăiate (`clip`).
- **Verificare QA & Accesibilitate (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: 0 erori TypeScript (`exit code 0`).
  - `npm.cmd run test`: 24 / 24 teste Vitest PASS (`exit code 0`).
  - Audit UI & A11y: confirmată eliminarea barei `<nav aria-label="Categorii de echipamente">`, prezența `<input type="hidden" name="category" />` și `<input type="hidden" name="city" />`, containerul `rounded-2xl overflow-hidden` fără scrollbar pe ambele dropdown-uri, atributele ARIA și utilizarea exclusivă a iconițelor `lucide-react` (0 emoji-uri).

---

## [v1.3.0-admin-360-user-inspector] — 2026-11-22
### Adăugat (Admin 360° Account Inspector — View-Only / Read-Only User View `/admin/utilizatori/[id]`)
- **Contract TypeScript & Server Action 360° (`lib/types/database.ts`, `app/actions/admin.ts`)** (`renta-backend`):
  - Adăugat DTO-ul `AdminUserInspectionData` în `lib/types/database.ts`, agregând profilul public (`public.profiles`), datele private (`public.profile_private`), KPI-urile contului, toate anunțurile (inclusiv `unavailable` și `archived`), rezervările ca proprietar și ca chiriaș, facturile fiscale și jurnalul de audit.
  - Adăugată acțiunea `getAdminUserInspectionDataAction(targetUserId)` în `app/actions/admin.ts`: verifică obligatoriu `requireAdminContext()` înainte de orice interogare (returnează DTO gol cu `authorized: false` pentru non-admini), validează formatul UUID și execută interogările în paralel prin `Promise.all` sub politicile RLS `*_select_admin` din Migrațiile 008 și 009.
- **Pagină Dedicată Admin 360° Account Inspector (`app/(dashboard)/admin/utilizatori/[id]/page.tsx`)** (`renta-frontend`):
  - Pagină Async Server Component **100% Read-Only (View-Only)** conform principiilor GDPR Art. 6 & 32 (fără preluarea sesiunii utilizatorului / fără impersonare și fără formulare de mutație în numele utilizatorului), construită cu **0 emoji-uri** (exclusiv iconițe vectoriale `lucide-react`).
  - Include bannerul de siguranță `MOD VIZUALIZARE (READ-ONLY // GDPR ART. 6 & 32)`, Hero Card cu insigne (`Personal`/`Business`, `Telefon verificat`, `Business verificat ANAF`, `Rol: USER/MODERATOR/ADMIN`), 4 carduri KPI (`Inventar Complet`, `Încasări ca Proprietar (90%)`, `Rulaj ca Chiriaș`, `Reputație & Facturi`), Fișa de Date a Contului (`profiles + profile_private`), lista tuturor anunțurilor, tabelele de rezervări ca Proprietar și ca Chiriaș, Facturile Fiscale și Istoricul Audit Admin.
- **Conectare Rapidă din Panoul Admin & Profil (`components/admin/AdminDashboardClient.tsx`, `app/(dashboard)/profil/page.tsx`)** (`renta-frontend`):
  - În tab-ul `Utilizatori` din `/admin`, numele utilizatorului este acum link direct către `/admin/utilizatori/[id]`, iar pe coloana de acțiuni a fost adăugat butonul `Inspectează 360°` (cu iconița `Eye`) + link secundar `Vitrină Publică` (`/profil/[id]`).
  - În `/profil`, pentru conturile cu rol `admin`, a fost adăugat butonul rapid `Panou Admin` (cu iconița `ShieldCheck`) în bara de acțiuni din Hero Card.
- **Verificare QA & Audit Securitate / GDPR (`renta-qa-tracker`)**:
  - `npx.cmd tsc --noEmit`: 0 erori TypeScript (`exit code 0`).
  - `npm.cmd run test -- --run`: 24 / 24 teste Vitest PASS (`exit code 0`).
  - Audit GDPR & RLS: confirmat că `getAdminUserInspectionDataAction` blochează orice acces neautorizat înainte de interogarea DB și că pagina `/admin/utilizatori/[id]` este 100% Read-Only.

---

## [v1.2.2-modern-profile-redesign] — 2026-11-22
### Adăugat & Rafinat (Redesign Pagină de Profil `/profil` & Vitrină Publică Utilizator `/profil/[id]`)
- **Redesign Pagină de Profil (`/profil` — `app/(dashboard)/profil/page.tsx`, `components/profile/ProfileForm.tsx`)** (`renta-frontend`):
  - Aliniat la estetica **Modern Storefront** a paginii principale (`max-w-[1400px]`, carduri `rounded-2xl bg-white border-slate-200/90 shadow-sm`, 100% limbaj natural fără jargon SQL/DB precum `#PRF-00`, `RLS: auth.uid() = id`, `PUBLIC.PROFILE_PRIVATE`).
  - **Hero Card Modern**: avatar rotunjit `rounded-2xl`, insigne `Cont Personal` / `Cont Business`, `Telefon verificat`, `Business verificat ANAF`, `Super-Admin` și bară de acțiuni rapide (`Profil public`, `Inventarul meu`, `Rezervări`, `+ Listează obiect`, `Delogare`).
  - **Bandă de Sumar cu 4 Carduri KPI**: `Obiecte în catalog` (active din total), `Nivel de încredere` (bară de progres 0–100%), `Reputație & Rating` și `Plăți & Facturi (Încasări 90% & Escrow)`.
  - **Layout Structurat pe 2 Coloane (`7 / 5` pe desktop)**:
    - *Stânga*: Formularul de profil cu selector vizual pe carduri pentru **`Personal`** vs **`Business`**, încărcare fotografie cu iconiță `Camera`, secțiune `Date de contact protejate` cu iconiță `Lock` și previzualizarea ultimelor 3 obiecte listate cu buton rapid `Editează`.
    - *Dreapta*: Card `Plăți, Încasări & Facturi` cu checklist Escrow, `TrustVerificationCard` în mod `stack` și `GdprPrivacyPanel`.
- **Vitrină Publică Utilizator (`/profil/[id]` — `app/profil/[id]/page.tsx`, `app/obiect/[id]/page.tsx`)** (`renta-frontend`):
  - Pagină publică de profil (100% GDPR-safe, interoghează doar `public.profiles`, `public.listings` și `public.reviews`) care afișează bio-ul ofertantului, insignele `Personal` / `Business`, anul înregistrării, toate echipamentele disponibile în grilă și recenziile verificate.
  - Conectată direct din pagina fiecărui anunț (`/obiect/[id]` -> *„Vezi profilul & toate anunțurile →”*) și din `/profil` (*„Profil public”*).

---

## [v1.2.1-instant-endless-scroll-prefetch] — 2026-11-22
### Optimizat (Endless Scroll „0 ms” cu Single-Slot Lookahead Prefetch & Proiecție SQL Ușoară)
- **Single-Slot Lookahead Buffer & `rootMargin: "1200px"` (`components/catalog/EndlessCatalogGrid.tsx`)**:
  - Implementat pattern-ul `CompletableFuture` cu un singur slot (`prefetchRef` + `generationRef` anti-race-condition): imediat ce pagina `N` este afișată, pagina `N + 1` este pre-încărcată silențios în RAM în fundal.
  - Pragul `IntersectionObserver` a fost extins de la `320px` la **`1200px`** (~3 rânduri de carduri înainte de final). Când utilizatorul dă scroll, lotul următor este deja în memorie și se lipește sincron în DOM în **0 ms** (fără afișarea spinner-ului). Dacă utilizatorul dă scroll extrem de rapid, se alătură promisiunii deja aflate în zbor (0 cereri duplicate).
- **Fast-Path SQL fără `COUNT(*)` și fără `description` pe paginile 2+ (`app/actions/listings.ts`, `lib/types/database.ts`)**:
  - Adăugat flag-ul `skipCount?: boolean` în `CatalogFilters`: pe paginile `2+` la scroll, PostgreSQL nu mai recalculează `{ count: "exact" }` și nu mai transferă coloana `description`, reducând timpul de interogare și dimensiunea răspunsului cu >50%.
- **Thumbnail-uri Optimizate `w=600&q=75` pe Carduri (`components/catalog/ObjectCard.tsx`)**:
  - Funcția `toCardThumbnailUrl()` redimensionează automat imaginile Unsplash la `600px` pentru cardurile din grilă (~70% mai puțini KB descărcați la scroll), păstrând rezoluția completă `1200px` pe pagina de detaliu `/obiect/[id]`.

---

## [v1.2.0-virtual-stress-test-100-listings] — 2026-11-22
### Adăugat & Validat (Populare Masivă de Test — 50 Utilizatori Virtuali & 100 Anunțuri Fictive)
- **Script Autonom de Populare Date (`scripts/seed-virtual-data.mjs`)** (`renta-backend`):
  - **50 de conturi virtuale** (32 Personal + 18 Business) înregistrate în Supabase Auth cu trigger automat `handle_new_user()` în `public.profiles` și parola universală de testare `DemoRentA2026!`, acoperind 8 orașe mari (București, Cluj-Napoca, Timișoara, Iași, Brașov, Constanța, Sibiu, Oradea).
  - **100 de anunțuri noi (`#OBJ-0025` – `#OBJ-0124`)** cu descrieri detaliate în limba română, garanții reale, politici de anulare și prețuri zilnice cuprinse între 20 RON și 350 RON.
  - **200+ imagini foto** de înaltă rezoluție inserate în `public.listing_images` (câte 2-3 fotografii per obiect, compatibile Unsplash `remotePatterns`).
- **Validare Performanță & Capacitate Platformă** (`renta-qa-tracker`):
  - **Catalog Global**: **123 anunțuri active** distribuite pe toate cele 8 categorii oficiale (`sport-timp-liber`: 14, `foto-video`: 19, `electronice`: 16, `scule-unelte`: 19, `altele`: 12, `camping-outdoor`: 16, `vestimentar`: 11, `evenimente-party`: 16).
  - **Timp de Răspuns Interogare**: **~233 ms** pentru încărcarea primelor 12 anunțuri cu profiluri de proprietar și 24 de imagini asociate.
  - **Scroll Infinit (OLX Style)**: testat și funcțional pe feed-ul de 123 anunțuri fără blocaje în memorie sau layout shift.
  - **Panou Admin (`/admin`)**: afișează în timp real 123 de anunțuri, 60+ utilizatori și diagramele de distribuție complet populate.
- **Verificare QA & Fix Localhost `next/image` (`next.config.ts`, `components/catalog/ObjectCard.tsx`)**:
  - Adăugat `images.unsplash.com` și `plus.unsplash.com` în `images.remotePatterns` din `next.config.ts` și `unoptimized={coverImage.includes("unsplash.com")}` pe `<Image>` în `ObjectCard.tsx` (eliminând eroarea HTTP 500 `Invalid src prop on next/image` pe `/` și `/catalog`).
  - Auditate automat prin `HEAD` request toate cele 106 URL-uri foto distincte din `public.listing_images` și înlocuite 5 linkuri Unsplash expirate (404) cu fotografii valide (100% `200 OK` pe toate cele 243 de imagini).
  - Repornit serverul `localhost:3000` și rulat Smoke Test pe rutele `/`, `/catalog`, `/catalog?segment=individual`, `/catalog?segment=company`, `/favorite`, `/admin`, `/inregistrare` și `/api/health` (toate `200 OK`).
  - `npx.cmd tsc --noEmit`: 0 erori (`exit code 0`).
  - `npm.cmd run test`: 24 / 24 teste PASS (`exit code 0`).

---

## [v1.1.0-super-admin-command-center] — 2026-11-21
### Adăugat (Super-Admin Command Center `/admin` — Metrici, Control Global & Export CSV)
- **Backend & SQL Super-Admin (`supabase/migrations/009_admin_super_controls.sql`, `lib/types/database.ts`, `app/actions/admin.ts`)** (`renta-backend`):
  - Politică RLS `profile_private_select_admin` pentru citirea rolurilor (`user`/`moderator`/`admin`) de către administratori.
  - 3 RPC-uri noi `SECURITY DEFINER` cu jurnalizare atomică în `admin_audit_logs`: `admin_set_user_role` (cu protecție anti auto-retrogradare), `admin_force_booking_status` (override controlat State Machine prin `renta.trusted_admin_override = 'on'`) și `admin_send_system_notification`.
  - Extindere `getAdminDashboardDataAction()` cu 13 KPI-uri suplimentare (GMV, Comisioane 10%, Fonduri Escrow, AOV, Rată conversie rezervări, Rating mediu global), distribuții pe Categorii/Orașe/Status și listele complete de utilizatori, anunțuri, rezervări și facturi SRL.
- **Interfață Super-Admin 6 Tab-uri (`components/admin/AdminDashboardClient.tsx`)** (`renta-frontend`):
  - **100% fără emoji-uri** (exclusiv iconițe vectoriale `lucide-react`): `Overview & Metrici` (8 carduri KPI + 3 diagrame de distribuție), `Utilizatori` (roluri, KYB, notificări directe, Export CSV), `Anunțuri` (control global Activează/Pauză/Arhivează, Export CSV), `Rezervări & Facturi` (intervenție admin + listă facturi SRL cu link PDF, Export CSV), `Dispute & Rapoarte` și `Audit Log` filtrabil.

---

## [v1.0.3-premium-lucide-icons-and-horizontal-filters] — 2026-11-21
### Rafinat (Design Premium Zero-Emoji & Filtre Orizontale Catalog)
- **Eliminare 100% Emoji -> Iconițe Vectoriale `lucide-react` (21 fișiere UI)** (`renta-frontend`):
  - Înlocuite toate emoji-urile și simbolurile Unicode decorative din Homepage, Catalog, Favorite, Detaliu Obiect, Header, MobileNav, UserMenu, Profil, Plăți, Rezervări, Dispute, Proces-Verbal și Panou Admin cu iconițe monocrome crisp `lucide-react` (`strokeWidth={1.8}`, `aria-hidden="true"`).
- **Bară Orizontală de Filtre cu Dropdown-uri „Pill” (`components/catalog/FilterBar.tsx`, `app/catalog/page.tsx`)** (`renta-frontend`):
  - Eliminat dublul sidebar din `/catalog` — filtrele (`Categorie`, `Oraș`, `Preț / zi`, `Personal / Business`, `Ordonează`) stau acum pe un singur rând compact sus, eliberând 100% din lățime pentru carduri.
  - Uniformizat etichetele de segment la **`Personal`** și **`Business`** în toată aplicația și reparat centrarea etichetelor din `SidebarRail.tsx`.

---

## [v1.0.2-endless-scroll-and-brand-header] — 2026-11-21
### Adăugat & Rafinat (Feed Endless Infinite Scroll gen OLX & Header Brand Curat)
- **Feed Endless / Infinite Scroll (`components/catalog/EndlessCatalogGrid.tsx`, `app/page.tsx`, `app/catalog/page.tsx`)** (`renta-frontend`):
  - Primele **12 anunțuri** se încarcă pe server (SSR), iar următoarele pachete de câte 12 se încarcă automat la scroll prin `IntersectionObserver` (`rootMargin: "320px"`), cu bară discretă de progres `Afișate X din Y anunțuri`, buton fallback și `↑ Înapoi sus` la final.
  - Pe Homepage, mini-banda „Cum funcționează în 3 pași” a fost mutată deasupra feed-ului continuu, iar pe `/catalog` paginarea clasică a fost înlocuită cu scroll infinit sincronizat cu filtrele URL.
- **Identitate Brand & Header Curat (`components/ui/BrandLogo.tsx`, `components/layout/Header.tsx`)**:
  - Eliminat butonul duplicat `Favorite` din header-ul de sus și înlocuit breadcrumb-ul `RentA Store › Catalog & Închirieri` cu sigla geometrică hexagon + wordmark-ul mărit **`RentA.`** (`text-2xl font-black`).

---

## [v1.0.1-homepage-ux-refinement] — 2026-11-21
### Rafinat (Design & Learning Curve — Homepage, Carduri & SidebarRail)
- **Homepage Compact & 100% Limbaj Natural (`app/page.tsx`)** (`renta-frontend`):
  - Hero compact (`p-5 sm:p-7`) fără jargon tehnic (`#CAT-2025-RO`, `Storefront`, `P2P`/`B2C`, `Showing`/`All`) și fără linkuri duplicate; bară de căutare pe un singur rând pe desktop.
  - Bară orizontală de categorii pe un singur rând (`overflow-x-auto`) cu iconițe intuitive.
  - Afișare limitată la primele **8 echipamente** pe Homepage + buton `Vezi toate cele N de obiecte în Catalog →`, urmate de secțiunea **„Cum funcționează RentA în 3 pași simpli”** și bannerul CTA pentru ofertanți.
- **Carduri Curate & Rating Onest (`components/catalog/ObjectCard.tsx`)** (`renta-frontend`):
  - Fotografie aerisită (fără `#OBJ-XXXX` și fără `#CAT-01` suprapuse; badge pe poză doar pentru firme `🏢 Firmă verificată ✓` + `📷 N` pentru multi-foto).
  - Eliminarea celor 5 stele galbene pline la anunțurile cu 0 recenzii (afișează badge discret `Nou` + categoria; stelele apar doar la rating real).
  - Buton CTA rafinat (`bg-ochre-light/70 text-ochre` care devine verde-smarald plin la hover pe card).
- **Navigație Laterală cu Etichete (`components/layout/SidebarRail.tsx`)** (`renta-frontend`):
  - Lățit la `w-20` cu etichete scurte sub fiecare iconiță (`Listează`, `Acasă`, `Catalog`, `Favorite`, `Inventar`, `Rezervări`, `Profil`) și eliminate cele 2 iconițe duplicate P2P/Firme.

---

## [v1.0.0-commercial-wave1-complete] — 2026-11-21
### Adăugat (Faza 16: Testare Automată Vitest + CI, Observabilitate & Checklist Go-Live `.ro` — `M16.1`–`M16.3` — 100% Roadmap Uz Comercial Valul 1 Finalizat!)
- **Suite de Teste Automate Vitest & Configurare (`M16.1`)** (`renta-qa-tracker`):
  - **`vitest.config.ts` & `package.json`**: configurat mediul de testare `node` cu alias `@` aliniat cu `tsconfig.json` și adăugate scripturile `"test": "vitest run"` și `"test:watch": "vitest"`.
  - **`tests/unit/validations.test.ts` (17 teste)**: acoperă schemele Zod `createListingSchema` & `updateListingSchema` (preț negativ/0 respins, titlu scurt respins, categorie invalidă și garanție negativă respinse, payload valid acceptat), `signUpSchema`, `updateProfileSchema` & `formatZodIssues` (telefon RO, CUI RO), `createBookingSchema`, `createReviewSchema` & `parseIsoDateUtcMs` (`end_date < start_date` respins, UUID invalid respins, rating 1..5), `isValidCategory`/`getCategoryLabel`/`getCategoryCode` și normalizarea URL-ului Supabase (`/rest/v1`) în `getSupabaseEnv`.
  - **`tests/unit/invoicing-and-security.test.ts` (7 teste)**: acoperă `calculateVatBreakdown` (TVA 19%, TVA 0%, identitatea contabilă `subtotal_ron + vat_amount_ron === total_ron`), `generateEFacturaXmlPreview` (structură XML UBL 2.1 / CIUS-RO 1.0.1 + escape strict împotriva XML Injection / XSS pentru caracterele `<script>&"'`) și Rate Limiter-ul `checkRateLimit` (permite cererile sub limită, blochează peste limită cu `allowed: false` și `retryAfterSeconds > 0`, izolare pe chei și expirare fereastră).
- **Pipeline GitHub Actions CI (`.github/workflows/ci.yml`)** (`renta-qa-tracker`):
  - Declanșat automat pe `push` și `pull_request` pe branch-ul `main`: Node 20 cu cache `npm` -> `npm ci` -> `npx tsc --noEmit` -> `npm run test` -> `npm run build` (cu variabile dummy `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` pentru build autonom în CI).
- **Observabilitate Runtime & Healthcheck (`M16.2`)** (`renta-backend`):
  - Endpoint `/api/health` (`app/api/health/route.ts`), modul de observabilitate (`lib/observability/*`), eroare globală curată (`app/error.tsx`) și documentare variabile în `.env.example`.
- **Checklist Go-Live Producție pe Domeniu `.ro` (`GO_LIVE_CHECKLIST.md` — `M16.3`)** (`renta-qa-tracker`):
  - Ghid operațional în 7 capitole: Domeniu `.ro` + DNS/SSL Vercel, Supabase Production Hardening (migrațiile `001`–`008`, RLS, PITR, promovare `admin`), Stripe Connect Live + Webhook `/api/webhooks/stripe`, Emailuri Live Resend (SPF/DKIM/DMARC), Facturare SRL & RO e-Factura, Observabilitate/Uptime (`/api/health` + Sentry) și Conformitate Legală România (Termeni, GDPR, Cookie Consent, ANPC SAL/SOL).
- **Confirmare Live Faza 15 (`M15.1`)**: Migrația `008_admin_panel_and_audit.sql` și panoul `/admin` marcate ca `[x] Finalizat & Validat Live (2026-11-21)` în `PROGRESS_TRACKER.md`.

### Verificare QA & Audit Final (`renta-qa-tracker`)
- **Vitest Unit Tests (`npm.cmd run test`)**: **24 / 24 teste PASS** (2 fișiere de test, 0 eșecuri).
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori** (`exit code 0`).
- **Status Milestone**: **MVP v0 (30/30) + Roadmap Uz Comercial Valul 1 (18/18) = 100% FINALIZAT (`v1.0.0`).**

---

## [v0.13.0-phase15-admin-panel-and-branding] — 2026-11-21
### Adăugat (Faza 15: Panou Administrare `/admin`, Audit Log, Raportare Anunțuri & Branding SVG Final — `M15.1`)
- **Arhitectură Bază de Date & RPC-uri Administrative (`supabase/migrations/008_admin_panel_and_audit.sql`)** (`renta-backend`):
  - **Funcția `public.is_current_user_admin()` (`SECURITY DEFINER STABLE`)**: verifică sigur dacă utilizatorul autentificat (`auth.uid()`) are `role = 'admin'` în `public.profile_private`, fără a expune tabelul privat prin RLS.
  - **Tabelul `public.admin_audit_logs`**: jurnal imutabil (append-only) pentru toate deciziile administrative (`admin_id`, `action`, `target_type`, `target_id`, `details`), cu RLS `SELECT` permis exclusiv administratorilor.
  - **Tabelul `public.listing_reports`**: sesizări trimise de utilizatori pentru anunțuri suspecte (`status` `'open' | 'dismissed' | 'action_taken'`), cu RLS care permite `INSERT` propriu (`auth.uid() = reporter_id`), `SELECT` pentru autor sau admin și `UPDATE` exclusiv pentru admin.
  - **3 Funcții RPC `SECURITY DEFINER SET search_path = public`**:
    - `admin_moderate_listing(p_listing_id, p_new_status, p_report_id, p_notes)`: actualizează starea anunțului (`available`/`unavailable`/`archived`), închide raportul asociat și scrie în `admin_audit_logs`.
    - `admin_verify_company(p_user_id, p_approve)`: activează flag-ul local `renta.trusted_verification = 'on'`, aprobă/revocă `kyb_verified` și jurnalizează acțiunea.
    - `admin_resolve_dispute(p_dispute_id, p_resolution, p_notes)`: soluționează disputa (`resolved_owner` cu capturarea garanției, `resolved_renter` cu restituirea sumelor sau `closed`), actualizează automat `public.payments` și jurnalizează decizia.
- **Server Actions & Panou Administrativ `/admin` (`app/actions/admin.ts`, `components/admin/AdminDashboardClient.tsx`, `app/(dashboard)/admin/page.tsx`)** (`renta-backend` + `renta-frontend`):
  - Verificare dublă a rolului `admin` pe server prin `requireAdminContext()` + politicile RLS SQL.
  - 4 carduri KPI în timp real (Volum GMV & Comision Platformă 10%, Utilizatori & Anunțuri Active, Dispute Deschise, Rapoarte Anunțuri) și 4 tab-uri interactive (`⚖️ Dispute & Escrow`, `🏢 Verificare Firme (KYB)`, `🚩 Rapoarte Anunțuri`, `📜 Jurnal Audit`), plus ecran `403 Acces Restricționat` cu instrucțiuni SQL de promovare a contului la `admin`.
- **Raportare Anunțuri & Branding Oficial SVG (`components/listings/ReportListingButton.tsx`, `public/design-assets/logo.svg`, `app/icon.svg`, `components/ui/BrandLogo.tsx`)** (`renta-frontend`):
  - Buton și modal `🚩 Raportează anunțul` montat pe `/obiect/[id]` pentru utilizatorii non-proprietari.
  - Emblema vectorială oficială RentA (`public/design-assets/logo.svg` și favicon `app/icon.svg`) integrată în `BrandLogo.tsx` și acces condiționat `🛡️ Panou Admin` în `Header.tsx`, `UserMenu.tsx` și `MobileNav.tsx`.

### Verificare QA & Audit Securitate (`renta-qa-tracker`)
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori** (`exit code 0`).
- **Audit RLS & `SECURITY DEFINER` (`008_admin_panel_and_audit.sql` & `app/actions/admin.ts`)**:
  - Toate funcțiile RPC administrative verifică explicit `IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN RAISE EXCEPTION` la începutul execuției și au `REVOKE ALL ... FROM PUBLIC` + `GRANT EXECUTE ... TO authenticated`.
  - Fiecare Server Action din `app/actions/admin.ts` validează sesiunea și `profile_private.role === 'admin'` prin `requireAdminContext()` înainte de orice interogare.

---

## [v0.12.0-phase14-legal-gdpr-and-invoicing] — 2026-11-21
### Adăugat (Faza 14: Conformitate Legală România & UE, GDPR, ANPC/SOL & Facturare SRL / RO e-Factura — `M14.1`–`M14.2`)
- **Pagini Legale România & UE, Banner Cookie GDPR & Drepturi Art. 17/20 (`M14.1`)** (`renta-backend` + `renta-frontend`):
  - **Documente legale complete**: `/termeni-si-conditii` (`app/termeni-si-conditii/page.tsx`), `/confidentialitate` (`app/confidentialitate/page.tsx`) și `/politica-cookie` (`app/politica-cookie/page.tsx`), plus linkuri directe în `Footer.tsx` către **ANPC — SAL** (`https://anpc.ro/ce-este-sal/`) și **Platforma Europeană SOL / ODR** (`https://ec.europa.eu/consumers/odr`).
  - **Banner Cookie Consent Granular (`components/legal/CookieConsentBanner.tsx` & `app/layout.tsx`)**: opțiuni `Acceptă Toate`, `Doar Esențiale` și `Personalizează` (Esențiale, Analitice, Preferințe), persistate în `localStorage` (`renta_cookie_consent_v1`) cu buton de redeschidere `Preferințe Cookie`.
  - **Portabilitate Date (Art. 20 GDPR) & Dreptul la Ștergere/Anonimizare (Art. 17 GDPR)**:
    - `exportMyGdprDataAction` în `app/actions/legal.ts` + descărcare fișier `.json` în `components/profile/GdprPrivacyPanel.tsx` (`/profil`).
    - Funcție RPC `public.anonymize_my_account_gdpr()` (`SECURITY DEFINER SET search_path = public` în `007_legal_gdpr_and_invoicing.sql`) + `anonymizeMyAccountAction`: verifică lipsa rezervărilor active (`pending`/`confirmed`), arhivează anunțurile utilizatorului și anonimizează PII-ul din `public.profiles` și `public.profile_private`, păstrând integritatea fiscală a facturilor istorice.
- **Facturare Automată Comision SRL & Export XML UBL 2.1 RO e-Factura (`M14.2`)** (`renta-backend` + `renta-frontend`):
  - **Tabelul `public.invoices` & Secvența `public.invoice_number_seq` (`007_legal_gdpr_and_invoicing.sql`)**: serie automată `RNT-YYYY-XXXX`, RLS strict pentru participanți (`auth.uid() = owner_id OR auth.uid() = renter_id`), defalcare `subtotal_ron` + `vat_amount_ron` (TVA 19%) = `total_ron` și stare `efactura_status` (`not_applicable` pentru P2P fără CUI, `pending_anaf`/`submitted` pentru firme B2B/B2C).
  - **Motor Facturare & Generator XML UBL 2.1 (`lib/invoicing/provider.ts` & `app/actions/legal.ts`)**: `calculateVatBreakdown`, `generateEFacturaXmlPreview` (compatibil CIUS-RO 1.0.1 ANAF RO e-Factura cu sanitizare XML) și `issueCommissionInvoiceAction` (idempotent, apelat automat în `releaseEscrowAndDepositAction` din `app/actions/payments.ts` la finalizarea rezervării).
  - **Vizualizare Factură PDF & Descărcare XML e-Factura (`app/(dashboard)/profil/facturi/[id]/page.tsx`, `InvoicePrintClient.tsx` & `PayoutOnboardingPanel.tsx`)**: pagină fiscală A4 printabilă/PDF cu buton de descărcare `.xml` UBL 2.1 și tabel de facturi emise integrat în `/profil/plati`.

### Verificare QA & Audit Securitate (`renta-qa-tracker`)
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori** (`exit code 0`).
- **Audit RLS & `SECURITY DEFINER` (`007_legal_gdpr_and_invoicing.sql`)**:
  - `public.invoices` are `ENABLE ROW LEVEL SECURITY` activ (`SELECT` permis doar pentru `owner_id` și `renter_id`, `INSERT` permis doar pentru `owner_id`).
  - Funcția `public.anonymize_my_account_gdpr()` folosește `SECURITY DEFINER SET search_path = public`, `REVOKE ALL ... FROM PUBLIC` și `GRANT EXECUTE ... TO authenticated`, plus `set_config('renta.trusted_verification', 'on', true)` local pe tranzacție.

---

## [v0.11.0-phase13-notifications-and-resend] — 2026-11-21
### Adăugat (Faza 13: Notificări Tranzacționale In-App & Email Resend — `M13.2`)
- **Bază de Date & Securitate Notificări (`supabase/migrations/006_notifications_and_emails.sql`)** (`renta-backend`):
  - **Tabelul `public.notifications`**: stochează notificările utilizatorilor (`type` din 10 categorii tranzacționale: `booking_created`, `booking_confirmed`, `booking_rejected`, `booking_completed`, `booking_cancelled`, `payment_paid`, `payment_released`, `dispute_opened`, `review_received`, `system`, plus `title`, `body`, `action_url`, `booking_id`, `is_read`, `email_sent`).
  - **Politici RLS Stricte**: `SELECT`, `UPDATE` și `DELETE` sunt permise strict pentru proprietarul notificării (`auth.uid() = user_id`), fără politică `INSERT` directă din client (pentru a preveni injectarea de notificări false în inbox-ul altor utilizatori).
  - **Funcție RPC `public.create_system_notification` (`SECURITY DEFINER SET search_path = public`)**: permite serverului, în contextul unei acțiuni autentificate (`auth.uid() IS NOT NULL`), să insereze în siguranță notificări către partenerul tranzacției.
- **Serviciu Email Tranzacțional Mod Dual Resend / Sandbox (`lib/email/resend.ts` & `.env.example`)** (`renta-backend`):
  - Când `RESEND_API_KEY` este configurată, expediază emailuri HTML responsive în stilul RentA Storefront (`#109E82`) prin Resend REST API (`https://api.resend.com/emails`, timeout 5s, sanitizare HTML `escapeHtml`).
  - Când `RESEND_API_KEY` lipsește, rulează automat în modul gratuit **In-App Sandbox**, fără a bloca fluxul principal.
- **Server Actions & Integrare în Toate Fluxurile Tranzacționale (`app/actions/notifications.ts`, `bookings.ts`, `payments.ts`, `trust.ts`, `reviews.ts`)** (`renta-backend`):
  - `getMyNotificationsAction`, `markNotificationReadAction`, `markAllNotificationsReadAction`, `deleteNotificationAction` și `dispatchNotification` (apelat automat la crearea/schimbarea stării unei rezervări, plata în Escrow, eliberarea/reținerea garanției, deschiderea unei dispute și primirea unei recenzii).
- **Clopoțel Interactiv în Header & Pagina Centrului de Notificări (`components/layout/NotificationBell.tsx`, `Header.tsx`, `UserMenu.tsx`, `MobileNav.tsx`, `app/(dashboard)/notificari/page.tsx`)** (`renta-frontend`):
  - Dropdown rapid în `Header.tsx` cu badge numeric pentru notificările necitite, marcare ca citit la click și buton „Marchează tot citit”.
  - Pagina dedicată `/notificari` (`NotificationsPageClient.tsx`) cu filtre `Toate` / `Necitite`, indicator de mod (`Resend Live` vs `In-App Sandbox`), marcare individuală/în masă și ștergere.

### Verificare QA & Audit Securitate (`renta-qa-tracker`)
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori** (`exit code 0`).
- **Audit RLS, `SECURITY DEFINER` & Variabile Secrete**:
  - `public.notifications` are RLS activ și blochează `INSERT`-ul direct din client; `create_system_notification` folosește `SECURITY DEFINER SET search_path = public` cu `REVOKE ALL ... FROM PUBLIC` și `GRANT EXECUTE ... TO authenticated`.
  - Confirmat că `RESEND_API_KEY` nu folosește prefixul `NEXT_PUBLIC_` și este citită exclusiv pe server.

---

## [v0.10.0-phase12-trust-anaf-handover-disputes] — 2026-11-21
### Adăugat (Faza 12: Încredere, Verificare Telefon OTP, Verificare Firme ANAF, Protocol Foto Check-in/Check-out + Proces-Verbal Digital PDF & Flux Dispute — `M12.1`–`M12.4`)
- **Verificare Telefon prin OTP SMS — Mod Dual Twilio/Sandbox (`M12.1`)** (`renta-backend` + `renta-frontend`):
  - **Tabelul `public.phone_otp_codes` (`005_trust_verification_handover_disputes.sql`)**: stochează exclusiv hash-ul SHA-256 al codului OTP (`code_hash`), expirarea la 10 minute (`expires_at`) și contorul de încercări (`attempts < 5`), protejat prin RLS strict `auth.uid() = user_id`.
  - **Funcție RPC `complete_phone_otp_verification(p_phone, p_code_hash)` (`SECURITY DEFINER`)**: validează atomic hash-ul OTP, marchează codul ca folosit (`consumed_at = NOW()`), activează flag-ul local tranzacției `renta.trusted_verification = 'on'` pentru a trece controlat de trigger-ele anti-falsificare din Migrația 003 și setează `phone_verified = true` atât în `public.profile_private`, cât și în `public.profiles`.
  - **Server Actions (`app/actions/trust.ts`) & UI (`components/profile/TrustVerificationCard.tsx`)**: `requestPhoneOtpAction` și `verifyPhoneOtpAction`, cu expediere SMS prin Twilio REST API (dacă `TWILIO_ACCOUNT_SID` este configurat) sau afișare directă a codului `demoCode` în modul Sandbox gratuit.
- **Verificare Automată Firme B2C prin API ANAF (`CUI`) & Badge `🏢 Firmă Verificată ✓` (`M12.2`)** (`renta-backend` + `renta-frontend`):
  - **Algoritm oficial cifră de control CUI & Interogare ANAF v9 (`verifyCompanyAnafAction`)**: validează matematic CUI-ul cu cheia de test `753217532`, interoghează serviciul oficial `https://webservicesp.anaf.ro/PlatitorTvaRest/api/v9/ws/tva` (timeout 4.5s + fallback determinist când serverul ANAF este în mentenanță) și apelează RPC-ul `complete_company_kyb_verification` (`SECURITY DEFINER`) pentru a popula `kyb_verified = true`, `company_name`, `company_address` și `kyb_verified_at`.
  - **Badge Vizual în Catalog (`components/catalog/ObjectCard.tsx`)**: afișează badge-ul `🏢 Firmă Verificată ✓` pentru toate anunțurile publicate de firme verificate ANAF (`owner.kyb_verified`).
- **Protocol Foto Check-in / Check-out & Proces-Verbal Digital PDF (`M12.3`)** (`renta-backend` + `renta-frontend`):
  - **Tabelul `public.handover_proofs` & Bucket Privat `handover-proofs` (`public = false`)**: politici RLS și Storage care permit încărcarea (`<= 5MB`, `JPG/PNG/WEBP`) și citirea exclusiv pentru cei 2 participanți ai rezervării (`renter_id` sau `owner_id`), cu acces prin Signed URLs temporare (valabile 1 oră) generate pe server în `getHandoverProofsAction`.
  - **Pagina Proces-Verbal Digital (`app/(dashboard)/rezervarile-mele/[id]/proces-verbal/page.tsx` & `HandoverProtocolClient.tsx`)**: document oficial de predare-primire cu datele părților, echipamentului (`#OBJ-XXXX`), perioadei, tarifelor, grilei de fotografii horodatate la predare (`checkin`) și returnare (`checkout`), bloc de semnături și buton `🖨️ Tipărește / Salvează PDF` (`window.print()` cu stiluri `@media print`).
- **Flux Dispute & Blocare Automată Garanție Escrow (`M12.4`)** (`renta-backend` + `renta-frontend`):
  - **Tabelul `public.disputes` & `openDisputeAction`**: permite oricărui participant al unei rezervări `confirmed` sau `completed` să deschidă o dispută (`damage`, `missing_accessories`, `late_return`, `not_as_described`, `other`) cu sumă pretinsă din garanție (`claimed_amount_ron`) și îngheață instantaneu eliberarea garanției (`public.payments.payment_status = 'disputed'`).
  - **Pagina Dispute (`app/(dashboard)/rezervarile-mele/[id]/disputa/page.tsx` & `DisputeFormClient.tsx`) + Integrare în `BookingCard.tsx`**: formular de deschidere/vizualizare dosar dispută cu probele foto atașate și butoane rapide `📋 Proces-Verbal & Foto Predare/Retur` și `⚠️ Raportează Problemă / Dispută` pe cardul fiecărei rezervări eligibile.

### Verificare QA & Audit Securitate (`renta-qa-tracker`)
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori** (`exit code 0`).
- **Audit RLS, Bucket Privat & `SECURITY DEFINER` (`005_trust_verification_handover_disputes.sql`)**:
  - Tabelele `phone_otp_codes`, `handover_proofs` și `disputes` au `ENABLE ROW LEVEL SECURITY` activ; bucket-ul `handover-proofs` este privat (`public = false`) și verifică apartenența la rezervare pe `(storage.foldername(name))[1] = booking_id` și `(storage.foldername(name))[2] = auth.uid()`.
  - Funcțiile `complete_phone_otp_verification` și `complete_company_kyb_verification` folosesc `SECURITY DEFINER SET search_path = public` și variabila locală pe tranzacție `set_config('renta.trusted_verification', 'on', true)`, menținând intactă protecția împotriva modificării directe din client a coloanelor `phone_verified` și `kyb_verified`.

---

## [v0.9.0-phase11-payments-and-escrow] — 2026-11-21
### Adăugat (Faza 11: Plăți, Split Comision 10% & Garanție/Escrow — Stripe Connect + Mod Sandbox Gratuit — `M11.1`–`M11.3`)
- **Arhitectură Financiară Mod Dual & Migrația `004_payments_and_escrow.sql` (`M11.1`)** (`renta-backend`):
  - **Tabelul `public.payout_accounts`**: conturi de încasare 1:1 cu `public.profiles` (`stripe_account_id`, `mode` `'stripe' | 'sandbox'`, `onboarding_status`, `charges_enabled`, `payouts_enabled`, `details_submitted`, `iban_last4`), protejat prin RLS strict `auth.uid() = user_id`.
  - **Tabelul `public.payments`**: registru financiar Escrow 1:1 cu `public.bookings` (`rental_amount_ron`, `platform_fee_ron` 10%, `owner_payout_ron` 90%, `deposit_amount_ron`, `total_charged_ron`, `payment_status` `'unpaid' | 'authorized' | 'paid' | 'released' | 'refunded' | 'disputed'`, `deposit_status` `'none' | 'held' | 'released' | 'captured'`), protejat prin RLS strict pentru participanții tranzacției (`auth.uid() = renter_id OR auth.uid() = owner_id`).
  - **Tabelul `public.stripe_webhook_events`**: tabelă de idempotență cu cheie primară `event_id` și `ENABLE ROW LEVEL SECURITY` fără politici publice (accesibilă exclusiv pe server prin `SUPABASE_SERVICE_ROLE_KEY`).
  - **Singleton Stripe & Mod Dual (`lib/stripe/config.ts`, `lib/types/database.ts`, `.env.example`)**: comutare automată între API-ul oficial Stripe Connect (`"stripe"`, când `STRIPE_SECRET_KEY` este prezentă) și Simulatorul Escrow Gratuit (`"sandbox"`, când cheile Stripe lipsesc).
- **Onboarding Financiar Ofertant la `/profil/plati` (`M11.2`)** (`renta-backend` + `renta-frontend`):
  - **Server Actions (`app/actions/payments.ts`)**: `getMyPayoutAccountAction`, `startPayoutOnboardingAction(formData?)` (creează cont Stripe Connect Express + `accountLinks` sau activează instant contul Sandbox cu ultimele 4 caractere din IBAN) și `getPaymentsForMyBookingsAction`.
  - **Panou & Pagină dedicată (`components/payments/PayoutOnboardingPanel.tsx` & `app/(dashboard)/profil/plati/page.tsx`)**: afișează starea KYC (`charges_enabled`, `payouts_enabled`, `iban_last4`), cele 4 carduri KPI financiare (Volum Total Chirii, Comision Platformă 10%, Încasări Nete Proprietar 90% și Garanții Blocate în Escrow) și tabelul tranzacțiilor.
  - **Navigație integrată**: card de acces rapid în `app/(dashboard)/profil/page.tsx` și link `Plăți & Cont Încasare (Escrow)` în secțiunea `CA PROPRIETAR` din `components/layout/UserMenu.tsx`.
- **Checkout Chiriaș, Garanție Escrow & Webhook Stripe Idempotent (`M11.3`)** (`renta-backend` + `renta-frontend`):
  - **`initiateBookingCheckoutAction(bookingId)`**: recalculează exclusiv pe server chiria, comisionul de 10% (`platform_fee_ron`), suma netă a proprietarului (`owner_payout_ron`) și garanția (`deposit_amount_ron`), inițiind fie o sesiune `stripe.checkout.sessions.create` (cu `application_fee_amount` și `transfer_data.destination`), fie plata instantanee în Escrow Sandbox.
  - **`releaseEscrowAndDepositAction(bookingId, depositDecision)`**: permite proprietarului, la returnarea echipamentului, să marcheze rezervarea ca `completed`, să elibereze chiria netă (`payment_status = 'released'`) și să deblocheze garanția către chiriaș (`deposit_status = 'released'`) sau să o rețină pentru daune (`deposit_status = 'captured'`).
  - **Ruta Webhook `/api/webhooks/stripe` (`app/api/webhooks/stripe/route.ts`)**: verifică semnătura HMAC-SHA256 pe corpul brut (`request.text()`) prin `stripe.webhooks.constructEvent`, garantează idempotența în `public.stripe_webhook_events` (cod PostgreSQL `23505`) și procesează `checkout.session.completed`, `account.updated` și `charge.refunded`.
  - **Panou Financiar Escrow în `components/bookings/BookingCard.tsx` & `app/actions/bookings.ts`**: fiecare rezervare confirmată/finalizată afișează defalcarea financiară, badge-urile de status pentru plată și garanție, butonul de Checkout pentru chiriaș și butoanele de finalizare + eliberare/reținere garanție pentru proprietar.

### Verificare QA, Build & Audit Securitate (`renta-qa-tracker`)
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori** (`exit code 0`).
- **Production Build (`npm.cmd run build`)**: **0 erori** (`exit code 0`, 16 rute + Middleware compilate cu succes, inclusiv `/profil/plati` și `/api/webhooks/stripe`).
- **Audit RLS & Variabile Secrete (`004_payments_and_escrow.sql` & `.env.example`)**:
  - Toate cele 3 tabele financiare noi au `ENABLE ROW LEVEL SECURITY`; `stripe_webhook_events` este complet izolat față de clienții `anon`/`authenticated`.
  - Nicio cheie privată (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`) nu folosește prefixul `NEXT_PUBLIC_`.

---

## [v0.8.4-multi-photo-gallery-and-cta] — 2026-11-21
### Adăugat & Îmbunătățit (Galerie Foto Interactivă, CTA `+ Listează` Pronunțat & Extindere Inventar Multi-Foto)
- **Evidențiere CTA `+ Listează` în Top Header (`src/components/layout/Header.tsx`)** (`renta-frontend`):
  - Butonul `+ Listează` din dreapta header-ului a fost transformat într-o pastilă pronunțată (`h-9 px-4 rounded-full bg-ochre hover:bg-ochre-hover text-white text-xs font-semibold shadow-sm`), aliniată la înălțime cu butonul rotund `Favorite (♥)` (`w-9 h-9`) și capsula `UserMenu`.
- **Galerie Foto Interactivă pe Pagina Obiectului (`src/components/listings/ProductGallery.tsx` & `src/app/obiect/[id]/page.tsx`)** (`renta-frontend`):
  - Componentă client `ProductGallery.tsx` pentru navigarea între fotografiile echipamentului: butoane anterioară/următoare (`‹` / `›`), indicator `1 / N fotografii` și rând de miniaturi (thumbnails) interactive cu chenar activ Emerald Teal (`ring-2 ring-ochre/30`).
- **Indicator Număr Fotografii pe Carduri & Grilă Catalog 12/Pagină (`src/components/catalog/ObjectCard.tsx` & `src/app/catalog/page.tsx`)** (`renta-frontend`):
  - Afișarea unui badge cu iconiță cameră + numărul total de fotografii în colțul dreapta-jos al imaginii pentru toate anunțurile cu mai multe poze (`images.length > 1`).
  - Ajustarea `pageSize` la `12` în `/catalog` pentru rânduri complete pe grilele de 2, 3 și 4 coloane.
- **Populare Inventar Multi-Foto în Supabase (`#OBJ-0014` – `#OBJ-0023`)**:
  - Adăugarea a **10 anunțuri noi** (5 P2P + 5 Firme B2C), fiecare având câte **3 fotografii distincte** (vedere principală, detaliu tehnic și accesorii incluse — 30 imagini noi încărcate în bucket-ul `listing-images`), ridicând inventarul activ al platformei la **23 de anunțuri**.

### Verificare QA (`renta-qa-tracker`)
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori** (`exit code 0`).

---

## [v0.8.3-compact-header-airbnb-pill] — 2026-11-21
### Schimbat & Adăugat (Header Compact „Airbnb Pill” & Scurtătură Căutare `Ctrl + K`)
- **Decongestionare Top Header (`src/components/layout/Header.tsx`)** (`renta-frontend`):
  - Eliminarea celor 7 elemente concurente din dreapta (badge-ul static `🇷🇴 RO`, linkul text `Favorite`, butoanele separate `Rezervări` și `Inventar`, pastila cu emailul lung și butonul separat `Delogare`).
  - Păstrarea a doar **3 acțiuni clare** în zona din dreapta: CTA-ul primar **`+ Listează`** (`/listarile-mele/nou`), butonul rotund icon-only **`Favorite (♥)`** (`/favorite`) cu badge numeric flotant (`FavoriteNavBadge`) și capsula de cont **`<UserMenu />`**.
- **Meniu Dropdown de Cont în Stil „Airbnb Pill” (`src/components/layout/UserMenu.tsx`)** (`renta-frontend`):
  - Buton-capsulă (`rounded-full`) cu iconiță hamburger (`☰`) + avatar (fotografie sau inițiale pe fundal `#E6F6F3`) și punct verde de sesiune activă.
  - Dropdown structurat pe **5 secțiuni**:
    1. **Antet Identitate**: nume/companie, email și badge de cont (`CONT P2P` vs `FIRMĂ B2C`).
    2. **Secțiunea „CA CHIRIAȘ”**: `Rezervările Mele` (`/rezervarile-mele`), `Anunțuri Apreciate` (`/favorite` cu contor live) și `Explorează Catalogul` (`/catalog`).
    3. **Secțiunea „CA PROPRIETAR”**: `Inventarul Meu` (`/listarile-mele`) și `+ Adaugă Obiect Nou` (`/listarile-mele/nou`).
    4. **Secțiunea „CONT & SISTEM”**: `Profil & Verificare` (`/profil`).
    5. **Footer Acțiune**: `Delogare` (`signOutAction`).
  - Accesibilitate completă: `aria-expanded`, `aria-haspopup="menu"`, închidere la tasta `Escape` cu restaurarea focusului pe butonul trigger, închidere la click în exterior și la schimbarea rutei (`usePathname`).
- **Bară de Căutare cu Scurtătură Reală `Ctrl + K` / `⌘ + K` (`src/components/layout/SearchBar.tsx`)** (`renta-frontend`):
  - Ascultător global `keydown` pentru `Ctrl + K` (Windows/Linux) și `⌘ + K` (macOS) care mută instantaneu focusul și selectează textul din inputul de căutare, plus tasta `Escape` pentru `blur()`.
- **Aliniere Sertar Mobil (`src/components/layout/MobileNav.tsx`)** (`renta-frontend`):
  - Reorganizarea linkurilor din meniul mobil pe aceleași secțiuni semantice (`Ca Chiriaș`, `Ca Proprietar`, `Cont & Sistem`) pentru consistență între desktop și mobil.

### Verificare QA (`renta-qa-tracker`)
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori** (`exit code 0`).
- **Audit Accesibilitate (a11y)**: Meniul `UserMenu` și sertarul `MobileNav` gestionează corect `Escape`, click-outside, atributele ARIA și focusul din tastatură.

---

## [v0.8.2-favorites-system] — 2026-11-21
### Adăugat & Îmbunătățit (Sistemul de Anunțuri Apreciate / Favorite)
- **Server Actions pentru Favorite & Sincronizare Cont (`src/app/actions/listings.ts`)** (`renta-backend`):
  - `getListingsByIdsAction(ids: string[])`: validează lista de UUID-uri (maxim 50), interoghează anunțurile disponibile din `public.listings` cu `owner` și `category`, și păstrează ordinea exactă a ID-urilor salvate de utilizator.
  - `getUserFavoriteIdsAction()`: returnează lista `user_metadata.favorite_listing_ids` din Supabase Auth pentru utilizatorul autentificat (sau `[]` pentru vizitatori).
  - `syncUserFavoriteIdsAction(ids: string[])`: validează UUID-urile și persistă lista de favorite în `auth.updateUser({ data: { favorite_listing_ids } })`.
- **Store Reactiv cu `useSyncExternalStore` & Sincronizare Hibridă (`src/lib/favorites/useFavorites.ts`)** (`renta-frontend`):
  - Persistență instantanee în `localStorage` (`renta_favorite_listing_ids_v1`) sincronizată între toate componentele și tab-urile deschise, plus reconciliere automată (union) cu `user_metadata.favorite_listing_ids` din Supabase Auth pentru utilizatorii autentificați.
- **Buton Interactiv de Apreciere & Badge Live în Navigație (`src/components/catalog/FavoriteButton.tsx`, `FavoriteNavBadge.tsx`, `ObjectCard.tsx`, `src/app/obiect/[id]/page.tsx`)** (`renta-frontend`):
  - Înlocuirea iconiței decorative de pe `ObjectCard.tsx` cu componenta interactivă `FavoriteButton` (`<button type="button" aria-pressed={active}>`), eliminând efectul fals de înroșire la `group-hover` pe card: inimioara își schimbă culoarea doar la hover direct pe buton sau când anunțul este apreciat (`fill-current text-rose-500 bg-rose-50 border-rose-200`).
  - Integrarea butonului `Salvează` / `Salvat la favorite` și în antetul paginii de detaliu `/obiect/[id]`.
  - Adăugarea linkului către `/favorite` cu contor numeric live (`FavoriteNavBadge`) în `SidebarRail.tsx`, `Header.tsx` și `MobileNav.tsx`.
- **Pagina Dedicată Anunțuri Apreciate (`src/app/favorite/page.tsx` — `/favorite`)** (`renta-frontend`):
  - Pagină completă pentru vizualizarea și gestionarea anunțurilor salvate, cu filtre rapide pe segment (`Toate` / `De la Oameni (P2P)` / `Firme de Închirieri (B2C)`), acțiune de golire a listei și stare goală cu CTA-uri directe către `/catalog`.

### Verificare QA (`renta-qa-tracker`)
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori** (`exit code 0`).
- **Audit Securitate Server Actions**: Toate ID-urile transmise către `getListingsByIdsAction` și `syncUserFavoriteIdsAction` sunt filtrate cu regex strict UUID și plafonate la maximum 50 de elemente.

---

## [v0.8.1-demo-seed-and-live-deploy] — 2026-11-21
### Adăugat & Validat Live
- **Deployment Vercel & Confirmare Migrație `003_commercial_hardening.sql`**:
  - Aplicația a fost publicată pe Vercel (`https://renta-peach.vercel.app`) și conectată la instanța Supabase cu schema comercială completă (`deposit_ron`, `min_rental_days`, `cancellation_policy`, `rating_avg`, `profile_private`).
- **Populare Conturi Demo & Inventar Multi-Categorie (`#OBJ-0002` – `#OBJ-0013`)**:
  - **4 conturi noi** (2 Peer-to-Peer + 2 Firme B2C): `Andrei Popescu` (București), `ProRent Unelte & Utilaje SRL` (Cluj-Napoca), `Elena Ionescu` (Brașov) și `EventSound & Party Logistics SRL` (Timișoara).
  - **12 anunțuri noi** distribuite în toate cele 8 categorii (`scule-unelte`, `foto-video`, `camping-outdoor`, `evenimente-party`, `electronice`, `vestimentar`, `sport-timp-liber`, `altele`) și 5 orașe, fiecare cu imagine încărcată în Supabase Storage (`listing-images`).
  - **3 fluxuri complete de rezervare & recenzie** (`#REZ-0006` – `#REZ-0008`), populând ratingurile reale pe `#OBJ-0002` (5★), `#OBJ-0007` (5★) și `#OBJ-0011` (4★).

---

## [v0.8.0-storefront-ui-redesign] — 2026-11-16
### Schimbat & Adăugat (Modern Storefront / E-Commerce Dashboard UI Redesign)
- **Design System Modular & Tokeni Semantici (`tailwind.config.ts` & `src/app/globals.css`)** (`renta-frontend`):
  - Trecerea la arhitectura vizuală **Modern Storefront / E-Commerce Dashboard** (inspirată din referința „Corelystics Store > Products”), construită pe variabile CSS semantice ușor de personalizat în viitor: fundaluri luminoase `#F8FAFC` / `#FFFFFF` / `#F1F5F9`, tipografie Slate `#0F172A` și accent principal **Emerald Teal (`#109E82`)** cu hover `#0D856D` și tint `#E6F6F3`.
  - Păstrarea mapărilor semantice în `tailwind.config.ts` astfel încât toate paginile existente și noile componente să împartă aceeași temă unitară, cu raze de curbură moderne (`rounded-xl`, `rounded-2xl`), umbre fine (`shadow-card`, `shadow-card-hover`) și suport `accent-color` cu fallback `@supports not (accent-color: #109E82)` conform best-practices din `modern-web-guidance`.
- **App Shell cu Sidebar Rail Vertical & Top Header Storefront (`src/components/layout/SidebarRail.tsx`, `Header.tsx`, `MobileNav.tsx`, `Footer.tsx`, `BrandLogo.tsx`, `src/app/layout.tsx`)** (`renta-frontend`):
  - **Componentă nouă `SidebarRail.tsx`**: bară laterală verticală fixă pe desktop (`w-16`) cu logo compact, buton circular verde-smarald `+` pentru adăugare rapidă obiect (`/listarile-mele/nou`), iconițe de navigație cu stare activă pentru Acasă, Catalog, Obiectele Mele, Rezervări, Profil și indicator de sesiune/avatar în partea inferioară.
  - **Top Header Storefront (`Header.tsx`)**: breadcrumb contextual `RentA Store › Catalog & Închirieri`, bară de căutare centrală rotunjită (`rounded-full`) cu scurtătură `⌘ + F` conectată la `/catalog`, badge de regiune `🇷🇴 RO` și acțiuni rapide de cont.
- **Catalog pe 2 Coloane cu Filter Sidebar & Carduri Storefront (`src/components/catalog/ObjectCard.tsx`, `FilterBar.tsx`, `src/app/catalog/page.tsx`)** (`renta-frontend`):
  - **Carduri de produs moderne (`ObjectCard.tsx`)**: container alb `rounded-2xl` cu casetă foto gri-deschis (`#F1F5F9`), badge discret P2P / Firmă + `#OBJ-XXXX`, rând cu titlu + buton inimioară (wishlist UI), 5 stele galbene (`#F59E0B`) + contor recenzii, pin de locație, preț/zi + garanție și buton verde-smarald pe toată lățimea **„Închiriază acum”**.
  - **Sidebar vertical de filtre (`FilterBar.tsx`) & Layout 2 coloane (`app/catalog/page.tsx`)**: panou lateral stânga (`280px` pe desktop) cu `Filter (`n`)` + `Clear all`, chip-uri active cu buton `×`, checkbox-uri verzi pentru **Categorie** și **Interval Preț / Zi**, pill-uri cu bulină colorată pentru **Oraș / Locație**, pill-uri de **Rating** (`5 ★`, `> 4 ★`, `Toate`) și **Segment Proprietar** (`Toate`, `P2P`, `Firme B2C`), sincronizate cu grila de produse și selectorul `Sort by:` din dreapta.
- **Aliniere Homepage, Detaliu Obiect & Booking Widget (`src/app/page.tsx`, `src/app/obiect/[id]/page.tsx`, `src/components/bookings/BookingWidget.tsx`)** (`renta-frontend`):
  - Toate secțiunile publice și widgetul de rezervare au fost aliniate la estetica luminoasă Storefront cu suprafețe albe rotunjite, ierarhie tipografică curată și butoane de acțiune Emerald Teal (`#109E82`).

### Verificare QA (`renta-qa-tracker`)
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori** (`exit code 0`).
- **Status Roadmap**: Faza 10 (`M10.1`–`M10.4`) și Redesign-ul Storefront (`v0.8.0`) sunt complete în cod; următorul pas din roadmap rămâne **Faza 11 (`M11.1`–`M11.3`): Plăți Reale, Split Comision & Garanție/Escrow (Stripe Connect)**.

---

## [v0.7.0-commercial-hardening] — 2026-11-16
### Adăugat & Întărit (Faza 10: Hardening Securitate, Remediere Bug-uri MVP & Finalizare CRUD — `M10.1`–`M10.4`)
- **Securitate Infrastructură, Validare & Rate Limiting (`M10.1`, `M10.4`)** (`renta-backend`):
  - **Upgrade Next.js la `15.5.29`** în `package.json` pentru remedierea vulnerabilității critice `CVE-2025-66478`.
  - **Migrare la fonturi locale self-hosted (`next/font/local` + `@fontsource-variable/archivo`, `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`)** în `app/layout.tsx`, eliminând dependența de rețea față de Google Fonts la build și îmbunătățind confidențialitatea GDPR și viteza de încărcare.
  - **Headere HTTP de Securitate** în `next.config.ts` (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-DNS-Prefetch-Control`) și configurare `experimental.serverActions.bodySizeLimit: "20mb"` pentru upload-ul sigur de imagini.
  - **Protecție rută de diagnosticare `/status-db`** (`app/status-db/page.tsx`): restricționată automat în producție (`NODE_ENV === "production"`) doar pentru utilizatori autentificați cu rolul `admin` în `public.profile_private` (returnează `notFound()` pentru restul vizitatorilor).
  - **Scheme de validare centralizate cu `zod`** în `lib/validations/schemas.ts` (`signUpSchema`, `signInSchema`, `updateProfileSchema`, `listingSchema`, `bookingSchema`, `bookingStatusSchema`, `reviewSchema`, `catalogFilterSchema`) cu mesaje în limba română și validări pentru telefon RO și CUI.
  - **Rate Limiter Server-Side (`lib/security/rate-limit.ts`)**: algoritm Sliding Window / Token Bucket cu identificare IP din headerele proxy (`x-forwarded-for`, `x-real-ip`), integrat în toate Server Actions sensibile (`auth.ts`, `listings.ts`, `bookings.ts`, `reviews.ts`).
- **Hardening Bază de Date PostgreSQL & Separare PII (`M10.2` — `supabase/migrations/003_commercial_hardening.sql`)** (`renta-backend`):
  - **Separare GDPR / PII în `public.profile_private`**: mutarea idempotentă a coloanelor `phone` și `company_cui` (plus `role` și `phone_verified`) din tabelul public `public.profiles` în tabelul privat `public.profile_private`, protejat prin RLS strict (`auth.uid() = id`).
  - **Triggere anti-escaladare privilegii**: `protect_profile_private_columns()` (blochează modificarea `role` și `phone_verified` din client) și `protect_public_profile_badges()` (blochează falsificarea `phone_verified`, `kyb_verified`, `rating_avg`, `rating_count` pe `public.profiles`).
  - **Funcție RPC `get_booking_partner_phone(p_booking_id UUID)`**: dezvăluie numărul de telefon al celuilalt participant exclusiv părților implicate într-o rezervare și doar după ce aceasta a ajuns în starea `confirmed` sau `completed`.
  - **Protecție matematică Anti Double-Booking (`btree_gist`)**: constrângerea `EXCLUDE USING gist (listing_id WITH =, daterange(start_date, end_date, '[]') WITH &&) WHERE (status = 'confirmed')` pe `public.bookings` face imposibilă suprapunerea a două rezervări confirmate pe același obiect, chiar și la cereri concurente în aceeași milisecundă.
  - **State Machine & Imutabilitate în SQL (`enforce_booking_state_and_immutability`)**: trigger `BEFORE UPDATE` pe `public.bookings` care interzice modificarea ulterioară a prețului, zilelor sau participanților și validează graful de tranziții (`pending -> confirmed/rejected/cancelled -> completed`) în funcție de rolul apelantului (`owner_id` vs `renter_id`).
  - **Extindere `public.listings` & Trigger Rating Atomic (`recalculate_ratings`)**: adăugarea coloanelor `deposit_ron`, `min_rental_days`, `cancellation_policy`, `rating_avg`, `rating_count` și recalcularea automată a mediilor de rating pe obiect și profil la fiecare recenzie.
  - **Funcție RPC publică `get_listing_unavailable_ranges(p_listing_id UUID)`**: returnează doar perechile `(start_date, end_date)` ale rezervărilor confirmate viitoare pentru afișarea calendarului de disponibilitate, fără a expune identitatea chiriașilor.
- **Finalizare CRUD Listări, Profil, Catalog & UX Mobil (`M10.3`)** (`renta-frontend`):
  - **Editare completă anunțuri (`/listarile-mele/[id]/editeaza`)**: pagina `app/(dashboard)/listarile-mele/[id]/editeaza/page.tsx`, acțiunile `updateListingAction` și `getOwnedListingForEditAction` în `app/actions/listings.ts` și suport dual `create` / `edit` în `components/listings/ListingForm.tsx` (păstrarea/ștergerea selectivă a pozelor existente, adăugare poze noi, editare `deposit_ron`, `min_rental_days`, `cancellation_policy`).
  - **Upload Avatar & Persistare `bio` în Profil**: `app/profil/ProfileForm.tsx` și `updateProfileAction` în `app/actions/auth.ts` încarcă fotografia de profil în bucket-ul `avatars`, șterg vechiul avatar și salvează biografia publică în `public.profiles` + datele private (`phone`, `company_cui`) în `public.profile_private`.
  - **Navigație Mobilă Responsivă (`components/layout/MobileNav.tsx` & `Header.tsx`)**: sertar mobil (drawer) în stil „Fișă de Inventar" cu închidere automată la schimbarea rutei sau tasta `Escape`.
  - **Calendar Zile Ocupate & Validare Durată Minimă (`components/bookings/BookingWidget.tsx`)**: afișează intervalele deja rezervate (`unavailableRanges`), blochează selectarea unui interval care se intersectează cu zile ocupate și validează `min_rental_days`.
  - **Sortare, Paginare & Rating pe Carduri în Catalog (`app/catalog/page.tsx`, `components/catalog/FilterBar.tsx`, `components/catalog/ObjectCard.tsx`)**: suport pentru sortare (`newest`, `price_asc`, `price_desc`, `rating_desc`), paginare server-side cu păstrarea filtrelor în URL și afișarea mediei de rating `★` și a garanției pe fiecare card.
  - **Pagini Globale de Eroare și 404 (`app/error.tsx`, `app/not-found.tsx`)**: ecrane de diagnostic tehnic (`#ERR-500` și `#ERR-404`) cu acțiuni de reîncărcare și întoarcere în catalog.

### Verificare QA, Build & Audit Securitate (`renta-qa-tracker`)
- **TypeScript Check (`npx.cmd tsc --noEmit`)**: **0 erori**.
- **Production Build (`npm.cmd run build`)**: **0 erori** (`exit code 0`, 13 rute + Middleware compilate).
- **Audit PII & Chei Secrete**: Confirmat prin scanarea întregului cod sursă că nicio interogare pe `public.profiles` nu mai selectează `phone` sau `company_cui`, și nicio cheie privată (`SERVICE_ROLE`, `sb_secret`) nu este prezentă în codul de client.

---

## [v0.6.0-reviews-and-mvp-complete] — 2026-11-16
### Adăugat
- **Faza 9 — Sistemul de Recenzii (1–5 Stele) & Finalizare MVP v0 (`M9.1`, `M9.2`, `M9.3`, plus închiderea `M1.3` & `M2.3`)** (`renta-backend` + `renta-frontend` + `renta-qa-tracker`):
  - Server Actions pentru sistemul de recenzii în `src/app/actions/reviews.ts`:
    - `createReviewAction`: validează sesiunea utilizatorului, verifică existența rezervării și faptul că aceasta are statusul `completed`, garantează că utilizatorul logat este parte din rezervare (`renter_id` sau `owner_id`), previne recenziile duplicate pe aceeași rezervare și inserează recenzia (1–5 stele + comentariu) în `public.reviews`.
    - `getListingReviewsAction`: preia lista recenziilor unui obiect împreună cu datele autorului (`reviewer:profiles!reviews_reviewer_id_fkey`) pentru afișare pe fișa tehnică a echipamentului.
    - `getReviewedBookingIdsAction`: verifică ce rezervări au fost deja evaluate de utilizatorul curent pentru a afișa badge-ul `✓ RECENZIE TRANSMISĂ` în dashboard.
  - Formular interactiv de acordare recenzie (selector 1–5 stele `★` + câmp comentariu) integrat în `src/components/bookings/BookingCard.tsx` și `src/app/(dashboard)/rezervarile-mele/page.tsx`, vizibil exclusiv pentru rezervările cu statusul `completed`.
  - Secțiune completă de **Recenzii & Evaluări Verificate** pe pagina de detaliu a obiectului `src/app/obiect/[id]/page.tsx`, cu afișarea mediei de rating, a numărului total de recenzii, a stelelor acordate, a numelui/tipului autorului (P2P / Firmă) și a datei.
  - Configurare permanentă a spațiului de lucru și a echipei de agenți direct în `c:\Users\User\Desktop\Renta`:
    - `RentA.code-workspace` pentru deschiderea directă a proiectului în Antigravity / VS Code.
    - `AGENTS.md` și `.agents/agents/` (`renta-architect.md`, `renta-backend.md`, `renta-frontend.md`, `renta-qa-tracker.md`).

### Verificare QA & Audit Final Securitate (`renta-qa-tracker`)
- **Progres General MVP v0**: **30 / 30 micro-etape finalizate (100%)**.
- **TypeScript Check (`npx tsc --noEmit`)**: **0 erori** în întregul proiect.
- **Audit Securitate Recenzii & RLS**:
  - Atât Server Action-ul `createReviewAction`, cât și politica RLS din `002_rls_and_storage.sql` și constrângerea `UNIQUE (booking_id, reviewer_id)` din `001_initial_schema.sql` garantează că o recenzie poate fi lăsată doar o singură dată per rezervare și doar după finalizarea efectivă (`status = 'completed'`).
  - Trigger-ul PostgreSQL `update_ratings_after_review` (`SECURITY DEFINER`) recalculează automat și atomic `rating_avg` și `rating_count` în tabelele `public.listings` și `public.profiles` la fiecare recenzie nouă.

---

## [v0.5.0-object-detail-and-bookings] — 2026-11-15
### Adăugat
- **Faza 7 — Pagina de Detaliu Obiect (`/obiect/[id]`) & Widgetul de Rezervare (`M7.1`, `M7.2`, `M7.3`)** (`renta-frontend`):
  - Pagina dinamică `src/app/obiect/[id]/page.tsx` (`/obiect/[id]`):
    - Antet tehnic de catalog cu breadcrumb, codul `#OBJ-XXXX`, badge de disponibilitate (`DISPONIBIL ACUM` vs `ÎN PAUZĂ`), categorie și locație.
    - Galerie foto în stil fișă de inventar (imagine principală `aspect-[4/3]` + grilă pentru imaginile secundare).
    - Tabel monospațiat cu specificații tehnice (cod inventar, stare tehnică, tarif pe zi, tarif pe oră, garanție returnabilă, reguli de predare/returnare) și descrierea completă a echipamentului.
    - Card cu profilul ofertantului (**Persoană Fizică P2P** vs **Firmă Autorizată B2C**), oraș, statut verificare și rating mediu.
  - Componenta interactivă `src/components/bookings/BookingWidget.tsx`:
    - Selector de interval calendaristic (`start_date` – `end_date`) cu calcul automat în timp real pentru numărul de zile (`totalDays`), costul de închiriere (`totalDays * pricePerDay`) și garanția returnabilă (`depositAmount`).
    - Caseta tehnică **Protocol Garanție & Escrow (MVP v1)** care explică transparent fluxul de rezervare și pregătirea pentru Stripe Escrow.
    - Protecție UI dedicată: dacă vizitatorul nu este logat, afișează trimitere directă către `/login`; dacă utilizatorul logat este chiar proprietarul obiectului, afișează caseta de administrare proprie în locul formularului de rezervare.
- **Faza 8 — Fluxul de Rezervări & Dashboard (`/rezervarile-mele`) (`M8.1`, `M8.2`, `M8.3`)** (`renta-backend` + `renta-frontend`):
  - Server Actions pentru ciclul de viață al rezervărilor în `src/app/actions/bookings.ts`:
    - `createBookingAction`: validează autentificarea, existența și disponibilitatea obiectului, blochează auto-rezervarea (`listing.owner_id === user.id`), validează datele calendaristice, verifică suprapunerea cu alte rezervări deja `confirmed` pe același obiect, recalculează pe server numărul de zile și `total_price`, și inserează cererea în `public.bookings` (cu generarea automată a codului `#REZ-XXXX` din secvența PostgreSQL).
    - `updateBookingStatusAction`: implementează mașina de stări (State Machine) a rezervărilor cu verificare de rol (Ofertant vs Chiriaș) și verificare anti-suprapunere la confirmare.
    - `getMyBookingsAction`: returnează într-un singur apel atât cererile trimise ca chiriaș (`asRenter`), cât și cererile primite pentru propriile obiecte (`asOwner`), cu join pe `listings` și `profiles`.
  - Componenta `src/components/bookings/BookingCard.tsx` și pagina de dashboard `src/app/(dashboard)/rezervarile-mele/page.tsx` (`/rezervarile-mele`), împărțită în două secțiuni clare: **Cereri Primite pentru Obiectele Mele (Ofertant)** și **Obiecte Luate cu Împrumut (Chiriaș)**, cu dezvăluirea datelor de contact (telefon) pentru rezervările confirmate/finalizate.
  - Adăugarea linkului de navigație `[03. Rezervări]` (`/rezervarile-mele`) în `src/components/layout/Header.tsx`.

### Verificare QA & Audit Securitate (`renta-qa-tracker`)
- **Confirmare Live Faza 6**: Catalogul public (`/catalog`), comutatorul Peer-to-Peer vs Firme și filtrele SQL au fost testate și confirmate live în browser de către fondator (cu obiectul `#OBJ-0001`).
- **TypeScript Check (`npx tsc --noEmit`)**: **0 erori** de compilare sau tipizare în întregul proiect.
- **Audit Securitate Server-Side pe Rezervări**:
  - Prețul total (`total_price`) și garanția (`deposit_amount`) sunt **recalculate integral pe server** în `createBookingAction` pe baza `listing.price_per_day` citit din baza de date, eliminând orice risc de manipulare a prețului din client.
  - Verificare dublă împotriva auto-rezervării: atât în `createBookingAction` (`listing.owner_id === user.id`), cât și prin constrângerea SQL `CHECK (renter_id <> owner_id)` din `public.bookings`.

### Explicație Tehnică & Decizii de Arhitectură
- **Rute dinamice `[id]` cu `await params` în Next.js 15**: În Next.js 15 App Router, parametrul `params` al rutelor dinamice (`src/app/obiect/[id]/page.tsx`) este un `Promise<{ id: string }>`. Pagina rezolvă asincron `const { id } = await params` pe server, apelează `getListingByIdAction(id)` și declanșează `notFound()` dacă obiectul nu există sau dacă este în pauză (`!listing.is_available`) iar vizitatorul nu este proprietarul său.
- **State Machine-ul rezervărilor (`pending -> confirmed/rejected -> completed`) și separarea permisiunilor**: În `updateBookingStatusAction`, tranzițiile de stare sunt guvernate strict de rolul utilizatorului în tranzacție:
  - **Ofertantul (`isOwner`)** poate trece o cerere din `pending` în `confirmed` sau `rejected`, și din `confirmed` în `completed` (la returnarea echipamentului) sau `cancelled`.
  - **Chiriașul (`isRenter`)** poate doar să anuleze (`cancelled`) o cerere proprie aflată în `pending` sau `confirmed`, fără a putea niciodată să își auto-confirme sau auto-finalizeze rezervarea.
- **Verificarea suprapunerii de date (Overlap Prevention)**: Atât la crearea unei cereri (`createBookingAction`), cât și în momentul în care proprietarul apasă „Confirmă Rezervarea" (`updateBookingStatusAction`), serverul interoghează `public.bookings` cu condiția matematică de intersecție a două intervale închise: `.lte("start_date", endDateStr).gte("end_date", startDateStr)` pentru toate rezervările cu `status = "confirmed"`. Astfel, două cereri paralele în `pending` pot exista, dar în clipa în care prima este confirmată, a doua nu mai poate fi confirmată pe aceleași zile.

---

## [v0.4.0-public-catalog] — 2026-11-15
### Adăugat
- **Faza 6 — Homepage & Catalogul Public (Peer-to-Peer vs Firme de Închirieri) + Căutare și Filtre (`M6.1`, `M6.2`, `M6.3`)** (`renta-backend` + `renta-frontend`):
  - Interogări publice optimizate în `src/app/actions/listings.ts`:
    - `getPublicListingsAction`: preia listările active (`is_available = true`) împreună cu profilul proprietarului (`profiles!listings_owner_id_fkey`) și categoria (`categories!listings_category_id_fkey`), aplicând filtre după text (`q`), categorie (`category`), oraș (`city`), preț maxim pe zi (`maxPrice`), tip ofertant (`ownerType`: `individual` P2P vs `company` Firmă) și sortare (`newest`, `price_asc`, `price_desc`).
    - `getListingByIdAction`: preia detaliile complete ale unui obiect după UUID pentru viitoarea pagină de detaliu `/obiect/[id]`.
  - Componenta `src/components/catalog/ObjectCard.tsx` (`M6.2`): card în stil „Fișă de Inventar" cu număr de catalog `#OBJ-XXXX`, badge distinctiv **P2P • PERSOANĂ FIZICĂ** vs **FIRMĂ AUTORIZATĂ**, imagine `aspect-[4/3]`, condiție tehnică, oraș, tarif/zi, tarif/oră și garanție în font monospațiat `JetBrains Mono`.
  - Componenta `src/components/catalog/FilterBar.tsx` (`M6.2`): bară de filtrare tehnică cu tab-uri rapide pentru tipul de ofertant (Toate / Peer-to-Peer / Firme de Închirieri), căutare după cuvinte cheie, selector categorie, selector oraș, prag de preț maxim și ordonare.
  - Pagina `src/app/catalog/page.tsx` (`M6.3` — `/catalog`): catalogul public complet cu filtrare server-side prin URL `searchParams`, contor de rezultate în timp real, filtre rapide pe categorii și stare goală cu buton de resetare.
  - Actualizarea Homepage-ului `src/app/page.tsx` (`M6.1` — `/`): secțiune Hero în stil atelier contemporan, bară de căutare rapidă către `/catalog`, comutator principal între **Peer-to-Peer (De la Oameni)** și **Firme de Închirieri (B2C)**, grilă cu ultimele obiecte publicate live din Supabase și secțiune cu categoriile de inventar.

### Verificare QA & Audit Securitate (`renta-qa-tracker`)
- **Confirmare Live Faza 5**: Fluxul de creare și administrare listări (`/listarile-mele`, `/listarile-mele/nou`) a fost validat live în browser de către fondator.
- **TypeScript Check (`npx tsc --noEmit`)**: **0 erori** de compilare sau tipizare în întregul proiect.
- **Audit Securitate & Expunere Date**: `getPublicListingsAction` expune doar câmpurile publice ale profilului ofertantului (`id`, `display_name`, `user_type`, `company_name`, `city`, `is_verified`, `rating_avg`, `rating_count`) și filtrează strict după `.eq("is_available", true)`, astfel încât obiectele puse pe pauză nu apar în catalogul public.

### Explicație Tehnică & Decizii de Arhitectură
- **Cum funcționează filtrarea prin `searchParams` în URL pe Server Components în Next.js 15**: În Next.js 15 App Router, proprietatea `searchParams` primită de paginile Server Component (`app/page.tsx` și `app/catalog/page.tsx`) este un `Promise` asincron (`Promise<{ q?: string; category?: string; ... }>`). Pagina așteaptă (`await searchParams`) parametrii direct pe server și îi transmite către `getPublicListingsAction`. Acest model oferă URL-uri complet distribuibile (shareable links pentru orice combinație de filtre P2P/Firmă/categorie/oraș), randare SSR rapidă fără waterfall de request-uri în client și indexare SEO curată.
- **Cum funcționează join-ul relațional `profiles!listings_owner_id_fkey` în PostgREST / Supabase**: Pentru a evita problema `N+1 queries` (câte un request suplimentar pentru proprietarul fiecărui obiect din catalog), interogarea `.select("*, owner:profiles!listings_owner_id_fkey(...), category:categories!listings_category_id_fkey(...)")` instruiește PostgREST să rezolve cheile externe într-un singur query SQL cu `LEFT JOIN`. Astfel, fiecare `ObjectCard` primește simultan datele obiectului, categoria și tipul proprietarului (`individual` vs `company`).

---

## [v0.3.0-listings-crud] — 2026-11-15
### Adăugat
- **Faza 5 — CRUD Listări / Obiecte de Închiriat (`M5.1`, `M5.2`, `M5.3`)** (`renta-backend` + `renta-frontend`):
  - Constante și nomenclator tehnic de categorii în `src/lib/constants/categories.ts` (aliniate cu seed-ul SQL din `public.categories`, plus liste pentru condiția tehnică a echipamentului și orașele principale).
  - Server Actions complete pentru gestiunea inventarului în `src/app/actions/listings.ts`:
    - `createListingAction`: validare server-side pentru titlu, descriere, categorie, oraș, preț/zi (`> 0`), preț/oră opțional, garanție (`deposit_amount >= 0`), condiție tehnică și upload de până la 4 imagini (`JPG/PNG/WEBP`, max `5MB`/fișier) în bucket-ul Supabase Storage `listing-images` sub calea `{user.id}/{uuid}.{ext}`.
    - `toggleListingStatusAction`: comutare rapidă între starea `active` (vizibilă în catalog) și `paused` (ascunsă temporar), cu verificare strictă a proprietății (`owner_id = user.id`).
    - `deleteListingAction`: ștergerea listării proprii și curățarea imaginilor aferente din Supabase Storage.
  - Formularul interactiv `src/components/listings/ListingForm.tsx` și pagina `src/app/(dashboard)/listarile-mele/nou/page.tsx` (`/listarile-mele/nou`) în stil „Fișă de Inventar", cu preview local pentru pozele selectate, indicator de încărcare (`useActionState`) și validare clară.
  - Componenta `src/components/listings/MyListingCard.tsx` și pagina de administrare inventar `src/app/(dashboard)/listarile-mele/page.tsx` (`/listarile-mele`), cu sumar statistic (total fișe, active, în pauză), afișarea codului `#OBJ-XXXX` generat de PostgreSQL și butoane de acțiune rapidă.
  - Integrare linkuri de navigare către `/listarile-mele` și `/listarile-mele/nou` în `src/components/layout/Header.tsx` și `src/app/profil/page.tsx`.

### Remediat (Validare Live Faza 3 & Faza 4)
- **Normalizare automată URL Supabase (`src/lib/supabase/config.ts`)**: `getSupabaseEnv()` elimină automat sufixele lipite din greșeală (precum `/rest/v1` sau `/`), prevenind erorile de conectare la Auth și REST API.
- **Aliniere câmp `display_name` la Înregistrare și Profil (`src/app/actions/auth.ts`, `src/app/(auth)/inregistrare/page.tsx`, `src/app/profil/ProfileForm.tsx`)**: Unificarea numelui câmpului din formulare cu coloana `display_name` din `public.profiles` și metadatele citite de trigger-ul `handle_new_user`.

### Verificare QA & Audit Securitate (`renta-qa-tracker`)
- **Confirmare Live Fazele 1–4**: Înregistrarea, autentificarea, crearea automată a profilului în Supabase și actualizarea profilului au fost testate și confirmate funcționale în browser.
- **TypeScript Check (`npx tsc --noEmit`)**: **0 erori** pe întregul proiect după adăugarea modulului de listări.
- **Audit Securitate & RLS pe Listări**: Toate mutațiile din `src/app/actions/listings.ts` verifică sesiunea activă prin `supabase.auth.getUser()` și filtrează explicit după `.eq("owner_id", user.id)` în plus față de politicile RLS din PostgreSQL.

### Explicație Tehnică & Decizii de Arhitectură
- **Cum funcționează upload-ul `FormData` cu obiecte `File` în Next.js Server Actions către Supabase Storage**: Formularul `ListingForm` trimite nativ un obiect `FormData` care conține atât câmpurile text/numerice, cât și fișierele binare (`formData.getAll("images")`). Server Action-ul `createListingAction` validează tipul MIME și dimensiunea fiecărui fișier pe server, încarcă fișierele în bucket-ul `listing-images` în folderul izolat al utilizatorului (`{user.id}/...` — impus și de politica RLS din `storage.objects`), extrage URL-urile publice prin `getPublicUrl()` și salvează array-ul `images: string[]` direct în coloana `TEXT[]` a tabelului `public.listings`.
- **De ce folosim ștergere în cascadă (`ON DELETE CASCADE`) și curățare Storage**: La nivel de schemă SQL (`001_initial_schema.sql`), cheia externă `owner_id REFERENCES public.profiles(id) ON DELETE CASCADE` și legăturile din `bookings` / `reviews` asigură integritatea referențială fără înregistrări orfane. În plus, `deleteListingAction` extrage căile imaginilor din URL-urile stocate și apelează `supabase.storage.from("listing-images").remove(...)` înainte de `DELETE`-ul din baza de date pentru a nu lăsa fișiere nefolosite în bucket.

---

## [v0.2.0-backend-auth-db] — 2026-11-15
### Adăugat
- **Faza 1 & Faza 2 — Inițializare Next.js 15, Design System Minimalist & Navigație (`M1.1`, `M1.2`, `M2.1`, `M2.2`)** (`renta-frontend`):
  - Configurare proiect Next.js 15 + TypeScript + Tailwind CSS în `c:\Users\User\Desktop\Renta`, cu `.gitignore` și `.env.example` pregătite pentru deployment pe Vercel.
  - Sistemul cromatic *Warm Unbleached Paper* (`#F6F4EF`), *Technical Ink* (`#141413`), *Industrial Ochre* (`#D95D24`) și fonturile `Archivo`, `JetBrains Mono` și `Inter` în `src/app/layout.tsx` și `src/app/globals.css`.
  - Componentele de identitate și layout: `src/components/layout/BrandLogo.tsx`, `src/components/layout/Header.tsx` (cu switch P2P/Firme și stare de autentificare live) și `src/components/layout/Footer.tsx`.
- **Faza 3 — Infrastructura Supabase de la Zero, Migrații SQL & RLS (`M3.1`, `M3.2`, `M3.3`)** (`renta-backend`):
  - Clienți izolați `@supabase/ssr`: `src/lib/supabase/client.ts` (Browser), `src/lib/supabase/server.ts` (Server Components / Server Actions), `src/lib/supabase/middleware.ts` + `src/middleware.ts` (refresh sesiune și protecție rute) și `src/lib/supabase/config.ts`.
  - Tipuri TypeScript stricte în `src/lib/types/database.ts` pentru toate cele 5 tabele (`profiles`, `categories`, `listings`, `bookings`, `reviews`).
  - Migrația `supabase/migrations/001_initial_schema.sql`: tabele, constrângeri `CHECK`, secvențe automate pentru coduri de catalog (`#OBJ-0001`) și coduri de rezervare (`#REZ-0001`), trigger `handle_new_user` și seed cu cele 8 categorii standard.
  - Migrația `supabase/migrations/002_rls_and_storage.sql`: politici Row Level Security (RLS) complete pentru toate tabelele și configurare bucket-uri Supabase Storage (`listings`, `avatars`).
  - Pagina de diagnosticare `src/app/status-db/page.tsx` (`/status-db`) și ghidul pas-cu-pas `SUPABASE_SETUP_DE_LA_ZERO.md`.
- **Faza 4 — Autentificare Hibridă (P2P / Firmă) & Profil Utilizator (`M4.1`, `M4.2`, `M4.3`)** (`renta-backend` + `renta-frontend`):
  - Server Actions în `src/lib/actions/auth.ts` (`signUpAction`, `signInAction`, `signOutAction`, `updateProfileAction`) cu validare server-side completă.
  - Paginile `src/app/inregistrare/page.tsx` (cu selector interactiv Persoană Fizică P2P vs Firmă B2C și câmpuri CUI / Denumire Firmă), `src/app/login/page.tsx` și `src/app/profil/page.tsx` + `src/app/profil/ProfileForm.tsx`.

### Verificare QA & Audit Securitate (`renta-qa-tracker`)
- **TypeScript Check (`npx tsc --noEmit`)**: **0 erori** de compilare sau tipizare în întregul proiect.
- **Audit Variabile de Mediu**: Nicio cheie secretă (`SUPABASE_SERVICE_ROLE_KEY`) nu este expusă cu prefixul `NEXT_PUBLIC_`; `config.ts` gestionează sigur lipsa variabilelor fără a bloca aplicația înainte de conectarea proiectului Supabase.

### Explicație Tehnică & Decizii de Arhitectură
- **De ce s-a folosit `@supabase/ssr` cu Middleware dedicat**: În Next.js 15 App Router, Server Components nu pot scrie direct cookie-uri în timpul randării; `middleware.ts` interceptează cererile, reîmprospătează token-ul JWT în cookie-uri HTTP-only și redirecționează imediat vizitatorii neautentificați de pe rutele protejate (`/profil`, `/listarile-mele`, `/rezervarile-mele`).
- **Cum funcționează trigger-ul `handle_new_user` (`SECURITY DEFINER`)**: La înregistrarea în `auth.users`, metadatele trimise din formular (`full_name`, `user_type`, `city`, `phone`, `company_name`, `company_cui`) sunt preluate atomic de trigger-ul PostgreSQL care inserează rândul corespunzător în `public.profiles`. Astfel, nu există niciodată un utilizator autentificat fără profil valid și nu este nevoie de permisiuni publice de `INSERT` din client.
- **De ce RLS este activat din prima clipă (`002_rls_and_storage.sql`)**: Deoarece cheia `NEXT_PUBLIC_SUPABASE_ANON_KEY` este publică în browser, securitatea reală a datelor nu poate depinde doar de interfața UI. Politicile RLS garantează la nivel de motor PostgreSQL că un utilizator poate modifica exclusiv propriul profil (`auth.uid() = id`), propriile listări (`auth.uid() = owner_id`) și propriile fișiere din Storage.

---

## [v0.1.0-plan] — 2026-11-15
### Adăugat
- **Echipa de Agenți Specializați (`M0.1`)**:
  - `renta-architect` — Lead Architect & Product Orchestrator.
  - `renta-backend` — Supabase, Database & Backend Engineer.
  - `renta-frontend` — UI/UX & Frontend Engineer (direcția vizuală *„Fișă de Inventar / Atelier Contemporan"*).
  - `renta-qa-tracker` — QA, Security Reviewer & Tracker Agent.
- **Specificația Tehnică & Arhitecturală (`M0.2` — `ARCHITECTURE_SPEC.md`)**:
  - Definirea modelului hibrid al platformei: separare și filtrare nativă între **Închirieri Peer-to-Peer (Persoane Fizice)** și **Firme de Închirieri (B2C)** prin atributul `user_type` (`individual` vs `company`).
  - Proiectarea schemei PostgreSQL / Supabase pentru cele 5 entități principale (`profiles`, `categories`, `listings`, `bookings`, `reviews`), inclusiv codul tehnic automat `#OBJ-XXXX` și politicile Row Level Security (RLS).
  - Stabilirea sistemului estetic: paleta *Warm Unbleached Paper* (`#F6F4EF`), *Technical Ink* (`#141413`), *Industrial Ochre* (`#D95D24`), *Rental Forest* (`#1F5E43`), și perechea tipografică `Archivo Expanded` + `JetBrains Mono` + `Inter`.
- **Planul Operațional MVP (`M0.3` — `Prompt_RentA_MVP.md`)**:
  - Structurarea execuției în 9 faze secvențiale cu reguli stricte de validare după fiecare micro-etapă.
- **Sistemul de Tracking & Audit QA (`M0.4` — `PROGRESS_TRACKER.md` & `CHANGELOG.md`)**:
  - Inițializarea matricei de urmărire pentru micro-etapele `M0.1` – `M9.3`, cu criterii explicite de securitate și Definition of Done pentru fiecare pagină și componentă.

### Explicație Tehnică & Decizii de Arhitectură
- **De ce model hibrid într-o singură schemă de listări (`listings` + `profiles.user_type`)**: Evită duplicarea tabelelor și a logicii de rezervare, permițând atât afișarea separată în tab-urile principale (Peer-to-Peer vs Firme), cât și căutarea unificată în catalog cu filtre SQL rapide.
- **De ce validare obligatorie prin `renta-qa-tracker` după fiecare micro-etapă**: Previne acumularea erorilor de tipuri TypeScript, a breșelor de securitate în Server Actions / RLS și garantează trasabilitatea completă a proiectului.
