import { describe, expect, it } from "vitest";
import {
  computeAdminKpiSnapshot,
  computeOpexSimulation,
  evaluateHigherIsBetter,
  evaluateLowerIsBetter,
  resolvePeriodWindow,
  ronToEur,
} from "@/lib/admin/kpi-calculator";
import {
  EUR_TO_RON_RATE,
  KPI_DEFINITIONS,
  KPI_MILESTONES,
  KPI_THREE_YEAR_TARGETS,
  SUPPLY_FIRST_CORE_CITIES,
  type AdminFinancialKpiDataset,
  type RawKpiBooking,
  type RawKpiListing,
  type RawKpiProfile,
} from "@/lib/admin/kpi-targets";

/**
 * ============================================================================
 * RentA (Faza 21) — Teste Unitare pentru Motorul Financiar & Business KPI
 * (`tests/unit/admin-kpi.test.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Analog unei suite JUnit 5 care validează puritatea și exactitatea
 *   matematică a formulelor din `ADMIN_KPI_SPEC.md` (Grupele 1–4 + Simulator
 *   OpEx / CAC / EBITDA), fără dependență de rețea sau Supabase.
 */

const FIXED_NOW_MS = Date.parse("2026-06-15T12:00:00.000Z");

function daysAgoIso(daysAgo: number): string {
  return new Date(FIXED_NOW_MS - daysAgo * 24 * 60 * 60 * 1000).toISOString();
}

function createEmptyDataset(): Pick<
  AdminFinancialKpiDataset,
  "profiles" | "listings" | "bookings" | "disputes" | "handoverProofs" | "reviews"
> {
  return {
    profiles: [],
    listings: [],
    bookings: [],
    disputes: [],
    handoverProofs: [],
    reviews: [],
  };
}

describe("ADMIN_KPI — Helpers & Constante de Business", () => {
  it("convertește RON în EUR folosind convenția fixă 1 € = 5 RON", () => {
    expect(EUR_TO_RON_RATE).toBe(5);
    expect(ronToEur(500)).toBe(100);
    expect(ronToEur(270)).toBe(54);
    expect(ronToEur(0)).toBe(0);
    expect(ronToEur(-17_000)).toBe(-3_400);
  });

  it("definește corect cele 3 ținte anuale master și pragul Break-Even", () => {
    expect(KPI_MILESTONES.BREAKEVEN_BOOKINGS_PER_MONTH).toBe(600);
    expect(KPI_THREE_YEAR_TARGETS[1].gmvRonAnnualTarget).toBe(675_000);
    expect(KPI_THREE_YEAR_TARGETS[2].gmvRonAnnualTarget).toBe(4_060_000);
    expect(KPI_THREE_YEAR_TARGETS[3].gmvRonAnnualTarget).toBe(11_400_000);
    expect(SUPPLY_FIRST_CORE_CITIES).toHaveLength(6);
  });

  it("include nume complet, explicație și formulă pentru toate definițiile KPI din tooltip-uri", () => {
    const entries = Object.values(KPI_DEFINITIONS);
    expect(entries.length).toBeGreaterThanOrEqual(25);
    for (const def of entries) {
      expect(def.fullName.trim().length).toBeGreaterThan(5);
      expect(def.description.trim().length).toBeGreaterThan(15);
      expect(def.formula.trim().length).toBeGreaterThan(5);
    }
  });

  it("evaluează corect semaforul Higher-is-Better și Lower-is-Better", () => {
    expect(evaluateHigherIsBetter(15, 15, 10)).toBe("green");
    expect(evaluateHigherIsBetter(12, 15, 10)).toBe("yellow");
    expect(evaluateHigherIsBetter(9.9, 15, 10)).toBe("red");

    expect(evaluateLowerIsBetter(1.2, 1.49, 3.0)).toBe("green");
    expect(evaluateLowerIsBetter(2.5, 1.49, 3.0)).toBe("yellow");
    expect(evaluateLowerIsBetter(3.5, 1.49, 3.0)).toBe("red");
  });

  it("calculează corect ferestrele de timp 7d, mtd, 30d, ytd și all", () => {
    const w7 = resolvePeriodWindow("7d", FIXED_NOW_MS);
    expect(w7.periodDays).toBe(7);
    expect(w7.startMs).toBe(FIXED_NOW_MS - 7 * 24 * 60 * 60 * 1000);

    const w30 = resolvePeriodWindow("30d", FIXED_NOW_MS);
    expect(w30.periodDays).toBe(30);
    expect(w30.scaleMonths).toBe(1);

    const wAll = resolvePeriodWindow("all", FIXED_NOW_MS);
    expect(wAll.startMs).toBeNull();
    expect(wAll.scaleMonths).toBe(12);
  });
});

describe("ADMIN_KPI — Grupa 1: Financiari & Unit Economics", () => {
  it("gestionează sigur un dataset complet gol fără NaN sau Infinity", () => {
    const snap = computeAdminKpiSnapshot(createEmptyDataset(), {
      periodKey: "30d",
      targetYear: 1,
      nowMs: FIXED_NOW_MS,
    });

    expect(snap.gmvRon).toBe(0);
    expect(snap.platformRevenueRon).toBe(0);
    expect(snap.effectiveTakeRatePct).toBe(0);
    expect(snap.aovRon).toBe(0);
    expect(snap.estimatedContributionMarginPerBookingRon).toBe(0);
    expect(snap.breakevenProgressPct).toBe(0);
    expect(snap.disputeRatePct).toBe(0);
    expect(snap.estimatedLossRatioPct).toBe(0);
    expect(snap.handoverProofPct).toBe(0);
    expect(snap.insuranceReadinessPassed).toBe(0);
    // Cele 6 orașe core Supply-First sunt mereu prezente pe radar
    expect(snap.cities).toHaveLength(6);
    expect(snap.cities.every((c) => c.adsReadiness === "building")).toBe(true);
  });

  it("calculează exact GMV, Venit Net, Take Rate, AOV Split P2P/B2C, Marjă/Rezervare și MoM", () => {
    const profiles: RawKpiProfile[] = [
      {
        id: "owner-p2p",
        account_type: "individual",
        phone_verified: true,
        kyb_verified: false,
        created_at: daysAgoIso(90),
      },
      {
        id: "owner-b2c",
        account_type: "company",
        phone_verified: true,
        kyb_verified: true,
        created_at: daysAgoIso(90),
      },
      {
        id: "renter-1",
        account_type: "individual",
        phone_verified: true,
        kyb_verified: false,
        created_at: daysAgoIso(20),
      },
      {
        id: "renter-2",
        account_type: "individual",
        phone_verified: false,
        kyb_verified: false,
        created_at: daysAgoIso(10),
      },
    ];

    const listings: RawKpiListing[] = [
      {
        id: "list-p2p",
        owner_id: "owner-p2p",
        city: "București",
        status: "available",
        created_at: daysAgoIso(80),
      },
      {
        id: "list-b2c",
        owner_id: "owner-b2c",
        city: "Cluj-Napoca",
        status: "available",
        created_at: daysAgoIso(80),
      },
    ];

    const bookings: RawKpiBooking[] = [
      // În ultimele 30 zile — P2P finalizată (200 RON, comision 30 RON = 15%)
      {
        id: "b1",
        listing_id: "list-p2p",
        renter_id: "renter-1",
        owner_id: "owner-p2p",
        total_price_ron: 200,
        platform_fee_ron: 30,
        status: "completed",
        created_at: daysAgoIso(5),
        updated_at: daysAgoIso(4.9),
      },
      // În ultimele 30 zile — B2C finalizată (600 RON, comision 90 RON = 15%)
      {
        id: "b2",
        listing_id: "list-b2c",
        renter_id: "renter-2",
        owner_id: "owner-b2c",
        total_price_ron: 600,
        platform_fee_ron: 90,
        status: "completed",
        created_at: daysAgoIso(3),
        updated_at: daysAgoIso(2.9),
      },
      // Anulată — NU intră în GMV și nici în Venit Net
      {
        id: "b3",
        listing_id: "list-p2p",
        renter_id: "renter-2",
        owner_id: "owner-p2p",
        total_price_ron: 999,
        platform_fee_ron: 150,
        status: "cancelled",
        created_at: daysAgoIso(2),
        updated_at: daysAgoIso(2),
      },
      // Luna anterioară (acum 40 zile) — GMV precedent = 400 RON => MoM = +100%
      {
        id: "b-prev",
        listing_id: "list-b2c",
        renter_id: "renter-1",
        owner_id: "owner-b2c",
        total_price_ron: 400,
        platform_fee_ron: 60,
        status: "completed",
        created_at: daysAgoIso(40),
        updated_at: daysAgoIso(39.9),
      },
    ];

    const snap = computeAdminKpiSnapshot(
      {
        ...createEmptyDataset(),
        profiles,
        listings,
        bookings,
      },
      { periodKey: "30d", targetYear: 1, nowMs: FIXED_NOW_MS }
    );

    // GMV 30z = 200 + 600 = 800 RON
    expect(snap.gmvRon).toBe(800);
    // Venit Net 30z = 30 + 90 = 120 RON
    expect(snap.platformRevenueRon).toBe(120);
    // Take Rate = 120 / 800 = 15% -> green
    expect(snap.effectiveTakeRatePct).toBe(15);
    expect(snap.takeRateStatus).toBe("green");
    // MoM: (800 - 400) / 400 = +100%
    expect(snap.gmvMomDeltaPct).toBe(100);
    // AOV total = 800 / 2 = 400 RON -> green (>= 270)
    expect(snap.aovRon).toBe(400);
    expect(snap.aovStatus).toBe("green");
    // AOV split: P2P = 200 (>= 180), B2C = 600 (>= 400) -> green
    expect(snap.aovP2pRon).toBe(200);
    expect(snap.aovB2cRon).toBe(600);
    expect(snap.aovSplitStatus).toBe("green");
    expect(snap.b2cGmvSharePct).toBe(75);
    expect(snap.p2pGmvSharePct).toBe(25);

    // Marjă/rezervare: avgRev(60) - Stripe(400*0.015 + 1.25 = 7.25) - Daune(400*0.04 = 16) - KYC(2.5) = 34.25 RON
    expect(snap.estimatedContributionMarginPerBookingRon).toBe(34.25);
    expect(snap.unitMarginStatus).toBe("green");
    expect(snap.completedBookingsLast30d).toBe(2);
    expect(snap.breakevenProgressPct).toBe(0.3); // 2 / 600 = 0.333% -> 0.3
  });

  it("filtrează corect pe intervalul 7d față de all", () => {
    const bookings: RawKpiBooking[] = [
      {
        id: "recent",
        listing_id: "l1",
        renter_id: "r1",
        owner_id: "o1",
        total_price_ron: 300,
        platform_fee_ron: 45,
        status: "completed",
        created_at: daysAgoIso(2),
        updated_at: daysAgoIso(2),
      },
      {
        id: "older",
        listing_id: "l1",
        renter_id: "r1",
        owner_id: "o1",
        total_price_ron: 700,
        platform_fee_ron: 105,
        status: "completed",
        created_at: daysAgoIso(20),
        updated_at: daysAgoIso(20),
      },
    ];

    const snap7d = computeAdminKpiSnapshot(
      { ...createEmptyDataset(), bookings },
      { periodKey: "7d", nowMs: FIXED_NOW_MS }
    );
    const snapAll = computeAdminKpiSnapshot(
      { ...createEmptyDataset(), bookings },
      { periodKey: "all", nowMs: FIXED_NOW_MS }
    );

    expect(snap7d.gmvRon).toBe(300);
    expect(snapAll.gmvRon).toBe(1000);
  });
});

describe("ADMIN_KPI — Grupa 2: Radar Orașe Supply-First", () => {
  it("clasifică corect orașele în ready / almost / building conform pragurilor Ads", () => {
    const profiles: RawKpiProfile[] = [];
    const listings: RawKpiListing[] = [];

    // București: 5 firme B2C + 80 anunțuri active => "ready"
    for (let i = 0; i < 5; i++) {
      profiles.push({
        id: `buc-b2c-${i}`,
        account_type: "company",
        phone_verified: true,
        kyb_verified: true,
        created_at: daysAgoIso(60),
      });
    }
    for (let i = 0; i < 80; i++) {
      listings.push({
        id: `buc-l-${i}`,
        owner_id: `buc-b2c-${i % 5}`,
        city: "București",
        status: "available",
        created_at: daysAgoIso(30),
      });
    }

    // Cluj-Napoca: 3 firme B2C + 20 anunțuri active => "almost"
    for (let i = 0; i < 3; i++) {
      profiles.push({
        id: `cj-b2c-${i}`,
        account_type: "company",
        phone_verified: true,
        kyb_verified: true,
        created_at: daysAgoIso(40),
      });
    }
    for (let i = 0; i < 20; i++) {
      listings.push({
        id: `cj-l-${i}`,
        owner_id: `cj-b2c-${i % 3}`,
        city: "Cluj-Napoca",
        status: "available",
        created_at: daysAgoIso(25),
      });
    }

    // Oraș extra (Sibiu) neinclus în cele 6 core hubs => apare și el în listă ca "building"
    listings.push({
      id: "sb-l-1",
      owner_id: "buc-b2c-0",
      city: "Sibiu",
      status: "available",
      created_at: daysAgoIso(10),
    });

    const snap = computeAdminKpiSnapshot(
      { ...createEmptyDataset(), profiles, listings },
      { periodKey: "30d", nowMs: FIXED_NOW_MS }
    );

    const buc = snap.cities.find((c) => c.city === "București");
    const cj = snap.cities.find((c) => c.city === "Cluj-Napoca");
    const iasi = snap.cities.find((c) => c.city === "Iași");
    const sibiu = snap.cities.find((c) => c.city === "Sibiu");

    expect(buc?.adsReadiness).toBe("ready");
    expect(buc?.activeListings).toBe(80);
    expect(buc?.activeB2cCompanies).toBe(5);

    expect(cj?.adsReadiness).toBe("almost");
    expect(cj?.activeListings).toBe(20);
    expect(cj?.activeB2cCompanies).toBe(3);

    expect(iasi?.adsReadiness).toBe("building");
    expect(sibiu?.isCoreHub).toBe(false);
    expect(sibiu?.adsReadiness).toBe("building");
  });
});

describe("ADMIN_KPI — Grupa 3 & 4: Risc, Asigurare Embedded, Retenție & Simulator OpEx", () => {
  it("calculează scorul de Pregătire Asigurare Embedded 3/3 când toate cele 3 condiții sunt îndeplinite", () => {
    const bookings: RawKpiBooking[] = [];
    const handoverProofs: AdminFinancialKpiDataset["handoverProofs"] = [];

    // 220 rezervări finalizate în ultimele 30 zile => 220 * 12 = 2.640 anualizat (>= 2.500)
    // GMV = 220 * 300 = 66.000 RON; 200 din ele au checkin + checkout => 90.9% (>= 90%)
    for (let i = 0; i < 220; i++) {
      const id = `bk-${i}`;
      bookings.push({
        id,
        listing_id: "l1",
        renter_id: i < 100 ? `renter-${i % 40}` : `renter-u-${i}`,
        owner_id: "owner-1",
        total_price_ron: 300,
        platform_fee_ron: 45,
        status: "completed",
        created_at: daysAgoIso((i % 25) + 1),
        updated_at: daysAgoIso((i % 25) + 0.9),
      });
      if (i < 200) {
        handoverProofs.push(
          { booking_id: id, phase: "checkin" },
          { booking_id: id, phase: "checkout" }
        );
      }
    }

    // 1 dispută soluționată cu 500 RON daună => Loss Ratio = 500 / 66000 = 0.76% (< 2%)
    const disputes: AdminFinancialKpiDataset["disputes"] = [
      {
        id: "d1",
        booking_id: "bk-0",
        status: "resolved_owner",
        claimed_amount_ron: 800,
        resolved_amount_ron: 500,
        created_at: daysAgoIso(4),
      },
    ];

    const snap = computeAdminKpiSnapshot(
      {
        ...createEmptyDataset(),
        bookings,
        handoverProofs,
        disputes,
        reviews: [
          { rating: 5, created_at: daysAgoIso(3) },
          { rating: 4.8, created_at: daysAgoIso(2) },
        ],
      },
      { periodKey: "30d", nowMs: FIXED_NOW_MS }
    );

    expect(snap.insuranceReadiness.volumePassed).toBe(true);
    expect(snap.insuranceReadiness.lossRatioPassed).toBe(true);
    expect(snap.insuranceReadiness.handoverProofPassed).toBe(true);
    expect(snap.insuranceReadinessPassed).toBe(3);
    expect(snap.insuranceReadiness.status).toBe("green");

    expect(snap.estimatedLossRatioPct).toBeCloseTo(0.76, 2);
    expect(snap.lossRatioStatus).toBe("green");
    expect(snap.handoverProofPct).toBeCloseTo(90.9, 1);
    expect(snap.handoverProofStatus).toBe("green");
    expect(snap.avgRating).toBe(4.9);
    expect(snap.ratingStatus).toBe("green");
  });

  it("calculează corect conversia cross-side, repeat renter rate și timpul mediu de răspuns", () => {
    const listings: RawKpiListing[] = [
      {
        id: "l-cross",
        owner_id: "u1", // u1 este și chiriaș, și ofertant -> cross-side
        city: "București",
        status: "available",
        created_at: daysAgoIso(20),
      },
    ];

    const bookings: RawKpiBooking[] = [
      // u1 are 2 rezervări finalizate => repeat renter
      {
        id: "b1",
        listing_id: "l-cross",
        renter_id: "u1",
        owner_id: "o2",
        total_price_ron: 200,
        platform_fee_ron: 30,
        status: "completed",
        created_at: "2026-06-10T10:00:00.000Z",
        updated_at: "2026-06-10T12:00:00.000Z",
      },
      {
        id: "b2",
        listing_id: "l-cross",
        renter_id: "u1",
        owner_id: "o2",
        total_price_ron: 250,
        platform_fee_ron: 37.5,
        status: "completed",
        created_at: "2026-06-11T10:00:00.000Z",
        updated_at: "2026-06-11T12:00:00.000Z",
      },
      // u2 are 1 rezervare confirmată cu răspuns în 2 ore
      {
        id: "b3",
        listing_id: "l-cross",
        renter_id: "u2",
        owner_id: "o2",
        total_price_ron: 300,
        platform_fee_ron: 45,
        status: "confirmed",
        created_at: "2026-06-12T10:00:00.000Z",
        updated_at: "2026-06-12T12:00:00.000Z",
      },
    ];

    const snap = computeAdminKpiSnapshot(
      { ...createEmptyDataset(), listings, bookings },
      { periodKey: "30d", nowMs: FIXED_NOW_MS }
    );

    // 1 din 1 unique completed renters are >= 2 rezervări => 100%
    expect(snap.repeatRenterRatePct).toBe(100);
    // 1 din 2 total renters (u1, u2) are și anunț listat => 50%
    expect(snap.crossSideConversionPct).toBe(50);
    expect(snap.avgOwnerResponseHours).toBe(2);
    expect(snap.responseTimeStatus).toBe("green");
  });

  it("simulează exact CAC, EBITDA (RON & €) și Break-Even la OpEx custom", () => {
    const sim = computeOpexSimulation({
      completedBookingsLast30d: 700,
      contributionMarginPerBookingRon: 25,
      newRentersWithBookingLast30d: 200,
      monthlyFixedOpexRon: 10_000,
      monthlyMarketingBudgetRon: 5_000,
    });

    // Contribuție = 700 * 25 = 17.500 RON; Total OpEx = 15.000 RON => EBITDA = +2.500 RON (+500 €)
    expect(sim.estimatedMonthlyContributionRon).toBe(17_500);
    expect(sim.estimatedMonthlyEbitdaRon).toBe(2_500);
    expect(sim.estimatedMonthlyEbitdaEur).toBe(500);
    // CAC = 5.000 / 200 = 25 RON (<= 30 RON => green)
    expect(sim.cacRon).toBe(25);
    expect(sim.cacStatus).toBe("green");
    // Break-even la 15.000 / 25 = 600 rezervări
    expect(sim.breakevenBookingsAtCurrentOpex).toBe(600);
  });
});
