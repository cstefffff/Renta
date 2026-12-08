/**
 * ============================================================================
 * RentA (Faza 21 / M21.1) — Ținte Master KPI & Contracte de Tipuri
 * (`lib/admin/kpi-targets.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Analog unei clase de constante `final class KpiBenchmarks` + DTO-uri
 *   imutabile bazate strict pe specificația `ADMIN_KPI_SPEC.md` (Scenariul
 *   Supply-First: 6 orașe în Anul 1 -> Național în Anul 3).
 * - Toate sumele din baza de date sunt în RON; conversia duală folosește
 *   convenția de business `1 € = 5 RON`.
 */

export const EUR_TO_RON_RATE = 5;

export type KpiHealthStatus = "green" | "yellow" | "red";
export type AdsReadinessStatus = "ready" | "almost" | "building";
export type KpiPeriodKey = "7d" | "mtd" | "30d" | "ytd" | "all";
export type KpiTargetYear = 1 | 2 | 3;

export interface AnnualKpiTarget {
  year: KpiTargetYear;
  label: string;
  scopeLabel: string;
  activeB2cCompaniesMin: number;
  activeB2cCompaniesTarget: number;
  activeListingsTarget: number;
  completedBookingsPerYear: number;
  completedBookingsPerMonth: number;
  aovRonTarget: number;
  gmvRonAnnualTarget: number;
  gmvRonMonthlyTarget: number;
  effectiveTakeRatePctTarget: number;
  platformRevenueRonAnnualTarget: number;
  platformRevenueRonMonthlyTarget: number;
  grossMarginPctTarget: number;
  ebitdaRonAnnualTarget: number;
}

/**
 * Țintele Master pe 3 Ani din `ADMIN_KPI_SPEC.md` (Secțiunea 1).
 */
export const KPI_THREE_YEAR_TARGETS: Readonly<
  Record<KpiTargetYear, AnnualKpiTarget>
> = {
  1: {
    year: 1,
    label: "Anul 1",
    scopeLabel: "6 orașe progresiv",
    activeB2cCompaniesMin: 45,
    activeB2cCompaniesTarget: 60,
    activeListingsTarget: 1_300,
    completedBookingsPerYear: 2_500,
    completedBookingsPerMonth: 208,
    aovRonTarget: 270,
    gmvRonAnnualTarget: 675_000,
    gmvRonMonthlyTarget: 56_250,
    effectiveTakeRatePctTarget: 12,
    platformRevenueRonAnnualTarget: 81_000,
    platformRevenueRonMonthlyTarget: 6_750,
    grossMarginPctTarget: 60,
    ebitdaRonAnnualTarget: -17_000,
  },
  2: {
    year: 2,
    label: "Anul 2",
    scopeLabel: "6–8 orașe mature",
    activeB2cCompaniesMin: 150,
    activeB2cCompaniesTarget: 150,
    activeListingsTarget: 5_000,
    completedBookingsPerYear: 14_000,
    completedBookingsPerMonth: 1_167,
    aovRonTarget: 290,
    gmvRonAnnualTarget: 4_060_000,
    gmvRonMonthlyTarget: 338_333,
    effectiveTakeRatePctTarget: 15,
    platformRevenueRonAnnualTarget: 650_000,
    platformRevenueRonMonthlyTarget: 54_167,
    grossMarginPctTarget: 61,
    ebitdaRonAnnualTarget: 125_000,
  },
  3: {
    year: 3,
    label: "Anul 3",
    scopeLabel: "Top 10–12 orașe",
    activeB2cCompaniesMin: 350,
    activeB2cCompaniesTarget: 350,
    activeListingsTarget: 14_000,
    completedBookingsPerYear: 38_000,
    completedBookingsPerMonth: 3_167,
    aovRonTarget: 300,
    gmvRonAnnualTarget: 11_400_000,
    gmvRonMonthlyTarget: 950_000,
    effectiveTakeRatePctTarget: 16,
    platformRevenueRonAnnualTarget: 2_100_000,
    platformRevenueRonMonthlyTarget: 175_000,
    grossMarginPctTarget: 62,
    ebitdaRonAnnualTarget: 450_000,
  },
} as const;

/**
 * Praguri Strategice & Unit Economics din `ADMIN_KPI_SPEC.md`.
 */
export const KPI_MILESTONES = {
  /** Break-Even Operațional: 600 rezervări finalizate / lună (~20 / zi) */
  BREAKEVEN_BOOKINGS_PER_MONTH: 600,
  /** Costuri fixe + marketing + 1 om suport implicite pentru simulatorul OpEx */
  DEFAULT_MONTHLY_FIXED_OPEX_RON: 10_000,
  DEFAULT_MONTHLY_MARKETING_BUDGET_RON: 5_000,
  /** Prag pregătire asigurare embedded (Omocom / Wakam / Broker RO) */
  INSURANCE_ANNUAL_BOOKINGS_TARGET: 2_500,
  INSURANCE_MONTHLY_RUNRATE_TARGET: 500,
  INSURANCE_MAX_LOSS_RATIO_PCT: 2.0,
  INSURANCE_MIN_HANDOVER_PROOF_PCT: 90.0,
  /** Parametri Unit Economics per rezervare (Secțiunea 2) */
  STRIPE_VARIABLE_FEE_RATE: 0.015,
  STRIPE_FIXED_FEE_RON: 1.25,
  DAMAGE_PROVISION_RATE: 0.04,
  KYC_AMORTIZED_COST_RON: 2.5,
  /** Praguri Radar Orașe Supply-First (Secțiunea 3) */
  CITY_READY_LISTINGS: 80,
  CITY_ALMOST_LISTINGS: 50,
  CITY_READY_B2C: 5,
  CITY_ALMOST_B2C: 3,
} as const;

/**
 * Cele 6 hub-uri urbane prioritare pentru lansarea Supply-First (Anul 1).
 */
export const SUPPLY_FIRST_CORE_CITIES: readonly string[] = [
  "București",
  "Cluj-Napoca",
  "Timișoara",
  "Iași",
  "Brașov",
  "Constanța",
] as const;

export const KPI_PERIOD_OPTIONS: ReadonlyArray<{
  key: KpiPeriodKey;
  label: string;
  shortLabel: string;
  daysApprox: number | null;
}> = [
  { key: "7d", label: "Ultimele 7 zile", shortLabel: "7 zile", daysApprox: 7 },
  { key: "mtd", label: "Luna curentă", shortLabel: "Luna curentă", daysApprox: 30 },
  { key: "30d", label: "Ultimele 30 zile", shortLabel: "30 zile", daysApprox: 30 },
  { key: "ytd", label: "Anul curent", shortLabel: "Anul curent", daysApprox: 365 },
  { key: "all", label: "Total istoric", shortLabel: "Istoric", daysApprox: null },
] as const;

export interface CityLiquidityRow {
  city: string;
  isCoreHub: boolean;
  activeListings: number;
  activeB2cCompanies: number;
  bookingsLast30d: number;
  gmvLast30dRon: number;
  utilizationRatePct: number;
  acceptanceRatePct: number;
  b2cGmvSharePct: number;
  adsReadiness: AdsReadinessStatus;
}

export interface InsuranceReadinessCheck {
  volumePassed: boolean;
  annualizedBookings: number;
  last30dBookings: number;
  lossRatioPassed: boolean;
  handoverProofPassed: boolean;
  passedCount: number; // 0..3
  status: KpiHealthStatus;
}

export interface AdminKpiSnapshot {
  periodKey: KpiPeriodKey;
  periodDays: 7 | 30 | 90 | 365;
  targetYear: KpiTargetYear;

  // === Grupa 1: Financiari & Unit Economics ===
  gmvRon: number;
  gmvTargetForPeriodRon: number;
  gmvProgressPct: number;
  gmvStatus: KpiHealthStatus;
  gmvMomDeltaPct: number | null;

  platformRevenueRon: number;
  revenueTargetForPeriodRon: number;
  revenueProgressPct: number;
  revenueStatus: KpiHealthStatus;

  effectiveTakeRatePct: number;
  takeRateStatus: KpiHealthStatus;

  aovRon: number;
  aovStatus: KpiHealthStatus;
  aovP2pRon: number;
  aovB2cRon: number;
  aovSplitStatus: KpiHealthStatus;

  completedBookingsCount: number;
  confirmedOrCompletedCount: number;
  completedBookingsLast30d: number;
  estimatedContributionMarginPerBookingRon: number;
  estimatedGrossMarginPct: number;
  unitMarginStatus: KpiHealthStatus;

  breakevenProgressPct: number;
  breakevenStatus: KpiHealthStatus;

  // === Grupa 3: Risc, Fraudă & Pregătire Asigurare Embedded ===
  disputesCountInPeriod: number;
  disputeRatePct: number;
  disputeRateStatus: KpiHealthStatus;

  disputeLossRon: number;
  estimatedLossRatioPct: number;
  lossRatioStatus: KpiHealthStatus;

  verifiedPhonePct: number;
  verifiedBusinessKybPct: number;
  verifiedUsersStatus: KpiHealthStatus;

  completedWithBothHandoverProofs: number;
  completedWithAnyHandoverProof: number;
  handoverProofPct: number;
  handoverProofStatus: KpiHealthStatus;

  insuranceReadinessPassed: number; // 0..3
  insuranceReadiness: InsuranceReadinessCheck;

  // === Grupa 4: Creștere, Retenție & Experiență ===
  repeatRenterRatePct: number;
  repeatRentersCount: number;
  uniqueRentersCount: number;
  repeatRenterStatus: KpiHealthStatus;

  crossSideConversionPct: number;
  crossSideUsersCount: number;
  crossSideStatus: KpiHealthStatus;

  avgOwnerResponseHours: number | null;
  responseTimeStatus: KpiHealthStatus;

  avgRating: number;
  reviewsCount: number;
  ratingStatus: KpiHealthStatus;

  b2cGmvSharePct: number;
  p2pGmvSharePct: number;
  newRentersWithBookingLast30d: number;

  // === Stoc & Ofertanți curente (pentru comparație cu Țintele Master 3 Ani) ===
  totalActiveListings: number;
  totalActiveB2cCompanies: number;

  // === Grupa 2: Radar Orașe Supply-First ===
  cities: CityLiquidityRow[];
}

/**
 * Datele brute minimaliste extrase pe server din Supabase pentru calculul KPI.
 * Nu conține PII sensibil (fără email, telefon, CUI sau note admin).
 */
export interface RawKpiProfile {
  id: string;
  account_type: "individual" | "company";
  phone_verified: boolean;
  kyb_verified: boolean;
  created_at: string;
}

export interface RawKpiListing {
  id: string;
  owner_id: string;
  city: string;
  status: string;
  created_at: string;
}

export interface RawKpiBooking {
  id: string;
  listing_id: string;
  renter_id: string;
  owner_id: string;
  total_price_ron: number;
  platform_fee_ron: number;
  status: string;
  created_at: string;
  updated_at: string | null;
}

export interface RawKpiDispute {
  id: string;
  booking_id: string;
  status: string;
  claimed_amount_ron: number;
  resolved_amount_ron: number | null;
  created_at: string;
}

export interface RawKpiHandoverProof {
  booking_id: string;
  phase: "checkin" | "checkout";
}

export interface RawKpiReview {
  rating: number;
  created_at: string;
}

export interface AdminFinancialKpiDataset {
  authorized: boolean;
  generatedAt: string;
  profiles: RawKpiProfile[];
  listings: RawKpiListing[];
  bookings: RawKpiBooking[];
  disputes: RawKpiDispute[];
  handoverProofs: RawKpiHandoverProof[];
  reviews: RawKpiReview[];
}

/**
 * Metadate explicative pentru tooltip-urile interactive ale fiecărui KPI
 * (Nume complet + explicație scurtă de business + formulă de calcul).
 */
export interface KpiDefinitionMeta {
  code: string;
  fullName: string;
  description: string;
  formula: string;
}

export type KpiDefinitionKey =
  | "FIN_GMV"
  | "FIN_REV"
  | "FIN_BREAKEVEN_PCT"
  | "FIN_TAKE_RATE"
  | "FIN_AOV"
  | "FIN_UNIT_MARGIN"
  | "FIN_AOV_SPLIT"
  | "CITY_SUPPLY"
  | "CITY_B2C"
  | "CITY_UTIL"
  | "CITY_ACCEPT_RATE"
  | "CITY_GMV_30D"
  | "CITY_MIX"
  | "CITY_ADS_READY"
  | "RISK_INSURANCE_READY"
  | "RISK_DISPUTE_RATE"
  | "RISK_LOSS_RATIO"
  | "RISK_VERIFIED_USERS"
  | "RISK_HANDOVER_PROOF"
  | "GROWTH_REPEAT_RENTER"
  | "GROWTH_CROSS_SIDE"
  | "OPS_RESPONSE_TIME"
  | "OPS_RATING_AVG"
  | "FIN_EBITDA_SIM"
  | "MKT_CAC_EST"
  | "FIN_BREAKEVEN_OPEX";

export const KPI_DEFINITIONS: Readonly<
  Record<KpiDefinitionKey, KpiDefinitionMeta>
> = {
  FIN_GMV: {
    code: "FIN_GMV",
    fullName: "Gross Merchandise Value (Volum Brut Tranzacționat)",
    description:
      "Valoarea totală a închirierilor confirmate și finalizate prin platformă în intervalul selectat, înainte de deducerea comisioanelor.",
    formula: "SUM(total_price_ron) pentru status ∈ {confirmed, completed}",
  },
  FIN_REV: {
    code: "FIN_REV",
    fullName: "Venit Net Platformă (Net Platform Revenue)",
    description:
      "Comisionul efectiv încasat de RentA din rezervările finalizate în intervalul ales (venitul real al SRL-ului).",
    formula: "SUM(platform_fee_ron) pentru status = completed",
  },
  FIN_BREAKEVEN_PCT: {
    code: "FIN_BREAKEVEN_PCT",
    fullName: "Progres Break-Even Operațional (Prag 600 rez./lună)",
    description:
      "Cât la sută din pragul lunar de autofinanțare (~15.000 RON/lună costuri fixe + suport la ~25 RON marjă/rezervare) a fost atins în ultimele 30 de zile.",
    formula: "(Rezervări finalizate ultimele 30z / 600) × 100",
  },
  FIN_TAKE_RATE: {
    code: "FIN_TAKE_RATE",
    fullName: "Take Rate Efectiv (Rată de Monetizare)",
    description:
      "Procentul real păstrat de RentA din volumul total tranzacționat (GMV) în perioada selectată.",
    formula: "(Venit Net Platformă / GMV) × 100",
  },
  FIN_AOV: {
    code: "FIN_AOV",
    fullName: "Average Order Value (Valoare Medie pe Rezervare)",
    description:
      "Valoarea medie în RON a unei rezervări confirmate sau finalizate; determină cât comision produce fiecare tranzacție.",
    formula: "GMV / Nr. rezervări confirmate sau finalizate",
  },
  FIN_UNIT_MARGIN: {
    code: "FIN_UNIT_MARGIN",
    fullName: "Marjă de Contribuție Estimată per Rezervare",
    description:
      "Profitul unitar rămas din comisionul unei rezervări după scăderea costurilor variabile (Stripe, provizion daune și verificare KYC).",
    formula:
      "Venit mediu/rez − (1,5%×AOV + 1,25 RON Stripe) − (4%×AOV daune) − 2,5 RON KYC",
  },
  FIN_AOV_SPLIT: {
    code: "FIN_AOV_SPLIT",
    fullName: "AOV Segmentat P2P vs. B2C",
    description:
      "Compară valoarea medie a coșului pentru persoane fizice (P2P, țintă ≥ 180 RON) față de firme de închirieri (B2C, țintă ≥ 400 RON).",
    formula: "GMV_segment / Nr. rezervări_segment (individual vs. company)",
  },
  CITY_SUPPLY: {
    code: "CITY_SUPPLY",
    fullName: "Stoc Activ pe Oraș (Obiecte Disponibile)",
    description:
      "Numărul total de echipamente cu status activ listate în oraș; pragul de pornire Ads este ≥ 80 obiecte.",
    formula: "COUNT(listings) cu status = available în oraș",
  },
  CITY_B2C: {
    code: "CITY_B2C",
    fullName: "Firme B2C Active pe Oraș (Ancore de Stoc)",
    description:
      "Numărul de firme de închirieri distincte cu cel puțin un obiect activ în oraș; pragul Supply-First este ≥ 5 firme.",
    formula: "COUNT(DISTINCT owner_id) unde account_type = company și status = available",
  },
  CITY_UTIL: {
    code: "CITY_UTIL",
    fullName: "Rată de Utilizare a Inventarului (30 zile)",
    description:
      "Procentul din obiectele active ale orașului care au avut cel puțin o rezervare confirmată sau finalizată în ultimele 30 de zile.",
    formula: "(Obiecte distincte rezervate în 30z / Obiecte active) × 100",
  },
  CITY_ACCEPT_RATE: {
    code: "CITY_ACCEPT_RATE",
    fullName: "Rată de Acceptare a Cererilor pe Oraș",
    description:
      "Procentul de cereri de rezervare (neanulate de chiriaș) care au fost acceptate/finalizate de ofertanții din oraș.",
    formula: "(Rez. confirmed + completed / Total cereri neanulate) × 100",
  },
  CITY_GMV_30D: {
    code: "CITY_GMV_30D",
    fullName: "GMV Local pe Ultimele 30 de Zile",
    description:
      "Volumul brut tranzacționat generat de echipamentele din acest oraș în ultimele 30 de zile.",
    formula: "SUM(total_price_ron) în ultimele 30z, status ∈ {confirmed, completed}",
  },
  CITY_MIX: {
    code: "CITY_MIX",
    fullName: "Mix GMV B2C vs. P2P",
    description:
      "Ponderea din GMV adusă de firmele B2C (țintă optimă: 35–55% B2C pentru echilibru între volum și marjă).",
    formula: "(GMV generat de firme B2C / GMV Total) × 100",
  },
  CITY_ADS_READY: {
    code: "CITY_ADS_READY",
    fullName: "Status Pregătire Reclame Plătite (Prag Ads)",
    description:
      "Indică dacă orașul are suficient stoc local pentru a porni campanii plătite fără a irosi bugetul pe căutări goale.",
    formula: "Gata de Ads dacă Obiecte ≥ 80 ȘI Firme B2C ≥ 5 (Aproape: ≥ 50 sau ≥ 3)",
  },
  RISK_INSURANCE_READY: {
    code: "RISK_INSURANCE_READY",
    fullName: "Scor Pregătire Asigurare Embedded (0–3)",
    description:
      "Verifică cele 3 criterii cerute de asigurători (Omocom, Wakam, Allianz) pentru a activa polița integrată și a elimina garanția blocată.",
    formula:
      "Criterii bifate: Volum ≥ 2.500/an (sau ≥ 500/lună) + Loss Ratio < 2% + Poze ≥ 90%",
  },
  RISK_DISPUTE_RATE: {
    code: "RISK_DISPUTE_RATE",
    fullName: "Rată de Dispute",
    description:
      "Procentul de rezervări încheiate care au ajuns în dispută (deteriorare, accesorii lipsă, întârziere); țintă sănătoasă < 1,5%.",
    formula: "(Nr. dispute deschise / Nr. rezervări finalizate sau în dispută) × 100",
  },
  RISK_LOSS_RATIO: {
    code: "RISK_LOSS_RATIO",
    fullName: "Loss Ratio Estimat (Rată de Daunalitate)",
    description:
      "Valoarea daunelor/rambursărilor soluționate din dispute raportată la GMV-ul total; trebuie menținută sub 2% pentru asigurători.",
    formula: "(SUM(daune soluționate în dispute) / GMV) × 100",
  },
  RISK_VERIFIED_USERS: {
    code: "RISK_VERIFIED_USERS",
    fullName: "Acoperire Verificare Identitate (Telefon & KYB)",
    description:
      "Procentul de utilizatori cu telefon verificat prin OTP și ponderea firmelor B2C verificate KYB/ANAF; țintă ≥ 90%.",
    formula: "(Profiluri cu phone_verified / Total profiluri) × 100",
  },
  RISK_HANDOVER_PROOF: {
    code: "RISK_HANDOVER_PROOF",
    fullName: "Dovadă Completă Predare & Primire (Check-in / Check-out)",
    description:
      "Procentul de rezervări finalizate care au fotografii doveditoare încărcate atât la predare (check-in), cât și la returnare (check-out).",
    formula: "(Rez. finalizate cu poze checkin ȘI checkout / Total rez. finalizate) × 100",
  },
  GROWTH_REPEAT_RENTER: {
    code: "GROWTH_REPEAT_RENTER",
    fullName: "Rată de Repetitivitate Chiriași (Repeat Renter Rate)",
    description:
      "Procentul de chiriași unici care au finalizat cel puțin 2 închirieri pe platformă; măsoară retenția organică și LTV-ul.",
    formula: "(Chiriași unici cu ≥ 2 rez. finalizate / Total chiriași unici finalizați) × 100",
  },
  GROWTH_CROSS_SIDE: {
    code: "GROWTH_CROSS_SIDE",
    fullName: "Rată de Conversie Cross-Side (Chiriaș → Ofertant)",
    description:
      "Procentul de utilizatori care au închiriat cel puțin un obiect și apoi și-au listat propriile echipamente pe RentA (efect de rețea).",
    formula: "(Utilizatori care sunt și chiriași și ofertanți / Total chiriași) × 100",
  },
  OPS_RESPONSE_TIME: {
    code: "OPS_RESPONSE_TIME",
    fullName: "Timp Mediu de Răspuns al Ofertantului",
    description:
      "Durata medie (în ore) din momentul trimiterii cererii de rezervare până la confirmare sau respingere; țintă < 4 ore.",
    formula: "AVG(updated_at − created_at) în ore pentru status ∈ {confirmed, rejected}",
  },
  OPS_RATING_AVG: {
    code: "OPS_RATING_AVG",
    fullName: "Rating Mediu al Platformei",
    description:
      "Media notelor acordate în recenziile verificate după închirieri finalizate; reflectă calitatea experienței (țintă ≥ 4,6 / 5).",
    formula: "SUM(reviews.rating) / COUNT(reviews)",
  },
  FIN_EBITDA_SIM: {
    code: "FIN_EBITDA_SIM",
    fullName: "EBITDA Estimat Lunar (Profit Operațional)",
    description:
      "Profitul (sau investiția netă) operațional estimat pe 30 de zile după scăderea costurilor fixe și a bugetului de marketing din contribuția totală.",
    formula: "(Rez. finalizate 30z × Marjă/rez.) − (OpEx Fix + Buget Marketing)",
  },
  MKT_CAC_EST: {
    code: "MKT_CAC_EST",
    fullName: "Cost de Achiziție Client Estimat (CAC)",
    description:
      "Suma medie cheltuită în marketing pentru a aduce un chiriaș nou care face prima rezervare în ultimele 30 de zile; țintă ≤ 30 RON.",
    formula: "Buget Marketing Lunar / Chiriași noi cu prima rezervare în 30z",
  },
  FIN_BREAKEVEN_OPEX: {
    code: "FIN_BREAKEVEN_OPEX",
    fullName: "Prag Break-Even la OpEx-ul Curent",
    description:
      "Numărul minim de rezervări finalizate pe lună necesare pentru a acoperi integral costurile fixe + marketing introduse în simulator.",
    formula: "CEIL((OpEx Fix + Buget Marketing) / Marjă de Contribuție per Rezervare)",
  },
} as const;
