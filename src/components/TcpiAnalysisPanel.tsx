import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Project } from '../types';
import { EacScenarioId, EvmMetrics } from '../lib/evmCalculations';
import { EvmProfessionalEvaluation } from '../lib/evmEvaluation';

interface TcpiAnalysisPanelProps {
  project: Project;
  evm: EvmMetrics;
  evaluation?: EvmProfessionalEvaluation;
  activeScenario: EacScenarioId;
  onSelectScenario: (scenario: EacScenarioId) => void;
  formatBr: (v: number) => string;
}

interface TcpiEvaluation {
  value: number | null;
  remainingWork: number;
  remainingFunds: number;
  thresholdRule: 'equal' | 'greater' | 'less' | 'complete' | 'exhausted';
  thresholdText: string;
  judgmentLabel: string;
  judgmentTone: 'favorable' | 'realistic' | 'caution' | 'critical';
  efficiencyGap: number | null;
}

function evaluateTcpiTarget(
  targetName: string,
  targetAmount: number,
  EV: number,
  AC: number,
  BAC: number,
  options?: {
    isThresholdMode?: boolean;
    budgetThreshold?: number;
    formatBr?: (v: number) => string;
  }
): TcpiEvaluation {
  const remainingWork = Math.max(0, BAC - EV);
  const remainingFunds = targetAmount - AC;
  const isThresholdMode = Boolean(options?.isThresholdMode);
  const budgetThreshold = options?.budgetThreshold ?? BAC * 1.2;
  const fmt = options?.formatBr ?? ((v: number) => v.toLocaleString());

  if (remainingWork <= 1) {
    return {
      value: 0,
      remainingWork: 0,
      remainingFunds,
      thresholdRule: 'complete',
      thresholdText: isThresholdMode
        ? remainingFunds >= 0
          ? `Baseline scope is complete with ${fmt(remainingFunds)} left under the 120% ceiling for closeout.`
          : `Baseline scope is complete, but spend exceeds the 120% ceiling by ${fmt(Math.abs(remainingFunds))}.`
        : 'All planned baseline value has been earned. Focus on final account closeout.',
      judgmentLabel: isThresholdMode
        ? remainingFunds >= 0
          ? 'Closeout Control'
          : '120% Cap Breached'
        : 'Scope Complete',
      judgmentTone: isThresholdMode ? (remainingFunds >= 0 ? 'caution' : 'critical') : 'favorable',
      efficiencyGap: null,
    };
  }

  if (remainingFunds <= 0) {
    return {
      value: null,
      remainingWork,
      remainingFunds,
      thresholdRule: 'exhausted',
      thresholdText: isThresholdMode
        ? `The 120% ceiling (${fmt(budgetThreshold)}) is exhausted. Freeze unapproved spend and audit all IPCs.`
        : `${targetName} is already exhausted. Monitor remaining work against the 120% ceiling (${fmt(budgetThreshold)}).`,
      judgmentLabel: isThresholdMode ? 'Cap Breached' : 'Budget Exhausted',
      judgmentTone: 'critical',
      efficiencyGap: null,
    };
  }

  const tcpi = remainingWork / remainingFunds;
  const efficiencyGap = tcpi - 1.0;

  if (Math.abs(tcpi - 1.0) <= 0.005) {
    return {
      value: tcpi,
      remainingWork,
      remainingFunds,
      thresholdRule: 'equal',
      thresholdText: 'Remaining work must proceed at the exact planned cost efficiency (1.000).',
      judgmentLabel: isThresholdMode ? 'Tight Margin' : 'Realistic',
      judgmentTone: isThresholdMode ? 'caution' : 'realistic',
      efficiencyGap,
    };
  }

  if (tcpi < 1.0) {
    return {
      value: tcpi,
      remainingWork,
      remainingFunds,
      thresholdRule: 'less',
      thresholdText: isThresholdMode
        ? 'Manageable inside the 120% ceiling if strict spending and variation controls stay active.'
        : 'There is budget headroom; remaining work can finish comfortably inside this target.',
      judgmentLabel: isThresholdMode ? 'Controllable' : 'Achievable',
      judgmentTone: isThresholdMode ? 'realistic' : 'favorable',
      efficiencyGap,
    };
  }

  const pctGap = `${(efficiencyGap * 100).toFixed(1)}%`;
  if (tcpi <= 1.03) {
    return {
      value: tcpi,
      remainingWork,
      remainingFunds,
      thresholdRule: 'greater',
      thresholdText: `Needs slightly higher efficiency (+${pctGap}) than planned to stay inside this target.`,
      judgmentLabel: isThresholdMode ? 'Tight Margin' : 'Realistic',
      judgmentTone: isThresholdMode ? 'caution' : 'realistic',
      efficiencyGap,
    };
  }
  if (tcpi <= 1.15) {
    return {
      value: tcpi,
      remainingWork,
      remainingFunds,
      thresholdRule: 'greater',
      thresholdText: `Requires ${pctGap} better cost efficiency on remaining work. Active cost cuts are needed.`,
      judgmentLabel: 'Challenging',
      judgmentTone: 'caution',
      efficiencyGap,
    };
  }
  return {
    value: tcpi,
    remainingWork,
    remainingFunds,
    thresholdRule: 'greater',
    thresholdText: `Requires a ${pctGap} efficiency jump above plan, which is unlikely without scope changes or formal re-baselining.`,
    judgmentLabel: 'High Risk',
    judgmentTone: 'critical',
    efficiencyGap,
  };
}

export default function TcpiAnalysisPanel({
  evm,
  evaluation,
  activeScenario,
  onSelectScenario,
  formatBr,
}: TcpiAnalysisPanelProps) {
  const {
    BAC,
    EV,
    AC,
    EAC,
    eacScenarios,
    budgetThreshold,
    isOriginalBudgetExhausted,
    isBudgetThresholdExceeded,
    remainingFundsThreshold,
  } = evm;

  const activeScenarioObj = eacScenarios.find(s => s.id === activeScenario) || eacScenarios[0];
  const activeEacExceedsThreshold = isOriginalBudgetExhausted && EAC > budgetThreshold;

  const primaryEval = useMemo(
    () =>
      isOriginalBudgetExhausted
        ? evaluateTcpiTarget('120% Budget Ceiling', budgetThreshold, EV, AC, BAC, {
            isThresholdMode: true,
            budgetThreshold,
            formatBr,
          })
        : evaluateTcpiTarget('Original Budget (BAC)', BAC, EV, AC, BAC, {
            budgetThreshold,
            formatBr,
          }),
    [isOriginalBudgetExhausted, budgetThreshold, BAC, EV, AC, formatBr]
  );

  const eacEval = useMemo(() => {
    const base = evaluateTcpiTarget('Selected Forecast (EAC)', EAC, EV, AC, BAC, {
      budgetThreshold,
      formatBr,
    });
    if (!isOriginalBudgetExhausted || !activeEacExceedsThreshold) return base;
    return {
      ...base,
      judgmentLabel: 'Exceeds 120% Cap',
      judgmentTone: 'critical' as const,
      thresholdText: `Selected forecast exceeds the 120% ceiling by ${formatBr(EAC - budgetThreshold)}. Trim remaining costs to stay within the cap.`,
    };
  }, [EAC, EV, AC, BAC, budgetThreshold, formatBr, isOriginalBudgetExhausted, activeEacExceedsThreshold]);

  const summary = useMemo(() => {
    if (isOriginalBudgetExhausted) {
      if (isBudgetThresholdExceeded) {
        return {
          headline: 'Freeze spending — 120% ceiling breached',
          tone: 'critical' as const,
          text: `Actual cost exceeds the 120% ceiling (${formatBr(budgetThreshold)}) by ${formatBr(AC - budgetThreshold)}.`,
        };
      }
      if (activeEacExceedsThreshold) {
        return {
          headline: 'Cost cuts required to stay within 120% ceiling',
          tone: 'critical' as const,
          text: `Selected EAC (${formatBr(EAC)}) exceeds the 120% cap. Remaining headroom is ${formatBr(Math.max(0, remainingFundsThreshold))}.`,
        };
      }
      return {
        headline: 'Monitor remaining headroom inside 120% ceiling',
        tone: primaryEval.judgmentTone,
        text: `${formatBr(Math.max(0, remainingFundsThreshold))} remains under the 120% cap (${formatBr(budgetThreshold)}). Required TCPI: ${primaryEval.value !== null ? primaryEval.value.toFixed(3) : 'N/A'}.`,
      };
    }

    if (primaryEval.value !== null && primaryEval.value <= 1.0) {
      return {
        headline: 'On track to finish within original budget',
        tone: 'favorable' as const,
        text: `Remaining work needs ${primaryEval.value.toFixed(3)} efficiency (at or below the 1.000 planned baseline).`,
      };
    }
    if (primaryEval.judgmentTone === 'realistic' || primaryEval.judgmentTone === 'caution') {
      return {
        headline: 'Tighter cost discipline needed to hold original budget',
        tone: primaryEval.judgmentTone,
        text: `Original budget needs ${primaryEval.value !== null ? primaryEval.value.toFixed(3) : 'N/A'} efficiency. Under Scenario ${activeScenarioObj.number}, EAC is ${formatBr(EAC)}.`,
      };
    }
    return {
      headline: 'Original budget unlikely without formal re-baselining',
      tone: 'critical' as const,
      text: `TCPI to BAC (${primaryEval.value !== null ? primaryEval.value.toFixed(3) : 'Exhausted'}) is too high. Track delivery against revised EAC (${formatBr(EAC)}).`,
    };
  }, [
    isOriginalBudgetExhausted,
    isBudgetThresholdExceeded,
    activeEacExceedsThreshold,
    primaryEval,
    AC,
    EAC,
    budgetThreshold,
    remainingFundsThreshold,
    activeScenarioObj.number,
    formatBr,
  ]);

  const toneText = (tone: TcpiEvaluation['judgmentTone']) =>
    tone === 'favorable'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'realistic'
      ? 'text-blue-700 dark:text-blue-400'
      : tone === 'caution'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-rose-700 dark:text-rose-400';

  const toneBar = (tone: TcpiEvaluation['judgmentTone']) =>
    tone === 'favorable'
      ? 'bg-emerald-600 dark:bg-emerald-500'
      : tone === 'realistic'
      ? 'bg-blue-600 dark:bg-blue-500'
      : tone === 'caution'
      ? 'bg-amber-500 dark:bg-amber-400'
      : 'bg-rose-600 dark:bg-rose-500';

  const maxBar = Math.max(1.5, primaryEval.value ?? 0, eacEval.value ?? 0);
  const barWidth = (v: number | null) =>
    v === null ? '100%' : v <= 0 ? '0%' : `${Math.min(100, Math.max(4, (v / maxBar) * 100))}%`;

  return (
    <div className="space-y-5 text-slate-800 dark:text-slate-100">
      {/* Summary Header & Scenario Switcher */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            {summary.tone === 'favorable' || summary.tone === 'realistic' ? (
              <CheckCircle2 className={`w-5 h-5 shrink-0 mt-0.5 ${toneText(summary.tone)}`} />
            ) : (
              <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${toneText(summary.tone)}`} />
            )}
            <div>
              <h3 className={`text-sm font-bold ${toneText(summary.tone)}`}>{summary.headline}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                {summary.text}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 self-start lg:self-auto">
            {eacScenarios.map(sc => (
              <button
                key={sc.id}
                type="button"
                onClick={() => onSelectScenario(sc.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeScenario === sc.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                S{sc.number}:{' '}
                {sc.id === 'cpi_continues'
                  ? 'Trend'
                  : sc.id === 'original_plan_resumes'
                  ? 'Orig. Plan'
                  : sc.id === 'cost_and_schedule'
                  ? 'CPI×SPI'
                  : 'Manual'}
              </button>
            ))}
          </div>
        </div>

        {/* Comparison Bars */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-xs tabular-nums">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {isOriginalBudgetExhausted ? 'To Meet 120% Ceiling' : 'To Meet Original Budget (BAC)'}
              </span>
              <span className={`font-mono font-bold ${toneText(primaryEval.judgmentTone)}`}>
                {primaryEval.value !== null ? primaryEval.value.toFixed(3) : 'Exhausted'}
              </span>
            </div>
            <div className="relative h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${toneBar(primaryEval.judgmentTone)}`}
                style={{ width: barWidth(primaryEval.value) }}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-slate-700 dark:bg-slate-200"
                style={{ left: `${(1.0 / maxBar) * 100}%` }}
                title="Planned baseline = 1.000"
              />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Baseline line marks 1.000 planned efficiency
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-xs tabular-nums">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                To Meet Selected Forecast (EAC · S{activeScenarioObj.number})
              </span>
              <span className={`font-mono font-bold ${toneText(eacEval.judgmentTone)}`}>
                {eacEval.value !== null ? eacEval.value.toFixed(3) : 'Exhausted'}
              </span>
            </div>
            <div className="relative h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${toneBar(eacEval.judgmentTone)}`}
                style={{ width: barWidth(eacEval.value) }}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-slate-700 dark:bg-slate-200"
                style={{ left: `${(1.0 / maxBar) * 100}%` }}
                title="Planned baseline = 1.000"
              />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Target EAC: {formatBr(EAC)}
            </div>
          </div>
        </div>
      </section>

      {/* Side-by-Side Target Details (Single Surface, Clean Hairline Divider) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        <div className="p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {isOriginalBudgetExhausted ? 'Target 1: 120% Budget Ceiling' : 'Target 1: Original Budget (BAC)'}
              </h4>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                {isOriginalBudgetExhausted
                  ? '(BAC − EV) / (1.20×BAC − AC)'
                  : '(BAC − EV) / (BAC − AC)'}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className={`text-2xl font-bold font-mono tabular-nums ${toneText(primaryEval.judgmentTone)}`}>
                {primaryEval.value !== null ? primaryEval.value.toFixed(3) : 'N/A'}
              </div>
              <div className={`text-xs font-semibold ${toneText(primaryEval.judgmentTone)}`}>
                {primaryEval.judgmentLabel}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {primaryEval.thresholdText}
          </p>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-3 text-xs tabular-nums">
            <div>
              <div className="text-slate-500 dark:text-slate-400">Work Remaining (BAC − EV)</div>
              <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                {formatBr(primaryEval.remainingWork)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-slate-500 dark:text-slate-400">
                {isOriginalBudgetExhausted ? 'Ceiling Funds Left' : 'Budget Funds Left'}
              </div>
              <div
                className={`font-mono font-bold mt-0.5 ${
                  primaryEval.remainingFunds <= 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatBr(primaryEval.remainingFunds)}
              </div>
            </div>
            {evaluation && (
              <>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Gap vs. Current CPI</div>
                  <div
                    className={`font-mono font-bold mt-0.5 ${
                      (isOriginalBudgetExhausted
                        ? evaluation.tcpiRealism.isThresholdRealistic
                        : evaluation.tcpiRealism.isBacRealistic)
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {(() => {
                      const gap = isOriginalBudgetExhausted
                        ? evaluation.tcpiRealism.thresholdGap
                        : evaluation.tcpiRealism.bacGap;
                      return gap !== null ? `${gap >= 0 ? '+' : ''}${gap.toFixed(3)}` : 'N/A';
                    })()}
                  </div>
                </div>
                <div className="text-right pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">PMI Realism Check</div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                    {(isOriginalBudgetExhausted
                      ? evaluation.tcpiRealism.isThresholdRealistic
                      : evaluation.tcpiRealism.isBacRealistic)
                      ? 'Realistic (≤ +0.10)'
                      : 'Exceeds +0.10 Band'}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Target 2: Selected Forecast (EAC)
              </h4>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                (BAC − EV) / (EAC − AC)
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className={`text-2xl font-bold font-mono tabular-nums ${toneText(eacEval.judgmentTone)}`}>
                {eacEval.value !== null ? eacEval.value.toFixed(3) : 'N/A'}
              </div>
              <div className={`text-xs font-semibold ${toneText(eacEval.judgmentTone)}`}>
                {eacEval.judgmentLabel}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {eacEval.thresholdText}
          </p>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-3 text-xs tabular-nums">
            <div>
              <div className="text-slate-500 dark:text-slate-400">Work Remaining (BAC − EV)</div>
              <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                {formatBr(eacEval.remainingWork)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-slate-500 dark:text-slate-400">Forecast Funds Left (EAC − AC)</div>
              <div
                className={`font-mono font-bold mt-0.5 ${
                  eacEval.remainingFunds <= 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatBr(eacEval.remainingFunds)}
              </div>
            </div>
            {evaluation?.es.available && (
              <>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Schedule Pace TSPI (Orig.)</div>
                  <div
                    className={`font-mono font-bold mt-0.5 ${
                      evaluation.es.tspiOriginal === null
                        ? 'text-rose-700 dark:text-rose-400'
                        : evaluation.es.tspiOriginal <= 1.0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {evaluation.es.tspiOriginal !== null ? evaluation.es.tspiOriginal.toFixed(3) : 'Past Due'}
                  </div>
                </div>
                <div className="text-right pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">TSPI (incl. Approved EOT)</div>
                  <div
                    className={`font-mono font-bold mt-0.5 ${
                      evaluation.es.tspiRevised === null
                        ? 'text-rose-700 dark:text-rose-400'
                        : evaluation.es.tspiRevised <= 1.0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {evaluation.es.tspiRevised !== null ? evaluation.es.tspiRevised.toFixed(3) : 'Past Due'}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
