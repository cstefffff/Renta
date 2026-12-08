# Specificație KPI de Business — Panoul de Admin RentA (`/admin`)

Acest document definește toți indicatorii cheie de performanță (**KPI**) bazați pe proiecția financiară **RentA (Scenariul Supply-First — 6 orașe în Anul 1 → Național în Anul 3)**, pregătiți pentru implementare în timp real în panoul de administrare (`/admin`).

> **Convenție curs:** `1 € = 5 RON` (toate calculele live din baza de date se fac în `RON` și se pot afișa dual `RON / €`).

---

## 1. Ținte Master pe 3 Ani (Benchmark-uri pentru Barele de Progres din `/admin`)

Aceste valori pot fi salvate direct ca structură de constante în `lib/admin/kpi-targets.ts` pentru a compara cifrele reale din Supabase cu planul de business.

| Indicator KPI | Anul 1 *(6 orașe progresiv)* | Anul 2 *(6–8 orașe mature)* | Anul 3 *(Top 10–12 orașe)* | Prag Alertă 🔴 |
| :--- | :---: | :---: | :---: | :---: |
| **Firme B2C active** | 45 – 60 | 150 | 350 | < 50% din ținta lunară |
| **Obiecte active listate** | 1.300 | 5.000 | 14.000 | < 50 obiecte/oraș activ |
| **Rezervări finalizate / an** | **2.500** *(~208/lună)* | **14.000** *(~1.167/lună)* | **38.000** *(~3.167/lună)* | < 100/lună (după L6) |
| **AOV mediu** *(Valoare medie rezervare)* | 270 RON | 290 RON | 300 RON | < 150 RON |
| **GMV (Volum brut tranzacționat)** | **675.000 RON** *(135k €)* | **4.060.000 RON** *(812k €)* | **11.400.000 RON** *(2,28M €)* | Scădere MoM > 15% |
| **Take Rate efectiv** *(Comision + Protecție)* | 12% | 15% | 16% | < 10% |
| **Venit Total RentA** | **81.000 RON** *(16,2k €)* | **650.000 RON** *(130k €)* | **2.100.000 RON** *(420k €)* | — |
| **Marjă Brută (% din venit)** | ~60% | ~61% | ~62% | < 50% |
| **Profit Operațional (EBITDA)** | -17.000 RON *(-3,4k €)* | +125.000 RON *(+25k €)* | +450.000 RON *(+90k €)* | — |

### Praguri Strategice (Milestones urmărite ca Progress Bars în `/admin`)
1. **Prag Break-Even Operațional:** **600 rezervări finalizate / lună** (~20 rezervări / zi) la o marjă netă medie de ~25 RON/rezervare (acoperă ~15.000 RON/lună costuri fixe + marketing + 1 om suport).
2. **Prag Pregătire Asigurare Embedded (Omocom / Wakam / Broker RO):**
   - Volum: **≥ 2.500 rezervări / an** (sau **≥ 500 rezervări / lună** trend curent)
   - Risc: **Loss Ratio < 2%** și **rată de completare poze predare/primire > 90%**.

---

## 2. Grupa 1 — KPI Financiari & Unit Economics (Live din DB)

Acești indicatori se calculează pe intervale selectabile în `/admin` (**Ultimele 7 zile**, **Luna curentă**, **Ultimele 30 zile**, **Anul curent**, **Total istoric**).

| Cod KPI | Denumire în UI | Formulă de calcul (Supabase / PostgreSQL) | Țintă 🟢 | Atenție 🟡 | Critic 🔴 |
| :--- | :--- | :--- | :---: | :---: | :---: |
| `FIN_GMV` | **GMV (Volum Brut)** | `SUM(total_price_ron)` din `bookings` unde `status IN ('confirmed', 'completed')` | ≥ 100% țintă lunară | 70–99% | < 70% |
| `FIN_REV` | **Venit Net Platformă** | `SUM(platform_fee_ron)` din `bookings` unde `status = 'completed'` (+ taxe protecție / boost când sunt active) | ≥ 100% țintă lunară | 70–99% | < 70% |
| `FIN_TAKE_RATE` | **Take Rate Efectiv (%)** | `(Venit Net Platformă / GMV) * 100` | ≥ 15% | 10% – 14,9% | < 10% |
| `FIN_AOV` | **AOV (Valoare Medie)** | `AVG(total_price_ron)` din `bookings` unde `status IN ('confirmed', 'completed')` | ≥ 270 RON | 180 – 269 RON | < 180 RON |
| `FIN_AOV_SPLIT` | **AOV P2P vs. B2C** | `AVG(total_price_ron)` grupat după `owner.account_type` (`individual` vs. `company`) | P2P ≥ 180 RON, B2C ≥ 400 RON | Sub medie pe unul din segmente | Ambele sub prag |
| `FIN_UNIT_MARGIN` | **Marjă / Rezervare (Est.)** | `Venit mediu/rez - (1.5% * AOV + 1.25 RON Stripe) - (4% * AOV provizion daune) - 2.5 RON KYC` | ≥ 24 RON (~55%) | 15 – 23 RON | < 15 RON |
| `FIN_BREAKEVEN_PCT` | **Progres Break-Even** | `(Rezervări finalizate ultimele 30 zile / 600) * 100` | ≥ 100% | 50% – 99% | < 50% |

---

## 3. Grupa 2 — Radarul de Lichiditate pe Orașe („Supply-First”)

Esențial pentru extinderea în cele 6 hub-uri urbane (**București, Cluj-Napoca, Timișoara, Iași, Brașov, Constanța**). Panoul `/admin` afișează un tabel live grupat pe `listings.city` care îți spune exact **când să pornești reclamele plătite (Ads)** într-un oraș.

| Cod KPI | Denumire în UI | Formulă de calcul | Status „Prag de Aprindere Ads” |
| :--- | :--- | :--- | :--- |
| `CITY_SUPPLY` | **Obiecte Active / Oraș** | `COUNT(*)` din `listings` unde `status = 'available'` grupat pe `city` | 🔴 `< 50` (În pregătire) · 🟡 `50–79` (Aproape gata) · 🟢 `≥ 80` (**Gata de Ads**) |
| `CITY_B2C` | **Firme B2C / Oraș** | `COUNT(DISTINCT owner_id)` din `listings` join `profiles` unde `account_type = 'company'` | 🔴 `< 3` · 🟡 `3–4` · 🟢 `≥ 5` firme ancoră |
| `CITY_UTIL` | **Utilizare Inventar (%)** | `(Obiecte distincte cu ≥ 1 rezervare în 30 zile / Obiecte active) * 100` | 🟢 `≥ 25%` · 🟡 `10–24%` · 🔴 `< 10%` |
| `CITY_ACCEPT_RATE` | **Rată Acceptare Cereri (%)** | `COUNT(status IN ('confirmed','completed')) / COUNT(status != 'cancelled') * 100` | 🟢 `≥ 70%` · 🟡 `50–69%` · 🔴 `< 50%` |
| `CITY_MIX` | **Mix GMV B2C vs. P2P** | Ponderea `total_price_ron` pe `owner.account_type` | 🟢 B2C 35–55% / P2P 45–65% |

---

## 4. Grupa 3 — KPI de Risc, Fraudă & Pregătire Asigurare Embedded

Aceste cifre sunt cele pe care le vei arăta asigurătorilor (**Omocom, Wakam, bsurance** sau brokerilor locali **Allianz-Țiriac / Groupama**) pentru a elimina garanția blocată de utilizator.

| Cod KPI | Denumire în UI | Formulă de calcul | Țintă 🟢 | Atenție 🟡 | Critic 🔴 |
| :--- | :--- | :--- | :---: | :---: | :---: |
| `RISK_DISPUTE_RATE` | **Rată de Dispute (%)** | `(COUNT(disputes) / COUNT(bookings completed + disputed)) * 100` | < 1,5% | 1,5% – 3% | > 3% |
| `RISK_LOSS_RATIO` | **Loss Ratio Estimat (%)** | `(SUM(valoare daune/rambursări din dispute pierdute) / GMV) * 100` | **< 2,0%** | 2,0% – 3,0% | **> 3,0%** *(erodează profitul)* |
| `RISK_VERIFIED_USERS` | **Acoperire Verificare (%)** | `% profiluri active cu phone_verified = true` (și `kyb_verified = true` la firme) | ≥ 90% | 70% – 89% | < 70% |
| `RISK_HANDOVER_PROOF` | **Dovadă Predare/Primire (%)** | `% rezervări finalizate care au poze de predare și primire încărcate` | ≥ 90% | 75% – 89% | < 75% |
| `RISK_INSURANCE_READY` | **Scor Pregătire Asigurare** | Indice compozit: Volum anualizat ≥ 2.500 + Loss Ratio < 2% + Handover ≥ 90% | 3/3 îndeplinite | 2/3 îndeplinite | 0–1/3 |

---

## 5. Grupa 4 — KPI de Creștere, Retenție & Experiență

| Cod KPI | Denumire în UI | Formulă de calcul | Țintă 🟢 | Atenție 🟡 | Critic 🔴 |
| :--- | :--- | :--- | :---: | :---: | :---: |
| `GROWTH_REPEAT_RENTER` | **Rată Repetitivitate Chiriași (%)** | `(Chiriași cu ≥ 2 rezervări finalizate / Total chiriași unici) * 100` | ≥ 30% | 15% – 29% | < 15% |
| `GROWTH_CROSS_SIDE` | **Conversie Chiriaș → Ofertant (%)** | `% utilizatori care au fost chiriași și au listat ulterior ≥ 1 obiect` | ≥ 10% | 5% – 9% | < 5% |
| `OPS_RESPONSE_TIME` | **Timp Mediu Răspuns Ofertant** | Media timpului între `bookings.created_at` și trecerea în `confirmed`/`rejected` | < 4 ore | 4 – 12 ore | > 12 ore |
| `OPS_RATING_AVG` | **Rating Mediu Platformă** | `AVG(rating)` din tabelul `reviews` | ≥ 4,6 ★ | 4,2 – 4,5 ★ | < 4,2 ★ |
| `MKT_CAC_EST` | **CAC Estimat** *(opțional manual)* | `Buget Marketing Lunar (introdus în Admin) / Utilizatori noi cu ≥ 1 rezervare` | ≤ 30 RON (~6 €) | 31 – 50 RON | > 50 RON |

---

## 6. Structură Propustă pentru Implementare în Cod (`/admin`)

### 6.1 Contract TypeScript (`lib/types/database.ts` sau `lib/admin/kpi-types.ts`)
```ts
export type KpiHealthStatus = "green" | "yellow" | "red";

export interface CityLiquidityRow {
  city: string;
  activeListings: number;
  activeB2cCompanies: number;
  bookingsLast30d: number;
  gmvLast30dRon: number;
  utilizationRatePct: number;
  acceptanceRatePct: number;
  adsReadiness: "ready" | "almost" | "building"; // >=80 objs & >=5 B2C -> ready
}

export interface AdminKpiSnapshot {
  periodDays: 7 | 30 | 90 | 365;
  // Financiari
  gmvRon: number;
  platformRevenueRon: number;
  effectiveTakeRatePct: number;
  aovRon: number;
  aovP2pRon: number;
  aovB2cRon: number;
  completedBookingsCount: number;
  estimatedContributionMarginPerBookingRon: number;
  breakevenProgressPct: number; // raportat la 600 rez/lună
  // Risc & Asigurare
  disputeRatePct: number;
  estimatedLossRatioPct: number;
  verifiedPhonePct: number;
  handoverProofPct: number;
  insuranceReadinessPassed: number; // 0..3
  // Creștere & Retenție
  repeatRenterRatePct: number;
  avgRating: number;
  b2cGmvSharePct: number;
  // Radar Orașe
  cities: CityLiquidityRow[];
}
```

### 6.2 Recomandare de Layout în Tab-ul „KPI & Business” din `/admin`
1. **Rândul 1 (4 Carduri North Star):** `GMV Lunar`, `Venit Net Platformă`, `Rezervări Finalizate (cu bară Break-Even 600/lună)`, `Take Rate & AOV`.
2. **Rândul 2 (Radarul de Orașe — Tabel Supply-First):** Lista celor 6 hub-uri cu badge colorat (`Gata de Ads` / `Aproape gata` / `În pregătire`), număr firme B2C, obiecte active și GMV.
3. **Rândul 3 (Panou Risc & Pregătire Asigurare Embedded):** `Dispute Rate`, `Loss Ratio` (prag < 2%), `% Poze Predare/Primire`, `% Utilizatori Verificați` + indicatorul de progres spre **2.500 rezervări/an**.
4. **Rândul 4 (Retenție & Simulator OpEx):** `Rată Repetitivitate`, `Mix P2P vs. B2C`, `Rating Mediu` + un câmp simplu în `platform_settings` unde poți trece bugetul lunar de marketing/OpEx ca panoul să calculeze automat **EBITDA estimat** și **CAC** în timp real.
