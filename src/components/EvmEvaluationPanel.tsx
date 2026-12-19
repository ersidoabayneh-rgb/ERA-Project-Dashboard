import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { EvmMetrics } from '../lib/evmCalculations';
import { EvalTone, EvmProfessionalEvaluation } from '../lib/evmEvaluation';

interface EvmEvaluationPanelProps {
  evm: EvmMetrics;
  evaluation: EvmProfessionalEvaluation;
  formatBr: (v: number) => string;
}

function toneText(tone: EvalTone): string {
  switch (tone) {
    case 'good':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'watch':
      return 'text-amber-700 dark:text-amber-400';
    case 'risk':
      return 'text-orange-700 dark:text-orange-400';
    case 'critical':
      return 'text-rose-700 dark:text-rose-400';
  }
}

function formatShortBr(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}Br. ${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}Br. ${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}Br. ${(abs / 1_000).toFixed(0)}K`;
  return `${sign}Br. ${abs.toFixed(0)}`;
}

export default function EvmEvaluationPanel({
  evm,
  evaluation,
  formatBr,
}: EvmEvaluationPanelProps) {
  const { CPI, SPI, BAC, AC, EV, PV, EAC, VAC } = evm;
  const {
    verdict,
    dimensions,
    es,
    csi,
    csiLabel,
    csiTone,
    weightedIndex,
    ieacWeighted,
    eacRange,
    cpiStability,
    periodRows,
    avgRecentMonthlyEarnedPct,
    requiredMonthlyEarnedPct,
    recentMonthsCounted,
    baselineDrift,
    diagnostics,
    actions,
    pctComplete,
    pctScheduled,
    pctSpent,
    burnGapPct,
    cvPctEv,
    svPctPv,
  } = evaluation;

  // Quadrant chart data (clamp plotting point within visible 0.4–1.5 bounds for readability while keeping true value in tooltip)
  const plotCpi = Math.min(1.45, Math.max(0.45, CPI));
  const plotSpi = Math.min(1.45, Math.max(0.45, es.available && es.isSpiConverging && es.spit !== null ? es.spit : SPI));
  const scheduleAxisLabel = es.available && es.isSpiConverging ? 'SPI(t)' : 'SPI';

  const scatterPoint = useMemo(
    () => [
      {
        x: Number(plotSpi.toFixed(3)),
        y: Number(plotCpi.toFixed(3)),
        trueSpi: Number((es.available && es.isSpiConverging && es.spit !== null ? es.spit : SPI).toFixed(3)),
        trueCpi: Number(CPI.toFixed(3)),
        name: 'Current Status',
      },
    ],
    [plotSpi, plotCpi, es, SPI, CPI]
  );

  // Recent monthly incremental velocity chart data (up to last 12 months that have data)
  const velocityChartData = useMemo(() => {
    const withData = periodRows.filter(
      r => (r.periodPvPct !== null && r.periodPvPct > 0) || (r.periodEvPct !== null && r.periodEvPct > 0)
    );
    return withData.slice(-12).map(r => ({
      month: r.month,
      planned: r.periodPvPct !== null ? Number(r.periodPvPct.toFixed(2)) : 0,
      earned: r.periodEvPct !== null ? Number(r.periodEvPct.toFixed(2)) : null,
    }));
  }, [periodRows]);

  const quadrantLabel =
    CPI >= 1.0 && (es.available && es.isSpiConverging && es.spit !== null ? es.spit : SPI) >= 1.0
      ? 'Under Budget & Ahead of Schedule'
      : CPI < 1.0 && (es.available && es.isSpiConverging && es.spit !== null ? es.spit : SPI) >= 1.0
      ? 'Over Budget & Ahead (Cost Crashing)'
      : CPI >= 1.0
      ? 'Under Budget & Behind Schedule'
      : 'Over Budget & Behind Schedule';

  return (
    <div className="space-y-5 text-slate-800 dark:text-slate-100">
      {/* 1. Executive Evaluation Summary */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-3 max-w-3xl">
            {verdict.tone === 'good' ? (
              <CheckCircle2 className={`w-5 h-5 shrink-0 mt-0.5 ${toneText(verdict.tone)}`} />
            ) : verdict.tone === 'critical' ? (
              <ShieldAlert className={`w-5 h-5 shrink-0 mt-0.5 ${toneText(verdict.tone)}`} />
            ) : (
              <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${toneText(verdict.tone)}`} />
            )}
            <div className="space-y-1">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                <span>Executive EVM Project Evaluation</span>
                <span aria-hidden="true">·</span>
                <span>PMI / ANSI-EIA-748 &amp; Earned Schedule</span>
              </div>
              <h3 className={`text-lg font-bold tracking-tight ${toneText(verdict.tone)}`}>
                {verdict.rating} — {verdict.headline}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed tabular-nums">
                {verdict.narrative}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-6 shrink-0 tabular-nums lg:text-right pt-1 lg:pt-0">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Critical Ratio (CSI)</div>
              <div className={`text-xl font-bold font-mono ${toneText(csiTone)}`}>{csi.toFixed(3)}</div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{csiLabel}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Composite (0.8/0.2)</div>
              <div className="text-xl font-bold font-mono text-slate-900 dark:text-white">
                {weightedIndex.toFixed(3)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">0.8 CPI + 0.2 SPI</div>
            </div>
          </div>
        </div>

        {/* 4-Dimension Evaluation Strip (Single Surface, Hairline Dividers) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          {dimensions.map(dim => (
            <div key={dim.key} className="p-4 flex flex-col justify-between gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {dim.label}
                </span>
                <span className={`text-[11px] font-semibold ${toneText(dim.tone)}`}>
                  {dim.rating}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className={`text-base font-bold font-mono tabular-nums ${toneText(dim.tone)}`}>
                  {dim.primaryMetric}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {dim.benchmark}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {dim.summary}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Earned Schedule (Time-Based) + CPI×SPI Quadrant Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Earned Schedule Analysis */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                Earned Schedule (Time-Based Evaluation)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Translates earned value directly into calendar months — unaffected by late-stage SPI convergence
              </p>
            </div>
            {es.available && (
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Reporting: {es.atLabel}
              </span>
            )}
          </div>

          {es.available ? (
            <div className="space-y-4">
              {/* Primary ES Metrics Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-slate-200 dark:border-slate-800 tabular-nums">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Actual Time (AT)</div>
                  <div className="text-lg font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                    {es.atMonths.toFixed(1)} mo
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">of {es.pdMonths.toFixed(1)} mo PD</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Earned Schedule (ES)</div>
                  <div className="text-lg font-bold font-mono text-blue-700 dark:text-blue-400 mt-0.5">
                    {es.esMonths.toFixed(1)} mo
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={es.esLabel}>
                    {es.esLabel}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Time Variance SV(t)</div>
                  <div
                    className={`text-lg font-bold font-mono mt-0.5 ${
                      es.svtMonths >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : es.svtMonths >= -2
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {es.svtMonths >= 0 ? '+' : ''}
                    {es.svtMonths.toFixed(1)} mo
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {es.svtMonths >= 0 ? 'Ahead of plan' : 'Behind plan'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Time Efficiency SPI(t)</div>
                  <div
                    className={`text-lg font-bold font-mono mt-0.5 ${
                      (es.spit ?? 0) >= 1.0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : (es.spit ?? 0) >= 0.9
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {es.spit !== null ? es.spit.toFixed(3) : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">ES ÷ AT</div>
                </div>
              </div>

              {/* Duration & Recovery Table */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs tabular-nums">
                <div className="flex items-baseline justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">Forecast Total Duration IEAC(t)</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {es.ieacTimeMonths !== null ? `${es.ieacTimeMonths.toFixed(1)} mo` : '—'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">Est. Finish vs. Original (TVAC)</span>
                  <span
                    className={`font-mono font-bold ${
                      es.tvacMonths === null
                        ? 'text-slate-500'
                        : es.tvacMonths >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {es.tvacMonths !== null
                      ? `${es.tvacMonths >= 0 ? '+' : ''}${es.tvacMonths.toFixed(1)} mo`
                      : '—'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">Original Completion Date</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {es.originalFinishDate || '—'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">Forecast Completion Date</span>
                  <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">
                    {es.forecastFinishDate || '—'}
                  </span>
                </div>
                {es.revisedFinishDate && (
                  <>
                    <div className="flex items-baseline justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400">Revised Date (incl. EOT)</span>
                      <span className="font-mono text-slate-800 dark:text-slate-200">
                        {es.revisedFinishDate}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400">Est. Finish vs. Revised</span>
                      <span
                        className={`font-mono font-bold ${
                          (es.revisedTvacMonths ?? 0) >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {es.revisedTvacMonths !== null
                          ? `${es.revisedTvacMonths >= 0 ? '+' : ''}${es.revisedTvacMonths.toFixed(1)} mo`
                          : '—'}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex items-baseline justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">Required Pace TSPI (Original)</span>
                  <span
                    className={`font-mono font-bold ${
                      es.tspiOriginal === null
                        ? 'text-rose-700 dark:text-rose-400'
                        : es.tspiOriginal <= 1.0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : es.tspiOriginal <= 1.15
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {es.tspiOriginal !== null ? es.tspiOriginal.toFixed(3) : 'Past Due'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">
                    Monthly Pace ({recentMonthsCounted} mo avg)
                  </span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {avgRecentMonthlyEarnedPct !== null
                      ? `${avgRecentMonthlyEarnedPct.toFixed(2)}% / mo`
                      : '—'}
                    {requiredMonthlyEarnedPct !== null
                      ? ` (need ${requiredMonthlyEarnedPct.toFixed(2)}%)`
                      : ''}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {es.reason || 'Insufficient monthly baseline data to compute Earned Schedule.'}
            </div>
          )}
        </section>

        {/* Right: CPI × SPI Efficiency Quadrant Matrix */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Cost vs. Schedule Quadrant Matrix
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {quadrantLabel} · CPI {CPI.toFixed(3)} / {scheduleAxisLabel}{' '}
              {(es.available && es.isSpiConverging && es.spit !== null ? es.spit : SPI).toFixed(3)}
            </p>
          </div>

          <div className="h-[250px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 14, right: 16, left: 0, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.22} />
                <ReferenceArea x1={1.0} x2={1.5} y1={1.0} y2={1.5} fill="rgba(16, 185, 129, 0.10)" />
                <ReferenceArea x1={0.4} x2={1.0} y1={1.0} y2={1.5} fill="rgba(59, 130, 246, 0.08)" />
                <ReferenceArea x1={1.0} x2={1.5} y1={0.4} y2={1.0} fill="rgba(245, 158, 11, 0.09)" />
                <ReferenceArea x1={0.4} x2={1.0} y1={0.4} y2={1.0} fill="rgba(239, 68, 68, 0.10)" />
                <XAxis
                  type="number"
                  dataKey="x"
                  domain={[0.4, 1.5]}
                  tickCount={6}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  label={{
                    value: `${scheduleAxisLabel} (Schedule Efficiency)`,
                    position: 'insideBottom',
                    offset: -10,
                    fill: '#64748b',
                    fontSize: 11,
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  domain={[0.4, 1.5]}
                  tickCount={6}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  width={42}
                  label={{
                    value: 'CPI',
                    angle: -90,
                    position: 'insideLeft',
                    offset: 12,
                    fill: '#64748b',
                    fontSize: 11,
                  }}
                />
                <ZAxis range={[120, 120]} />
                <ReferenceLine x={1.0} stroke="#475569" strokeDasharray="4 4" strokeWidth={1.25} />
                <ReferenceLine y={1.0} stroke="#475569" strokeDasharray="4 4" strokeWidth={1.25} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as { trueSpi: number; trueCpi: number };
                    return (
                      <div className="bg-slate-900 text-slate-50 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono tabular-nums">
                        <div>CPI: {d.trueCpi.toFixed(3)}</div>
                        <div>{scheduleAxisLabel}: {d.trueSpi.toFixed(3)}</div>
                        <div>CSI: {(d.trueCpi * d.trueSpi).toFixed(3)}</div>
                      </div>
                    );
                  }}
                />
                <Scatter
                  name="Project"
                  data={scatterPoint}
                  fill={verdict.tone === 'good' ? '#059669' : verdict.tone === 'watch' ? '#d97706' : '#dc2626'}
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Top-left: Under budget, delayed</span>
            <span>Top-right: Under budget, ahead</span>
            <span>Bottom-left: Over budget, delayed</span>
            <span>Bottom-right: Over budget, ahead</span>
          </div>
        </section>
      </div>

      {/* 3. Financial Reconciliation Snapshot + Monthly Velocity Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Baseline &amp; Cost Reconciliation
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Compares % Complete, % Scheduled, and % Spent against Original Contract
            </p>
          </div>

          <div className="space-y-3 text-xs tabular-nums">
            {[
              { label: 'Budget (Revised Contract)', val: formatBr(baselineDrift.revisedContractEtb), sub: 'Current approved contract total' },
              { label: 'Planned Value (Original Budget)', val: formatBr(BAC), sub: '100.0% original contract baseline' },
              {
                label: 'Scheduled PV to Date',
                val: formatBr(PV),
                sub: `${pctScheduled.toFixed(1)}% scheduled milestone`,
              },
              {
                label: 'Earned Value (EV)',
                val: formatBr(EV),
                sub: `${pctComplete.toFixed(1)}% complete`,
              },
              {
                label: 'Actual Cost (AC + VAT)',
                val: formatBr(AC),
                sub: `${pctSpent.toFixed(1)}% of BAC spent`,
              },
              {
                label: 'Billing vs. Progress Gap',
                val: `${burnGapPct >= 0 ? '+' : ''}${burnGapPct.toFixed(1)} pts`,
                sub: burnGapPct > 10 ? 'Spending ahead of work' : burnGapPct < -10 ? 'Possible IPC lag' : 'Aligned',
                tone: Math.abs(burnGapPct) > 10 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400',
              },
              {
                label: 'Standard Cost Variance (CV%)',
                val: `${cvPctEv >= 0 ? '+' : ''}${cvPctEv.toFixed(1)}%`,
                sub: 'CV ÷ EV (PMI standard)',
                tone: cvPctEv >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400',
              },
              {
                label: 'Standard Schedule Variance (SV%)',
                val: `${svPctPv >= 0 ? '+' : ''}${svPctPv.toFixed(1)}%`,
                sub: 'SV ÷ PV (PMI standard)',
                tone: svPctPv >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400',
              },
              {
                label: 'EAC Range (Formula Spread)',
                val: `${formatShortBr(eacRange.low)} – ${formatShortBr(eacRange.high)}`,
                sub: `Weighted IEAC: ${formatShortBr(ieacWeighted)}`,
              },
              {
                label: 'Active Forecast vs. BAC',
                val: `${formatShortBr(EAC)} (${VAC >= 0 ? '+' : ''}${formatShortBr(VAC)})`,
                sub: cpiStability.expectedDriftBand,
                tone: VAC >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400',
              },
              ...(baselineDrift.variationEtb !== 0 || baselineDrift.eotDays > 0
                ? [
                    {
                      label: 'Approved Contract Changes',
                      val: `${baselineDrift.variationPct >= 0 ? '+' : ''}${baselineDrift.variationPct.toFixed(1)}%`,
                      sub: `${formatShortBr(baselineDrift.variationEtb)} · ${baselineDrift.eotDays}d EOT`,
                    },
                  ]
                : []),
            ].map(row => (
              <div
                key={row.label}
                className="flex items-baseline justify-between gap-3 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 dark:text-slate-200">{row.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.sub}</div>
                </div>
                <span className={`font-mono font-bold whitespace-nowrap ${row.tone || 'text-slate-900 dark:text-white'}`}>
                  {row.val}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Right: Monthly Incremental Velocity */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Monthly Work Velocity: Planned vs. Earned (%)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Incremental monthly progress from the baseline curve — highlights recent acceleration or slowdown
            </p>
          </div>

          {velocityChartData.length >= 2 ? (
            <div className="h-[270px] w-full min-w-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={velocityChartData}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.22} vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v: number) => `${v}%`}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      val !== null && val !== undefined ? `${Number(val).toFixed(2)}%` : 'No actual',
                      name === 'planned' ? 'Monthly Plan %' : 'Monthly Earned %',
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
                  <Legend
                    formatter={(v: string) =>
                      v === 'planned' ? 'Monthly Plan %' : 'Monthly Earned %'
                    }
                    wrapperStyle={{ fontSize: '12px' }}
                  />
                  <Bar dataKey="planned" fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="earned" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center py-12 text-xs text-slate-500 dark:text-slate-400">
              Add at least 2 months of cumulative plan/actual progress to display monthly velocity.
            </div>
          )}
        </section>
      </div>

      {/* 4. Audit Diagnostics Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            Data Quality &amp; EVM Audit Checks
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Automated checks verifying metric reliability before executive decisions
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
              <tr>
                <th className="py-2.5 px-4 w-28">Status</th>
                <th className="py-2.5 px-4 min-w-[200px]">Check</th>
                <th className="py-2.5 px-4 min-w-[300px]">Finding</th>
                <th className="py-2.5 px-4 min-w-[220px]">Standard / Basis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {diagnostics.map(d => (
                <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-4 align-top font-semibold whitespace-nowrap">
                    <span
                      className={
                        d.severity === 'ok'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : d.severity === 'warn'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }
                    >
                      {d.severity === 'ok' ? 'Pass' : d.severity === 'warn' ? 'Caution' : 'Flag'}
                    </span>
                  </td>
                  <td className="py-3 px-4 align-top">
                    <div className="font-semibold text-slate-900 dark:text-white">{d.title}</div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {d.code}
                    </div>
                  </td>
                  <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-300 leading-relaxed">
                    {d.finding}
                  </td>
                  <td className="py-3 px-4 align-top text-slate-500 dark:text-slate-400 leading-relaxed">
                    {d.basis}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. Prioritized Corrective Action Plan */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Recommended Management Actions
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Prioritized interventions triggered directly by current EVM index thresholds
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
              <tr>
                <th className="py-2.5 px-4 w-28">Priority</th>
                <th className="py-2.5 px-4 w-28">Area</th>
                <th className="py-2.5 px-4 min-w-[300px]">Action Required</th>
                <th className="py-2.5 px-4 min-w-[180px]">Trigger Metric</th>
                <th className="py-2.5 px-4 min-w-[170px]">Suggested Owner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {actions.map(act => (
                <tr key={act.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-4 align-top font-semibold whitespace-nowrap">
                    <span
                      className={
                        act.priority === 'Immediate'
                          ? 'text-rose-700 dark:text-rose-400'
                          : act.priority === 'High'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }
                    >
                      {act.priority}
                    </span>
                  </td>
                  <td className="py-3 px-4 align-top font-medium text-slate-700 dark:text-slate-300">
                    {act.area}
                  </td>
                  <td className="py-3 px-4 align-top text-slate-700 dark:text-slate-200 leading-relaxed">
                    {act.action}
                  </td>
                  <td className="py-3 px-4 align-top font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                    {act.trigger}
                  </td>
                  <td className="py-3 px-4 align-top text-slate-500 dark:text-slate-400">
                    {act.owner}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
