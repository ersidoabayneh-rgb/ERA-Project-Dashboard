import React, { useState, useEffect, useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Coins,
  Gauge,
  Info,
  Minus,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EvmMetrics } from '../lib/evmCalculations';
import { EvmProfessionalEvaluation, TimeScenarioNumber } from '../lib/evmEvaluation';

interface TimeForecastPanelProps {
  evm: EvmMetrics;
  evaluation: EvmProfessionalEvaluation;
}

const DAYS_PER_MONTH = 30.4375;

function formatWholeBr(value: number): string {
  if (!Number.isFinite(value)) return 'Br. 0';
  const sign = value < 0 ? '-' : '';
  const absRounded = Math.round(Math.abs(value));
  return `${sign}Br. ${absRounded.toLocaleString('en-US', {
    maximumFractionDigits: 0,
  })}`;
}

function fmtMo(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${val.toFixed(1)} mo`;
}

function fmtIdx(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return val.toFixed(3);
}

function addDaysFromFinishLabel(origFinishLabel: string | null, deltaDays: number): string | null {
  if (!origFinishLabel) return null;
  const parsed = Date.parse(origFinishLabel);
  if (Number.isNaN(parsed)) return null;
  const target = new Date(parsed + Math.round(deltaDays) * 86_400_000);
  return target.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function tonePillClass(tone: 'good' | 'watch' | 'risk' | 'critical'): string {
  if (tone === 'good')
    return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800';
  if (tone === 'watch')
    return 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800';
  return 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800';
}

export default function TimeForecastPanel({ evm, evaluation }: TimeForecastPanelProps) {
  const { es } = evaluation;
  const tf = es.timeForecast;
  const { original, revised, productionRate, paceAnalysis } = tf;

  const [selectedScenario, setSelectedScenario] = useState<TimeScenarioNumber>(tf.activeScenario);
  const [chartMode, setChartMode] = useState<'monthly' | 'cumulative'>('monthly');

  const defaultTestPace = Number(
    (
      productionRate.recentAvgEvPctPerMonth ??
      paceAnalysis.requiredPctPerMonth ??
      paceAnalysis.lifetimeAvgPctPerMonth ??
      2.5
    ).toFixed(2)
  );
  const [testMonthlyPct, setTestMonthlyPct] = useState<number>(Math.max(0.2, defaultTestPace));

  useEffect(() => {
    setSelectedScenario(tf.activeScenario);
  }, [tf.activeScenario]);

  useEffect(() => {
    setTestMonthlyPct(Math.max(0.2, defaultTestPace));
  }, [defaultTestPace]);

  const activeBase = tf.hasApprovedEot ? revised : original;
  const contractDurationMo = tf.hasApprovedEot ? revised.pdMonths : original.pdMonths;

  const varianceVsContract =
    tf.recommendedEacMonths !== null && contractDurationMo > 0
      ? tf.recommendedEacMonths - contractDurationMo
      : null;

  const finishFromTotalMo = (totalMo: number | null | undefined): string | null => {
    if (totalMo === null || totalMo === undefined || !Number.isFinite(totalMo)) return null;
    if (!es.originalFinishDate || original.pdMonths <= 0) return null;
    return addDaysFromFinishLabel(
      es.originalFinishDate,
      (totalMo - original.pdMonths) * DAYS_PER_MONTH
    );
  };

  // Interactive "What-If" calculation
  const safeTestPct = Math.max(0.05, testMonthlyPct);
  const testEtbPerMonth = evm.BAC * (safeTestPct / 100);
  const impliedMonthlyCashBurn =
    evm.CPI > 0.05 ? testEtbPerMonth / Math.min(1.0, evm.CPI) : testEtbPerMonth;
  const testRemainingMonths =
    productionRate.remainingWorkPct <= 0.05
      ? 0
      : productionRate.remainingWorkPct / safeTestPct;
  const testTotalMonths = es.atMonths + testRemainingMonths;
  const testFinishDate = finishFromTotalMo(testTotalMonths);

  // Timeline bar scaling
  const maxTimelineMo = Math.max(
    contractDurationMo,
    es.atMonths,
    tf.recommendedEacMonths ?? 0,
    1
  );
  const pctOfBar = (m: number) => `${Math.min(100, Math.max(0, (m / maxTimelineMo) * 100))}%`;

  const trendBadge =
    paceAnalysis.paceTrend === 'accelerating'
      ? { label: 'Speeding Up', cls: 'text-emerald-700 dark:text-emerald-400', Icon: TrendingUp }
      : paceAnalysis.paceTrend === 'steady'
      ? { label: 'Steady Pace', cls: 'text-blue-700 dark:text-blue-400', Icon: Minus }
      : paceAnalysis.paceTrend === 'slowing'
      ? { label: 'Slowing Down', cls: 'text-amber-700 dark:text-amber-400', Icon: TrendingDown }
      : paceAnalysis.paceTrend === 'stalled'
      ? { label: 'Stalled (0% Recent)', cls: 'text-rose-700 dark:text-rose-400', Icon: AlertTriangle }
      : { label: 'Limited History', cls: 'text-slate-500 dark:text-slate-400', Icon: Info };

  // Critical Analysis Tones
  const timeElapsedPct =
    paceAnalysis.timeElapsedPct !== null
      ? paceAnalysis.timeElapsedPct
      : contractDurationMo > 0
      ? (es.atMonths / contractDurationMo) * 100
      : 0;
  const situationTone: 'good' | 'watch' | 'risk' | 'critical' =
    tf.activeScenario === 4 || evm.isBudgetThresholdExceeded
      ? 'critical'
      : tf.activeScenario === 3 || paceAnalysis.reportingLagMonths >= 2 || evm.isOriginalBudgetExhausted
      ? 'risk'
      : tf.hasApprovedEot || paceAnalysis.reportingLagMonths >= 1
      ? 'watch'
      : 'good';

  const progressTone: 'good' | 'watch' | 'risk' | 'critical' =
    (activeBase.spit ?? evm.SPI) >= 0.98
      ? 'good'
      : (activeBase.spit ?? evm.SPI) >= 0.9
      ? 'watch'
      : (activeBase.spit ?? evm.SPI) >= 0.8
      ? 'risk'
      : 'critical';

  const remainingTone: 'good' | 'watch' | 'risk' | 'critical' =
    productionRate.remainingWorkPct <= 0.5
      ? 'good'
      : paceAnalysis.requiredPctPerMonth === null || (paceAnalysis.paceMultiple ?? 0) > 1.8
      ? 'critical'
      : (paceAnalysis.paceMultiple ?? 0) > 1.25 || evm.remainingFundsBac < evm.remainingWork
      ? 'risk'
      : (paceAnalysis.paceMultiple ?? 0) > 1.05
      ? 'watch'
      : 'good';

  const trendTone: 'good' | 'watch' | 'risk' | 'critical' =
    paceAnalysis.paceTrend === 'accelerating'
      ? 'good'
      : paceAnalysis.paceTrend === 'steady'
      ? 'watch'
      : paceAnalysis.paceTrend === 'slowing'
      ? 'risk'
      : paceAnalysis.paceTrend === 'stalled'
      ? 'critical'
      : 'watch';

  // Cost & AC diagnostic narrative tied directly to time completion
  const costTimeImpactNote = (() => {
    if (evm.isBudgetThresholdExceeded) {
      return `Actual Cost (${formatWholeBr(evm.AC)}) has breached the 120% governance ceiling (${formatWholeBr(evm.budgetThreshold)}). Funding constraints will stall completion unless supplementary budget is approved.`;
    }
    if (evm.isOriginalBudgetExhausted) {
      return `Original BAC is exhausted (AC = ${formatWholeBr(evm.AC)}). Only ${formatWholeBr(Math.max(0, evm.remainingFundsThreshold))} remains under the 120% cap to fund ${formatWholeBr(evm.remainingWork)} of remaining work — tight cashflow risk.`;
    }
    if (evaluation.burnGapPct < -15 && evm.CPI > 1.0) {
      return `Certified spend (${evaluation.pctSpent.toFixed(1)}%) trails physical completion (${evaluation.pctComplete.toFixed(1)}%) by ${Math.abs(evaluation.burnGapPct).toFixed(1)} pts. Because IPC lag can overstate CPI (${evm.CPI.toFixed(3)}), cost-drag is capped at 1.00 so completion time is not artificially shortened.`;
    }
    if (evm.CPI < 0.9) {
      return `Severe cost overrun (CPI ${evm.CPI.toFixed(3)}): earning only Br. ${evm.CPI.toFixed(2)} per Br. 1.00 spent. Combined cost+schedule drag (${(Math.max(0.2, evm.CPI) * (activeBase.spit ?? evm.SPI)).toFixed(3)}) lengthens completion time because funding depletes faster than physical output.`;
    }
    if (evm.CPI < 1.0) {
      return `Moderate cost overrun (CPI ${evm.CPI.toFixed(3)}). Each remaining unit of work requires ${((1 / evm.CPI) * 100 - 100).toFixed(1)}% extra budget; cashflow tightening may slow contractor output if unaddressed.`;
    }
    return `Cost efficiency is favorable (CPI ${evm.CPI.toFixed(3)}, CV ${formatWholeBr(evm.CV)}). Actual spending does not impose a cost-drag penalty on the time forecast.`;
  })();

  // Multi-model EAC(t) comparison rows computed on this project
  const forecastModels = useMemo(() => {
    const isPastContract =
      (tf.hasApprovedEot && es.atMonths > revised.pdMonths) ||
      (!tf.hasApprovedEot && es.atMonths > original.pdMonths);
    const hasRecentRate = productionRate.remainingMonths !== null;

    const rows: Array<{
      id: string;
      method: string;
      formula: string;
      remMo: number | null;
      eacMo: number | null;
      note: string;
      recommended: boolean;
      statusNote?: string;
    }> = [
      {
        id: 'recovery',
        method: 'Best-Case Recovery',
        formula: 'AT + (PD − ES)',
        remMo: es.available ? activeBase.recoveryRemMonths : null,
        eacMo: es.available ? activeBase.recoveryEacMonths : null,
        note: 'Past delay stops; remaining work finishes at 100% planned speed.',
        recommended: false,
      },
      {
        id: 'es_trend',
        method: 'Earned Schedule Trend',
        formula: tf.hasApprovedEot ? 'PD_rev ÷ SPI(t)_rev' : 'PD ÷ SPI(t)',
        remMo: es.available ? activeBase.trendRemMonths : null,
        eacMo: es.available ? activeBase.trendEacMonths : null,
        note: isPastContract
          ? 'ES curve is past contract end — use with caution.'
          : 'Continues cumulative time efficiency achieved to date.',
        recommended:
          !isPastContract &&
          tf.activeScenario !== 4 &&
          (activeBase.svtMonths >= -0.05 || evm.CPI >= 0.95),
      },
      {
        id: 'weighted_evm',
        method: 'Weighted EVM (0.8 / 0.2)',
        formula: 'AT + (PD − ES) ÷ (0.8·SPIₜ + 0.2·CPI)',
        remMo: es.available ? paceAnalysis.weightedCompositeRemMonths : null,
        eacMo: es.available ? paceAnalysis.weightedCompositeEacMonths : null,
        note: 'Balances schedule speed (80%) with cost efficiency drag (20%).',
        recommended: false,
      },
      {
        id: 'cost_drag',
        method: 'Cost + Schedule Drag',
        formula: 'AT + (PD − ES) ÷ (CPI × SPIₜ)',
        remMo: es.available ? activeBase.combinedRemMonths : null,
        eacMo: es.available ? activeBase.combinedEacMonths : null,
        note:
          evm.CPI < 1.0
            ? 'Conservative upper bound incorporating actual cost overrun drag.'
            : 'CPI capped at 1.00 — equals ES Trend while CPI ≥ 1.00.',
        recommended:
          !isPastContract &&
          (tf.activeScenario === 1 || tf.activeScenario === 3) &&
          activeBase.svtMonths < -0.05 &&
          evm.CPI < 0.95,
      },
      {
        id: 'recent_6m',
        method: `Recent ${productionRate.recentMonthsCount || 6}-Mo Velocity`,
        formula: 'AT + (BAC − EV) ÷ Avg Monthly EV',
        remMo: productionRate.remainingMonths,
        eacMo: productionRate.eacMonths,
        note:
          paceAnalysis.stalledMonthsInWindow > 0
            ? `Real site output including ${paceAnalysis.stalledMonthsInWindow} stalled month(s).`
            : 'Ground-truth projection from latest rolling monthly output.',
        recommended: isPastContract && hasRecentRate,
        statusNote: productionRate.remainingMonths === null ? 'Stalled (0%/mo)' : undefined,
      },
      {
        id: 'recent_3m',
        method: 'Recent 3-Mo Momentum',
        formula: 'AT + (BAC − EV) ÷ Last 3m Avg EV',
        remMo: paceAnalysis.recent3RemMonths,
        eacMo: paceAnalysis.recent3EacMonths,
        note: 'Most sensitive to latest mobilization surge or slowdown.',
        recommended: false,
        statusNote: paceAnalysis.recent3RemMonths === null ? 'Stalled (0%/mo)' : undefined,
      },
      {
        id: 'lifetime',
        method: 'Lifetime Avg Velocity',
        formula: 'AT + (BAC − EV) ÷ (EV ÷ AT)',
        remMo: paceAnalysis.lifetimeRemMonths,
        eacMo: paceAnalysis.lifetimeEacMonths,
        note: 'Long-run smoothed average across full elapsed project duration.',
        recommended: isPastContract && !hasRecentRate,
      },
    ];

    return rows;
  }, [es.available, es.atMonths, activeBase, revised.pdMonths, original.pdMonths, tf.hasApprovedEot, tf.activeScenario, evm.CPI, productionRate, paceAnalysis]);

  const scenarios: Array<{
    num: TimeScenarioNumber;
    tabLabel: string;
    heading: string;
    whenItHappens: string;
  }> = [
    {
      num: 1,
      tabLabel: '1. Original Period',
      heading: 'Stage 1: Behind Schedule Inside Original Contract Period',
      whenItHappens: 'Elapsed time (AT) is still inside Original Duration (PD)',
    },
    {
      num: 2,
      tabLabel: '2. Approved EoT',
      heading: 'Stage 2: Original Period Ended, Approved EoT Granted',
      whenItHappens: 'AT passed Original PD and an approved EoT extended the contract',
    },
    {
      num: 3,
      tabLabel: '3. Slipping in EoT',
      heading: 'Stage 3: Inside Approved EoT Period, Slipping Again',
      whenItHappens: 'Inside Extended PD, but Earned Schedule trails Elapsed Time',
    },
    {
      num: 4,
      tabLabel: '4. Past EoT Date',
      heading: 'Stage 4: Past Approved EoT Date, Still Delayed',
      whenItHappens: 'Elapsed time (AT) passed the Extended Completion Date',
    },
  ];

  const matrixRows: Array<{
    num: TimeScenarioNumber;
    stage: string;
    when: string;
    formula: string;
    thisProject: string;
    why: string;
  }> = [
    {
      num: 1,
      stage: '1. Inside Original Period',
      when: 'ES < AT ≤ PD_orig',
      formula: 'Trend: PD / SPI(t) · Recovery: AT + (PD − ES) · Drag: AT + (PD − ES) / (CPI × SPI(t))',
      thisProject: es.available
        ? `${fmtMo(original.trendEacMonths)} (Trend) · ${fmtMo(original.combinedEacMonths)} (Drag)`
        : 'Needs baseline curve',
      why: 'Gives a clear range from best-case recovery to realistic cost-and-schedule drag while still inside the original contract.',
    },
    {
      num: 2,
      stage: '2. Approved EoT Granted',
      when: 'AT > PD_orig, EoT approved',
      formula: 'Re-baseline to PD_rev = PD_orig + EoT; EAC(t) = AT + (PD_rev − ES_rev) / SPI(t)_rev',
      thisProject: tf.hasApprovedEot
        ? `${fmtMo(revised.trendEacMonths)} total (${fmtMo(revised.trendRemMonths)} left)`
        : 'No approved EoT yet',
      why: 'Removes false delay distortion from the expired original finish date while keeping all historical actual progress intact.',
    },
    {
      num: 3,
      stage: '3. Slipping Inside EoT',
      when: 'ES_rev < AT < PD_rev',
      formula: 'EAC(t) = PD_rev / SPI(t)_rev  (or Drag with CPI × SPI(t)_rev)',
      thisProject: tf.hasApprovedEot
        ? `${fmtMo(revised.combinedEacMonths ?? revised.trendEacMonths)} total`
        : 'Applies after EoT',
      why: 'Measures fresh post-EoT slippage fairly against the extended plan instead of mixing old approved delays.',
    },
    {
      num: 4,
      stage: '4. Past Approved EoT',
      when: 'AT > PD_rev',
      formula: 'Remaining Time = (BAC − EV) ÷ Recent Avg EV Rate; EAC(t) = AT + Remaining',
      thisProject:
        productionRate.remainingMonths !== null
          ? `${fmtMo(productionRate.remainingMonths)} left → ${fmtMo(productionRate.eacMonths)} total`
          : paceAnalysis.lifetimeRemMonths !== null
          ? `Stalled (Lifetime: ${fmtMo(paceAnalysis.lifetimeEacMonths)})`
          : 'Needs recent EV data',
      why: 'Past the finish date, ES freezes at 100% and SPI(t) breaks down. Real recent monthly work output is the most reliable predictor.',
    },
  ];

  const TrendIcon = trendBadge.Icon;
  const activeTcpiLabel = evm.isOriginalBudgetExhausted ? '120% Cap' : 'BAC';
  const activeTcpiVal = evm.isOriginalBudgetExhausted ? evm.tcpiThreshold : evm.tcpiBac;

  return (
    <div className="space-y-5 text-slate-800 dark:text-slate-100">
      {/* 1. EXECUTIVE ANSWER SUMMARY */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400">
              <CalendarClock className="w-4 h-4" />
              Current Project Stage {tf.activeScenario} of 4
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {tf.scenarioTitle}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {tf.technicalRationale}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 shrink-0 tabular-nums lg:text-right">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Time Remaining</div>
              <div className="text-xl font-bold font-mono text-indigo-700 dark:text-indigo-400 mt-0.5">
                {fmtMo(tf.recommendedRemMonths)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {tf.recommendedRemMonths !== null
                  ? `${Math.round(tf.recommendedRemMonths * DAYS_PER_MONTH).toLocaleString('en-US')} days left`
                  : '—'}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Forecast (EACₜ)</div>
              <div className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                {fmtMo(tf.recommendedEacMonths)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {paceAnalysis.optimisticEacMonths !== null &&
                paceAnalysis.conservativeEacMonths !== null &&
                Math.abs(paceAnalysis.conservativeEacMonths - paceAnalysis.optimisticEacMonths) >= 0.5
                  ? `Range: ${paceAnalysis.optimisticEacMonths.toFixed(0)}–${paceAnalysis.conservativeEacMonths.toFixed(0)} mo`
                  : `vs. ${fmtMo(contractDurationMo)} contract`}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Est. Finish Date</div>
              <div className="text-base font-bold font-mono text-slate-900 dark:text-white mt-1">
                {tf.recommendedFinishDate || '—'}
              </div>
              <div
                className={`text-[11px] font-medium ${
                  varianceVsContract === null
                    ? 'text-slate-500'
                    : varianceVsContract <= 0.1
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {varianceVsContract === null
                  ? '—'
                  : varianceVsContract > 0.05
                  ? `+${varianceVsContract.toFixed(1)} mo late`
                  : `${Math.abs(varianceVsContract).toFixed(1)} mo early`}
              </div>
            </div>
          </div>
        </div>

        {/* Visual Timeline Bar */}
        {es.available && (
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-2 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Timeline Overview (Months)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Recommended Model:{' '}
                <strong className="font-mono text-slate-700 dark:text-slate-200">
                  {tf.recommendedFormulaLabel}
                </strong>
              </span>
            </div>

            <div className="relative h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              {tf.recommendedEacMonths !== null && (
                <div
                  className="absolute inset-y-0 left-0 bg-indigo-200 dark:bg-indigo-900/50 rounded-full"
                  style={{ width: pctOfBar(tf.recommendedEacMonths) }}
                />
              )}
              <div
                className="absolute inset-y-0 left-0 bg-slate-500/70 dark:bg-slate-400/50 rounded-full"
                style={{ width: pctOfBar(es.atMonths) }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-blue-600 dark:bg-blue-500 rounded-full"
                style={{ width: pctOfBar(activeBase.esMonths) }}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white"
                style={{ left: pctOfBar(original.pdMonths) }}
                title={`Original Duration: ${fmtMo(original.pdMonths)}`}
              />
              {tf.hasApprovedEot && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-600 dark:bg-amber-400"
                  style={{ left: pctOfBar(revised.pdMonths) }}
                  title={`Extended Duration (incl. EoT): ${fmtMo(revised.pdMonths)}`}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              <span>
                <span className="inline-block w-2 h-2 rounded-full bg-blue-600 mr-1.5" />
                Work Earned (ES): <strong className="font-mono">{fmtMo(activeBase.esMonths)}</strong>
              </span>
              <span>
                <span className="inline-block w-2 h-2 rounded-full bg-slate-500 mr-1.5" />
                Time Elapsed (AT): <strong className="font-mono">{fmtMo(es.atMonths)}</strong>
              </span>
              <span>
                <span className="inline-block w-2 h-2 rounded-full bg-slate-900 dark:bg-white mr-1.5" />
                Original End (PD): <strong className="font-mono">{fmtMo(original.pdMonths)}</strong>
              </span>
              {tf.hasApprovedEot && (
                <span>
                  <span className="inline-block w-2 h-2 rounded-full bg-amber-600 mr-1.5" />
                  EoT End (PD_rev): <strong className="font-mono">{fmtMo(revised.pdMonths)}</strong>
                </span>
              )}
              <span>
                <span className="inline-block w-2 h-2 rounded-full bg-indigo-400 mr-1.5" />
                Forecast End (EACₜ): <strong className="font-mono">{fmtMo(tf.recommendedEacMonths)}</strong>
              </span>
            </div>
          </div>
        )}

        {/* 4 Key Summary Figures */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 text-xs tabular-nums">
          <div className="p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Contract Duration</div>
            <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
              {fmtMo(contractDurationMo)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {tf.hasApprovedEot
                ? `Orig ${fmtMo(original.pdMonths)} + ${tf.eotDays.toLocaleString('en-US')}d EoT`
                : `Ends ${es.originalFinishDate || '—'}`}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Elapsed vs Earned Time</div>
            <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
              {es.available ? `${fmtMo(es.atMonths)} vs ${fmtMo(activeBase.esMonths)}` : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {es.available
                ? `${timeElapsedPct.toFixed(0)}% time used · ${
                    activeBase.svtMonths >= 0
                      ? `${activeBase.svtMonths.toFixed(1)}m ahead`
                      : `${Math.abs(activeBase.svtMonths).toFixed(1)}m behind`
                  }`
                : 'No curve data'}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Schedule &amp; Cost Speed</div>
            <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
              SPI(t) {fmtIdx(activeBase.spit)} · CPI {evm.CPI.toFixed(3)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Classic SPI {evm.SPI.toFixed(3)} · CSI {evaluation.csi.toFixed(3)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
              <span>Recent Pace ({productionRate.recentMonthsCount} mo)</span>
              <span className={`font-semibold inline-flex items-center gap-0.5 ${trendBadge.cls}`}>
                <TrendIcon className="w-3 h-3" />
                {trendBadge.label}
              </span>
            </div>
            <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
              {productionRate.recentAvgEvEtbPerMonth !== null
                ? `${formatWholeBr(productionRate.recentAvgEvEtbPerMonth)}/mo`
                : 'Br. 0/mo (Stalled)'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {productionRate.recentAvgEvPctPerMonth !== null
                ? `${productionRate.recentAvgEvPctPerMonth.toFixed(2)}%/mo · Left: ${productionRate.remainingWorkPct.toFixed(1)}%`
                : `Work left: ${formatWholeBr(productionRate.remainingWorkEtb)}`}
            </div>
          </div>
        </div>
      </section>

      {/* 2. CRITICAL ANALYSIS: 4-PILLAR ASSESSMENT */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Gauge className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Critical Project Analysis
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Diagnostic review of current situation, overall progress, remaining works, and execution trend
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Reporting Month: {es.atLabel || '—'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 text-xs">
          {/* Top-Left: 1. Current Situation */}
          <div className="p-5 space-y-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 dark:text-white">1. Current Situation</h4>
              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${tonePillClass(situationTone)}`}>
                {situationTone === 'critical'
                  ? 'Critical'
                  : situationTone === 'risk'
                  ? 'At Risk'
                  : situationTone === 'watch'
                  ? 'Watch'
                  : 'Controlled'}
              </span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed tabular-nums">
              The project is in <strong>Stage {tf.activeScenario}</strong> ({tf.scenarioConditionLabel}) with{' '}
              <strong>{fmtMo(es.atMonths)}</strong> elapsed out of{' '}
              <strong>{fmtMo(contractDurationMo)}</strong>{' '}
              {tf.hasApprovedEot ? 'extended contract duration' : 'original contract duration'} (
              <strong>{timeElapsedPct.toFixed(1)}%</strong> of time consumed).
              {tf.hasApprovedEot
                ? ` Approved EoT added ${tf.eotDays.toLocaleString('en-US')} days`
                : ' No approved EoT is recorded'}
              {tf.hasPendingEot ? ` (${tf.interimEotDays.toLocaleString('en-US')} interim/pending EoT days tracked separately).` : '.'}
            </p>
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Reporting Lag</div>
                <div
                  className={`font-mono font-bold mt-0.5 ${
                    paceAnalysis.reportingLagMonths >= 1.5
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {paceAnalysis.reportingLagMonths >= 0.5
                    ? `${paceAnalysis.reportingLagMonths.toFixed(1)} mo behind today`
                    : 'Up to date'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Budget Ceiling</div>
                <div
                  className={`font-mono font-bold mt-0.5 ${
                    evm.isBudgetThresholdExceeded
                      ? 'text-rose-700 dark:text-rose-400'
                      : evm.isOriginalBudgetExhausted
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {evm.isBudgetThresholdExceeded
                    ? '120% Cap Breached'
                    : evm.isOriginalBudgetExhausted
                    ? 'Past Original BAC'
                    : 'Within Original BAC'}
                </div>
              </div>
            </div>
          </div>

          {/* Top-Right: 2. Overall Project Progress */}
          <div className="p-5 space-y-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 dark:text-white">2. Overall Project Progress</h4>
              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${tonePillClass(progressTone)}`}>
                {evm.actualPct >= evm.plannedPct
                  ? 'On / Ahead'
                  : `${(evm.actualPct - evm.plannedPct).toFixed(1)} pts gap`}
              </span>
            </div>

            <div className="space-y-2 tabular-nums">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-600 dark:text-slate-300">Physical Work Done vs Planned</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {evm.actualPct.toFixed(1)}% / {evm.plannedPct.toFixed(1)}%
                  </span>
                </div>
                <div className="relative h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                    style={{ width: `${Math.min(100, Math.max(0, evm.actualPct))}%` }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white"
                    style={{ left: `${Math.min(99.5, Math.max(0, evm.plannedPct))}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-600 dark:text-slate-300">Contract Time Consumed</span>
                  <span
                    className={`font-mono font-bold ${
                      timeElapsedPct > evm.actualPct + 10
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {timeElapsedPct.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      timeElapsedPct > 100
                        ? 'bg-rose-600 dark:bg-rose-500'
                        : timeElapsedPct > evm.actualPct + 10
                        ? 'bg-amber-500 dark:bg-amber-400'
                        : 'bg-slate-500 dark:bg-slate-400'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, timeElapsedPct))}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Earned vs Planned Value</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                  {formatWholeBr(evm.EV)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  vs {formatWholeBr(evm.PV)} (SV {formatWholeBr(evm.SV)})
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Schedule Variance (Time)</div>
                <div
                  className={`font-mono font-bold mt-0.5 ${
                    activeBase.svtMonths >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {es.available ? `${activeBase.svtMonths >= 0 ? '+' : ''}${activeBase.svtMonths.toFixed(1)} mo` : 'N/A'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {es.isSpiConverging
                    ? 'SPI converging — rely on SPI(t)'
                    : `SPI(t) ${fmtIdx(activeBase.spit)} · SPI ${evm.SPI.toFixed(3)}`}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom-Left: 3. Remaining Works */}
          <div className="p-5 space-y-3 border-b md:border-b-0 border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 dark:text-white">3. Remaining Works &amp; Effort</h4>
              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${tonePillClass(remainingTone)}`}>
                {productionRate.remainingWorkPct.toFixed(1)}% Left
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Remaining Work (BAC − EV)</div>
                <div className="text-sm font-mono font-bold text-indigo-700 dark:text-indigo-400 mt-0.5">
                  {formatWholeBr(productionRate.remainingWorkEtb)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {productionRate.remainingWorkPct.toFixed(1)}% of {formatWholeBr(evm.BAC)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Remaining Funds (BAC − AC)</div>
                <div
                  className={`text-sm font-mono font-bold mt-0.5 ${
                    evm.remainingFundsBac >= evm.remainingWork
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : evm.remainingFundsBac >= 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatWholeBr(evm.remainingFundsBac)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  120% Cap left: {formatWholeBr(evm.remainingFundsThreshold)}
                </div>
              </div>
            </div>

            <p className="text-slate-600 dark:text-slate-300 leading-relaxed tabular-nums pt-2 border-t border-slate-100 dark:border-slate-800">
              {paceAnalysis.requiredPctPerMonth !== null ? (
                <>
                  Finishing inside the remaining contract period requires{' '}
                  <strong>{paceAnalysis.requiredPctPerMonth.toFixed(2)}%/mo</strong> (
                  {formatWholeBr(paceAnalysis.requiredEtbPerMonth ?? 0)}/mo)
                  {paceAnalysis.paceMultiple !== null
                    ? ` — ${paceAnalysis.paceMultiple.toFixed(2)}× the recent output rate.`
                    : '.'}
                </>
              ) : (
                <>
                  Contract duration has expired with{' '}
                  <strong>{productionRate.remainingWorkPct.toFixed(1)}%</strong> ({formatWholeBr(productionRate.remainingWorkEtb)})
                  still remaining. Completion requires sustained remobilization and formal time resolution.
                </>
              )}
              {evm.remainingFundsBac < evm.remainingWork && (
                <span className="block mt-1 font-medium text-rose-700 dark:text-rose-400">
                  Funding shortfall under BAC: {formatWholeBr(evm.remainingWork - evm.remainingFundsBac)} less than remaining physical scope.
                </span>
              )}
            </p>
          </div>

          {/* Bottom-Right: 4. Trend of Progress */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 dark:text-white">4. Progress Trend Diagnosis</h4>
              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-1 ${tonePillClass(trendTone)}`}>
                <TrendIcon className="w-3 h-3" />
                {trendBadge.label}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 tabular-nums">
              <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Last 3 mo</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                  {paceAnalysis.recent3AvgPctPerMonth !== null
                    ? `${paceAnalysis.recent3AvgPctPerMonth.toFixed(2)}%`
                    : '—'}
                </div>
                {paceAnalysis.trendDeltaPct !== null && (
                  <div
                    className={`text-[10px] font-semibold inline-flex items-center ${
                      paceAnalysis.trendDeltaPct >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {paceAnalysis.trendDeltaPct >= 0 ? (
                      <ArrowUpRight className="w-3 h-3" />
                    ) : (
                      <ArrowDownRight className="w-3 h-3" />
                    )}
                    {Math.abs(paceAnalysis.trendDeltaPct).toFixed(0)}% vs prior 3m
                  </div>
                )}
              </div>

              <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Prior 3 mo</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                  {paceAnalysis.prev3AvgPctPerMonth !== null
                    ? `${paceAnalysis.prev3AvgPctPerMonth.toFixed(2)}%`
                    : '—'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">per month</div>
              </div>

              <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Lifetime Avg</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                  {paceAnalysis.lifetimeAvgPctPerMonth !== null
                    ? `${paceAnalysis.lifetimeAvgPctPerMonth.toFixed(2)}%`
                    : '—'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {paceAnalysis.nonZeroActiveMonthsAvgPct !== null
                    ? `Active: ${paceAnalysis.nonZeroActiveMonthsAvgPct.toFixed(2)}%`
                    : 'per month'}
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800 tabular-nums space-y-1">
              <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                <span>
                  Peak:{' '}
                  <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                    {paceAnalysis.peakMonthPct !== null
                      ? `${paceAnalysis.peakMonthPct.toFixed(2)}% (${paceAnalysis.peakMonthLabel})`
                      : '—'}
                  </strong>
                </span>
                <span>
                  Lowest:{' '}
                  <strong className="font-mono text-rose-700 dark:text-rose-400">
                    {paceAnalysis.lowestMonthPct !== null
                      ? `${paceAnalysis.lowestMonthPct.toFixed(2)}% (${paceAnalysis.lowestMonthLabel})`
                      : '—'}
                  </strong>
                </span>
              </div>
              <div>
                {paceAnalysis.stalledMonthsInWindow > 0
                  ? `${paceAnalysis.stalledMonthsInWindow} of the last ${productionRate.recentMonthsCount} execution months recorded near-zero progress (≤ 0.05%).`
                  : productionRate.recentMonthsCount > 0
                  ? `Consistent monthly output recorded across all ${productionRate.recentMonthsCount} recent reporting months.`
                  : 'Add monthly actual progress records to evaluate momentum.'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. PROGRESS TREND CHART + ACTUAL COST (AC) & EVM IMPACT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Progress Trend (Last {paceAnalysis.recentSeries.length} Months)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {chartMode === 'monthly'
                  ? 'Monthly incremental output % (actual vs planned; stalled months highlighted in red)'
                  : 'Cumulative progress % earned vs original baseline plan'}
              </p>
            </div>
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]">
              <button
                type="button"
                onClick={() => setChartMode('monthly')}
                className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                  chartMode === 'monthly'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setChartMode('cumulative')}
                className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                  chartMode === 'cumulative'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Cumulative
              </button>
            </div>
          </div>

          {paceAnalysis.recentSeries.length >= 2 ? (
            <div className="h-[240px] w-full min-w-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={paceAnalysis.recentSeries}
                  margin={{ top: 8, right: 12, left: -8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.22} vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v: number) => `${v}%`}
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      `${Number(val ?? 0).toFixed(2)}%`,
                      String(name),
                    ]}
                    contentStyle={{
                      backgroundColor: 'rgba(15, 23, 42, 0.94)',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '11px',
                    }}
                    itemStyle={{ color: '#f8fafc' }}
                    labelStyle={{ color: '#cbd5e1', fontWeight: 600, marginBottom: 4 }}
                  />
                  {chartMode === 'monthly' ? (
                    <>
                      <Bar dataKey="periodPvPct" name="Planned % / mo" fill="#94a3b8" radius={[3, 3, 0, 0]} maxBarSize={24} />
                      <Bar dataKey="periodEvPct" name="Actual % / mo" radius={[3, 3, 0, 0]} maxBarSize={24}>
                        {paceAnalysis.recentSeries.map((pt, i) => (
                          <Cell
                            key={`${pt.month}-${i}`}
                            fill={pt.isStalled ? '#e11d48' : pt.periodEvPct >= pt.periodPvPct ? '#059669' : '#2563eb'}
                          />
                        ))}
                      </Bar>
                    </>
                  ) : (
                    <>
                      <Line
                        type="monotone"
                        dataKey="cumPvPct"
                        name="Cumulative Plan %"
                        stroke="#64748b"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                        dot={{ r: 2.5 }}
                        connectNulls
                      />
                      <Line
                        type="monotone"
                        dataKey="cumEvPct"
                        name="Cumulative Earned %"
                        stroke="#2563eb"
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                        connectNulls
                      />
                    </>
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[220px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              At least 2 monthly actual progress records are needed to chart the execution trend.
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 text-xs">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              EVM &amp; Actual Cost (AC) Impact on Time
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              How certified outlays, cost variance, and funding headroom affect completion
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500 dark:text-slate-400">Original Budget (BAC)</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-white">{formatWholeBr(evm.BAC)}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500 dark:text-slate-400">Earned Value (EV · {evaluation.pctComplete.toFixed(1)}%)</span>
              <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">{formatWholeBr(evm.EV)}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500 dark:text-slate-400">Actual Cost (AC · {evaluation.pctSpent.toFixed(1)}%)</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">{formatWholeBr(evm.AC)}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500 dark:text-slate-400">Cost Variance (CV = EV − AC)</span>
              <span
                className={`font-mono font-bold ${
                  evm.CV >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {evm.CV >= 0 ? '+' : ''}{formatWholeBr(evm.CV)}
              </span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500 dark:text-slate-400">Forecast Cost (EAC) / VAC</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                {formatWholeBr(evm.EAC)}{' '}
                <span className={evm.VAC >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                  ({evm.VAC >= 0 ? '+' : ''}{evaluation.vacPctBac.toFixed(1)}%)
                </span>
              </span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500 dark:text-slate-400">Burn Gap (Spent % − Earned %)</span>
              <span
                className={`font-mono font-bold ${
                  Math.abs(evaluation.burnGapPct) > 10
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {evaluation.burnGapPct >= 0 ? '+' : ''}{evaluation.burnGapPct.toFixed(1)} pts
              </span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500 dark:text-slate-400">CPI / TCPI ({activeTcpiLabel})</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {evm.CPI.toFixed(3)} · {activeTcpiVal !== null ? activeTcpiVal.toFixed(3) : 'N/A'}
              </span>
            </div>
          </div>

          <div
            className={`p-3 rounded-lg border text-[11px] leading-relaxed ${
              evm.isBudgetThresholdExceeded || evm.CPI < 0.9
                ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
                : evm.CPI < 1.0 || evaluation.burnGapPct < -15
                ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                : 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            {costTimeImpactNote}
          </div>
        </section>
      </div>

      {/* 4. MULTI-MODEL EAC(t) FORECAST COMPARISON TABLE */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Completion Time Forecast Scenarios (EACₜ) — This Project
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Compares Earned Schedule, EVM cost-drag, and actual production-rate forecasts side by side
            </p>
          </div>
          {paceAnalysis.optimisticEacMonths !== null && paceAnalysis.conservativeEacMonths !== null && (
            <span className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
              Spread: <strong>{paceAnalysis.optimisticEacMonths.toFixed(1)}</strong> to{' '}
              <strong>{paceAnalysis.conservativeEacMonths.toFixed(1)} mo</strong>
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
              <tr>
                <th className="py-2.5 px-4 min-w-[180px]">Forecast Method</th>
                <th className="py-2.5 px-4 min-w-[190px]">Formula</th>
                <th className="py-2.5 px-3 text-right w-28">Remaining</th>
                <th className="py-2.5 px-3 text-right w-28">Total EACₜ</th>
                <th className="py-2.5 px-3 w-32">Est. Finish</th>
                <th className="py-2.5 px-3 text-right w-28">vs. Contract</th>
                <th className="py-2.5 px-4 min-w-[210px]">Assumption / Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {forecastModels.map(m => {
                const finish = finishFromTotalMo(m.eacMo);
                const diff =
                  m.eacMo !== null && contractDurationMo > 0 ? m.eacMo - contractDurationMo : null;
                return (
                  <tr
                    key={m.id}
                    className={
                      m.recommended
                        ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                    }
                  >
                    <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">
                      {m.method}
                      {m.recommended && (
                        <span className="block text-[10px] font-semibold text-indigo-700 dark:text-indigo-400">
                          Recommended for Stage {tf.activeScenario}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {m.formula}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                      {m.remMo !== null ? fmtMo(m.remMo) : m.statusNote || 'N/A'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                      {m.eacMo !== null ? fmtMo(m.eacMo) : '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                      {finish || '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-semibold ${
                        diff === null
                          ? 'text-slate-400'
                          : diff <= 0.1
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {diff === null
                        ? '—'
                        : diff > 0.05
                        ? `+${diff.toFixed(1)} mo`
                        : `${diff.toFixed(1)} mo`}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 leading-relaxed">
                      {m.note}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. PACE REALITY CHECK & WHAT-IF TESTER */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 text-xs">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Reality Check: Can It Finish on Time?
            </h3>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
              Compares remaining work against actual recent output (including any paused months)
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-3 border-y border-slate-200 dark:border-slate-800 tabular-nums">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Work Remaining</div>
              <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                {formatWholeBr(productionRate.remainingWorkEtb)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {productionRate.remainingWorkPct.toFixed(1)}% left to complete
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Current Monthly Speed</div>
              <div className="font-mono font-bold text-blue-700 dark:text-blue-400 mt-0.5">
                {productionRate.recentAvgEvPctPerMonth !== null
                  ? `${productionRate.recentAvgEvPctPerMonth.toFixed(2)}% / mo`
                  : '0.00% / mo'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {productionRate.recentAvgEvEtbPerMonth !== null
                  ? `${formatWholeBr(productionRate.recentAvgEvEtbPerMonth)}/mo`
                  : 'No recent progress'}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Speed Needed for Contract Date</div>
              <div
                className={`font-mono font-bold mt-0.5 ${
                  paceAnalysis.requiredPctPerMonth === null
                    ? 'text-rose-700 dark:text-rose-400'
                    : (paceAnalysis.paceMultiple ?? 0) <= 1.05
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : (paceAnalysis.paceMultiple ?? 0) <= 1.4
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {paceAnalysis.requiredPctPerMonth !== null
                  ? `${paceAnalysis.requiredPctPerMonth.toFixed(2)}% / mo`
                  : 'Past Contract Date'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {paceAnalysis.requiredEtbPerMonth !== null
                  ? `${formatWholeBr(paceAnalysis.requiredEtbPerMonth)}/mo${
                      paceAnalysis.paceMultiple !== null
                        ? ` (${paceAnalysis.paceMultiple.toFixed(1)}× current)`
                        : ''
                    }`
                  : 'Requires EoT or acceleration'}
              </div>
            </div>
          </div>

          {paceAnalysis.cautions.length > 0 ? (
            <div className="space-y-1.5">
              {paceAnalysis.cautions.slice(0, 4).map((msg, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{msg}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-[11px] text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Progress records and schedule indices are consistent for time forecasting.</span>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 text-xs tabular-nums">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Test a Target Monthly Pace
            </h3>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
              See completion date and implied monthly cash flow if output changes
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="what-if-pace-range" className="text-slate-600 dark:text-slate-300 font-medium">
                Assumed Monthly Progress
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="what-if-pace-input"
                  type="number"
                  min={0.1}
                  max={25}
                  step={0.1}
                  value={testMonthlyPct}
                  onChange={e => {
                    const n = Number(e.target.value);
                    if (!Number.isNaN(n) && n >= 0) setTestMonthlyPct(Math.min(50, n));
                  }}
                  className="w-20 px-2 py-1 text-right font-mono font-bold rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <span className="text-slate-500 dark:text-slate-400 font-mono">%/mo</span>
              </div>
            </div>

            <input
              id="what-if-pace-range"
              type="range"
              min={0.2}
              max={Math.max(10, Math.ceil((paceAnalysis.requiredPctPerMonth ?? 5) * 1.5))}
              step={0.1}
              value={Math.min(25, testMonthlyPct)}
              onChange={e => setTestMonthlyPct(Number(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer"
            />

            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono space-y-0.5">
              <div>Earned value pace: {formatWholeBr(testEtbPerMonth)}/mo</div>
              {evm.CPI < 0.99 && (
                <div className="text-amber-700 dark:text-amber-400">
                  Cash needed at CPI {evm.CPI.toFixed(2)}: {formatWholeBr(impliedMonthlyCashBurn)}/mo
                </div>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between gap-3">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Simulated Remaining Time</div>
              <div className="text-base font-bold font-mono text-indigo-700 dark:text-indigo-400">
                {fmtMo(testRemainingMonths)} ({Math.round(testRemainingMonths * DAYS_PER_MONTH).toLocaleString('en-US')} d)
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Simulated Finish</div>
              <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                {testFinishDate || `${fmtMo(testTotalMonths)} total`}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 6. HOW EACH OF THE 4 STAGES WORKS */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              How Time Forecasting Changes Across 4 Project Stages
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any stage to see the rules, formulas, and this project’s numbers
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
            {scenarios.map(sc => {
              const isSelected = selectedScenario === sc.num;
              const isCurrent = tf.activeScenario === sc.num;
              return (
                <button
                  key={sc.num}
                  type="button"
                  onClick={() => setSelectedScenario(sc.num)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{sc.tabLabel}</span>
                  {isCurrent && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400 shrink-0"
                      title="Current project stage"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {(() => {
            const cur = scenarios.find(s => s.num === selectedScenario)!;
            const isCurrent = tf.activeScenario === selectedScenario;
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{cur.heading}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{cur.whenItHappens}</div>
                </div>
                {isCurrent && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    Current Project Stage
                  </span>
                )}
              </div>
            );
          })()}

          {selectedScenario === 1 && (
            <div className="space-y-4">
              <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 rounded-lg p-3.5 border border-slate-200 dark:border-slate-800 flex flex-wrap gap-x-6 gap-y-1.5 tabular-nums">
                <span><strong>PD</strong> = Planned Duration ({fmtMo(original.pdMonths)})</span>
                <span><strong>AT</strong> = Time Elapsed ({es.available ? fmtMo(es.atMonths) : '—'})</span>
                <span><strong>ES</strong> = Time Earned on Plan ({es.available ? fmtMo(original.esMonths) : '—'})</span>
                <span><strong>SPI(t)</strong> = ES ÷ AT ({fmtIdx(original.spit)})</span>
                <span><strong>CPI</strong> = EV ÷ AC ({evm.CPI.toFixed(3)})</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                  <div className="font-bold text-slate-900 dark:text-white">A. Keep Current Pace (Trend)</div>
                  <div className="font-mono text-[11px] text-blue-700 dark:text-blue-400">EACₜ = PD ÷ SPI(t)</div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Assumes work keeps moving at the same speed achieved so far.
                  </p>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 font-mono font-bold text-slate-900 dark:text-white">
                    {fmtMo(original.trendEacMonths)} total · {fmtMo(original.trendRemMonths)} left
                  </div>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                  <div className="font-bold text-slate-900 dark:text-white">B. Recover to Planned Speed</div>
                  <div className="font-mono text-[11px] text-blue-700 dark:text-blue-400">EACₜ = AT + (PD − ES)</div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Best case: past delay stops and remaining work runs at 100% planned speed.
                  </p>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 font-mono font-bold text-slate-900 dark:text-white">
                    {fmtMo(original.recoveryEacMonths)} total · {fmtMo(original.recoveryRemMonths)} left
                  </div>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                  <div className="font-bold text-slate-900 dark:text-white">C. Cost + Schedule Drag</div>
                  <div className="font-mono text-[11px] text-blue-700 dark:text-blue-400">EACₜ = AT + (PD − ES) ÷ (CPI × SPI(t))</div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Realistic upper bound when cost overruns also slow site cashflow and crews.
                  </p>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 font-mono font-bold text-slate-900 dark:text-white">
                    {fmtMo(original.combinedEacMonths)} total · {fmtMo(original.combinedRemMonths)} left
                  </div>
                </div>
              </div>
            </div>
          )}

          {selectedScenario === 2 && (
            <div className="space-y-4">
              <ul className="space-y-2 text-slate-700 dark:text-slate-200 leading-relaxed list-disc pl-5">
                <li>
                  <strong>Why the old baseline breaks:</strong> Once elapsed time passes the original finish date, the original planned curve stops at 100%. That freezes <span className="font-mono">ES</span> while <span className="font-mono">AT</span> keeps growing, making <span className="font-mono">SPI(t)</span> look worse than it really is.
                </li>
                <li>
                  <strong>How to re-baseline safely:</strong> Extend planned duration to <span className="font-mono">PD_rev = PD_orig + Approved EoT</span> and spread remaining planned value across the new end date — <strong>without changing or erasing</strong> historical monthly actuals, <span className="font-mono">EV</span>, or <span className="font-mono">AC</span>.
                </li>
                <li>
                  <strong>Recalculate:</strong> Read <span className="font-mono">ES_rev</span> on the extended curve, compute <span className="font-mono">SPI(t)_rev = ES_rev ÷ AT</span>, then forecast <span className="font-mono">EACₜ = AT + (PD_rev − ES_rev) ÷ SPI(t)_rev</span>.
                </li>
              </ul>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 tabular-nums">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Duration Change</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {fmtMo(original.pdMonths)} → {fmtMo(revised.pdMonths)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Earned Schedule</div>
                  <div className="font-mono font-bold text-blue-700 dark:text-blue-400 mt-0.5">
                    {fmtMo(original.esMonths)} → {fmtMo(revised.esMonths)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Time Efficiency SPI(t)</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {fmtIdx(original.spit)} → {fmtIdx(revised.spit)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Revised Forecast</div>
                  <div className="font-mono font-bold text-indigo-700 dark:text-indigo-400 mt-0.5">
                    {fmtMo(revised.trendEacMonths)} ({fmtMo(revised.trendRemMonths)} left)
                  </div>
                </div>
              </div>
            </div>
          )}

          {selectedScenario === 3 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tabular-nums">
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                <div className="font-bold text-slate-900 dark:text-white">Measuring New Delay Inside EoT</div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  Compare earned progress against the extended curve (<span className="font-mono">ES_rev &lt; AT &lt; PD_rev</span>) so only new post-EoT slippage is measured.
                </p>
                <div className="font-mono text-[11px] text-blue-700 dark:text-blue-400">
                  Slippage = ES_rev − AT · Required Pace TSPI = (PD_rev − ES_rev) ÷ (PD_rev − AT)
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 font-mono font-bold text-amber-700 dark:text-amber-400">
                  {es.available ? `${revised.svtMonths >= 0 ? '+' : ''}${revised.svtMonths.toFixed(1)} mo variance` : '—'} · TSPI {fmtIdx(revised.tspi)}
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                <div className="font-bold text-slate-900 dark:text-white">Forecast Total &amp; Remaining Time</div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  Use the revised pace (<span className="font-mono">SPI(t)_rev</span>), or include cost drag (<span className="font-mono">CPI × SPI(t)_rev</span>) if cost is also overrunning.
                </p>
                <div className="font-mono text-[11px] text-blue-700 dark:text-blue-400">
                  EACₜ = PD_rev ÷ SPI(t)_rev  |  Remaining = EACₜ − AT
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 font-mono font-bold text-slate-900 dark:text-white">
                  Trend: {fmtMo(revised.trendEacMonths)} · Combined: {fmtMo(revised.combinedEacMonths)}
                </div>
              </div>
            </div>
          )}

          {selectedScenario === 4 && (
            <div className="space-y-4 tabular-nums">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                  <div className="font-bold text-slate-900 dark:text-white">Why Earned Schedule Stops Working Past EoT</div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    After the extended completion date passes, the planned curve hits its 100% ceiling so <span className="font-mono">ES_rev</span> cannot grow above <span className="font-mono">PD_rev</span>. Because <span className="font-mono">AT</span> keeps rising every month, <span className="font-mono">SPI(t)</span> drops artificially and no longer gives a reliable finish forecast.
                  </p>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
                  <div className="font-bold text-slate-900 dark:text-white">Use Recent Work Speed Instead</div>
                  <div className="font-mono text-[11px] text-blue-700 dark:text-blue-400">
                    Remaining Time = (BAC − EV) ÷ Recent Avg Monthly EV
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-200 font-mono pt-1 space-y-0.5">
                    <div>Work left: <strong>{formatWholeBr(productionRate.remainingWorkEtb)}</strong></div>
                    <div>
                      Recent pace ({productionRate.recentMonthsCount} mo):{' '}
                      <strong>
                        {productionRate.recentAvgEvEtbPerMonth !== null
                          ? `${formatWholeBr(productionRate.recentAvgEvEtbPerMonth)}/mo`
                          : 'N/A (Stalled)'}
                      </strong>
                    </div>
                    <div className="text-rose-700 dark:text-rose-400 font-bold pt-1">
                      Remaining: {fmtMo(productionRate.remainingMonths ?? paceAnalysis.lifetimeRemMonths)} → Finish at{' '}
                      {fmtMo(productionRate.eacMonths ?? paceAnalysis.lifetimeEacMonths)} ({productionRate.finishDate || tf.recommendedFinishDate || '—'})
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 flex items-start gap-2.5 text-xs">
                <Info className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-slate-700 dark:text-slate-200 leading-relaxed">
                  <strong>Pending 2nd EoT Claim Rule:</strong> Forecast physical completion using recent actual work speed without waiting for claim approval. Track pending EoT claims separately only to evaluate contractual delay liability.
                  {tf.hasPendingEot && (
                    <span className="block mt-1 font-mono font-semibold text-amber-800 dark:text-amber-300">
                      Pending/Interim EoT: +{tf.interimEotDays.toLocaleString('en-US')} days (Claim Target: {productionRate.pendingEotAdjustedFinishDate || fmtMo(productionRate.pendingEotAdjustedPdMonths)})
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 7. QUICK COMPARISON ACROSS ALL 4 STAGES */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Quick Comparison Across All 4 Stages
          </h3>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            Active: Stage {tf.activeScenario}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
              <tr>
                <th className="py-2.5 px-4 min-w-[160px]">Stage</th>
                <th className="py-2.5 px-4 min-w-[140px]">When It Happens</th>
                <th className="py-2.5 px-4 min-w-[230px]">Formula</th>
                <th className="py-2.5 px-4 min-w-[160px]">This Project</th>
                <th className="py-2.5 px-4 min-w-[230px]">Why It Works</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {matrixRows.map(row => {
                const isActive = tf.activeScenario === row.num;
                return (
                  <tr
                    key={row.num}
                    onClick={() => setSelectedScenario(row.num)}
                    className={`transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-3 px-4 align-top font-bold text-slate-900 dark:text-white">
                      {row.stage}
                      {isActive && (
                        <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 mt-0.5">
                          Current
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {row.when}
                    </td>
                    <td className="py-3 px-4 align-top font-mono text-[11px] text-slate-800 dark:text-slate-200">
                      {row.formula}
                    </td>
                    <td className="py-3 px-4 align-top font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-400">
                      {row.thisProject}
                    </td>
                    <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-300 leading-relaxed">
                      {row.why}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
