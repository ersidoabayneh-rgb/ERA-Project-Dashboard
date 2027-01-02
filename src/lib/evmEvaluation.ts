import { Project, isProjectClosed } from '../types';
import { EvmMetrics } from './evmCalculations';
import { parseMonthKey } from './monthlySync';

export type EvalTone = 'good' | 'watch' | 'risk' | 'critical';

export type TimeScenarioNumber = 1 | 2 | 3 | 4;

export interface TimeBaselineMetrics {
  pdMonths: number;
  esMonths: number;
  svtMonths: number;
  spit: number | null;
  tspi: number | null;
  trendEacMonths: number | null;       // PD / SPI(t) = AT + (PD - ES) / SPI(t)
  trendRemMonths: number | null;       // (PD - ES) / SPI(t)
  recoveryEacMonths: number | null;    // AT + (PD - ES)
  recoveryRemMonths: number | null;    // PD - ES
  combinedEacMonths: number | null;    // AT + (PD - ES) / (CPI * SPI(t))
  combinedRemMonths: number | null;    // (PD - ES) / (CPI * SPI(t))
  isAtCeiling: boolean;                // AT > PD or ES >= 99.5% of PV ceiling
  esLabel: string;
}

export interface TimeTrendPoint {
  month: string;
  periodPvPct: number;
  periodEvPct: number;
  cumPvPct: number | null;
  cumEvPct: number | null;
  periodSpi: number | null;
  isStalled: boolean;
}

export interface EarnedScheduleTimeForecast {
  activeScenario: TimeScenarioNumber;
  scenarioTitle: string;
  scenarioConditionLabel: string;
  recommendedFormulaLabel: string;
  recommendedFormulaDetail: string;
  recommendedEacMonths: number | null;
  recommendedRemMonths: number | null;
  recommendedFinishDate: string | null;
  technicalRationale: string;
  hasApprovedEot: boolean;
  hasPendingEot: boolean;
  eotDays: number;
  eotMonths: number;
  interimEotDays: number;
  interimEotMonths: number;
  hasExplicitRevisedCurve: boolean;
  original: TimeBaselineMetrics;
  revised: TimeBaselineMetrics;
  productionRate: {
    remainingWorkEtb: number;
    remainingWorkPct: number;
    recentMonthsCount: number;
    recentAvgEvEtbPerMonth: number | null;
    recentAvgEvPctPerMonth: number | null;
    remainingMonths: number | null;
    eacMonths: number | null;
    finishDate: string | null;
    pendingEotAdjustedPdMonths: number | null;
    pendingEotAdjustedFinishDate: string | null;
  };
  paceAnalysis: {
    paceTrend: 'accelerating' | 'steady' | 'slowing' | 'stalled' | 'unknown';
    stalledMonthsInWindow: number;
    executionMonthsCount: number;
    recent3AvgPctPerMonth: number | null;
    recent3AvgEtbPerMonth: number | null;
    prev3AvgPctPerMonth: number | null;
    trendDeltaPct: number | null;
    nonZeroActiveMonthsAvgPct: number | null;
    nonZeroActiveMonthsCount: number;
    peakMonthLabel: string | null;
    peakMonthPct: number | null;
    lowestMonthLabel: string | null;
    lowestMonthPct: number | null;
    lifetimeAvgPctPerMonth: number | null;
    lifetimeAvgEtbPerMonth: number | null;
    recent3RemMonths: number | null;
    recent3EacMonths: number | null;
    lifetimeRemMonths: number | null;
    lifetimeEacMonths: number | null;
    weightedCompositeRemMonths: number | null;
    weightedCompositeEacMonths: number | null;
    reportingLagMonths: number;
    timeElapsedPct: number | null;
    requiredPctPerMonth: number | null;
    requiredEtbPerMonth: number | null;
    paceMultiple: number | null;
    optimisticEacMonths: number | null;
    conservativeEacMonths: number | null;
    cautions: string[];
    recentSeries: TimeTrendPoint[];
  };
}

export interface EarnedScheduleMetrics {
  available: boolean;
  reason?: string;
  atMonths: number;          // Actual Time (AT) in months elapsed on curve
  esMonths: number;          // Earned Schedule (ES) in months interpolated on PV curve
  pdMonths: number;          // Original Planned Duration (PD) in months
  revisedDurationMonths: number; // PD + approved EOT in months
  svtMonths: number;         // SV(t) = ES - AT (negative = behind schedule in months)
  spit: number | null;       // SPI(t) = ES / AT (time-based schedule efficiency)
  ieacTimeMonths: number | null; // IEAC(t) = Active scenario forecast total duration
  tvacMonths: number | null; // TVAC = PD - IEAC(t) (negative = late finish vs original)
  revisedTvacMonths: number | null; // Revised Duration - IEAC(t)
  tspiOriginal: number | null; // (PD - ES) / (PD - AT)
  tspiRevised: number | null;  // (PD_rev - ES_rev) / (PD_rev - AT)
  originalFinishDate: string | null;
  revisedFinishDate: string | null;
  forecastFinishDate: string | null;
  atLabel: string;           // Reporting month label
  esLabel: string;           // Equivalent baseline month label
  isSpiConverging: boolean;  // True when plannedPct >= 90% (classical SPI converges toward 1.0)
  timeForecast: EarnedScheduleTimeForecast;
}

export interface PeriodPerformanceRow {
  month: string;
  monthIndex: number;
  pvPct: number | null;
  revPvPct: number | null;
  evPct: number | null;
  periodPvPct: number | null;
  periodEvPct: number | null;
  pvEtb: number | null;
  evEtb: number | null;
  periodSpi: number | null;
  cumSpi: number | null;
}

export interface AuditDiagnostic {
  id: string;
  code: string;
  title: string;
  severity: 'ok' | 'warn' | 'critical';
  finding: string;
  basis: string;
}

export interface CorrectiveAction {
  id: string;
  priority: 'Immediate' | 'High' | 'Monitor';
  area: 'Cost' | 'Schedule' | 'Forecast' | 'Governance' | 'Data';
  action: string;
  trigger: string;
  owner: string;
}

export interface EvaluationDimension {
  key: 'cost' | 'schedule' | 'forecast' | 'governance';
  label: string;
  rating: string;
  tone: EvalTone;
  primaryMetric: string;
  benchmark: string;
  summary: string;
}

export interface EvmProfessionalEvaluation {
  // Standard PMI % metrics
  pctComplete: number;       // EV / BAC * 100
  pctScheduled: number;      // PV / BAC * 100
  pctSpent: number;          // AC / BAC * 100
  burnGapPct: number;        // pctSpent - pctComplete (+ = spending faster than work earned)
  cvPctEv: number;           // (EV - AC) / EV * 100 (standard PMI CV%)
  svPctPv: number;           // (EV - PV) / PV * 100 (standard PMI SV%)
  vacPctBac: number;         // (BAC - EAC) / BAC * 100

  // Composite indexes & independent forecasts
  csi: number;               // Critical Ratio / Cost-Schedule Index = CPI * SPI
  csiTone: EvalTone;
  csiLabel: string;
  weightedIndex: number;     // 0.8 * CPI + 0.2 * SPI (DoD / PMI composite)
  ieacWeighted: number;      // AC + (BAC - EV) / (0.8*CPI + 0.2*SPI)
  eacRange: {
    low: number;
    lowLabel: string;
    mostLikely: number;
    high: number;
    highLabel: string;
    spread: number;
    spreadPctOfBac: number;
  };

  // Earned Schedule (time-based)
  es: EarnedScheduleMetrics;

  // Christensen CPI stability rule
  cpiStability: {
    stage: 'early' | 'stabilizing' | 'stabilized';
    label: string;
    detail: string;
    expectedDriftBand: string;
  };

  // TCPI realism test
  tcpiRealism: {
    bacGap: number | null;       // TCPI(BAC) - CPI
    thresholdGap: number | null; // TCPI(120%) - CPI
    isBacRealistic: boolean;
    isThresholdRealistic: boolean;
    bacVerdict: string;
    thresholdVerdict: string;
  };

  // Period velocity & monthly breakdown
  periodRows: PeriodPerformanceRow[];
  avgRecentMonthlyEarnedPct: number | null;
  requiredMonthlyEarnedPct: number | null;
  recentMonthsCounted: number;

  // Contract baseline drift
  baselineDrift: {
    variationEtb: number;
    variationPct: number;
    eotDays: number;
    interimEotDays: number;
    revisedContractEtb: number;
    hasSignificantCostDrift: boolean;
    hasTimeExtension: boolean;
  };

  // Executive synthesis
  verdict: {
    rating: string;
    tone: EvalTone;
    headline: string;
    narrative: string;
    isClosed: boolean;
  };
  dimensions: EvaluationDimension[];
  diagnostics: AuditDiagnostic[];
  actions: CorrectiveAction[];
}

const DAYS_PER_MONTH = 30.4375;

function parseNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function addDaysIso(startIso: string | undefined, days: number): string | null {
  if (!startIso) return null;
  const parsed = new Date(startIso);
  if (Number.isNaN(parsed.getTime())) return null;
  const target = new Date(parsed.getTime() + Math.round(days) * 86_400_000);
  return target.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatMonthCoord(m: number): string {
  return `M${m.toFixed(1)}`;
}

/**
 * Computes a complete, deterministic PMI / ANSI-EIA-748 / Earned Schedule
 * evaluation on top of the canonical EvmMetrics output.
 */
export function evaluateProjectEvm(
  project: Project,
  evm: EvmMetrics,
  options?: { tcpiAlertThreshold?: number }
): EvmProfessionalEvaluation {
  const tcpiAlertThreshold = options?.tcpiAlertThreshold ?? 1.05;
  const {
    BAC,
    AC,
    EV,
    PV,
    CPI,
    SPI,
    CV,
    SV,
    VAC,
    EAC,
    plannedPct,
    actualPct,
    tcpiBac,
    tcpiThreshold,
    budgetThreshold,
    isOriginalBudgetExhausted,
    isBudgetThresholdExceeded,
    remainingFundsThreshold,
    eacScenarios,
  } = evm;

  const isClosed = isProjectClosed(project.status);

  // 1. Standard PMI percentages
  const pctComplete = BAC > 0 ? (EV / BAC) * 100 : 0;
  const pctScheduled = BAC > 0 ? (PV / BAC) * 100 : 0;
  const pctSpent = BAC > 0 ? (AC / BAC) * 100 : 0;
  const burnGapPct = pctSpent - pctComplete;
  const cvPctEv = EV > 0 ? (CV / EV) * 100 : 0;
  const svPctPv = PV > 0 ? (SV / PV) * 100 : 0;
  const vacPctBac = BAC > 0 ? (VAC / BAC) * 100 : 0;

  // 2. Composite indexes & Weighted IEAC (0.8 CPI + 0.2 SPI)
  const csi = CPI * SPI;
  const csiTone: EvalTone =
    csi >= 1.0 ? 'good' : csi >= 0.9 ? 'watch' : csi >= 0.8 ? 'risk' : 'critical';
  const csiLabel =
    csi >= 1.0
      ? 'Healthy'
      : csi >= 0.9
      ? 'Watch'
      : csi >= 0.8
      ? 'At Risk'
      : 'Critical';

  const weightedIndex = 0.8 * CPI + 0.2 * SPI;
  const remainingWork = Math.max(0, BAC - EV);
  const ieacWeighted = weightedIndex > 0 ? AC + remainingWork / weightedIndex : BAC;

  // EAC Forecast Range (excluding manual unless it sets an extreme, keep 3 formulaic + weighted)
  const formulaCandidates = eacScenarios
    .filter(s => s.id !== 'bottom_up_etc')
    .map(s => ({ label: `S${s.number}`, val: s.eac }));
  const allCandidates = [...formulaCandidates, { label: 'IEAC (0.8/0.2)', val: ieacWeighted }];
  const sortedCandidates = [...allCandidates].sort((a, b) => a.val - b.val);
  const lowItem = sortedCandidates[0];
  const highItem = sortedCandidates[sortedCandidates.length - 1];
  const s1Eac = eacScenarios.find(s => s.id === 'cpi_continues')?.eac ?? EAC;
  const spread = Math.max(0, highItem.val - lowItem.val);

  const eacRange = {
    low: lowItem.val,
    lowLabel: lowItem.label,
    mostLikely: s1Eac,
    high: highItem.val,
    highLabel: highItem.label,
    spread,
    spreadPctOfBac: BAC > 0 ? (spread / BAC) * 100 : 0,
  };

  // 3. Build chronologically sorted period-by-period rows from project.monthly
  const rawMonthlyList = (project.monthly || []).filter(m => (m.month || '').trim());
  const startDtParsed = project.startDate ? new Date(project.startDate) : null;
  const hasValidStartDt = Boolean(startDtParsed && !Number.isNaN(startDtParsed.getTime()));

  const monthlyListWithMeta = rawMonthlyList.map((m, origOrder) => {
    const parsedM = parseMonthKey(m.month);
    const sortKey = parsedM ? parsedM.year * 12 + parsedM.monthIndex : Number.MAX_SAFE_INTEGER;
    return { m, origOrder, parsedM, sortKey };
  });

  const allHaveParsedMonth =
    monthlyListWithMeta.length > 0 && monthlyListWithMeta.every(item => item.parsedM !== null);
  const sortedMonthlyMeta = allHaveParsedMonth
    ? [...monthlyListWithMeta].sort((a, b) => a.sortKey - b.sortKey || a.origOrder - b.origOrder)
    : monthlyListWithMeta;

  let origReached100 = false;
  let revReached100 = false;
  let prevPvPct: number | null = null;
  let prevEvPct: number | null = null;

  const periodRows: PeriodPerformanceRow[] = sortedMonthlyMeta.map(({ m, parsedM }, idx) => {
    const rawOrig = parseNum(m.originalPlan);
    const rawRev = parseNum(m.revisedPlan);
    const rawAct = parseNum(m.actual);

    let pvPct: number | null = null;
    if (origReached100) {
      pvPct = 100;
    } else if (rawOrig !== null) {
      pvPct = Math.min(100, Math.max(0, rawOrig));
      if (pvPct >= 100) origReached100 = true;
    }

    let revPvPct: number | null = null;
    if (revReached100) {
      revPvPct = 100;
    } else if (rawRev !== null) {
      revPvPct = Math.min(100, Math.max(0, rawRev));
      if (revPvPct >= 100) revReached100 = true;
    }

    const evPct = rawAct !== null && rawAct > 0 ? Math.max(0, rawAct) : null;

    const periodPvPct =
      pvPct !== null ? Math.max(0, prevPvPct !== null ? pvPct - prevPvPct : pvPct) : null;
    const periodEvPct =
      evPct !== null ? Math.max(0, prevEvPct !== null ? evPct - prevEvPct : evPct) : null;

    if (pvPct !== null) prevPvPct = pvPct;
    if (evPct !== null) prevEvPct = evPct;

    const periodSpi =
      periodPvPct !== null && periodPvPct > 0.05 && periodEvPct !== null
        ? periodEvPct / periodPvPct
        : null;
    const cumSpi = pvPct !== null && pvPct > 0 && evPct !== null ? evPct / pvPct : null;

    // Calendar month coordinate relative to startDate when both are valid
    let monthCoord = idx + 1;
    if (hasValidStartDt && startDtParsed && parsedM) {
      const startY = startDtParsed.getFullYear();
      const startM = startDtParsed.getMonth();
      const rel = (parsedM.year - startY) * 12 + (parsedM.monthIndex - startM) + 1;
      if (rel >= 1) {
        monthCoord = rel;
      }
    }

    return {
      month: (m.month || '').trim(),
      monthIndex: monthCoord,
      pvPct,
      revPvPct,
      evPct,
      periodPvPct,
      periodEvPct,
      pvEtb: pvPct !== null ? BAC * (pvPct / 100) : null,
      evEtb: evPct !== null ? BAC * (evPct / 100) : null,
      periodSpi,
      cumSpi,
    };
  });

  // 4. Earned Schedule (Walt Lipke Method)
  const origDays = parseNum(project.origDays) ?? 0;
  const eotDays = parseNum(project.eotDays) ?? 0;
  const interimEotDays = parseNum(project.interimEotDays) ?? 0;

  // Determine reporting index (AT) consistent with evmCalculations.ts
  let activeIdx = -1;
  if (project.kpiActiveMonth) {
    activeIdx = periodRows.findIndex(
      r => r.month.toLowerCase().trim() === project.kpiActiveMonth?.toLowerCase().trim()
    );
  }
  if (activeIdx === -1) {
    const withActual = periodRows.filter(r => r.evPct !== null && r.evPct > 0);
    if (withActual.length > 0) {
      activeIdx = periodRows.indexOf(withActual[withActual.length - 1]);
    }
  }

  // Recent Monthly Velocity (inclusive of 0% / stalled months once execution begins)
  const upToActiveRows = periodRows.slice(0, activeIdx >= 0 ? activeIdx + 1 : periodRows.length);
  const firstActiveRowIdx = upToActiveRows.findIndex(r => r.evPct !== null && r.evPct > 0);
  const executionRows =
    firstActiveRowIdx >= 0 ? upToActiveRows.slice(firstActiveRowIdx) : [];

  const recentSlice = executionRows.slice(-6);
  const recent3Slice = executionRows.slice(-3);
  const prev3Slice = executionRows.slice(-6, -3);

  const avgRecentMonthlyEarnedPct =
    recentSlice.length > 0
      ? recentSlice.reduce((s, r) => s + (r.periodEvPct ?? 0), 0) / recentSlice.length
      : null;
  const recent3AvgPctPerMonth =
    recent3Slice.length > 0
      ? recent3Slice.reduce((s, r) => s + (r.periodEvPct ?? 0), 0) / recent3Slice.length
      : null;
  const prev3AvgPctPerMonth =
    prev3Slice.length > 0
      ? prev3Slice.reduce((s, r) => s + (r.periodEvPct ?? 0), 0) / prev3Slice.length
      : null;

  const stalledMonthsInWindow = recentSlice.filter(r => (r.periodEvPct ?? 0) <= 0.05).length;

  const nonZeroExecRows = executionRows.filter(r => (r.periodEvPct ?? 0) > 0.05);
  const nonZeroActiveMonthsCount = nonZeroExecRows.length;
  const nonZeroActiveMonthsAvgPct =
    nonZeroExecRows.length > 0
      ? nonZeroExecRows.reduce((s, r) => s + (r.periodEvPct ?? 0), 0) / nonZeroExecRows.length
      : null;

  let peakMonthLabel: string | null = null;
  let peakMonthPct: number | null = null;
  let lowestMonthLabel: string | null = null;
  let lowestMonthPct: number | null = null;
  if (executionRows.length > 0) {
    const withVal = executionRows.map(r => ({ month: r.month, val: r.periodEvPct ?? 0 }));
    const sorted = [...withVal].sort((a, b) => a.val - b.val);
    lowestMonthLabel = sorted[0].month;
    lowestMonthPct = sorted[0].val;
    peakMonthLabel = sorted[sorted.length - 1].month;
    peakMonthPct = sorted[sorted.length - 1].val;
  }

  const trendDeltaPct =
    recent3AvgPctPerMonth !== null &&
    prev3AvgPctPerMonth !== null &&
    prev3AvgPctPerMonth > 0.05
      ? ((recent3AvgPctPerMonth - prev3AvgPctPerMonth) / prev3AvgPctPerMonth) * 100
      : null;

  const recent3AvgEtbPerMonth =
    recent3AvgPctPerMonth !== null && recent3AvgPctPerMonth > 0
      ? BAC * (recent3AvgPctPerMonth / 100)
      : null;

  const recentSeries: TimeTrendPoint[] = executionRows.slice(-12).map(r => ({
    month: r.month,
    periodPvPct: Number((r.periodPvPct ?? 0).toFixed(2)),
    periodEvPct: Number((r.periodEvPct ?? 0).toFixed(2)),
    cumPvPct: r.pvPct !== null ? Number(r.pvPct.toFixed(2)) : null,
    cumEvPct: r.evPct !== null ? Number(r.evPct.toFixed(2)) : null,
    periodSpi: r.periodSpi !== null ? Number(r.periodSpi.toFixed(3)) : null,
    isStalled: (r.periodEvPct ?? 0) <= 0.05,
  }));

  let paceTrend: 'accelerating' | 'steady' | 'slowing' | 'stalled' | 'unknown' = 'unknown';
  if (recent3Slice.length > 0) {
    if ((recent3AvgPctPerMonth ?? 0) <= 0.05) {
      paceTrend = 'stalled';
    } else if (prev3AvgPctPerMonth !== null && prev3AvgPctPerMonth > 0.05) {
      const ratio = (recent3AvgPctPerMonth ?? 0) / prev3AvgPctPerMonth;
      paceTrend = ratio >= 1.15 ? 'accelerating' : ratio <= 0.8 ? 'slowing' : 'steady';
    } else {
      paceTrend = 'steady';
    }
  }

  const recentAvgEvEtbPerMonth =
    avgRecentMonthlyEarnedPct !== null && avgRecentMonthlyEarnedPct > 0
      ? BAC * (avgRecentMonthlyEarnedPct / 100)
      : null;
  const remPct = Math.max(0, 100 - actualPct);

  // Determine planned duration PD in months from origDays or curve reaching 100%
  const curveReach100Idx = periodRows.findIndex(r => r.pvPct !== null && r.pvPct >= 100);
  const pdMonthsFromDays = origDays > 0 ? origDays / DAYS_PER_MONTH : 0;
  const pdMonthsFromCurve = curveReach100Idx !== -1 ? curveReach100Idx + 1 : periodRows.length;
  const pdMonths = pdMonthsFromDays > 0 ? pdMonthsFromDays : Math.max(0, pdMonthsFromCurve);
  const hasApprovedEot = eotDays > 0;
  const hasPendingEot = interimEotDays > 0;
  const eotMonths = Math.max(0, eotDays) / DAYS_PER_MONTH;
  const interimEotMonths = Math.max(0, interimEotDays) / DAYS_PER_MONTH;
  const revisedDurationMonths =
    origDays > 0 ? (origDays + Math.max(0, eotDays)) / DAYS_PER_MONTH : pdMonths + eotMonths;

  const isSpiConverging = plannedPct >= 90 && !isClosed;

  const pvPoints = periodRows
    .map(r => ({ t: r.monthIndex, pvPct: r.pvPct, month: r.month }))
    .filter((p): p is { t: number; pvPct: number; month: string } => p.pvPct !== null);

  const explicitRevPoints = periodRows
    .map(r => ({ t: r.monthIndex, pvPct: r.revPvPct, month: r.month }))
    .filter((p): p is { t: number; pvPct: number; month: string } => p.pvPct !== null && p.pvPct > 0);
  const hasExplicitRevisedCurve =
    explicitRevPoints.length >= 2 && explicitRevPoints.some(p => p.pvPct > 0);

  const interpolateEs = (
    curve: Array<{ t: number; pvPct: number; month: string }>,
    targetEvPct: number
  ): { esMonths: number; esLabel: string } => {
    const anchored: Array<{ t: number; pvPct: number; month: string }> = [
      { t: 0, pvPct: 0, month: 'Start' },
      ...curve,
    ];
    if (targetEvPct <= 0) return { esMonths: 0, esLabel: 'Start' };
    if (targetEvPct >= anchored[anchored.length - 1].pvPct) {
      const last = anchored[anchored.length - 1];
      return { esMonths: last.t, esLabel: last.month };
    }
    for (let i = 0; i < anchored.length - 1; i++) {
      const curr = anchored[i];
      const next = anchored[i + 1];
      if (targetEvPct >= curr.pvPct && targetEvPct <= next.pvPct) {
        const span = next.pvPct - curr.pvPct;
        const frac = span > 0 ? (targetEvPct - curr.pvPct) / span : 0;
        const esM = curr.t + frac * (next.t - curr.t);
        return { esMonths: esM, esLabel: frac < 0.5 ? curr.month : next.month };
      }
    }
    return { esMonths: 0, esLabel: 'Start' };
  };

  // Cap CPI cost-drag factor at 1.0 so unbilled IPC lag (CPI > 1) never artificially speeds up schedule forecasts
  const effectiveCostDragFactor = CPI < 1.0 ? Math.max(0.2, CPI) : 1.0;

  const buildBaselineMetrics = (
    baselinePd: number,
    esM: number,
    esLbl: string,
    atM: number
  ): TimeBaselineMetrics => {
    const safeEs = Math.min(baselinePd > 0 ? baselinePd : esM, Math.max(0, esM));
    const svt = safeEs - atM;
    const spitVal = atM > 0 ? safeEs / atM : null;
    const remWorkT = Math.max(0, baselinePd - safeEs);
    const remPd = baselinePd - atM;
    const tspi = remWorkT <= 0.05 ? 0 : remPd > 0 ? remWorkT / remPd : null;

    const trendRem =
      remWorkT <= 0.01 ? 0 : spitVal !== null && spitVal > 0.05 ? remWorkT / spitVal : null;
    const trendEac = trendRem !== null ? atM + trendRem : null;

    const recoveryRem = remWorkT;
    const recoveryEac = atM + recoveryRem;

    const dragDenom = spitVal !== null ? effectiveCostDragFactor * spitVal : 0;
    const combinedRem =
      remWorkT <= 0.01 ? 0 : dragDenom > 0.05 ? remWorkT / dragDenom : null;
    const combinedEac = combinedRem !== null ? atM + combinedRem : null;

    return {
      pdMonths: baselinePd,
      esMonths: safeEs,
      svtMonths: svt,
      spit: spitVal,
      tspi,
      trendEacMonths: trendEac,
      trendRemMonths: trendRem,
      recoveryEacMonths: recoveryEac,
      recoveryRemMonths: recoveryRem,
      combinedEacMonths: combinedEac,
      combinedRemMonths: combinedRem,
      isAtCeiling: atM > baselinePd || (baselinePd > 0 && safeEs >= baselinePd * 0.995),
      esLabel: `${esLbl} (${formatMonthCoord(safeEs)})`,
    };
  };

  const emptyBaseline: TimeBaselineMetrics = {
    pdMonths,
    esMonths: 0,
    svtMonths: 0,
    spit: null,
    tspi: null,
    trendEacMonths: null,
    trendRemMonths: null,
    recoveryEacMonths: null,
    recoveryRemMonths: null,
    combinedEacMonths: null,
    combinedRemMonths: null,
    isAtCeiling: false,
    esLabel: '—',
  };

  let es: EarnedScheduleMetrics;

  if (pvPoints.length < 2 || activeIdx < 0 || pdMonths <= 0) {
    const rateRemMonths =
      remainingWork <= 1
        ? 0
        : recentAvgEvEtbPerMonth !== null && recentAvgEvEtbPerMonth > 0
        ? remainingWork / recentAvgEvEtbPerMonth
        : null;
    const atFallback = Math.max(0, activeIdx + 1);
    const rateEacMonths = rateRemMonths !== null ? atFallback + rateRemMonths : null;
    const emptyForecast: EarnedScheduleTimeForecast = {
      activeScenario: 1,
      scenarioTitle: 'Within Original Contract Period',
      scenarioConditionLabel: 'Insufficient monthly baseline data',
      recommendedFormulaLabel: 'EACₜ = PD / SPIₜ',
      recommendedFormulaDetail: 'Requires at least 2 monthly PV plan entries and an active reporting month.',
      recommendedEacMonths: null,
      recommendedRemMonths: null,
      recommendedFinishDate: null,
      technicalRationale: 'Add cumulative planned % entries across the project timeline to activate Earned Schedule forecasting.',
      hasApprovedEot,
      hasPendingEot,
      eotDays,
      eotMonths,
      interimEotDays,
      interimEotMonths,
      hasExplicitRevisedCurve,
      original: emptyBaseline,
      revised: { ...emptyBaseline, pdMonths: revisedDurationMonths },
      productionRate: {
        remainingWorkEtb: remainingWork,
        remainingWorkPct: remPct,
        recentMonthsCount: recentSlice.length,
        recentAvgEvEtbPerMonth,
        recentAvgEvPctPerMonth: avgRecentMonthlyEarnedPct,
        remainingMonths: rateRemMonths,
        eacMonths: rateEacMonths,
        finishDate:
          rateEacMonths !== null && project.startDate
            ? addDaysIso(project.startDate, rateEacMonths * DAYS_PER_MONTH)
            : null,
        pendingEotAdjustedPdMonths:
          hasPendingEot ? revisedDurationMonths + interimEotMonths : null,
        pendingEotAdjustedFinishDate:
          hasPendingEot && origDays > 0
            ? addDaysIso(project.startDate, origDays + Math.max(0, eotDays) + interimEotDays)
            : null,
      },
      paceAnalysis: {
        paceTrend,
        stalledMonthsInWindow,
        executionMonthsCount: executionRows.length,
        recent3AvgPctPerMonth,
        recent3AvgEtbPerMonth,
        prev3AvgPctPerMonth,
        trendDeltaPct,
        nonZeroActiveMonthsAvgPct,
        nonZeroActiveMonthsCount,
        peakMonthLabel,
        peakMonthPct,
        lowestMonthLabel,
        lowestMonthPct,
        lifetimeAvgPctPerMonth: atFallback > 0 && actualPct > 0 ? actualPct / atFallback : null,
        lifetimeAvgEtbPerMonth: atFallback > 0 && EV > 0 ? EV / atFallback : null,
        recent3RemMonths:
          remainingWork <= 1
            ? 0
            : recent3AvgEtbPerMonth !== null && recent3AvgEtbPerMonth > 0
            ? remainingWork / recent3AvgEtbPerMonth
            : null,
        recent3EacMonths:
          remainingWork <= 1
            ? atFallback
            : recent3AvgEtbPerMonth !== null && recent3AvgEtbPerMonth > 0
            ? atFallback + remainingWork / recent3AvgEtbPerMonth
            : null,
        lifetimeRemMonths:
          remainingWork <= 1
            ? 0
            : atFallback > 0 && EV > 0
            ? remainingWork / (EV / atFallback)
            : null,
        lifetimeEacMonths:
          remainingWork <= 1
            ? atFallback
            : atFallback > 0 && EV > 0
            ? atFallback + remainingWork / (EV / atFallback)
            : null,
        weightedCompositeRemMonths: null,
        weightedCompositeEacMonths: null,
        reportingLagMonths: 0,
        timeElapsedPct: pdMonths > 0 ? (atFallback / pdMonths) * 100 : null,
        requiredPctPerMonth: null,
        requiredEtbPerMonth: null,
        paceMultiple: null,
        optimisticEacMonths: rateEacMonths,
        conservativeEacMonths: rateEacMonths,
        cautions: ['Add monthly baseline planned % entries to activate Earned Schedule analysis.'],
        recentSeries,
      },
    };

    es = {
      available: false,
      reason: 'Requires at least 2 monthly baseline plan entries and an active reporting month.',
      atMonths: atFallback,
      esMonths: 0,
      pdMonths,
      revisedDurationMonths,
      svtMonths: 0,
      spit: null,
      ieacTimeMonths: null,
      tvacMonths: null,
      revisedTvacMonths: null,
      tspiOriginal: null,
      tspiRevised: null,
      originalFinishDate: addDaysIso(project.startDate, origDays),
      revisedFinishDate: eotDays > 0 ? addDaysIso(project.startDate, origDays + eotDays) : null,
      forecastFinishDate: null,
      atLabel: activeIdx >= 0 ? periodRows[activeIdx]?.month ?? '—' : '—',
      esLabel: '—',
      isSpiConverging,
      timeForecast: emptyForecast,
    };
  } else {
    const reportingAtMonths = periodRows[activeIdx].monthIndex;
    const calendarElapsedMonths =
      hasValidStartDt && startDtParsed
        ? Math.max(0, (Date.now() - startDtParsed.getTime()) / (86_400_000 * DAYS_PER_MONTH))
        : 0;
    const atMonths =
      !isClosed && !project.kpiActiveMonth && calendarElapsedMonths > reportingAtMonths
        ? calendarElapsedMonths
        : reportingAtMonths;
    const atLabel = periodRows[activeIdx].month;
    const evPctClamped = Math.min(100, Math.max(0, actualPct));

    // Original baseline ES
    const origInterp = interpolateEs(pvPoints, evPctClamped);
    const originalBaseline = buildBaselineMetrics(
      pdMonths,
      origInterp.esMonths,
      origInterp.esLabel,
      atMonths
    );

    // Revised baseline PV curve (explicit revisedPlan if populated, else proportional EoT re-spread without erasing actuals)
    const stretchFactor = pdMonths > 0 ? revisedDurationMonths / pdMonths : 1;
    const revisedCurve = hasExplicitRevisedCurve
      ? explicitRevPoints
      : pvPoints.map(p => ({
          t: p.t * stretchFactor,
          pvPct: p.pvPct,
          month: p.month,
        }));
    const revInterp = interpolateEs(revisedCurve, evPctClamped);
    const revisedBaseline = buildBaselineMetrics(
      revisedDurationMonths,
      revInterp.esMonths,
      revInterp.esLabel,
      atMonths
    );

    // Scenario 4 Production Rate Calculation: (BAC - EV) / Recent Avg EV Rate
    const rateRemMonths =
      remainingWork <= 1
        ? 0
        : recentAvgEvEtbPerMonth !== null && recentAvgEvEtbPerMonth > 0
        ? remainingWork / recentAvgEvEtbPerMonth
        : null;
    const rateEacMonths = rateRemMonths !== null ? atMonths + rateRemMonths : null;
    const rateFinishDate =
      rateEacMonths !== null && project.startDate
        ? addDaysIso(project.startDate, rateEacMonths * DAYS_PER_MONTH)
        : null;

    // Classify active project into one of the 4 progressive scenarios
    let activeScenario: TimeScenarioNumber = 1;
    let scenarioTitle = 'Within Original Contract Period, Behind Schedule';
    let scenarioConditionLabel = 'AT ≤ PD_original';
    let recommendedFormulaLabel = 'EACₜ = PD / SPIₜ';
    let recommendedFormulaDetail = 'AT + (PD − ES) / SPIₜ';
    let recommendedEacMonths: number | null = originalBaseline.trendEacMonths;
    let recommendedRemMonths: number | null = originalBaseline.trendRemMonths;
    let technicalRationale =
      'Inside the original contract period, ES tracks true time-earned performance free of classic cost-based SPI distortion.';

    if (actualPct >= 99.5 || isClosed) {
      activeScenario = hasApprovedEot ? 2 : 1;
      scenarioTitle = 'Scope Substantially Complete';
      scenarioConditionLabel = 'EV ≥ 99.5% of BAC';
      recommendedFormulaLabel = 'EACₜ = AT (Complete)';
      recommendedFormulaDetail = 'Work earned matches full contract baseline';
      recommendedEacMonths = atMonths;
      recommendedRemMonths = 0;
      technicalRationale = 'Baseline scope is complete; focus shifts from time forecasting to final account closeout.';
    } else if (
      (hasApprovedEot && atMonths > revisedDurationMonths) ||
      (!hasApprovedEot && atMonths > pdMonths)
    ) {
      activeScenario = 4;
      scenarioTitle = hasApprovedEot
        ? 'Past Approved EoT Completion Date, Still Delayed'
        : 'Past Original Completion Date (Pending / Unapproved EoT), Still Delayed';
      scenarioConditionLabel = hasApprovedEot ? 'AT > PD_revised' : 'AT > PD_original (No Approved EoT)';
      const lifetimeFallbackEtb = atMonths > 0 && EV > 0 ? EV / atMonths : null;
      const lifetimeFallbackRem =
        remainingWork <= 1
          ? 0
          : lifetimeFallbackEtb !== null && lifetimeFallbackEtb > 0
          ? remainingWork / lifetimeFallbackEtb
          : null;
      const lifetimeFallbackEac = lifetimeFallbackRem !== null ? atMonths + lifetimeFallbackRem : null;
      const usingRecentRate = rateRemMonths !== null;
      recommendedFormulaLabel = usingRecentRate
        ? 'Rem. Time = (BAC − EV) / Recent Avg EV Rate'
        : 'Rem. Time = (BAC − EV) / Lifetime Avg EV Rate';
      recommendedFormulaDetail = usingRecentRate
        ? 'EACₜ = AT + (BAC − EV) / Recent Avg EV Rate'
        : 'Recent output stalled (0%/mo) — fallback to lifetime EV velocity until remobilized';
      recommendedEacMonths = usingRecentRate
        ? rateEacMonths
        : (lifetimeFallbackEac ?? revisedBaseline.trendEacMonths);
      recommendedRemMonths = usingRecentRate
        ? rateRemMonths
        : (lifetimeFallbackRem ?? revisedBaseline.trendRemMonths);
      technicalRationale = usingRecentRate
        ? 'Past completion date, ES hits the 100% PV ceiling and SPIₜ decays artificially as AT rises; recent physical EV velocity is the only reliable predictor of remaining time.'
        : 'Past completion date and recent output has stalled at 0%/mo; completion requires immediate remobilization. Showing lifetime average pace strictly as an indicative baseline.';
    } else if (hasApprovedEot) {
      if (revisedBaseline.svtMonths < -0.05) {
        activeScenario = 3;
        scenarioTitle = 'Inside Approved EoT Period, Slipping Again';
        scenarioConditionLabel = 'ES_revised < AT < PD_revised';
        recommendedFormulaLabel =
          CPI < 0.95
            ? 'EACₜ = AT + (PD_rev − ES_rev) / (CPI × SPIₜ,rev)'
            : 'EACₜ = PD_revised / SPIₜ,revised';
        recommendedFormulaDetail =
          CPI < 0.95
            ? 'Combined cost-and-schedule drag against revised EoT baseline'
            : 'Trend-based forecast against re-baselined EoT curve';
        recommendedEacMonths =
          CPI < 0.95 && revisedBaseline.combinedEacMonths !== null
            ? revisedBaseline.combinedEacMonths
            : revisedBaseline.trendEacMonths;
        recommendedRemMonths =
          CPI < 0.95 && revisedBaseline.combinedRemMonths !== null
            ? revisedBaseline.combinedRemMonths
            : revisedBaseline.trendRemMonths;
        technicalRationale =
          'Measures fresh slippage strictly against the approved EoT baseline while accounting for any compounding CPI resource/cashflow drag.';
      } else {
        activeScenario = 2;
        scenarioTitle = 'Original Period Completed, Approved EoT Re-baselined';
        scenarioConditionLabel =
          atMonths > pdMonths
            ? 'AT > PD_orig, Active inside PD_revised'
            : 'Approved EoT Re-baselined (PD_revised)';
        recommendedFormulaLabel = 'EACₜ = AT + (PD_rev − ES_rev) / SPIₜ,rev';
        recommendedFormulaDetail = 'Re-baselined PD_revised with cumulative actuals preserved';
        recommendedEacMonths = revisedBaseline.trendEacMonths;
        recommendedRemMonths = revisedBaseline.trendRemMonths;
        technicalRationale =
          'Re-spreading remaining PV across PD_revised eliminates artificial post-PD_orig distortion without erasing historical EV or AC.';
      }
    } else {
      activeScenario = 1;
      const isBehind = originalBaseline.svtMonths < -0.05;
      scenarioTitle = isBehind
        ? 'Within Original Contract Period, Behind Schedule'
        : 'Within Original Contract Period, On / Ahead of Schedule';
      scenarioConditionLabel = isBehind ? 'ES < AT ≤ PD_original' : 'ES ≥ AT ≤ PD_original';
      recommendedFormulaLabel =
        isBehind && CPI < 0.95
          ? 'EACₜ = AT + (PD − ES) / (CPI × SPIₜ)'
          : 'EACₜ = PD / SPIₜ';
      recommendedFormulaDetail =
        isBehind && CPI < 0.95
          ? 'Trend adjusted for concurrent cost overrun drag'
          : 'Earned Schedule trend-based duration forecast';
      recommendedEacMonths =
        isBehind && CPI < 0.95 && originalBaseline.combinedEacMonths !== null
          ? originalBaseline.combinedEacMonths
          : originalBaseline.trendEacMonths;
      recommendedRemMonths =
        isBehind && CPI < 0.95 && originalBaseline.combinedRemMonths !== null
          ? originalBaseline.combinedRemMonths
          : originalBaseline.trendRemMonths;
      technicalRationale = isBehind
        ? 'Compare Trend (PD/SPIₜ), Baseline-Recovery (AT + PD − ES), and Combined Drag (CPI × SPIₜ) to bound realistic completion.'
        : 'Current time efficiency meets or exceeds the baseline schedule; maintain production velocity.';
    }

    const recommendedFinishDate =
      recommendedEacMonths !== null && project.startDate
        ? addDaysIso(project.startDate, recommendedEacMonths * DAYS_PER_MONTH)
        : null;

    const activeBaseline = hasApprovedEot ? revisedBaseline : originalBaseline;
    const svtMonths = activeBaseline.svtMonths;
    const spit = activeBaseline.spit;
    const ieacTimeMonths = recommendedEacMonths ?? activeBaseline.trendEacMonths;
    const tvacMonths = ieacTimeMonths !== null ? pdMonths - ieacTimeMonths : null;
    const revisedTvacMonths =
      ieacTimeMonths !== null ? revisedDurationMonths - ieacTimeMonths : null;

    const contractPdForPace = hasApprovedEot ? revisedDurationMonths : pdMonths;
    const contractRemForPace = Math.max(0, contractPdForPace - atMonths);
    const reportingLagMonths =
      !isClosed && !project.kpiActiveMonth && calendarElapsedMonths > reportingAtMonths
        ? calendarElapsedMonths - reportingAtMonths
        : 0;
    const timeElapsedPct = contractPdForPace > 0 ? (atMonths / contractPdForPace) * 100 : null;
    const lifetimeAvgPctPerMonth = atMonths > 0 && actualPct > 0 ? actualPct / atMonths : null;
    const lifetimeAvgEtbPerMonth = atMonths > 0 && EV > 0 ? EV / atMonths : null;

    const recent3RemMonths =
      remainingWork <= 1
        ? 0
        : recent3AvgEtbPerMonth !== null && recent3AvgEtbPerMonth > 0
        ? remainingWork / recent3AvgEtbPerMonth
        : null;
    const recent3EacMonths = recent3RemMonths !== null ? atMonths + recent3RemMonths : null;

    const lifetimeRemMonths =
      remainingWork <= 1
        ? 0
        : lifetimeAvgEtbPerMonth !== null && lifetimeAvgEtbPerMonth > 0
        ? remainingWork / lifetimeAvgEtbPerMonth
        : null;
    const lifetimeEacMonths = lifetimeRemMonths !== null ? atMonths + lifetimeRemMonths : null;

    // Weighted EVM Time Efficiency: 0.8 * SPI(t) + 0.2 * CPI_capped
    const remWorkTimeActive = Math.max(0, activeBaseline.pdMonths - activeBaseline.esMonths);
    const weightedTimeIndex =
      activeBaseline.spit !== null
        ? 0.8 * activeBaseline.spit + 0.2 * effectiveCostDragFactor
        : null;
    const weightedCompositeRemMonths =
      remWorkTimeActive <= 0.01
        ? 0
        : weightedTimeIndex !== null && weightedTimeIndex > 0.05
        ? remWorkTimeActive / weightedTimeIndex
        : null;
    const weightedCompositeEacMonths =
      weightedCompositeRemMonths !== null ? atMonths + weightedCompositeRemMonths : null;

    const requiredPctPerMonth =
      remPct > 0 && contractRemForPace > 0 ? remPct / contractRemForPace : null;
    const requiredEtbPerMonth =
      remainingWork > 0 && contractRemForPace > 0 ? remainingWork / contractRemForPace : null;
    const paceMultiple =
      requiredPctPerMonth !== null &&
      avgRecentMonthlyEarnedPct !== null &&
      avgRecentMonthlyEarnedPct > 0.05
        ? requiredPctPerMonth / avgRecentMonthlyEarnedPct
        : null;

    const rangeCandidates = [
      activeBaseline.recoveryEacMonths,
      activeBaseline.trendEacMonths,
      weightedCompositeEacMonths,
      activeBaseline.combinedEacMonths,
      rateEacMonths,
      lifetimeEacMonths,
    ].filter((v): v is number => v !== null && Number.isFinite(v) && v >= atMonths);

    const optimisticEacMonths =
      rangeCandidates.length > 0 ? Math.min(...rangeCandidates) : recommendedEacMonths;
    const conservativeEacMonths =
      rangeCandidates.length > 0 ? Math.max(...rangeCandidates) : recommendedEacMonths;

    const cautions: string[] = [];
    if (recentAvgEvEtbPerMonth === null && remainingWork > 1) {
      cautions.push(
        'Project appears stalled (0% average output over recent months) — time completion cannot be achieved without contractor remobilization.'
      );
    } else if (stalledMonthsInWindow > 0 && recentSlice.length > 0) {
      cautions.push(
        `${stalledMonthsInWindow} of the last ${recentSlice.length} reporting months recorded zero progress — recent pace reflects those pauses.`
      );
    }
    if (paceTrend === 'slowing') {
      cautions.push('Monthly work output slowed down over the last 3 months compared to the prior 3 months.');
    }
    if (timeElapsedPct !== null && timeElapsedPct > actualPct + 15 && !isClosed) {
      cautions.push(
        `Time consumed (${timeElapsedPct.toFixed(1)}%) outpaces work completed (${actualPct.toFixed(1)}%) by ${(timeElapsedPct - actualPct).toFixed(1)} pts.`
      );
    }
    if (reportingLagMonths >= 1.5) {
      cautions.push(
        `Latest monthly progress entry (${atLabel}, M${reportingAtMonths.toFixed(0)}) lags today’s calendar elapsed time (${calendarElapsedMonths.toFixed(1)} mo) by ${reportingLagMonths.toFixed(1)} mo.`
      );
    }
    if (hasApprovedEot && !hasExplicitRevisedCurve) {
      cautions.push(
        'Revised EoT curve is proportionally estimated because no explicit Revised Plan % series was entered.'
      );
    }
    if (burnGapPct < -15 && CPI > 1.0) {
      cautions.push(
        `CPI (${CPI.toFixed(2)}) may be overstated due to uncertified IPCs; cost drag is capped at 1.00.`
      );
    }

    const timeForecast: EarnedScheduleTimeForecast = {
      activeScenario,
      scenarioTitle,
      scenarioConditionLabel,
      recommendedFormulaLabel,
      recommendedFormulaDetail,
      recommendedEacMonths,
      recommendedRemMonths,
      recommendedFinishDate,
      technicalRationale,
      hasApprovedEot,
      hasPendingEot,
      eotDays,
      eotMonths,
      interimEotDays,
      interimEotMonths,
      hasExplicitRevisedCurve,
      original: originalBaseline,
      revised: revisedBaseline,
      productionRate: {
        remainingWorkEtb: remainingWork,
        remainingWorkPct: remPct,
        recentMonthsCount: recentSlice.length,
        recentAvgEvEtbPerMonth,
        recentAvgEvPctPerMonth: avgRecentMonthlyEarnedPct,
        remainingMonths: rateRemMonths,
        eacMonths: rateEacMonths,
        finishDate: rateFinishDate,
        pendingEotAdjustedPdMonths:
          hasPendingEot ? revisedDurationMonths + interimEotMonths : null,
        pendingEotAdjustedFinishDate:
          hasPendingEot && origDays > 0
            ? addDaysIso(project.startDate, origDays + Math.max(0, eotDays) + interimEotDays)
            : null,
      },
      paceAnalysis: {
        paceTrend,
        stalledMonthsInWindow,
        executionMonthsCount: executionRows.length,
        recent3AvgPctPerMonth,
        recent3AvgEtbPerMonth,
        prev3AvgPctPerMonth,
        trendDeltaPct,
        nonZeroActiveMonthsAvgPct,
        nonZeroActiveMonthsCount,
        peakMonthLabel,
        peakMonthPct,
        lowestMonthLabel,
        lowestMonthPct,
        lifetimeAvgPctPerMonth,
        lifetimeAvgEtbPerMonth,
        recent3RemMonths,
        recent3EacMonths,
        lifetimeRemMonths,
        lifetimeEacMonths,
        weightedCompositeRemMonths,
        weightedCompositeEacMonths,
        reportingLagMonths,
        timeElapsedPct,
        requiredPctPerMonth,
        requiredEtbPerMonth,
        paceMultiple,
        optimisticEacMonths,
        conservativeEacMonths,
        cautions,
        recentSeries,
      },
    };

    es = {
      available: true,
      atMonths,
      esMonths: activeBaseline.esMonths,
      pdMonths,
      revisedDurationMonths,
      svtMonths,
      spit,
      ieacTimeMonths,
      tvacMonths,
      revisedTvacMonths,
      tspiOriginal: originalBaseline.tspi,
      tspiRevised: revisedBaseline.tspi,
      originalFinishDate: origDays > 0 ? addDaysIso(project.startDate, origDays) : null,
      revisedFinishDate:
        origDays > 0 && eotDays > 0 ? addDaysIso(project.startDate, origDays + eotDays) : null,
      forecastFinishDate: recommendedFinishDate,
      atLabel,
      esLabel: activeBaseline.esLabel,
      isSpiConverging,
      timeForecast,
    };
  }

  const remMonthsForVelocity = es.available
    ? Math.max(0, es.revisedDurationMonths - es.atMonths)
    : 0;
  const requiredMonthlyEarnedPct =
    remPct > 0 && remMonthsForVelocity > 0 ? remPct / remMonthsForVelocity : null;

  // 6. Christensen (1993) CPI Stability Rule
  const cpiStability =
    pctComplete < 15
      ? {
          stage: 'early' as const,
          label: 'Early Stage (< 15% complete)',
          detail:
            'Per Christensen’s EVM stability rule, cumulative CPI typically fluctuates widely before 15%–20% physical completion. Pair CPI with bottom-up site estimates.',
          expectedDriftBand: 'High volatility (±0.15+)',
        }
      : pctComplete < 20
      ? {
          stage: 'stabilizing' as const,
          label: 'Stabilizing (15%–20% complete)',
          detail:
            'Cumulative CPI is entering its stabilization window. Monitor the next 2–3 certified IPCs before locking long-range budget revisions.',
          expectedDriftBand: 'Moderate (±0.10–0.15)',
        }
      : {
          stage: 'stabilized' as const,
          label: 'Stabilized (≥ 20% complete)',
          detail:
            'Empirically, cumulative CPI rarely improves by more than 0.10 after 20% completion without major scope, rate, or productivity changes.',
          expectedDriftBand: 'Stable (±0.10 max typical gain)',
        };

  // 7. TCPI vs CPI Realism Check (PMI 0.10 gap benchmark)
  const bacGap = tcpiBac !== null ? tcpiBac - CPI : null;
  const thresholdGap = tcpiThreshold !== null ? tcpiThreshold - CPI : null;
  const isBacRealistic = tcpiBac !== null && bacGap !== null && bacGap <= 0.10;
  const isThresholdRealistic =
    tcpiThreshold !== null && thresholdGap !== null && thresholdGap <= 0.10;

  const bacVerdict =
    tcpiBac === null
      ? 'Original BAC is exhausted; recovery to BAC is mathematically impossible.'
      : bacGap !== null && bacGap <= 0.0
      ? 'Current CPI already meets or exceeds the efficiency needed for BAC.'
      : bacGap !== null && bacGap <= 0.10
      ? `Requires +${(bacGap * 100).toFixed(1)} pts above current CPI — challenging but achievable.`
      : `Gap of +${((bacGap ?? 0) * 100).toFixed(1)} pts above current CPI exceeds the 0.10 historical realism limit.`;

  const thresholdVerdict =
    tcpiThreshold === null
      ? '120% budget ceiling is breached; immediate cost freeze and contract review required.'
      : thresholdGap !== null && thresholdGap <= 0.0
      ? 'Current CPI is sufficient to remain inside the 120% budget ceiling.'
      : thresholdGap !== null && thresholdGap <= 0.10
      ? `Needs +${(thresholdGap * 100).toFixed(1)} pts above current CPI to hold the 120% cap.`
      : `Gap of +${((thresholdGap ?? 0) * 100).toFixed(1)} pts above current CPI — high risk of breaching the 120% ceiling.`;

  // 8. Baseline Drift (Variations & EOT)
  const variationEtb = parseNum(project.variation) ?? 0;
  const variationPct = BAC > 0 ? (variationEtb / BAC) * 100 : 0;
  const revisedContractEtb =
    parseNum(project.revisedContractAmountEtb) && (project.revisedContractAmountEtb ?? 0) > 0
      ? (project.revisedContractAmountEtb as number)
      : BAC + variationEtb;

  const baselineDrift = {
    variationEtb,
    variationPct,
    eotDays,
    interimEotDays,
    revisedContractEtb,
    hasSignificantCostDrift: Math.abs(variationPct) >= 10,
    hasTimeExtension: eotDays > 0 || interimEotDays > 0,
  };

  // 9. Audit Diagnostics (Rule-based checks)
  const diagnostics: AuditDiagnostic[] = [];

  diagnostics.push({
    id: 'christensen',
    code: 'CPI-STAB',
    title: 'CPI Stability (Christensen Rule)',
    severity:
      cpiStability.stage === 'stabilized'
        ? 'ok'
        : cpiStability.stage === 'stabilizing'
        ? 'warn'
        : 'warn',
    finding: `${pctComplete.toFixed(1)}% earned — ${cpiStability.label}.`,
    basis: 'Christensen (1993) DoD EVM empirical study (≥20% completion threshold).',
  });

  if (Math.abs(burnGapPct) > 10) {
    diagnostics.push({
      id: 'billing-gap',
      code: 'AC-EV-GAP',
      title: burnGapPct > 0 ? 'Spending Ahead of Progress' : 'Possible IPC Certification Lag',
      severity: burnGapPct > 15 ? 'critical' : 'warn',
      finding:
        burnGapPct > 0
          ? `Actual spend (${pctSpent.toFixed(1)}% of BAC) exceeds physical completion (${pctComplete.toFixed(1)}%) by ${burnGapPct.toFixed(1)} pts. Verify advance payments, material-on-site, price escalation, or unmeasured variations.`
          : `Physical completion (${pctComplete.toFixed(1)}%) exceeds certified spend (${pctSpent.toFixed(1)}%) by ${Math.abs(burnGapPct).toFixed(1)} pts. Uncertified work may make CPI look artificially favorable.`,
      basis: 'Standard EVM reconciliation between Work Performed (EV) and Cost Incurred (AC).',
    });
  } else {
    diagnostics.push({
      id: 'billing-gap',
      code: 'AC-EV-GAP',
      title: 'Billing-to-Progress Alignment',
      severity: 'ok',
      finding: `Certified spend (${pctSpent.toFixed(1)}% of BAC) tracks physical completion (${pctComplete.toFixed(1)}%) within ${Math.abs(burnGapPct).toFixed(1)} pts.`,
      basis: 'Healthy AC/EV synchronization (≤10 pt variance band).',
    });
  }

  if (isSpiConverging) {
    diagnostics.push({
      id: 'spi-convergence',
      code: 'SPI-CONV',
      title: 'Classic SPI Late-Stage Convergence',
      severity: 'warn',
      finding: `Planned completion is ${plannedPct.toFixed(1)}%. As PV approaches 100%, classic SPI (${SPI.toFixed(3)}) loses diagnostic accuracy. Rely on time-based Earned Schedule SPI(t)${es.spit !== null ? ` (${es.spit.toFixed(3)})` : ''}.`,
      basis: 'Lipke (2003) Earned Schedule principle (classic SPI converges to 1.00 near completion).',
    });
  }

  diagnostics.push({
    id: 'tcpi-realism',
    code: 'TCPI-GAP',
    title: isOriginalBudgetExhausted ? '120% Ceiling Recovery Realism' : 'BAC Recovery Realism',
    severity: isOriginalBudgetExhausted
      ? isBudgetThresholdExceeded
        ? 'critical'
        : isThresholdRealistic
        ? 'ok'
        : 'critical'
      : tcpiBac === null
      ? 'critical'
      : isBacRealistic
      ? 'ok'
      : 'warn',
    finding: isOriginalBudgetExhausted ? thresholdVerdict : bacVerdict,
    basis: 'PMI Practice Standard for EVM (|TCPI − CPI| ≤ 0.10 historical feasibility band).',
  });

  if (baselineDrift.hasSignificantCostDrift || baselineDrift.hasTimeExtension) {
    diagnostics.push({
      id: 'baseline-drift',
      code: 'BASE-DRIFT',
      title: 'Contract Baseline Modifications',
      severity: Math.abs(variationPct) >= 20 ? 'critical' : 'warn',
      finding: `Approved variations total ${variationPct >= 0 ? '+' : ''}${variationPct.toFixed(1)}% of original BAC${eotDays > 0 ? ` and approved EOT adds ${eotDays} days` : ''}${interimEotDays > 0 ? ` (${interimEotDays} interim EOT days)` : ''}. Compare EVM against original contract baseline separately from revised entitlements.`,
      basis: 'ANSI/EIA-748 Guideline 28/29 (formal baseline change control).',
    });
  }

  // 10. Effective Schedule Index for Evaluation Dimensions
  const effectiveSpi = es.available && es.isSpiConverging && es.spit !== null ? es.spit : SPI;
  const costTone: EvalTone =
    isBudgetThresholdExceeded
      ? 'critical'
      : CPI >= 1.0
      ? 'good'
      : CPI >= 0.9
      ? 'watch'
      : 'risk';
  const scheduleTone: EvalTone = isClosed
    ? 'good'
    : effectiveSpi >= 1.0
    ? 'good'
    : effectiveSpi >= 0.9
    ? 'watch'
    : effectiveSpi >= 0.8
    ? 'risk'
    : 'critical';
  const forecastTone: EvalTone = isOriginalBudgetExhausted
    ? EAC > budgetThreshold
      ? 'critical'
      : 'watch'
    : VAC >= 0
    ? 'good'
    : vacPctBac >= -10
    ? 'watch'
    : vacPctBac >= -20
    ? 'risk'
    : 'critical';
  const govTone: EvalTone = isBudgetThresholdExceeded
    ? 'critical'
    : isOriginalBudgetExhausted
    ? remainingFundsThreshold > 0 && EAC <= budgetThreshold
      ? 'watch'
      : 'critical'
    : tcpiBac === null || tcpiBac > tcpiAlertThreshold + 0.1
    ? 'risk'
    : tcpiBac > 1.0
    ? 'watch'
    : 'good';

  const dimensions: EvaluationDimension[] = [
    {
      key: 'cost',
      label: 'Cost Performance',
      tone: costTone,
      rating:
        costTone === 'good'
          ? 'Favorable'
          : costTone === 'watch'
          ? 'Minor Overrun'
          : costTone === 'risk'
          ? 'Over Budget'
          : 'Critical Overrun',
      primaryMetric: `CPI ${CPI.toFixed(3)}`,
      benchmark: 'Target ≥ 1.000',
      summary:
        CPI >= 1.0
          ? `Earning Br. ${CPI.toFixed(2)} per Br. 1.00 spent (CV% ${cvPctEv >= 0 ? '+' : ''}${cvPctEv.toFixed(1)}%).`
          : `Spending exceeds value earned by ${Math.abs(cvPctEv).toFixed(1)}% of earned work.`,
    },
    {
      key: 'schedule',
      label: es.available && es.isSpiConverging ? 'Schedule (Earned Schedule)' : 'Schedule Performance',
      tone: scheduleTone,
      rating: isClosed
        ? 'Closed'
        : scheduleTone === 'good'
        ? 'On Track'
        : scheduleTone === 'watch'
        ? 'Minor Lag'
        : scheduleTone === 'risk'
        ? 'Behind Schedule'
        : 'Severe Delay',
      primaryMetric:
        es.available && es.spit !== null
          ? `SPI(t) ${es.spit.toFixed(3)}`
          : `SPI ${SPI.toFixed(3)}`,
      benchmark: es.available ? `SV(t) ${es.svtMonths >= 0 ? '+' : ''}${es.svtMonths.toFixed(1)} mo` : 'Target ≥ 1.000',
      summary: isClosed
        ? 'Project lifecycle is closed; final earned values are frozen.'
        : es.available
        ? `Schedule variance equals ${es.svtMonths >= 0 ? '+' : ''}${es.svtMonths.toFixed(1)} months (classic SPI ${SPI.toFixed(3)}).`
        : `Delivering ${Math.round(SPI * 100)}% of baseline planned progress (SV% ${svPctPv >= 0 ? '+' : ''}${svPctPv.toFixed(1)}%).`,
    },
    {
      key: 'forecast',
      label: 'Forecast & Variance',
      tone: forecastTone,
      rating:
        forecastTone === 'good'
          ? 'Within Budget'
          : forecastTone === 'watch'
          ? 'Moderate Exposure'
          : forecastTone === 'risk'
          ? 'High Overrun Risk'
          : 'Ceiling Breach Risk',
      primaryMetric: `VAC ${vacPctBac >= 0 ? '+' : ''}${vacPctBac.toFixed(1)}%`,
      benchmark: `CSI ${csi.toFixed(3)}`,
      summary: `Formula range spans ${(eacRange.spreadPctOfBac).toFixed(1)}% of BAC across scenarios.`,
    },
    {
      key: 'governance',
      label: isOriginalBudgetExhausted ? '120% Cap Governance' : 'Budget Governance',
      tone: govTone,
      rating: isBudgetThresholdExceeded
        ? 'Cap Breached'
        : isOriginalBudgetExhausted
        ? EAC <= budgetThreshold
          ? 'Watch Ceiling'
          : 'Over Cap Forecast'
        : tcpiBac !== null && tcpiBac <= 1.0
        ? 'Healthy Headroom'
        : tcpiBac !== null && tcpiBac <= tcpiAlertThreshold
        ? 'Tight Control'
        : 'Escalate',
      primaryMetric: isOriginalBudgetExhausted
        ? `TCPI(120%) ${tcpiThreshold !== null ? tcpiThreshold.toFixed(3) : 'N/A'}`
        : `TCPI(BAC) ${tcpiBac !== null ? tcpiBac.toFixed(3) : 'N/A'}`,
      benchmark: `Realism ≤ +0.10 vs CPI`,
      summary: isOriginalBudgetExhausted ? thresholdVerdict : bacVerdict,
    },
  ];

  // 11. Overall Executive Verdict (transparent deterministic mapping)
  let verdictRating = 'Satisfactory';
  let verdictTone: EvalTone = 'good';
  let verdictHeadline = 'Project delivers strong cost and schedule efficiency';

  if (isBudgetThresholdExceeded) {
    verdictRating = 'Critical — Cap Breached';
    verdictTone = 'critical';
    verdictHeadline = '120% contract budget ceiling has been exceeded';
  } else if (isOriginalBudgetExhausted && EAC > budgetThreshold) {
    verdictRating = 'Critical — Over Ceiling';
    verdictTone = 'critical';
    verdictHeadline = 'Forecast exceeds the 120% governance ceiling';
  } else if (isClosed) {
    verdictRating = CPI >= 0.95 ? 'Closed — Controlled' : 'Closed — Overrun';
    verdictTone = CPI >= 0.95 ? 'good' : 'watch';
    verdictHeadline = 'Final evaluation based on frozen closeout figures';
  } else if (csi < 0.8 || CPI < 0.85 || effectiveSpi < 0.8) {
    verdictRating = 'Unsatisfactory';
    verdictTone = 'critical';
    verdictHeadline = 'Compound cost and/or schedule slippage requires urgent intervention';
  } else if (csi < 0.9 || CPI < 0.92 || effectiveSpi < 0.9 || isOriginalBudgetExhausted) {
    verdictRating = 'Needs Corrective Action';
    verdictTone = 'risk';
    verdictHeadline = 'Variance trends indicate material overrun or completion delay risk';
  } else if (csi < 1.0 || CPI < 1.0 || effectiveSpi < 1.0) {
    verdictRating = 'Watch / Marginal';
    verdictTone = 'watch';
    verdictHeadline = 'Minor variance detected; maintain tight monthly controls';
  }

  const narrativeParts = [
    `At ${pctComplete.toFixed(1)}% physical completion (vs. ${pctScheduled.toFixed(1)}% planned), cumulative Cost Performance Index is ${CPI.toFixed(3)} and classic SPI is ${SPI.toFixed(3)} (Critical Ratio CSI = ${csi.toFixed(3)}).`,
    es.available && es.spit !== null
      ? `Earned Schedule analysis places progress at ${es.esMonths.toFixed(1)} earned months vs. ${es.atMonths.toFixed(0)} elapsed months (SV(t) = ${es.svtMonths >= 0 ? '+' : ''}${es.svtMonths.toFixed(1)} mo, SPI(t) = ${es.spit.toFixed(3)}).`
      : '',
    `Based on current formula models, independent final cost forecasts span ${formatShortEtb(eacRange.low)} (${eacRange.lowLabel}) to ${formatShortEtb(eacRange.high)} (${eacRange.highLabel}).`,
  ].filter(Boolean);

  // 12. Deterministic Corrective Action Plan
  const actions: CorrectiveAction[] = [];

  if (isBudgetThresholdExceeded) {
    actions.push({
      id: 'freeze-cap',
      priority: 'Immediate',
      area: 'Governance',
      action: 'Enforce immediate expenditure freeze on non-essential works and initiate formal contract ceiling/supplementary funding audit.',
      trigger: `AC exceeds 120% cap (${formatShortEtb(budgetThreshold)})`,
      owner: 'Project Director & Contract Admin',
    });
  } else if (isOriginalBudgetExhausted) {
    actions.push({
      id: 'monitor-cap',
      priority: EAC > budgetThreshold ? 'Immediate' : 'High',
      area: 'Governance',
      action: 'Require pre-approval of every IPC line item and pending variation against remaining 120% ceiling headroom.',
      trigger: `Original BAC exhausted; ${formatShortEtb(Math.max(0, remainingFundsThreshold))} cap headroom left`,
      owner: 'Contract Admin & Engineer',
    });
  }

  if (burnGapPct > 10) {
    actions.push({
      id: 'audit-billing',
      priority: burnGapPct > 15 ? 'Immediate' : 'High',
      area: 'Data',
      action: 'Reconcile certified IPC payments against measured physical BOQ progress (check advance recovery, materials on site, and escalation).',
      trigger: `Spent % leads Earned % by +${burnGapPct.toFixed(1)} pts`,
      owner: 'Quantity Surveyor & Auditor',
    });
  } else if (burnGapPct < -15) {
    actions.push({
      id: 'ipc-lag',
      priority: 'Monitor',
      area: 'Data',
      action: 'Accrue uncertified work-in-progress before next monthly EVM close so CPI is not overstated by IPC processing lag.',
      trigger: `Earned % leads Spent % by +${Math.abs(burnGapPct).toFixed(1)} pts`,
      owner: 'Resident Engineer & QS',
    });
  }

  if (CPI < 0.95 && !isClosed) {
    actions.push({
      id: 'cost-recovery',
      priority: CPI < 0.9 ? 'Immediate' : 'High',
      area: 'Cost',
      action: 'Run variance root-cause breakdown by BOQ series (materials, equipment downtime, rework, unit rates) and establish cost-cap targets for remaining work.',
      trigger: `CPI = ${CPI.toFixed(3)} (< 0.95)`,
      owner: 'Project Manager & Cost Engineer',
    });
  }

  if (effectiveSpi < 0.92 && !isClosed) {
    actions.push({
      id: 'schedule-recovery',
      priority: effectiveSpi < 0.85 ? 'Immediate' : 'High',
      area: 'Schedule',
      action:
        avgRecentMonthlyEarnedPct !== null && requiredMonthlyEarnedPct !== null && requiredMonthlyEarnedPct > avgRecentMonthlyEarnedPct
          ? `Close monthly velocity gap: current pace averages ${avgRecentMonthlyEarnedPct.toFixed(2)}%/mo vs. ${requiredMonthlyEarnedPct.toFixed(2)}%/mo required to meet completion.`
          : 'Develop a critical-path recovery program (equipment mobilization, double-shifting, or concurrent work fronts) and assess legitimate EOT claims.',
      trigger: es.available && es.spit !== null ? `SPI(t) = ${es.spit.toFixed(3)}` : `SPI = ${SPI.toFixed(3)}`,
      owner: 'Contractor & Resident Engineer',
    });
  }

  if (!isOriginalBudgetExhausted && bacGap !== null && bacGap > 0.10 && !isClosed) {
    actions.push({
      id: 'rebaseline',
      priority: 'High',
      area: 'Forecast',
      action: 'Prepare a bottom-up ETC for all remaining BOQ work and evaluate formal forecast revision, since holding original BAC exceeds the 0.10 TCPI−CPI realism limit.',
      trigger: `TCPI(BAC) − CPI = +${bacGap.toFixed(3)}`,
      owner: 'Project Director & Planning Team',
    });
  }

  if (actions.length === 0) {
    actions.push({
      id: 'maintain',
      priority: 'Monitor',
      area: 'Governance',
      action: 'Maintain monthly baseline tracking, timely IPC certification, and routine risk register reviews to preserve cost and schedule margins.',
      trigger: 'All core EVM thresholds are currently nominal',
      owner: 'Project Management Team',
    });
  }

  return {
    pctComplete,
    pctScheduled,
    pctSpent,
    burnGapPct,
    cvPctEv,
    svPctPv,
    vacPctBac,
    csi,
    csiTone,
    csiLabel,
    weightedIndex,
    ieacWeighted,
    eacRange,
    es,
    cpiStability,
    tcpiRealism: {
      bacGap,
      thresholdGap,
      isBacRealistic,
      isThresholdRealistic,
      bacVerdict,
      thresholdVerdict,
    },
    periodRows,
    avgRecentMonthlyEarnedPct,
    requiredMonthlyEarnedPct,
    recentMonthsCounted: recentSlice.length,
    baselineDrift,
    verdict: {
      rating: verdictRating,
      tone: verdictTone,
      headline: verdictHeadline,
      narrative: narrativeParts.join(' '),
      isClosed,
    },
    dimensions,
    diagnostics,
    actions,
  };
}

function formatShortEtb(value: number): string {
  if (!Number.isFinite(value)) return 'Br. 0';
  const sign = value < 0 ? '-' : '';
  const absRounded = Math.round(Math.abs(value));
  return `${sign}Br. ${absRounded.toLocaleString('en-US', {
    maximumFractionDigits: 0,
  })}`;
}
