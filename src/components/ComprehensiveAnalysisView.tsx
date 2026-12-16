import React, { useState, useMemo, useEffect } from 'react';
import {
  Activity,
  CheckCircle,
  Scale,
  BookOpen,
  AlertCircle,
  HardHat,
  Compass,
  Landmark,
  Filter,
  ClipboardList,
  Users,
  Truck,
  Package,
  MessageSquare,
  Factory,
  Search,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Sparkles,
  Layers,
  ShieldAlert,
  TrendingUp,
  Download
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

export default function ComprehensiveAnalysisView({
  project,
  onUpdateProject,
  isReadonly = false
}: ComprehensiveAnalysisViewProps) {
  const [activeSection, setActiveSection] = useState<AnalysisSectionTab>('summary');
  const [auditMonthOverride, setAuditMonthOverride] = useState<string>('');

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

  // Core EVM & Progress Baseline
  const evm = useMemo(() => calculateProjectEvm(project), [project]);
  const { BAC, EV, SPI, CPI, plannedPct } = evm;
  const physicalPct = Number(project.physicalProgress) || 0;
  const remainingPct = Math.max(0, 100 - physicalPct);
  const remainingValue = Math.max(0, BAC * (remainingPct / 100));

  // FIDIC Analysis & Prioritized Recommendations
  const fidicInfo = useMemo(() => getFidicContractInfo(project), [project]);
  const fidicAnalysis = useMemo(() => generateFidicContractualAnalysis(project), [project]);
  const executiveRecommendations = useMemo(
    () => generateFidicExecutiveRecommendations(project),
    [project]
  );

  // Summarized Recommendations Filter & Expand State
  const [recPriorityFilter, setRecPriorityFilter] = useState<'All' | 'Immediate' | 'High' | 'Medium'>('All');
  const [expandedRecIdx, setExpandedRecIdx] = useState<number | null>(null);

  const filteredRecommendations = useMemo(() => {
    if (recPriorityFilter === 'All') return executiveRecommendations;
    return executiveRecommendations.filter(r => r.priority === recPriorityFilter);
  }, [executiveRecommendations, recPriorityFilter]);

  // Filter & Expand State for 3-Party Breach Matrix
  const [selectedParty, setSelectedParty] = useState<'All' | 'Contractor' | 'Supervision Consultant' | 'Employer (Client)'>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Critical Risk' | 'Action Required' | 'Caution' | 'Compliant'>('All');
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

  // Daily Activities & Field Operations Live Sync Summary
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
          if (ev.data?.type === 'DAILY_ACTIVITIES_SYNCED' && (!ev.data.projectId || ev.data.projectId === project.id)) {
            setSyncPulseTick(t => t + 1);
          }
        };
      } catch {}
    }
    return () => {
      window.removeEventListener('era_daily_activities_synced', onDailySync);
      if (bc) {
        try { bc.close(); } catch {}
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
      const noteMatch = d.dailyNotes.toLowerCase().includes(q);
      const dateMatch = d.date.toLowerCase().includes(q);
      const weatherMatch = d.weather.toLowerCase().includes(q);
      const equipMatch = d.equipmentFleet.some(eq => eq.name.toLowerCase().includes(q));
      const matMatch = d.materialsList.some(m => m.material.toLowerCase().includes(q));
      const actMatch = d.activities.some(a => (a.description || a.activityName || '').toLowerCase().includes(q));
      return noteMatch || dateMatch || weatherMatch || equipMatch || matMatch || actMatch;
    });
    return showAllDailyLogs ? list : list.slice(0, 5);
  }, [dailyOps.days, notesSearch, showAllDailyLogs]);

  const formatBr = (v: number) => formatAccounting(v, 'Br.');

  const toggleMatrixCard = (key: string) => {
    setExpandedMatrixKeys(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const renderRecommendationsSection = (compact: boolean) => {
    const items = compact ? filteredRecommendations.slice(0, 4) : filteredRecommendations;
    return (
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 bg-slate-50/70 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-tight text-slate-900 dark:text-white">
                Executive Recommendations Summary
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Prioritized actions distilled from schedule performance, ROW clearance, and {fidicInfo.fidicName}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center bg-slate-100 dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold">
              {(['All', 'Immediate', 'High', 'Medium'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setRecPriorityFilter(lvl)}
                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                    recPriorityFilter === lvl
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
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
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition flex items-center gap-1 cursor-pointer"
              >
                <span>Full Matrix</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-700/50">
          {items.length === 0 ? (
            <div className="p-6 text-center text-slate-400 text-xs">
              No recommendations match the selected priority filter.
            </div>
          ) : (
            items.map((rec, idx) => {
              const isExpanded = expandedRecIdx === idx;
              const priorityColor =
                rec.priority === 'Immediate'
                  ? 'text-rose-600 dark:text-rose-400'
                  : rec.priority === 'High'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-indigo-600 dark:text-indigo-400';

              return (
                <div
                  key={`rec-${rec.subClause}-${idx}`}
                  className="p-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-900/30 transition"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className={`font-black uppercase tracking-wider ${priorityColor}`}>
                          {rec.priority}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          {rec.subClause}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="font-medium text-slate-500 dark:text-slate-400">
                          {rec.stakeholder}
                        </span>
                      </div>

                      <h4 className="font-bold text-xs text-slate-900 dark:text-white">
                        {rec.title}
                      </h4>

                      <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        <strong className="text-emerald-700 dark:text-emerald-400 font-semibold">Action: </strong>
                        {rec.actionableStep}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedRecIdx(isExpanded ? null : idx)}
                      className="self-start px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <span>{isExpanded ? 'Hide Basis' : 'Clause Basis'}</span>
                      {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-700/50 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <div className="bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700/60">
                        <span className="font-bold text-slate-800 dark:text-slate-100 block mb-0.5">Trigger Finding</span>
                        {rec.finding}
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700/60">
                        <span className="font-bold text-slate-800 dark:text-slate-100 block mb-0.5">Contractual Mandate</span>
                        {rec.clauseMandate}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 text-xs text-slate-700 dark:text-slate-200">

      {/* 1. Unified Executive Command Header & Navigation Bar */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl p-4 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700/60 pb-3.5">
          <div>
            <h2 className="text-base font-black tracking-tight text-slate-900 dark:text-white">
              Comprehensive Project Intelligence
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {project.name} · {fidicInfo.fidicName} · {fidicInfo.deliveryMethodName}
            </p>
          </div>

          {/* Interactive Section Switcher */}
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            {[
              { id: 'summary', label: 'All Summary' },
              { id: 'forecast', label: 'Cost Forecast' },
              { id: 'operations', label: 'Field Operations' },
              { id: 'schedule', label: 'Schedule & Integrity' },
              { id: 'fidic', label: 'FIDIC & Recommendations' },
              { id: 'evaluation', label: '📋 Monthly Evaluation Matrix' }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id as AnalysisSectionTab)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  activeSection === tab.id
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* 4 Unified Executive Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setActiveSection('schedule')}
            className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/40 hover:border-indigo-300 dark:hover:border-indigo-700 transition cursor-pointer"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 tracking-wider">
              <span>Execution vs. Plan</span>
              <TrendingUp className="w-3.5 h-3.5 text-blue-500" />
            </div>
            <div className="mt-1 text-lg font-black text-slate-900 dark:text-white font-mono tabular-nums">
              {physicalPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              Plan {plannedPct.toFixed(1)}% · SPI {SPI.toFixed(2)} · CPI {CPI.toFixed(2)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('forecast')}
            className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/40 hover:border-indigo-300 dark:hover:border-indigo-700 transition cursor-pointer"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 tracking-wider">
              <span>Remaining Base Balance</span>
              <Landmark className="w-3.5 h-3.5 text-indigo-500" />
            </div>
            <div className="mt-1 text-lg font-black text-indigo-600 dark:text-indigo-400 font-mono tabular-nums">
              {formatBr(remainingValue)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {remainingPct.toFixed(1)}% unexecuted contract scope
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('operations')}
            className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/40 hover:border-indigo-300 dark:hover:border-indigo-700 transition cursor-pointer"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 tracking-wider">
              <span>Field Operations</span>
              <Truck className="w-3.5 h-3.5 text-emerald-500" />
            </div>
            <div className="mt-1 text-lg font-black text-slate-900 dark:text-white font-mono tabular-nums">
              {dailyOps.totalLoggedDays} Days
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              Fleet {dailyOps.equipmentUtilizationPct}% active · {dailyOps.totalNotesLogged} notes
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('fidic')}
            className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/40 hover:border-indigo-300 dark:hover:border-indigo-700 transition cursor-pointer"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 tracking-wider">
              <span>Contractual Risk Flags</span>
              <ShieldAlert className={`w-3.5 h-3.5 ${criticalActionRisks.length > 0 ? 'text-rose-500' : 'text-emerald-500'}`} />
            </div>
            <div className={`mt-1 text-lg font-black font-mono tabular-nums ${criticalActionRisks.length > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
              {criticalActionRisks.length} Priority
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {executiveRecommendations.length} actions · {fidicAnalysis.length} clauses audited
            </div>
          </button>
        </div>
      </div>

      {/* 2. ALL SUMMARY TAB (Clean Executive Overview) */}
      {activeSection === 'summary' && (
        <div className="space-y-4">
          {/* Summarized Recommendations */}
          {renderRecommendationsSection(true)}

          {/* Summarized Yearly Estimated Cost Forecast Table */}
          <YearlyCostForecastSection
            project={project}
            BAC={BAC}
            EV={EV}
            formatBr={formatBr}
            compactDefault={true}
          />

          {/* Compact Field Operations & Contractual Summary Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Field Operations Summary Card */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl p-4 shadow-sm flex flex-col justify-between space-y-3">
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700/60 pb-2.5">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h3 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white">
                      Field Operations Summary
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection('operations')}
                    className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>Logs &amp; Notes</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/60">
                    <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">Workforce Avg</span>
                    <span className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white">
                      {dailyOps.avgCrewPerDay} / day
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                      {dailyOps.totalLaborDeployments.toLocaleString()} crew-days
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/60">
                    <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">Plant &amp; Output</span>
                    <span className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white">
                      {dailyOps.plantOutputEfficiencyPct}% Eff.
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                      {dailyOps.totalExecutedKm} km · {dailyOps.totalExecutedM3} m³
                    </span>
                  </div>
                </div>

                {dailyOps.operationalSignals.length > 0 && (
                  <div className="space-y-1.5">
                    {dailyOps.operationalSignals.slice(0, 2).map((sig, idx) => (
                      <div
                        key={`ops-sig-${idx}`}
                        className={`px-3 py-2 rounded-lg border text-[11px] ${
                          sig.severity === 'risk'
                            ? 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200'
                            : sig.severity === 'caution'
                            ? 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200'
                            : 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
                        }`}
                      >
                        <span className="font-bold">{sig.title}: </span>
                        <span className="opacity-90">{sig.detail}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Contractual Risk & Schedule Highlights Card */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl p-4 shadow-sm flex flex-col justify-between space-y-3">
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700/60 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Scale className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <h3 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white">
                      Contractual &amp; Schedule Posture
                    </h3>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveSection('schedule')}
                      className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <span>Schedule</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSection('fidic')}
                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <span>Matrix</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/60">
                    <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">Contractor</span>
                    <span className="text-sm font-black font-mono text-indigo-600 dark:text-indigo-400">{contractorCount} items</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/60">
                    <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">Consultant</span>
                    <span className="text-sm font-black font-mono text-purple-600 dark:text-purple-400">{consultantCount} items</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/60">
                    <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">Employer</span>
                    <span className="text-sm font-black font-mono text-teal-600 dark:text-teal-400">{employerCount} items</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {fidicAnalysis.slice(0, 2).map((item, idx) => (
                    <div
                      key={`fidic-brief-${idx}`}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/40 text-[11px] flex items-start justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white">{item.category}</span>
                        <span className="text-slate-500 dark:text-slate-400"> · {item.fidicSubClause}</span>
                        <p className="text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-1">{item.recommendedAction}</p>
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase shrink-0 ${
                          item.status === 'Critical Risk'
                            ? 'text-rose-600 dark:text-rose-400'
                            : item.status === 'Action Required'
                            ? 'text-amber-600 dark:text-amber-400'
                            : item.status === 'Caution'
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. COST FORECAST TAB */}
      {activeSection === 'forecast' && (
        <YearlyCostForecastSection
          project={project}
          BAC={BAC}
          EV={EV}
          formatBr={formatBr}
          compactDefault={false}
        />
      )}

      {/* 4. FIELD OPERATIONS TAB */}
      {activeSection === 'operations' && (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-sm">
          <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700/50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <div>
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  Live Daily Field Operations &amp; Manager Notes
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {dailyOps.totalLoggedDays} Logged Days · {dailyOps.totalNotesLogged} Daily Notes
                  {dailyOps.latestUpdatedAt && ` · Synced ${new Date(dailyOps.latestUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                </p>
              </div>
            </div>
          </div>

          <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-50/60 dark:bg-slate-900/40">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  <span>Logged Field Days</span>
                  <Activity className="w-3.5 h-3.5 text-blue-500" />
                </div>
                <div className="mt-1 text-lg font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
                  {dailyOps.totalLoggedDays} days
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {dailyOps.activeWorkDays} active · {dailyOps.standstillDays} standstill · {dailyOps.totalActivitiesLogged} tasks
                </div>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-50/60 dark:bg-slate-900/40">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  <span>Labor Deployed</span>
                  <Users className="w-3.5 h-3.5 text-indigo-500" />
                </div>
                <div className="mt-1 text-lg font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
                  {dailyOps.totalLaborDeployments.toLocaleString()} crew-days
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Avg {dailyOps.avgCrewPerDay} personnel/day · {dailyOps.laborByCategory.length} roles
                </div>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-50/60 dark:bg-slate-900/40">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  <span>Fleet Utilization</span>
                  <Truck className="w-3.5 h-3.5 text-emerald-500" />
                </div>
                <div className="mt-1 text-lg font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
                  {dailyOps.equipmentUtilizationPct}%
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {dailyOps.operatingUnits}/{dailyOps.totalEquipmentUnits} operating · {dailyOps.totalEquipmentHours} hrs
                </div>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-50/60 dark:bg-slate-900/40">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  <span>Materials &amp; Plant</span>
                  <Factory className="w-3.5 h-3.5 text-purple-500" />
                </div>
                <div className="mt-1 text-lg font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
                  {dailyOps.totalMaterialsUsed.toLocaleString()} used
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {dailyOps.totalMaterialsReceived.toLocaleString()} recv · Eff: {dailyOps.plantOutputEfficiencyPct}%
                </div>
              </div>
            </div>

            {dailyOps.totalLoggedDays > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 dark:border-slate-700/60 p-3 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                    Operational Signals ({dailyOps.totalExecutedKm} km · {dailyOps.totalExecutedM3} m³)
                  </div>
                  <div className="space-y-1.5">
                    {dailyOps.operationalSignals.map((sig, idx) => (
                      <div
                        key={idx}
                        className={`px-2.5 py-2 rounded-lg border text-[11px] ${
                          sig.severity === 'risk'
                            ? 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200'
                            : sig.severity === 'caution'
                            ? 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200'
                            : 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
                        }`}
                      >
                        <div className="font-bold">{sig.title}</div>
                        <div className="opacity-90 mt-0.5">{sig.detail}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700/60 p-3 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center justify-between">
                    <span>Top Materials &amp; Workforce Roles</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      Net Balance: {dailyOps.materialNetBalance >= 0 ? `+${dailyOps.materialNetBalance.toLocaleString()}` : dailyOps.materialNetBalance.toLocaleString()}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold uppercase text-slate-400">Workforce Roles</div>
                      {dailyOps.laborByCategory.length > 0 ? dailyOps.laborByCategory.slice(0, 5).map((l) => (
                        <div key={l.category} className="flex items-center justify-between py-0.5 border-b border-slate-100 dark:border-slate-700/40">
                          <span className="truncate pr-2 text-slate-700 dark:text-slate-300">{l.category}</span>
                          <span className="font-mono font-bold tabular-nums text-indigo-600 dark:text-indigo-400">{l.totalCount}</span>
                        </div>
                      )) : (
                        <div className="text-slate-400 italic">No labor logged</div>
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold uppercase text-slate-400">Materials Used / Recv</div>
                      {dailyOps.aggregatedMaterials.length > 0 ? dailyOps.aggregatedMaterials.slice(0, 5).map((m) => (
                        <div key={m.material} className="flex items-center justify-between py-0.5 border-b border-slate-100 dark:border-slate-700/40">
                          <span className="truncate pr-2 text-slate-700 dark:text-slate-300">{m.material}</span>
                          <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {m.used.toLocaleString()} / {m.received.toLocaleString()}
                          </span>
                        </div>
                      )) : (
                        <div className="text-slate-400 italic">No material logs</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Construction Manager Daily Notes & Resource Log */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/60 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700/50 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Manager Daily Notes &amp; Resource Log
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={notesSearch}
                    onChange={e => setNotesSearch(e.target.value)}
                    placeholder="Filter date, note, equipment..."
                    className="pl-8 pr-3 py-1 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500 w-60"
                  />
                </div>
              </div>

              {filteredDailyDays.length === 0 ? (
                <div className="p-6 text-center text-slate-400 text-xs">
                  {dailyOps.totalLoggedDays === 0
                    ? 'No daily logs saved yet.'
                    : 'No daily logs match your search filter.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-700/50">
                  {filteredDailyDays.map(day => (
                    <div key={day.date} className="p-3.5 space-y-2 hover:bg-slate-50/70 dark:hover:bg-slate-900/30 transition">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-mono font-bold text-slate-900 dark:text-white text-xs">
                            {day.date}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className={`font-semibold ${day.isNoWorkDay ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                            {day.isNoWorkDay ? `Standstill (${day.noWorkReason || 'Halt'})` : 'Active Workday'}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {day.weather} · {day.shift.replace(' (Standard)', '')}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3 text-indigo-500" />
                            {day.totalLabor}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Truck className="w-3 h-3 text-emerald-500" />
                            {day.operatingEquipment}/{day.totalEquipmentUnits}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Package className="w-3 h-3 text-amber-500" />
                            {day.totalMaterialUsed}/{day.totalMaterialReceived}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Layers className="w-3 h-3 text-blue-500" />
                            {day.activities.length} tasks
                          </span>
                        </div>
                      </div>

                      <div className="bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 rounded-lg px-3 py-2">
                        {day.dailyNotes ? (
                          <p className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-line leading-relaxed">
                            {day.dailyNotes}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-400 italic">
                            No Daily Notes added for {day.date}.
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {dailyOps.days.length > 5 && !notesSearch.trim() && (
                <div className="p-2.5 bg-slate-50 dark:bg-slate-900/40 border-t border-slate-200 dark:border-slate-700/50 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllDailyLogs(!showAllDailyLogs)}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {showAllDailyLogs ? 'Show Latest 5 Days Only' : `Show All ${dailyOps.days.length} Logged Days`}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. SCHEDULE & INTEGRITY TAB */}
      {activeSection === 'schedule' && (
        <div className="space-y-4">
          <CpmLinearComparison project={project} />
          <DataIntegrityDashboard
            project={project}
            onUpdateProject={onUpdateProject}
            isReadonly={isReadonly}
          />
        </div>
      )}

      {/* 6. FIDIC & RECOMMENDATIONS TAB */}
      {activeSection === 'fidic' && (
        <div className="space-y-4">
          {/* Summarized Executive Recommendations */}
          {renderRecommendationsSection(false)}

          {/* Compact FIDIC Governance Summary Bar */}
          <div className="p-4 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700/60 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/60 pb-2.5">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {fidicInfo.fidicName} · {fidicInfo.deliveryMethodName}
                </h3>
              </div>
              <span className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400">
                Contract Type: {fidicInfo.contractType}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
              <div className="bg-slate-50 dark:bg-slate-900/40 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-indigo-600 dark:text-indigo-400 font-bold block uppercase text-[9.5px]">Design Responsibility</span>
                <span className="text-slate-800 dark:text-slate-200 font-medium block mt-0.5">{fidicInfo.designResponsibility}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/40 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-indigo-600 dark:text-indigo-400 font-bold block uppercase text-[9.5px]">Engineer Authority</span>
                <span className="text-slate-800 dark:text-slate-200 font-medium block mt-0.5">{fidicInfo.engineerRole}</span>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/40 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-indigo-600 dark:text-indigo-400 font-bold block uppercase text-[9.5px]">Governing Jurisdiction</span>
                <span className="text-slate-800 dark:text-slate-200 font-medium block mt-0.5">{fidicInfo.governingLaw}</span>
              </div>
            </div>
          </div>

          {/* 3-Party Contractual Breach & Compliance Matrix */}
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-sm">
            <div className="p-3.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Scale className="w-4 h-4 text-indigo-500" />
                  <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wide">
                    3-Party Contractual Compliance Matrix
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Showing {filteredAnalysis.length} of {fidicAnalysis.length} clauses
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedParty('All')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      selectedParty === 'All'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    All ({fidicAnalysis.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedParty('Contractor')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                      selectedParty === 'Contractor'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <HardHat className="w-3.5 h-3.5" />
                    <span>Contractor ({contractorCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedParty('Supervision Consultant')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                      selectedParty === 'Supervision Consultant'
                        ? 'bg-purple-600 text-white'
                        : 'bg-white dark:bg-slate-800 text-purple-700 dark:text-purple-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>Consultant ({consultantCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedParty('Employer (Client)')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                      selectedParty === 'Employer (Client)'
                        ? 'bg-teal-600 text-white'
                        : 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Landmark className="w-3.5 h-3.5" />
                    <span>Employer ({employerCount})</span>
                  </button>
                </div>

                <div className="flex items-center gap-1 flex-wrap">
                  <Filter className="w-3 h-3 text-slate-400 mr-0.5" />
                  {(['All', 'Critical Risk', 'Action Required', 'Caution', 'Compliant'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                        statusFilter === st
                          ? 'bg-indigo-600 text-white font-bold'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-3.5">
              {filteredAnalysis.length === 0 ? (
                <div className="p-8 text-center text-slate-400 space-y-2">
                  <AlertCircle className="w-7 h-7 mx-auto text-slate-300" />
                  <p className="text-xs font-semibold">No compliance items match the selected filter.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredAnalysis.map((item, idx) => {
                    const cardKey = `${item.responsibleParty}-${item.category}-${idx}`;
                    const isExpanded = !!expandedMatrixKeys[cardKey];
                    const isContractor = item.responsibleParty === 'Contractor';
                    const isConsultant = item.responsibleParty === 'Supervision Consultant';

                    const statusColor =
                      item.status === 'Critical Risk'
                        ? 'text-rose-600 dark:text-rose-400'
                        : item.status === 'Action Required'
                        ? 'text-amber-600 dark:text-amber-400'
                        : item.status === 'Caution'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-emerald-600 dark:text-emerald-400';

                    return (
                      <div
                        key={cardKey}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-50/50 dark:bg-slate-900/35 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700/50 pb-2">
                          <div>
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              {isContractor ? (
                                <HardHat className="w-3 h-3 text-indigo-500" />
                              ) : isConsultant ? (
                                <Compass className="w-3 h-3 text-purple-500" />
                              ) : (
                                <Landmark className="w-3 h-3 text-teal-500" />
                              )}
                              <span>{item.responsibleParty}</span>
                              <span>·</span>
                              <span className="font-mono text-indigo-600 dark:text-indigo-400">{item.fidicSubClause}</span>
                            </div>
                            <h4 className="font-bold text-slate-900 dark:text-white text-xs mt-0.5">
                              {item.category}
                            </h4>
                          </div>

                          <span className={`text-[10px] font-black uppercase tracking-wider shrink-0 ${statusColor}`}>
                            {item.status}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          <strong className="text-slate-800 dark:text-slate-100">Summary: </strong>
                          {item.findings}
                        </p>

                        <div className="text-[11px] text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 flex items-start gap-2">
                          <CheckCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          <div className="flex-1">
                            <span className="text-[9.5px] font-bold uppercase text-indigo-600 dark:text-indigo-400 block">
                              Action
                            </span>
                            {item.recommendedAction}
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => toggleMatrixCard(cardKey)}
                            className="text-[10.5px] font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 flex items-center gap-1 cursor-pointer"
                          >
                            <span>{isExpanded ? 'Hide Legal Impact' : 'Legal Impact'}</span>
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                            <strong className="text-slate-800 dark:text-slate-100 block mb-0.5">Contractual Exposure:</strong>
                            {item.contractualImpact}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. MONTHLY PERFORMANCE EVALUATION & SCORING MATRIX TAB */}
      {activeSection === 'evaluation' && (
        <div className="space-y-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700/60 pb-3">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                Compliance &amp; Performance Audit — Contractor Evaluation Matrix
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live Project Controls &amp; Contract Administration Specialist evaluation across six weighted groups (with dedicated 15% Earned Value Management) for {specialistAuditResult.specialistAudit.selectedMonth}.
              </p>
            </div>
            {availableAuditMonths.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <label className="font-bold text-slate-600 dark:text-slate-300">Audit Month:</label>
                <select
                  value={auditMonthOverride}
                  onChange={e => setAuditMonthOverride(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-mono text-xs"
                >
                  <option value="">Latest ({specialistAuditResult.specialistAudit.selectedMonth})</option>
                  {availableAuditMonths.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <SpecialistContractorAuditPanel
            audit={specialistAuditResult.specialistAudit}
            theme="light"
            onPrintOrExport={() => window.print()}
          />
        </div>
      )}
    </div>
  );
}
