import { normalizeCityKey } from "@/lib/constants/romania-map";
import {
  EUR_TO_RON_RATE,
  KPI_MILESTONES,
  KPI_THREE_YEAR_TARGETS,
  SUPPLY_FIRST_CORE_CITIES,
  type AdminFinancialKpiDataset,
  type AdminKpiSnapshot,
  type AdsReadinessStatus,
  type CityLiquidityRow,
  type KpiHealthStatus,
  type KpiPeriodKey,
  type KpiTargetYear,
} from "@/lib/admin/kpi-targets";

/**
 * ============================================================================
 * RentA (Faza 21 / M21.1) — Motor Pur de Calcul KPI Financiari & Unit Economics
 * (`lib/admin/kpi-calculator.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Modul 100% pur și determinist (fără apeluri DB sau rețea, echivalentul unui
 *   serviciu static `AdminKpiEngine` în Java) -> ușor de testat unitar cu Vitest
 *   și instantaneu (0ms) la schimbarea intervalului (7z / Luna / 30z / An / Istoric)
 *   direct în panoul `/admin`.
 * - Implementează exact formulele din `ADMIN_KPI_SPEC.md` (Grupele 1–4 + Simulator
 *   OpEx / CAC / EBITDA).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function safeParseMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function ronToEur(amountRon: number): number {
  return round2(amountRon / EUR_TO_RON_RATE);
}

/**
 * Calculează limita de start (ms UTC) pentru intervalul selectat și numărul
 * echivalent de zile (pentru scalarea proporțională a țintelor financiare).
 */
export function resolvePeriodWindow(
  periodKey: KpiPeriodKey,
  nowMs: number
): { startMs: number | null; periodDays: 7 | 30 | 90 | 365; scaleMonths: number } {
  const nowDate = new Date(nowMs);
  switch (periodKey) {
    case "7d":
      return {
        startMs: nowMs - 7 * DAY_MS,
        periodDays: 7,
        scaleMonths: 7 / 30,
      };
    case "mtd": {
      const startOfMonth = Date.UTC(
        nowDate.getUTCFullYear(),
        nowDate.getUTCMonth(),
        1
      );
      const elapsedDays = Math.max(1, (nowMs - startOfMonth) / DAY_MS);
      return {
        startMs: startOfMonth,
        periodDays: 30,
        scaleMonths: Math.min(1, elapsedDays / 30),
      };
    }
    case "30d":
      return {
        startMs: nowMs - 30 * DAY_MS,
        periodDays: 30,
        scaleMonths: 1,
      };
    case "ytd": {
      const startOfYear = Date.UTC(nowDate.getUTCFullYear(), 0, 1);
      const elapsedMonths = Math.max(1, (nowMs - startOfYear) / (30 * DAY_MS));
      return {
        startMs: startOfYear,
        periodDays: 365,
        scaleMonths: Math.min(12, elapsedMonths),
      };
    }
    case "all":
    default:
      return {
        startMs: null,
        periodDays: 365,
        scaleMonths: 12,
      };
  }
}

/**
 * Evaluează starea de sănătate „semafor” (verde / galben / roșu) pentru un KPI
 * unde o valoare mai MARE este mai bună (ex. Take Rate, AOV, Accept Rate).
 */
export function evaluateHigherIsBetter(
  value: number,
  greenMin: number,
  yellowMin: number
): KpiHealthStatus {
  if (value >= greenMin) return "green";
  if (value >= yellowMin) return "yellow";
  return "red";
}

/**
 * Evaluează starea de sănătate „semafor” pentru un KPI unde o valoare mai MICĂ
 * este mai bună (ex. Dispute Rate, Loss Ratio, Timp Răspuns, CAC).
 */
export function evaluateLowerIsBetter(
  value: number,
  greenMax: number,
  yellowMax: number
): KpiHealthStatus {
  if (value <= greenMax) return "green";
  if (value <= yellowMax) return "yellow";
  return "red";
}

/**
 * Calculează indicatorii simulatorului OpEx / Marketing / CAC / EBITDA lunar.
 */
export interface OpexSimulationResult {
  estimatedMonthlyContributionRon: number;
  estimatedMonthlyEbitdaRon: number;
  estimatedMonthlyEbitdaEur: number;
  cacRon: number | null;
  cacStatus: KpiHealthStatus;
  breakevenBookingsAtCurrentOpex: number | null;
}

export function computeOpexSimulation(params: {
  completedBookingsLast30d: number;
  contributionMarginPerBookingRon: number;
  newRentersWithBookingLast30d: number;
  monthlyFixedOpexRon: number;
  monthlyMarketingBudgetRon: number;
}): OpexSimulationResult {
  const fixedOpex = Math.max(0, Number(params.monthlyFixedOpexRon) || 0);
  const mktBudget = Math.max(0, Number(params.monthlyMarketingBudgetRon) || 0);
  const totalMonthlyOpex = fixedOpex + mktBudget;

  const estimatedMonthlyContributionRon = round2(
    params.completedBookingsLast30d * params.contributionMarginPerBookingRon
  );
  const estimatedMonthlyEbitdaRon = round2(
    estimatedMonthlyContributionRon - totalMonthlyOpex
  );

  const cacRon =
    params.newRentersWithBookingLast30d > 0
      ? round2(mktBudget / params.newRentersWithBookingLast30d)
      : null;

  const cacStatus: KpiHealthStatus =
    cacRon === null
      ? mktBudget === 0
        ? "green"
        : "yellow"
      : evaluateLowerIsBetter(cacRon, 30, 50);

  const breakevenBookingsAtCurrentOpex =
    params.contributionMarginPerBookingRon > 0
      ? Math.ceil(totalMonthlyOpex / params.contributionMarginPerBookingRon)
      : null;

  return {
    estimatedMonthlyContributionRon,
    estimatedMonthlyEbitdaRon,
    estimatedMonthlyEbitdaEur: ronToEur(estimatedMonthlyEbitdaRon),
    cacRon,
    cacStatus,
    breakevenBookingsAtCurrentOpex,
  };
}

/**
 * Calculează snapshot-ul complet de KPI de business (`AdminKpiSnapshot`)
 * pornind de la datele live extrase din Supabase.
 */
export function computeAdminKpiSnapshot(
  dataset: Pick<
    AdminFinancialKpiDataset,
    | "profiles"
    | "listings"
    | "bookings"
    | "disputes"
    | "handoverProofs"
    | "reviews"
  >,
  options: {
    periodKey?: KpiPeriodKey;
    targetYear?: KpiTargetYear;
    nowMs?: number;
  } = {}
): AdminKpiSnapshot {
  const periodKey: KpiPeriodKey = options.periodKey ?? "30d";
  const targetYear: KpiTargetYear = options.targetYear ?? 1;
  const nowMs = options.nowMs ?? Date.now();
  const target = KPI_THREE_YEAR_TARGETS[targetYear];
  const { startMs, periodDays, scaleMonths } = resolvePeriodWindow(
    periodKey,
    nowMs
  );

  const last30dStartMs = nowMs - 30 * DAY_MS;
  const prev30dStartMs = nowMs - 60 * DAY_MS;

  // Indexări O(1) (`HashMap` în Java)
  const profileById = new Map(dataset.profiles.map((p) => [p.id, p]));
  const listingById = new Map(dataset.listings.map((l) => [l.id, l]));

  const isInPeriod = (iso: string | null | undefined): boolean => {
    if (startMs === null) return true;
    const ms = safeParseMs(iso);
    return ms !== null && ms >= startMs && ms <= nowMs;
  };

  // =========================================================================
  // 1. GRUPA 1 — KPI FINANCIARI & UNIT ECONOMICS
  // =========================================================================
  const periodBookings = dataset.bookings.filter((b) =>
    isInPeriod(b.created_at)
  );
  const confirmedOrCompleted = periodBookings.filter(
    (b) => b.status === "confirmed" || b.status === "completed"
  );
  const completedInPeriod = periodBookings.filter(
    (b) => b.status === "completed"
  );

  const gmvRon = round2(
    confirmedOrCompleted.reduce(
      (sum, b) => sum + (Number(b.total_price_ron) || 0),
      0
    )
  );
  const platformRevenueRon = round2(
    completedInPeriod.reduce(
      (sum, b) => sum + (Number(b.platform_fee_ron) || 0),
      0
    )
  );

  // Comparație GMV MoM (ultimele 30z vs 30z anterioare)
  let gmvLast30d = 0;
  let gmvPrev30d = 0;
  let completedBookingsLast30d = 0;
  for (const b of dataset.bookings) {
    const ms = safeParseMs(b.created_at);
    if (ms === null) continue;
    const isBooked = b.status === "confirmed" || b.status === "completed";
    if (ms >= last30dStartMs && ms <= nowMs) {
      if (isBooked) gmvLast30d += Number(b.total_price_ron) || 0;
      if (b.status === "completed") completedBookingsLast30d += 1;
    } else if (ms >= prev30dStartMs && ms < last30dStartMs) {
      if (isBooked) gmvPrev30d += Number(b.total_price_ron) || 0;
    }
  }

  const gmvMomDeltaPct =
    gmvPrev30d > 0
      ? round1(((gmvLast30d - gmvPrev30d) / gmvPrev30d) * 100)
      : null;

  const gmvTargetForPeriodRon = round2(target.gmvRonMonthlyTarget * scaleMonths);
  const revenueTargetForPeriodRon = round2(
    target.platformRevenueRonMonthlyTarget * scaleMonths
  );
  const gmvProgressPct =
    gmvTargetForPeriodRon > 0
      ? round1((gmvRon / gmvTargetForPeriodRon) * 100)
      : 0;
  const revenueProgressPct =
    revenueTargetForPeriodRon > 0
      ? round1((platformRevenueRon / revenueTargetForPeriodRon) * 100)
      : 0;

  const gmvStatus = evaluateHigherIsBetter(gmvProgressPct, 100, 70);
  const revenueStatus = evaluateHigherIsBetter(revenueProgressPct, 100, 70);

  // Take Rate Efectiv (%)
  const effectiveTakeRatePct =
    gmvRon > 0 ? round1((platformRevenueRon / gmvRon) * 100) : 0;
  const takeRateStatus = evaluateHigherIsBetter(effectiveTakeRatePct, 15, 10);

  // AOV total & AOV Split P2P vs B2C
  const aovRon =
    confirmedOrCompleted.length > 0
      ? round2(gmvRon / confirmedOrCompleted.length)
      : 0;
  const aovStatus = evaluateHigherIsBetter(aovRon, 270, 180);

  let p2pGmv = 0;
  let p2pCount = 0;
  let b2cGmv = 0;
  let b2cCount = 0;
  for (const b of confirmedOrCompleted) {
    const owner = profileById.get(b.owner_id);
    const val = Number(b.total_price_ron) || 0;
    if (owner?.account_type === "company") {
      b2cGmv += val;
      b2cCount += 1;
    } else {
      p2pGmv += val;
      p2pCount += 1;
    }
  }
  const aovP2pRon = p2pCount > 0 ? round2(p2pGmv / p2pCount) : 0;
  const aovB2cRon = b2cCount > 0 ? round2(b2cGmv / b2cCount) : 0;
  const p2pOk = aovP2pRon >= 180;
  const b2cOk = aovB2cRon >= 400;
  const aovSplitStatus: KpiHealthStatus =
    p2pOk && b2cOk ? "green" : p2pOk || b2cOk ? "yellow" : "red";

  const b2cGmvSharePct = gmvRon > 0 ? round1((b2cGmv / gmvRon) * 100) : 0;
  const p2pGmvSharePct = gmvRon > 0 ? round1(100 - b2cGmvSharePct) : 0;

  // Marjă / Rezervare estimată (Unit Economics — Secțiunea 2)
  // Venit mediu/rez - (1.5% * AOV + 1.25 RON Stripe) - (4% * AOV provizion daune) - 2.5 RON KYC
  const avgRevenuePerBookingRon =
    completedInPeriod.length > 0
      ? platformRevenueRon / completedInPeriod.length
      : aovRon * (target.effectiveTakeRatePctTarget / 100);
  const stripeFeePerBooking =
    aovRon > 0
      ? aovRon * KPI_MILESTONES.STRIPE_VARIABLE_FEE_RATE +
        KPI_MILESTONES.STRIPE_FIXED_FEE_RON
      : 0;
  const damageProvisionPerBooking =
    aovRon * KPI_MILESTONES.DAMAGE_PROVISION_RATE;
  const kycCostPerBooking = aovRon > 0 ? KPI_MILESTONES.KYC_AMORTIZED_COST_RON : 0;

  const estimatedContributionMarginPerBookingRon =
    aovRon > 0
      ? round2(
          avgRevenuePerBookingRon -
            stripeFeePerBooking -
            damageProvisionPerBooking -
            kycCostPerBooking
        )
      : 0;
  const estimatedGrossMarginPct =
    avgRevenuePerBookingRon > 0
      ? round1(
          (estimatedContributionMarginPerBookingRon / avgRevenuePerBookingRon) *
            100
        )
      : 0;
  const unitMarginStatus = evaluateHigherIsBetter(
    estimatedContributionMarginPerBookingRon,
    24,
    15
  );

  // Progres Break-Even (600 rezervări finalizate în ultimele 30 zile)
  const breakevenProgressPct = round1(
    (completedBookingsLast30d / KPI_MILESTONES.BREAKEVEN_BOOKINGS_PER_MONTH) *
      100
  );
  const breakevenStatus = evaluateHigherIsBetter(breakevenProgressPct, 100, 50);

  // =========================================================================
  // 2. GRUPA 2 — RADARUL DE LICHIDITATE PE ORAȘE („SUPPLY-FIRST”)
  // =========================================================================
  const cityLabelByKey = new Map<string, string>();
  const coreCityKeys = new Set<string>();
  for (const coreCity of SUPPLY_FIRST_CORE_CITIES) {
    const key = normalizeCityKey(coreCity);
    cityLabelByKey.set(key, coreCity);
    coreCityKeys.add(key);
  }

  // Adăugăm toate orașele prezente în `listings`
  for (const listing of dataset.listings) {
    const key = normalizeCityKey(listing.city);
    if (key && !cityLabelByKey.has(key)) {
      cityLabelByKey.set(key, listing.city.trim());
    }
  }

  interface CityAccumulator {
    city: string;
    isCoreHub: boolean;
    activeListings: number;
    activeB2cOwners: Set<string>;
    bookedListingsLast30d: Set<string>;
    bookingsLast30d: number;
    gmvLast30dRon: number;
    b2cGmvLast30dRon: number;
    acceptedBookings: number;
    nonCancelledBookings: number;
  }

  const cityAccMap = new Map<string, CityAccumulator>();
  for (const [key, label] of cityLabelByKey.entries()) {
    cityAccMap.set(key, {
      city: label,
      isCoreHub: coreCityKeys.has(key),
      activeListings: 0,
      activeB2cOwners: new Set<string>(),
      bookedListingsLast30d: new Set<string>(),
      bookingsLast30d: 0,
      gmvLast30dRon: 0,
      b2cGmvLast30dRon: 0,
      acceptedBookings: 0,
      nonCancelledBookings: 0,
    });
  }

  let totalActiveListings = 0;
  const globalActiveB2cOwners = new Set<string>();

  for (const listing of dataset.listings) {
    if (listing.status !== "available") continue;
    totalActiveListings += 1;

    const owner = profileById.get(listing.owner_id);
    const isB2c = owner?.account_type === "company";
    if (isB2c) {
      globalActiveB2cOwners.add(listing.owner_id);
    }

    const key = normalizeCityKey(listing.city);
    const acc = cityAccMap.get(key);
    if (!acc) continue;
    acc.activeListings += 1;
    if (isB2c) {
      acc.activeB2cOwners.add(listing.owner_id);
    }
  }

  for (const booking of dataset.bookings) {
    const listing = listingById.get(booking.listing_id);
    if (!listing) continue;
    const key = normalizeCityKey(listing.city);
    const acc = cityAccMap.get(key);
    if (!acc) continue;

    // Rată acceptare pe oraș (pe intervalul selectat sau global)
    if (isInPeriod(booking.created_at)) {
      if (booking.status !== "cancelled") {
        acc.nonCancelledBookings += 1;
      }
      if (booking.status === "confirmed" || booking.status === "completed") {
        acc.acceptedBookings += 1;
      }
    }

    // Utilizare inventar și GMV în ultimele 30 zile
    const ms = safeParseMs(booking.created_at);
    if (
      ms !== null &&
      ms >= last30dStartMs &&
      ms <= nowMs &&
      (booking.status === "confirmed" || booking.status === "completed")
    ) {
      acc.bookingsLast30d += 1;
      acc.bookedListingsLast30d.add(booking.listing_id);
      const val = Number(booking.total_price_ron) || 0;
      acc.gmvLast30dRon += val;
      if (profileById.get(booking.owner_id)?.account_type === "company") {
        acc.b2cGmvLast30dRon += val;
      }
    }
  }

  const cities: CityLiquidityRow[] = Array.from(cityAccMap.values())
    .map((acc) => {
      const activeB2cCompanies = acc.activeB2cOwners.size;
      const utilizationRatePct =
        acc.activeListings > 0
          ? round1((acc.bookedListingsLast30d.size / acc.activeListings) * 100)
          : 0;
      const acceptanceRatePct =
        acc.nonCancelledBookings > 0
          ? round1((acc.acceptedBookings / acc.nonCancelledBookings) * 100)
          : 0;
      const cityB2cShare =
        acc.gmvLast30dRon > 0
          ? round1((acc.b2cGmvLast30dRon / acc.gmvLast30dRon) * 100)
          : 0;

      const adsReadiness: AdsReadinessStatus =
        acc.activeListings >= KPI_MILESTONES.CITY_READY_LISTINGS &&
        activeB2cCompanies >= KPI_MILESTONES.CITY_READY_B2C
          ? "ready"
          : acc.activeListings >= KPI_MILESTONES.CITY_ALMOST_LISTINGS ||
              activeB2cCompanies >= KPI_MILESTONES.CITY_ALMOST_B2C
            ? "almost"
            : "building";

      return {
        city: acc.city,
        isCoreHub: acc.isCoreHub,
        activeListings: acc.activeListings,
        activeB2cCompanies,
        bookingsLast30d: acc.bookingsLast30d,
        gmvLast30dRon: round2(acc.gmvLast30dRon),
        utilizationRatePct,
        acceptanceRatePct,
        b2cGmvSharePct: cityB2cShare,
        adsReadiness,
      };
    })
    .sort((a, b) => {
      if (a.isCoreHub !== b.isCoreHub) return a.isCoreHub ? -1 : 1;
      if (b.activeListings !== a.activeListings) {
        return b.activeListings - a.activeListings;
      }
      return b.gmvLast30dRon - a.gmvLast30dRon;
    });

  // =========================================================================
  // 3. GRUPA 3 — RISC, FRAUDĂ & PREGĂTIRE ASIGURARE EMBEDDED
  // =========================================================================
  const periodDisputes = dataset.disputes.filter((d) =>
    isInPeriod(d.created_at)
  );
  const disputedBookingIds = new Set(periodDisputes.map((d) => d.booking_id));
  const completedOrDisputedDenominator = new Set<string>([
    ...completedInPeriod.map((b) => b.id),
    ...disputedBookingIds,
  ]).size;

  const disputeRatePct =
    completedOrDisputedDenominator > 0
      ? round2((periodDisputes.length / completedOrDisputedDenominator) * 100)
      : 0;
  const disputeRateStatus = evaluateLowerIsBetter(disputeRatePct, 1.49, 3.0);

  // Loss Ratio Estimat (%) = SUM(valoare daune/rambursări din dispute cu daune) / GMV * 100
  const disputeLossRon = round2(
    periodDisputes.reduce((sum, d) => {
      if (
        d.status === "resolved_owner" ||
        d.status === "resolved_partial" ||
        d.status === "resolved_renter"
      ) {
        const lossVal =
          d.resolved_amount_ron !== null && d.resolved_amount_ron !== undefined
            ? Number(d.resolved_amount_ron)
            : Number(d.claimed_amount_ron) || 0;
        return sum + Math.max(0, lossVal);
      }
      return sum;
    }, 0)
  );

  const estimatedLossRatioPct =
    gmvRon > 0 ? round2((disputeLossRon / gmvRon) * 100) : 0;
  const lossRatioStatus = evaluateLowerIsBetter(estimatedLossRatioPct, 1.99, 3.0);

  // Acoperire Verificare (% telefon + % KYB firme)
  const totalProfilesCount = dataset.profiles.length;
  const verifiedPhoneCount = dataset.profiles.filter(
    (p) => p.phone_verified
  ).length;
  const verifiedPhonePct =
    totalProfilesCount > 0
      ? round1((verifiedPhoneCount / totalProfilesCount) * 100)
      : 0;

  const businessProfiles = dataset.profiles.filter(
    (p) => p.account_type === "company"
  );
  const verifiedBusinessKybPct =
    businessProfiles.length > 0
      ? round1(
          (businessProfiles.filter((p) => p.kyb_verified).length /
            businessProfiles.length) *
            100
        )
      : 0;
  const verifiedUsersStatus = evaluateHigherIsBetter(verifiedPhonePct, 90, 70);

  // Dovadă Predare/Primire (% rezervări finalizate care au poze checkin + checkout)
  const phasesByBookingId = new Map<string, Set<"checkin" | "checkout">>();
  for (const proof of dataset.handoverProofs) {
    let set = phasesByBookingId.get(proof.booking_id);
    if (!set) {
      set = new Set();
      phasesByBookingId.set(proof.booking_id, set);
    }
    set.add(proof.phase);
  }

  let completedWithBothHandoverProofs = 0;
  let completedWithAnyHandoverProof = 0;
  for (const b of completedInPeriod) {
    const phases = phasesByBookingId.get(b.id);
    if (!phases || phases.size === 0) continue;
    completedWithAnyHandoverProof += 1;
    if (phases.has("checkin") && phases.has("checkout")) {
      completedWithBothHandoverProofs += 1;
    }
  }

  const handoverProofPct =
    completedInPeriod.length > 0
      ? round1(
          (completedWithBothHandoverProofs / completedInPeriod.length) * 100
        )
      : 0;
  const handoverProofStatus = evaluateHigherIsBetter(handoverProofPct, 90, 75);

  // Scor Pregătire Asigurare Embedded (0..3)
  const annualizedBookings = completedBookingsLast30d * 12;
  const volumePassed =
    annualizedBookings >= KPI_MILESTONES.INSURANCE_ANNUAL_BOOKINGS_TARGET ||
    completedBookingsLast30d >= KPI_MILESTONES.INSURANCE_MONTHLY_RUNRATE_TARGET;
  const lossRatioPassed =
    completedInPeriod.length > 0 &&
    estimatedLossRatioPct < KPI_MILESTONES.INSURANCE_MAX_LOSS_RATIO_PCT;
  const handoverProofPassed =
    completedInPeriod.length > 0 &&
    handoverProofPct >= KPI_MILESTONES.INSURANCE_MIN_HANDOVER_PROOF_PCT;

  const insuranceReadinessPassed =
    (volumePassed ? 1 : 0) +
    (lossRatioPassed ? 1 : 0) +
    (handoverProofPassed ? 1 : 0);

  const insuranceStatus: KpiHealthStatus =
    insuranceReadinessPassed === 3
      ? "green"
      : insuranceReadinessPassed === 2
        ? "yellow"
        : "red";

  // =========================================================================
  // 4. GRUPA 4 — CREȘTERE, RETENȚIE & EXPERIENȚĂ
  // =========================================================================
  // Rată repetitivitate chiriași (pe întreg istoricul de rezervări finalizate pt. acuratețe retenție)
  const completedCountByRenter = new Map<string, number>();
  const firstBookingMsByRenter = new Map<string, number>();
  for (const b of dataset.bookings) {
    const ms = safeParseMs(b.created_at);
    if (ms !== null) {
      const prev = firstBookingMsByRenter.get(b.renter_id);
      if (prev === undefined || ms < prev) {
        firstBookingMsByRenter.set(b.renter_id, ms);
      }
    }
    if (b.status === "completed") {
      completedCountByRenter.set(
        b.renter_id,
        (completedCountByRenter.get(b.renter_id) ?? 0) + 1
      );
    }
  }

  const uniqueRentersCount = completedCountByRenter.size;
  let repeatRentersCount = 0;
  for (const count of completedCountByRenter.values()) {
    if (count >= 2) repeatRentersCount += 1;
  }
  const repeatRenterRatePct =
    uniqueRentersCount > 0
      ? round1((repeatRentersCount / uniqueRentersCount) * 100)
      : 0;
  const repeatRenterStatus = evaluateHigherIsBetter(
    repeatRenterRatePct,
    30,
    15
  );

  // Utilizatori noi cu ≥ 1 rezervare în ultimele 30 zile (pentru CAC)
  let newRentersWithBookingLast30d = 0;
  for (const firstMs of firstBookingMsByRenter.values()) {
    if (firstMs >= last30dStartMs && firstMs <= nowMs) {
      newRentersWithBookingLast30d += 1;
    }
  }

  // Conversie Chiriaș -> Ofertant (% utilizatori care au închiriat și au listat ≥ 1 obiect)
  const allRenterIds = new Set(dataset.bookings.map((b) => b.renter_id));
  const allOwnerIdsWithListings = new Set(
    dataset.listings.map((l) => l.owner_id)
  );
  let crossSideUsersCount = 0;
  for (const renterId of allRenterIds) {
    if (allOwnerIdsWithListings.has(renterId)) {
      crossSideUsersCount += 1;
    }
  }
  const crossSideConversionPct =
    allRenterIds.size > 0
      ? round1((crossSideUsersCount / allRenterIds.size) * 100)
      : 0;
  const crossSideStatus = evaluateHigherIsBetter(
    crossSideConversionPct,
    10,
    5
  );

  // Timp Mediu Răspuns Ofertant (între `created_at` și `updated_at` pt. `confirmed`/`rejected`)
  let responseHoursSum = 0;
  let responseSamples = 0;
  for (const b of periodBookings) {
    if (b.status !== "confirmed" && b.status !== "rejected") continue;
    const createdMs = safeParseMs(b.created_at);
    const updatedMs = safeParseMs(b.updated_at);
    if (createdMs === null || updatedMs === null || updatedMs < createdMs) {
      continue;
    }
    const diffHours = (updatedMs - createdMs) / (1000 * 60 * 60);
    // Filtrăm anomaliile extreme (> 30 zile) care ar distorsiona media
    if (diffHours <= 24 * 30) {
      responseHoursSum += diffHours;
      responseSamples += 1;
    }
  }
  const avgOwnerResponseHours =
    responseSamples > 0 ? round1(responseHoursSum / responseSamples) : null;
  const responseTimeStatus: KpiHealthStatus =
    avgOwnerResponseHours === null
      ? "yellow"
      : evaluateLowerIsBetter(avgOwnerResponseHours, 3.99, 12);

  // Rating Mediu Platformă
  const periodReviews = dataset.reviews.filter((r) => isInPeriod(r.created_at));
  const reviewsToUse =
    periodReviews.length > 0 ? periodReviews : dataset.reviews;
  const reviewsCount = reviewsToUse.length;
  const avgRating =
    reviewsCount > 0
      ? round2(
          reviewsToUse.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) /
            reviewsCount
        )
      : 0;
  const ratingStatus: KpiHealthStatus =
    reviewsCount === 0
      ? "yellow"
      : evaluateHigherIsBetter(avgRating, 4.6, 4.2);

  return {
    periodKey,
    periodDays,
    targetYear,

    gmvRon,
    gmvTargetForPeriodRon,
    gmvProgressPct,
    gmvStatus,
    gmvMomDeltaPct,

    platformRevenueRon,
    revenueTargetForPeriodRon,
    revenueProgressPct,
    revenueStatus,

    effectiveTakeRatePct,
    takeRateStatus,

    aovRon,
    aovStatus,
    aovP2pRon,
    aovB2cRon,
    aovSplitStatus,

    completedBookingsCount: completedInPeriod.length,
    confirmedOrCompletedCount: confirmedOrCompleted.length,
    completedBookingsLast30d,
    estimatedContributionMarginPerBookingRon,
    estimatedGrossMarginPct,
    unitMarginStatus,

    breakevenProgressPct,
    breakevenStatus,

    disputesCountInPeriod: periodDisputes.length,
    disputeRatePct,
    disputeRateStatus,

    disputeLossRon,
    estimatedLossRatioPct,
    lossRatioStatus,

    verifiedPhonePct,
    verifiedBusinessKybPct,
    verifiedUsersStatus,

    completedWithBothHandoverProofs,
    completedWithAnyHandoverProof,
    handoverProofPct,
    handoverProofStatus,

    insuranceReadinessPassed,
    insuranceReadiness: {
      volumePassed,
      annualizedBookings,
      last30dBookings: completedBookingsLast30d,
      lossRatioPassed,
      handoverProofPassed,
      passedCount: insuranceReadinessPassed,
      status: insuranceStatus,
    },

    repeatRenterRatePct,
    repeatRentersCount,
    uniqueRentersCount,
    repeatRenterStatus,

    crossSideConversionPct,
    crossSideUsersCount,
    crossSideStatus,

    avgOwnerResponseHours,
    responseTimeStatus,

    avgRating,
    reviewsCount,
    ratingStatus,

    b2cGmvSharePct,
    p2pGmvSharePct,
    newRentersWithBookingLast30d,

    totalActiveListings,
    totalActiveB2cCompanies: globalActiveB2cOwners.size,

    cities,
  };
}
