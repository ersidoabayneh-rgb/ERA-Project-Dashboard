import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Download,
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
import EacScenariosPanel from './EacScenariosPanel';
import TcpiAnalysisPanel from './TcpiAnalysisPanel';
import EvmEvaluationPanel from './EvmEvaluationPanel';

interface EvmViewProps {
  project: Project;
  onUpdateProject?: (updatedProject: Partial<Project>, actionDescription?: string) => void;
  isReadonly?: boolean;
  tcpiAlertThreshold?: number;
}

type EvmTab = 'overview' | 'evaluation' | 'scenarios' | 'tcpi' | 'breakdown';

const SCENARIO_SHORT_LABELS: Record<EacScenarioId, string> = {
  cpi_continues: '1. Current Trend',
  original_plan_resumes: '2. Original Plan',
  cost_and_schedule: '3. Cost & Schedule',
  bottom_up_etc: '4. Manual ETC',
};

function formatShortBr(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}Br. ${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}Br. ${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}Br. ${(abs / 1_000).toFixed(0)}K`;
  return `${sign}Br. ${abs.toFixed(0)}`;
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
  const [activeTab, setActiveTab] = useState<EvmTab>('overview');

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
    budgetThresholdAllowance,
    isOriginalBudgetExhausted,
    isBudgetThresholdExceeded,
    remainingFundsThreshold,
    thresholdVac,
    tcpiThreshold,
    plannedPct,
    actualPct,
    scheduleGapPct,
  } = evm;

  const activeScenarioDetail =
    evm.eacScenarios.find(s => s.id === selectedEacScenario) || evm.eacScenarios[0];
  const revisedBudget = evaluation.baselineDrift.revisedContractEtb;
  const thresholdUsedPct = budgetThreshold > 0 ? (AC / budgetThreshold) * 100 : 0;
  const formatBr = (v: number) => formatAccounting(v, 'Br.');

  // Overall plain-English health verdict
  const healthSummary = useMemo(() => {
    if (isOriginalBudgetExhausted) {
      if (isBudgetThresholdExceeded) {
        return {
          label: '120% Cap Breached',
          detail: 'Actual spending exceeds the 120% ceiling. Freeze unapproved spend.',
          tone: 'text-rose-700 dark:text-rose-400',
        };
      }
      if (EAC > budgetThreshold) {
        return {
          label: 'Budget Exhausted',
          detail: 'Forecast exceeds the 120% ceiling. Strict cost control required.',
          tone: 'text-rose-700 dark:text-rose-400',
        };
      }
      return {
        label: 'Watch 120% Ceiling',
        detail: 'Original budget is spent. Keep remaining work inside the 120% cap.',
        tone: 'text-amber-700 dark:text-amber-400',
      };
    }
    if (CPI >= 1.0 && SPI >= 1.0) {
      return {
        label: 'On Track',
        detail: 'Under budget and keeping pace with or ahead of schedule.',
        tone: 'text-emerald-700 dark:text-emerald-400',
      };
    }
    if (CPI >= 0.9 && SPI >= 0.9) {
      return {
        label: 'Watch Closely',
        detail: 'Minor variance in cost or schedule. Monitor monthly progress.',
        tone: 'text-amber-700 dark:text-amber-400',
      };
    }
    return {
      label: 'At Risk',
      detail: 'Significant cost overrun or schedule delay requires action.',
      tone: 'text-rose-700 dark:text-rose-400',
    };
  }, [isOriginalBudgetExhausted, isBudgetThresholdExceeded, EAC, budgetThreshold, CPI, SPI]);

  // Primary TCPI value shown on Overview (120% threshold when BAC exhausted, otherwise BAC)
  const primaryTcpi = isOriginalBudgetExhausted ? tcpiThreshold : tcpiBac;
  const primaryTcpiLabel = isOriginalBudgetExhausted ? '120% Cap' : 'Original Budget';
  const primaryTcpiMeaning =
    primaryTcpi === null
      ? isOriginalBudgetExhausted
        ? '120% cap breached'
        : 'Original budget exhausted'
      : primaryTcpi <= 1.0
      ? 'Achievable with current pace'
      : primaryTcpi <= tcpiAlertThreshold
      ? 'Slightly tighter cost control needed'
      : 'Hard to achieve without cost cuts';

  // Chart 1 data: Planned Value = Original Budget (BAC), Budget = Revised Contract Amount
  const comparisonChartData = useMemo(() => {
    const items = [
      { name: 'Planned', fullLabel: 'Planned Value (Original Budget)', value: BAC, fill: '#64748b' },
      { name: 'Earned', fullLabel: 'Earned Value (EV)', value: EV, fill: '#2563eb' },
      { name: 'Spent', fullLabel: 'Actual Cost (AC)', value: AC, fill: AC > EV ? '#e11d48' : '#059669' },
      { name: 'Budget', fullLabel: 'Budget (Revised Contract Amount)', value: revisedBudget, fill: '#334155' },
      {
        name: 'Forecast',
        fullLabel: `Forecast Total (EAC · S${activeScenarioDetail.number})`,
        value: EAC,
        fill: EAC > (isOriginalBudgetExhausted ? budgetThreshold : revisedBudget) ? '#dc2626' : '#4f46e5',
      },
    ];
    return items;
  }, [EV, AC, BAC, revisedBudget, EAC, activeScenarioDetail.number, isOriginalBudgetExhausted, budgetThreshold]);

  const handleExportCsv = () => {
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows: Array<[string, string, string]> = [
      ['Metric', 'Acronym', 'Value'],
      ['Budget (Revised Contract Amount)', 'REV-BAC', formatBr(revisedBudget)],
      ['Planned Value (Original Budget)', 'BAC', formatBr(BAC)],
      ...(isOriginalBudgetExhausted
        ? ([
            ['Budget Threshold (Original + 20%)', 'CAP (120%)', formatBr(budgetThreshold)],
            ['Remaining Threshold Funds', 'REM (120%)', formatBr(remainingFundsThreshold)],
          ] as Array<[string, string, string]>)
        : []),
      ['Planned Value to Date', 'PV (to date)', formatBr(PV)],
      ['Earned Value', 'EV', formatBr(EV)],
      ['Actual Cost (IPC + 15% VAT)', 'AC', formatBr(AC)],
      ['Cost Variance (EV - AC)', 'CV', formatBr(CV)],
      ['Schedule Variance (EV - PV)', 'SV', formatBr(SV)],
      ['Cost Performance Index (EV / AC)', 'CPI', CPI.toFixed(3)],
      ['Schedule Performance Index (EV / PV)', 'SPI', SPI.toFixed(3)],
      [`Estimate To Complete (Scenario ${activeScenarioDetail.number})`, 'ETC', formatBr(ETC)],
      [`Estimate At Completion (Scenario ${activeScenarioDetail.number})`, 'EAC', formatBr(EAC)],
      ['Variance At Completion (BAC - EAC)', 'VAC', formatBr(VAC)],
      ...(isOriginalBudgetExhausted
        ? ([['Threshold Variance At Completion (120% Cap - EAC)', 'VAC (120%)', formatBr(thresholdVac)]] as Array<[string, string, string]>)
        : []),
      ['To-Complete Performance Index (BAC)', 'TCPI (BAC)', tcpiBac !== null ? tcpiBac.toFixed(3) : 'N/A (Exhausted)'],
      ...(isOriginalBudgetExhausted
        ? ([['To-Complete Performance Index (120% Cap)', 'TCPI (120%)', tcpiThreshold !== null ? tcpiThreshold.toFixed(3) : 'N/A (Cap Breached)']] as Array<[string, string, string]>)
        : []),
      ['To-Complete Performance Index (EAC)', 'TCPI (EAC)', tcpiEac !== null ? tcpiEac.toFixed(3) : 'N/A (Exhausted)'],
      ['', '', ''],
      ['Professional EVM Evaluation', 'Code', 'Result'],
      ['Executive Evaluation Verdict', 'VERDICT', evaluation.verdict.rating],
      ['Critical Ratio (CPI x SPI)', 'CSI', evaluation.csi.toFixed(3)],
      ['Composite Index (0.8 CPI + 0.2 SPI)', 'CI-W', evaluation.weightedIndex.toFixed(3)],
      ['Weighted Independent EAC', 'IEAC (0.8/0.2)', formatBr(evaluation.ieacWeighted)],
      ['Standard Cost Variance % (CV / EV)', 'CV%', `${evaluation.cvPctEv.toFixed(2)}%`],
      ['Standard Schedule Variance % (SV / PV)', 'SV%', `${evaluation.svPctPv.toFixed(2)}%`],
      ['Spent vs. Earned Gap (% BAC)', 'AC%-EV%', `${evaluation.burnGapPct.toFixed(2)} pts`],
      ['CPI Stability (Christensen Rule)', 'CPI-STAB', evaluation.cpiStability.label],
      ['Earned Schedule (Months)', 'ES', evaluation.es.available ? evaluation.es.esMonths.toFixed(2) : 'N/A'],
      ['Actual Time (Months)', 'AT', evaluation.es.available ? evaluation.es.atMonths.toFixed(2) : 'N/A'],
      ['Schedule Variance Time (Months)', 'SV(t)', evaluation.es.available ? evaluation.es.svtMonths.toFixed(2) : 'N/A'],
      ['Time-Based SPI', 'SPI(t)', evaluation.es.spit !== null ? evaluation.es.spit.toFixed(3) : 'N/A'],
      ['Forecast Total Duration (Months)', 'IEAC(t)', evaluation.es.ieacTimeMonths !== null ? evaluation.es.ieacTimeMonths.toFixed(2) : 'N/A'],
      ['To-Complete Schedule Index (Orig.)', 'TSPI', evaluation.es.tspiOriginal !== null ? evaluation.es.tspiOriginal.toFixed(3) : 'N/A'],
      ['', '', ''],
      ['EAC Scenario Comparison', 'Formula', 'EAC (ETB)'],
      ...evm.eacScenarios.map(s => [`${s.number}. ${s.title}`, s.formula, formatBr(s.eac)] as [string, string, string]),
      ['', '', ''],
      ['Audit Diagnostics', 'Status', 'Finding'],
      ...evaluation.diagnostics.map(d => [d.title, d.severity.toUpperCase(), d.finding] as [string, string, string]),
      ['', '', ''],
      ['Recommended Actions', 'Priority', 'Action'],
      ...evaluation.actions.map(a => [a.area, a.priority, a.action] as [string, string, string]),
    ];

    const csv = rows.map(r => r.map(esc).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EVM_Summary_${(project.name || project.id || 'Project').replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Progress bar ratios
  const earnedRatio = BAC > 0 ? Math.min(1, EV / BAC) : 0;
  const plannedRatio = BAC > 0 ? Math.min(1, PV / BAC) : 0;
  const spendCeiling = isOriginalBudgetExhausted ? budgetThreshold : BAC;
  const spendRatio = spendCeiling > 0 ? Math.min(1, AC / spendCeiling) : 0;
  const forecastRatio = spendCeiling > 0 ? Math.min(1, EAC / spendCeiling) : 0;

  return (
    <div className="space-y-5 text-sm text-slate-800 dark:text-slate-100">
      {/* Page Header & View Tabs */}
      <div className="flex flex-col gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Earned Value Management
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
              <span>Budget (Revised Contract): {formatBr(revisedBudget)}</span>
              <span aria-hidden="true">·</span>
              <span>Planned Value (Original Budget): {formatBr(BAC)}</span>
              <span aria-hidden="true">·</span>
              <span>
                Progress: {actualPct.toFixed(1)}% actual vs {plannedPct.toFixed(1)}% planned
              </span>
              <span aria-hidden="true">·</span>
              <span>Active Forecast: {SCENARIO_SHORT_LABELS[selectedEacScenario]}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="self-start md:self-auto px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        {/* Clean Single-Row Segmented Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit max-w-full overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'evaluation', label: 'Evaluation' },
              { id: 'scenarios', label: 'Forecast Scenarios (EAC)' },
              { id: 'tcpi', label: 'Performance Target (TCPI)' },
              { id: 'breakdown', label: 'Full Breakdown' },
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

      {/* Compact 120% Budget Ceiling Alert (only shown when Original BAC is exhausted) */}
      {isOriginalBudgetExhausted && (
        <div
          className={`p-4 rounded-xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            isBudgetThresholdExceeded
              ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/80 text-rose-950 dark:text-rose-100'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100'
          }`}
        >
          <div className="flex items-start gap-3">
            {isBudgetThresholdExceeded ? (
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <div className="text-sm font-bold">
                {isBudgetThresholdExceeded
                  ? '120% Budget Ceiling Breached — Cost Freeze Active'
                  : 'Original Budget Exhausted — Monitoring 120% Ceiling'}
              </div>
              <p className="text-xs opacity-90 tabular-nums">
                Spent {formatBr(AC)} (+{formatBr(AC - BAC)} over original {formatBr(BAC)}). Ceiling is{' '}
                <strong>{formatBr(budgetThreshold)}</strong> (original + {formatBr(budgetThresholdAllowance)}).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-6 text-xs font-mono tabular-nums shrink-0">
            <div>
              <div className="font-sans text-[11px] opacity-75">Ceiling Used</div>
              <div className="text-sm font-bold">{thresholdUsedPct.toFixed(1)}%</div>
            </div>
            <div>
              <div className="font-sans text-[11px] opacity-75">
                {remainingFundsThreshold >= 0 ? 'Headroom Left' : 'Over Ceiling'}
              </div>
              <div
                className={`text-sm font-bold ${
                  remainingFundsThreshold > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatBr(remainingFundsThreshold)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: SIMPLIFIED EXECUTIVE OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* 4-Metric Headline Strip (Single Surface, Hairline Dividers) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Project Evaluation
              </div>
              <div
                className={`text-xl font-bold tracking-tight mt-1.5 ${
                  evaluation.verdict.tone === 'good'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : evaluation.verdict.tone === 'watch'
                    ? 'text-amber-700 dark:text-amber-400'
                    : evaluation.verdict.tone === 'risk'
                    ? 'text-orange-700 dark:text-orange-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {evaluation.verdict.rating}
              </div>
              <div className="flex items-center justify-between gap-2 mt-2 text-xs tabular-nums">
                <span className="text-slate-500 dark:text-slate-400">
                  CSI: <strong className="font-mono text-slate-800 dark:text-slate-200">{evaluation.csi.toFixed(3)}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('evaluation')}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Full Evaluation
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Cost Efficiency (CPI)
              </div>
              <div className="flex items-baseline gap-2.5 mt-1.5">
                <span className={`text-2xl font-bold font-mono tabular-nums ${getIndexTone(CPI)}`}>
                  {CPI.toFixed(3)}
                </span>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {CPI >= 1.0 ? 'Under Budget' : CPI >= 0.9 ? 'Borderline' : 'Over Budget'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 tabular-nums">
                Br. {CPI.toFixed(2)} earned per Br. 1.00 spent
              </p>
            </div>

            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Schedule Efficiency (SPI)
              </div>
              <div className="flex items-baseline gap-2.5 mt-1.5">
                <span className={`text-2xl font-bold font-mono tabular-nums ${getIndexTone(SPI)}`}>
                  {SPI.toFixed(3)}
                </span>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {SPI >= 1.0 ? 'On Schedule' : SPI >= 0.9 ? 'Minor Delay' : 'Delayed'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 tabular-nums">
                {evaluation.es.available && evaluation.es.spit !== null
                  ? `SPI(t) ${evaluation.es.spit.toFixed(3)} · ${evaluation.es.svtMonths >= 0 ? '+' : ''}${evaluation.es.svtMonths.toFixed(1)} mo`
                  : `${Math.round(SPI * 100)}% of planned schedule achieved`}
              </p>
            </div>

            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Forecast Final Cost (EAC)
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
                {formatShortBr(EAC)}
              </div>
              <div className="flex items-center justify-between gap-2 mt-2">
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    VAC >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {VAC >= 0 ? `Save ${formatShortBr(VAC)}` : `Overrun ${formatShortBr(Math.abs(VAC))}`}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('scenarios')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Compare
                </button>
              </div>
            </div>
          </div>

          {/* 2-Column Visual Comparison + Key Progress Bars */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left: Bar Chart */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Budget vs. Earned vs. Spent
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Planned = Original Budget · Budget = Revised Contract Amount (ETB)
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {SCENARIO_SHORT_LABELS[selectedEacScenario]}
                </span>
              </div>

              <div className="h-[260px] w-full min-w-0 flex-1">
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
                      tickFormatter={(val: number) => formatShortBr(val).replace('Br. ', '')}
                      tick={{ fill: '#64748b', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={62}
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

            {/* Right: Simple Progress Bars + Variances */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Where the Project Stands
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Plain-language progress against original budget
                </p>
              </div>

              <div className="space-y-5 flex-1 flex flex-col justify-center">
                {/* Bar 1: Physical Work Earned vs Planned */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Work Completed (EV)
                    </span>
                    <span className="font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400">
                      {actualPct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="relative h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                      style={{ width: `${Math.min(100, earnedRatio * 100)}%` }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-700 dark:bg-slate-200"
                      style={{ left: `${Math.min(99.5, plannedRatio * 100)}%` }}
                      title={`Planned: ${plannedPct.toFixed(1)}%`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{formatShortBr(EV)} earned of {formatShortBr(PV)} planned</span>
                    <span
                      className={`font-semibold ${
                        SV >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {SV >= 0 ? '+' : ''}{formatShortBr(SV)} SV
                    </span>
                  </div>
                </div>

                {/* Bar 2: Actual Spent vs Budget */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Money Spent (AC)
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {spendCeiling > 0 ? ((AC / spendCeiling) * 100).toFixed(1) : '0.0'}% of{' '}
                      {isOriginalBudgetExhausted ? '120% cap' : 'budget'}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${getBarColor(AC / Math.max(1, BAC), isBudgetThresholdExceeded)}`}
                      style={{ width: `${Math.min(100, spendRatio * 100)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{formatShortBr(AC)} certified (incl. VAT)</span>
                    <span
                      className={`font-semibold ${
                        CV >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {CV >= 0 ? '+' : ''}{formatShortBr(CV)} CV
                    </span>
                  </div>
                </div>

                {/* Bar 3: Forecast Final vs Budget */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Expected Total at Finish (EAC)
                    </span>
                    <span className="font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-400">
                      {formatShortBr(EAC)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        EAC > spendCeiling
                          ? 'bg-rose-600 dark:bg-rose-500'
                          : 'bg-indigo-600 dark:bg-indigo-500'
                      }`}
                      style={{ width: `${Math.min(100, forecastRatio * 100)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>Remaining cost (ETC): {formatShortBr(ETC)}</span>
                    <span
                      className={`font-semibold ${
                        VAC >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {VAC >= 0 ? '+' : ''}{formatShortBr(VAC)} VAC
                    </span>
                  </div>
                </div>
              </div>

              {/* Quiet TCPI Link Row */}
              <div className="pt-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <span className="text-slate-500 dark:text-slate-400">
                    Required efficiency ({primaryTcpiLabel}):{' '}
                  </span>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      primaryTcpi === null || primaryTcpi > tcpiAlertThreshold
                        ? 'text-rose-700 dark:text-rose-400'
                        : primaryTcpi > 1.0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {primaryTcpi !== null ? primaryTcpi.toFixed(3) : 'Exhausted'}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400"> — {primaryTcpiMeaning}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('tcpi')}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Details <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Quick Scenario Switcher + Plain-English Takeaways */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Key Takeaways
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Switch forecast assumption to update totals across the page
                </p>
              </div>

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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs leading-relaxed">
              <div>
                <div className="font-bold text-slate-900 dark:text-white mb-1">Schedule</div>
                <p className="text-slate-600 dark:text-slate-300 tabular-nums">
                  Actual progress is <strong>{actualPct.toFixed(1)}%</strong> compared to{' '}
                  <strong>{plannedPct.toFixed(1)}%</strong> planned (
                  {scheduleGapPct >= 0 ? `+${scheduleGapPct.toFixed(1)}% ahead` : `${scheduleGapPct.toFixed(1)}% behind`}
                  ). Schedule variance is{' '}
                  <strong className={SV >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                    {formatBr(SV)}
                  </strong>
                  .
                </p>
              </div>
              <div>
                <div className="font-bold text-slate-900 dark:text-white mb-1">Cost</div>
                <p className="text-slate-600 dark:text-slate-300 tabular-nums">
                  Spent <strong>{formatBr(AC)}</strong> (IPC + 15% VAT) to deliver{' '}
                  <strong>{formatBr(EV)}</strong> of completed work. Cost variance is{' '}
                  <strong className={CV >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                    {formatBr(CV)}
                  </strong>{' '}
                  ({CV >= 0 ? 'under budget' : 'over budget'}).
                </p>
              </div>
              <div>
                <div className="font-bold text-slate-900 dark:text-white mb-1">Forecast</div>
                <p className="text-slate-600 dark:text-slate-300 tabular-nums">
                  Using <strong>{activeScenarioDetail.title}</strong>, expected final cost is{' '}
                  <strong>{formatBr(EAC)}</strong> with <strong>{formatBr(ETC)}</strong> remaining to finish (
                  <strong className={VAC >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                    {VAC >= 0 ? `${formatBr(VAC)} under BAC` : `${formatBr(Math.abs(VAC))} over BAC`}
                  </strong>
                  ).
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PROFESSIONAL EVM PROJECT EVALUATION */}
      {activeTab === 'evaluation' && (
        <EvmEvaluationPanel
          evm={evm}
          evaluation={evaluation}
          formatBr={formatBr}
        />
      )}

      {/* TAB 3: FORECAST SCENARIOS (EAC) */}
      {activeTab === 'scenarios' && (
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
      )}

      {/* TAB 4: PERFORMANCE TARGET (TCPI) */}
      {activeTab === 'tcpi' && (
        <TcpiAnalysisPanel
          project={project}
          evm={evm}
          evaluation={evaluation}
          activeScenario={selectedEacScenario}
          onSelectScenario={handleSelectEacScenario}
          formatBr={formatBr}
        />
      )}

      {/* TAB 4: FULL BREAKDOWN TABLE */}
      {activeTab === 'breakdown' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Complete EVM Calculations
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Every factor, formula, plain meaning, and current Birr value
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Active Forecast: Scenario {activeScenarioDetail.number} · {activeScenarioDetail.formula}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                  <th className="py-2.5 px-4 min-w-[200px]">Metric</th>
                  <th className="py-2.5 px-3 text-center w-28">Code</th>
                  <th className="py-2.5 px-4 min-w-[220px]">Plain Meaning</th>
                  <th className="py-2.5 px-4 min-w-[160px]">Formula</th>
                  <th className="py-2.5 px-4 text-right w-48">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                <tr className="bg-slate-50/60 dark:bg-slate-800/30">
                  <td colSpan={5} className="py-2 px-4 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    Baseline &amp; Progress
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">
                    Budget At Completion
                    {isOriginalBudgetExhausted && (
                      <span className="ml-2 text-[11px] font-semibold text-rose-600 dark:text-rose-400">Exhausted</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">BAC</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Original approved contract amount</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">Original Contract</td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold">{formatBr(BAC)}</td>
                </tr>
                {isOriginalBudgetExhausted && (
                  <>
                    <tr className="bg-amber-50/50 dark:bg-amber-950/20">
                      <td className="py-2.5 px-4 font-medium text-amber-900 dark:text-amber-200">Budget Threshold (120%)</td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-amber-800 dark:text-amber-300">CAP</td>
                      <td className="py-2.5 px-4 text-amber-900/80 dark:text-amber-200/80">Original contract plus 20% ceiling</td>
                      <td className="py-2.5 px-4 font-mono text-amber-800/80 dark:text-amber-300/80">1.20 &times; BAC</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-amber-800 dark:text-amber-300">{formatBr(budgetThreshold)}</td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Remaining Ceiling Funds</td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold">REM</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Money left under the 120% cap</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">CAP &minus; AC</td>
                      <td className={`py-2.5 px-4 text-right font-mono font-bold ${remainingFundsThreshold >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                        {formatBr(remainingFundsThreshold)}
                      </td>
                    </tr>
                  </>
                )}
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Budget (Revised Contract Amount)</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">BUDGET</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Current revised contract amount (incl. approved variations)</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">Revised Contract</td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">{formatBr(revisedBudget)}</td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Planned Value to Date</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">PV</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Cumulative scheduled value earned to date ({plannedPct.toFixed(1)}% of Original Budget)</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">BAC &times; Plan %</td>
                  <td className="py-2.5 px-4 text-right font-mono">{formatBr(PV)}</td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Earned Value</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">EV</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Value of work actually finished ({actualPct.toFixed(1)}%)</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">BAC &times; Actual %</td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold text-blue-700 dark:text-blue-400">{formatBr(EV)}</td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Actual Cost</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">AC</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Certified IPC to date plus 15% VAT</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">IPC + 15% VAT</td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold">{formatBr(AC)}</td>
                </tr>

                <tr className="bg-slate-50/60 dark:bg-slate-800/30">
                  <td colSpan={5} className="py-2 px-4 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    Variances &amp; Efficiency Indexes
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Cost Variance</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">CV</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Positive means under budget</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">EV &minus; AC</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${CV >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {formatBr(CV)}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Schedule Variance</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">SV</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Positive means ahead of schedule</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">EV &minus; PV</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${SV >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {formatBr(SV)}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Cost Performance Index</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">CPI</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Value earned per Br. 1.00 spent (1.0+ is good)</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">EV / AC</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${getIndexTone(CPI)}`}>{CPI.toFixed(3)}</td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Schedule Performance Index</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">SPI</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Pace vs. planned schedule (1.0+ is on track)</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">EV / PV</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${getIndexTone(SPI)}`}>{SPI.toFixed(3)}</td>
                </tr>

                <tr className="bg-slate-50/60 dark:bg-slate-800/30">
                  <td colSpan={5} className="py-2 px-4 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    Forecast &amp; Efficiency Targets
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Estimate To Complete</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">ETC</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Expected cost still needed to finish</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">EAC &minus; AC</td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold text-indigo-700 dark:text-indigo-400">{formatBr(ETC)}</td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Estimate At Completion</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">EAC</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Expected total cost at finish (Scenario {activeScenarioDetail.number})</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">{activeScenarioDetail.formula}</td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">{formatBr(EAC)}</td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Variance At Completion</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">VAC</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Projected savings (+) or overrun (&minus;) vs. BAC</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">BAC &minus; EAC</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${VAC >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {formatBr(VAC)}
                  </td>
                </tr>
                {isOriginalBudgetExhausted && (
                  <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Ceiling Variance At Completion</td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold">VAC (120%)</td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Margin vs. 120% budget ceiling</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">CAP &minus; EAC</td>
                    <td className={`py-2.5 px-4 text-right font-mono font-bold ${thresholdVac >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {formatBr(thresholdVac)}
                    </td>
                  </tr>
                )}
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">TCPI (Original Budget)</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">TCPI (BAC)</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Efficiency needed to finish inside BAC</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">(BAC&minus;EV)/(BAC&minus;AC)</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${tcpiBac === null || tcpiBac > tcpiAlertThreshold ? 'text-rose-700 dark:text-rose-400' : tcpiBac > 1.0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    {tcpiBac !== null ? tcpiBac.toFixed(3) : 'N/A (Exhausted)'}
                  </td>
                </tr>
                {isOriginalBudgetExhausted && (
                  <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">TCPI (120% Ceiling)</td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold">TCPI (120%)</td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Efficiency needed to stay under 120% cap</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">(BAC&minus;EV)/(CAP&minus;AC)</td>
                    <td className={`py-2.5 px-4 text-right font-mono font-bold ${tcpiThreshold === null || tcpiThreshold > tcpiAlertThreshold ? 'text-rose-700 dark:text-rose-400' : tcpiThreshold > 1.0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {tcpiThreshold !== null ? tcpiThreshold.toFixed(3) : 'N/A (Breached)'}
                    </td>
                  </tr>
                )}
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">TCPI (Selected Forecast)</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">TCPI (EAC)</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Efficiency needed to hit selected EAC</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">(BAC&minus;EV)/(EAC&minus;AC)</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${tcpiEac === null || tcpiEac > tcpiAlertThreshold ? 'text-rose-700 dark:text-rose-400' : tcpiEac > 1.0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    {tcpiEac !== null ? tcpiEac.toFixed(3) : 'N/A (Exhausted)'}
                  </td>
                </tr>

                <tr className="bg-slate-50/60 dark:bg-slate-800/30">
                  <td colSpan={5} className="py-2 px-4 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    Professional Evaluation &amp; Earned Schedule (PMI / Lipke)
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Critical Ratio (Cost-Schedule Index)</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">CSI</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Combined cost &amp; schedule health (&ge;1.0 healthy)</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">CPI &times; SPI</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${getIndexTone(evaluation.csi)}`}>
                    {evaluation.csi.toFixed(3)}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Weighted IEAC (0.8 / 0.2)</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">IEAC</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Independent cost forecast weighting CPI 80% / SPI 20%</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">AC+(BAC&minus;EV)/(0.8CPI+0.2SPI)</td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold text-indigo-700 dark:text-indigo-400">
                    {formatBr(evaluation.ieacWeighted)}
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Cost Variance % (PMI)</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">CV%</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Variance as % of earned work value</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">(EV&minus;AC) / EV &times; 100</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${evaluation.cvPctEv >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {evaluation.cvPctEv >= 0 ? '+' : ''}{evaluation.cvPctEv.toFixed(2)}%
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Schedule Variance % (PMI)</td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold">SV%</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Schedule variance as % of planned value</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">(EV&minus;PV) / PV &times; 100</td>
                  <td className={`py-2.5 px-4 text-right font-mono font-bold ${evaluation.svPctPv >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {evaluation.svPctPv >= 0 ? '+' : ''}{evaluation.svPctPv.toFixed(2)}%
                  </td>
                </tr>
                {evaluation.es.available && (
                  <>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Earned Schedule</td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold">ES</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Baseline months equivalent to work earned (AT: {evaluation.es.atMonths.toFixed(1)} mo)</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">Interp(EV on PV)</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-blue-700 dark:text-blue-400">
                        {evaluation.es.esMonths.toFixed(1)} mo
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Schedule Variance (Time)</td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold">SV(t)</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Calendar months ahead (+) or behind (&minus;) plan</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">ES &minus; AT</td>
                      <td className={`py-2.5 px-4 text-right font-mono font-bold ${evaluation.es.svtMonths >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                        {evaluation.es.svtMonths >= 0 ? '+' : ''}{evaluation.es.svtMonths.toFixed(1)} mo
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Schedule Performance Index (Time)</td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold">SPI(t)</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Accurate near completion when classic SPI converges to 1.0</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">ES / AT</td>
                      <td className={`py-2.5 px-4 text-right font-mono font-bold ${getIndexTone(evaluation.es.spit ?? 0)}`}>
                        {evaluation.es.spit !== null ? evaluation.es.spit.toFixed(3) : 'N/A'}
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">Forecast Duration</td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold">IEAC(t)</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Estimated total months to finish (PD: {evaluation.es.pdMonths.toFixed(1)} mo)</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">PD / SPI(t)</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {evaluation.es.ieacTimeMonths !== null ? `${evaluation.es.ieacTimeMonths.toFixed(1)} mo` : 'N/A'}
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">To-Complete Schedule Index</td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold">TSPI</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">Pace required to meet original completion date</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">(PD&minus;ES)/(PD&minus;AT)</td>
                      <td className={`py-2.5 px-4 text-right font-mono font-bold ${evaluation.es.tspiOriginal === null ? 'text-rose-700 dark:text-rose-400' : evaluation.es.tspiOriginal <= 1.0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                        {evaluation.es.tspiOriginal !== null ? evaluation.es.tspiOriginal.toFixed(3) : 'Past Due'}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
