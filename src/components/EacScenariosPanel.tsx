import React, { useState, useEffect, useMemo } from 'react';
import { CheckCircle2 } from 'lucide-react';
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
import { EacScenarioId, EvmMetrics } from '../lib/evmCalculations';
import { EvmProfessionalEvaluation } from '../lib/evmEvaluation';

interface EacScenariosPanelProps {
  evm: EvmMetrics;
  evaluation?: EvmProfessionalEvaluation;
  activeScenario: EacScenarioId;
  bottomUpEtcValue: number;
  onSelectScenario: (scenario: EacScenarioId) => void;
  onBottomUpEtcChange: (value: number, persist?: boolean) => void;
  canPersist?: boolean;
  tcpiAlertThreshold?: number;
  formatBr: (v: number) => string;
}

function formatShortBr(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}Br. ${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}Br. ${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}Br. ${(abs / 1_000).toFixed(0)}K`;
  return `${sign}Br. ${abs.toFixed(0)}`;
}

export default function EacScenariosPanel({
  evm,
  evaluation,
  activeScenario,
  bottomUpEtcValue,
  onSelectScenario,
  onBottomUpEtcChange,
  canPersist = false,
  tcpiAlertThreshold = 1.05,
  formatBr,
}: EacScenariosPanelProps) {
  const {
    BAC,
    AC,
    CPI,
    SPI,
    eacScenarios,
    budgetThreshold,
    isOriginalBudgetExhausted,
    isBudgetThresholdExceeded,
    remainingFundsThreshold,
  } = evm;

  const [etcDraft, setEtcDraft] = useState<string>(() => Math.round(bottomUpEtcValue).toString());

  useEffect(() => {
    setEtcDraft(Math.round(bottomUpEtcValue).toString());
  }, [bottomUpEtcValue]);

  const handleEtcInput = (raw: string) => {
    setEtcDraft(raw);
    const parsed = Number(raw);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      onBottomUpEtcChange(parsed, false);
    }
  };

  const commitEtcPersist = () => {
    const parsed = Number(etcDraft);
    const safeVal = !Number.isNaN(parsed) && parsed >= 0 ? parsed : Math.max(0, BAC - evm.EV);
    setEtcDraft(Math.round(safeVal).toString());
    onBottomUpEtcChange(safeVal, true);
  };

  const applyThresholdCapEtc = () => {
    const capEtc = Math.max(0, Math.round(remainingFundsThreshold));
    setEtcDraft(capEtc.toString());
    onSelectScenario('bottom_up_etc');
    onBottomUpEtcChange(capEtc, canPersist);
  };

  const activeObj = eacScenarios.find(s => s.id === activeScenario) || eacScenarios[0];
  const s2Obj = eacScenarios.find(s => s.id === 'original_plan_resumes');

  const recommendedScenarioId: EacScenarioId = isOriginalBudgetExhausted
    ? !isBudgetThresholdExceeded && s2Obj && !s2Obj.exceedsBudgetThreshold && CPI >= 0.9
      ? 'original_plan_resumes'
      : 'bottom_up_etc'
    : SPI < 0.92 && CPI < 0.95
    ? 'cost_and_schedule'
    : CPI < 0.98 || CPI > 1.05
    ? 'cpi_continues'
    : 'original_plan_resumes';

  const chartData = useMemo(
    () =>
      eacScenarios.map(sc => ({
        name: `S${sc.number}`,
        fullTitle: `${sc.number}. ${sc.title}`,
        eac: sc.eac,
        isSelected: sc.id === activeScenario,
        overCap: isOriginalBudgetExhausted ? sc.exceedsBudgetThreshold : sc.eac > BAC,
      })),
    [eacScenarios, activeScenario, isOriginalBudgetExhausted, BAC]
  );

  const getPlainGuidance = (id: EacScenarioId): string => {
    if (isOriginalBudgetExhausted) {
      switch (id) {
        case 'cpi_continues':
          return 'Assumes current overrun pace continues; tighten spend if over 120% cap.';
        case 'original_plan_resumes':
          return 'Strict rate and IPC control keeps remaining work at original estimate.';
        case 'cost_and_schedule':
          return 'Accounts for both cost overrun and schedule delay risk.';
        case 'bottom_up_etc':
          return 'Manual revised estimate capped within 120% ceiling headroom.';
        case 'remaining_plus_pa_trend':
          return evm.priceAdjustmentForecast.basisLabel;
      }
    }
    switch (id) {
      case 'cpi_continues':
        return 'Best when current cost trend is expected to continue.';
      case 'original_plan_resumes':
        return 'Best when past variance was a one-time issue.';
      case 'cost_and_schedule':
        return 'Best when behind schedule and extra spend is needed to recover.';
      case 'bottom_up_etc':
        return 'Best when entering a fresh manual estimate for remaining work.';
      case 'remaining_plus_pa_trend':
        return evm.priceAdjustmentForecast.basisLabel;
    }
  };

  return (
    <div className="space-y-5 text-slate-800 dark:text-slate-100">
      {/* Compact Visual Forecast Comparison */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Compare Forecast Totals (EAC)
          </h3>
          {evaluation && (
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Range: {formatShortBr(evaluation.eacRange.low)} – {formatShortBr(evaluation.eacRange.high)}
            </span>
          )}
        </div>

        {evaluation && (
          <div className="mb-4 pb-3 border-b border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs tabular-nums">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Weighted IEAC (0.8 CPI + 0.2 SPI)</div>
              <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                {formatBr(evaluation.ieacWeighted)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">CPI Stability (Christensen Rule)</div>
              <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                {evaluation.cpiStability.label}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Time Forecast IEAC(t)</div>
              <div className="font-mono font-bold text-indigo-700 dark:text-indigo-400 mt-0.5">
                {evaluation.es.available && evaluation.es.ieacTimeMonths !== null
                  ? `${evaluation.es.ieacTimeMonths.toFixed(1)} mo${
                      evaluation.es.forecastFinishDate ? ` · ${evaluation.es.forecastFinishDate}` : ''
                    }`
                  : 'Insufficient curve'}
              </div>
            </div>
          </div>
        )}

        <div className="h-[220px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.22} horizontal={false} />
              <XAxis
                type="number"
                tickFormatter={(val: number) => formatShortBr(val).replace('Br. ', '')}
                tick={{ fill: '#64748b', fontSize: 11 }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="name"
                tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                axisLine={false}
                tickLine={false}
                width={38}
              />
              <Tooltip
                formatter={(val: unknown, _name: unknown, props: { payload?: { fullTitle?: string } }) => [
                  formatBr(Number(val) || 0),
                  props?.payload?.fullTitle || 'EAC',
                ]}
                contentStyle={{
                  backgroundColor: 'rgba(15, 23, 42, 0.94)',
                  border: '1px solid #334155',
                  borderRadius: '8px',
                  color: '#f8fafc',
                  fontSize: '12px',
                }}
                itemStyle={{ color: '#f8fafc' }}
                labelStyle={{ display: 'none' }}
                cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
              />
              <ReferenceLine
                x={BAC}
                stroke="#334155"
                strokeDasharray="4 4"
                label={{ value: 'BAC', position: 'top', fill: '#64748b', fontSize: 11 }}
              />
              {evaluation && (
                <ReferenceLine
                  x={evaluation.ieacWeighted}
                  stroke="#6366f1"
                  strokeDasharray="3 3"
                  label={{ value: 'IEAC', position: 'insideTop', fill: '#6366f1', fontSize: 10 }}
                />
              )}
              {isOriginalBudgetExhausted && (
                <ReferenceLine
                  x={budgetThreshold}
                  stroke="#d97706"
                  strokeDasharray="5 3"
                  label={{ value: '120%', position: 'top', fill: '#d97706', fontSize: 11 }}
                />
              )}
              <Bar dataKey="eac" radius={[0, 5, 5, 0]} maxBarSize={24}>
                {chartData.map(entry => (
                  <Cell
                    key={entry.name}
                    fill={
                      entry.isSelected
                        ? entry.overCap
                          ? '#dc2626'
                          : '#2563eb'
                        : entry.overCap
                        ? '#f87171'
                        : '#94a3b8'
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Clean 5-Scenario Selector Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Select Forecast Model
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Active: S{activeObj.number} · AC {formatShortBr(AC)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-3 w-12 text-center">Use</th>
                <th className="py-3 px-4 min-w-[230px]">Scenario &amp; When to Use</th>
                <th className="py-3 px-4 min-w-[175px]">Formula</th>
                <th className="py-3 px-4 text-right min-w-[165px]">Remaining Cost (ETC)</th>
                <th className="py-3 px-4 text-right min-w-[155px]">Forecast Total (EAC)</th>
                <th className="py-3 px-4 text-right min-w-[155px]">
                  {isOriginalBudgetExhausted ? 'VAC / 120% Margin' : 'Savings / Overrun (VAC)'}
                </th>
                <th className="py-3 px-4 text-right min-w-[100px]">TCPI (EAC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {eacScenarios.map(sc => {
                const isSelected = sc.id === activeScenario;
                const isRecommended = sc.id === recommendedScenarioId;
                const isBottomUp = sc.id === 'bottom_up_etc';
                const exceedsThresholdAlert = isOriginalBudgetExhausted && sc.exceedsBudgetThreshold;
                const exceedsAlert =
                  exceedsThresholdAlert || sc.tcpiEac === null || sc.tcpiEac > tcpiAlertThreshold;

                return (
                  <tr
                    key={sc.id}
                    onClick={() => onSelectScenario(sc.id)}
                    className={`transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-3.5 px-3 text-center align-top">
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onSelectScenario(sc.id);
                        }}
                        aria-label={`Select Scenario ${sc.number}: ${sc.title}`}
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-full border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-transparent hover:border-blue-400'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {sc.number}. {sc.title}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        {getPlainGuidance(sc.id)}
                      </p>
                      {(isSelected || isRecommended) && (
                        <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                          {isSelected && (
                            <span className="font-semibold text-blue-700 dark:text-blue-400">Active</span>
                          )}
                          {isSelected && isRecommended && <span className="text-slate-400" aria-hidden="true">·</span>}
                          {isRecommended && (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Recommended
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {sc.formula}
                    </td>

                    <td
                      className="py-3.5 px-4 align-top text-right font-mono tabular-nums"
                      onClick={e => {
                        if (isBottomUp) e.stopPropagation();
                      }}
                    >
                      {isBottomUp ? (
                        <div className="inline-flex flex-col items-end gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              step={100000}
                              value={etcDraft}
                              onChange={e => handleEtcInput(e.target.value)}
                              onBlur={commitEtcPersist}
                              aria-label="Manual Bottom-up ETC in Birr"
                              className="w-32 px-2.5 py-1 text-right text-xs font-mono tabular-nums rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                            />
                            {canPersist && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectScenario('bottom_up_etc');
                                  commitEtcPersist();
                                }}
                                className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer"
                              >
                                Apply
                              </button>
                            )}
                          </div>
                          {isOriginalBudgetExhausted && remainingFundsThreshold > 0 && (
                            <button
                              type="button"
                              onClick={applyThresholdCapEtc}
                              className="text-[11px] font-sans font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                            >
                              Set to 120% headroom
                            </button>
                          )}
                        </div>
                      ) : sc.id === 'remaining_plus_pa_trend' ? (
                        <div className="space-y-0.5">
                          <div className="text-slate-700 dark:text-slate-200">{formatBr(sc.etc)}</div>
                          <div className="text-[10.5px] font-sans text-slate-500 dark:text-slate-400">
                            Rem: {formatShortBr(evm.remainingWork)}
                          </div>
                          <div className="text-[10.5px] font-sans text-blue-700 dark:text-blue-400">
                            + PA: {formatShortBr(evm.priceAdjustmentForecast.forecastRemainingPa)} (
                            {(evm.priceAdjustmentForecast.projectedPaRate * 100).toFixed(1)}%)
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-700 dark:text-slate-200">{formatBr(sc.etc)}</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums">
                      <div className="font-bold text-slate-900 dark:text-white">{formatBr(sc.eac)}</div>
                      {isOriginalBudgetExhausted && (
                        <div
                          className={`text-[11px] font-sans font-medium mt-0.5 ${
                            sc.exceedsBudgetThreshold
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {sc.exceedsBudgetThreshold ? 'Exceeds 120% cap' : 'Within 120% cap'}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums font-semibold">
                      <div
                        className={
                          sc.vac >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }
                      >
                        {formatBr(sc.vac)}
                      </div>
                      {isOriginalBudgetExhausted && (
                        <div
                          className={`text-[11px] mt-0.5 font-medium ${
                            sc.thresholdVac >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          120%: {formatBr(sc.thresholdVac)}
                        </div>
                      )}
                    </td>

                    <td
                      className={`py-3.5 px-4 align-top text-right font-mono tabular-nums font-bold ${
                        exceedsAlert
                          ? 'text-rose-700 dark:text-rose-400'
                          : sc.tcpiEac !== null && sc.tcpiEac > 1.0
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      <div>{sc.tcpiEac !== null ? sc.tcpiEac.toFixed(3) : 'N/A'}</div>
                      {exceedsThresholdAlert ? (
                        <div className="text-[11px] font-sans font-medium mt-0.5">&gt; 120% cap</div>
                      ) : (
                        (sc.tcpiEac === null || sc.tcpiEac > tcpiAlertThreshold) && (
                          <div className="text-[11px] font-sans font-medium mt-0.5">
                            &gt; {tcpiAlertThreshold.toFixed(2)} alert
                          </div>
                        )
                      )}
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
