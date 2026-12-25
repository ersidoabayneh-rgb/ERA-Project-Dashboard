import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  DollarSign, BarChart3, Sliders,
  Copy, Check, Download, Layers, Sparkles, RefreshCw, Info,
  TrendingUp, Activity, ShieldCheck, Scale, Landmark, Eye, EyeOff
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend
} from 'recharts';
import { Project } from '../types';
import { parseMonthKey, isProjectActiveLifecycle, resolveCurrentMonthKey, isSameMonth } from '../lib/monthlySync';
import { parseLocalDate, getRevisedCompletionDate } from '../lib/dateUtils';
import { calculateIpcMaturation } from '../lib/ipcCalculations';

// ==========================================
// 1. EFY & Financial PA Derivation Helpers
// ==========================================

/**
 * Ethiopian Fiscal Year (EFY) N spans July (monthIndex 6) of (N + 7)
 * through June (monthIndex 5) of (N + 8).
 */
function getEfyFromGregorian(gregYear: number, monthIndex: number): number {
  return monthIndex >= 6 ? gregYear - 7 : gregYear - 8;
}

function getEfyStartGregYear(efyYear: number): number {
  return efyYear + 7; // July of (efyYear + 7)
}

function getEfyEndGregYear(efyYear: number): number {
  return efyYear + 8; // June of (efyYear + 8)
}

function getCurrentEfy(project: Project): number {
  const now = new Date();
  const liveEfy = getEfyFromGregorian(now.getFullYear(), now.getMonth());
  if (!isProjectActiveLifecycle(project.status) && project.progressPlanLabels?.efyLabel) {
    const parsed = parseInt(String(project.progressPlanLabels.efyLabel).replace(/[^0-9]/g, ''), 10);
    if (!isNaN(parsed) && parsed > 1990) {
      return parsed;
    }
  }
  return liveEfy;
}

interface ParsedMonthlyPoint {
  raw: string;
  year: number;
  monthIndex: number; // 0..11
  serial: number; // year * 12 + monthIndex
  efy: number;
  key: string;
  plan: number;
  actual: number | null;
}

interface FinancialPaMetrics {
  ipcCount: number;
  totalGross: number;
  totalPa: number;
  empiricalPaRate: number;
  empiricalPn: number;
  firstPaRate: number;
  latestPaRate: number;
  paRateGainPct: number;
  empiricalAnnualIncrement: number;
  methodologySummary: string;
}

function deriveFinancialPaMetrics(project: Project): FinancialPaMetrics {
  const ipcTracker = project.ipcTracker || [];
  const exchangeRate = project.usdExchangeRate !== undefined ? project.usdExchangeRate : 57.50;
  const isUsdEnabled = project.enableUsdPayments !== undefined
    ? Boolean(project.enableUsdPayments)
    : Boolean(
        project.supervisionConsultant?.enableUsdPayments ||
        ipcTracker.some(i => (i.certifiedUsd || 0) > 0 || (i.grossBillUsd || 0) > 0 || (i.priceAdjustmentUsd || 0) > 0)
      );

  const validIpcs = ipcTracker
    .map((item, idx) => {
      const gross = (item.grossBillEtb || 0) + (isUsdEnabled ? (item.grossBillUsd || 0) * exchangeRate : 0);
      const pa = (item.priceAdjustmentEtb || 0) + (isUsdEnabled ? (item.priceAdjustmentUsd || 0) * exchangeRate : 0);
      const parsedPeriod = parseMonthKey(item.period);
      const fallbackDate = parseLocalDate(item.certificationDate || item.submissionDate);

      let year: number | null = null;
      let monthIndex: number | null = null;
      if (parsedPeriod) {
        year = parsedPeriod.year;
        monthIndex = parsedPeriod.monthIndex;
      } else if (fallbackDate) {
        year = fallbackDate.getFullYear();
        monthIndex = fallbackDate.getMonth();
      }

      const timeMs =
        year !== null && monthIndex !== null
          ? new Date(year, monthIndex, 15).getTime()
          : idx * 30 * 86400 * 1000;

      return {
        item,
        idx,
        gross,
        pa,
        paRate: gross > 0 ? pa / gross : 0,
        timeMs
      };
    })
    .filter(entry => entry.gross > 0 || entry.pa > 0)
    .sort((a, b) => a.timeMs - b.timeMs);

  const ipcTotalGross = validIpcs.reduce((s, e) => s + e.gross, 0);
  const ipcTotalPa = validIpcs.reduce((s, e) => s + e.pa, 0);

  // Payment Milestones fallback from Financial Data page
  const paymentList = project.payment || [];
  const paymentPaRow = paymentList.find(p => p.item.trim().toLowerCase().includes('price adjustment'));
  const paymentBillRow = paymentList.find(p => p.item.trim().toLowerCase().includes('total todate bill summary'));

  const totalGross = ipcTotalGross > 0 ? ipcTotalGross : (paymentBillRow?.amount || 0);
  const totalPa = ipcTotalPa > 0 ? ipcTotalPa : (paymentPaRow?.amount || 0);

  const empiricalPaRate = totalGross > 0 ? totalPa / totalGross : 0;
  const empiricalPn = 1.0 + empiricalPaRate;

  // Compute PA Increment gained across IPCs on Financial Data page
  const ipcsWithGross = validIpcs.filter(x => x.gross > 0);
  let firstPaRate = empiricalPaRate;
  let latestPaRate = empiricalPaRate;
  let paRateGainPct = empiricalPaRate * 100;
  let empiricalAnnualIncrement = 0;
  let methodologySummary = 'No Price Adjustment recorded on Financial Data page yet.';

  if (ipcsWithGross.length >= 2) {
    firstPaRate = ipcsWithGross[0].paRate;
    latestPaRate = ipcsWithGross[ipcsWithGross.length - 1].paRate;
    const netDeltaRate = latestPaRate - firstPaRate;

    let positiveStepsSum = 0;
    let positiveStepsCount = 0;
    for (let i = 1; i < ipcsWithGross.length; i++) {
      const diff = ipcsWithGross[i].paRate - ipcsWithGross[i - 1].paRate;
      if (diff > 0) {
        positiveStepsSum += diff;
        positiveStepsCount += 1;
      }
    }

    const spanYears = Math.max(
      0.25,
      (ipcsWithGross[ipcsWithGross.length - 1].timeMs - ipcsWithGross[0].timeMs) / (365.25 * 86400 * 1000)
    );

    if (netDeltaRate > 0.0005) {
      paRateGainPct = netDeltaRate * 100;
      empiricalAnnualIncrement = Math.min(0.25, Math.max(0.005, netDeltaRate / spanYears));
      methodologySummary = `PA rate rose from ${(firstPaRate * 100).toFixed(2)}% (${ipcsWithGross[0].item.paymentNo}) to ${(latestPaRate * 100).toFixed(2)}% (${ipcsWithGross[ipcsWithGross.length - 1].item.paymentNo}): +${paRateGainPct.toFixed(2)}% gained over ${spanYears.toFixed(2)} yrs -> ${(empiricalAnnualIncrement * 100).toFixed(2)}% p.a.`;
    } else if (positiveStepsCount > 0) {
      paRateGainPct = (positiveStepsSum / positiveStepsCount) * 100;
      empiricalAnnualIncrement = Math.min(0.25, Math.max(0.005, positiveStepsSum / spanYears));
      methodologySummary = `Derived from upward PA step increments across ${ipcsWithGross.length} Financial Data IPCs (+${paRateGainPct.toFixed(2)}% avg step -> ${(empiricalAnnualIncrement * 100).toFixed(2)}% p.a.).`;
    } else {
      paRateGainPct = empiricalPaRate * 100;
      empiricalAnnualIncrement = Math.min(0.25, empiricalPaRate);
      methodologySummary = `Baseline PA ratio of ${paRateGainPct.toFixed(2)}% across ${ipcsWithGross.length} certified IPCs applied as annual escalation trend.`;
    }
  } else if (totalPa > 0 && totalGross > 0) {
    paRateGainPct = empiricalPaRate * 100;
    empiricalAnnualIncrement = Math.min(0.25, empiricalPaRate);
    methodologySummary = `Derived from certified Financial Data Price Adjustment (${paRateGainPct.toFixed(2)}% of Gross Bill Summary).`;
  }

  return {
    ipcCount: validIpcs.length,
    totalGross,
    totalPa,
    empiricalPaRate,
    empiricalPn,
    firstPaRate,
    latestPaRate,
    paRateGainPct,
    empiricalAnnualIncrement: Number(empiricalAnnualIncrement.toFixed(4)),
    methodologySummary
  };
}

// ==========================================
// 2. Interactive Header Tooltip Component
// ==========================================
interface HeaderTooltipProps {
  title: string;
  tooltipTitle: string;
  formula?: string;
  explanation: string;
  methodologyNote?: string;
  align?: 'left' | 'center' | 'right';
}

const HeaderTooltip: React.FC<HeaderTooltipProps> = ({
  title,
  tooltipTitle,
  formula,
  explanation,
  methodologyNote,
  align = 'left'
}) => {
  const triggerRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const handleOpen = () => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const tooltipWidth = 300;
    let left =
      align === 'right'
        ? rect.right - tooltipWidth
        : align === 'center'
        ? rect.left + rect.width / 2 - tooltipWidth / 2
        : rect.left;
    left = Math.max(12, Math.min(window.innerWidth - tooltipWidth - 12, left));
    const top = Math.min(window.innerHeight - 190, rect.bottom + 8);
    setCoords({ top, left });
  };

  return (
    <div
      ref={triggerRef}
      onMouseEnter={handleOpen}
      onMouseLeave={() => setCoords(null)}
      onFocus={handleOpen}
      onBlur={() => setCoords(null)}
      tabIndex={0}
      className={`group relative inline-flex items-center gap-1 cursor-help select-none outline-none ${
        align === 'right' ? 'justify-end w-full' : align === 'center' ? 'justify-center w-full' : 'justify-start'
      }`}
    >
      <span className="leading-tight">{title}</span>
      <Info className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 group-hover:text-amber-500 dark:group-hover:text-amber-300 transition-colors shrink-0" />

      {coords && (
        <div
          style={{ top: `${coords.top}px`, left: `${coords.left}px`, width: '300px' }}
          className="fixed p-3 bg-slate-900 dark:bg-slate-950 text-slate-100 text-left text-xs rounded-xl shadow-2xl border border-slate-700 dark:border-indigo-500/70 z-50 pointer-events-none backdrop-blur-md"
        >
          <div className="flex items-center gap-1.5 font-bold text-amber-300 text-[10px] uppercase tracking-wider pb-1.5 border-b border-slate-800 dark:border-indigo-900/60">
            <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
            <span>{tooltipTitle}</span>
          </div>
          {formula && (
            <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-slate-800 dark:bg-indigo-950/90 border border-slate-700 dark:border-indigo-700/60 font-mono text-emerald-400 dark:text-emerald-300 text-[11px] font-bold tracking-tight whitespace-normal break-words">
              {formula}
            </div>
          )}
          <p className="mt-1.5 text-[11px] text-slate-200 leading-relaxed font-normal whitespace-normal">
            {explanation}
          </p>
          {methodologyNote && (
            <div className="mt-2 pt-1.5 border-t border-slate-800 text-[10px] text-indigo-300 leading-tight whitespace-normal">
              <strong className="text-indigo-200">Methodology: </strong>
              {methodologyNote}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ==========================================
// 3. Custom Recharts Forecast Tooltip
// ==========================================
interface CustomForecastTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
  formatBr: (v: number) => string;
}

const CustomForecastTooltip: React.FC<CustomForecastTooltipProps> = ({
  active,
  payload,
  label,
  formatBr
}) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    const isPastAccomplished = Boolean(data.isAccomplishedOnly);
    return (
      <div className="bg-slate-900/95 dark:bg-slate-950/95 p-3 rounded-xl border border-slate-700 dark:border-indigo-500/60 shadow-2xl text-xs space-y-1.5 text-white backdrop-blur-md min-w-[270px]">
        <div className="flex items-center justify-between border-b border-slate-800 dark:border-indigo-900 pb-1.5">
          <span className="font-bold text-amber-300">{data.fullPeriod || label}</span>
          {isPastAccomplished ? (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-teal-950 border border-teal-700/60 text-teal-300">
              Accomplished EFY
            </span>
          ) : (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 dark:bg-indigo-950 border border-slate-700 dark:border-indigo-700/60 text-indigo-300">
              Pn: {Number(data.pnFactor || 1).toFixed(4)}
            </span>
          )}
        </div>
        <div className="text-[10px] text-slate-400 font-semibold">
          {isPastAccomplished
            ? 'Historical Financial Data · Accomplishment & Net Payments'
            : 'Remaining Works Forecast · Plan & EFY Basis'}
        </div>
        <div className="space-y-1 pt-1 font-mono text-[11px]">
          {data.hasAccomplishedData && (
            <>
              <div className="flex justify-between items-center text-teal-300">
                <span>Accomplished Budget Used:</span>
                <span className="font-bold">{formatBr(data.accomplishedBudgetUsed || 0)}</span>
              </div>
              <div className="flex justify-between items-center text-sky-300">
                <span>Contractor Net Certified:</span>
                <span className="font-bold">{formatBr(data.contractorNetCertified || 0)}</span>
              </div>
              <div className="flex justify-between items-center text-cyan-200">
                <span>Contractor Net Paid:</span>
                <span className="font-bold">{formatBr(data.contractorNetPaid || 0)}</span>
              </div>
              {data.accomplishedPct !== undefined && data.accomplishedPct > 0 && (
                <div className="flex justify-between items-center text-slate-300 text-[10px]">
                  <span>EFY Accomplishment:</span>
                  <span>{Number(data.accomplishedPct).toFixed(1)}%</span>
                </div>
              )}
            </>
          )}

          {!isPastAccomplished && (
            <>
              <div className={`flex justify-between items-center text-slate-300 ${data.hasAccomplishedData ? 'border-t border-slate-800 pt-1' : ''}`}>
                <span>Remaining Base Planned:</span>
                <span className="font-bold text-white">{formatBr(data.baseCost || 0)}</span>
              </div>
              <div className="flex justify-between items-center text-rose-300">
                <span>Forecasted PA Adder:</span>
                <span className="font-bold">+{formatBr(data.paAdder || 0)}</span>
              </div>
              <div className="flex justify-between items-center text-emerald-300 font-bold border-t border-slate-800 pt-1">
                <span>Estimated Outlay incl. PA:</span>
                <span>{formatBr(data.escalatedCost || 0)}</span>
              </div>
              {data.budgetVarianceAbs !== undefined && (
                <div className="flex justify-between items-center text-amber-300 text-[10px]">
                  <span>Budget Variance ({data.budgetVarianceType === 'gap' ? 'Gap' : data.budgetVarianceType === 'surplus' ? 'Surplus' : 'On Plan'}):</span>
                  <span>{formatBr(data.budgetVarianceAbs)}</span>
                </div>
              )}
              <div className="flex justify-between items-center text-purple-300">
                <span>Cumulative Remaining:</span>
                <span>{formatBr(data.cumulativeEscalated || 0)}</span>
              </div>
              <div className="flex justify-between items-center text-amber-300 text-[10px] pt-1 border-t border-slate-800">
                <span>Remaining Plan (EFY):</span>
                <span>{Number(data.remainingPlanPct || 0).toFixed(1)}%</span>
              </div>
            </>
          )}

          {isPastAccomplished && (
            <div className="flex justify-between items-center text-purple-300 border-t border-slate-800 pt-1">
              <span>Cumulative Budget Used:</span>
              <span className="font-bold">{formatBr(data.cumulativeTrajectory || 0)}</span>
            </div>
          )}
        </div>
      </div>
    );
  }
  return null;
};

// ==========================================
// 4. Main Yearly Cost Forecast Section (Remaining Works Only)
// ==========================================
interface YearlyCostForecastSectionProps {
  project: Project;
  BAC: number;
  EV: number;
  formatBr: (v: number) => string;
  compactDefault?: boolean;
}

export interface ForecastYearRow {
  efyYear: number;
  year: string;
  efy: string;
  periodLabel: string;
  efyLabel: string;
  isCurrent: boolean;
  isFinish: boolean;
  basisType: 'plan' | 'efy_pace';
  remainingPlanPct: number;
  weightSharePct: number;
  activeMonthsInEfy: number;
  plannedBaseCost: number;
  baseCost: number;
  pnFactor: number;
  paAdder: number;
  paSourceTag: string;
  escalatedCost: number;
  budgetVarianceAbs: number;
  budgetVarianceSigned: number;
  budgetVarianceType: 'gap' | 'surplus' | 'balanced';
  cumulativeEscalated: number;
  balanceRemaining: number;
}

export default function YearlyCostForecastSection({
  project,
  BAC,
  EV,
  formatBr,
  compactDefault = false
}: YearlyCostForecastSectionProps) {
  // 1. Derive Empirical Baseline Pn AND PA Increment Rate directly from Financial Data page
  const financialPa = useMemo(() => deriveFinancialPaMetrics(project), [project]);

  // Interactive Sensitivity Parameters (auto-linked to Financial Data PA metrics unless user overrides)
  const [basePaFactor, setBasePaFactor] = useState<number>(() => Number(financialPa.empiricalPn.toFixed(4)));
  const [annualInflation, setAnnualInflation] = useState<number>(() => Number(financialPa.empiricalAnnualIncrement.toFixed(4)));
  const [hasCustomPn, setHasCustomPn] = useState<boolean>(false);
  const [hasCustomIncrement, setHasCustomIncrement] = useState<boolean>(false);

  useEffect(() => {
    setHasCustomPn(false);
    setHasCustomIncrement(false);
  }, [project.id]);

  useEffect(() => {
    if (!hasCustomPn) {
      setBasePaFactor(Number(financialPa.empiricalPn.toFixed(4)));
    }
  }, [financialPa.empiricalPn, hasCustomPn]);

  useEffect(() => {
    if (!hasCustomIncrement) {
      setAnnualInflation(Number(financialPa.empiricalAnnualIncrement.toFixed(4)));
    }
  }, [financialPa.empiricalAnnualIncrement, hasCustomIncrement]);

  const [calendarView, setCalendarView] = useState<'EFY' | 'G.C.'>('EFY');
  const [tableViewMode, setTableViewMode] = useState<'summary' | 'detailed'>('summary');
  const [showSensitivity, setShowSensitivity] = useState<boolean>(false);
  const [showDivisionBreakdown, setShowDivisionBreakdown] = useState<boolean>(false);
  const [showChart, setShowChart] = useState<boolean>(!compactDefault);
  const [showAccomplishedEfys, setShowAccomplishedEfys] = useState<boolean>(false);
  const [chartUnit, setChartUnit] = useState<'millions' | 'full'>('millions');
  const [chartType, setChartType] = useState<'line' | 'area'>('line');
  const [copied, setCopied] = useState<boolean>(false);

  // 2. Parse Monthly Cumulative Entries (`project.monthly`) sorted chronologically
  const parsedMonthly: ParsedMonthlyPoint[] = useMemo(() => {
    return (project.monthly || [])
      .map(m => {
        const p = parseMonthKey(m.month);
        if (!p) return null;
        const planVal = Number(m.revisedPlan ?? m.originalPlan ?? 0);
        const hasActual = m.actual !== undefined && m.actual !== null && m.actual !== '' && !isNaN(Number(m.actual));
        const actualVal = hasActual ? Number(m.actual) : null;
        return {
          raw: m.month,
          year: p.year,
          monthIndex: p.monthIndex,
          serial: p.year * 12 + p.monthIndex,
          efy: getEfyFromGregorian(p.year, p.monthIndex),
          key: p.key,
          plan: isNaN(planVal) ? 0 : planVal,
          actual: actualVal
        };
      })
      .filter((item): item is ParsedMonthlyPoint => item !== null)
      .sort((a, b) => a.serial - b.serial);
  }, [project.monthly]);

  // 3. Resolve Current Month & Actual on Monthly Cumulative page -> Remaining % = 100% - Actual(current month)
  const currentMonthResolution = useMemo(() => {
    const currentMonthKey = resolveCurrentMonthKey(project);
    const parsedCurrent = parseMonthKey(currentMonthKey);
    const now = new Date();
    const currentMonthSerial = parsedCurrent
      ? parsedCurrent.year * 12 + parsedCurrent.monthIndex
      : now.getFullYear() * 12 + now.getMonth();

    const exactRow = parsedMonthly.find(
      pt => (pt.serial === currentMonthSerial || isSameMonth(pt.raw, currentMonthKey)) && pt.actual !== null
    );
    const priorWithActual = parsedMonthly.filter(pt => pt.serial < currentMonthSerial && pt.actual !== null);
    const latestPrior = priorWithActual.length > 0 ? priorWithActual[priorWithActual.length - 1] : null;

    let actualAtCurrentMonth = 0;
    let actualRefMonthLabel = parsedCurrent?.key || currentMonthKey;
    let hasExactCurrentMonthActual = false;

    if (exactRow && exactRow.actual !== null) {
      // Preserve non-decreasing cumulative progress against previous month's actual cumulative
      actualAtCurrentMonth = latestPrior && latestPrior.actual !== null
        ? Math.max(exactRow.actual, latestPrior.actual)
        : exactRow.actual;
      actualRefMonthLabel = exactRow.key;
      hasExactCurrentMonthActual = true;
    } else if (latestPrior && latestPrior.actual !== null) {
      // Current month has no actual yet -> take value from previous month's actual cumulative
      actualAtCurrentMonth = latestPrior.actual;
      actualRefMonthLabel = latestPrior.key;
    } else {
      const anyWithActual = parsedMonthly.filter(pt => pt.actual !== null);
      if (anyWithActual.length > 0) {
        const latestAny = anyWithActual[anyWithActual.length - 1];
        actualAtCurrentMonth = latestAny.actual!;
        actualRefMonthLabel = latestAny.key;
      } else {
        actualAtCurrentMonth = Number(project.physicalProgress) || 0;
      }
    }

    const clampedActual = Math.max(0, Math.min(100, actualAtCurrentMonth));
    const remainingPct = Math.max(0, Math.min(100, 100 - clampedActual));

    // Plan value at reporting month (for Plan vs Actual EFY budget adjustment)
    const planOnOrBefore = parsedMonthly.filter(pt => pt.serial <= currentMonthSerial);
    const planAtCurrentMonth = planOnOrBefore.length > 0
      ? Math.max(0, Math.min(100, planOnOrBefore[planOnOrBefore.length - 1].plan))
      : 0;
    // Positive => Plan > Actual (add difference to EFY budget); Negative => Actual > Plan (subtract difference from EFY budget)
    const monthPlanActualDiff = planAtCurrentMonth - clampedActual;

    return {
      currentMonthKey: parsedCurrent?.key || currentMonthKey,
      currentMonthSerial,
      actualAtCurrentMonth: clampedActual,
      planAtCurrentMonth,
      monthPlanActualDiff,
      remainingPct,
      actualRefMonthLabel,
      hasExactCurrentMonthActual
    };
  }, [project, parsedMonthly]);

  const {
    currentMonthSerial,
    actualAtCurrentMonth,
    planAtCurrentMonth,
    monthPlanActualDiff,
    remainingPct,
    actualRefMonthLabel,
    hasExactCurrentMonthActual
  } = currentMonthResolution;

  // Contract Base & Remaining Works Value derived directly from Remaining % (100% - Actual at current month)
  const seriesList = project.series || [];
  const totalSeriesContract = seriesList.reduce((sum, s) => sum + (s.contractAmt || 0), 0) || BAC;
  const totalSeriesExec = seriesList.reduce((sum, s) => sum + (s.execAmt || 0), 0) || EV;
  const boqExecutedPct = totalSeriesContract > 0 ? (totalSeriesExec / totalSeriesContract) * 100 : 0;
  const boqRemainingBalance = Math.max(0, totalSeriesContract - totalSeriesExec);

  const contractBase = totalSeriesContract || BAC;
  const executedAmtMonthly = contractBase * (actualAtCurrentMonth / 100);
  const remainingBalance = Math.max(0, contractBase * (remainingPct / 100));

  // Average Monthly Plan pace (% per month) derived from Monthly Cumulative Plan active curve
  const avgMonthlyPlanPace = useMemo(() => {
    const juneEntry = (project.monthly || []).find(m => m.month && (m.month.toLowerCase().includes('jun') || m.month.includes('-06')));
    const julyEntry = (project.monthly || []).find(m => m.month && (m.month.toLowerCase().includes('jul') || m.month.includes('-07')));
    const jPlan = Number(juneEntry?.revisedPlan ?? juneEntry?.originalPlan ?? 0);
    const jlPlan = Number(julyEntry?.revisedPlan ?? julyEntry?.originalPlan ?? 0);

    if (parsedMonthly.length >= 2) {
      const firstPt = parsedMonthly[0];
      const maxPlan = Math.max(...parsedMonthly.map(p => p.plan));
      const peakPt = parsedMonthly.find(p => p.plan >= maxPlan - 0.001) || parsedMonthly[parsedMonthly.length - 1];
      const span = Math.max(1, peakPt.serial - firstPt.serial);
      const avg = (peakPt.plan - firstPt.plan) / span;
      if (avg > 0.1) return avg;
    }
    if (jlPlan > jPlan) return jlPlan - jPlan;
    return 1.5;
  }, [project.monthly, parsedMonthly]);

  // 4. Determine Current EFY & Forecast Remaining Works across Current + Upcoming EFYs based on Monthly Cumulative Plan & EFY
  const currentEfy = getCurrentEfy(project);

  const futureProjections: ForecastYearRow[] = useMemo(() => {
    const getPlanAtSerial = (targetSerial: number): { value: number; matched: string } => {
      if (parsedMonthly.length === 0) return { value: 0, matched: 'N/A' };
      const onOrBefore = parsedMonthly.filter(pt => pt.serial <= targetSerial);
      if (onOrBefore.length > 0) {
        const latest = onOrBefore[onOrBefore.length - 1];
        return { value: latest.plan, matched: latest.key };
      }
      return { value: 0, matched: `< ${parsedMonthly[0].key}` };
    };

    const getEfyStartSerial = (efy: number) => getEfyStartGregYear(efy) * 12 + 6; // July
    const getEfyEndSerial = (efy: number) => getEfyEndGregYear(efy) * 12 + 5; // June

    // Remaining active months inside an EFY relative to current reporting month
    const getRemainingMonthsInEfy = (efy: number): number => {
      const firstRemainingSerial = hasExactCurrentMonthActual ? currentMonthSerial + 1 : currentMonthSerial;
      const startSerial = Math.max(getEfyStartSerial(efy), firstRemainingSerial);
      const endSerial = getEfyEndSerial(efy);
      return Math.max(0, endSerial - startSerial + 1);
    };

    // Determine candidate EFYs (>= currentEfy) from Monthly Cumulative Plan & Contract Revision Date
    const efySet = new Set<number>([currentEfy]);
    parsedMonthly.forEach(pt => {
      if (pt.efy >= currentEfy) efySet.add(pt.efy);
    });

    const revCompDate = getRevisedCompletionDate(
      project.startDate,
      project.origDays,
      project.eotDays,
      project.interimEotDays
    );
    const revCompEfy = revCompDate
      ? getEfyFromGregorian(revCompDate.getFullYear(), revCompDate.getMonth())
      : currentEfy;

    if (revCompEfy > currentEfy && remainingPct > 0) {
      const cappedRevEfy = Math.min(revCompEfy, currentEfy + 6);
      for (let e = currentEfy; e <= cappedRevEfy; e++) {
        efySet.add(e);
      }
    }

    const candidateEfys = Array.from(efySet).sort((a, b) => a - b);

    // Evaluate Monthly Cumulative Plan for each EFY >= currentEfy with explicit Plan vs Actual difference adjustment:
    // - Current EFY: remaining planned work in Current EFY (endPlan(EFY) - planAtCurrentMonth)
    //   + (Plan - Actual) if Plan > Actual (additional EFY budget)
    //   - (Actual - Plan) if Actual > Plan (subtracted from EFY budget; excess carries to subsequent EFYs)
    // - Upcoming EFYs: Monthly Cumulative Plan EFY increment minus any excess subtraction carried forward
    let carrySubtraction = 0;
    const waterfallRows = candidateEfys.map(efy => {
      const prevEfyEndSerial = getEfyEndSerial(efy - 1);
      const endSerial = getEfyEndSerial(efy);

      const prevEfyEndPlan = getPlanAtSerial(prevEfyEndSerial).value;
      const efyEndPlan = getPlanAtSerial(endSerial).value;

      if (efy === currentEfy) {
        const remPlannedAfterCurrentMonth = Math.max(0, efyEndPlan - planAtCurrentMonth);
        const adjustedCurrentBudget = remPlannedAfterCurrentMonth + monthPlanActualDiff;
        if (adjustedCurrentBudget >= 0) {
          return {
            efyYear: efy,
            unadjustedPlanPct: remPlannedAfterCurrentMonth,
            efyPlanBudget: adjustedCurrentBudget,
            activeMonths: getRemainingMonthsInEfy(efy)
          };
        }
        // Actual exceeded Current EFY's end plan -> Current EFY is 0%, carry excess subtraction to Upcoming EFYs
        carrySubtraction = Math.abs(adjustedCurrentBudget);
        return {
          efyYear: efy,
          unadjustedPlanPct: remPlannedAfterCurrentMonth,
          efyPlanBudget: 0,
          activeMonths: getRemainingMonthsInEfy(efy)
        };
      }

      const upcomingEfyPlanInc = Math.max(0, efyEndPlan - prevEfyEndPlan);
      const netUpcomingBudget = Math.max(0, upcomingEfyPlanInc - carrySubtraction);
      carrySubtraction = Math.max(0, carrySubtraction - upcomingEfyPlanInc);

      return {
        efyYear: efy,
        unadjustedPlanPct: upcomingEfyPlanInc,
        efyPlanBudget: netUpcomingBudget,
        activeMonths: getRemainingMonthsInEfy(efy)
      };
    });

    const totalWaterfallBudget = waterfallRows.reduce((sum, item) => sum + item.efyPlanBudget, 0);

    interface EfyAllocationRow {
      efyYear: number;
      basisType: 'plan' | 'efy_pace';
      unadjustedPlanPct: number;
      remainingPlanPct: number;
      weightSharePct: number;
      activeMonths: number;
    }

    let allocatedEfys: EfyAllocationRow[] = [];

    if (remainingPct <= 0) {
      allocatedEfys = [
        {
          efyYear: currentEfy,
          basisType: 'plan',
          unadjustedPlanPct: 0,
          remainingPlanPct: 0,
          weightSharePct: 0,
          activeMonths: getRemainingMonthsInEfy(currentEfy)
        }
      ];
    } else if (totalWaterfallBudget > 0 && !(revCompEfy > currentEfy && getPlanAtSerial(getEfyEndSerial(currentEfy - 1)).value >= 99.99)) {
      // Standard Plan + Plan-vs-Actual Variance Allocation across Current & Upcoming EFYs
      const activePlanRows = waterfallRows.filter(item => item.efyYear === currentEfy || item.efyPlanBudget > 0.0001);
      const effectiveSum = activePlanRows.reduce((sum, item) => sum + item.efyPlanBudget, 0) || 1;

      allocatedEfys = activePlanRows.map(item => {
        const weightSharePct = (item.efyPlanBudget / effectiveSum) * 100;
        const efyRemainingPlanPct = remainingPct * (weightSharePct / 100);
        return {
          efyYear: item.efyYear,
          basisType: 'plan',
          unadjustedPlanPct: item.unadjustedPlanPct,
          remainingPlanPct: efyRemainingPlanPct,
          weightSharePct,
          activeMonths: item.activeMonths
        };
      });
    } else if (revCompEfy > currentEfy) {
      // Approved EOT extends completion past Current EFY after monthly plan hit 100% -> distribute across active EFY months
      const horizonRows = candidateEfys.map(efy => {
        const wf = waterfallRows.find(w => w.efyYear === efy);
        return {
          efyYear: efy,
          unadjustedPlanPct: wf ? wf.unadjustedPlanPct : 0,
          activeMonths: getRemainingMonthsInEfy(efy)
        };
      });
      const totalActiveMonths = horizonRows.reduce((s, r) => s + r.activeMonths, 0) || 1;
      allocatedEfys = horizonRows.map(item => {
        const weightSharePct = (item.activeMonths / totalActiveMonths) * 100;
        return {
          efyYear: item.efyYear,
          basisType: 'efy_pace',
          unadjustedPlanPct: item.unadjustedPlanPct,
          remainingPlanPct: remainingPct * (weightSharePct / 100),
          weightSharePct,
          activeMonths: item.activeMonths
        };
      });
    } else {
      // Incomplete S-curve fallback: walk EFYs from currentEfy using Monthly Cumulative Plan pace (%/mo)
      const pace = Math.max(0.5, avgMonthlyPlanPace);
      let remLeft = remainingPct;
      const paceRows: { efyYear: number; alloc: number; activeMonths: number; unadjustedPlanPct: number }[] = [];

      for (let step = 0; step < 6 && remLeft > 0.0001; step++) {
        const efy = currentEfy + step;
        const activeMonths = getRemainingMonthsInEfy(efy);
        const wf = waterfallRows.find(w => w.efyYear === efy);
        if (activeMonths <= 0 && step === 0) {
          paceRows.push({ efyYear: efy, alloc: 0, activeMonths: 0, unadjustedPlanPct: wf?.unadjustedPlanPct || 0 });
          continue;
        }
        const effectiveMonths = Math.max(1, activeMonths);
        const capacity = effectiveMonths * pace;
        const alloc = step === 5 ? remLeft : Math.min(remLeft, capacity);
        paceRows.push({ efyYear: efy, alloc, activeMonths, unadjustedPlanPct: wf?.unadjustedPlanPct || 0 });
        remLeft = Math.max(0, remLeft - alloc);
      }

      if (paceRows.length === 0) {
        paceRows.push({ efyYear: currentEfy, alloc: remainingPct, activeMonths: getRemainingMonthsInEfy(currentEfy), unadjustedPlanPct: 0 });
      }

      allocatedEfys = paceRows.map(item => ({
        efyYear: item.efyYear,
        basisType: 'efy_pace',
        unadjustedPlanPct: item.unadjustedPlanPct,
        remainingPlanPct: item.alloc,
        weightSharePct: remainingPct > 0 ? (item.alloc / remainingPct) * 100 : 0,
        activeMonths: item.activeMonths
      }));
    }

    let runningRemainingEscalated = 0;
    let remBalanceTrack = remainingBalance;

    return allocatedEfys.map((planData, idx) => {
      const startGreg = getEfyStartGregYear(planData.efyYear);
      const endGreg = getEfyEndGregYear(planData.efyYear);
      const weightSharePct = planData.weightSharePct;
      const remainingPlanPct = planData.remainingPlanPct;
      const plannedBaseCost = contractBase * (planData.unadjustedPlanPct / 100);
      const baseCost = remainingBalance * (weightSharePct / 100);

      // Forecasted Pn using Baseline P0 & Annual PA Increment Rate derived from Financial Data page
      const pnFactor = basePaFactor * Math.pow(1 + annualInflation, idx);
      const paAdder = baseCost * Math.max(0, pnFactor - 1.0);
      const escalatedCost = baseCost + paAdder;

      // Projected Budget Variance: absolute difference between planned baseline cost and actual projected outlay
      const budgetVarianceSigned = escalatedCost - plannedBaseCost;
      const budgetVarianceAbs = Math.abs(budgetVarianceSigned);
      const budgetVarianceType: 'gap' | 'surplus' | 'balanced' =
        Math.abs(budgetVarianceSigned) <= 1
          ? 'balanced'
          : budgetVarianceSigned > 0
          ? 'gap'
          : 'surplus';

      runningRemainingEscalated += escalatedCost;
      remBalanceTrack = Math.max(0, remBalanceTrack - baseCost);

      return {
        efyYear: planData.efyYear,
        year: String(startGreg),
        efy: `EFY ${planData.efyYear}`,
        periodLabel: `${startGreg}/${endGreg} G.C.`,
        efyLabel: `EFY ${planData.efyYear} (${startGreg}/${endGreg})`,
        isCurrent: planData.efyYear === currentEfy,
        isFinish: idx === allocatedEfys.length - 1,
        basisType: planData.basisType,
        remainingPlanPct,
        weightSharePct,
        activeMonthsInEfy: planData.activeMonths,
        plannedBaseCost,
        baseCost,
        pnFactor,
        paAdder,
        paSourceTag: idx === 0 ? 'Current Forecast (P0)' : `Forecast (P0 × (1+r)^${idx})`,
        escalatedCost,
        budgetVarianceAbs,
        budgetVarianceSigned,
        budgetVarianceType,
        cumulativeEscalated: runningRemainingEscalated,
        balanceRemaining: idx === allocatedEfys.length - 1 ? 0 : remBalanceTrack
      };
    });
  }, [parsedMonthly, currentMonthSerial, hasExactCurrentMonthActual, actualAtCurrentMonth, planAtCurrentMonth, monthPlanActualDiff, contractBase, project.startDate, project.origDays, project.eotDays, project.interimEotDays, currentEfy, remainingBalance, remainingPct, avgMonthlyPlanPace, basePaFactor, annualInflation]);

  // 5. Accomplished EFYs History (from Financial Data IPCs / Net Payments & Accomplishment)
  const accomplishedEfyData = useMemo(() => {
    const ipcTracker = project.ipcTracker || [];
    const exchangeRate = project.usdExchangeRate !== undefined ? project.usdExchangeRate : 57.50;
    const annualInterestRate = project.annualInterestRate !== undefined ? project.annualInterestRate : 16.50;
    const isUsdEnabled = project.enableUsdPayments !== undefined
      ? Boolean(project.enableUsdPayments)
      : Boolean(
          project.supervisionConsultant?.enableUsdPayments ||
          ipcTracker.some(i => (i.certifiedUsd || 0) > 0 || (i.grossBillUsd || 0) > 0 || (i.priceAdjustmentUsd || 0) > 0)
        );

    const ipcByEfy: Record<number, { grossWithPa: number; pa: number; netCertified: number; netPaid: number }> = {};

    ipcTracker.forEach(ipc => {
      const parsedPeriod = parseMonthKey(ipc.period);
      const fallbackDate = parseLocalDate(ipc.certificationDate || ipc.paymentDate || ipc.submissionDate);
      let efyYear: number | null = null;
      if (parsedPeriod) {
        efyYear = getEfyFromGregorian(parsedPeriod.year, parsedPeriod.monthIndex);
      } else if (fallbackDate) {
        efyYear = getEfyFromGregorian(fallbackDate.getFullYear(), fallbackDate.getMonth());
      }
      if (efyYear === null) return;

      const maturation = calculateIpcMaturation(ipc, annualInterestRate, exchangeRate, new Date(), isUsdEnabled);
      const grossEqv = (ipc.grossBillEtb || 0) + (isUsdEnabled ? (ipc.grossBillUsd || 0) * exchangeRate : 0);
      const paEqv = (ipc.priceAdjustmentEtb || 0) + (isUsdEnabled ? (ipc.priceAdjustmentUsd || 0) * exchangeRate : 0);
      const netCertEqv = (ipc.certifiedEtb || 0) + (isUsdEnabled ? (ipc.certifiedUsd || 0) * exchangeRate : 0);
      const netPaidEqv = maturation.paidCertifiedEtb + (isUsdEnabled ? maturation.paidCertifiedUsd * exchangeRate : 0);

      if (!ipcByEfy[efyYear]) {
        ipcByEfy[efyYear] = { grossWithPa: 0, pa: 0, netCertified: 0, netPaid: 0 };
      }
      ipcByEfy[efyYear].grossWithPa += grossEqv + paEqv;
      ipcByEfy[efyYear].pa += paEqv;
      ipcByEfy[efyYear].netCertified += netCertEqv;
      ipcByEfy[efyYear].netPaid += netPaidEqv;
    });

    const getEfyEndSerial = (efy: number) => getEfyEndGregYear(efy) * 12 + 5;
    const getActualOnOrBefore = (targetSerial: number): number => {
      const limitSerial = Math.min(targetSerial, currentMonthSerial);
      const pts = parsedMonthly.filter(pt => pt.serial <= limitSerial && pt.actual !== null);
      return pts.length > 0 ? Math.max(0, Math.min(100, pts[pts.length - 1].actual!)) : 0;
    };

    const efyCandidates = new Set<number>();
    const parsedStart = parseLocalDate(project.startDate);
    if (parsedStart) {
      const startEfy = getEfyFromGregorian(parsedStart.getFullYear(), parsedStart.getMonth());
      if (startEfy < currentEfy) efyCandidates.add(startEfy);
    }
    parsedMonthly.forEach(pt => {
      if (pt.efy < currentEfy && pt.actual !== null) efyCandidates.add(pt.efy);
    });
    Object.keys(ipcByEfy).forEach(k => {
      const yr = Number(k);
      if (yr <= currentEfy) efyCandidates.add(yr);
    });

    if (efyCandidates.size === 0) {
      return {
        pastRows: [] as Array<{
          efyYear: number;
          efy: string;
          periodLabel: string;
          accomplishedPct: number;
          accomplishedBudgetUsed: number;
          contractorNetCertified: number;
          contractorNetPaid: number;
          efyPaCertified: number;
        }>,
        currentEfyExecuted: {
          accomplishedPct: 0,
          accomplishedBudgetUsed: 0,
          contractorNetCertified: ipcByEfy[currentEfy]?.netCertified || 0,
          contractorNetPaid: ipcByEfy[currentEfy]?.netPaid || 0
        },
        totals: {
          accomplishedBudgetUsed: 0,
          contractorNetCertified: 0,
          contractorNetPaid: 0
        }
      };
    }

    const sortedAll = Array.from(efyCandidates).sort((a, b) => a - b);
    const minEfy = sortedAll[0];
    const pastEfys: number[] = [];
    for (let e = minEfy; e < currentEfy; e++) {
      pastEfys.push(e);
    }

    // Also evaluate Financial Data 'Payment Milestones' unitemized certified fallback if ipcTracker is empty
    const paymentList = project.payment || [];
    const paymentTotalCertRow = paymentList.find(p => p.item.trim().toLowerCase().includes('total todate certified ipc'));
    const totalIpcNetCert = Object.values(ipcByEfy).reduce((s, x) => s + x.netCertified, 0);
    const fallbackUnitemizedNetCert = totalIpcNetCert === 0 && paymentTotalCertRow ? (paymentTotalCertRow.amount || 0) : 0;

    const rawPastRows = pastEfys.map(efy => {
      const prevAct = getActualOnOrBefore(getEfyEndSerial(efy - 1));
      const endAct = getActualOnOrBefore(getEfyEndSerial(efy));
      const accomplishedPct = Math.max(0, endAct - prevAct);
      const ipcData = ipcByEfy[efy] || { grossWithPa: 0, pa: 0, netCertified: 0, netPaid: 0 };

      // Budget used for accomplishment: prefer Financial Data IPC Gross+PA if logged for that EFY, otherwise accomplished progress scaled by empirical Financial Data Pn
      const accomplishedPhysicalInclPa = (contractBase * (accomplishedPct / 100)) * financialPa.empiricalPn;
      const accomplishedBudgetUsed = ipcData.grossWithPa > 0
        ? Math.max(ipcData.grossWithPa, accomplishedPhysicalInclPa)
        : accomplishedPhysicalInclPa;

      return {
        efyYear: efy,
        efy: `EFY ${efy}`,
        periodLabel: `${getEfyStartGregYear(efy)}/${getEfyEndGregYear(efy)} G.C.`,
        accomplishedPct,
        accomplishedBudgetUsed,
        contractorNetCertified: ipcData.netCertified,
        contractorNetPaid: ipcData.netPaid,
        efyPaCertified: ipcData.pa
      };
    });

    // If ipcTracker had zero entries, distribute Financial Data Payment Milestone net certified proportionally across accomplished EFYs
    const totalPastAccomp = rawPastRows.reduce((s, r) => s + r.accomplishedPct, 0);
    const pastRows = rawPastRows.map(r => {
      if (fallbackUnitemizedNetCert > 0 && totalPastAccomp > 0) {
        const netCertShare = fallbackUnitemizedNetCert * (r.accomplishedPct / totalPastAccomp);
        return {
          ...r,
          contractorNetCertified: netCertShare,
          contractorNetPaid: netCertShare
        };
      }
      return r;
    }).filter(r => r.accomplishedBudgetUsed > 0 || r.contractorNetCertified > 0 || r.accomplishedPct > 0);

    // Current EFY accomplished-to-date portion
    const currStartAct = getActualOnOrBefore(getEfyEndSerial(currentEfy - 1));
    const currAccompPct = Math.max(0, actualAtCurrentMonth - currStartAct);
    const currIpc = ipcByEfy[currentEfy] || { grossWithPa: 0, pa: 0, netCertified: 0, netPaid: 0 };
    const currAccompBudgetUsed = currIpc.grossWithPa > 0
      ? Math.max(currIpc.grossWithPa, (contractBase * (currAccompPct / 100)) * basePaFactor)
      : (contractBase * (currAccompPct / 100)) * basePaFactor;

    const totalAccompBudgetUsed = pastRows.reduce((s, r) => s + r.accomplishedBudgetUsed, 0) + currAccompBudgetUsed;
    const totalNetCert = pastRows.reduce((s, r) => s + r.contractorNetCertified, 0) + currIpc.netCertified;
    const totalNetPaid = pastRows.reduce((s, r) => s + r.contractorNetPaid, 0) + currIpc.netPaid;

    return {
      pastRows,
      currentEfyExecuted: {
        accomplishedPct: currAccompPct,
        accomplishedBudgetUsed: currAccompBudgetUsed,
        contractorNetCertified: currIpc.netCertified,
        contractorNetPaid: currIpc.netPaid
      },
      totals: {
        accomplishedBudgetUsed: totalAccompBudgetUsed,
        contractorNetCertified: totalNetCert,
        contractorNetPaid: totalNetPaid
      }
    };
  }, [project.ipcTracker, project.usdExchangeRate, project.annualInterestRate, project.enableUsdPayments, project.supervisionConsultant?.enableUsdPayments, project.startDate, project.payment, parsedMonthly, currentEfy, currentMonthSerial, actualAtCurrentMonth, contractBase, financialPa.empiricalPn, basePaFactor]);

  // Recharts dataset: Remaining Works only by default, or Accomplished EFYs + Remaining Works when toggled
  const chartData = useMemo(() => {
    let runningCombined = 0;

    const pastPoints = showAccomplishedEfys
      ? accomplishedEfyData.pastRows.map(row => {
          runningCombined += row.accomplishedBudgetUsed;
          return {
            periodLabel: calendarView === 'EFY' ? row.efy : row.periodLabel,
            fullPeriod: `${row.efy} (${row.periodLabel})`,
            efyYearLabel: row.efy,
            isAccomplishedOnly: true,
            hasAccomplishedData: true,
            accomplishedPct: row.accomplishedPct,
            accomplishedBudgetUsed: row.accomplishedBudgetUsed,
            accomplishedBudgetUsedM: row.accomplishedBudgetUsed / 1_000_000,
            contractorNetCertified: row.contractorNetCertified,
            contractorNetCertifiedM: row.contractorNetCertified / 1_000_000,
            contractorNetPaid: row.contractorNetPaid,
            contractorNetPaidM: row.contractorNetPaid / 1_000_000,
            efyPaCertified: row.efyPaCertified,
            baseCost: null as number | null,
            baseCostM: null as number | null,
            paAdder: null as number | null,
            paAdderM: null as number | null,
            escalatedCost: null as number | null,
            escalatedCostM: null as number | null,
            cumulativeEscalated: null as number | null,
            cumulativeEscalatedM: null as number | null,
            cumulativeTrajectory: runningCombined,
            cumulativeTrajectoryM: runningCombined / 1_000_000,
            pnFactor: financialPa.empiricalPn,
            remainingPlanPct: 0,
            budgetVarianceAbs: undefined as number | undefined,
            budgetVarianceType: undefined as 'gap' | 'surplus' | 'balanced' | undefined
          };
        })
      : [];

    const futurePoints = futureProjections.map(p => {
      const currExec = p.isCurrent && showAccomplishedEfys ? accomplishedEfyData.currentEfyExecuted : null;
      const hasCurrentAccomp = Boolean(
        currExec && (currExec.accomplishedBudgetUsed > 0 || currExec.contractorNetCertified > 0 || currExec.contractorNetPaid > 0)
      );
      runningCombined += (currExec ? currExec.accomplishedBudgetUsed : 0) + p.escalatedCost;

      return {
        periodLabel: calendarView === 'EFY' ? p.efy : p.periodLabel,
        fullPeriod: `${p.efy} (${p.periodLabel})`,
        efyYearLabel: p.efy,
        isAccomplishedOnly: false,
        hasAccomplishedData: hasCurrentAccomp,
        accomplishedPct: currExec?.accomplishedPct,
        accomplishedBudgetUsed: hasCurrentAccomp ? currExec!.accomplishedBudgetUsed : null,
        accomplishedBudgetUsedM: hasCurrentAccomp ? currExec!.accomplishedBudgetUsed / 1_000_000 : null,
        contractorNetCertified: hasCurrentAccomp ? currExec!.contractorNetCertified : null,
        contractorNetCertifiedM: hasCurrentAccomp ? currExec!.contractorNetCertified / 1_000_000 : null,
        contractorNetPaid: hasCurrentAccomp ? currExec!.contractorNetPaid : null,
        contractorNetPaidM: hasCurrentAccomp ? currExec!.contractorNetPaid / 1_000_000 : null,
        efyPaCertified: 0,
        baseCost: p.baseCost,
        baseCostM: p.baseCost / 1_000_000,
        paAdder: p.paAdder,
        paAdderM: p.paAdder / 1_000_000,
        escalatedCost: p.escalatedCost,
        escalatedCostM: p.escalatedCost / 1_000_000,
        cumulativeEscalated: p.cumulativeEscalated,
        cumulativeEscalatedM: p.cumulativeEscalated / 1_000_000,
        cumulativeTrajectory: showAccomplishedEfys ? runningCombined : p.cumulativeEscalated,
        cumulativeTrajectoryM: (showAccomplishedEfys ? runningCombined : p.cumulativeEscalated) / 1_000_000,
        pnFactor: p.pnFactor,
        remainingPlanPct: p.remainingPlanPct,
        budgetVarianceAbs: p.budgetVarianceAbs,
        budgetVarianceType: p.budgetVarianceType
      };
    });

    return [...pastPoints, ...futurePoints];
  }, [showAccomplishedEfys, accomplishedEfyData, futureProjections, calendarView, financialPa.empiricalPn]);

  // Summary aggregates (strictly Remaining Works)
  const totalRemainingPlanPct = futureProjections.reduce((sum, r) => sum + r.remainingPlanPct, 0);
  const totalPlannedBaseForecast = futureProjections.reduce((sum, r) => sum + r.plannedBaseCost, 0);
  const totalBaseForecast = futureProjections.reduce((sum, r) => sum + r.baseCost, 0);
  const totalFuturePaAdder = futureProjections.reduce((sum, r) => sum + r.paAdder, 0);
  const totalProjectedEscalated = futureProjections.reduce((sum, r) => sum + r.escalatedCost, 0);
  const avgFuturePn = futureProjections.reduce((a, b) => a + b.pnFactor, 0) / (futureProjections.length || 1);

  const netPortfolioVarianceSigned = totalProjectedEscalated - totalPlannedBaseForecast;
  const netPortfolioVarianceAbs = Math.abs(netPortfolioVarianceSigned);
  const netPortfolioVarianceType: 'gap' | 'surplus' | 'balanced' =
    Math.abs(netPortfolioVarianceSigned) <= 1
      ? 'balanced'
      : netPortfolioVarianceSigned > 0
      ? 'gap'
      : 'surplus';

  const totalLifetimePa = financialPa.totalPa + totalFuturePaAdder;
  const ppaThresholdRatio = BAC > 0 ? (totalLifetimePa / BAC) * 100 : 0;
  const isPpaCompliant = ppaThresholdRatio <= 20.0;

  const firstForecastEfy = futureProjections[0]?.efy || `EFY ${currentEfy}`;
  const lastForecastEfy = futureProjections[futureProjections.length - 1]?.efy || `EFY ${currentEfy}`;
  const firstChartEfy = chartData[0]?.efyYearLabel || firstForecastEfy;
  const lastChartEfy = chartData[chartData.length - 1]?.efyYearLabel || lastForecastEfy;

  // Copy summary report to clipboard
  const handleCopySummary = () => {
    const summaryText = `=====================================================
YEARLY ESTIMATED COST FORECAST (REMAINING WORKS ONLY)
Project: ${project.name} (ID: ${project.id || 'N/A'})
Evaluation Date: ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
Forecast Horizon: ${firstForecastEfy} – ${lastForecastEfy} (Current & Upcoming EFYs)
Total Contract Price (Contract Base): ${formatBr(contractBase)}
Actual Progress at Current Month (${actualRefMonthLabel}): ${actualAtCurrentMonth.toFixed(1)}% (${formatBr(executedAmtMonthly)})
Remaining Works (100% − Actual): ${remainingPct.toFixed(1)}% (${formatBr(remainingBalance)})
Financial Data PA Baseline P0: ${basePaFactor.toFixed(4)} (${((basePaFactor - 1) * 100).toFixed(2)}% PA/Gross)
Financial Data Annual PA Increment (r): ${(annualInflation * 100).toFixed(2)}% p.a. (${financialPa.methodologySummary})
-----------------------------------------------------
REMAINING WORKS FORECAST BY EFY (MONTHLY CUMULATIVE PLAN & EFY BASIS):
${futureProjections.map(r => `• ${r.efy} [${r.periodLabel}] ${r.isCurrent ? '[CURRENT]' : '[UPCOMING]'} | Remaining Plan: ${r.remainingPlanPct.toFixed(1)}% | Base: ${formatBr(r.baseCost)} | Pn: ${r.pnFactor.toFixed(4)} | PA: +${formatBr(r.paAdder)} | Est. Outlay: ${formatBr(r.escalatedCost)} | Budget Variance: ${formatBr(r.budgetVarianceAbs)} (${r.budgetVarianceType === 'gap' ? 'Funding Gap' : r.budgetVarianceType === 'surplus' ? 'Surplus' : 'On Plan'}) | Cum.: ${formatBr(r.cumulativeEscalated)}`).join('\n')}
-----------------------------------------------------
TOTAL FORECAST FOR REMAINING WORKS:
Total Remaining Plan (%): ${totalRemainingPlanPct.toFixed(1)}%
Base Remaining Works: ${formatBr(totalBaseForecast)}
Forecasted Price Adjustment: +${formatBr(totalFuturePaAdder)}
Total Estimated Outlay to Completion: ${formatBr(totalProjectedEscalated)}
Net Projected Budget Variance: ${formatBr(netPortfolioVarianceAbs)} (${netPortfolioVarianceType === 'gap' ? 'Funding Gap' : netPortfolioVarianceType === 'surplus' ? 'Surplus' : 'On Plan'})
PPA 20% Statutory Cap (Certified + Forecasted PA): ${formatBr(totalLifetimePa)} (${ppaThresholdRatio.toFixed(2)}% of Contract) -> ${isPpaCompliant ? 'COMPLIANT' : 'EXCEEDS 20% CAP'}
=====================================================`;
    navigator.clipboard.writeText(summaryText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  // CSV Export handler
  const handleExportCsv = () => {
    const csvRows: string[][] = [
      ['# ETHIOPIAN ROADS ADMINISTRATION - YEARLY ESTIMATED COST FORECAST (REMAINING WORKS ONLY)'],
      ['Project Name', project.name],
      ['Project ID', project.id || 'N/A'],
      ['Current Operating EFY', `EFY ${currentEfy}`],
      ['Contract Base (ETB)', formatBr(contractBase)],
      [`Monthly Cumulative Actual (${actualRefMonthLabel})`, `${actualAtCurrentMonth.toFixed(2)}% (${formatBr(executedAmtMonthly)})`],
      ['Remaining Works (100% - Actual)', `${remainingPct.toFixed(2)}% (${formatBr(remainingBalance)})`],
      ['Financial Data Baseline Factor (P0)', basePaFactor.toFixed(4)],
      ['Forecasted PA Increment Rate (r p.a.)', `${(annualInflation * 100).toFixed(2)}%`],
      ['Financial Data PA Derivation', financialPa.methodologySummary],
      ['Export Timestamp', new Date().toISOString()],
      [],
      [
        'Operating Fiscal Year (EFY)',
        'Gregorian Calendar Period',
        'Period Stage',
        'Plan / EFY Basis',
        'Remaining Plan (%)',
        'Remaining Base Cost (ETB)',
        'Escalation Factor (Pn)',
        'Forecasted PA (ETB)',
        'PA Formula Tier',
        'Estimated Outlay incl. PA (ETB)',
        'Projected Budget Variance (ETB)',
        'Budget Variance Status',
        'Cumulative Remaining Outlay (ETB)',
        'Remaining Balance Liability (ETB)'
      ]
    ];

    futureProjections.forEach(r => {
      csvRows.push([
        r.efy,
        r.periodLabel,
        r.isCurrent ? 'Current Operating EFY' : r.isFinish ? 'Completion & Handover EFY' : 'Upcoming EFY',
        r.basisType === 'plan' ? 'Monthly Cumulative Plan' : `EFY Horizon (${r.activeMonthsInEfy} mos)`,
        r.remainingPlanPct.toFixed(2),
        r.baseCost.toFixed(2),
        r.pnFactor.toFixed(4),
        r.paAdder.toFixed(2),
        r.paSourceTag,
        r.escalatedCost.toFixed(2),
        r.budgetVarianceAbs.toFixed(2),
        r.budgetVarianceType === 'gap' ? 'Funding Gap' : r.budgetVarianceType === 'surplus' ? 'Surplus' : 'On Plan',
        r.cumulativeEscalated.toFixed(2),
        r.balanceRemaining.toFixed(2)
      ]);
    });

    csvRows.push([]);
    csvRows.push([
      'TOTAL REMAINING WORKS FORECAST',
      `${firstForecastEfy} - ${lastForecastEfy}`,
      'Current + Upcoming EFYs',
      'Plan & EFY Basis',
      `${totalRemainingPlanPct.toFixed(2)}%`,
      totalBaseForecast.toFixed(2),
      avgFuturePn.toFixed(4),
      totalFuturePaAdder.toFixed(2),
      'Financial Data PA Increment',
      totalProjectedEscalated.toFixed(2),
      netPortfolioVarianceAbs.toFixed(2),
      netPortfolioVarianceType === 'gap' ? 'Net Funding Gap' : netPortfolioVarianceType === 'surplus' ? 'Net Surplus' : 'On Plan',
      totalProjectedEscalated.toFixed(2),
      '0.00'
    ]);

    const csvContent = csvRows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Remaining_Works_Cost_Forecast_${project.id || 'project'}_${calendarView}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl shadow-sm space-y-5 p-4 sm:p-6 text-slate-800 dark:text-slate-100">

      {/* Top Banner: Clean Title & Interactive Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 border-b border-slate-200 dark:border-slate-700/60 pb-4">
        <div className="flex items-start gap-3">
          <Landmark className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-tight">
                Yearly Estimated Cost Forecast
              </h3>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                · {remainingPct.toFixed(1)}% Remaining Works ({firstForecastEfy}–{lastForecastEfy})
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {actualAtCurrentMonth.toFixed(1)}% executed at {actualRefMonthLabel} · {formatBr(remainingBalance)} base remaining across {futureProjections.length} fiscal years
            </p>
          </div>
        </div>

        {/* Interactive Toolbar */}
        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          {/* Summary vs Detailed Columns Toggle */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-900 rounded-lg p-0.5 border border-slate-200 dark:border-slate-700 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setTableViewMode('summary')}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                tableViewMode === 'summary'
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Summary
            </button>
            <button
              type="button"
              onClick={() => setTableViewMode('detailed')}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                tableViewMode === 'detailed'
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Detailed
            </button>
          </div>

          {/* Calendar Format Toggle */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-900 rounded-lg p-0.5 border border-slate-200 dark:border-slate-700 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setCalendarView('EFY')}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                calendarView === 'EFY' ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              EFY
            </button>
            <button
              type="button"
              onClick={() => setCalendarView('G.C.')}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                calendarView === 'G.C.' ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              G.C.
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowSensitivity(!showSensitivity)}
            className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition flex items-center gap-1.5 border cursor-pointer ${
              showSensitivity
                ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-700/60 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Scenarios</span>
          </button>

          <button
            type="button"
            onClick={() => setShowChart(!showChart)}
            className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition flex items-center gap-1.5 border cursor-pointer ${
              showChart
                ? 'bg-indigo-600 text-white border-indigo-500'
                : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-700/60 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'
            }`}
          >
            {showChart ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>Chart</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDivisionBreakdown(!showDivisionBreakdown)}
            className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition flex items-center gap-1.5 border cursor-pointer ${
              showDivisionBreakdown
                ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-700/60 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>BOQ</span>
          </button>

          <button
            type="button"
            onClick={handleCopySummary}
            className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-700/60 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] transition flex items-center gap-1.5 border border-slate-200 dark:border-slate-600 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] transition flex items-center gap-1.5 cursor-pointer border border-indigo-500"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Executive Summary KPI Strip (Aligned Responsive 1 -> 2 -> 4 Grid) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-slate-50/70 dark:bg-slate-900/50 p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-700/60 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider">
            <span>Remaining Base</span>
            <DollarSign className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-base font-mono tabular-nums font-black text-slate-900 dark:text-white truncate">
            {formatBr(remainingBalance)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1">
            {remainingPct.toFixed(1)}% left ({actualAtCurrentMonth.toFixed(1)}% done)
          </div>
        </div>

        <div className="bg-slate-50/70 dark:bg-slate-900/50 p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-700/60 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider">
            <span>PA Rate &amp; Baseline</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-base font-mono tabular-nums font-black text-emerald-600 dark:text-emerald-400 truncate">
            P0 {basePaFactor.toFixed(3)} · +{(annualInflation * 100).toFixed(1)}%/yr
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1">
            {financialPa.ipcCount} IPCs · Avg Pn {avgFuturePn.toFixed(3)}
          </div>
        </div>

        <div className="bg-slate-50/70 dark:bg-slate-900/50 p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-700/60 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider">
            <span>Forecasted PA Adder</span>
            <Activity className="w-3.5 h-3.5 text-rose-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-base font-mono tabular-nums font-black text-rose-600 dark:text-rose-400 truncate">
            +{formatBr(totalFuturePaAdder)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1">
            PPA Cap: {ppaThresholdRatio.toFixed(1)}% ({isPpaCompliant ? 'Compliant' : 'Over 20%'})
          </div>
        </div>

        <div className="bg-indigo-50/60 dark:bg-indigo-950/35 p-3.5 sm:p-4 rounded-xl border border-indigo-200 dark:border-indigo-800/60 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between text-[10px] text-indigo-700 dark:text-indigo-300 uppercase font-bold tracking-wider">
            <span>Total Est. Outlay</span>
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          </div>
          <div className="mt-1.5 text-base font-mono tabular-nums font-black text-indigo-700 dark:text-indigo-200 truncate">
            {formatBr(totalProjectedEscalated)}
          </div>
          <div className="text-[11px] text-indigo-600/80 dark:text-indigo-300/80 tabular-nums mt-1">
            {netPortfolioVarianceType === 'gap' ? `Gap: ${formatBr(netPortfolioVarianceAbs)}` : netPortfolioVarianceType === 'surplus' ? `Surplus: ${formatBr(netPortfolioVarianceAbs)}` : 'On Plan'}
          </div>
        </div>
      </div>

      {/* Visual Line Chart for Remaining Works Multi-Year Forecast */}
      {showChart && (
        <div className="p-4 bg-slate-50/70 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pb-2 border-b border-slate-200 dark:border-slate-700/60">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                  Remaining Works Cost Forecast Trajectory
                  <span className="text-[9px] font-mono font-normal px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/50">
                    {firstChartEfy} &ndash; {lastChartEfy}
                  </span>
                </h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {showAccomplishedEfys
                    ? 'Full project EFY trajectory combining Financial Data Accomplished EFYs & Contractor Net Payments with Remaining Works Forecast.'
                    : 'Visual breakdown of Base Remaining Works (Plan & EFY), Forecasted Price Adjustment, and Total Estimated Outlay to Completion.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
              {/* Toggle Accomplished EFYs from Financial Data */}
              <button
                onClick={() => setShowAccomplishedEfys(!showAccomplishedEfys)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition flex items-center gap-1.5 border cursor-pointer ${
                  showAccomplishedEfys
                    ? 'bg-teal-600 text-white border-teal-500 shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title="Include accomplished historical EFYs budget used and contractor net payments from Financial Data page"
              >
                <Layers className="w-3 h-3" />
                <span>{showAccomplishedEfys ? 'Accomplished EFYs: On' : 'Show Accomplished EFYs'}</span>
              </button>

              {/* Unit Toggle */}
              <div className="flex items-center bg-white dark:bg-slate-800 rounded-lg p-0.5 border border-slate-200 dark:border-slate-700 text-[10px] font-bold">
                <button
                  onClick={() => setChartUnit('millions')}
                  className={`px-2 py-0.5 rounded transition cursor-pointer ${
                    chartUnit === 'millions' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Millions (M ETB)
                </button>
                <button
                  onClick={() => setChartUnit('full')}
                  className={`px-2 py-0.5 rounded transition cursor-pointer ${
                    chartUnit === 'full' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Full (ETB)
                </button>
              </div>

              {/* Chart Style Toggle */}
              <div className="flex items-center bg-white dark:bg-slate-800 rounded-lg p-0.5 border border-slate-200 dark:border-slate-700 text-[10px] font-bold">
                <button
                  onClick={() => setChartType('line')}
                  className={`px-2 py-0.5 rounded transition cursor-pointer ${
                    chartType === 'line' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Multi-Line
                </button>
                <button
                  onClick={() => setChartType('area')}
                  className={`px-2 py-0.5 rounded transition cursor-pointer ${
                    chartType === 'area' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Stacked Area
                </button>
              </div>
            </div>
          </div>

          {showAccomplishedEfys && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/25 border border-teal-200/80 dark:border-teal-800/50 text-[11px] font-mono">
              <div className="flex items-center justify-between sm:block">
                <span className="text-[9.5px] font-sans font-bold uppercase text-teal-700 dark:text-teal-300 block">
                  Accomplished EFYs Budget Used
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {formatBr(accomplishedEfyData.totals.accomplishedBudgetUsed)}
                </span>
              </div>
              <div className="flex items-center justify-between sm:block">
                <span className="text-[9.5px] font-sans font-bold uppercase text-sky-700 dark:text-sky-300 block">
                  Contractor Net Certified (IPCs)
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {formatBr(accomplishedEfyData.totals.contractorNetCertified)}
                </span>
              </div>
              <div className="flex items-center justify-between sm:block">
                <span className="text-[9.5px] font-sans font-bold uppercase text-cyan-700 dark:text-cyan-300 block">
                  Contractor Net Paid (Disbursed)
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {formatBr(accomplishedEfyData.totals.contractorNetPaid)}
                </span>
              </div>
            </div>
          )}

          <div className="h-72 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'line' ? (
                <LineChart data={chartData} margin={{ top: 10, right: 30, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.6} />
                  <XAxis
                    dataKey="periodLabel"
                    stroke="#94a3b8"
                    tick={{ fill: '#64748b', fontSize: 11 }}
                  />
                  <YAxis
                    yAxisId="left"
                    stroke="#94a3b8"
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    tickFormatter={(val) => chartUnit === 'millions' ? `${val.toFixed(1)}M` : `${(val / 1e6).toFixed(0)}M`}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    stroke="#a855f7"
                    tick={{ fill: '#a855f7', fontSize: 10 }}
                    tickFormatter={(val) => chartUnit === 'millions' ? `${val.toFixed(1)}M` : `${(val / 1e6).toFixed(0)}M`}
                  />
                  <RechartsTooltip content={<CustomForecastTooltip formatBr={formatBr} />} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  {showAccomplishedEfys && (
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey={chartUnit === 'millions' ? 'accomplishedBudgetUsedM' : 'accomplishedBudgetUsed'}
                      name="Accomplished Budget Used (Financial Data)"
                      stroke="#14b8a6"
                      strokeWidth={2.5}
                      connectNulls={false}
                      dot={{ r: 4, fill: '#14b8a6', strokeWidth: 1.5, stroke: '#ffffff' }}
                      activeDot={{ r: 6 }}
                    />
                  )}
                  {showAccomplishedEfys && (
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey={chartUnit === 'millions' ? 'contractorNetCertifiedM' : 'contractorNetCertified'}
                      name="Contractor Net Certified (IPCs)"
                      stroke="#0ea5e9"
                      strokeWidth={2}
                      strokeDasharray="5 3"
                      connectNulls={false}
                      dot={{ r: 3.5, fill: '#0ea5e9', strokeWidth: 1.5, stroke: '#ffffff' }}
                      activeDot={{ r: 5 }}
                    />
                  )}
                  {showAccomplishedEfys && (
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey={chartUnit === 'millions' ? 'contractorNetPaidM' : 'contractorNetPaid'}
                      name="Contractor Net Paid"
                      stroke="#06b6d4"
                      strokeWidth={2}
                      strokeDasharray="2 3"
                      connectNulls={false}
                      dot={{ r: 3, fill: '#06b6d4' }}
                    />
                  )}
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey={chartUnit === 'millions' ? 'baseCostM' : 'baseCost'}
                    name="Remaining Base Work (Plan)"
                    stroke="#6366f1"
                    strokeWidth={2.5}
                    connectNulls={false}
                    dot={{ r: 4, fill: '#6366f1', strokeWidth: 1.5, stroke: '#ffffff' }}
                    activeDot={{ r: 6 }}
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey={chartUnit === 'millions' ? 'paAdderM' : 'paAdder'}
                    name="Forecasted Price Adjustment"
                    stroke="#f43f5e"
                    strokeWidth={2.5}
                    strokeDasharray="4 4"
                    connectNulls={false}
                    dot={{ r: 4, fill: '#f43f5e', strokeWidth: 1.5, stroke: '#ffffff' }}
                    activeDot={{ r: 6 }}
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey={chartUnit === 'millions' ? 'escalatedCostM' : 'escalatedCost'}
                    name="Annual Estimated Outlay (incl. PA)"
                    stroke="#10b981"
                    strokeWidth={3.5}
                    connectNulls={false}
                    dot={{ r: 5, fill: '#10b981', strokeWidth: 2, stroke: '#ffffff' }}
                    activeDot={{ r: 7 }}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey={
                      showAccomplishedEfys
                        ? chartUnit === 'millions'
                          ? 'cumulativeTrajectoryM'
                          : 'cumulativeTrajectory'
                        : chartUnit === 'millions'
                        ? 'cumulativeEscalatedM'
                        : 'cumulativeEscalated'
                    }
                    name={showAccomplishedEfys ? 'Cumulative Project Trajectory (Right Axis)' : 'Cumulative Remaining (Right Axis)'}
                    stroke="#a855f7"
                    strokeWidth={2}
                    strokeDasharray="2 2"
                    dot={{ r: 3, fill: '#a855f7' }}
                  />
                </LineChart>
              ) : (
                <ComposedChart data={chartData} margin={{ top: 10, right: 30, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.6} />
                  <XAxis
                    dataKey="periodLabel"
                    stroke="#94a3b8"
                    tick={{ fill: '#64748b', fontSize: 11 }}
                  />
                  <YAxis
                    stroke="#94a3b8"
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    tickFormatter={(val) => chartUnit === 'millions' ? `${val.toFixed(1)}M` : `${(val / 1e6).toFixed(0)}M`}
                  />
                  <RechartsTooltip content={<CustomForecastTooltip formatBr={formatBr} />} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  {showAccomplishedEfys && (
                    <Area
                      type="monotone"
                      dataKey={chartUnit === 'millions' ? 'accomplishedBudgetUsedM' : 'accomplishedBudgetUsed'}
                      name="Accomplished Budget Used (Financial Data)"
                      fill="#14b8a6"
                      stroke="#0d9488"
                      fillOpacity={0.28}
                      stackId="accomplished"
                    />
                  )}
                  {showAccomplishedEfys && (
                    <Line
                      type="monotone"
                      dataKey={chartUnit === 'millions' ? 'contractorNetPaidM' : 'contractorNetPaid'}
                      name="Contractor Net Paid"
                      stroke="#0ea5e9"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#0ea5e9' }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey={chartUnit === 'millions' ? 'baseCostM' : 'baseCost'}
                    name="Remaining Base Work (Plan)"
                    fill="#6366f1"
                    stroke="#4f46e5"
                    fillOpacity={0.3}
                    stackId="1"
                  />
                  <Area
                    type="monotone"
                    dataKey={chartUnit === 'millions' ? 'paAdderM' : 'paAdder'}
                    name="Forecasted Price Adjustment"
                    fill="#f43f5e"
                    stroke="#e11d48"
                    fillOpacity={0.3}
                    stackId="1"
                  />
                  <Line
                    type="monotone"
                    dataKey={chartUnit === 'millions' ? 'escalatedCostM' : 'escalatedCost'}
                    name="Annual Estimated Outlay (incl. PA)"
                    stroke="#10b981"
                    strokeWidth={3}
                    dot={{ r: 4, fill: '#10b981' }}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Expandable BOQ Division Work Quantities Breakdown Panel */}
      {showDivisionBreakdown && (
        <div className="p-4 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-3 animate-fadeIn">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/60 pb-2.5">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h4 className="text-xs font-black uppercase text-slate-900 dark:text-white tracking-wide">
                Division Work Quantities &amp; Remaining Balance (Series 1000 - 11000)
              </h4>
            </div>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              BOQ unexecuted balance: <strong className="text-amber-600 dark:text-amber-400">{formatBr(boqRemainingBalance)}</strong> (Forecast uses Monthly Cum. 100% &minus; Actual = {formatBr(remainingBalance)})
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700/60">
            <table className="w-full text-xs text-left bg-white dark:bg-slate-800">
              <thead className="bg-slate-100/70 dark:bg-slate-900/70 text-[10px] uppercase font-mono font-bold text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-3.5 py-3">Series Code</th>
                  <th className="px-3.5 py-3">Division Work Description</th>
                  <th className="px-3.5 py-3 text-right">Contract Amount (ETB)</th>
                  <th className="px-3.5 py-3 text-right">Executed To Date (ETB)</th>
                  <th className="px-3.5 py-3 text-center">Progress (%)</th>
                  <th className="px-3.5 py-3 text-right">Remaining Unexecuted (ETB)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60 font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                {seriesList.map((s, sIdx) => {
                  const rem = Math.max(0, (s.contractAmt || 0) - (s.execAmt || 0));
                  const prog = s.progress || (s.contractAmt > 0 ? (s.execAmt / s.contractAmt) * 100 : 0);
                  const isFullyDone = prog >= 99.9;

                  return (
                    <tr key={`series-breakdown-${s.code || 'series'}-${sIdx}`} className="hover:bg-slate-50 dark:hover:bg-slate-700/40 transition">
                      <td className="px-3.5 py-2.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">{s.code}</td>
                      <td className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-white">{s.desc}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono whitespace-nowrap text-slate-600 dark:text-slate-300">{formatBr(s.contractAmt)}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono whitespace-nowrap text-emerald-600 dark:text-emerald-400 font-semibold">{formatBr(s.execAmt)}</td>
                      <td className="px-3.5 py-2.5 text-center font-mono font-bold">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] ${
                            isFullyDone
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/40'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/40'
                          }`}
                        >
                          {prog.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono whitespace-nowrap font-bold text-amber-600 dark:text-amber-400">
                        {formatBr(rem)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-100 dark:bg-slate-900/70 font-bold text-xs border-t-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white tabular-nums">
                <tr>
                  <td className="px-3.5 py-3 uppercase" colSpan={2}>Total BOQ Division Quantities</td>
                  <td className="px-3.5 py-3 text-right font-mono whitespace-nowrap">{formatBr(totalSeriesContract)}</td>
                  <td className="px-3.5 py-3 text-right font-mono whitespace-nowrap text-emerald-600 dark:text-emerald-400">{formatBr(totalSeriesExec)}</td>
                  <td className="px-3.5 py-3 text-center font-mono text-indigo-600 dark:text-indigo-400">{boqExecutedPct.toFixed(1)}%</td>
                  <td className="px-3.5 py-3 text-right font-mono whitespace-nowrap text-amber-600 dark:text-amber-400 font-black">{formatBr(boqRemainingBalance)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Collapsible Interactive Sensitivity & Scenario Parameters Toolbar */}
      {showSensitivity && (
        <div className="bg-slate-50 dark:bg-slate-900/50 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span className="text-xs font-bold uppercase text-slate-900 dark:text-white tracking-wide">
                Price Adjustment Sensitivity Scenarios
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setHasCustomPn(false);
                  setHasCustomIncrement(false);
                  setBasePaFactor(Number(financialPa.empiricalPn.toFixed(4)));
                  setAnnualInflation(Number(financialPa.empiricalAnnualIncrement.toFixed(4)));
                }}
                className="px-2.5 py-1.5 rounded-lg text-[10px] font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 transition cursor-pointer"
              >
                Empirical ({(financialPa.empiricalAnnualIncrement * 100).toFixed(2)}%)
              </button>
              {[
                { label: 'Low (3%)', val: 0.03 },
                { label: 'Moderate (5%)', val: 0.05 },
                { label: 'High (8%)', val: 0.08 },
                { label: 'Stress (12%)', val: 0.12 }
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setHasCustomIncrement(true);
                    setAnnualInflation(preset.val);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                    Math.abs(annualInflation - preset.val) < 0.001
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-3 border-t border-slate-200 dark:border-slate-700/60">
            <div className="flex items-center justify-between gap-3 bg-white dark:bg-slate-800/80 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="min-w-0">
                <span className="text-[10px] text-indigo-700 dark:text-indigo-300 uppercase font-bold block">Base Factor (P0)</span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate block">From Financial Data IPCs</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="number"
                  min="1.0"
                  max="2.0"
                  step="0.005"
                  value={basePaFactor}
                  onChange={(e) => {
                    setHasCustomPn(true);
                    setBasePaFactor(Math.max(1.0, parseFloat(e.target.value) || 1.0));
                  }}
                  className="w-20 h-8 bg-slate-50 dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 text-center font-mono font-bold text-xs px-2 rounded-lg border border-slate-300 dark:border-indigo-600 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setHasCustomPn(false);
                    setBasePaFactor(Number(financialPa.empiricalPn.toFixed(4)));
                  }}
                  className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer transition"
                  title="Reset P0 to Financial Data value"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 bg-white dark:bg-slate-800/80 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="min-w-0">
                <span className="text-[10px] text-indigo-700 dark:text-indigo-300 uppercase font-bold block">Annual PA Increment (r)</span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate block" title={financialPa.methodologySummary}>
                  {financialPa.methodologySummary}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="number"
                  min="0"
                  max="0.35"
                  step="0.0025"
                  value={annualInflation}
                  onChange={(e) => {
                    setHasCustomIncrement(true);
                    setAnnualInflation(Math.max(0, parseFloat(e.target.value) || 0));
                  }}
                  className="w-20 h-8 bg-slate-50 dark:bg-slate-900 text-amber-600 dark:text-amber-400 text-center font-mono font-bold text-xs px-2 rounded-lg border border-slate-300 dark:border-indigo-600 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setHasCustomIncrement(false);
                    setAnnualInflation(Number(financialPa.empiricalAnnualIncrement.toFixed(4)));
                  }}
                  className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer transition"
                  title="Reset r to Financial Data increment"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Responsive Card Grid (< md) */}
      <div className="md:hidden space-y-3">
        {futureProjections.map((row, rIdx) => {
          const isCurrent = row.isCurrent;
          const isFinish = row.isFinish;
          const stageText = isCurrent ? 'Current' : isFinish ? 'Completion' : 'Upcoming';
          const stageClass = isCurrent
            ? 'text-amber-700 dark:text-amber-300'
            : isFinish
            ? 'text-emerald-700 dark:text-emerald-300'
            : 'text-slate-500 dark:text-slate-400';

          return (
            <div
              key={`rem-efy-card-${row.efyYear}-${rIdx}`}
              className={`p-4 rounded-xl border space-y-3 ${
                isCurrent
                  ? 'bg-amber-50/40 dark:bg-amber-950/15 border-amber-200 dark:border-amber-800/50'
                  : isFinish
                  ? 'bg-emerald-50/35 dark:bg-emerald-950/10 border-emerald-200 dark:border-emerald-800/50'
                  : 'bg-slate-50/60 dark:bg-slate-900/40 border-slate-200 dark:border-slate-700/60'
              }`}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200/70 dark:border-slate-700/50 pb-2.5">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-slate-900 dark:text-white">
                      {calendarView === 'EFY' ? row.efy : row.periodLabel}
                    </span>
                    <span className={`text-[10px] font-bold ${stageClass}`}>· {stageText}</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    {calendarView === 'EFY' ? row.periodLabel : row.efy}
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-xs font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                    {row.remainingPlanPct.toFixed(1)}% share
                  </span>
                  <div className="w-20 bg-slate-200 dark:bg-slate-700 rounded-full h-1.5 mt-1 ml-auto overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${Math.min(100, Math.max(0, row.weightSharePct))}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      className={`h-full rounded-full ${isCurrent ? 'bg-amber-500' : isFinish ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[11px] tabular-nums">
                <div>
                  <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block">Base Cost</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{formatBr(row.baseCost)}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block">
                    Forecasted PA (Pn {row.pnFactor.toFixed(3)})
                  </span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">+{formatBr(row.paAdder)}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block">Est. Outlay (incl. PA)</span>
                  <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-xs">{formatBr(row.escalatedCost)}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block">
                    Variance ({row.budgetVarianceType === 'gap' ? 'Gap' : row.budgetVarianceType === 'surplus' ? 'Surplus' : 'On Plan'})
                  </span>
                  <span
                    className={`font-mono font-bold ${
                      row.budgetVarianceType === 'gap'
                        ? 'text-rose-600 dark:text-rose-400'
                        : row.budgetVarianceType === 'surplus'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {formatBr(row.budgetVarianceAbs)}
                  </span>
                </div>

                {tableViewMode === 'detailed' && (
                  <>
                    <div>
                      <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block">Cumulative Outlay</span>
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{formatBr(row.cumulativeEscalated)}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block">Remaining Balance</span>
                      <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">{formatBr(row.balanceRemaining)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}

        {/* Mobile Totals Summary Card */}
        <div className="p-4 rounded-xl border-2 border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/30 space-y-2.5 tabular-nums">
          <div className="flex items-center justify-between border-b border-indigo-200/70 dark:border-indigo-800/50 pb-2">
            <span className="text-xs font-black uppercase text-indigo-900 dark:text-indigo-200">
              Total ({firstForecastEfy}–{lastForecastEfy})
            </span>
            <span className="font-mono font-black text-amber-700 dark:text-amber-400 text-xs">
              {totalRemainingPlanPct.toFixed(1)}% Remaining
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-[11px]">
            <div>
              <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block">Total Base</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">{formatBr(totalBaseForecast)}</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block">Total PA Adder</span>
              <span className="font-mono font-bold text-rose-600 dark:text-rose-400">+{formatBr(totalFuturePaAdder)}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block">Total Est. Outlay</span>
              <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">{formatBr(totalProjectedEscalated)}</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block">
                {netPortfolioVarianceType === 'gap' ? 'Net Gap' : netPortfolioVarianceType === 'surplus' ? 'Net Surplus' : 'On Plan'}
              </span>
              <span
                className={`font-mono font-bold ${
                  netPortfolioVarianceType === 'gap'
                    ? 'text-rose-600 dark:text-rose-400'
                    : netPortfolioVarianceType === 'surplus'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {formatBr(netPortfolioVarianceAbs)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tablet & Desktop Table View (md+) with Enhanced Cell Padding & Grid Alignment */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800 shadow-xs">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="bg-slate-50 dark:bg-slate-900/80 text-[10px] uppercase font-mono font-bold text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className={tableViewMode === 'detailed' ? 'px-3 xl:px-3.5 py-3' : 'px-3.5 lg:px-4 py-3.5'}>
                <HeaderTooltip
                  title={`Period (${calendarView})`}
                  tooltipTitle="Ethiopian Fiscal Year Horizon"
                  formula="EFY N = Jul (N+7) to Jun (N+8)"
                  explanation={`Starts from Current EFY ${currentEfy} through completion EFY for remaining works only.`}
                  align="left"
                />
              </th>

              {tableViewMode === 'detailed' && (
                <th className="px-2.5 xl:px-3.5 py-3 text-center">
                  <HeaderTooltip
                    title="Stage / Basis"
                    tooltipTitle="Remaining Works Schedule Basis"
                    explanation="Allocates unexecuted BOQ work across EFYs from the Monthly Cumulative Plan."
                    align="center"
                  />
                </th>
              )}

              <th className={tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3 text-center' : 'px-3.5 lg:px-4 py-3.5 text-center'}>
                <HeaderTooltip
                  title="Share (%)"
                  tooltipTitle="Remaining Plan Percentage per EFY"
                  formula={`Total = 100% − Actual (${actualRefMonthLabel})`}
                  explanation={`Allocates the ${remainingPct.toFixed(1)}% remaining works across active and upcoming fiscal years.`}
                  align="center"
                />
              </th>

              <th className={tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3 text-right' : 'px-3.5 lg:px-4 py-3.5 text-right'}>
                <HeaderTooltip
                  title="Base Cost"
                  tooltipTitle="Base Remaining Planned Allocation"
                  formula="Base = Contract × Remaining Share (%)"
                  explanation="Contract base portion allocated to this fiscal period before Price Adjustment."
                  align="right"
                />
              </th>

              {tableViewMode === 'detailed' && (
                <th className="px-2.5 xl:px-3.5 py-3 text-center">
                  <HeaderTooltip
                    title="Factor (Pn)"
                    tooltipTitle="FIDIC Sub-Clause 13.8 Escalation Factor"
                    formula="Pn = P0 × (1 + r)^t"
                    explanation="Compounded escalation multiplier from Financial Data baseline P0."
                    align="center"
                  />
                </th>
              )}

              <th className={tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3 text-right' : 'px-3.5 lg:px-4 py-3.5 text-right'}>
                <HeaderTooltip
                  title="Forecast PA"
                  tooltipTitle="Projected Price Adjustment"
                  formula="PA = Base × (Pn − 1.0)"
                  explanation="Estimated Price Adjustment adder for this fiscal year."
                  align="right"
                />
              </th>

              <th className={tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3 text-right' : 'px-3.5 lg:px-4 py-3.5 text-right'}>
                <HeaderTooltip
                  title="Est. Outlay"
                  tooltipTitle="Total EFY Commitment (incl. PA)"
                  formula="Outlay = Base + PA"
                  explanation="Total projected disbursement for remaining works in this fiscal period."
                  align="right"
                />
              </th>

              <th className={tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3 text-right' : 'px-3.5 lg:px-4 py-3.5 text-right'}>
                <HeaderTooltip
                  title="Variance"
                  tooltipTitle="Plan vs Projected Outlay Variance"
                  formula="Variance = |Outlay − Plan Base|"
                  explanation="Funding gap or surplus relative to the baseline plan."
                  align="right"
                />
              </th>

              {tableViewMode === 'detailed' && (
                <>
                  <th className="px-2.5 xl:px-3.5 py-3 text-right">
                    <HeaderTooltip
                      title="Cumulative"
                      tooltipTitle="Progressive Remaining Cash Flow"
                      formula="Cumulative(t) = Σ Outlay(current..t)"
                      explanation="Running cumulative cash requirement through completion."
                      align="right"
                    />
                  </th>
                  <th className="px-2.5 xl:px-3.5 py-3 text-right">
                    <HeaderTooltip
                      title="Rem. Balance"
                      tooltipTitle="Post-EFY Unexecuted Contract Balance"
                      formula="Balance(t) = Balance(t-1) − Base(t)"
                      explanation="Remaining unexecuted contract balance tapering to Br. 0.00."
                      align="right"
                    />
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60 font-medium text-slate-700 dark:text-slate-200 tabular-nums">
            {futureProjections.map((row, rIdx) => {
              const isCurrent = row.isCurrent;
              const isFinish = row.isFinish;
              const stageText = isCurrent ? 'Current' : isFinish ? 'Completion' : 'Upcoming';
              const stageClass = isCurrent
                ? 'text-amber-700 dark:text-amber-300'
                : isFinish
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-slate-500 dark:text-slate-400';

              const rowClass = isCurrent
                ? 'bg-amber-50/50 dark:bg-amber-950/15 font-semibold text-slate-900 dark:text-slate-100'
                : isFinish
                ? 'bg-emerald-50/40 dark:bg-emerald-950/10 font-semibold text-slate-900 dark:text-slate-100'
                : 'hover:bg-slate-50/80 dark:hover:bg-slate-700/30 transition text-slate-800 dark:text-slate-200';

              const cellPad = tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3' : 'px-3.5 lg:px-4 py-3.5';

              return (
                <tr key={`rem-efy-${row.efyYear}-${rIdx}`} className={rowClass}>
                  <td className={`${tableViewMode === 'detailed' ? 'px-3 xl:px-3.5 py-3' : 'px-3.5 lg:px-4 py-3.5'} align-middle whitespace-nowrap`}>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {calendarView === 'EFY' ? row.efy : row.periodLabel}
                      </span>
                      <span className={`text-[10px] font-semibold ${stageClass}`}>
                        · {stageText}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono block mt-0.5">
                      {calendarView === 'EFY' ? row.periodLabel : row.efy}
                    </span>
                  </td>

                  {tableViewMode === 'detailed' && (
                    <td className={`${cellPad} align-middle text-center text-[10.5px] text-slate-500 dark:text-slate-400 whitespace-nowrap`}>
                      {row.basisType === 'plan' ? 'Monthly Plan' : `${row.activeMonthsInEfy}m Horizon`}
                    </td>
                  )}

                  <td className={`${cellPad} align-middle text-center font-mono whitespace-nowrap`}>
                    <span className="text-amber-700 dark:text-amber-400 font-bold text-xs">
                      {row.remainingPlanPct.toFixed(1)}%
                    </span>
                    <div className="w-16 lg:w-20 bg-slate-200 dark:bg-slate-700 rounded-full h-1 mx-auto mt-1.5 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        whileInView={{ width: `${Math.min(100, Math.max(0, row.weightSharePct))}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                        className={`h-full rounded-full ${isCurrent ? 'bg-amber-500' : isFinish ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                      />
                    </div>
                  </td>

                  <td className={`${cellPad} align-middle text-right font-mono whitespace-nowrap text-slate-700 dark:text-slate-300`}>
                    {formatBr(row.baseCost)}
                  </td>

                  {tableViewMode === 'detailed' && (
                    <td className={`${cellPad} align-middle text-center font-mono whitespace-nowrap text-slate-700 dark:text-slate-200`}>
                      <span>{row.pnFactor.toFixed(4)}</span>
                      <span className="text-[9.5px] text-slate-400 block font-sans mt-0.5">{row.paSourceTag}</span>
                    </td>
                  )}

                  <td className={`${cellPad} align-middle text-right font-mono whitespace-nowrap font-semibold text-rose-600 dark:text-rose-400`}>
                    +{formatBr(row.paAdder)}
                    {tableViewMode === 'summary' && (
                      <span className="text-[10px] font-normal text-slate-400 block mt-0.5">
                        Pn {row.pnFactor.toFixed(3)}
                      </span>
                    )}
                  </td>

                  <td className={`${cellPad} align-middle text-right font-mono whitespace-nowrap font-black text-emerald-600 dark:text-emerald-400 text-xs lg:text-sm`}>
                    {formatBr(row.escalatedCost)}
                  </td>

                  <td className={`${cellPad} align-middle text-right font-mono whitespace-nowrap`}>
                    <span
                      className={`font-bold ${
                        row.budgetVarianceType === 'gap'
                          ? 'text-rose-600 dark:text-rose-400'
                          : row.budgetVarianceType === 'surplus'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatBr(row.budgetVarianceAbs)}
                    </span>
                    <span className="text-[10px] font-sans block text-slate-500 dark:text-slate-400 mt-0.5">
                      {row.budgetVarianceType === 'gap' ? 'Funding Gap' : row.budgetVarianceType === 'surplus' ? 'Surplus' : 'On Plan'}
                    </span>
                  </td>

                  {tableViewMode === 'detailed' && (
                    <>
                      <td className={`${cellPad} align-middle text-right font-mono whitespace-nowrap font-bold text-indigo-600 dark:text-indigo-400`}>
                        {formatBr(row.cumulativeEscalated)}
                      </td>
                      <td className={`${cellPad} align-middle text-right font-mono whitespace-nowrap text-slate-500 dark:text-slate-400`}>
                        {formatBr(row.balanceRemaining)}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>

          <tfoot className="bg-indigo-50/70 dark:bg-indigo-950/30 font-black text-xs border-t-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white tabular-nums">
            <tr>
              <td
                className={`${tableViewMode === 'detailed' ? 'px-3 xl:px-3.5 py-3' : 'px-3.5 lg:px-4 py-3.5'} align-middle uppercase text-indigo-900 dark:text-indigo-200 whitespace-nowrap`}
                colSpan={tableViewMode === 'detailed' ? 2 : 1}
              >
                Total ({firstForecastEfy}–{lastForecastEfy})
              </td>
              <td className={`${tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3' : 'px-3.5 lg:px-4 py-3.5'} align-middle text-center font-mono whitespace-nowrap text-amber-700 dark:text-amber-400`}>
                {totalRemainingPlanPct.toFixed(1)}%
              </td>
              <td className={`${tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3' : 'px-3.5 lg:px-4 py-3.5'} align-middle text-right font-mono whitespace-nowrap text-slate-800 dark:text-slate-100`}>
                {formatBr(totalBaseForecast)}
              </td>
              {tableViewMode === 'detailed' && (
                <td className="px-2.5 xl:px-3.5 py-3 align-middle text-center font-mono whitespace-nowrap text-indigo-700 dark:text-indigo-300">
                  Avg {avgFuturePn.toFixed(4)}
                </td>
              )}
              <td className={`${tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3' : 'px-3.5 lg:px-4 py-3.5'} align-middle text-right font-mono whitespace-nowrap text-rose-600 dark:text-rose-400`}>
                +{formatBr(totalFuturePaAdder)}
              </td>
              <td className={`${tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3' : 'px-3.5 lg:px-4 py-3.5'} align-middle text-right font-mono whitespace-nowrap text-emerald-600 dark:text-emerald-400 text-xs lg:text-sm`}>
                {formatBr(totalProjectedEscalated)}
              </td>
              <td className={`${tableViewMode === 'detailed' ? 'px-2.5 xl:px-3.5 py-3' : 'px-3.5 lg:px-4 py-3.5'} align-middle text-right font-mono whitespace-nowrap`}>
                <span
                  className={
                    netPortfolioVarianceType === 'gap'
                      ? 'text-rose-600 dark:text-rose-400'
                      : netPortfolioVarianceType === 'surplus'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-300'
                  }
                >
                  {formatBr(netPortfolioVarianceAbs)}
                </span>
                <span className="text-[10px] font-sans font-semibold text-slate-500 dark:text-slate-400 block mt-0.5">
                  {netPortfolioVarianceType === 'gap' ? 'Net Gap' : netPortfolioVarianceType === 'surplus' ? 'Net Surplus' : 'On Plan'}
                </span>
              </td>
              {tableViewMode === 'detailed' && (
                <>
                  <td className="px-2.5 xl:px-3.5 py-3 align-middle text-right font-mono whitespace-nowrap text-indigo-600 dark:text-indigo-400 text-xs lg:text-sm">
                    {formatBr(totalProjectedEscalated)}
                  </td>
                  <td className="px-2.5 xl:px-3.5 py-3 align-middle text-right font-mono whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                    Br. 0.00
                  </td>
                </>
              )}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Compact Single-Line Governance & Methodology Footnote */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 text-[11px] text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-2">
          <Scale className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span>
            <strong>PPA 20% Cap:</strong> Lifetime PA {formatBr(totalLifetimePa)} ({ppaThresholdRatio.toFixed(1)}% of contract) ·{' '}
            <strong className={isPpaCompliant ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
              {isPpaCompliant ? 'Compliant' : 'Exceeds 20% Cap'}
            </strong>
          </span>
        </div>
        <div className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
          Pn = P0 &times; (1 + r)^t · P0={basePaFactor.toFixed(4)} · r={(annualInflation * 100).toFixed(2)}%
        </div>
      </div>
    </div>
  );
}
