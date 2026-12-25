import React, { useMemo, useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Download,
  FileSpreadsheet,
  FileText,
  ShieldAlert
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Project, formatAccounting } from '../types';
import { calculateProjectEvm, EacScenarioId } from '../lib/evmCalculations';
import { evaluateProjectEvm } from '../lib/evmEvaluation';
import { exportEvmCsv, exportEvmExcel, exportEvmPdf } from '../lib/evmExports';
import EacScenariosPanel from './EacScenariosPanel';
import TcpiAnalysisPanel from './TcpiAnalysisPanel';
import EvmEvaluationPanel from './EvmEvaluationPanel';
import TimeForecastPanel from './TimeForecastPanel';

interface EvmViewProps {
  project: Project;
  onUpdateProject?: (updatedProject: Partial<Project>, actionDescription?: string) => void;
  isReadonly?: boolean;
  tcpiAlertThreshold?: number;
}

type EvmTab = 'summary' | 'forecasts' | 'time_forecast' | 'details';
type DetailsView = 'metrics' | 'audit';

const SCENARIO_SHORT_LABELS: Record<EacScenarioId, string> = {
  cpi_continues: '1. Current Trend',
  original_plan_resumes: '2. Original Plan',
  cost_and_schedule: '3. Cost & Schedule',
  bottom_up_etc: '4. Manual ETC',
  remaining_plus_pa_trend: '5. Rem. + PA Trend',
};

function formatShortBr(value: number): string {
  if (!Number.isFinite(value)) return 'Br. 0';
  const sign = value < 0 ? '-' : '';
  const absRounded = Math.round(Math.abs(value));
  return `${sign}Br. ${absRounded.toLocaleString('en-US', {
    maximumFractionDigits: 0,
  })}`;
}

function getIndexTone(v: number) {
  if (v >= 1.0) return 'text-emerald-700 dark:text-emerald-400';
  if (v >= 0.9) return 'text-amber-700 dark:text-amber-400';
  return 'text-rose-700 dark:text-rose-400';
}

function getBarColor(ratio: number, isExhausted = false) {
  if (isExhausted) return 'bg-rose-600 dark:bg-rose-500';
  if (ratio <= 0.9) return 'bg-emerald-600 dark:bg-emerald-500';
  if (ratio <= 1.0) return 'bg-amber-500 dark:bg-amber-400';
  return 'bg-rose-600 dark:bg-rose-500';
}

export default function EvmView({
  project,
  onUpdateProject,
  isReadonly = false,
  tcpiAlertThreshold = 1.05,
}: EvmViewProps) {
  const [activeTab, setActiveTab] = useState<EvmTab>('summary');
  const [detailsView, setDetailsView] = useState<DetailsView>('metrics');
  const [exportingPdf, setExportingPdf] = useState(false);

  const baseEvmSnapshot = useMemo(() => calculateProjectEvm(project), [project]);
  const [selectedEacScenario, setSelectedEacScenario] = useState<EacScenarioId>(
    () => project.eacScenario ?? 'cpi_continues'
  );
  const [bottomUpEtc, setBottomUpEtc] = useState<number>(
    () => project.bottomUpEtcEtb ?? baseEvmSnapshot.remainingWork
  );

  useEffect(() => {
    setSelectedEacScenario(project.eacScenario ?? 'cpi_continues');
    setBottomUpEtc(project.bottomUpEtcEtb ?? baseEvmSnapshot.remainingWork);
  }, [project.id, project.eacScenario, project.bottomUpEtcEtb, baseEvmSnapshot.remainingWork]);

  const handleSelectEacScenario = (scenario: EacScenarioId) => {
    setSelectedEacScenario(scenario);
    if (!isReadonly && onUpdateProject) {
      onUpdateProject({ eacScenario: scenario }, `Selected EAC Forecast Scenario: ${scenario}`);
    }
  };

  const handleBottomUpEtcChange = (val: number, persist = false) => {
    setBottomUpEtc(val);
    if (persist && !isReadonly && onUpdateProject) {
      onUpdateProject({ bottomUpEtcEtb: val }, `Updated Bottom-up ETC (${formatAccounting(val, 'Br.')})`);
    }
  };

  const evm = useMemo(
    () =>
      calculateProjectEvm(project, {
        eacScenario: selectedEacScenario,
        bottomUpEtcEtb: bottomUpEtc,
      }),
    [project, selectedEacScenario, bottomUpEtc]
  );

  const evaluation = useMemo(
    () => evaluateProjectEvm(project, evm, { tcpiAlertThreshold }),
    [project, evm, tcpiAlertThreshold]
  );

  const {
    BAC,
    AC,
    EV,
    PV,
    CPI,
    SPI,
    CV,
    SV,
    EAC,
    ETC,
    VAC,
    tcpiBac,
    tcpiEac,
    budgetThreshold,
    isOriginalBudgetExhausted,
    isBudgetThresholdExceeded,
    remainingFundsThreshold,
    thresholdVac,
    tcpiThreshold,
    plannedPct,
    actualPct,
    priceAdjustmentForecast,
  } = evm;

  const activeScenarioDetail =
    evm.eacScenarios.find(s => s.id === selectedEacScenario) || evm.eacScenarios[0];
  const revisedBudget = evaluation.baselineDrift.revisedContractEtb;
  const thresholdUsedPct = budgetThreshold > 0 ? (AC / budgetThreshold) * 100 : 0;
  const formatBr = (v: number) => formatAccounting(v, 'Br.');

  const primaryTcpi = isOriginalBudgetExhausted ? tcpiThreshold : tcpiBac;
  const primaryTcpiLabel = isOriginalBudgetExhausted ? '120% Cap' : 'BAC';

  // Planned Value = Original Budget (BAC), Budget = Revised Contract Amount
  const comparisonChartData = useMemo(
    () => [
      { name: 'Planned', fullLabel: 'Planned Value (Original Budget)', value: BAC, fill: '#64748b' },
      { name: 'Earned', fullLabel: 'Earned Value (EV)', value: EV, fill: '#2563eb' },
      { name: 'Spent', fullLabel: 'Actual Cost (AC)', value: AC, fill: AC > EV ? '#e11d48' : '#059669' },
      { name: 'Budget', fullLabel: 'Budget (Revised Contract)', value: revisedBudget, fill: '#334155' },
      {
        name: 'Forecast',
        fullLabel: `Forecast (EAC · S${activeScenarioDetail.number})`,
        value: EAC,
        fill: EAC > (isOriginalBudgetExhausted ? budgetThreshold : revisedBudget) ? '#dc2626' : '#4f46e5',
      },
    ],
    [EV, AC, BAC, revisedBudget, EAC, activeScenarioDetail.number, isOriginalBudgetExhausted, budgetThreshold]
  );

  const exportCtx = {
    project,
    evm,
    evaluation,
    revisedBudget,
    activeScenario: activeScenarioDetail,
  };

  const handleExportCsv = () => exportEvmCsv(exportCtx);
  const handleExportExcel = () => exportEvmExcel(exportCtx);
  const handleExportPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportEvmPdf(exportCtx);
    } finally {
      setExportingPdf(false);
    }
  };

  const earnedRatio = BAC > 0 ? Math.min(1, EV / BAC) : 0;
  const plannedRatio = BAC > 0 ? Math.min(1, PV / BAC) : 0;
  const spendCeiling = isOriginalBudgetExhausted ? budgetThreshold : BAC;
  const spendRatio = spendCeiling > 0 ? Math.min(1, AC / spendCeiling) : 0;
  const forecastRatio = spendCeiling > 0 ? Math.min(1, EAC / spendCeiling) : 0;

  return (
    <div className="space-y-5 text-sm text-slate-800 dark:text-slate-100">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Earned Value Management
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {actualPct.toFixed(1)}% actual vs. {plannedPct.toFixed(1)}% planned
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportingPdf}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 border border-slate-900 dark:border-slate-100 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              {exportingPdf ? 'Exporting…' : 'PDF'}
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>

        {/* 4 Clean Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit max-w-full overflow-x-auto">
          {(
            [
              { id: 'summary', label: 'Summary' },
              { id: 'forecasts', label: 'Forecasts (EAC)' },
              { id: 'time_forecast', label: 'Time Forecast (EACₜ)' },
              { id: 'details', label: 'Details' },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Single 120% Ceiling Notice (only when Original BAC is exhausted) */}
      {isOriginalBudgetExhausted && (
        <div
          className={`px-4 py-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
            isBudgetThresholdExceeded
              ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/80 text-rose-950 dark:text-rose-100'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {isBudgetThresholdExceeded ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span className="font-semibold">
              {isBudgetThresholdExceeded ? '120% Ceiling Breached' : 'Original Budget Exhausted'}
            </span>
            <span className="opacity-80 tabular-nums">
              · {thresholdUsedPct.toFixed(1)}% of {formatShortBr(budgetThreshold)} cap used
            </span>
          </div>
          <span
            className={`font-mono font-bold tabular-nums shrink-0 ${
              remainingFundsThreshold > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {remainingFundsThreshold >= 0
              ? `${formatShortBr(remainingFundsThreshold)} left`
              : `${formatShortBr(Math.abs(remainingFundsThreshold))} over`}
          </span>
        </div>
      )}

      {/* TAB 1: SUMMARY */}
      {activeTab === 'summary' && (
        <div className="space-y-5">
          {/* 4-Metric Headline Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
            <div className="p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Cost Efficiency (CPI)</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className={`text-2xl font-bold font-mono tabular-nums ${getIndexTone(CPI)}`}>
                  {CPI.toFixed(3)}
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {CPI >= 1.0 ? 'Under budget' : CPI >= 0.9 ? 'Borderline' : 'Over budget'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                Br. {CPI.toFixed(2)} earned per Br. 1 spent
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Schedule Efficiency (SPI)</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className={`text-2xl font-bold font-mono tabular-nums ${getIndexTone(SPI)}`}>
                  {SPI.toFixed(3)}
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {SPI >= 1.0 ? 'On track' : SPI >= 0.9 ? 'Minor lag' : 'Delayed'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                <span>
                  {evaluation.es.available && evaluation.es.spit !== null
                    ? `SPI(t) ${evaluation.es.spit.toFixed(3)} · ${evaluation.es.svtMonths >= 0 ? '+' : ''}${evaluation.es.svtMonths.toFixed(1)} mo`
                    : `${Math.round(SPI * 100)}% of planned pace`}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('time_forecast')}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                >
                  EACₜ
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Forecast Final (EAC)</div>
              <div className="text-lg xl:text-xl leading-tight font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5 break-words">
                {formatShortBr(EAC)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 truncate">
                {SCENARIO_SHORT_LABELS[selectedEacScenario]}
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Variance at Finish (VAC)</div>
              <div
                className={`text-lg xl:text-xl leading-tight font-bold font-mono tabular-nums mt-1.5 break-words ${
                  VAC >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {VAC >= 0 ? '+' : ''}{formatShortBr(VAC)}
              </div>
              <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">
                  {VAC >= 0 ? 'Projected saving' : 'Projected overrun'}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('forecasts')}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Compare
                </button>
              </div>
            </div>
          </div>

          {/* Core Visual: Bar Chart + At-a-Glance Bars */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="mb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Cost Comparison (ETB)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Planned = Original Budget · Budget = Revised Contract
                </p>
              </div>

              <div className="h-[250px] w-full min-w-0 flex-1">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={comparisonChartData}
                    margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: '#64748b', fontSize: 12 }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(val: number) => Math.round(val).toLocaleString('en-US')}
                      tick={{ fill: '#64748b', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={108}
                    />
                    <Tooltip
                      formatter={(val: unknown, _name: unknown, props: { payload?: { fullLabel?: string } }) => [
                        formatBr(Number(val) || 0),
                        props?.payload?.fullLabel || 'Amount',
                      ]}
                      contentStyle={{
                        backgroundColor: 'rgba(15, 23, 42, 0.94)',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                      itemStyle={{ color: '#f8fafc' }}
                      labelStyle={{ color: '#cbd5e1', fontWeight: 600, marginBottom: 4 }}
                      cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                    />
                    {isOriginalBudgetExhausted && (
                      <ReferenceLine
                        y={budgetThreshold}
                        stroke="#d97706"
                        strokeDasharray="5 4"
                        strokeWidth={1.5}
                        label={{
                          value: '120% Cap',
                          position: 'insideTopRight',
                          fill: '#d97706',
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      />
                    )}
                    <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={56}>
                      {comparisonChartData.map(entry => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">At a Glance</h3>

              <div className="space-y-4 flex-1 flex flex-col justify-center">
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">Work Done (EV)</span>
                    <span className="font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400">
                      {formatShortBr(EV)}
                    </span>
                  </div>
                  <div className="relative h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${Math.min(100, earnedRatio * 100)}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                    />
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-700 dark:bg-slate-200"
                      style={{ left: `${Math.min(99.5, plannedRatio * 100)}%` }}
                      title={`Planned: ${plannedPct.toFixed(1)}%`}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>vs. {formatShortBr(PV)} planned</span>
                    <span className={SV >= 0 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-700 dark:text-rose-400 font-semibold'}>
                      {SV >= 0 ? '+' : ''}{formatShortBr(SV)} SV
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">Spent (AC)</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {formatShortBr(AC)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${Math.min(100, spendRatio * 100)}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.7, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                      className={`h-full rounded-full ${getBarColor(AC / Math.max(1, BAC), isBudgetThresholdExceeded)}`}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{spendCeiling > 0 ? ((AC / spendCeiling) * 100).toFixed(1) : '0.0'}% of {isOriginalBudgetExhausted ? '120% cap' : 'BAC'}</span>
                    <span className={CV >= 0 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-700 dark:text-rose-400 font-semibold'}>
                      {CV >= 0 ? '+' : ''}{formatShortBr(CV)} CV
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">Remaining Cost (ETC)</span>
                    <span className="font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-400">
                      {formatShortBr(ETC)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${Math.min(100, forecastRatio * 100)}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.7, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className={`h-full rounded-full ${
                        EAC > spendCeiling ? 'bg-rose-600 dark:bg-rose-500' : 'bg-indigo-600 dark:bg-indigo-500'
                      }`}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>Original Budget: {formatShortBr(BAC)}</span>
                    <span>Revised: {formatShortBr(revisedBudget)}</span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs tabular-nums">
                <div className="min-w-0">
                  <span className="text-slate-500 dark:text-slate-400">Status: </span>
                  <strong
                    className={
                      evaluation.verdict.tone === 'good'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : evaluation.verdict.tone === 'watch'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }
                  >
                    {evaluation.verdict.rating}
                  </strong>
                  <span className="text-slate-400 mx-1.5" aria-hidden="true">·</span>
                  <span className="text-slate-500 dark:text-slate-400">TCPI ({primaryTcpiLabel}): </span>
                  <strong className="font-mono text-slate-900 dark:text-white">
                    {primaryTcpi !== null ? primaryTcpi.toFixed(3) : 'N/A'}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('details');
                    setDetailsView('audit');
                  }}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Audit <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Compact Forecast Selector */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col gap-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">
                Forecast Assumption
              </span>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                {evm.eacScenarios.map(sc => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => handleSelectEacScenario(sc.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedEacScenario === sc.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {SCENARIO_SHORT_LABELS[sc.id]}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <strong className="text-slate-900 dark:text-white">{activeScenarioDetail.formula}:</strong>{' '}
              {selectedEacScenario === 'remaining_plus_pa_trend'
                ? `Remaining works ${formatShortBr(evm.remainingWork)} + forecasted price adjustment ${formatShortBr(priceAdjustmentForecast.forecastRemainingPa)} (${(priceAdjustmentForecast.projectedPaRate * 100).toFixed(1)}% trend).`
                : activeScenarioDetail.whenToUse}
            </p>
          </div>
        </div>
      )}

      {/* TAB 2: FORECASTS (EAC) + TARGET EFFICIENCY (TCPI) */}
      {activeTab === 'forecasts' && (
        <div className="space-y-5">
          <EacScenariosPanel
            evm={evm}
            evaluation={evaluation}
            activeScenario={selectedEacScenario}
            bottomUpEtcValue={bottomUpEtc}
            onSelectScenario={handleSelectEacScenario}
            onBottomUpEtcChange={handleBottomUpEtcChange}
            canPersist={!isReadonly && Boolean(onUpdateProject)}
            tcpiAlertThreshold={tcpiAlertThreshold}
            formatBr={formatBr}
          />
          <TcpiAnalysisPanel
            project={project}
            evm={evm}
            evaluation={evaluation}
            activeScenario={selectedEacScenario}
            onSelectScenario={handleSelectEacScenario}
            formatBr={formatBr}
          />
        </div>
      )}

      {/* TAB 3: TIME FORECAST (EAC_t & REMAINING TIME VIA EARNED SCHEDULE) */}
      {activeTab === 'time_forecast' && (
        <TimeForecastPanel evm={evm} evaluation={evaluation} />
      )}

      {/* TAB 4: DETAILS (METRICS TABLE | AUDIT & ACTIONS) */}
      {activeTab === 'details' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
            {(
              [
                { id: 'metrics', label: 'Calculation Table' },
                { id: 'audit', label: 'Audit & Actions' },
              ] as const
            ).map(v => (
              <button
                key={v.id}
                type="button"
                onClick={() => setDetailsView(v.id)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  detailsView === v.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          {detailsView === 'metrics' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  EVM Calculation Table
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Active: S{activeScenarioDetail.number} · {activeScenarioDetail.formula}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                      <th className="py-2.5 px-4 min-w-[190px]">Metric</th>
                      <th className="py-2.5 px-3 text-center w-24">Code</th>
                      <th className="py-2.5 px-4 min-w-[180px]">Formula</th>
                      <th className="py-2.5 px-4 text-right w-48">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Original Contract Amount</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">BAC</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">Original Contract</td>
                      <td className="py-2 px-4 text-right font-mono font-bold">{formatBr(BAC)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Revised Contract Amount</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">BUDGET</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">Revised Contract</td>
                      <td className="py-2 px-4 text-right font-mono font-bold">{formatBr(revisedBudget)}</td>
                    </tr>
                    {isOriginalBudgetExhausted && (
                      <>
                        <tr className="bg-amber-50/40 dark:bg-amber-950/20">
                          <td className="py-2 px-4 font-medium text-amber-900 dark:text-amber-200">Budget Ceiling (120%)</td>
                          <td className="py-2 px-3 text-center font-mono font-bold text-amber-800 dark:text-amber-300">CAP</td>
                          <td className="py-2 px-4 font-mono text-amber-800/80 dark:text-amber-300/80">1.20 &times; BAC</td>
                          <td className="py-2 px-4 text-right font-mono font-bold text-amber-800 dark:text-amber-300">{formatBr(budgetThreshold)}</td>
                        </tr>
                        <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-2 px-4 font-medium">Remaining Ceiling Funds</td>
                          <td className="py-2 px-3 text-center font-mono font-bold">REM</td>
                          <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">CAP &minus; AC</td>
                          <td className={`py-2 px-4 text-right font-mono font-bold ${remainingFundsThreshold >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                            {formatBr(remainingFundsThreshold)}
                          </td>
                        </tr>
                      </>
                    )}
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Planned Value ({plannedPct.toFixed(1)}%)</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">PV</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">BAC &times; Plan %</td>
                      <td className="py-2 px-4 text-right font-mono">{formatBr(PV)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Earned Value ({actualPct.toFixed(1)}%)</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">EV</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">BAC &times; Actual %</td>
                      <td className="py-2 px-4 text-right font-mono font-bold text-blue-700 dark:text-blue-400">{formatBr(EV)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Actual Cost (incl. 15% VAT)</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">AC</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">IPC + 15% VAT</td>
                      <td className="py-2 px-4 text-right font-mono font-semibold">{formatBr(AC)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Cost Variance</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">CV</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">EV &minus; AC</td>
                      <td className={`py-2 px-4 text-right font-mono font-bold ${CV >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>{formatBr(CV)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Schedule Variance</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">SV</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">EV &minus; PV</td>
                      <td className={`py-2 px-4 text-right font-mono font-bold ${SV >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>{formatBr(SV)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Cost / Schedule Indexes</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">CPI / SPI</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">EV/AC · EV/PV</td>
                      <td className="py-2 px-4 text-right font-mono font-bold">
                        <span className={getIndexTone(CPI)}>{CPI.toFixed(3)}</span>
                        <span className="text-slate-400 mx-1">/</span>
                        <span className={getIndexTone(SPI)}>{SPI.toFixed(3)}</span>
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Remaining Cost</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">ETC</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">EAC &minus; AC</td>
                      <td className="py-2 px-4 text-right font-mono font-semibold text-indigo-700 dark:text-indigo-400">{formatBr(ETC)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Estimate At Completion</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">EAC</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">{activeScenarioDetail.formula}</td>
                      <td className="py-2 px-4 text-right font-mono font-bold">{formatBr(EAC)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Variance At Completion</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">VAC</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">BAC &minus; EAC</td>
                      <td className={`py-2 px-4 text-right font-mono font-bold ${VAC >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>{formatBr(VAC)}</td>
                    </tr>
                    {isOriginalBudgetExhausted && (
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-2 px-4 font-medium">Ceiling Variance (120%)</td>
                        <td className="py-2 px-3 text-center font-mono font-bold">VAC-CAP</td>
                        <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">CAP &minus; EAC</td>
                        <td className={`py-2 px-4 text-right font-mono font-bold ${thresholdVac >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>{formatBr(thresholdVac)}</td>
                      </tr>
                    )}
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Price Adj. Forecast (Remaining)</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">PA-REM</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">(BAC&minus;EV) &times; {(priceAdjustmentForecast.projectedPaRate * 100).toFixed(1)}%</td>
                      <td className="py-2 px-4 text-right font-mono font-semibold text-blue-700 dark:text-blue-400">{formatBr(priceAdjustmentForecast.forecastRemainingPa)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">To-Complete Index ({primaryTcpiLabel})</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">TCPI</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">(BAC&minus;EV)/({primaryTcpiLabel}&minus;AC)</td>
                      <td className="py-2 px-4 text-right font-mono font-bold">
                        {primaryTcpi !== null ? primaryTcpi.toFixed(3) : 'N/A'}
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">To-Complete Index (EAC)</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">TCPI-EAC</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">(BAC&minus;EV)/(EAC&minus;AC)</td>
                      <td className="py-2 px-4 text-right font-mono font-bold">
                        {tcpiEac !== null ? tcpiEac.toFixed(3) : 'N/A'}
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Critical Ratio</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">CSI</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">CPI &times; SPI</td>
                      <td className={`py-2 px-4 text-right font-mono font-bold ${getIndexTone(evaluation.csi)}`}>{evaluation.csi.toFixed(3)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-medium">Weighted IEAC (0.8 / 0.2)</td>
                      <td className="py-2 px-3 text-center font-mono font-bold">IEAC</td>
                      <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">AC+(BAC&minus;EV)/(0.8CPI+0.2SPI)</td>
                      <td className="py-2 px-4 text-right font-mono font-bold text-indigo-700 dark:text-indigo-400">{formatBr(evaluation.ieacWeighted)}</td>
                    </tr>
                    {evaluation.es.available && (
                      <>
                        <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-2 px-4 font-medium">Earned Schedule / Time Var.</td>
                          <td className="py-2 px-3 text-center font-mono font-bold">ES / SV(t)</td>
                          <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">ES &minus; AT ({evaluation.es.atMonths.toFixed(1)} mo)</td>
                          <td className="py-2 px-4 text-right font-mono font-bold">
                            {evaluation.es.esMonths.toFixed(1)} mo ({evaluation.es.svtMonths >= 0 ? '+' : ''}{evaluation.es.svtMonths.toFixed(1)})
                          </td>
                        </tr>
                        <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-2 px-4 font-medium">Time Efficiency / Duration</td>
                          <td className="py-2 px-3 text-center font-mono font-bold">SPI(t) / IEAC(t)</td>
                          <td className="py-2 px-4 font-mono text-slate-500 dark:text-slate-400">ES/AT · PD/SPI(t)</td>
                          <td className="py-2 px-4 text-right font-mono font-bold">
                            {evaluation.es.spit !== null ? evaluation.es.spit.toFixed(3) : 'N/A'} ·{' '}
                            {evaluation.es.ieacTimeMonths !== null ? `${evaluation.es.ieacTimeMonths.toFixed(1)} mo` : 'N/A'}
                          </td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <EvmEvaluationPanel evm={evm} evaluation={evaluation} formatBr={formatBr} />
          )}
        </div>
      )}
    </div>
  );
}
