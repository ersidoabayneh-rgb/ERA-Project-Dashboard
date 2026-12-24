import React, { useState, useMemo, useEffect } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Search,
  X
} from 'lucide-react';
import { Project, formatAccounting } from '../types';
import { calculateProjectEvm } from '../lib/evmCalculations';
import {
  getFidicContractInfo,
  generateFidicContractualAnalysis,
  generateFidicExecutiveRecommendations
} from '../lib/fidicClauseEngine';
import { computeComprehensiveDailyOperationsSummary } from '../lib/dailyActivitiesSync';
import CpmLinearComparison from './CpmLinearComparison';
import YearlyCostForecastSection from './YearlyCostForecastSection';
import DataIntegrityDashboard from './DataIntegrityDashboard';
import { evaluateContractorProjectAudit } from '../lib/contractorEvaluationEngine';
import SpecialistContractorAuditPanel from './SpecialistContractorAuditPanel';

interface ComprehensiveAnalysisViewProps {
  project: Project;
  onUpdateProject?: (updatedProject: Partial<Project>, actionDescription?: string) => void;
  isReadonly?: boolean;
}

type AnalysisSectionTab = 'summary' | 'forecast' | 'operations' | 'schedule' | 'fidic' | 'evaluation';

function getPriorityTone(priority: string): string {
  if (priority === 'Immediate') return 'text-rose-700 dark:text-rose-400';
  if (priority === 'High') return 'text-amber-700 dark:text-amber-400';
  return 'text-blue-700 dark:text-blue-400';
}

function getMatrixStatusTone(status: string): string {
  if (status === 'Critical Risk') return 'text-rose-700 dark:text-rose-400';
  if (status === 'Action Required') return 'text-amber-700 dark:text-amber-400';
  if (status === 'Caution') return 'text-blue-700 dark:text-blue-400';
  return 'text-emerald-700 dark:text-emerald-400';
}

function getSignalTone(severity: string): string {
  if (severity === 'risk') return 'text-rose-700 dark:text-rose-400';
  if (severity === 'caution') return 'text-amber-700 dark:text-amber-400';
  return 'text-emerald-700 dark:text-emerald-400';
}

export default function ComprehensiveAnalysisView({
  project,
  onUpdateProject,
  isReadonly = false
}: ComprehensiveAnalysisViewProps) {
  const [activeSection, setActiveSection] = useState<AnalysisSectionTab>('summary');
  const [auditMonthOverride, setAuditMonthOverride] = useState<string>('');
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const sync = () => setIsDarkTheme(document.documentElement.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const availableAuditMonths = useMemo(() => {
    const months = new Set<string>();
    (project.monthly || []).forEach(m => {
      if (m.month) months.add(m.month);
    });
    (project.monthlyResourceRecords || []).forEach(r => {
      if (r.monthName) months.add(r.monthName);
      else if (r.month) months.add(r.month);
    });
    return Array.from(months);
  }, [project]);

  const specialistAuditResult = useMemo(
    () => evaluateContractorProjectAudit(project, auditMonthOverride || undefined),
    [project, auditMonthOverride]
  );

  // Core EVM & progress baseline
  const evm = useMemo(() => calculateProjectEvm(project), [project]);
  const { BAC, EV, SPI, CPI, plannedPct } = evm;
  const physicalPct = Number(project.physicalProgress) || 0;
  const remainingPct = Math.max(0, 100 - physicalPct);
  const remainingValue = Math.max(0, BAC * (remainingPct / 100));

  // FIDIC analysis & recommendations
  const fidicInfo = useMemo(() => getFidicContractInfo(project), [project]);
  const fidicAnalysis = useMemo(() => generateFidicContractualAnalysis(project), [project]);
  const executiveRecommendations = useMemo(
    () => generateFidicExecutiveRecommendations(project),
    [project]
  );

  // Filter & expand state
  const [recPriorityFilter, setRecPriorityFilter] = useState<'All' | 'Immediate' | 'High' | 'Medium'>('All');
  const [expandedRecIdx, setExpandedRecIdx] = useState<number | null>(null);

  const filteredRecommendations = useMemo(() => {
    if (recPriorityFilter === 'All') return executiveRecommendations;
    return executiveRecommendations.filter(r => r.priority === recPriorityFilter);
  }, [executiveRecommendations, recPriorityFilter]);

  const [selectedParty, setSelectedParty] = useState<
    'All' | 'Contractor' | 'Supervision Consultant' | 'Employer (Client)'
  >('All');
  const [statusFilter, setStatusFilter] = useState<
    'All' | 'Critical Risk' | 'Action Required' | 'Caution' | 'Compliant'
  >('All');
  const [expandedMatrixKeys, setExpandedMatrixKeys] = useState<Record<string, boolean>>({});

  const contractorCount = useMemo(
    () => fidicAnalysis.filter(a => a.responsibleParty === 'Contractor').length,
    [fidicAnalysis]
  );
  const consultantCount = useMemo(
    () => fidicAnalysis.filter(a => a.responsibleParty === 'Supervision Consultant').length,
    [fidicAnalysis]
  );
  const employerCount = useMemo(
    () => fidicAnalysis.filter(a => a.responsibleParty === 'Employer (Client)').length,
    [fidicAnalysis]
  );

  const criticalActionRisks = useMemo(
    () => fidicAnalysis.filter(a => a.status === 'Critical Risk' || a.status === 'Action Required'),
    [fidicAnalysis]
  );

  const filteredAnalysis = useMemo(() => {
    return fidicAnalysis.filter(item => {
      const matchesParty = selectedParty === 'All' || item.responsibleParty === selectedParty;
      const matchesStatus = statusFilter === 'All' || item.status === statusFilter;
      return matchesParty && matchesStatus;
    });
  }, [fidicAnalysis, selectedParty, statusFilter]);

  // Daily activities live sync
  const [notesSearch, setNotesSearch] = useState('');
  const [showAllDailyLogs, setShowAllDailyLogs] = useState(false);
  const [syncPulseTick, setSyncPulseTick] = useState(0);

  useEffect(() => {
    const onDailySync = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.projectId || detail.projectId === project.id) {
        setSyncPulseTick(t => t + 1);
      }
    };
    window.addEventListener('era_daily_activities_synced', onDailySync);
    let bc: BroadcastChannel | null = null;
    if (typeof window.BroadcastChannel === 'function') {
      try {
        bc = new BroadcastChannel('era_broadcast_channel');
        bc.onmessage = (ev) => {
          if (
            ev.data?.type === 'DAILY_ACTIVITIES_SYNCED' &&
            (!ev.data.projectId || ev.data.projectId === project.id)
          ) {
            setSyncPulseTick(t => t + 1);
          }
        };
      } catch {}
    }
    return () => {
      window.removeEventListener('era_daily_activities_synced', onDailySync);
      if (bc) {
        try {
          bc.close();
        } catch {}
      }
    };
  }, [project.id]);

  const dailyOps = useMemo(
    () => computeComprehensiveDailyOperationsSummary(project),
    [project.dailyActivities, project.dailySiteLogs, project.lastModifiedAt, syncPulseTick]
  );

  const filteredDailyDays = useMemo(() => {
    const q = notesSearch.trim().toLowerCase();
    const list = dailyOps.days.filter(d => {
      if (!q) return true;
      return (
        d.dailyNotes.toLowerCase().includes(q) ||
        d.date.toLowerCase().includes(q) ||
        d.weather.toLowerCase().includes(q) ||
        d.equipmentFleet.some(eq => eq.name.toLowerCase().includes(q)) ||
        d.materialsList.some(m => m.material.toLowerCase().includes(q)) ||
        d.activities.some(a => (a.description || a.activityName || '').toLowerCase().includes(q))
      );
    });
    return showAllDailyLogs ? list : list.slice(0, 5);
  }, [dailyOps.days, notesSearch, showAllDailyLogs]);

  const formatBr = (v: number) => formatAccounting(v, 'Br.');

  const toggleMatrixCard = (key: string) => {
    setExpandedMatrixKeys(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const navTabs: { id: AnalysisSectionTab; label: string }[] = [
    { id: 'summary', label: 'Overview' },
    { id: 'forecast', label: 'Cost forecast' },
    { id: 'operations', label: 'Field operations' },
    { id: 'schedule', label: 'Schedule' },
    { id: 'fidic', label: 'FIDIC' },
    { id: 'evaluation', label: 'Evaluation' }
  ];

  const renderRecommendationsSection = (compact: boolean) => {
    const items = compact ? filteredRecommendations.slice(0, 4) : filteredRecommendations;
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Priority recommendations
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Actions distilled from schedule performance, ROW status, and {fidicInfo.fidicName}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
              {(['All', 'Immediate', 'High', 'Medium'] as const).map(lvl => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setRecPriorityFilter(lvl)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    recPriorityFilter === lvl
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>

            {compact && (
              <button
                type="button"
                onClick={() => setActiveSection('fidic')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No recommendations match this priority filter.
            </div>
          ) : (
            items.map((rec, idx) => {
              const isExpanded = expandedRecIdx === idx;
              return (
                <div
                  key={`rec-${rec.subClause}-${idx}`}
                  className="px-6 py-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-medium ${getPriorityTone(rec.priority)}`}>
                          {rec.priority}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="font-mono text-slate-600 dark:text-slate-400">
                          {rec.subClause}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="text-slate-500 dark:text-slate-400">{rec.stakeholder}</span>
                      </div>

                      <h4 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {rec.title}
                      </h4>

                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        <span className="font-medium text-slate-800 dark:text-slate-200">Action: </span>
                        {rec.actionableStep}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedRecIdx(isExpanded ? null : idx)}
                      className="self-start text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      <span>{isExpanded ? 'Hide basis' : 'Clause basis'}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-0.5">
                        <div className="font-medium text-slate-700 dark:text-slate-300">Trigger finding</div>
                        <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{rec.finding}</p>
                      </div>
                      <div className="space-y-0.5">
                        <div className="font-medium text-slate-700 dark:text-slate-300">Contractual mandate</div>
                        <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{rec.clauseMandate}</p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-6 pb-12 text-slate-700 dark:text-slate-200">
      {/* Unified Header, Navigation & Compact KPI Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Comprehensive Analysis
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {project.name}
              <span aria-hidden="true" className="mx-1.5">·</span>
              {fidicInfo.fidicName}
              <span aria-hidden="true" className="mx-1.5">·</span>
              {fidicInfo.deliveryMethodName}
            </p>
          </div>

          {/* Segmented Section Tabs */}
          <div className="inline-flex flex-wrap items-center gap-0.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 self-start xl:self-auto">
            {navTabs.map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeSection === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Compact 4-Metric Hairline Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
          <button
            type="button"
            onClick={() => setActiveSection('schedule')}
            className="px-5 py-2.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer min-w-0"
          >
            <div className="min-w-0">
              <div className="text-[11px] leading-tight text-slate-500 dark:text-slate-400 truncate">
                Execution vs plan
              </div>
              <div className="text-[11px] leading-tight text-slate-400 dark:text-slate-500 tabular-nums truncate">
                Plan {plannedPct.toFixed(1)}% · SPI {SPI.toFixed(2)} · CPI {CPI.toFixed(2)}
              </div>
            </div>
            <div className="text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap shrink-0">
              {physicalPct.toFixed(1)}%
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('forecast')}
            className="px-5 py-2.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer min-w-0"
          >
            <div className="min-w-0">
              <div className="text-[11px] leading-tight text-slate-500 dark:text-slate-400 truncate">
                Remaining balance
              </div>
              <div className="text-[11px] leading-tight text-slate-400 dark:text-slate-500 tabular-nums truncate">
                {remainingPct.toFixed(1)}% remaining scope
              </div>
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap shrink-0">
              {formatBr(remainingValue)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('operations')}
            className="px-5 py-2.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer min-w-0"
          >
            <div className="min-w-0">
              <div className="text-[11px] leading-tight text-slate-500 dark:text-slate-400 truncate">
                Field operations
              </div>
              <div className="text-[11px] leading-tight text-slate-400 dark:text-slate-500 tabular-nums truncate">
                Fleet {dailyOps.equipmentUtilizationPct}% · {dailyOps.totalNotesLogged} notes
              </div>
            </div>
            <div className="text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap shrink-0">
              {dailyOps.totalLoggedDays}
              <span className="text-[11px] font-normal text-slate-400 ml-0.5">days</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('fidic')}
            className="px-5 py-2.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer min-w-0"
          >
            <div className="min-w-0">
              <div className="text-[11px] leading-tight text-slate-500 dark:text-slate-400 truncate">
                Priority risks
              </div>
              <div className="text-[11px] leading-tight text-slate-400 dark:text-slate-500 tabular-nums truncate">
                {executiveRecommendations.length} actions · {fidicAnalysis.length} clauses
              </div>
            </div>
            <div
              className={`text-base font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                criticalActionRisks.length > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {criticalActionRisks.length}
            </div>
          </button>
        </div>
      </section>

      {/* OVERVIEW TAB */}
      {activeSection === 'summary' && (
        <div className="space-y-6">
          {renderRecommendationsSection(true)}

          <YearlyCostForecastSection
            project={project}
            BAC={BAC}
            EV={EV}
            formatBr={formatBr}
            compactDefault={true}
          />

          {/* Single-Elevation Split Overview */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
            {/* Field Operations Column */}
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Field operations
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveSection('operations')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Logs &amp; notes</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 py-3 border-y border-slate-100 dark:border-slate-800 tabular-nums">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Workforce average</div>
                  <div className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {dailyOps.avgCrewPerDay}
                    <span className="text-xs font-normal text-slate-400 ml-1">/ day</span>
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500">
                    {dailyOps.totalLaborDeployments.toLocaleString()} crew-days
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Plant efficiency</div>
                  <div className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {dailyOps.plantOutputEfficiencyPct}%
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500">
                    {dailyOps.totalExecutedKm} km · {dailyOps.totalExecutedM3} m³
                  </div>
                </div>
              </div>

              {dailyOps.operationalSignals.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dailyOps.operationalSignals.slice(0, 2).map((sig, idx) => (
                    <div key={`ops-sig-${idx}`} className="py-2.5 first:pt-0 last:pb-0 text-xs space-y-0.5">
                      <div className={`font-medium ${getSignalTone(sig.severity)}`}>{sig.title}</div>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{sig.detail}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  No operational alerts logged yet.
                </p>
              )}
            </div>

            {/* Contract & Schedule Column */}
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Contract &amp; schedule
                </h3>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveSection('schedule')}
                    className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Schedule
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSection('fidic')}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Matrix</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 py-3 border-y border-slate-100 dark:border-slate-800 tabular-nums">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Contractor</div>
                  <div className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {contractorCount}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Consultant</div>
                  <div className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {consultantCount}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Employer</div>
                  <div className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {employerCount}
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {fidicAnalysis.slice(0, 2).map((item, idx) => (
                  <div
                    key={`fidic-brief-${idx}`}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.category}
                        <span className="font-mono font-normal text-slate-400 ml-1.5">
                          {item.fidicSubClause}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 line-clamp-1">
                        {item.recommendedAction}
                      </p>
                    </div>
                    <span className={`font-medium shrink-0 ${getMatrixStatusTone(item.status)}`}>
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* COST FORECAST TAB */}
      {activeSection === 'forecast' && (
        <YearlyCostForecastSection
          project={project}
          BAC={BAC}
          EV={EV}
          formatBr={formatBr}
          compactDefault={false}
        />
      )}

      {/* FIELD OPERATIONS TAB */}
      {activeSection === 'operations' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Daily field operations
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {dailyOps.totalLoggedDays} logged days · {dailyOps.totalNotesLogged} notes
                {dailyOps.latestUpdatedAt &&
                  ` · Updated ${new Date(dailyOps.latestUpdatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit'
                  })}`}
              </p>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={notesSearch}
                onChange={e => setNotesSearch(e.target.value)}
                placeholder="Search notes, date, equipment..."
                className="pl-8 pr-7 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 w-56 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
              />
              {notesSearch && (
                <button
                  type="button"
                  onClick={() => setNotesSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* 4-Metric Hairline Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800 border-b border-slate-100 dark:border-slate-800">
            <div className="px-5 py-3 space-y-0.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Logged days</div>
              <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {dailyOps.totalLoggedDays}
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                {dailyOps.activeWorkDays} active · {dailyOps.standstillDays} standstill
              </div>
            </div>
            <div className="px-5 py-3 space-y-0.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Labor deployed</div>
              <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {dailyOps.totalLaborDeployments.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                Avg {dailyOps.avgCrewPerDay} / day · {dailyOps.laborByCategory.length} roles
              </div>
            </div>
            <div className="px-5 py-3 space-y-0.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Fleet utilization</div>
              <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {dailyOps.equipmentUtilizationPct}%
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                {dailyOps.operatingUnits}/{dailyOps.totalEquipmentUnits} active · {dailyOps.totalEquipmentHours} hrs
              </div>
            </div>
            <div className="px-5 py-3 space-y-0.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Materials used</div>
              <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {dailyOps.totalMaterialsUsed.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                {dailyOps.totalMaterialsReceived.toLocaleString()} recv · Eff {dailyOps.plantOutputEfficiencyPct}%
              </div>
            </div>
          </div>

          {dailyOps.totalLoggedDays > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800 border-b border-slate-100 dark:border-slate-800">
              <div className="p-6 space-y-3">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                  Operational signals ({dailyOps.totalExecutedKm} km · {dailyOps.totalExecutedM3} m³)
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dailyOps.operationalSignals.map((sig, idx) => (
                    <div key={idx} className="py-2.5 first:pt-0 last:pb-0 text-xs space-y-0.5">
                      <div className={`font-medium ${getSignalTone(sig.severity)}`}>{sig.title}</div>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{sig.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-6 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Top roles &amp; materials
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    Net balance:{' '}
                    {dailyOps.materialNetBalance >= 0
                      ? `+${dailyOps.materialNetBalance.toLocaleString()}`
                      : dailyOps.materialNetBalance.toLocaleString()}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {dailyOps.laborByCategory.length > 0 ? (
                      dailyOps.laborByCategory.slice(0, 5).map(l => (
                        <div key={l.category} className="flex items-center justify-between py-1.5">
                          <span className="truncate pr-2 text-slate-600 dark:text-slate-400">{l.category}</span>
                          <span className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
                            {l.totalCount}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="py-2 text-slate-400">No labor logged.</div>
                    )}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {dailyOps.aggregatedMaterials.length > 0 ? (
                      dailyOps.aggregatedMaterials.slice(0, 5).map(m => (
                        <div key={m.material} className="flex items-center justify-between py-1.5">
                          <span className="truncate pr-2 text-slate-600 dark:text-slate-400">{m.material}</span>
                          <span className="font-medium tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {m.used.toLocaleString()} / {m.received.toLocaleString()}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="py-2 text-slate-400">No materials logged.</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Daily Notes List */}
          <div>
            <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20 text-xs font-medium text-slate-600 dark:text-slate-400">
              Manager daily notes
            </div>

            {filteredDailyDays.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {dailyOps.totalLoggedDays === 0
                  ? 'No daily logs saved yet.'
                  : 'No daily logs match your search.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDailyDays.map(day => (
                  <div
                    key={day.date}
                    className="px-6 py-4 space-y-1.5 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                          {day.date}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                        <span
                          className={`font-medium ${
                            day.isNoWorkDay
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {day.isNoWorkDay ? `Standstill (${day.noWorkReason || 'Halt'})` : 'Active'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {day.weather} · {day.shift.replace(' (Standard)', '')}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{day.totalLabor} crew</span>
                        <span>{day.operatingEquipment}/{day.totalEquipmentUnits} fleet</span>
                        <span>{day.totalMaterialUsed}/{day.totalMaterialReceived} mat</span>
                        <span>{day.activities.length} tasks</span>
                      </div>
                    </div>

                    {day.dailyNotes ? (
                      <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                        {day.dailyNotes}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        No notes recorded for this date.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {dailyOps.days.length > 5 && !notesSearch.trim() && (
              <div className="px-6 py-3 border-t border-slate-100 dark:border-slate-800 text-center">
                <button
                  type="button"
                  onClick={() => setShowAllDailyLogs(!showAllDailyLogs)}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {showAllDailyLogs
                    ? 'Show latest 5 days'
                    : `Show all ${dailyOps.days.length} logged days`}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SCHEDULE TAB */}
      {activeSection === 'schedule' && (
        <div className="space-y-6">
          <CpmLinearComparison project={project} />
          <DataIntegrityDashboard
            project={project}
            onUpdateProject={onUpdateProject}
            isReadonly={isReadonly}
          />
        </div>
      )}

      {/* FIDIC TAB */}
      {activeSection === 'fidic' && (
        <div className="space-y-6">
          {renderRecommendationsSection(false)}

          {/* Governance Strip */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {fidicInfo.fidicName} · {fidicInfo.deliveryMethodName}
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {fidicInfo.contractType}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="px-6 py-4 space-y-1">
                <div className="text-slate-500 dark:text-slate-400">Design responsibility</div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {fidicInfo.designResponsibility}
                </div>
              </div>
              <div className="px-6 py-4 space-y-1">
                <div className="text-slate-500 dark:text-slate-400">Engineer authority</div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {fidicInfo.engineerRole}
                </div>
              </div>
              <div className="px-6 py-4 space-y-1">
                <div className="text-slate-500 dark:text-slate-400">Governing jurisdiction</div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {fidicInfo.governingLaw}
                </div>
              </div>
            </div>
          </section>

          {/* 3-Party Compliance Matrix */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Compliance matrix
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Showing {filteredAnalysis.length} of {fidicAnalysis.length} audited clauses
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex flex-wrap items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
                  {[
                    { id: 'All', label: `All (${fidicAnalysis.length})` },
                    { id: 'Contractor', label: `Contractor (${contractorCount})` },
                    { id: 'Supervision Consultant', label: `Consultant (${consultantCount})` },
                    { id: 'Employer (Client)', label: `Employer (${employerCount})` }
                  ].map(party => (
                    <button
                      key={party.id}
                      type="button"
                      onClick={() => setSelectedParty(party.id as typeof selectedParty)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        selectedParty === party.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {party.label}
                    </button>
                  ))}
                </div>

                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
                  aria-label="Filter by compliance status"
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                >
                  <option value="All">All statuses</option>
                  <option value="Critical Risk">Critical Risk</option>
                  <option value="Action Required">Action Required</option>
                  <option value="Caution">Caution</option>
                  <option value="Compliant">Compliant</option>
                </select>
              </div>
            </div>

            {filteredAnalysis.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                No compliance items match the selected filter.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAnalysis.map((item, idx) => {
                  const cardKey = `${item.responsibleParty}-${item.category}-${idx}`;
                  const isExpanded = !!expandedMatrixKeys[cardKey];

                  return (
                    <div
                      key={cardKey}
                      className="px-6 py-4 space-y-2 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span>{item.responsibleParty}</span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="font-mono">{item.fidicSubClause}</span>
                          </div>
                          <h4 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {item.category}
                          </h4>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className={`text-xs font-medium ${getMatrixStatusTone(item.status)}`}>
                            {item.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleMatrixCard(cardKey)}
                            className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <span>{isExpanded ? 'Hide impact' : 'Legal impact'}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.findings}
                      </p>

                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        <span className="font-medium text-slate-900 dark:text-slate-100">Action: </span>
                        {item.recommendedAction}
                      </p>

                      {isExpanded && (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            Contractual exposure:{' '}
                          </span>
                          {item.contractualImpact}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* EVALUATION TAB */}
      {activeSection === 'evaluation' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="space-y-0.5">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Contractor evaluation matrix
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Six weighted groups including 15% Earned Value Management for{' '}
                {specialistAuditResult.specialistAudit.selectedMonth}.
              </p>
            </div>
            {availableAuditMonths.length > 0 && (
              <div className="flex items-center gap-2 text-xs shrink-0">
                <label className="text-slate-500 dark:text-slate-400">Audit month</label>
                <select
                  value={auditMonthOverride}
                  onChange={e => setAuditMonthOverride(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                >
                  <option value="">
                    Latest ({specialistAuditResult.specialistAudit.selectedMonth})
                  </option>
                  {availableAuditMonths.map(m => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <SpecialistContractorAuditPanel
            audit={specialistAuditResult.specialistAudit}
            theme={isDarkTheme ? 'dark' : 'light'}
            onPrintOrExport={() => window.print()}
          />
        </section>
      )}
    </div>
  );
}
