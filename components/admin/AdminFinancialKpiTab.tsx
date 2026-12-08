"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Calculator,
  Camera,
  CheckCircle2,
  Clock,
  Coins,
  Download,
  Gauge,
  Info,
  Landmark,
  MapPin,
  Percent,
  RefreshCw,
  Repeat,
  ShieldCheck,
  Star,
  Target,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import {
  EUR_TO_RON_RATE,
  KPI_DEFINITIONS,
  KPI_MILESTONES,
  KPI_PERIOD_OPTIONS,
  KPI_THREE_YEAR_TARGETS,
  type AdminFinancialKpiDataset,
  type AdsReadinessStatus,
  type KpiDefinitionKey,
  type KpiHealthStatus,
  type KpiPeriodKey,
  type KpiTargetYear,
} from "@/lib/admin/kpi-targets";
import {
  computeAdminKpiSnapshot,
  computeOpexSimulation,
  ronToEur,
} from "@/lib/admin/kpi-calculator";
import { exportRowsToCsv } from "@/lib/utils/csv";

/**
 * ============================================================================
 * RentA (Faza 21 / M21.2) — Tab #10: Financiar & Business KPI (`/admin`)
 * (`components/admin/AdminFinancialKpiTab.tsx`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Componentă Client React ("Financial Analytics Controller") care primește
 *   dataset-ul live agregat pe server (`initialData`) și recalculează instant
 *   (`useMemo`, O(N) în < 1ms) toți indicatorii din `ADMIN_KPI_SPEC.md` la
 *   schimbarea intervalului (7z / Luna curentă / 30z / Anul curent / Istoric)
 *   sau a orizontului de benchmark (Anul 1 / Anul 2 / Anul 3).
 * - Include cele 4 rânduri din specificație:
 *   1. North Star & Unit Economics (GMV, Venit Net, Break-Even 600/lună, Take Rate & AOV)
 *   2. Radarul de Lichiditate pe Orașe („Supply-First” — Prag de Aprindere Ads)
 *   3. Risc, Fraudă & Pregătire Asigurare Embedded (Dispute, Loss Ratio < 2%, Handover, Verificare)
 *   4. Creștere, Retenție, Ținte 3 Ani & Simulator OpEx / CAC / EBITDA
 */

interface AdminFinancialKpiTabProps {
  initialData: AdminFinancialKpiDataset;
  onRefresh: () => void;
}

const OPEX_STORAGE_KEY = "renta_admin_opex_sim_v1";

function formatRon(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString("ro-RO", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatEur(ronValue: number): string {
  const eur = ronToEur(ronValue);
  return eur.toLocaleString("ro-RO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

function formatPct(value: number, decimals = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toLocaleString("ro-RO", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

function getHealthMeta(status: KpiHealthStatus): {
  label: string;
  pillClass: string;
  barClass: string;
  dotClass: string;
} {
  switch (status) {
    case "green":
      return {
        label: "În țintă",
        pillClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
        barClass: "bg-ochre",
        dotClass: "bg-ochre",
      };
    case "yellow":
      return {
        label: "Atenție",
        pillClass: "bg-amber-50 text-amber-800 border-amber-200",
        barClass: "bg-amber-500",
        dotClass: "bg-amber-500",
      };
    case "red":
    default:
      return {
        label: "Sub prag",
        pillClass: "bg-rose-50 text-rose-700 border-rose-200",
        barClass: "bg-rose-500",
        dotClass: "bg-rose-500",
      };
  }
}

function getAdsReadinessMeta(status: AdsReadinessStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case "ready":
      return {
        label: "Gata de Ads",
        badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
      };
    case "almost":
      return {
        label: "Aproape gata",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
      };
    case "building":
    default:
      return {
        label: "În pregătire",
        badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
      };
  }
}

/**
 * Indicator discret `i` cu tooltip explicativ declanșat EXCLUSIV la hover
 * sau focus pe iconița `i` (nume complet + explicație scurtă + formulă).
 */
function KpiInfoTooltip({
  kpiKey,
  align = "center",
  position = "top",
}: {
  kpiKey: KpiDefinitionKey;
  align?: "left" | "center" | "right";
  position?: "top" | "bottom";
}) {
  const def = KPI_DEFINITIONS[kpiKey];

  const alignClass =
    align === "left"
      ? "left-0"
      : align === "right"
        ? "right-0"
        : "left-1/2 -translate-x-1/2";

  const positionClass =
    position === "bottom"
      ? "top-full mt-1.5 translate-y-0.5 group-hover/info:translate-y-0 group-focus-within/info:translate-y-0"
      : "bottom-full mb-1.5 -translate-y-0.5 group-hover/info:translate-y-0 group-focus-within/info:translate-y-0";

  return (
    <span
      tabIndex={0}
      aria-label={`Detalii ${def.fullName}`}
      className="relative inline-flex items-center justify-center group/info cursor-help align-middle focus:outline-none focus-visible:ring-1 focus-visible:ring-ochre/50 rounded-full"
    >
      <Info
        className="w-3 h-3 text-slate-400/80 group-hover/info:text-ochre group-focus-within/info:text-ochre transition-colors shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span
        role="tooltip"
        className={`pointer-events-none invisible opacity-0 group-hover/info:visible group-hover/info:opacity-100 group-focus-within/info:visible group-focus-within/info:opacity-100 transition-all duration-150 absolute z-50 w-64 sm:w-72 rounded-xl bg-slate-900/90 backdrop-blur-md text-white border border-slate-700/70 p-2.5 shadow-lg text-left normal-case tracking-normal font-normal whitespace-normal ${alignClass} ${positionClass}`}
      >
        <span className="flex items-start justify-between gap-2">
          <span className="font-display text-[11px] font-bold text-white leading-snug">
            {def.fullName}
          </span>
          <span className="font-mono text-[9px] text-emerald-300 bg-white/10 px-1.5 py-0.5 rounded shrink-0">
            {def.code}
          </span>
        </span>
        <span className="block text-[10.5px] text-slate-200 leading-snug mt-1">
          {def.description}
        </span>
        <span className="block mt-1.5 rounded-lg bg-white/10 border border-white/10 px-2 py-1">
          <span className="block text-[9px] uppercase tracking-wider text-slate-400 font-semibold">
            Formulă
          </span>
          <span className="block font-mono text-[10px] text-emerald-200 leading-snug break-words mt-0.5">
            {def.formula}
          </span>
        </span>
      </span>
    </span>
  );
}

export function AdminFinancialKpiTab({
  initialData,
  onRefresh,
}: AdminFinancialKpiTabProps) {
  const [periodKey, setPeriodKey] = useState<KpiPeriodKey>("30d");
  const [targetYear, setTargetYear] = useState<KpiTargetYear>(1);
  const [showEur, setShowEur] = useState(true);
  const [coreCitiesOnly, setCoreCitiesOnly] = useState(false);

  // Simulator OpEx / Marketing (persistat local în browser, zero overhead DB)
  const [monthlyFixedOpexInput, setMonthlyFixedOpexInput] = useState<string>(
    String(KPI_MILESTONES.DEFAULT_MONTHLY_FIXED_OPEX_RON)
  );
  const [monthlyMarketingInput, setMonthlyMarketingInput] = useState<string>(
    String(KPI_MILESTONES.DEFAULT_MONTHLY_MARKETING_BUDGET_RON)
  );

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(OPEX_STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as {
        fixedOpex?: string;
        marketing?: string;
      };
      if (typeof parsed.fixedOpex === "string") {
        setMonthlyFixedOpexInput(parsed.fixedOpex);
      }
      if (typeof parsed.marketing === "string") {
        setMonthlyMarketingInput(parsed.marketing);
      }
    } catch {
      // ignorăm localStorage indisponibil
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        OPEX_STORAGE_KEY,
        JSON.stringify({
          fixedOpex: monthlyFixedOpexInput,
          marketing: monthlyMarketingInput,
        })
      );
    } catch {
      // ignorăm
    }
  }, [monthlyFixedOpexInput, monthlyMarketingInput]);

  const snapshot = useMemo(
    () =>
      computeAdminKpiSnapshot(initialData, {
        periodKey,
        targetYear,
      }),
    [initialData, periodKey, targetYear]
  );

  const activeTarget = KPI_THREE_YEAR_TARGETS[targetYear];

  const monthlyFixedOpexRon = Math.max(
    0,
    Number(monthlyFixedOpexInput.replace(",", ".")) || 0
  );
  const monthlyMarketingBudgetRon = Math.max(
    0,
    Number(monthlyMarketingInput.replace(",", ".")) || 0
  );

  const opexSim = useMemo(
    () =>
      computeOpexSimulation({
        completedBookingsLast30d: snapshot.completedBookingsLast30d,
        contributionMarginPerBookingRon:
          snapshot.estimatedContributionMarginPerBookingRon,
        newRentersWithBookingLast30d: snapshot.newRentersWithBookingLast30d,
        monthlyFixedOpexRon,
        monthlyMarketingBudgetRon,
      }),
    [
      snapshot.completedBookingsLast30d,
      snapshot.estimatedContributionMarginPerBookingRon,
      snapshot.newRentersWithBookingLast30d,
      monthlyFixedOpexRon,
      monthlyMarketingBudgetRon,
    ]
  );

  const visibleCities = useMemo(() => {
    if (coreCitiesOnly) {
      return snapshot.cities.filter((c) => c.isCoreHub);
    }
    return snapshot.cities;
  }, [snapshot.cities, coreCitiesOnly]);

  const readyCitiesCount = useMemo(
    () => snapshot.cities.filter((c) => c.adsReadiness === "ready").length,
    [snapshot.cities]
  );

  function handleExportFinancialCsv() {
    const stamp = new Date().toISOString().slice(0, 10);
    const periodLabel =
      KPI_PERIOD_OPTIONS.find((p) => p.key === periodKey)?.label ?? periodKey;

    const headers = ["Cod KPI", "Indicator", "Valoare", "Țintă / Prag", "Status"];
    const rows: Array<Array<string | number>> = [
      ["META", "Interval analizat", periodLabel, activeTarget.label, "INFO"],
      [
        "FIN_GMV",
        "GMV (Volum Brut Tranzacționat)",
        `${formatRon(snapshot.gmvRon, 2)} RON (${formatEur(snapshot.gmvRon)} EUR)`,
        `${formatRon(snapshot.gmvTargetForPeriodRon)} RON`,
        snapshot.gmvStatus,
      ],
      [
        "FIN_REV",
        "Venit Net Platformă",
        `${formatRon(snapshot.platformRevenueRon, 2)} RON (${formatEur(snapshot.platformRevenueRon)} EUR)`,
        `${formatRon(snapshot.revenueTargetForPeriodRon)} RON`,
        snapshot.revenueStatus,
      ],
      [
        "FIN_TAKE_RATE",
        "Take Rate Efectiv (%)",
        formatPct(snapshot.effectiveTakeRatePct),
        `>= ${activeTarget.effectiveTakeRatePctTarget}%`,
        snapshot.takeRateStatus,
      ],
      [
        "FIN_AOV",
        "AOV Mediu (RON)",
        `${formatRon(snapshot.aovRon, 2)} RON`,
        `>= ${activeTarget.aovRonTarget} RON`,
        snapshot.aovStatus,
      ],
      [
        "FIN_AOV_SPLIT",
        "AOV P2P vs B2C",
        `P2P ${formatRon(snapshot.aovP2pRon, 2)} RON / B2C ${formatRon(snapshot.aovB2cRon, 2)} RON`,
        "P2P >= 180 RON / B2C >= 400 RON",
        snapshot.aovSplitStatus,
      ],
      [
        "FIN_UNIT_MARGIN",
        "Marjă Contribuție Est. / Rezervare",
        `${formatRon(snapshot.estimatedContributionMarginPerBookingRon, 2)} RON (${formatPct(snapshot.estimatedGrossMarginPct)})`,
        ">= 24 RON",
        snapshot.unitMarginStatus,
      ],
      [
        "FIN_BREAKEVEN_PCT",
        "Progres Break-Even (30z vs 600 rez)",
        `${snapshot.completedBookingsLast30d} / 600 (${formatPct(snapshot.breakevenProgressPct)})`,
        "600 rez/lună",
        snapshot.breakevenStatus,
      ],
      [
        "RISK_DISPUTE_RATE",
        "Rată de Dispute (%)",
        formatPct(snapshot.disputeRatePct, 2),
        "< 1.5%",
        snapshot.disputeRateStatus,
      ],
      [
        "RISK_LOSS_RATIO",
        "Loss Ratio Estimat (%)",
        formatPct(snapshot.estimatedLossRatioPct, 2),
        "< 2.0%",
        snapshot.lossRatioStatus,
      ],
      [
        "RISK_VERIFIED_USERS",
        "Acoperire Verificare Telefon / KYB",
        `Tel ${formatPct(snapshot.verifiedPhonePct)} / KYB ${formatPct(snapshot.verifiedBusinessKybPct)}`,
        ">= 90%",
        snapshot.verifiedUsersStatus,
      ],
      [
        "RISK_HANDOVER_PROOF",
        "Dovadă Predare/Primire Completă (%)",
        formatPct(snapshot.handoverProofPct),
        ">= 90%",
        snapshot.handoverProofStatus,
      ],
      [
        "RISK_INSURANCE_READY",
        "Scor Pregătire Asigurare Embedded",
        `${snapshot.insuranceReadinessPassed} / 3 criterii`,
        "3 / 3",
        snapshot.insuranceReadiness.status,
      ],
      [
        "GROWTH_REPEAT_RENTER",
        "Rată Repetitivitate Chiriași (%)",
        formatPct(snapshot.repeatRenterRatePct),
        ">= 30%",
        snapshot.repeatRenterStatus,
      ],
      [
        "GROWTH_CROSS_SIDE",
        "Conversie Chiriaș -> Ofertant (%)",
        formatPct(snapshot.crossSideConversionPct),
        ">= 10%",
        snapshot.crossSideStatus,
      ],
      [
        "OPS_RESPONSE_TIME",
        "Timp Mediu Răspuns Ofertant (ore)",
        snapshot.avgOwnerResponseHours !== null
          ? `${snapshot.avgOwnerResponseHours} ore`
          : "N/A",
        "< 4 ore",
        snapshot.responseTimeStatus,
      ],
      [
        "OPS_RATING_AVG",
        "Rating Mediu Platformă",
        `${snapshot.avgRating.toFixed(2)} / 5 (${snapshot.reviewsCount} recenzii)`,
        ">= 4.6",
        snapshot.ratingStatus,
      ],
      [
        "MKT_CAC_EST",
        "CAC Estimat (Simulator)",
        opexSim.cacRon !== null ? `${formatRon(opexSim.cacRon, 2)} RON` : "N/A",
        "<= 30 RON",
        opexSim.cacStatus,
      ],
      [
        "FIN_EBITDA_SIM",
        "EBITDA Estimat Lunar (Simulator)",
        `${formatRon(opexSim.estimatedMonthlyEbitdaRon, 2)} RON (${formatEur(opexSim.estimatedMonthlyEbitdaRon)} EUR)`,
        `OpEx ${formatRon(monthlyFixedOpexRon + monthlyMarketingBudgetRon)} RON`,
        opexSim.estimatedMonthlyEbitdaRon >= 0 ? "green" : "yellow",
      ],
    ];

    for (const city of snapshot.cities) {
      rows.push([
        "CITY_RADAR",
        `Oraș: ${city.city}`,
        `${city.activeListings} obj | ${city.activeB2cCompanies} B2C | GMV 30z: ${formatRon(city.gmvLast30dRon)} RON | Utilizare: ${formatPct(city.utilizationRatePct)} | Acceptare: ${formatPct(city.acceptanceRatePct)}`,
        ">= 80 obj & >= 5 B2C",
        city.adsReadiness,
      ]);
    }

    exportRowsToCsv(`renta-kpi-financiar-${periodKey}-${stamp}.csv`, headers, rows);
  }

  const gmvMeta = getHealthMeta(snapshot.gmvStatus);
  const revMeta = getHealthMeta(snapshot.revenueStatus);
  const breakMeta = getHealthMeta(snapshot.breakevenStatus);
  const takeRateMeta = getHealthMeta(snapshot.takeRateStatus);
  const aovMeta = getHealthMeta(snapshot.aovStatus);
  const unitMarginMeta = getHealthMeta(snapshot.unitMarginStatus);
  const insuranceMeta = getHealthMeta(snapshot.insuranceReadiness.status);

  return (
    <div className="space-y-6">
      {/* ====================================================================
          BARĂ DE CONTROL: Interval, Benchmark 3 Ani, Dual RON/EUR & Export CSV
          ==================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-ochre-light text-ochre text-[11px] font-semibold">
              <Landmark
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>KPI Financiari & Unit Economics</span>
            </span>
            <span className="font-mono text-[11px] text-ink-muted bg-slate-100 px-2 py-0.5 rounded-md">
              1 € = {EUR_TO_RON_RATE} RON
            </span>
          </div>
          <h2 className="font-display font-bold text-lg text-ink">
            Tablou Financiar, Lichiditate & Pregătire Asigurare
          </h2>
          <p className="text-xs text-ink-muted">
            Indicatori calculați live din rezervări, listări, dispute, probe foto
            și recenzii, comparați cu proiecția Supply-First pe 3 ani.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector Orizont Benchmark (Anul 1 / 2 / 3) */}
          <div
            role="group"
            aria-label="Țintă plan de business"
            className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5"
          >
            {([1, 2, 3] as const).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setTargetYear(yr)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  targetYear === yr
                    ? "bg-white text-ochre shadow-2xs border border-slate-200/80"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Anul {yr}
              </button>
            ))}
          </div>

          {/* Toggle afișare duală RON / EUR */}
          <button
            type="button"
            onClick={() => setShowEur((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              showEur
                ? "bg-ochre-light/70 border-ochre/30 text-ochre"
                : "bg-white border-slate-200 text-ink-muted hover:text-ink"
            }`}
          >
            <Coins
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>{showEur ? "RON + €" : "Doar RON"}</span>
          </button>

          <button
            type="button"
            onClick={handleExportFinancialCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors cursor-pointer"
          >
            <Download
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-ink transition-colors cursor-pointer"
          >
            <RefreshCw
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Actualizează</span>
          </button>
        </div>
      </div>

      {/* Selector Interval de Timp */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Interval de calcul KPI"
          className="flex flex-wrap items-center gap-1.5"
        >
          {KPI_PERIOD_OPTIONS.map((opt) => {
            const active = periodKey === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriodKey(opt.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? "bg-ochre text-white border-ochre shadow-xs"
                    : "bg-white text-ink-muted border-slate-200 hover:border-ochre/40 hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <span className="text-[11px] text-ink-muted font-mono">
          Țintă activă: {activeTarget.label} ({activeTarget.scopeLabel})
        </span>
      </div>

      {/* ====================================================================
          RÂNDUL 1 — 4 CARDURI NORTH STAR (FINANCIARI & UNIT ECONOMICS)
          ==================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* Card 1: GMV (Volum Brut Tranzacționat) */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3 shadow-2xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0">
                <TrendingUp
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted inline-flex items-center gap-1">
                  <span>GMV (Volum Brut)</span>
                  <KpiInfoTooltip kpiKey="FIN_GMV" align="left" />
                </p>
                <p className="text-[10px] font-mono text-ink-muted">FIN_GMV</p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${gmvMeta.pillClass}`}
            >
              {gmvMeta.label}
            </span>
          </div>

          <div>
            <p className="font-display text-2xl font-extrabold text-ink tabular-nums">
              {formatRon(snapshot.gmvRon)}{" "}
              <span className="text-sm font-semibold text-ink-muted">RON</span>
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-ink-muted">
              {showEur && (
                <span className="font-mono">
                  &asymp; {formatEur(snapshot.gmvRon)} €
                </span>
              )}
              {snapshot.gmvMomDeltaPct !== null && (
                <span
                  className={`inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold ${
                    snapshot.gmvMomDeltaPct >= 0
                      ? "text-emerald-700"
                      : "text-rose-600"
                  }`}
                >
                  {snapshot.gmvMomDeltaPct >= 0 ? (
                    <ArrowUpRight className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <ArrowDownRight className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                  )}
                  {snapshot.gmvMomDeltaPct > 0 ? "+" : ""}
                  {formatPct(snapshot.gmvMomDeltaPct)} MoM
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-ink-muted">
                Țintă interval ({activeTarget.label})
              </span>
              <span className="font-mono font-semibold text-ink tabular-nums">
                {formatPct(snapshot.gmvProgressPct)}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${gmvMeta.barClass}`}
                style={{ width: `${Math.min(100, Math.max(0, snapshot.gmvProgressPct))}%` }}
              />
            </div>
            <p className="text-[11px] text-ink-muted">
              Prag: {formatRon(snapshot.gmvTargetForPeriodRon)} RON &middot;{" "}
              {snapshot.confirmedOrCompletedCount} rez. confirmate/finalizate
            </p>
          </div>
        </div>

        {/* Card 2: Venit Net Platformă */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3 shadow-2xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Wallet
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted inline-flex items-center gap-1">
                  <span>Venit Net Platformă</span>
                  <KpiInfoTooltip kpiKey="FIN_REV" align="center" />
                </p>
                <p className="text-[10px] font-mono text-ink-muted">FIN_REV</p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${revMeta.pillClass}`}
            >
              {revMeta.label}
            </span>
          </div>

          <div>
            <p className="font-display text-2xl font-extrabold text-ink tabular-nums">
              {formatRon(snapshot.platformRevenueRon, 2)}{" "}
              <span className="text-sm font-semibold text-ink-muted">RON</span>
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-ink-muted">
              {showEur && (
                <span className="font-mono">
                  &asymp; {formatEur(snapshot.platformRevenueRon)} €
                </span>
              )}
              <span className="font-mono text-[11px]">
                Marjă brută est.:{" "}
                <strong className="text-ink">
                  {formatPct(snapshot.estimatedGrossMarginPct)}
                </strong>
              </span>
            </div>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-ink-muted">
                Țintă venit ({activeTarget.label})
              </span>
              <span className="font-mono font-semibold text-ink tabular-nums">
                {formatPct(snapshot.revenueProgressPct)}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${revMeta.barClass}`}
                style={{
                  width: `${Math.min(100, Math.max(0, snapshot.revenueProgressPct))}%`,
                }}
              />
            </div>
            <p className="text-[11px] text-ink-muted">
              Prag: {formatRon(snapshot.revenueTargetForPeriodRon)} RON &middot;{" "}
              {snapshot.completedBookingsCount} finalizate
            </p>
          </div>
        </div>

        {/* Card 3: Progres Break-Even (600 rezervări / lună) */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3 shadow-2xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                <Target
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted inline-flex items-center gap-1">
                  <span>Break-Even Operațional</span>
                  <KpiInfoTooltip kpiKey="FIN_BREAKEVEN_PCT" align="center" />
                </p>
                <p className="text-[10px] font-mono text-ink-muted">
                  FIN_BREAKEVEN_PCT
                </p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${breakMeta.pillClass}`}
            >
              {formatPct(snapshot.breakevenProgressPct)}
            </span>
          </div>

          <div>
            <p className="font-display text-2xl font-extrabold text-ink tabular-nums">
              {snapshot.completedBookingsLast30d}{" "}
              <span className="text-sm font-semibold text-ink-muted">
                / {KPI_MILESTONES.BREAKEVEN_BOOKINGS_PER_MONTH} rez.
              </span>
            </p>
            <p className="text-xs text-ink-muted mt-0.5">
              Finalizate în ultimele 30 zile (~
              {(snapshot.completedBookingsLast30d / 30).toFixed(1)} rez./zi vs
              20/zi)
            </p>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-ink-muted">
                Țintă An {activeTarget.year}:{" "}
                {formatRon(activeTarget.completedBookingsPerMonth)}/lună
              </span>
              <span className="font-mono font-semibold text-ink">
                600/lună
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${breakMeta.barClass}`}
                style={{
                  width: `${Math.min(100, Math.max(0, snapshot.breakevenProgressPct))}%`,
                }}
              />
            </div>
            <p className="text-[11px] text-ink-muted">
              Acoperă ~15.000 RON/lună OpEx la marjă ~25 RON/rez.
            </p>
          </div>
        </div>

        {/* Card 4: Take Rate, AOV & Marjă / Rezervare */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-2.5 shadow-2xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Percent
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted inline-flex items-center gap-1">
                  <span>Take Rate & Unit Economics</span>
                  <KpiInfoTooltip kpiKey="FIN_TAKE_RATE" align="right" />
                </p>
                <p className="text-[10px] font-mono text-ink-muted">
                  TAKE_RATE &middot; AOV &middot; MARGIN
                </p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${takeRateMeta.pillClass}`}
            >
              {formatPct(snapshot.effectiveTakeRatePct)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
              <p className="text-[10px] font-semibold text-ink-muted uppercase inline-flex items-center gap-1">
                <span>AOV Mediu</span>
                <KpiInfoTooltip kpiKey="FIN_AOV" align="center" />
              </p>
              <p className="font-display text-base font-extrabold text-ink tabular-nums">
                {formatRon(snapshot.aovRon)} RON
              </p>
              <p
                className={`text-[10px] font-semibold ${
                  aovMeta.label === "În țintă"
                    ? "text-emerald-700"
                    : aovMeta.label === "Atenție"
                      ? "text-amber-700"
                      : "text-rose-600"
                }`}
              >
                Țintă &ge; {activeTarget.aovRonTarget} RON
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
              <p className="text-[10px] font-semibold text-ink-muted uppercase inline-flex items-center gap-1">
                <span>Marjă / Rez.</span>
                <KpiInfoTooltip kpiKey="FIN_UNIT_MARGIN" align="right" />
              </p>
              <p className="font-display text-base font-extrabold text-ink tabular-nums">
                {formatRon(snapshot.estimatedContributionMarginPerBookingRon, 1)}{" "}
                RON
              </p>
              <p
                className={`text-[10px] font-semibold ${
                  unitMarginMeta.label === "În țintă"
                    ? "text-emerald-700"
                    : unitMarginMeta.label === "Atenție"
                      ? "text-amber-700"
                      : "text-rose-600"
                }`}
              >
                Țintă &ge; 24 RON
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100 text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <span>
                AOV P2P:{" "}
                <strong className="font-mono text-ink">
                  {formatRon(snapshot.aovP2pRon)} RON
                </strong>
              </span>
              <KpiInfoTooltip kpiKey="FIN_AOV_SPLIT" align="right" />
            </span>
            <span>
              AOV B2C:{" "}
              <strong className="font-mono text-ink">
                {formatRon(snapshot.aovB2cRon)} RON
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* ====================================================================
          RÂNDUL 2 — RADARUL DE LICHIDITATE PE ORAȘE („SUPPLY-FIRST”)
          ==================================================================== */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0 mt-0.5">
              <MapPin
                className="w-4 h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display font-bold text-base text-ink">
                  Radarul de Lichiditate pe Orașe (Supply-First)
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-[11px] font-semibold">
                  {readyCitiesCount} / {snapshot.cities.length} Gata de Ads
                </span>
              </div>
              <p className="text-xs text-ink-muted mt-0.5">
                Prag de aprindere reclame plătite (Ads):{" "}
                <strong className="text-ink">&ge; 80 obiecte active</strong> și{" "}
                <strong className="text-ink">&ge; 5 firme B2C ancoră</strong> per
                oraș.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setCoreCitiesOnly(false)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                !coreCitiesOnly
                  ? "bg-white text-ink shadow-2xs border border-slate-200/80"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Toate orașele ({snapshot.cities.length})
            </button>
            <button
              type="button"
              onClick={() => setCoreCitiesOnly(true)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                coreCitiesOnly
                  ? "bg-white text-ochre shadow-2xs border border-slate-200/80"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              6 Hub-uri Core
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200/80">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold text-ink-muted uppercase tracking-wide">
                <th className="py-2.5 px-3">Oraș</th>
                <th className="py-2.5 px-3 text-right">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Obiecte Active</span>
                    <KpiInfoTooltip kpiKey="CITY_SUPPLY" position="bottom" align="left" />
                  </span>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Firme B2C</span>
                    <KpiInfoTooltip kpiKey="CITY_B2C" position="bottom" align="center" />
                  </span>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Utilizare 30z</span>
                    <KpiInfoTooltip kpiKey="CITY_UTIL" position="bottom" align="center" />
                  </span>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Acceptare</span>
                    <KpiInfoTooltip kpiKey="CITY_ACCEPT_RATE" position="bottom" align="center" />
                  </span>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>GMV 30z</span>
                    <KpiInfoTooltip kpiKey="CITY_GMV_30D" position="bottom" align="right" />
                  </span>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Mix B2C</span>
                    <KpiInfoTooltip kpiKey="CITY_MIX" position="bottom" align="right" />
                  </span>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Status Ads</span>
                    <KpiInfoTooltip kpiKey="CITY_ADS_READY" position="bottom" align="right" />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleCities.map((row) => {
                const adsMeta = getAdsReadinessMeta(row.adsReadiness);
                const supplyPct = Math.min(
                  100,
                  Math.round(
                    (row.activeListings / KPI_MILESTONES.CITY_READY_LISTINGS) *
                      100
                  )
                );
                return (
                  <tr
                    key={row.city}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-2.5 px-3 font-semibold text-ink whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span>{row.city}</span>
                        {row.isCoreHub && (
                          <span className="px-1.5 py-0.2 rounded bg-ochre-light text-ochre text-[10px] font-mono font-semibold">
                            HUB
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <div className="inline-flex flex-col items-end gap-1">
                        <span
                          className={`font-semibold ${
                            row.activeListings >= 80
                              ? "text-emerald-700"
                              : row.activeListings >= 50
                                ? "text-amber-700"
                                : "text-ink"
                          }`}
                        >
                          {row.activeListings}{" "}
                          <span className="text-[10px] text-ink-muted">/ 80</span>
                        </span>
                        <div className="w-16 h-1 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              row.activeListings >= 80
                                ? "bg-ochre"
                                : row.activeListings >= 50
                                  ? "bg-amber-500"
                                  : "bg-rose-400"
                            }`}
                            style={{ width: `${supplyPct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <span
                        className={`font-semibold ${
                          row.activeB2cCompanies >= 5
                            ? "text-emerald-700"
                            : row.activeB2cCompanies >= 3
                              ? "text-amber-700"
                              : "text-ink-muted"
                        }`}
                      >
                        {row.activeB2cCompanies}
                      </span>
                      <span className="text-[10px] text-ink-muted"> / 5</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <span
                        className={
                          row.utilizationRatePct >= 25
                            ? "text-emerald-700 font-semibold"
                            : row.utilizationRatePct >= 10
                              ? "text-amber-700 font-semibold"
                              : "text-ink-muted"
                        }
                      >
                        {formatPct(row.utilizationRatePct)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <span
                        className={
                          row.acceptanceRatePct >= 70
                            ? "text-emerald-700 font-semibold"
                            : row.acceptanceRatePct >= 50
                              ? "text-amber-700 font-semibold"
                              : "text-ink-muted"
                        }
                      >
                        {formatPct(row.acceptanceRatePct)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-ink">
                        {formatRon(row.gmvLast30dRon)} RON
                      </span>
                      {showEur && row.gmvLast30dRon > 0 && (
                        <span className="block text-[10px] text-ink-muted">
                          {formatEur(row.gmvLast30dRon)} €
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-muted">
                      {formatPct(row.b2cGmvSharePct, 0)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold ${adsMeta.badgeClass}`}
                      >
                        {adsMeta.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* ====================================================================
          RÂNDUL 3 — RISC, FRAUDĂ & PREGĂTIRE ASIGURARE EMBEDDED
          ==================================================================== */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck
                className="w-4 h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display font-bold text-base text-ink">
                  Risc, Fraudă & Pregătire Asigurare Embedded
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-mono text-[11px] font-semibold ${insuranceMeta.pillClass}`}
                >
                  <span>
                    Scor Asigurare: {snapshot.insuranceReadinessPassed} / 3
                  </span>
                  <KpiInfoTooltip kpiKey="RISK_INSURANCE_READY" align="left" />
                </span>
              </div>
              <p className="text-xs text-ink-muted mt-0.5">
                Metrici necesare pentru negocierea poliței embedded (Omocom,
                Wakam, Allianz-Țiriac / Groupama) și eliminarea garanției blocate.
              </p>
            </div>
          </div>
        </div>

        {/* Checklist celor 3 praguri de pregătire asigurare */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div
            className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
              snapshot.insuranceReadiness.volumePassed
                ? "bg-emerald-50/50 border-emerald-200"
                : "bg-slate-50/70 border-slate-200/80"
            }`}
          >
            {snapshot.insuranceReadiness.volumePassed ? (
              <CheckCircle2
                className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <Gauge
                className="w-4 h-4 text-ink-muted shrink-0 mt-0.5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            )}
            <div className="space-y-1 min-w-0 flex-1">
              <p className="text-xs font-bold text-ink">
                1. Volum &ge; 2.500 rez./an (sau &ge; 500/lună)
              </p>
              <p className="text-[11px] text-ink-muted font-mono">
                Ritm anualizat:{" "}
                <strong className="text-ink">
                  {formatRon(snapshot.insuranceReadiness.annualizedBookings)}/an
                </strong>{" "}
                ({snapshot.insuranceReadiness.last30dBookings}/30z)
              </p>
            </div>
          </div>

          <div
            className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
              snapshot.insuranceReadiness.lossRatioPassed
                ? "bg-emerald-50/50 border-emerald-200"
                : "bg-slate-50/70 border-slate-200/80"
            }`}
          >
            {snapshot.insuranceReadiness.lossRatioPassed ? (
              <CheckCircle2
                className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            )}
            <div className="space-y-1 min-w-0 flex-1">
              <p className="text-xs font-bold text-ink">
                2. Loss Ratio &lt; 2,0% din GMV
              </p>
              <p className="text-[11px] text-ink-muted font-mono">
                Actual:{" "}
                <strong className="text-ink">
                  {formatPct(snapshot.estimatedLossRatioPct, 2)}
                </strong>{" "}
                (daune: {formatRon(snapshot.disputeLossRon)} RON)
              </p>
            </div>
          </div>

          <div
            className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
              snapshot.insuranceReadiness.handoverProofPassed
                ? "bg-emerald-50/50 border-emerald-200"
                : "bg-slate-50/70 border-slate-200/80"
            }`}
          >
            {snapshot.insuranceReadiness.handoverProofPassed ? (
              <CheckCircle2
                className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <Camera
                className="w-4 h-4 text-ink-muted shrink-0 mt-0.5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            )}
            <div className="space-y-1 min-w-0 flex-1">
              <p className="text-xs font-bold text-ink">
                3. Poze Predare & Primire &ge; 90%
              </p>
              <p className="text-[11px] text-ink-muted font-mono">
                Actual:{" "}
                <strong className="text-ink">
                  {formatPct(snapshot.handoverProofPct)}
                </strong>{" "}
                ({snapshot.completedWithBothHandoverProofs}/
                {snapshot.completedBookingsCount} complete)
              </p>
            </div>
          </div>
        </div>

        {/* 4 Mini-Carduri Risc detaliate */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              {
                code: "RISK_DISPUTE_RATE",
                align: "left",
                label: "Rată de Dispute",
                value: formatPct(snapshot.disputeRatePct, 2),
                sub: `${snapshot.disputesCountInPeriod} dispute · Țintă < 1,5%`,
                status: snapshot.disputeRateStatus,
              },
              {
                code: "RISK_LOSS_RATIO",
                align: "center",
                label: "Loss Ratio Estimat",
                value: formatPct(snapshot.estimatedLossRatioPct, 2),
                sub: `${formatRon(snapshot.disputeLossRon)} RON daune · < 2%`,
                status: snapshot.lossRatioStatus,
              },
              {
                code: "RISK_VERIFIED_USERS",
                align: "center",
                label: "Acoperire Verificare",
                value: formatPct(snapshot.verifiedPhonePct),
                sub: `KYB Firme: ${formatPct(snapshot.verifiedBusinessKybPct)} · ≥ 90%`,
                status: snapshot.verifiedUsersStatus,
              },
              {
                code: "RISK_HANDOVER_PROOF",
                align: "right",
                label: "Dovadă Predare/Primire",
                value: formatPct(snapshot.handoverProofPct),
                sub: `Orice probă: ${snapshot.completedWithAnyHandoverProof} rez. · ≥ 90%`,
                status: snapshot.handoverProofStatus,
              },
            ] as const
          ).map((item) => {
            const meta = getHealthMeta(item.status);
            return (
              <div
                key={item.code}
                className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-ink-muted inline-flex items-center gap-1">
                    <span>{item.label}</span>
                    <KpiInfoTooltip kpiKey={item.code} align={item.align} />
                  </span>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                    aria-label={meta.label}
                  />
                </div>
                <p className="font-display text-xl font-extrabold text-ink tabular-nums">
                  {item.value}
                </p>
                <p className="text-[11px] text-ink-muted">{item.sub}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ====================================================================
          RÂNDUL 4 — CREȘTERE, RETENȚIE, ȚINTE 3 ANI & SIMULATOR OPEX / EBITDA
          ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Coloana Stânga (7 col): Creștere, Retenție & Tabel Comparativ 3 Ani */}
        <div className="lg:col-span-7 space-y-5">
          {/* 4 Carduri Grupa 4 */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2">
              <Activity
                className="w-4 h-4 text-ochre shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <h3 className="font-display font-bold text-base text-ink">
                Creștere, Retenție & Experiență Operațională
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  {
                    kpiKey: "GROWTH_REPEAT_RENTER",
                    align: "left",
                    icon: Repeat,
                    label: "Repetitivitate Chiriași",
                    value: formatPct(snapshot.repeatRenterRatePct),
                    sub: `${snapshot.repeatRentersCount} / ${snapshot.uniqueRentersCount} chiriași (≥ 2 rez.) · Țintă ≥ 30%`,
                    status: snapshot.repeatRenterStatus,
                  },
                  {
                    kpiKey: "GROWTH_CROSS_SIDE",
                    align: "right",
                    icon: Users,
                    label: "Chiriaș → Ofertant",
                    value: formatPct(snapshot.crossSideConversionPct),
                    sub: `${snapshot.crossSideUsersCount} utilizatori cross-side · Țintă ≥ 10%`,
                    status: snapshot.crossSideStatus,
                  },
                  {
                    kpiKey: "OPS_RESPONSE_TIME",
                    align: "left",
                    icon: Clock,
                    label: "Timp Mediu Răspuns",
                    value:
                      snapshot.avgOwnerResponseHours !== null
                        ? `${snapshot.avgOwnerResponseHours} ore`
                        : "N/A",
                    sub: "Până la confirmare/respingere · Țintă < 4 ore",
                    status: snapshot.responseTimeStatus,
                  },
                  {
                    kpiKey: "OPS_RATING_AVG",
                    align: "right",
                    icon: Star,
                    label: "Rating Mediu Platformă",
                    value:
                      snapshot.reviewsCount > 0
                        ? `${snapshot.avgRating.toFixed(2)} / 5`
                        : "N/A",
                    sub: `${snapshot.reviewsCount} recenzii · Țintă ≥ 4,6`,
                    status: snapshot.ratingStatus,
                  },
                ] as const
              ).map((card) => {
                const Icon = card.icon;
                const meta = getHealthMeta(card.status);
                return (
                  <div
                    key={card.kpiKey}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                        <Icon
                          className="w-3.5 h-3.5 text-ochre shrink-0"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>{card.label}</span>
                        <KpiInfoTooltip kpiKey={card.kpiKey} align={card.align} />
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full border text-[10px] font-semibold ${meta.pillClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <p className="font-display text-xl font-extrabold text-ink tabular-nums">
                      {card.value}
                    </p>
                    <p className="text-[11px] text-ink-muted">{card.sub}</p>
                  </div>
                );
              })}
            </div>

            {/* Mix GMV P2P vs B2C */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <Building2
                    className="w-3.5 h-3.5 text-ochre shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>Mix GMV B2C vs. P2P (Țintă optimă: 35–55% B2C)</span>
                  <KpiInfoTooltip kpiKey="CITY_MIX" align="left" />
                </span>
                <span className="font-mono font-semibold text-ink">
                  B2C {formatPct(snapshot.b2cGmvSharePct)} / P2P{" "}
                  {formatPct(snapshot.p2pGmvSharePct)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 overflow-hidden flex">
                <div
                  className="bg-ochre h-full transition-all"
                  style={{ width: `${Math.min(100, snapshot.b2cGmvSharePct)}%` }}
                />
                <div
                  className="bg-sky-500 h-full transition-all"
                  style={{ width: `${Math.min(100, snapshot.p2pGmvSharePct)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Tabel Ținte Master 3 Ani vs Real */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-sm text-ink">
                Progres vs. Ținte Master pe 3 Ani (Supply-First)
              </h3>
              <span className="text-[11px] font-mono text-ink-muted">
                Real Live vs. Plan
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200/80">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-ink-muted uppercase">
                    <th className="py-2 px-3">Indicator</th>
                    <th className="py-2 px-3 text-right">Real Live</th>
                    <th className="py-2 px-3 text-right">Anul 1</th>
                    <th className="py-2 px-3 text-right">Anul 2</th>
                    <th className="py-2 px-3 text-right">Anul 3</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums">
                  <tr>
                    <td className="py-2 px-3 font-sans font-semibold text-ink">
                      Firme B2C active
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-ochre">
                      {snapshot.totalActiveB2cCompanies}
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">
                      45–60
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">150</td>
                    <td className="py-2 px-3 text-right text-ink-muted">350</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-semibold text-ink">
                      Obiecte active listate
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-ochre">
                      {formatRon(snapshot.totalActiveListings)}
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">
                      1.300
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">
                      5.000
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">
                      14.000
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-semibold text-ink">
                      GMV (RON)
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-ochre">
                      {formatRon(snapshot.gmvRon)}
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">
                      675k
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">
                      4,06M
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">
                      11,4M
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-semibold text-ink">
                      Take Rate Efectiv
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-ochre">
                      {formatPct(snapshot.effectiveTakeRatePct)}
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">12%</td>
                    <td className="py-2 px-3 text-right text-ink-muted">15%</td>
                    <td className="py-2 px-3 text-right text-ink-muted">16%</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-sans font-semibold text-ink">
                      Venit Total (RON)
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-ochre">
                      {formatRon(snapshot.platformRevenueRon)}
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">81k</td>
                    <td className="py-2 px-3 text-right text-ink-muted">
                      650k
                    </td>
                    <td className="py-2 px-3 text-right text-ink-muted">
                      2,1M
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Coloana Dreapta (5 col): Simulator OpEx, CAC & EBITDA */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 space-y-4 shadow-2xs h-full">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-ochre-light text-ochre flex items-center justify-center shrink-0">
                <Calculator
                  className="w-4 h-4"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-ink">
                  Simulator OpEx, CAC & EBITDA Lunar
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Introdu bugetul lunar de marketing și costurile fixe pentru a
                  estima profitabilitatea operațională și CAC-ul în timp real.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-xs font-semibold text-ink">
                  Costuri fixe OpEx / lună (RON)
                </span>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={monthlyFixedOpexInput}
                  onChange={(e) => setMonthlyFixedOpexInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white px-3 py-2 text-base sm:text-sm font-mono text-ink focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-semibold text-ink">
                  Buget Marketing / lună (RON)
                </span>
                <input
                  type="number"
                  min={0}
                  step={250}
                  value={monthlyMarketingInput}
                  onChange={(e) => setMonthlyMarketingInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white px-3 py-2 text-base sm:text-sm font-mono text-ink focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none"
                />
              </label>
            </div>

            {/* Rezultate Simulator */}
            <div className="space-y-3 pt-1">
              <div
                className={`rounded-2xl border p-4 space-y-1 ${
                  opexSim.estimatedMonthlyEbitdaRon >= 0
                    ? "bg-emerald-50/70 border-emerald-200"
                    : "bg-slate-50 border-slate-200/90"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-muted inline-flex items-center gap-1">
                    <span>EBITDA Estimat Lunar (ritm 30z)</span>
                    <KpiInfoTooltip kpiKey="FIN_EBITDA_SIM" align="right" />
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      opexSim.estimatedMonthlyEbitdaRon >= 0
                        ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                        : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}
                  >
                    {opexSim.estimatedMonthlyEbitdaRon >= 0
                      ? "Profitabil"
                      : "Fază investiție"}
                  </span>
                </div>
                <p
                  className={`font-display text-2xl font-extrabold tabular-nums ${
                    opexSim.estimatedMonthlyEbitdaRon >= 0
                      ? "text-emerald-800"
                      : "text-ink"
                  }`}
                >
                  {opexSim.estimatedMonthlyEbitdaRon > 0 ? "+" : ""}
                  {formatRon(opexSim.estimatedMonthlyEbitdaRon)} RON
                </p>
                {showEur && (
                  <p className="font-mono text-xs text-ink-muted">
                    &asymp; {opexSim.estimatedMonthlyEbitdaEur > 0 ? "+" : ""}
                    {formatRon(opexSim.estimatedMonthlyEbitdaEur)} € / lună
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold text-ink-muted inline-flex items-center gap-1">
                      <span>CAC Estimat</span>
                      <KpiInfoTooltip kpiKey="MKT_CAC_EST" align="center" />
                    </span>
                    <span
                      className={`w-2 h-2 rounded-full ${
                        getHealthMeta(opexSim.cacStatus).dotClass
                      }`}
                    />
                  </div>
                  <p className="font-display text-lg font-extrabold text-ink tabular-nums">
                    {opexSim.cacRon !== null
                      ? `${formatRon(opexSim.cacRon, 1)} RON`
                      : "N/A"}
                  </p>
                  <p className="text-[10px] text-ink-muted">
                    {snapshot.newRentersWithBookingLast30d} chiriași noi (30z)
                    &middot; &le; 30 RON
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 space-y-1">
                  <span className="text-[11px] font-semibold text-ink-muted inline-flex items-center gap-1">
                    <span>Break-Even la OpEx curent</span>
                    <KpiInfoTooltip kpiKey="FIN_BREAKEVEN_OPEX" align="right" />
                  </span>
                  <p className="font-display text-lg font-extrabold text-ink tabular-nums">
                    {opexSim.breakevenBookingsAtCurrentOpex !== null
                      ? `${formatRon(opexSim.breakevenBookingsAtCurrentOpex)} rez.`
                      : "N/A"}
                  </p>
                  <p className="text-[10px] text-ink-muted">
                    OpEx total:{" "}
                    {formatRon(monthlyFixedOpexRon + monthlyMarketingBudgetRon)}{" "}
                    RON/lună
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-slate-50/40 p-3 text-[11px] text-ink-muted space-y-1">
                <div className="flex items-center justify-between">
                  <span>Contribuție lunară estimată (30z):</span>
                  <strong className="font-mono text-ink">
                    {formatRon(opexSim.estimatedMonthlyContributionRon, 2)} RON
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Țintă EBITDA {activeTarget.label}:</span>
                  <strong className="font-mono text-ink">
                    {activeTarget.ebitdaRonAnnualTarget > 0 ? "+" : ""}
                    {formatRon(activeTarget.ebitdaRonAnnualTarget)} RON / an
                  </strong>
                </div>
                <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200/70 text-[10px]">
                  <BadgeCheck
                    className="w-3.5 h-3.5 text-ochre shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>
                    Formula unit margin include Stripe (1,5% + 1,25 RON),
                    provizion daune (4%) și KYC amortizat (2,5 RON).
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
