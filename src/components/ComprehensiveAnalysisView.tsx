import { useState, useMemo, useEffect } from 'react';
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

type AnalysisSectionTab = 'summary' | 'fidic' | 'forecast' | 'operations' | 'schedule' | 'evaluation';
type ScheduleSubTab = 'comparison' | 'integrity';

interface UnifiedContractualIssue {
  id: string;
  topicKey: string;
  title: string;
  responsibleParty: 'Contractor' | 'Supervision Consultant' | 'Employer (Client)' | 'All Parties' | 'Multiple Parties';
  status: 'Critical Risk' | 'Action Required' | 'Caution' | 'Compliant';
  priority: 'Immediate' | 'High' | 'Medium' | 'Routine';
  subClause: string;
  finding: string;
  recommendedAction: string;
  legalBasis: string;
}

function getCanonicalTopicKey(subClause: string, text: string): string {
  const combined = `${subClause} ${text}`.toLowerCase();
  if (combined.includes('row') || combined.includes('right of access') || combined.includes('site possession') || combined.includes('42.1') || combined.includes('2.1')) {
    return 'row-access';
  }
  if (combined.includes('claim') || combined.includes('28-day') || combined.includes('20.1') || combined.includes('53.1')) {
    return 'claims-notice';
  }
  if (combined.includes('delay') || combined.includes('lag') || combined.includes('acceleration') || combined.includes('rate of progress') || combined.includes('8.6') || combined.includes('46.1')) {
    return 'schedule-progress';
  }
  if (combined.includes('guarantee') || combined.includes('security') || combined.includes('bond') || combined.includes('4.2') || combined.includes('10.1')) {
    return 'securities';
  }
  if (combined.includes('certification sla') || combined.includes('28-day statutory')) {
    return 'ipc-certification';
  }
  if (combined.includes('disbursement') || combined.includes('late interest') || combined.includes('price escalation') || combined.includes('price adjustment') || combined.includes('14.7') || combined.includes('14.8')) {
    return 'ipc-payment';
  }
  if (combined.includes('technical review') || combined.includes('rfi') || combined.includes('submittal review')) {
    return 'rfi-review';
  }
  if (combined.includes('design approval') || combined.includes('design obligations') || combined.includes('design-build')) {
    return 'design-control';
  }
  if (combined.includes('boq') || combined.includes('re-rating') || combined.includes('scope revisions') || combined.includes('variation')) {
    return 'variations-boq';
  }
  if (combined.includes('impartial determination') || combined.includes('3.5') || combined.includes('3.7')) {
    return 'engineer-determination';
  }
  return combined.replace(/[^a-z0-9]+/g, '-').slice(0, 48);
}

function getPriorityRank(priority: UnifiedContractualIssue['priority']): number {
  if (priority === 'Immediate') return 0;
  if (priority === 'High') return 1;
  if (priority === 'Medium') return 2;
  return 3;
}

function getStatusRank(status: UnifiedContractualIssue['status']): number {
  if (status === 'Critical Risk') return 0;
  if (status === 'Action Required') return 1;
  if (status === 'Caution') return 2;
  return 3;
}

function getStatusTone(status: UnifiedContractualIssue['status']): string {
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

function shortClause(subClause: string): string {
  return subClause.split(' [')[0].trim();
}

function shortContractTitle(title: string): string {
  return title
    .replace(/^Contractor\s+/i, '')
    .replace(/^Supervision Consultant\s+/i, '')
    .replace(/^Employer\s+/i, '')
    .replace(/\s*\(Design-Build\)\s*/gi, ' (DB)')
    .replace(/\s*Obligations?\s*&\s*Submittal Fitness/i, ' Liability')
    .replace(/\s*&\s*Work Program Lag/i, ' — Lag')
    .replace(/\s*Expiration Default/i, ' Expiry')
    .replace(/\s*Compliance$/i, '')
    .trim();
}

function contractualBrief(text: string): string {
  const cleaned = text
    .replace(/\s*\[[^\]]+\]/g, '')
    .replace(/\bSupervision Consultant\b/g, 'Engineer')
    .replace(/\bExtension of Time \(EOT\)/gi, 'EOT')
    .replace(/\bInterim Payment Certificate\(s\)/gi, 'IPC(s)')
    .replace(/\bInterim Payment Certificates?\b/gi, 'IPC')
    .replace(/\bstatutory FIDIC deadline\b/gi, 'payment period')
    .replace(/\bstatutory (\d+-day) contractual payment window\b/gi, '$1 payment period')
    .replace(/\b28-day statutory SLA\b/gi, '28-day certification period')
    .replace(/\b21-day review SLA\b/gi, '21-day review period')
    .replace(/\bERA PMO & Finance Directorate must\b/gi, 'Employer shall')
    .replace(/\bERA ROW Directorate must\b/gi, 'Employer shall')
    .replace(/\bERA Change Control Committee must\b/gi, 'Employer shall')
    .replace(/\bIssue formal ERA PMO directive to Engineer to\b/gi, 'Direct Engineer to')
    .replace(/\bDirect Engineer Resident Engineer to\b/gi, 'Direct Engineer to')
    .replace(/\bRequire Engineer to\b/gi, 'Engineer shall')
    .replace(/\bIssue formal Acceleration Order requiring Contractor to\b/gi, 'Instruct Contractor to')
    .replace(/\bIssue immediate 14-day cure notice under\b/gi, 'Serve 14-day Notice to Correct under')
    .replace(/\bis obligated under .+? to\b/gi, 'shall')
    .replace(/\bmust submit\b/gi, 'shall submit')
    .replace(/\bcurrently registered in dispute log\b/gi, 'logged')
    .replace(/\bwith adequate expiration buffer\b/gi, 'and current')
    .replace(/\s+/g, ' ')
    .trim();

  const firstSentence = cleaned.match(/^[^.!?]+[.!?]/);
  if (firstSentence && firstSentence[0].length <= 135) {
    return firstSentence[0].trim();
  }
  return cleaned.length > 135 ? `${cleaned.slice(0, 132).trim()}…` : cleaned;
}

function shortPartyLabel(party: UnifiedContractualIssue['responsibleParty']): string {
  if (party === 'Supervision Consultant') return 'Engineer';
  if (party === 'Employer (Client)') return 'Employer';
  return party;
}

function shortStatusLabel(status: UnifiedContractualIssue['status']): string {
  if (status === 'Critical Risk') return 'Default / Risk';
  if (status === 'Action Required') return 'Notice Due';
  return status;
}

export default function ComprehensiveAnalysisView({
  project,
  onUpdateProject,
  isReadonly = false
}: ComprehensiveAnalysisViewProps) {
  const [activeSection, setActiveSection] = useState<AnalysisSectionTab>('summary');
  const [scheduleSubTab, setScheduleSubTab] = useState<ScheduleSubTab>('comparison');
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

  // FIDIC data merged into ONE deduplicated issue list (zero duplicates between recommendations & compliance matrix!)
  const fidicInfo = useMemo(() => getFidicContractInfo(project), [project]);
  const fidicAnalysis = useMemo(() => generateFidicContractualAnalysis(project), [project]);
  const executiveRecommendations = useMemo(() => generateFidicExecutiveRecommendations(project), [project]);

  const unifiedIssues = useMemo<UnifiedContractualIssue[]>(() => {
    const byTopic = new Map<string, UnifiedContractualIssue>();

    // 1. Seed with structured compliance matrix entries
    fidicAnalysis.forEach((item, idx) => {
      const topicKey = getCanonicalTopicKey(item.fidicSubClause, item.category);
      const inferredPriority: UnifiedContractualIssue['priority'] =
        item.status === 'Critical Risk'
          ? 'Immediate'
          : item.status === 'Action Required'
            ? 'High'
            : item.status === 'Caution'
              ? 'Medium'
              : 'Routine';

      byTopic.set(topicKey, {
        id: `fidic-${topicKey}-${idx}`,
        topicKey,
        title: item.category,
        responsibleParty: item.responsibleParty,
        status: item.status,
        priority: inferredPriority,
        subClause: item.fidicSubClause,
        finding: item.findings,
        recommendedAction: item.recommendedAction,
        legalBasis: item.contractualImpact
      });
    });

    // 2. Merge executive recommendations without creating duplicates
    executiveRecommendations.forEach((rec, idx) => {
      const topicKey = getCanonicalTopicKey(rec.subClause, rec.title);
      const existing = byTopic.get(topicKey);
      if (existing) {
        // Keep the more urgent priority only if existing isn't already Compliant
        if (existing.status !== 'Compliant' && getPriorityRank(rec.priority) < getPriorityRank(existing.priority)) {
          existing.priority = rec.priority;
        }
        // Enrich legal basis if recommendation adds clause detail not already present
        if (rec.clauseMandate && !existing.legalBasis.includes(rec.clauseMandate)) {
          existing.legalBasis = `${existing.legalBasis} ${rec.clauseMandate}`.trim();
        }
        return;
      }

      const mappedParty: UnifiedContractualIssue['responsibleParty'] =
        rec.stakeholder.includes('Employer')
          ? 'Employer (Client)'
          : rec.stakeholder.includes('Consultant')
            ? 'Supervision Consultant'
            : rec.stakeholder.includes('Contractor')
              ? 'Contractor'
              : 'All Parties';

      byTopic.set(topicKey, {
        id: `rec-${topicKey}-${idx}`,
        topicKey,
        title: rec.title,
        responsibleParty: mappedParty,
        status: rec.priority === 'Immediate' ? 'Critical Risk' : rec.priority === 'High' ? 'Action Required' : 'Caution',
        priority: rec.priority,
        subClause: rec.subClause,
        finding: rec.finding,
        recommendedAction: rec.actionableStep,
        legalBasis: rec.clauseMandate
      });
    });

    return Array.from(byTopic.values()).sort((a, b) => {
      const statusDiff = getStatusRank(a.status) - getStatusRank(b.status);
      if (statusDiff !== 0) return statusDiff;
      return getPriorityRank(a.priority) - getPriorityRank(b.priority);
    });
  }, [fidicAnalysis, executiveRecommendations]);

  // Derived counts from deduplicated list
  const actionableIssues = useMemo(
    () => unifiedIssues.filter(i => i.status !== 'Compliant'),
    [unifiedIssues]
  );
  const criticalCount = useMemo(
    () => unifiedIssues.filter(i => i.status === 'Critical Risk' || i.status === 'Action Required').length,
    [unifiedIssues]
  );
  const contractorCount = useMemo(
    () => unifiedIssues.filter(a => a.responsibleParty === 'Contractor').length,
    [unifiedIssues]
  );
  const consultantCount = useMemo(
    () => unifiedIssues.filter(a => a.responsibleParty === 'Supervision Consultant').length,
    [unifiedIssues]
  );
  const employerCount = useMemo(
    () => unifiedIssues.filter(a => a.responsibleParty === 'Employer (Client)').length,
    [unifiedIssues]
  );

  // Filters & stable-ID expand state (fixes bug where filtering opened wrong item!)
  const [selectedParty, setSelectedParty] = useState<'All' | 'Contractor' | 'Supervision Consultant' | 'Employer (Client)'>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Open' | 'Critical Risk' | 'Action Required' | 'Caution' | 'Compliant'>('All');
  const [issueSearch, setIssueSearch] = useState('');
  const [expandedIssueIds, setExpandedIssueIds] = useState<Record<string, boolean>>({});

  const filteredIssues = useMemo(() => {
    const q = issueSearch.trim().toLowerCase();
    return unifiedIssues.filter(item => {
      if (selectedParty !== 'All' && item.responsibleParty !== selectedParty) return false;
      if (statusFilter === 'Open' && item.status === 'Compliant') return false;
      if (statusFilter !== 'All' && statusFilter !== 'Open' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subClause.toLowerCase().includes(q) ||
        item.finding.toLowerCase().includes(q) ||
        item.recommendedAction.toLowerCase().includes(q) ||
        item.responsibleParty.toLowerCase().includes(q)
      );
    });
  }, [unifiedIssues, selectedParty, statusFilter, issueSearch]);

  const toggleIssueDetails = (id: string) => {
    setExpandedIssueIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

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
        bc.onmessage = ev => {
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
    [project.id, project.dailyActivities, project.dailySiteLogs, project.lastModifiedAt, syncPulseTick]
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

  const navTabs: { id: AnalysisSectionTab; label: string }[] = [
    { id: 'summary', label: 'Summary' },
    { id: 'fidic', label: `Register (${actionableIssues.length})` },
    { id: 'forecast', label: 'Cost Forecast' },
    { id: 'operations', label: 'Site Log' },
    { id: 'schedule', label: 'Schedule Audit' },
    { id: 'evaluation', label: 'Evaluation' }
  ];

  const renderIssueRow = (item: UnifiedContractualIssue) => {
    const isExpanded = Boolean(expandedIssueIds[item.id]);
    return (
      <div
        key={item.id}
        className="px-6 py-3.5 space-y-1.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
              <span className={`font-semibold ${getStatusTone(item.status)}`}>{shortStatusLabel(item.status)}</span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
              <span className="font-medium text-slate-600 dark:text-slate-300">{shortPartyLabel(item.responsibleParty)}</span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
              <span className="font-mono text-slate-500 dark:text-slate-400">{shortClause(item.subClause)}</span>
            </div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
              {shortContractTitle(item.title)}
            </h4>
          </div>

          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={() => toggleIssueDetails(item.id)}
            className="self-start sm:self-center text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
          >
            <span>{isExpanded ? 'Hide' : 'Clause'}</span>
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
          </button>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-snug">
          {contractualBrief(item.finding)}
        </p>
        <p className="text-xs text-slate-800 dark:text-slate-200 leading-snug">
          <span className="font-semibold">Remedy: </span>
          {contractualBrief(item.recommendedAction)}
        </p>

        {isExpanded && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 leading-snug">
            <span className="font-semibold text-slate-800 dark:text-slate-200">Liability ({shortClause(item.subClause)}): </span>
            {contractualBrief(item.legalBasis)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5 pb-12 text-slate-700 dark:text-slate-200">
      {/* Unified Header, Navigation & Compact 4-Metric Hairline Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Comprehensive Analysis
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {project.name} · {fidicInfo.fidicName} · {fidicInfo.deliveryMethodName}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Comprehensive analysis sections"
            className="inline-flex flex-wrap items-center gap-0.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 self-start xl:self-auto"
          >
            {navTabs.map(tab => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeSection === tab.id}
                onClick={() => setActiveSection(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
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

        {/* Single 4-Metric Hairline Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
          <button
            type="button"
            onClick={() => setActiveSection('schedule')}
            className="px-5 py-3 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Progress</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                Plan {plannedPct.toFixed(1)}% · SPI {SPI.toFixed(2)} · CPI {CPI.toFixed(2)}
              </div>
            </div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
              {physicalPct.toFixed(1)}%
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('forecast')}
            className="px-5 py-3 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Contract Balance</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                {remainingPct.toFixed(1)}% unexecuted
              </div>
            </div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
              {formatBr(remainingValue)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('operations')}
            className="px-5 py-3 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Site Records</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                Plant {dailyOps.equipmentUtilizationPct}% · {dailyOps.totalNotesLogged} entries
              </div>
            </div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
              {dailyOps.totalLoggedDays}
              <span className="text-xs font-sans font-normal text-slate-400 ml-0.5">d</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('Open');
              setActiveSection('fidic');
            }}
            className="px-5 py-3 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Open Notices</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {actionableIssues.length} of {unifiedIssues.length} clauses
              </div>
            </div>
            <div
              className={`text-lg font-semibold font-mono tabular-nums shrink-0 ${
                criticalCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {criticalCount}
            </div>
          </button>
        </div>
      </section>

      {/* SUMMARY TAB */}
      {activeSection === 'summary' && (
        <div className="space-y-5">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Active Contractual Notices
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {actionableIssues.length > 0
                    ? `Top ${Math.min(4, actionableIssues.length)} obligations · ${fidicInfo.fidicName}`
                    : 'All audited obligations compliant.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection('fidic')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Full Register ({unifiedIssues.length})</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {actionableIssues.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-emerald-700 dark:text-emerald-400">
                No outstanding defaults or notices.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {actionableIssues.slice(0, 4).map(renderIssueRow)}
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Valuation &amp; Time
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveSection('forecast')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Forecast</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 py-3 border-y border-slate-100 dark:border-slate-800 font-mono tabular-nums text-xs">
                <div className="space-y-0.5">
                  <div className="font-sans text-slate-500 dark:text-slate-400">Contract Sum (BAC)</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{formatBr(BAC)}</div>
                </div>
                <div className="space-y-0.5">
                  <div className="font-sans text-slate-500 dark:text-slate-400">Earned Value (EV)</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{formatBr(EV)}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setScheduleSubTab('comparison');
                    setActiveSection('schedule');
                  }}
                  className="text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>CPM / Linear Variance</span>
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScheduleSubTab('integrity');
                    setActiveSection('schedule');
                  }}
                  className="text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Monthly Data Audit</span>
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Site Resources
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveSection('operations')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Site Log</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 py-3 border-y border-slate-100 dark:border-slate-800 font-mono tabular-nums text-xs">
                <div className="space-y-0.5">
                  <div className="font-sans text-slate-500 dark:text-slate-400">Average workforce</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {dailyOps.avgCrewPerDay}
                    <span className="font-sans font-normal text-slate-400 ml-1">/ day</span>
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="font-sans text-slate-500 dark:text-slate-400">Plant efficiency</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {dailyOps.plantOutputEfficiencyPct}%
                  </div>
                </div>
              </div>

              {dailyOps.operationalSignals.length > 0 ? (
                <div className="space-y-2 text-xs">
                  {dailyOps.operationalSignals.slice(0, 2).map((sig, idx) => (
                    <div key={`sig-${idx}`} className="space-y-0.5">
                      <div className={`font-medium ${getSignalTone(sig.severity)}`}>{sig.title}</div>
                      <p className="text-slate-600 dark:text-slate-400 line-clamp-1">{sig.detail}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No field alerts recorded yet.
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {/* FIDIC & ACTIONS TAB (Single Deduplicated Governance + Issue Log) */}
      {activeSection === 'fidic' && (
        <div className="space-y-5">
          {/* Governance Strip */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {fidicInfo.fidicName} · {fidicInfo.deliveryMethodName}
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">{fidicInfo.contractType}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="px-6 py-3.5 space-y-0.5">
                <div className="text-slate-500 dark:text-slate-400">Design Liability</div>
                <div className="font-medium text-slate-900 dark:text-slate-100">{contractualBrief(fidicInfo.designResponsibility)}</div>
              </div>
              <div className="px-6 py-3.5 space-y-0.5">
                <div className="text-slate-500 dark:text-slate-400">Engineer Authority</div>
                <div className="font-medium text-slate-900 dark:text-slate-100">{contractualBrief(fidicInfo.engineerRole)}</div>
              </div>
              <div className="px-6 py-3.5 space-y-0.5">
                <div className="text-slate-500 dark:text-slate-400">Governing Law</div>
                <div className="font-medium text-slate-900 dark:text-slate-100">{fidicInfo.governingLaw}</div>
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    FIDIC Compliance Register
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {filteredIssues.length} of {unifiedIssues.length} clauses
                  </p>
                </div>
                {(selectedParty !== 'All' || statusFilter !== 'All' || issueSearch.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedParty('All');
                      setStatusFilter('All');
                      setIssueSearch('');
                    }}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                <div className="inline-flex flex-wrap items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
                  {[
                    { id: 'All', label: `All (${unifiedIssues.length})` },
                    { id: 'Contractor', label: `Contractor (${contractorCount})` },
                    { id: 'Supervision Consultant', label: `Engineer (${consultantCount})` },
                    { id: 'Employer (Client)', label: `Employer (${employerCount})` }
                  ].map(party => (
                    <button
                      key={party.id}
                      type="button"
                      onClick={() => setSelectedParty(party.id as typeof selectedParty)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                        selectedParty === party.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {party.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 flex-1 lg:justify-end">
                  <div className="relative flex-1 sm:flex-none sm:w-56">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      type="text"
                      value={issueSearch}
                      onChange={e => setIssueSearch(e.target.value)}
                      placeholder="Search clause or obligation..."
                      aria-label="Search contractual register"
                      className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    />
                    {issueSearch && (
                      <button
                        type="button"
                        onClick={() => setIssueSearch('')}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <select
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
                    aria-label="Filter by compliance status"
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <option value="All">All</option>
                    <option value="Open">Open only ({actionableIssues.length})</option>
                    <option value="Critical Risk">Default / Risk</option>
                    <option value="Action Required">Notice Due</option>
                    <option value="Caution">Caution</option>
                    <option value="Compliant">Compliant</option>
                  </select>
                </div>
              </div>
            </div>

            {filteredIssues.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No matching clauses.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredIssues.map(renderIssueRow)}
              </div>
            )}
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
                Site Diary &amp; Resources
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
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={notesSearch}
                onChange={e => setNotesSearch(e.target.value)}
                aria-label="Search daily notes, dates, or equipment"
                placeholder="Search notes, date, equipment..."
                className="pl-8 pr-7 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 w-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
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

          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800 border-b border-slate-100 dark:border-slate-800">
            <div className="px-5 py-3 space-y-0.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Site Days</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {dailyOps.totalLoggedDays}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {dailyOps.activeWorkDays} active · {dailyOps.standstillDays} standstill
              </div>
            </div>
            <div className="px-5 py-3 space-y-0.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Labor</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {dailyOps.totalLaborDeployments.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Avg {dailyOps.avgCrewPerDay}/d · {dailyOps.laborByCategory.length} trades
              </div>
            </div>
            <div className="px-5 py-3 space-y-0.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Plant Use</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {dailyOps.equipmentUtilizationPct}%
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {dailyOps.operatingUnits}/{dailyOps.totalEquipmentUnits} active · {dailyOps.totalEquipmentHours} hrs
              </div>
            </div>
            <div className="px-5 py-3 space-y-0.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Materials</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {dailyOps.totalMaterialsUsed.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {dailyOps.totalMaterialsReceived.toLocaleString()} recv · Eff {dailyOps.plantOutputEfficiencyPct}%
              </div>
            </div>
          </div>

          {dailyOps.totalLoggedDays > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800 border-b border-slate-100 dark:border-slate-800">
              <div className="p-6 space-y-3">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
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
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Top roles &amp; materials
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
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
                          <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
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
                          <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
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

          <div>
            <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20 text-xs font-medium text-slate-600 dark:text-slate-400">
              Site Diary Entries
            </div>

            {filteredDailyDays.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {dailyOps.totalLoggedDays === 0 ? 'No daily logs saved yet.' : 'No daily logs match your search.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDailyDays.map(day => (
                  <div key={day.date} className="px-6 py-4 space-y-1.5 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{day.date}</span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                        <span className={`font-medium ${day.isNoWorkDay ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {day.isNoWorkDay ? `Standstill (${day.noWorkReason || 'Halt'})` : 'Active'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {day.weather} · {day.shift.replace(' (Standard)', '')}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{day.totalLabor} crew</span>
                        <span>{day.operatingEquipment}/{day.totalEquipmentUnits} fleet</span>
                        <span>{day.totalMaterialUsed}/{day.totalMaterialReceived} mat</span>
                        <span>{day.activities.length} tasks</span>
                      </div>
                    </div>

                    {day.dailyNotes ? (
                      <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">{day.dailyNotes}</p>
                    ) : (
                      <p className="text-xs text-slate-400 dark:text-slate-500">No notes recorded for this date.</p>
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
                  {showAllDailyLogs ? 'Show latest 5 days' : `Show all ${dailyOps.days.length} logged days`}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SCHEDULE & DATA INTEGRITY TAB (clean sub-switcher instead of stacking 2 giant dashboards) */}
      {activeSection === 'schedule' && (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
            <button
              type="button"
              onClick={() => setScheduleSubTab('comparison')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                scheduleSubTab === 'comparison'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              CPM vs Linear Alignment
            </button>
            <button
              type="button"
              onClick={() => setScheduleSubTab('integrity')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                scheduleSubTab === 'integrity'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Monthly Data Integrity
            </button>
          </div>

          {scheduleSubTab === 'comparison' ? (
            <CpmLinearComparison project={project} />
          ) : (
            <DataIntegrityDashboard
              project={project}
              onUpdateProject={onUpdateProject}
              isReadonly={isReadonly}
            />
          )}
        </div>
      )}

      {/* EVALUATION TAB */}
      {activeSection === 'evaluation' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="space-y-0.5">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Contractor Evaluation
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Weighted contract audit · {specialistAuditResult.specialistAudit.selectedMonth}
              </p>
            </div>
            {availableAuditMonths.length > 0 && (
              <div className="flex items-center gap-2 text-xs shrink-0">
                <label htmlFor="audit-month-select" className="text-slate-500 dark:text-slate-400">
                  Audit month
                </label>
                <select
                  id="audit-month-select"
                  value={auditMonthOverride}
                  onChange={e => setAuditMonthOverride(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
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
            theme={isDarkTheme ? 'dark' : 'light'}
            onPrintOrExport={() => window.print()}
          />
        </section>
      )}
    </div>
  );
}
