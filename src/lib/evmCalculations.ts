import { Project, isProjectClosed } from '../types';

export type EacScenarioId =
  | 'cpi_continues'
  | 'original_plan_resumes'
  | 'cost_and_schedule'
  | 'bottom_up_etc'
  | 'remaining_plus_pa_trend';

export interface EvmPriceAdjustmentForecast {
  actualPriceAdjToDate: number;
  cumulativePaRate: number; // fraction, e.g. 0.12 = 12%
  latestPaRate: number; // fraction
  projectedPaRate: number; // fraction applied to remaining works
  forecastRemainingPa: number; // remainingWork * projectedPaRate
  ipcCount: number;
  source: 'ipc_trend' | 'ipc_ratio' | 'payment_fallback' | 'none';
  basisLabel: string;
}

export interface EacScenarioResult {
  id: EacScenarioId;
  number: 1 | 2 | 3 | 4 | 5;
  title: string;
  formula: string;
  whenToUse: string;
  etc: number;
  eac: number;
  vac: number;
  thresholdVac: number; // budgetThreshold - eac
  exceedsBudgetThreshold: boolean; // eac > budgetThreshold
  tcpiEac: number | null;
}

export interface EvmMetrics {
  BAC: number; // Budget At Completion (ETB)
  AC: number;  // Actual Cost (ETB)
  EV: number;  // Earned Value (ETB)
  PV: number;  // Planned Value (ETB)
  budgetThreshold: number; // Original Contract Amount + 20% (1.20 * BAC)
  budgetThresholdAllowance: number; // 20% of Original Contract Amount (0.20 * BAC)
  isOriginalBudgetExhausted: boolean; // AC >= BAC
  isBudgetThresholdExceeded: boolean; // AC >= budgetThreshold
  remainingFundsThreshold: number; // budgetThreshold - AC
  thresholdVac: number; // budgetThreshold - EAC
  tcpiThreshold: number | null; // (BAC - EV) / (budgetThreshold - AC), null if threshold exhausted
  plannedPct: number; // Planned physical progress % (Original cumulative plan %)
  originalPlannedPct?: number; // Baseline Original Plan %
  revisedPlannedPct?: number; // Optional Revised Plan % for reference
  planLabel?: string; // "Original Plan"
  actualPct: number;  // Actual physical progress %
  CPI: number; // Cost Performance Index (EV / AC)
  SPI: number; // Schedule Performance Index (EV / PV)
  CV: number;  // Cost Variance (EV - AC) in ETB
  SV: number;  // Schedule Variance (EV - PV) in ETB
  CV_pct: number; // (EV - AC) / AC * 100
  SV_pct: number; // (EV - PV) / PV * 100
  scheduleGapPct: number; // actualPct - plannedPct
  EAC: number; // Estimate At Completion (active scenario)
  ETC: number; // Estimate To Complete (active scenario)
  VAC: number; // Variance At Completion (BAC - EAC)
  activeEacScenario: EacScenarioId;
  bottomUpEtc: number;
  eacScenarios: EacScenarioResult[];
  priceAdjustmentForecast: EvmPriceAdjustmentForecast;
  TCPI: number; // To-Complete Performance Index (BAC - EV) / (BAC - AC)
  remainingWork: number; // BAC - EV
  remainingFundsBac: number; // BAC - AC
  remainingFundsEac: number; // EAC - AC
  tcpiBac: number | null; // To meet original budget (BAC): (BAC - EV) / (BAC - AC), null if BAC - AC <= 0
  tcpiEac: number | null; // To meet revised forecast (EAC): (BAC - EV) / (EAC - AC), null if EAC - AC <= 0
  cpiStatus: {
    label: string;
    description: string;
    isGood: boolean;
    isWarn: boolean;
    isCritical: boolean;
    colorClass: string;
    bgClass: string;
    borderClass: string;
  };
  spiStatus: {
    label: string;
    description: string;
    isGood: boolean;
    isWarn: boolean;
    isCritical: boolean;
    colorClass: string;
    bgClass: string;
    borderClass: string;
  };
}

/**
 * Computes unified, standard Earned Value Management (EVM) metrics for any Project.
 * Single source of truth across all views, executive summaries, audit modules, and reports.
 * 
 * EVM Fundamentals:
 * - BAC (Budget At Completion): Original Contract Amount (in ETB).
 * - AC (Actual Cost): Sum of Total Todate Certified IPC plus 15% VAT (in ETB).
 * - EV (Earned Value): BAC * (Physical Progress % / 100).
 * - PV (Planned Value): BAC * (Original Plan % / 100) from the monthly cumulative page.
 *   If the original plan reaches or exceeds 100%, PV = 100% * Original Contract Amount (BAC).
 * - CPI (Cost Performance Index): EV / AC.
 * - SPI (Schedule Performance Index): EV / PV = Physical Progress % / Original Plan %.
 */
export function calculateProjectEvm(
  project: Project,
  options?: { eacScenario?: EacScenarioId; bottomUpEtcEtb?: number }
): EvmMetrics {
  const MILLION = 1_000_000;
  
  // 1. Budget At Completion (BAC) = Original Contract Amount
  const rawContractAmount =
    project.contractAmountEtb ||
    ((project.origAmount || 0) * MILLION) ||
    project.revisedContractAmountEtb ||
    0;
  const hasDefinedBudget = rawContractAmount > 0;
  const BAC = hasDefinedBudget ? rawContractAmount : 1;
  const budgetThreshold = BAC * 1.2; // Original Contract Amount + 20%
  const budgetThresholdAllowance = BAC * 0.2;

  // 2. Actual Cost (AC) = Sum of Total Todate Certified IPC + 15% VAT
  const rateIpc = project.usdExchangeRate !== undefined ? project.usdExchangeRate : 57.50;
  const trackerIpcs = project.ipcTracker || [];
  const isUsdEnabled = project.enableUsdPayments !== undefined
    ? Boolean(project.enableUsdPayments)
    : Boolean(
        project.supervisionConsultant?.enableUsdPayments ||
        trackerIpcs.some(i => (i.certifiedUsd || 0) > 0 || (i.grossBillUsd || 0) > 0)
      );

  // Certified total + manually entered 15% VAT from IPC Tracker (ETB + USD converted to ETB)
  const trackerCertifiedWithVat = trackerIpcs.reduce((sum, item) => {
    const certEtb = Number.isFinite(Number(item.certifiedEtb)) ? Number(item.certifiedEtb) : 0;
    const certUsd = isUsdEnabled && Number.isFinite(Number(item.certifiedUsd)) ? Number(item.certifiedUsd) : 0;
    const rowCertified = certEtb + certUsd * rateIpc;
    const rawVat = item.vatEtb !== undefined && item.vatEtb !== null ? Number(item.vatEtb) : 0;
    const rowVat = Number.isFinite(rawVat) ? rawVat : 0;
    return sum + rowCertified + rowVat;
  }, 0);

  // Certified total from Payment Table (fallback when IPC Tracker has no certified entries)
  const paymentList = project.payment || [];
  const paymentIpc = (paymentList.find(x => x.item.trim().toLowerCase().includes('total todate certified ipc')) || { amount: 0 }).amount;

  const actualPct = typeof project.physicalProgress === 'number' 
    ? project.physicalProgress 
    : (Number(project.physicalProgress) || 0);

  let AC = 0;
  if (trackerCertifiedWithVat > 0) {
    AC = trackerCertifiedWithVat;
  } else if (paymentIpc > 0) {
    AC = paymentIpc * 1.15;
  } else {
    // If no IPC records exist yet, fallback to 0 or estimated output
    AC = actualPct > 0 ? BAC * (actualPct / 100) * 0.95 : 0;
  }

  const isOriginalBudgetExhausted = hasDefinedBudget && AC >= BAC;
  const isBudgetThresholdExceeded = hasDefinedBudget && AC >= budgetThreshold;
  const remainingFundsThreshold = budgetThreshold - AC;

  // 3. Earned Value (EV) = BAC * Physical Progress %
  const EV = BAC * (actualPct / 100);

  // 4. Planned Value (PV) based on Monthly Cumulative S-Curve Original Plan %
  // Rule: Planned Value (PV) = original cumulative planned % * original contract amount (BAC).
  // If the original cumulative % reached 100% before that month, take 100% as original cumulative %.
  const monthlyList = project.monthly || [];
  let plannedPct = 100;
  let originalPlannedPct = 100;
  let revisedPlannedPct: number | undefined = undefined;
  let planLabel = 'Original Plan';

  const parseNum = (val: any): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return isNaN(n) ? null : n;
  };

  if (monthlyList.length > 0) {
    let targetIdx = -1;

    // Check if project has an explicit active evaluation month selected
    if (project.kpiActiveMonth) {
      const activeIdx = monthlyList.findIndex(
        m => m.month && m.month.toLowerCase().trim() === project.kpiActiveMonth?.toLowerCase().trim()
      );
      if (activeIdx !== -1) {
        targetIdx = activeIdx;
      }
    }

    // Otherwise, find reporting month with latest active actual progress
    if (targetIdx === -1) {
      const reportingMonths = monthlyList.filter(m => {
        const act = parseNum(m.actual);
        return act !== null && act > 0;
      });
      if (reportingMonths.length > 0) {
        targetIdx = monthlyList.indexOf(reportingMonths[reportingMonths.length - 1]);
      } else {
        // Fallback: first month where originalPlan or revisedPlan > 0
        targetIdx = monthlyList.findIndex(m => {
          const op = parseNum(m.originalPlan);
          const rp = parseNum(m.revisedPlan);
          return (op !== null && op > 0) || (rp !== null && rp > 0);
        });
        if (targetIdx === -1) targetIdx = 0;
      }
    }

    if (targetIdx !== -1) {
      const targetMonth = monthlyList[targetIdx];
      const rawOriginalPlan = parseNum(targetMonth?.originalPlan);
      const rawRevisedPlan = parseNum(targetMonth?.revisedPlan);

      if (rawRevisedPlan !== null) {
        revisedPlannedPct = Math.max(0, rawRevisedPlan);
      }

      // Check if original cumulative % reached 100% before that month (or at that month)
      const hasOrigReached100BeforeMonth = monthlyList.slice(0, targetIdx).some(m => {
        const op = parseNum(m.originalPlan);
        return op !== null && op >= 100;
      });
      const isCurrentMonthOrig100 = rawOriginalPlan !== null && rawOriginalPlan >= 100;

      if (hasOrigReached100BeforeMonth || isCurrentMonthOrig100) {
        // If original cumulative % reached 100% before or at that month, take 100% as original cumulative %
        originalPlannedPct = 100;
      } else if (rawOriginalPlan !== null) {
        originalPlannedPct = Math.min(100, Math.max(0, rawOriginalPlan));
      } else {
        // If target month has no raw original plan entry, check if prior months reached 100% or take the latest prior original plan
        const priorOps = monthlyList
          .slice(0, targetIdx)
          .map(m => parseNum(m.originalPlan))
          .filter((v): v is number => v !== null);

        if (priorOps.length > 0 && Math.max(...priorOps) >= 100) {
          originalPlannedPct = 100;
        } else if (priorOps.length > 0) {
          originalPlannedPct = Math.min(100, Math.max(0, priorOps[priorOps.length - 1]));
        } else {
          originalPlannedPct = 100;
        }
      }

      // Enforce: planned value on EVM must be the original cumulative planned % times original contract amount, capped at 100% if original plan reached 100%
      originalPlannedPct = originalPlannedPct >= 100 ? 100 : Math.min(100, Math.max(0, originalPlannedPct));
      plannedPct = originalPlannedPct;
      planLabel = 'Original Plan';
    }
  }

  // Planned Value (PV) = Planned % (Original Plan Cumulative %) * Original Contract Amount (BAC)
  const PV = BAC * (plannedPct / 100);

  const isClosed = isProjectClosed(project.status);

  // 5. Cost Performance Index (CPI) = EV / AC
  const CPI = AC > 0 ? (EV / AC) : 1.0;

  // 6. Schedule Performance Index (SPI) = EV / PV = Actual % / Planned %
  const SPI = PV > 0 ? (EV / PV) : 1.0;

  // 7. Variances
  const CV = EV - AC;
  const SV = EV - PV;
  const CV_pct = AC > 0 ? ((EV - AC) / AC) * 100 : 0;
  const SV_pct = PV > 0 ? ((EV - PV) / PV) * 100 : 0;
  const scheduleGapPct = actualPct - plannedPct;

  // 8. Forecasts (5 EVM EAC Scenarios) & TCPI
  const remainingWork = Math.max(0, BAC - EV);

  // Scenario 1: Current cost performance continues -> EAC = BAC / CPI
  const eacS1 = CPI > 0 ? BAC / CPI : BAC;
  const etcS1 = Math.max(0, eacS1 - AC);

  // Scenario 2: Original budget plan resumes -> EAC = AC + (BAC - EV)
  const etcS2 = remainingWork;
  const eacS2 = AC + etcS2;

  // Scenario 3: Both cost and schedule affect future work -> EAC = AC + (BAC - EV) / (CPI * SPI)
  const cpiSpi = CPI * SPI;
  const etcS3 = cpiSpi > 0 ? remainingWork / cpiSpi : remainingWork;
  const eacS3 = AC + etcS3;

  // Scenario 4: Original estimate is fundamentally flawed -> EAC = AC + Bottom-up ETC
  const rawBottomUpEtc = options?.bottomUpEtcEtb ?? project.bottomUpEtcEtb;
  const bottomUpEtc =
    typeof rawBottomUpEtc === 'number' && !isNaN(rawBottomUpEtc) && rawBottomUpEtc >= 0
      ? rawBottomUpEtc
      : remainingWork;
  const eacS4 = AC + bottomUpEtc;

  // Scenario 5: Remaining works + trend-based price adjustment forecast
  const parsePaPeriodMs = (periodStr: string | undefined, fallbackDateStr: string | undefined, idx: number): number => {
    if (periodStr) {
      const m = periodStr.trim().match(/^(\d{4})[-/](\d{1,2})/);
      if (m) return new Date(Number(m[1]), Number(m[2]) - 1, 15).getTime();
      const parsed = Date.parse(periodStr);
      if (!Number.isNaN(parsed)) return parsed;
    }
    if (fallbackDateStr) {
      const parsed = Date.parse(fallbackDateStr);
      if (!Number.isNaN(parsed)) return parsed;
    }
    return idx * 30 * 86_400_000;
  };

  const paIpcEntries = trackerIpcs
    .map((item, idx) => {
      const gross =
        (item.grossBillEtb || 0) +
        (isUsdEnabled ? (item.grossBillUsd || 0) * rateIpc : 0);
      const pa =
        (item.priceAdjustmentEtb || 0) +
        (isUsdEnabled ? (item.priceAdjustmentUsd || 0) * rateIpc : 0);
      return {
        gross,
        pa,
        paRate: gross > 0 ? Math.max(0, pa / gross) : 0,
        timeMs: parsePaPeriodMs(item.period, item.certificationDate || item.submissionDate, idx),
      };
    })
    .filter(e => e.gross > 0 || e.pa > 0)
    .sort((a, b) => a.timeMs - b.timeMs);

  const ipcPaSum = paIpcEntries.reduce((s, e) => s + e.pa, 0);
  const ipcGrossSum = paIpcEntries.reduce((s, e) => s + e.gross, 0);
  const paymentPaRow = paymentList.find(p => p.item.trim().toLowerCase().includes('price adjustment'));
  const paymentBillRow = paymentList.find(p => p.item.trim().toLowerCase().includes('total todate bill summary'));

  const actualPriceAdjToDate = ipcPaSum > 0 ? ipcPaSum : Math.max(0, paymentPaRow?.amount || 0);
  const baseWorkForPa = ipcGrossSum > 0
    ? ipcGrossSum
    : (paymentBillRow?.amount && paymentBillRow.amount > 0 ? paymentBillRow.amount : EV);

  const cumulativePaRate = baseWorkForPa > 0 && actualPriceAdjToDate > 0
    ? Math.max(0, actualPriceAdjToDate / baseWorkForPa)
    : 0;

  const ipcsWithGrossForPa = paIpcEntries.filter(e => e.gross > 0);
  let latestPaRate = cumulativePaRate;
  let projectedPaRate = cumulativePaRate;
  let paSource: EvmPriceAdjustmentForecast['source'] = 'none';
  let paBasisLabel = 'No price adjustment recorded yet';

  if (ipcsWithGrossForPa.length >= 2 && actualPriceAdjToDate > 0) {
    const firstRate = ipcsWithGrossForPa[0].paRate;
    latestPaRate = ipcsWithGrossForPa[ipcsWithGrossForPa.length - 1].paRate;
    const deltaRate = latestPaRate - firstRate;

    if (deltaRate > 0.0005) {
      // Project linear PA rate trend to the midpoint of remaining physical work
      const completedFrac = Math.min(0.99, Math.max(0.25, actualPct / 100));
      const remainingFrac = Math.max(0, 1 - actualPct / 100);
      const midpointGain = (deltaRate / 2) * (remainingFrac / completedFrac);
      const capRate = Math.min(1.0, Math.max(latestPaRate * 1.5, latestPaRate + 0.15));
      projectedPaRate = Math.min(capRate, Math.max(latestPaRate, latestPaRate + midpointGain));
      paSource = 'ipc_trend';
      paBasisLabel = `Trend from ${(firstRate * 100).toFixed(1)}% to ${(latestPaRate * 100).toFixed(1)}% across ${ipcsWithGrossForPa.length} IPCs → ${(projectedPaRate * 100).toFixed(1)}% avg on remaining works`;
    } else {
      projectedPaRate = Math.min(1.0, Math.max(latestPaRate, cumulativePaRate));
      paSource = 'ipc_ratio';
      paBasisLabel = `Based on ${(projectedPaRate * 100).toFixed(1)}% historical PA ratio across ${ipcsWithGrossForPa.length} IPCs`;
    }
  } else if (ipcPaSum > 0 && cumulativePaRate > 0) {
    projectedPaRate = Math.min(1.0, cumulativePaRate);
    paSource = 'ipc_ratio';
    paBasisLabel = `Based on ${(projectedPaRate * 100).toFixed(1)}% certified IPC PA ratio`;
  } else if (actualPriceAdjToDate > 0 && cumulativePaRate > 0) {
    projectedPaRate = Math.min(1.0, cumulativePaRate);
    paSource = 'payment_fallback';
    paBasisLabel = `Based on ${(projectedPaRate * 100).toFixed(1)}% Payment Summary PA ratio`;
  }

  const forecastRemainingPa = remainingWork > 0 ? remainingWork * projectedPaRate : 0;
  const priceAdjustmentForecast: EvmPriceAdjustmentForecast = {
    actualPriceAdjToDate,
    cumulativePaRate,
    latestPaRate,
    projectedPaRate,
    forecastRemainingPa,
    ipcCount: ipcsWithGrossForPa.length,
    source: paSource,
    basisLabel: paBasisLabel,
  };

  const etcS5 = remainingWork + forecastRemainingPa;
  const eacS5 = AC + etcS5;

  const computeTcpiForEac = (eacVal: number): number | null => {
    if (remainingWork <= 0) return 0;
    const remFunds = eacVal - AC;
    return remFunds > 0 ? remainingWork / remFunds : null;
  };

  const eacScenarios: EacScenarioResult[] = [
    {
      id: 'cpi_continues',
      number: 1,
      title: 'Current cost performance continues',
      formula: 'EAC = BAC / CPI',
      whenToUse: 'Past cost variance is typical and expected to continue through the end of the project. (Most common)',
      etc: etcS1,
      eac: eacS1,
      vac: BAC - eacS1,
      thresholdVac: budgetThreshold - eacS1,
      exceedsBudgetThreshold: eacS1 > budgetThreshold,
      tcpiEac: computeTcpiForEac(eacS1),
    },
    {
      id: 'original_plan_resumes',
      number: 2,
      title: 'Original budget plan resumes',
      formula: 'EAC = AC + (BAC − EV)',
      whenToUse: 'Past cost variances were one-time events, and future work will proceed at the originally planned rate.',
      etc: etcS2,
      eac: eacS2,
      vac: BAC - eacS2,
      thresholdVac: budgetThreshold - eacS2,
      exceedsBudgetThreshold: eacS2 > budgetThreshold,
      tcpiEac: computeTcpiForEac(eacS2),
    },
    {
      id: 'cost_and_schedule',
      number: 3,
      title: 'Both cost and schedule affect future work',
      formula: 'EAC = AC + (BAC − EV) / (CPI × SPI)',
      whenToUse: 'The project is behind schedule, and you must spend extra money to meet a strict deadline.',
      etc: etcS3,
      eac: eacS3,
      vac: BAC - eacS3,
      thresholdVac: budgetThreshold - eacS3,
      exceedsBudgetThreshold: eacS3 > budgetThreshold,
      tcpiEac: computeTcpiForEac(eacS3),
    },
    {
      id: 'bottom_up_etc',
      number: 4,
      title: 'Original estimate is fundamentally flawed',
      formula: 'EAC = AC + Bottom-up ETC',
      whenToUse: 'Original assumptions are no longer valid, requiring a completely new manual estimate for remaining work.',
      etc: bottomUpEtc,
      eac: eacS4,
      vac: BAC - eacS4,
      thresholdVac: budgetThreshold - eacS4,
      exceedsBudgetThreshold: eacS4 > budgetThreshold,
      tcpiEac: computeTcpiForEac(eacS4),
    },
    {
      id: 'remaining_plus_pa_trend',
      number: 5,
      title: 'Remaining works + price adjustment forecast',
      formula: 'EAC = AC + (BAC − EV) + PA(trend)',
      whenToUse: 'Remaining works priced at baseline plus forecasted price adjustment projected from historical IPC escalation trend.',
      etc: etcS5,
      eac: eacS5,
      vac: BAC - eacS5,
      thresholdVac: budgetThreshold - eacS5,
      exceedsBudgetThreshold: eacS5 > budgetThreshold,
      tcpiEac: computeTcpiForEac(eacS5),
    },
  ];

  const activeEacScenario: EacScenarioId = options?.eacScenario ?? project.eacScenario ?? 'cpi_continues';
  const selectedScenarioObj = eacScenarios.find(s => s.id === activeEacScenario) || eacScenarios[0];

  const EAC = selectedScenarioObj.eac;
  const ETC = selectedScenarioObj.etc;
  const VAC = BAC - EAC;
  const thresholdVac = budgetThreshold - EAC;
  const remainingFundsBac = BAC - AC;
  const remainingFundsEac = EAC - AC;
  const tcpiBac = remainingWork <= 0 ? 0 : remainingFundsBac > 0 ? remainingWork / remainingFundsBac : null;
  const tcpiThreshold = remainingWork <= 0 ? 0 : remainingFundsThreshold > 0 ? remainingWork / remainingFundsThreshold : null;
  const tcpiEac = selectedScenarioObj.tcpiEac;
  const TCPI = (BAC - AC) > 0 ? (BAC - EV) / (BAC - AC) : 1.0;

  // 8. Status Badges & Descriptive Text
  const isCpiGood = CPI >= 1.0;
  const isCpiWarn = CPI >= 0.90 && CPI < 1.0;
  const isCpiCritical = CPI < 0.90;

  let cpiStatusLabel = 'Under Budget';
  let cpiDescription = 'Spending is well within raw BOQ margin.';
  let cpiColor = 'text-emerald-600 dark:text-emerald-400';
  let cpiBg = 'bg-emerald-50 dark:bg-emerald-950/20';
  let cpiBorder = 'border-emerald-200 dark:border-emerald-800';

  if (isCpiCritical) {
    cpiStatusLabel = 'Critical Overrun';
    cpiDescription = 'Certified outlays substantially exceed physical earned value.';
    cpiColor = 'text-rose-600 dark:text-rose-400';
    cpiBg = 'bg-rose-50 dark:bg-rose-950/20';
    cpiBorder = 'border-rose-200 dark:border-rose-800';
  } else if (isCpiWarn) {
    cpiStatusLabel = 'Minor Overrun';
    cpiDescription = 'Certified progress slightly outpaces earned physical value.';
    cpiColor = 'text-amber-600 dark:text-amber-400';
    cpiBg = 'bg-amber-50 dark:bg-amber-950/20';
    cpiBorder = 'border-amber-200 dark:border-amber-800';
  }

  const isSpiGood = SPI >= 1.0;
  const isSpiWarn = SPI >= 0.90 && SPI < 1.0;
  const isSpiCritical = SPI < 0.90;

  const isTerminatedClosed = project.status === 'Terminated and Closed' || project.status === 'Terminated';
  let spiStatusLabel = isClosed ? (isTerminatedClosed ? 'Terminated & Closed' : 'Completed & Closed') : 'Ahead / On Track';
  let spiDescription = isClosed 
    ? (isTerminatedClosed ? 'Project lifecycle terminated & closed. Last evaluation values frozen.' : 'Project lifecycle completed & closed. Last evaluation values frozen.')
    : 'Progress meets or exceeds cumulative planned milestone.';
  let spiColor = isClosed ? (isTerminatedClosed ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400') : 'text-emerald-600 dark:text-emerald-400';
  let spiBg = isClosed ? (isTerminatedClosed ? 'bg-rose-50 dark:bg-rose-950/20' : 'bg-emerald-50 dark:bg-emerald-950/20') : 'bg-emerald-50 dark:bg-emerald-950/20';
  let spiBorder = isClosed ? (isTerminatedClosed ? 'border-rose-200 dark:border-rose-800' : 'border-emerald-200 dark:border-emerald-800') : 'border-emerald-200 dark:border-emerald-800';

  if (!isClosed) {
    if (isSpiCritical) {
      spiStatusLabel = 'Critical Delay';
      spiDescription = 'Severe physical progress slippage compared to S-curve baseline.';
      spiColor = 'text-rose-600 dark:text-rose-400';
      spiBg = 'bg-rose-50 dark:bg-rose-950/20';
      spiBorder = 'border-rose-200 dark:border-rose-800';
    } else if (isSpiWarn) {
      spiStatusLabel = 'Minor Lag';
      spiDescription = 'Physical execution slightly behind S-curve plan.';
      spiColor = 'text-amber-600 dark:text-amber-400';
      spiBg = 'bg-amber-50 dark:bg-amber-950/20';
      spiBorder = 'border-amber-200 dark:border-amber-800';
    }
  }

  return {
    BAC,
    AC,
    EV,
    PV,
    budgetThreshold,
    budgetThresholdAllowance,
    isOriginalBudgetExhausted,
    isBudgetThresholdExceeded,
    remainingFundsThreshold,
    thresholdVac,
    tcpiThreshold,
    plannedPct,
    originalPlannedPct,
    revisedPlannedPct,
    planLabel,
    actualPct,
    CPI,
    SPI,
    CV,
    SV,
    CV_pct,
    SV_pct,
    scheduleGapPct,
    EAC,
    ETC,
    VAC,
    activeEacScenario,
    bottomUpEtc,
    eacScenarios,
    priceAdjustmentForecast,
    TCPI,
    remainingWork,
    remainingFundsBac,
    remainingFundsEac,
    tcpiBac,
    tcpiEac,
    cpiStatus: {
      label: cpiStatusLabel,
      description: cpiDescription,
      isGood: isCpiGood,
      isWarn: isCpiWarn,
      isCritical: isCpiCritical,
      colorClass: cpiColor,
      bgClass: cpiBg,
      borderClass: cpiBorder,
    },
    spiStatus: {
      label: spiStatusLabel,
      description: spiDescription,
      isGood: isSpiGood,
      isWarn: isSpiWarn,
      isCritical: isSpiCritical,
      colorClass: spiColor,
      bgClass: spiBg,
      borderClass: spiBorder,
    },
  };
}
