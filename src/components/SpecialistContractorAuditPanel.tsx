import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  DollarSign,
  Download,
  ExternalLink,
  FileText,
  HardHat,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  TrendingUp,
  Users
} from 'lucide-react';
import type {
  SpecialistAuditReport,
  SpecialistEvaluationGroup,
  SpecialistGroupId
} from '../lib/contractorEvaluationEngine';

interface SpecialistContractorAuditPanelProps {
  audit: SpecialistAuditReport;
  theme?: 'dark' | 'light';
  onInspectGoal?: (goalId: string) => void;
  onPrintOrExport?: () => void;
  compactHeader?: boolean;
}

const GROUP_ICONS: Record<SpecialistGroupId, React.ReactNode> = {
  schedule_progress: <Clock className="w-4 h-4" />,
  evm_performance: <Activity className="w-4 h-4" />,
  cost_time_compliance: <DollarSign className="w-4 h-4" />,
  resource_risk: <Users className="w-4 h-4" />,
  qa_qc: <ShieldCheck className="w-4 h-4" />,
  kpis_governance: <TrendingUp className="w-4 h-4" />,
  custom_criteria: <Sliders className="w-4 h-4" />
};

export default function SpecialistContractorAuditPanel({
  audit,
  theme = 'light',
  onInspectGoal,
  onPrintOrExport,
  compactHeader = false
}: SpecialistContractorAuditPanelProps) {
  const isDark = theme === 'dark';
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    schedule_progress: true,
    evm_performance: true,
    cost_time_compliance: true,
    resource_risk: true,
    qa_qc: true,
    kpis_governance: true,
    custom_criteria: true
  });

  const toggleGroup = (id: string) => {
    setExpandedGroups(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    audit.groups.forEach(g => {
      next[g.id] = true;
    });
    setExpandedGroups(next);
  };

  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    audit.groups.forEach(g => {
      next[g.id] = false;
    });
    setExpandedGroups(next);
  };

  const getScoreBadgeClass = (pct: number) => {
    if (pct >= 90) {
      return isDark
        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
        : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800';
    }
    if (pct >= 75) {
      return isDark
        ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
        : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-800';
    }
    if (pct >= 60) {
      return isDark
        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
        : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800';
    }
    return isDark
      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
      : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800';
  };

  const getEvidenceChipClass = (status?: 'positive' | 'warning' | 'critical' | 'neutral') => {
    if (status === 'positive') {
      return isDark
        ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/30'
        : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/60';
    }
    if (status === 'warning') {
      return isDark
        ? 'bg-amber-500/15 text-amber-200 border-amber-500/30'
        : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/60';
    }
    if (status === 'critical') {
      return isDark
        ? 'bg-rose-500/15 text-rose-200 border-rose-500/30'
        : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800/60';
    }
    return isDark
      ? 'bg-white/5 text-slate-200 border-white/10'
      : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  };

  const getPriorityBadgeClass = (priority: 'Critical' | 'High' | 'Medium' | 'Monitor') => {
    if (priority === 'Critical') {
      return 'bg-rose-600 text-white border-rose-700';
    }
    if (priority === 'High') {
      return 'bg-amber-500 text-slate-950 border-amber-600';
    }
    if (priority === 'Medium') {
      return isDark
        ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
        : 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800';
    }
    return isDark
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
      : 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
  };

  const panelCard = isDark
    ? 'bg-black/35 border border-white/10 rounded-xl'
    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/70 rounded-xl';

  const subtleCard = isDark
    ? 'bg-white/5 border border-white/10 rounded-xl'
    : 'bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/60 rounded-xl';

  const headingText = isDark ? 'text-white' : 'text-slate-900 dark:text-white';
  const bodyText = isDark ? 'text-slate-200' : 'text-slate-700 dark:text-slate-200';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400';

  const renderGroupCard = (group: SpecialistEvaluationGroup) => {
    const isExpanded = Boolean(expandedGroups[group.id]);
    const barColor =
      group.scorePct >= 90
        ? 'bg-emerald-500'
        : group.scorePct >= 75
          ? 'bg-blue-500'
          : group.scorePct >= 60
            ? 'bg-amber-500'
            : 'bg-rose-500';

    return (
      <div
        key={group.id}
        className={`${panelCard} overflow-hidden transition-shadow shadow-xs`}
      >
        {/* Group Header */}
        <div
          onClick={() => toggleGroup(group.id)}
          className={`p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 cursor-pointer ${
            isDark ? 'hover:bg-white/[0.04]' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
          } transition`}
        >
          <div className="space-y-1 flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`p-1.5 rounded-lg border ${
                  isDark
                    ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                    : 'bg-indigo-50 text-indigo-600 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                }`}
              >
                {GROUP_ICONS[group.id]}
              </span>
              <span
                className={`text-[10px] font-mono font-black uppercase px-2 py-0.5 rounded border ${
                  isDark
                    ? 'bg-white/10 text-indigo-200 border-white/15'
                    : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                }`}
              >
                Group {group.groupNumber} • {group.maxWeight}% Weight
              </span>
              <h5 className={`text-xs sm:text-sm font-black tracking-tight ${headingText}`}>
                {group.name}
              </h5>
            </div>
            <p className={`text-[11px] leading-snug ${mutedText}`}>
              <strong className={bodyText}>Objective:</strong> {group.objective}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 justify-between lg:justify-end">
            <div className="text-left lg:text-right font-mono">
              <div className={`text-sm sm:text-base font-black ${headingText}`}>
                {group.earnedPoints.toFixed(2)}{' '}
                <span className={`text-xs font-semibold ${mutedText}`}>/ {group.maxWeight.toFixed(0)} pts</span>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-bold lg:justify-end">
                <span className={group.scorePct >= 75 ? 'text-emerald-500' : group.scorePct >= 60 ? 'text-amber-500' : 'text-rose-500'}>
                  {group.scorePct.toFixed(1)}%
                </span>
                <span className="text-rose-500">
                  (-{group.deductionPoints.toFixed(2)} pts deducted)
                </span>
              </div>
            </div>

            <span className={`text-[10px] font-mono font-black px-2 py-1 rounded border uppercase ${getScoreBadgeClass(group.scorePct)}`}>
              {group.grade} ({group.letter})
            </span>

            <span className={`p-1 rounded-lg ${isDark ? 'bg-white/10 text-slate-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}`}>
              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </div>
        </div>

        {/* Progress Strip */}
        <div className={`h-1 w-full ${isDark ? 'bg-white/10' : 'bg-slate-100 dark:bg-slate-800'}`}>
          <div
            className={`h-full ${barColor} transition-all`}
            style={{ width: `${Math.min(100, Math.max(0, group.scorePct))}%` }}
          />
        </div>

        {/* Expanded Sub-Criteria Breakdown */}
        {isExpanded && (
          <div className={`p-3.5 sm:p-4 space-y-3 border-t ${isDark ? 'border-white/10 bg-black/20' : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30'}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
              <p className={bodyText}>
                <strong className={isDark ? 'text-indigo-300' : 'text-indigo-700 dark:text-indigo-300'}>Group Assessment:</strong>{' '}
                {group.summaryFinding}
              </p>
              {onInspectGoal && group.linkedGoalIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onInspectGoal(group.linkedGoalIds[0])}
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-lg border shrink-0 cursor-pointer transition ${
                    isDark
                      ? 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200 hover:bg-indigo-500/30'
                      : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-300'
                  }`}
                >
                  <ExternalLink className="w-3 h-3" />
                  Inspect Linked KPIs ({group.linkedGoalIds.join(', ')})
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {group.subCriteria.map(sub => {
                const statusBadge =
                  sub.status === 'Full Marks'
                    ? isDark
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                    : sub.status === 'Zero Marks / Critical'
                      ? isDark
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                      : isDark
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';

                return (
                  <div
                    key={sub.id}
                    className={`p-3 rounded-lg border space-y-2 ${
                      isDark
                        ? 'bg-slate-900/75 border-white/10'
                        : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${isDark ? 'bg-white/10 text-slate-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                          {sub.id}
                        </span>
                        <span className={`text-xs font-extrabold ${headingText}`}>{sub.name}</span>
                        <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded border uppercase ${statusBadge}`}>
                          {sub.status}
                        </span>
                        {sub.attributionScope && (
                          <span
                            className={`text-[9px] font-semibold px-2 py-0.5 rounded border ${
                              sub.attributionScope === 'Contractor-Attributable'
                                ? isDark
                                  ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40'
                                  : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800'
                                : isDark
                                  ? 'bg-white/10 text-slate-300 border-white/15'
                                  : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {sub.attributionScope}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 font-mono text-xs shrink-0">
                        <span className={headingText}>
                          <strong>{sub.earnedPoints.toFixed(2)}</strong> / {sub.maxPoints.toFixed(2)} pts
                        </span>
                        <span className={`text-[11px] font-bold ${sub.deductionPoints > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                          {sub.deductionPoints > 0 ? `-${sub.deductionPoints.toFixed(2)} pts` : '0.00 ded.'}
                        </span>
                        <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${getScoreBadgeClass(sub.scorePct)} border`}>
                          {sub.scorePct.toFixed(1)}%
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                      <div className={`p-2 rounded border ${isDark ? 'bg-black/30 border-white/5' : 'bg-slate-50 dark:bg-slate-800/50 border-slate-100 dark:border-slate-800'}`}>
                        <span className={`text-[9.5px] font-black uppercase tracking-wider block mb-0.5 ${isDark ? 'text-indigo-300' : 'text-indigo-700 dark:text-indigo-300'}`}>
                          Scoring Rule Applied
                        </span>
                        <p className={mutedText}>{sub.ruleApplied}</p>
                      </div>
                      <div className={`p-2 rounded border ${isDark ? 'bg-black/30 border-white/5' : 'bg-slate-50 dark:bg-slate-800/50 border-slate-100 dark:border-slate-800'}`}>
                        <span className={`text-[9.5px] font-black uppercase tracking-wider block mb-0.5 ${sub.deductionPoints > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                          Deduction Justification & Findings
                        </span>
                        <p className={bodyText}>{sub.deductionJustification}</p>
                      </div>
                    </div>

                    {sub.evidenceMetrics.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {sub.evidenceMetrics.map((m, idx) => (
                          <span
                            key={`${sub.id}-ev-${idx}`}
                            className={`inline-flex items-center gap-1.5 text-[10px] font-mono px-2 py-0.5 rounded border ${getEvidenceChipClass(m.status)}`}
                          >
                            <span className="opacity-75">{m.label}:</span>
                            <strong className="font-bold">{m.value}</strong>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Specialist Header */}
      {!compactHeader && (
        <div
          className={`p-4 sm:p-5 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            isDark
              ? 'bg-black/40 border-indigo-500/40'
              : 'bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white border-indigo-800/60 shadow-md'
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="p-1.5 rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                <Scale className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-mono font-black uppercase tracking-wider px-2.5 py-0.5 rounded bg-indigo-500/25 text-indigo-200 border border-indigo-400/40">
                {audit.rolePersona}
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-white/10 text-amber-300 border border-white/15">
                Evaluation Period: {audit.selectedMonth}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black tracking-tight text-white">
              Contractor Compliance &amp; Performance Audit — {audit.projectName}
            </h3>
            <p className="text-xs text-indigo-200/85">
              Contractor: <strong className="text-white">{audit.contractorName}</strong> &bull; {audit.groups.length}-Group Weighted Evaluation Framework ({audit.groups.map(g => `${g.maxWeight}% ${g.name.split(' ')[0]}`).join(', ')})
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            <div className="px-4 py-2.5 rounded-xl bg-black/35 border border-white/15 text-right font-mono">
              <span className="text-[9.5px] uppercase tracking-wider text-indigo-300 block font-bold">
                Final Weighted Score
              </span>
              <div className="text-xl font-black text-white">
                {audit.finalScore.totalEarnedPoints.toFixed(2)}{' '}
                <span className="text-xs text-slate-300">/ 100 pts</span>
              </div>
              <div className="text-[10px] font-bold text-amber-300">
                {audit.finalScore.classification} &bull; {audit.finalScore.scaleValue.toFixed(2)} / 5.00
              </div>
            </div>
            {onPrintOrExport && (
              <button
                type="button"
                onClick={onPrintOrExport}
                className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-1.5 transition shadow-sm cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Print / Export Audit
              </button>
            )}
          </div>
        </div>
      )}

      {/* 1. EXECUTIVE SUMMARY */}
      <div className={`${subtleCard} p-4 space-y-3`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-2.5 border-slate-200/70 dark:border-white/10">
          <div>
            <span className={`text-[10px] font-black uppercase tracking-wider block ${isDark ? 'text-indigo-300' : 'text-indigo-600 dark:text-indigo-400'}`}>
              1. Executive Summary
            </span>
            <h4 className={`text-sm font-black mt-0.5 ${headingText}`}>
              Overall Monthly Rating: {audit.executiveSummary.overallMonthlyRating}
            </h4>
          </div>
          <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
            <span className={`px-2.5 py-1 rounded-lg border font-bold ${getScoreBadgeClass(audit.executiveSummary.compositeScorePct)}`}>
              {audit.executiveSummary.compositeScorePct.toFixed(1)}% ({audit.executiveSummary.scaleValue.toFixed(2)} / 5.00)
            </span>
            <span className={`px-2.5 py-1 rounded-lg border font-bold ${isDark ? 'bg-rose-500/15 text-rose-300 border-rose-500/30' : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800'}`}>
              Total Deductions: -{audit.executiveSummary.totalDeductions.toFixed(2)} pts
            </span>
          </div>
        </div>

        <p className={`text-xs leading-relaxed ${bodyText}`}>
          {audit.executiveSummary.narrative}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className={`${panelCard} p-3 space-y-1.5`}>
            <div className="flex items-center gap-1.5 text-xs font-black text-emerald-500">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Key Highlights</span>
            </div>
            <ul className="space-y-1 text-[11px]">
              {audit.executiveSummary.highlights.map((h, i) => (
                <li key={`hl-${i}`} className={`flex items-start gap-1.5 ${bodyText}`}>
                  <span className="text-emerald-500 font-bold mt-0.5">&bull;</span>
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${panelCard} p-3 space-y-1.5`}>
            <div className="flex items-center gap-1.5 text-xs font-black text-rose-500">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Red Flags &amp; Contractual Exposure</span>
            </div>
            <ul className="space-y-1 text-[11px]">
              {audit.executiveSummary.redFlags.map((rf, i) => (
                <li key={`rf-${i}`} className={`flex items-start gap-1.5 ${bodyText}`}>
                  <span className="text-rose-500 font-bold mt-0.5">&bull;</span>
                  <span>{rf}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* 2. GROUP BREAKDOWN (1–6) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className={`text-[10px] font-black uppercase tracking-wider block ${isDark ? 'text-indigo-300' : 'text-indigo-600 dark:text-indigo-400'}`}>
              2. Group Breakdown (1–6)
            </span>
            <h4 className={`text-sm font-black flex items-center gap-1.5 ${headingText}`}>
              <FileText className="w-4 h-4 text-indigo-500" />
              Scores Achieved vs. Maximum Weight &amp; Itemized Deductions
            </h4>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={expandAll}
              className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer transition ${
                isDark
                  ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
              }`}
            >
              Expand All Groups
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer transition ${
                isDark
                  ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
              }`}
            >
              Collapse All
            </button>
          </div>
        </div>

        {/* Compact Summary Comparison Matrix Table */}
        <div className={`${panelCard} overflow-x-auto`}>
          <table className="w-full text-xs text-left">
            <thead className={`text-[10px] font-mono uppercase font-extrabold border-b ${isDark ? 'bg-slate-900 text-indigo-300 border-white/10' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-indigo-300 border-slate-200 dark:border-slate-700'}`}>
              <tr>
                <th className="px-3 py-2.5">Group</th>
                <th className="px-3 py-2.5 text-center">Max Weight</th>
                <th className="px-3 py-2.5 text-center">Score Achieved</th>
                <th className="px-3 py-2.5 text-center">Deductions</th>
                <th className="px-3 py-2.5 text-center">Achieved %</th>
                <th className="px-3 py-2.5 text-right">Band</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-white/10' : 'divide-slate-200 dark:divide-slate-800'}`}>
              {audit.groups.map(g => (
                <tr
                  key={`tbl-${g.id}`}
                  onClick={() => toggleGroup(g.id)}
                  className={`cursor-pointer transition ${isDark ? 'hover:bg-white/[0.04]' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'}`}
                >
                  <td className={`px-3 py-2 font-bold ${headingText}`}>
                    {g.groupNumber}. {g.name}
                  </td>
                  <td className={`px-3 py-2 text-center font-mono font-bold ${mutedText}`}>
                    {g.maxWeight.toFixed(0)} pts ({g.maxWeight}%)
                  </td>
                  <td className={`px-3 py-2 text-center font-mono font-black ${headingText}`}>
                    {g.earnedPoints.toFixed(2)} pts
                  </td>
                  <td className="px-3 py-2 text-center font-mono font-bold text-rose-500">
                    -{g.deductionPoints.toFixed(2)} pts
                  </td>
                  <td className="px-3 py-2 text-center font-mono font-bold">
                    <span className={g.scorePct >= 75 ? 'text-emerald-500' : g.scorePct >= 60 ? 'text-amber-500' : 'text-rose-500'}>
                      {g.scorePct.toFixed(1)}%
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <span className={`text-[10px] font-mono font-black px-2 py-0.5 rounded border uppercase ${getScoreBadgeClass(g.scorePct)}`}>
                      {g.grade} ({g.letter})
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className={`font-mono font-black text-xs border-t-2 ${isDark ? 'bg-slate-900 border-indigo-500/60 text-white' : 'bg-slate-50 dark:bg-slate-800/80 border-indigo-400 text-slate-900 dark:text-white'}`}>
              <tr>
                <td className="px-3 py-2.5 uppercase">Total Composite Weighted Score</td>
                <td className="px-3 py-2.5 text-center">{audit.finalScore.totalMaxWeight} pts (100%)</td>
                <td className="px-3 py-2.5 text-center text-emerald-500">{audit.finalScore.totalEarnedPoints.toFixed(2)} pts</td>
                <td className="px-3 py-2.5 text-center text-rose-500">-{audit.finalScore.totalDeductions.toFixed(2)} pts</td>
                <td className="px-3 py-2.5 text-center">{audit.finalScore.compositeScorePct.toFixed(1)}%</td>
                <td className="px-3 py-2.5 text-right">{audit.finalScore.grade} ({audit.finalScore.letter})</td>
              </tr>
            </tfoot>
          </table>
          <div className={`px-3 py-2 border-t text-[10px] font-mono flex flex-wrap items-center gap-x-3 gap-y-1 ${isDark ? 'bg-slate-900/60 border-white/10 text-slate-300' : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}`}>
            <span className="font-bold uppercase tracking-wider opacity-80">Standard Rating Scale:</span>
            <span><strong className="text-emerald-500">A</strong> 90–100% Excellent</span>
            <span><strong className="text-blue-500">B</strong> 75–89.9% Good</span>
            <span><strong className="text-amber-500">C</strong> 60–74.9% Satisfactory</span>
            <span><strong className="text-orange-500">D</strong> 45–59.9% Marginal</span>
            <span><strong className="text-rose-500">F</strong> &lt;45% Non-Performing Contractor</span>
            <span className="ml-auto opacity-80">Time Overrun: days past orig. completion ÷ orig. days (≤10%=100%, 10–20%=50%, &gt;20%=0%). Cost Overrun: add. cost ÷ orig. contract (&lt;5%=100%, 5–10%=75%, 10–20%=50%, &gt;20%=0%).</span>
          </div>
        </div>

        {/* Detailed Expandable Cards for Groups 1–6 */}
        <div className="space-y-3">
          {audit.groups.map(renderGroupCard)}
        </div>
      </div>

      {/* 3. ACTION PLAN */}
      <div className={`${subtleCard} p-4 space-y-3`}>
        <div className="flex items-center justify-between gap-2 flex-wrap border-b pb-2.5 border-slate-200/70 dark:border-white/10">
          <div>
            <span className={`text-[10px] font-black uppercase tracking-wider block ${isDark ? 'text-indigo-300' : 'text-indigo-600 dark:text-indigo-400'}`}>
              3. Action Plan
            </span>
            <h4 className={`text-sm font-black flex items-center gap-1.5 ${headingText}`}>
              <ClipboardCheck className="w-4 h-4 text-amber-500" />
              Required Corrective Actions &amp; Deadlines for Low-Scoring Areas
            </h4>
          </div>
          <span className={`text-[10px] font-mono font-bold ${mutedText}`}>
            {audit.actionPlan.length} Action Item(s) Issued
          </span>
        </div>

        <div className="space-y-2">
          {audit.actionPlan.map(item => (
            <div
              key={item.id}
              className={`${panelCard} p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3`}
            >
              <div className="space-y-1 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-[9.5px] font-black uppercase px-2 py-0.5 rounded border ${getPriorityBadgeClass(item.priority)}`}>
                    {item.priority}
                  </span>
                  <span className={`text-[10px] font-mono font-bold ${mutedText}`}>
                    Group {item.groupNumber}: {item.groupName}
                  </span>
                  <span className={`text-xs font-extrabold ${headingText}`}>
                    &bull; {item.area}
                  </span>
                </div>
                <p className={`text-xs leading-relaxed ${bodyText}`}>{item.requiredAction}</p>
                <div className="flex items-center gap-3 flex-wrap text-[10px] font-mono">
                  <span className={isDark ? 'text-indigo-300' : 'text-indigo-700 dark:text-indigo-300'}>
                    <strong>Clause:</strong> {item.clauseRef}
                  </span>
                  <span className={mutedText}>
                    <strong>Owner:</strong> {item.owner}
                  </span>
                  <span className="text-rose-500 font-bold">
                    Impact: -{item.deductionPoints.toFixed(2)} pts ({item.scorePct.toFixed(1)}%)
                  </span>
                </div>
              </div>
              <div className={`px-3 py-2 rounded-lg border font-mono text-right shrink-0 ${isDark ? 'bg-black/40 border-white/10' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'}`}>
                <span className={`text-[9px] uppercase font-bold block ${mutedText}`}>Target Deadline</span>
                <span className={`text-xs font-black ${item.priority === 'Critical' ? 'text-rose-500' : headingText}`}>
                  {item.deadline}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. FINAL WEIGHTED SCORE */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white border border-indigo-500/40 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-widest text-indigo-300 font-bold block">
            4. Final Weighted Score &amp; Performance Classification
          </span>
          <div className="flex items-baseline gap-3 flex-wrap">
            <h4 className="text-xl sm:text-2xl font-black font-mono text-white">
              {audit.finalScore.totalEarnedPoints.toFixed(2)} / {audit.finalScore.totalMaxWeight} pts ({audit.finalScore.compositeScorePct.toFixed(1)}%)
            </h4>
            <span className="text-xs font-mono font-bold text-amber-300">
              Scale: {audit.finalScore.scaleValue.toFixed(2)} / 5.00 &bull; Deductions: -{audit.finalScore.totalDeductions.toFixed(2)} pts
            </span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {audit.finalScore.standingNote}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-center font-mono">
            <span className="text-[9px] uppercase tracking-wider text-indigo-200 block">Classification</span>
            <span className="text-sm font-black text-emerald-300">
              {audit.finalScore.classification}
            </span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-black/40 border border-white/20 flex flex-col items-center justify-center font-mono font-black">
            <span className="text-lg text-white">{audit.finalScore.letter}</span>
            <span className="text-[8px] uppercase text-slate-300">Grade</span>
          </div>
        </div>
      </div>
    </div>
  );
}
