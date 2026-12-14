import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Project, 
  User, 
  ProgressPlan, 
  ProgressPlanHistoryItem, 
  PlanSet
} from '../types';
import { isStrictDirectorateAdmin, isStrictMasterAdmin } from '../lib/monthlyEvaluationLocks';
import { getProgressHealth } from '../lib/healthUtils';
import { 
  TrendingUp, 
  RefreshCw,
  Save, 
  Edit, 
  Trash2, 
  Plus, 
  Check, 
  X, 
  CheckCircle2, 
  Clock, 
  Activity, 
  FileSpreadsheet,
  FileText,
  ChevronsUpDown,
  List,
  Grid,
  Search,
  ShieldCheck,
  History,
  Sparkles,
  AlertTriangle,
  Lock,
  Unlock,
  Link2,
  ArrowRightLeft,
  ExternalLink,
  Download
} from 'lucide-react';
import {
  getCanonicalProgressPlanMonthKey,
  parseMonthKey,
  parseProgressPlanMonthRank,
  sortProgressPlanHistoryDescending,
  sortProgressPlanHistoryWithOrder
} from '../lib/monthlySync';
import {
  clampTodateToProjectLength,
  computeLinkedEfyMetrics,
  mergeLinkedEfyIntoProgressPlan,
  buildEfyPlansFromProgressPlan,
  resolvePreviousMonthTodate,
  cascadeUnlockedHistoryTodates,
  computeProgressPlanLengthLinkPct,
  findMonthlyProgressRowForPeriod,
  isMonthKeyAfterLive,
  syncMonthlyActualFromProgressPlan,
  resolveCurrentMonthForProject,
  resolveMonthlyProgressTargetKey
} from '../lib/efyPlanSync';
import { generateProgressComparisonPdf } from '../lib/progressComparisonPdfGenerator';
import { getCredentialSignatures } from '../lib/pdfReportEngine';
import {
  canonicalizeMilestoneEfy,
  canonicalizeMilestoneQuarter,
  formatThreeMonthEfyQuarter
} from './PortfolioMilestonePeriodSelector';
import { CalendarMonthPickerField } from './CalendarMonthPickerField';

export { sortProgressPlanHistoryDescending, sortProgressPlanHistoryWithOrder };

function buildEfyQuarterOptions(
  monthStr?: string,
  efyStr?: string,
  currentQuarterStr?: string
): string[] {
  const resolvedEfy = canonicalizeMilestoneEfy(efyStr, monthStr);
  const efyNum = parseInt(resolvedEfy, 10);
  const baseEfy = !isNaN(efyNum) && efyNum >= 1900 && efyNum <= 2100 ? efyNum : 2017;
  const yr1 = baseEfy + 7;
  const yr2 = yr1 + 1;
  const standardQuarters = [
    `July ${yr1}-September ${yr1}`,
    `October ${yr1}-December ${yr1}`,
    `January ${yr2}-March ${yr2}`,
    `April ${yr2}-June ${yr2}`
  ];
  const canonicalCurrent = canonicalizeMilestoneQuarter(currentQuarterStr, monthStr, efyStr);
  if (canonicalCurrent && !standardQuarters.includes(canonicalCurrent)) {
    return [canonicalCurrent, ...standardQuarters];
  }
  return standardQuarters;
}

function resolvePeriodOnMonthInput(
  nextMonth: string,
  currentEfy: string
): { quarterLabel: string; efyLabel: string } | null {
  if (!/\d/.test(nextMonth)) return null;
  const rank = parseProgressPlanMonthRank(nextMonth, currentEfy);
  if (rank <= 0) return null;
  const totalMonths = Math.floor(rank / 100) - 1;
  const gregYear = Math.floor(totalMonths / 12);
  const gregMonthIdx = totalMonths % 12;
  if (gregYear < 1900 || gregYear > 2100 || gregMonthIdx < 0 || gregMonthIdx >= 12) return null;
  const efyNum = gregMonthIdx >= 6 ? gregYear - 7 : gregYear - 8;
  const usesEfyPrefix = /^\s*efy\b/i.test(currentEfy) || !currentEfy.trim();
  return {
    quarterLabel: formatThreeMonthEfyQuarter(gregYear, gregMonthIdx),
    efyLabel: usesEfyPrefix ? `EFY ${efyNum}` : String(efyNum)
  };
}

function resolveQuarterOnEfyInput(newEfy: string, currentQuarter: string): string | null {
  const efyMatch = newEfy.match(/\b((?:19|20)\d{2})\b/);
  if (!efyMatch) return null;
  const efyNum = parseInt(efyMatch[1], 10);
  if (isNaN(efyNum) || efyNum < 1900 || efyNum > 2100) return null;
  const yr1 = efyNum + 7;
  const yr2 = yr1 + 1;
  const lower = currentQuarter.toLowerCase();
  if (lower.includes('october') || lower.includes('december')) {
    return `October ${yr1}-December ${yr1}`;
  }
  if (lower.includes('january') || lower.includes('march')) {
    return `January ${yr2}-March ${yr2}`;
  }
  if (lower.includes('april') || lower.includes('june')) {
    return `April ${yr2}-June ${yr2}`;
  }
  return `July ${yr1}-September ${yr1}`;
}

export const getPreviousPeriodSuggestion = (
  existingList: ProgressPlanHistoryItem[], 
  activeMonth: string, 
  activeQuarter: string, 
  activeEfy: string
) => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  
  // Find earliest recorded month or use activeMonth
  let refLabel = activeMonth;
  if (existingList.length > 0) {
    const sortedDesc = sortProgressPlanHistoryDescending(existingList);
    const earliest = sortedDesc[sortedDesc.length - 1];
    if (earliest && earliest.monthLabel) {
      refLabel = earliest.monthLabel;
    }
  }
  
  const normalizedRef = refLabel.trim().replace(/['’`]+/g, ' ').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  const parsedRef = parseMonthKey(normalizedRef);

  let y = parsedRef ? parsedRef.year : 2024;
  let mIdx = parsedRef ? parsedRef.monthIndex : -1;

  if (mIdx === -1) {
    const clean = refLabel.trim().replace(/['’]/g, '');
    const parts = clean.split(/[\s-]+/);
    const mStr = parts[0];
    let yStr = parts[1] || '2024';
    if (yStr.length === 2) yStr = `20${yStr}`;
    y = parseInt(yStr, 10) || 2024;
    mIdx = months.findIndex(m => mStr.toLowerCase().startsWith(m.toLowerCase()));
    if (mIdx === -1) mIdx = 8; // Sep default
  }

  // Step back 1 month
  mIdx -= 1;
  if (mIdx < 0) {
    mIdx = 11; // Dec
    y -= 1;
  }

  const prevMonthName = months[mIdx];
  const shortYear = String(y).slice(-2);
  const prevMonthLabel = `${prevMonthName} '${shortYear}`;
  const prevQuarterLabel = formatThreeMonthEfyQuarter(y, mIdx);
  const prevEfyNum = mIdx >= 6 ? y - 7 : y - 8;
  const usesEfyPrefix = /^\s*efy\b/i.test(activeEfy) || !activeEfy.trim();
  
  return {
    monthLabel: prevMonthLabel,
    quarterLabel: prevQuarterLabel || canonicalizeMilestoneQuarter(activeQuarter, prevMonthLabel, activeEfy),
    efyLabel: usesEfyPrefix ? `EFY ${prevEfyNum}` : String(prevEfyNum)
  };
};

interface ProgressPlanViewProps {
  project: Project;
  onUpdateProject: (updates: Partial<Project>, reason?: string) => void;
  currentUser?: User | null;
  onSwitchTab?: (tab: string) => void;
  projects?: Project[];
  onClearAllProjectsHistory?: () => void;
}

export const ProgressPlanView: React.FC<ProgressPlanViewProps> = ({
  project,
  onUpdateProject,
  currentUser,
  onSwitchTab,
  projects,
  onClearAllProjectsHistory
}) => {
  // 1. Initial State Resolution
  const totalLength = project.lengthKm && project.lengthKm > 0 ? project.lengthKm : 65.0;

  const isMasterAdmin = isStrictMasterAdmin(currentUser);
  const isDirectorateAdmin = isStrictDirectorateAdmin(currentUser);

  // Deletion permission check: Directorate admin, Master admin, and CPM admin only (unlocked records only)
  const canDeleteHistory = Boolean(
    isMasterAdmin || 
    isDirectorateAdmin ||
    currentUser?.role === 'cpm_admin' || 
    (currentUser?.role && (currentUser.role.includes('admin') || currentUser.role.includes('cpm')))
  );

  // Selected Category filter / view
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'contractor' | 'era' | 'actual'>('all');

  // Active comparison labels
  const initialMonthLabel = project.progressPlanLabels?.monthLabel || "Sep '24";
  const initialEfyLabel = project.progressPlanLabels?.efyLabel || "EFY 2017";
  const initialQuarterLabel = canonicalizeMilestoneQuarter(
    project.progressPlanLabels?.quarterLabel,
    initialMonthLabel,
    initialEfyLabel
  );

  const [monthLabel, setMonthLabel] = useState<string>(initialMonthLabel);
  const [quarterLabel, setQuarterLabel] = useState<string>(initialQuarterLabel);
  const [efyLabel, setEfyLabel] = useState<string>(initialEfyLabel);

  const clampTodate = (val: number) => clampTodateToProjectLength(val, totalLength);

  const applyPreviousTodateToPlan = (
    plan: ProgressPlan,
    prevTodates: { contractor: number | null; era: number | null; actual: number | null },
    overrides?: { contractor?: boolean; era?: boolean; actual?: boolean }
  ): ProgressPlan => ({
    contractor: {
      ...plan.contractor,
      todate:
        prevTodates.contractor !== null && !overrides?.contractor
          ? clampTodate(prevTodates.contractor + (plan.contractor.month || 0))
          : clampTodate(plan.contractor.todate || 0)
    },
    era: {
      ...plan.era,
      todate:
        prevTodates.era !== null && !overrides?.era
          ? clampTodate(prevTodates.era + (plan.era.month || 0))
          : clampTodate(plan.era.todate || 0)
    },
    actual: {
      ...plan.actual,
      todate:
        prevTodates.actual !== null && !overrides?.actual
          ? clampTodate(prevTodates.actual + (plan.actual.month || 0))
          : clampTodate(plan.actual.todate || 0)
    }
  });

  // Active Comparison Plan Values
  const initialPlan: ProgressPlan = useMemo(() => {
    return {
      contractor: {
        month: project.progressPlan?.contractor?.month ?? 1.20,
        quarter: project.progressPlan?.contractor?.quarter ?? 3.70,
        efy: project.progressPlan?.contractor?.efy ?? 7.87,
        todate: clampTodateToProjectLength(project.progressPlan?.contractor?.todate ?? 85.12, totalLength)
      },
      era: {
        month: project.progressPlan?.era?.month ?? 0.85,
        quarter: project.progressPlan?.era?.quarter ?? 1.42,
        efy: project.progressPlan?.era?.efy ?? 3.80,
        todate: clampTodateToProjectLength(project.progressPlan?.era?.todate ?? 73.11, totalLength)
      },
      actual: {
        month: project.progressPlan?.actual?.month ?? 0.50,
        quarter: project.progressPlan?.actual?.quarter ?? 1.15,
        efy: project.progressPlan?.actual?.efy ?? 2.50,
        todate: clampTodateToProjectLength(project.progressPlan?.actual?.todate ?? 67.42, totalLength)
      }
    };
  }, [project.progressPlan, totalLength]);

  const [activePlan, setActivePlan] = useState<ProgressPlan>(initialPlan);

  const [autoSyncEfy, setAutoSyncEfy] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`era_auto_sync_efy_${project.id}`);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`era_auto_sync_efy_${project.id}`);
      setAutoSyncEfy(saved === null ? true : saved === 'true');
    } catch {
      setAutoSyncEfy(true);
    }
  }, [project.id]);

  const handleToggleAutoSyncEfy = () => {
    setAutoSyncEfy(prev => {
      const next = !prev;
      try {
        localStorage.setItem(`era_auto_sync_efy_${project.id}`, String(next));
      } catch {}
      return next;
    });
  };

  // Sync local labels & activePlan when switching project or when progressPlan updates externally (e.g., from Monthly Cumulative EFY Plan)
  const lastExternalSyncRef = useRef<string>('');
  useEffect(() => {
    const sig = JSON.stringify({
      id: project.id,
      labels: project.progressPlanLabels,
      plan: project.progressPlan
    });
    if (lastExternalSyncRef.current === sig) return;
    lastExternalSyncRef.current = sig;
    const nextMonthLabel = project.progressPlanLabels?.monthLabel || "Sep '24";
    const nextEfyLabel = project.progressPlanLabels?.efyLabel || "EFY 2017";
    setMonthLabel(nextMonthLabel);
    setQuarterLabel(
      canonicalizeMilestoneQuarter(
        project.progressPlanLabels?.quarterLabel,
        nextMonthLabel,
        nextEfyLabel
      )
    );
    setEfyLabel(nextEfyLabel);

    const nextActiveKey = getCanonicalProgressPlanMonthKey(nextMonthLabel, nextEfyLabel);
    const nextActiveMatch = historyList.find(
      h =>
        h.monthLabel.trim().toLowerCase() === nextMonthLabel.trim().toLowerCase() ||
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === nextActiveKey
    );

    if (nextActiveMatch?.isLocked) {
      setActivePlan({
        contractor: {
          month: nextActiveMatch.contractorMonth,
          quarter: nextActiveMatch.contractorQuarter || 0,
          efy: nextActiveMatch.contractorEfy,
          todate: clampTodate(nextActiveMatch.contractorTodate || 0)
        },
        era: {
          month: nextActiveMatch.eraMonth,
          quarter: nextActiveMatch.eraQuarter || 0,
          efy: nextActiveMatch.eraEfy,
          todate: clampTodate(nextActiveMatch.eraTodate || 0)
        },
        actual: {
          month: nextActiveMatch.actualMonth,
          quarter: nextActiveMatch.actualQuarter || 0,
          efy: nextActiveMatch.actualEfy,
          todate: clampTodate(nextActiveMatch.actualTodate || 0)
        }
      });
      return;
    }

    const nextPrevTodates = resolvePreviousMonthTodate(historyList, nextMonthLabel, nextEfyLabel, {
      excludeId: nextActiveMatch?.id,
      maxLengthKm: totalLength,
      efyPlans: autoSyncEfy ? project.efyPlans : undefined
    });
    setActivePlan(applyPreviousTodateToPlan(initialPlan, nextPrevTodates, manualTodateOverrideRef.current));
  }, [project.id, project.progressPlanLabels, project.progressPlan, initialPlan]);

  // Linked EFY Physical Plan metrics for currently viewed (monthLabel, efyLabel)
  const linkedEfy = useMemo(
    () => computeLinkedEfyMetrics(project.efyPlans, monthLabel, efyLabel, totalLength),
    [project.efyPlans, monthLabel, efyLabel, totalLength]
  );

  const lastPushedEfySigRef = useRef<string>('');
  const prevPeriodLinkedRef = useRef<{ key: string; linked: ReturnType<typeof computeLinkedEfyMetrics> } | null>(null);

  // Milestone History resolution - always ordered with latest month on top, with persistent backup fallback
  const historyList: ProgressPlanHistoryItem[] = useMemo(() => {
    let raw = project.progressPlanHistory && project.progressPlanHistory.length > 0 ? project.progressPlanHistory : [];
    if (raw.length === 0) {
      try {
        const b = localStorage.getItem(`era_hist_backup_${project.id}`);
        if (b) {
          const parsed = JSON.parse(b);
          if (Array.isArray(parsed) && parsed.length > 0) {
            raw = parsed;
          }
        }
      } catch {}
    }
    return sortProgressPlanHistoryDescending(raw);
  }, [project.progressPlanHistory, project.id]);

  // Auto-heal project if history exists in persistent backup but was missing from current project instance
  const hasRestoredHistoryRef = useRef<string | null>(null);
  useEffect(() => {
    if (hasRestoredHistoryRef.current === project.id) return;
    if ((!project.progressPlanHistory || project.progressPlanHistory.length === 0) && historyList.length > 0) {
      hasRestoredHistoryRef.current = project.id;
      onUpdateProject({ progressPlanHistory: historyList }, 'Restored saved history records from persistent backup');
    }
  }, [project.id, project.progressPlanHistory?.length, historyList.length]);

  // Selected Archived Item for Left Panel (always defaults to latest month at index 0)
  const [selectedArchivedKey, setSelectedArchivedKey] = useState<string>(
    historyList.length > 0 ? historyList[0].id : 'live'
  );

  useEffect(() => {
    setSelectedArchivedKey(historyList.length > 0 ? historyList[0].id : 'live');
  }, [project.id]);

  // Check if current active comparison month is validated and locked
  const activeRecordMatch = useMemo(() => {
    const activeKey = getCanonicalProgressPlanMonthKey(monthLabel, efyLabel);
    return (
      historyList.find(
        h =>
          h.monthLabel.trim().toLowerCase() === monthLabel.trim().toLowerCase() ||
          getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === activeKey
      ) || null
    );
  }, [historyList, monthLabel, efyLabel]);

  const isActiveMonthLocked = Boolean(activeRecordMatch?.isLocked);

  const manualTodateOverrideRef = useRef<{ contractor: boolean; era: boolean; actual: boolean }>({
    contractor: false,
    era: false,
    actual: false
  });

  useEffect(() => {
    manualTodateOverrideRef.current = { contractor: false, era: false, actual: false };
  }, [project.id, monthLabel, efyLabel]);

  const prevMonthTodates = useMemo(
    () =>
      resolvePreviousMonthTodate(historyList, monthLabel, efyLabel, {
        excludeId: activeRecordMatch?.id,
        maxLengthKm: totalLength,
        efyPlans: autoSyncEfy ? project.efyPlans : undefined
      }),
    [historyList, monthLabel, efyLabel, activeRecordMatch?.id, totalLength, autoSyncEfy, project.efyPlans]
  );

  const currentMonthKey = useMemo(
    () => resolveCurrentMonthForProject(project),
    [project.id, project.status, project.baselineEndDate, project.monthly]
  );

  const matchedMonthly = useMemo(
    () => findMonthlyProgressRowForPeriod(project.monthly, monthLabel, efyLabel),
    [project.monthly, monthLabel, efyLabel]
  );

  const lengthLinkPct = useMemo(
    () => computeProgressPlanLengthLinkPct(activePlan, totalLength),
    [activePlan, totalLength]
  );

  const isTargetMonthAfterLive = useMemo(
    () =>
      isMonthKeyAfterLive(
        matchedMonthly.key || resolveMonthlyProgressTargetKey(monthLabel, efyLabel),
        currentMonthKey,
        project.status
      ),
    [matchedMonthly.key, monthLabel, efyLabel, currentMonthKey, project.status]
  );

  const isMonthlyCumulativeLocked = Boolean(project.isMonthlyPlansLocked);

  const buildSyncedMonthlyPatch = (
    targetMonthLabel: string,
    targetEfyLabel: string,
    planObj: ProgressPlan
  ): Partial<Project> => {
    if (isMonthlyCumulativeLocked || totalLength <= 0) return {};
    const pct = computeProgressPlanLengthLinkPct(planObj, totalLength);
    const synced = syncMonthlyActualFromProgressPlan(
      project.monthly,
      targetMonthLabel,
      targetEfyLabel,
      pct,
      { currentMonthKey, projectStatus: project.status }
    );
    if (synced.skippedFuture || !synced.monthKey) return {};
    return { monthly: synced.updatedMonthly };
  };

  // Sync EFY Physical Plan values and Previous Month Cumulative + Current Month into activePlan
  useEffect(() => {
    const efySig = JSON.stringify(project.efyPlans || {});
    const periodKey = `${project.id}::${monthLabel}::${efyLabel}`;

    if (isActiveMonthLocked) {
      prevPeriodLinkedRef.current = { key: periodKey, linked: linkedEfy };
      return;
    }

    const efyFromOwnPush =
      lastPushedEfySigRef.current === efySig &&
      prevPeriodLinkedRef.current?.key === periodKey;

    const prevLinkedForPeriod =
      prevPeriodLinkedRef.current?.key === periodKey ? prevPeriodLinkedRef.current.linked : undefined;
    prevPeriodLinkedRef.current = { key: periodKey, linked: linkedEfy };

    const shouldMergeEfy =
      autoSyncEfy &&
      !efyFromOwnPush &&
      (linkedEfy.hasContractorData || linkedEfy.hasEraData || linkedEfy.hasActualData);

    setActivePlan(prev => {
      const base = shouldMergeEfy
        ? mergeLinkedEfyIntoProgressPlan(prev, linkedEfy, prevLinkedForPeriod, {
            maxLengthKm: totalLength,
            previousMonthTodate: prevMonthTodates
          })
        : prev;

      const resolveTodate = (series: 'contractor' | 'era' | 'actual', planSet: PlanSet): number => {
        const prevSeriesTodate = prevMonthTodates[series];
        if (prevSeriesTodate !== null && !manualTodateOverrideRef.current[series]) {
          return clampTodate(prevSeriesTodate + (planSet.month || 0));
        }
        return clampTodate(planSet.todate || 0);
      };

      const nextContractorTodate = resolveTodate('contractor', base.contractor);
      const nextEraTodate = resolveTodate('era', base.era);
      const nextActualTodate = resolveTodate('actual', base.actual);

      const candidate: ProgressPlan = {
        contractor: { ...base.contractor, todate: nextContractorTodate },
        era: { ...base.era, todate: nextEraTodate },
        actual: { ...base.actual, todate: nextActualTodate }
      };

      const changed =
        candidate.contractor.month !== prev.contractor.month ||
        candidate.contractor.quarter !== prev.contractor.quarter ||
        candidate.contractor.efy !== prev.contractor.efy ||
        candidate.contractor.todate !== prev.contractor.todate ||
        candidate.era.month !== prev.era.month ||
        candidate.era.quarter !== prev.era.quarter ||
        candidate.era.efy !== prev.era.efy ||
        candidate.era.todate !== prev.era.todate ||
        candidate.actual.month !== prev.actual.month ||
        candidate.actual.quarter !== prev.actual.quarter ||
        candidate.actual.efy !== prev.actual.efy ||
        candidate.actual.todate !== prev.actual.todate;

      return changed ? candidate : prev;
    });
  }, [project.id, project.efyPlans, monthLabel, efyLabel, linkedEfy, autoSyncEfy, isActiveMonthLocked, totalLength, prevMonthTodates, initialPlan]);

  // Modal State for Editing / Adding Previous Milestone Record
  const [editingItem, setEditingItem] = useState<ProgressPlanHistoryItem | null>(null);
  const [modalMode, setModalMode] = useState<'edit' | 'add_previous'>('edit');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  // Vertical Scrolling & Layout Option for History List
  const [isVerticalScroll, setIsVerticalScroll] = useState<boolean>(true);
  const [historyLayout, setHistoryLayout] = useState<'grid' | 'list'>('grid');
  const [historySearchQuery, setHistorySearchQuery] = useState<string>('');

  // PDF Reporting & Approval Views State
  const [isPdfModalOpen, setIsPdfModalOpen] = useState<boolean>(false);
  const [includeHistoryInPdf, setIncludeHistoryInPdf] = useState<boolean>(true);
  const [includeVerificationInPdf, setIncludeVerificationInPdf] = useState<boolean>(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);


  const displayQuarterLabel = useMemo(
    () => canonicalizeMilestoneQuarter(quarterLabel, monthLabel, efyLabel),
    [quarterLabel, monthLabel, efyLabel]
  );

  const activeQuarterOptions = useMemo(
    () => buildEfyQuarterOptions(monthLabel, efyLabel, displayQuarterLabel),
    [monthLabel, efyLabel, displayQuarterLabel]
  );

  // Filtered History List
  const filteredHistoryList = useMemo(() => {
    if (!historySearchQuery.trim()) return historyList;
    const q = historySearchQuery.trim().toLowerCase();
    return historyList.filter(h => {
      const canonicalQ = canonicalizeMilestoneQuarter(h.quarterLabel, h.monthLabel, h.efyLabel).toLowerCase();
      return (
        (h.monthLabel && h.monthLabel.toLowerCase().includes(q)) ||
        (h.quarterLabel && h.quarterLabel.toLowerCase().includes(q)) ||
        canonicalQ.includes(q) ||
        (h.efyLabel && h.efyLabel.toLowerCase().includes(q))
      );
    });
  }, [historyList, historySearchQuery]);

  // Handle PDF Export
  const handleGeneratePdf = () => {
    setIsGeneratingPdf(true);
    try {
      const doc = generateProgressComparisonPdf({
        project,
        currentUser,
        activePlan,
        monthLabel,
        quarterLabel: displayQuarterLabel,
        efyLabel,
        historyList,
        includeHistoryTable: includeHistoryInPdf,
        includeVerificationStamps: includeVerificationInPdf
      });
      const fileName = `${(project.name || 'Project').replace(/[^a-zA-Z0-9]/g, '_')}_Monthly_Status_Report.pdf`;
      doc.save(fileName);
      setSaveSuccessMsg('Official PDF Report generated successfully!');
      setTimeout(() => setSaveSuccessMsg(null), 3000);
      setIsPdfModalOpen(false);
    } catch (err) {
      console.error('Error generating Progress Comparison PDF:', err);
      alert('Failed to generate PDF report. Please check console for details.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Helper: synchronize activePlan when user selects/switches to another month/EFY period
  const applyActivePeriodSelection = (nextMonth: string, nextEfy: string) => {
    manualTodateOverrideRef.current = { contractor: false, era: false, actual: false };
    const nextKey = getCanonicalProgressPlanMonthKey(nextMonth, nextEfy);
    const matchedHistory = historyList.find(
      h =>
        h.monthLabel.trim().toLowerCase() === nextMonth.trim().toLowerCase() ||
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === nextKey
    );

    if (matchedHistory) {
      setSelectedArchivedKey(matchedHistory.id);
    }

    if (matchedHistory?.isLocked) {
      setActivePlan({
        contractor: {
          month: matchedHistory.contractorMonth,
          quarter: matchedHistory.contractorQuarter || 0,
          efy: matchedHistory.contractorEfy,
          todate: clampTodate(matchedHistory.contractorTodate || 0)
        },
        era: {
          month: matchedHistory.eraMonth,
          quarter: matchedHistory.eraQuarter || 0,
          efy: matchedHistory.eraEfy,
          todate: clampTodate(matchedHistory.eraTodate || 0)
        },
        actual: {
          month: matchedHistory.actualMonth,
          quarter: matchedHistory.actualQuarter || 0,
          efy: matchedHistory.actualEfy,
          todate: clampTodate(matchedHistory.actualTodate || 0)
        }
      });
      return;
    }

    const nextPrevTodates = resolvePreviousMonthTodate(historyList, nextMonth, nextEfy, {
      excludeId: matchedHistory?.id,
      maxLengthKm: totalLength,
      efyPlans: autoSyncEfy ? project.efyPlans : undefined
    });
    const nextLinked = autoSyncEfy
      ? computeLinkedEfyMetrics(project.efyPlans, nextMonth, nextEfy, totalLength)
      : null;

    setActivePlan(prev => {
      const computeSeries = (
        series: 'contractor' | 'era' | 'actual',
        histMonth?: number,
        histQuarter?: number,
        histEfy?: number,
        histTodate?: number
      ): PlanSet => {
        const baseSeries = matchedHistory
          ? {
              month: histMonth ?? 0,
              quarter: histQuarter ?? 0,
              efy: histEfy ?? 0,
              todate: histTodate ?? 0
            }
          : prev[series];

        const linkedSeries = nextLinked?.[series];
        const nextMonthVal = linkedSeries && linkedSeries.month !== null ? linkedSeries.month : baseSeries.month;
        const nextQuarterVal = linkedSeries && linkedSeries.quarter !== null ? linkedSeries.quarter : baseSeries.quarter;
        const nextEfyVal = linkedSeries && linkedSeries.efy !== null ? linkedSeries.efy : baseSeries.efy;

        const prevTodate = nextPrevTodates[series];
        const nextTodateVal =
          prevTodate !== null
            ? clampTodate(prevTodate + nextMonthVal)
            : linkedSeries && linkedSeries.todate !== null
            ? clampTodate(linkedSeries.todate)
            : clampTodate(baseSeries.todate);

        return {
          month: nextMonthVal,
          quarter: nextQuarterVal,
          efy: nextEfyVal,
          todate: nextTodateVal
        };
      };

      return {
        contractor: computeSeries(
          'contractor',
          matchedHistory?.contractorMonth,
          matchedHistory?.contractorQuarter,
          matchedHistory?.contractorEfy,
          matchedHistory?.contractorTodate
        ),
        era: computeSeries(
          'era',
          matchedHistory?.eraMonth,
          matchedHistory?.eraQuarter,
          matchedHistory?.eraEfy,
          matchedHistory?.eraTodate
        ),
        actual: computeSeries(
          'actual',
          matchedHistory?.actualMonth,
          matchedHistory?.actualQuarter,
          matchedHistory?.actualEfy,
          matchedHistory?.actualTodate
        )
      };
    });
  };

  // Helper: update current month input and auto-recompute Quarter, EFY, and Cumulative To Date (prevMonth.todate + thisMonth, <= project length)
  const handleActiveMonthInputChange = (series: 'contractor' | 'era' | 'actual', val: number) => {
    manualTodateOverrideRef.current[series] = false;
    setActivePlan(prev => {
      const prevTodateForMonth = prevMonthTodates[series];
      const computedTodate =
        prevTodateForMonth !== null
          ? clampTodate(prevTodateForMonth + val)
          : clampTodate(Math.max(0, (prev[series].todate || 0) - (prev[series].month || 0)) + val);

      const nextSeries = {
        ...prev[series],
        month: val,
        todate: computedTodate
      };

      if (autoSyncEfy) {
        const yearPlan = project.efyPlans?.[linkedEfy.slot.efyYear];
        const field =
          series === 'contractor'
            ? 'physicalContractorPlan'
            : series === 'era'
            ? 'physicalEraPlan'
            : 'physicalActual';
        const arr = yearPlan?.[field];
        if (Array.isArray(arr)) {
          let hasPriorQuarter = false;
          let priorQSum = 0;
          for (const idx of linkedEfy.slot.quarterMonthIndices) {
            if (idx < linkedEfy.slot.monthIndex && typeof arr[idx] === 'number') {
              hasPriorQuarter = true;
              priorQSum += arr[idx] as number;
            }
          }
          if (hasPriorQuarter) {
            nextSeries.quarter = Number((priorQSum + val).toFixed(2));
          }

          let hasPriorEfy = false;
          let priorEfySum = 0;
          for (let i = 0; i < linkedEfy.slot.monthIndex; i++) {
            if (typeof arr[i] === 'number') {
              hasPriorEfy = true;
              priorEfySum += arr[i] as number;
            }
          }
          if (hasPriorEfy) {
            nextSeries.efy = Number((priorEfySum + val).toFixed(2));
          }
        }
      }
      return {
        ...prev,
        [series]: nextSeries
      };
    });
  };

  // Helper to calculate percentages
  const toPct = (km: number) => {
    if (!totalLength || totalLength <= 0) return '0.00%';
    return `${((km / totalLength) * 100).toFixed(2)}%`;
  };

  const ratioVsLength = {
    month: totalLength > 0 ? Number(((activePlan.actual.month / totalLength) * 100).toFixed(2)) : 0,
    quarter: totalLength > 0 ? Number(((activePlan.actual.quarter / totalLength) * 100).toFixed(2)) : 0,
    efy: totalLength > 0 ? Number(((activePlan.actual.efy / totalLength) * 100).toFixed(2)) : 0,
    todate: totalLength > 0 ? Number(((activePlan.actual.todate / totalLength) * 100).toFixed(2)) : 0
  };

  // Save current active plan snapshot to history
  const handleSaveActiveToSnapshot = () => {
    const resolveSaveTodate = (series: 'contractor' | 'era' | 'actual', val: PlanSet): number => {
      const prevTodate = prevMonthTodates[series];
      if (prevTodate !== null && !manualTodateOverrideRef.current[series]) {
        return clampTodate(prevTodate + (val.month || 0));
      }
      return clampTodate(val.todate);
    };

    const cappedPlan: ProgressPlan = {
      contractor: { ...activePlan.contractor, todate: resolveSaveTodate('contractor', activePlan.contractor) },
      era: { ...activePlan.era, todate: resolveSaveTodate('era', activePlan.era) },
      actual: { ...activePlan.actual, todate: resolveSaveTodate('actual', activePlan.actual) }
    };

    const calculatedPhysicalProgress = totalLength > 0 
      ? Number(((cappedPlan.actual.todate / totalLength) * 100).toFixed(2)) 
      : (project.physicalProgress || 0);

    const snapshotId = `hist_${monthLabel.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
    const targetMonthKey = getCanonicalProgressPlanMonthKey(monthLabel, efyLabel, snapshotId);
    const existing = project.progressPlanHistory && project.progressPlanHistory.length > 0 ? project.progressPlanHistory : historyList;
    const existingTarget = existing.find(
      h =>
        h.id === snapshotId ||
        h.monthLabel.trim().toLowerCase() === monthLabel.trim().toLowerCase() ||
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === targetMonthKey
    );

    if (existingTarget?.isLocked) {
      alert(`Locked Record: The monthly record for "${existingTarget.monthLabel}" is approved and locked by Directorate Admin. Master Admin must unlock it before any changes can be saved.`);
      return;
    }

    const resolvedId = existingTarget?.id || snapshotId;
    const newSnapshot: ProgressPlanHistoryItem = {
      id: resolvedId,
      monthLabel,
      quarterLabel: displayQuarterLabel,
      efyLabel,
      contractorMonth: cappedPlan.contractor.month,
      contractorQuarter: cappedPlan.contractor.quarter,
      contractorEfy: cappedPlan.contractor.efy,
      contractorTodate: cappedPlan.contractor.todate,
      eraMonth: cappedPlan.era.month,
      eraQuarter: cappedPlan.era.quarter,
      eraEfy: cappedPlan.era.efy,
      eraTodate: cappedPlan.era.todate,
      actualMonth: cappedPlan.actual.month,
      actualQuarter: cappedPlan.actual.quarter,
      actualEfy: cappedPlan.actual.efy,
      actualTodate: cappedPlan.actual.todate,
      physicalProgress: calculatedPhysicalProgress,
      isLocked: existingTarget?.isLocked,
      approvedByDirectorate: existingTarget?.approvedByDirectorate,
      approvedAt: existingTarget?.approvedAt,
      approvedBy: existingTarget?.approvedBy,
      lockedAt: existingTarget?.lockedAt,
      lockedBy: existingTarget?.lockedBy
    };

    const filtered = existing.filter(
      h =>
        h.id !== resolvedId &&
        h.id !== snapshotId &&
        h.monthLabel.trim().toLowerCase() !== monthLabel.trim().toLowerCase() &&
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) !== targetMonthKey
    );
    const savedRank = parseProgressPlanMonthRank(monthLabel, efyLabel);
    const updatedHistory = cascadeUnlockedHistoryTodates([newSnapshot, ...filtered], savedRank, totalLength);

    try {
      localStorage.setItem(`era_hist_backup_${project.id}`, JSON.stringify(updatedHistory));
    } catch {}

    setActivePlan(cappedPlan);

    const updates: Partial<Project> = {
      progressPlan: cappedPlan,
      progressPlanLabels: { monthLabel, quarterLabel: displayQuarterLabel, efyLabel },
      progressPlanHistory: updatedHistory,
      physicalProgress: calculatedPhysicalProgress
    };

    if (autoSyncEfy) {
      const { nextEfyPlans } = buildEfyPlansFromProgressPlan(
        project.efyPlans,
        monthLabel,
        efyLabel,
        cappedPlan.contractor.month,
        cappedPlan.era.month,
        cappedPlan.actual.month
      );
      lastPushedEfySigRef.current = JSON.stringify(nextEfyPlans);
      updates.efyPlans = nextEfyPlans;
      Object.assign(updates, buildSyncedMonthlyPatch(monthLabel, efyLabel, cappedPlan));
    }

    onUpdateProject(updates, `Progress snapshot saved & updated to ${monthLabel}`);

    setSelectedArchivedKey(snapshotId);
    setSaveSuccessMsg(`Snapshot for ${monthLabel} saved & updated successfully!`);
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  // Explicit pull from Monthly Cumulative EFY Physical Plan into active Monthly Status Report
  const handlePullFromEfyPlan = (includeTodate = false) => {
    if (isActiveMonthLocked) {
      alert(`Locked Record: The monthly record for "${monthLabel}" is approved and locked by Directorate Admin. Master Admin must unlock it first.`);
      return;
    }
    if (!linkedEfy.hasContractorData && !linkedEfy.hasEraData && !linkedEfy.hasActualData) {
      setSaveSuccessMsg(`No ${linkedEfy.slot.efyYear} EFY Physical Plan data entered for ${linkedEfy.slot.gregorianMonthLabel} yet.`);
      setTimeout(() => setSaveSuccessMsg(null), 3500);
      return;
    }

    manualTodateOverrideRef.current = { contractor: false, era: false, actual: false };
    const mergedPlan = mergeLinkedEfyIntoProgressPlan(activePlan, linkedEfy, undefined, {
      includeTodate,
      maxLengthKm: totalLength,
      previousMonthTodate: prevMonthTodates
    });
    setActivePlan(mergedPlan);

    const existing = project.progressPlanHistory && project.progressPlanHistory.length > 0 ? project.progressPlanHistory : historyList;
    const activeKey = getCanonicalProgressPlanMonthKey(monthLabel, efyLabel);
    const matchIdx = existing.findIndex(
      h =>
        (h.monthLabel && h.monthLabel.trim().toLowerCase() === monthLabel.trim().toLowerCase()) ||
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === activeKey
    );
    const syncedPhysicalProgress = totalLength > 0
      ? Number(((mergedPlan.actual.todate / totalLength) * 100).toFixed(2))
      : project.physicalProgress;
    const updates: Partial<Project> = {
      progressPlan: mergedPlan,
      progressPlanLabels: { monthLabel, quarterLabel: displayQuarterLabel, efyLabel },
      ...(mergedPlan.actual.todate !== activePlan.actual.todate ? { physicalProgress: syncedPhysicalProgress } : {})
    };

    if (matchIdx >= 0 && !existing[matchIdx].isLocked) {
      const updatedHistory = existing.map((h, i) =>
        i === matchIdx
          ? {
              ...h,
              contractorMonth: mergedPlan.contractor.month,
              contractorQuarter: mergedPlan.contractor.quarter,
              contractorEfy: mergedPlan.contractor.efy,
              contractorTodate: mergedPlan.contractor.todate,
              eraMonth: mergedPlan.era.month,
              eraQuarter: mergedPlan.era.quarter,
              eraEfy: mergedPlan.era.efy,
              eraTodate: mergedPlan.era.todate,
              actualMonth: mergedPlan.actual.month,
              actualQuarter: mergedPlan.actual.quarter,
              actualEfy: mergedPlan.actual.efy,
              actualTodate: mergedPlan.actual.todate,
              physicalProgress: totalLength > 0
                ? Number(((mergedPlan.actual.todate / totalLength) * 100).toFixed(2))
                : h.physicalProgress
            }
          : h
      );
      const sorted = cascadeUnlockedHistoryTodates(
        updatedHistory,
        parseProgressPlanMonthRank(monthLabel, efyLabel),
        totalLength
      );
      try {
        localStorage.setItem(`era_hist_backup_${project.id}`, JSON.stringify(sorted));
      } catch {}
      updates.progressPlanHistory = sorted;
    }

    if (autoSyncEfy) {
      Object.assign(updates, buildSyncedMonthlyPatch(monthLabel, efyLabel, mergedPlan));
    }

    onUpdateProject(
      updates,
      `Synced Contractor, ERA & Actual schedules for ${monthLabel} from ${linkedEfy.slot.efyYear} EFY Physical Plan`
    );
    setSaveSuccessMsg(`Synced ${linkedEfy.slot.gregorianMonthLabel} (${linkedEfy.slot.efyYear} EFY) from EFY Plan!`);
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  // Explicit push of current month Contractor, ERA & Actual into Monthly Cumulative EFY Physical Plan
  const handlePushToEfyPlan = () => {
    if (isActiveMonthLocked) {
      alert(`Locked Record: The monthly record for "${monthLabel}" is approved and locked by Directorate Admin. Master Admin must unlock it first.`);
      return;
    }
    if (project.efyPlans?.[linkedEfy.slot.efyYear]?.isLocked) {
      alert(`Locked Plan: ${linkedEfy.slot.efyYear} EFY Plan is approved and locked by Directorate Admin. Master Admin must unlock it first.`);
      return;
    }
    const { nextEfyPlans, slot } = buildEfyPlansFromProgressPlan(
      project.efyPlans,
      monthLabel,
      efyLabel,
      activePlan.contractor.month,
      activePlan.era.month,
      activePlan.actual.month
    );
    lastPushedEfySigRef.current = JSON.stringify(nextEfyPlans);
    const pushUpdates: Partial<Project> = {
      efyPlans: nextEfyPlans,
      ...(autoSyncEfy ? buildSyncedMonthlyPatch(monthLabel, efyLabel, activePlan) : {})
    };
    onUpdateProject(
      pushUpdates,
      `Pushed ${monthLabel} Contractor (${activePlan.contractor.month.toFixed(2)} Km), ERA (${activePlan.era.month.toFixed(2)} Km) & Actual (${activePlan.actual.month.toFixed(2)} Km) to ${slot.efyYear} EFY Physical Plan`
    );
    setSaveSuccessMsg(`Pushed ${slot.gregorianMonthLabel} values to ${slot.efyYear} EFY Physical Plan!`);
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  // Explicit push of % of Actual Cumulative / Project Length into Monthly Cumulative Actual % for the matching month
  const handlePushLengthRatioToMonthly = () => {
    if (totalLength <= 0) return;
    if (isMonthlyCumulativeLocked) {
      alert('Locked Plans: Monthly Cumulative Plans are approved and locked by Directorate Admin. Master Admin must unlock them first.');
      return;
    }
    if (isTargetMonthAfterLive) {
      alert(`Future Period: Monthly Cumulative Actual % can only be recorded up to the live tracking month (${currentMonthKey}).`);
      return;
    }
    const synced = syncMonthlyActualFromProgressPlan(
      project.monthly,
      monthLabel,
      efyLabel,
      lengthLinkPct,
      { currentMonthKey, projectStatus: project.status }
    );
    if (!synced.monthKey) {
      alert(`Unable to map "${monthLabel}" to a Monthly Cumulative calendar row.`);
      return;
    }
    onUpdateProject(
      { monthly: synced.updatedMonthly },
      `Synced Monthly Cumulative Actual % (${synced.monthKey}: ${synced.appliedPct.toFixed(2)}%) from Progress Comparisons (${monthLabel})`
    );
    setSaveSuccessMsg(`Synced ${synced.monthKey} Actual % (${synced.appliedPct.toFixed(2)}%) to Monthly Cumulative!`);
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  // Explicit pull of Monthly Cumulative Actual % into activePlan Actual (derived from Actual Cumulative / Project Length)
  const handlePullActualFromMonthlyCumulative = () => {
    if (totalLength <= 0) return;
    if (isActiveMonthLocked) {
      alert(`Locked Record: The monthly record for "${monthLabel}" is approved and locked by Directorate Admin. Master Admin must unlock it first.`);
      return;
    }
    if (matchedMonthly.actualPct === null) {
      setSaveSuccessMsg(`No Actual % recorded in Monthly Cumulative for ${matchedMonthly.key || monthLabel} yet.`);
      setTimeout(() => setSaveSuccessMsg(null), 3500);
      return;
    }

    const pct = Math.min(100, Math.max(0, matchedMonthly.actualPct));
    const rawTargetTodate = clampTodate((totalLength * pct) / 100);
    const nextMonth =
      prevMonthTodates.actual !== null
        ? Number(Math.max(0, rawTargetTodate - prevMonthTodates.actual).toFixed(2))
        : Number(Math.max(0, rawTargetTodate).toFixed(2));
    const nextTodate =
      prevMonthTodates.actual !== null
        ? clampTodate(prevMonthTodates.actual + nextMonth)
        : rawTargetTodate;

    const deltaMonth = nextMonth - activePlan.actual.month;
    let nextQuarter = Number(Math.max(0, activePlan.actual.quarter + deltaMonth).toFixed(2));
    let nextEfy = Number(Math.max(0, activePlan.actual.efy + deltaMonth).toFixed(2));

    if (autoSyncEfy) {
      const arr = project.efyPlans?.[linkedEfy.slot.efyYear]?.physicalActual;
      if (Array.isArray(arr)) {
        let hasPriorQ = false;
        let priorQ = 0;
        for (const idx of linkedEfy.slot.quarterMonthIndices) {
          if (idx < linkedEfy.slot.monthIndex && typeof arr[idx] === 'number') {
            hasPriorQ = true;
            priorQ += arr[idx] as number;
          }
        }
        if (hasPriorQ) nextQuarter = Number((priorQ + nextMonth).toFixed(2));

        let hasPriorE = false;
        let priorE = 0;
        for (let i = 0; i < linkedEfy.slot.monthIndex; i++) {
          if (typeof arr[i] === 'number') {
            hasPriorE = true;
            priorE += arr[i] as number;
          }
        }
        if (hasPriorE) nextEfy = Number((priorE + nextMonth).toFixed(2));
      }
    }

    manualTodateOverrideRef.current.actual = false;
    const nextPlan: ProgressPlan = {
      contractor: { ...activePlan.contractor },
      era: { ...activePlan.era },
      actual: {
        month: nextMonth,
        quarter: nextQuarter,
        efy: nextEfy,
        todate: nextTodate
      }
    };
    setActivePlan(nextPlan);

    const existing = project.progressPlanHistory && project.progressPlanHistory.length > 0 ? project.progressPlanHistory : historyList;
    const activeKey = getCanonicalProgressPlanMonthKey(monthLabel, efyLabel);
    const matchIdx = existing.findIndex(
      h =>
        (h.monthLabel && h.monthLabel.trim().toLowerCase() === monthLabel.trim().toLowerCase()) ||
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === activeKey
    );

    const updates: Partial<Project> = {
      progressPlan: nextPlan,
      progressPlanLabels: { monthLabel, quarterLabel: displayQuarterLabel, efyLabel },
      ...(totalLength > 0 ? { physicalProgress: Number(((nextTodate / totalLength) * 100).toFixed(2)) } : {})
    };

    if (matchIdx >= 0 && !existing[matchIdx].isLocked) {
      const updatedHistory = existing.map((h, i) =>
        i === matchIdx
          ? {
              ...h,
              actualMonth: nextMonth,
              actualQuarter: nextQuarter,
              actualEfy: nextEfy,
              actualTodate: nextTodate,
              physicalProgress:
                totalLength > 0 ? Number(((nextTodate / totalLength) * 100).toFixed(2)) : h.physicalProgress
            }
          : h
      );
      const cascaded = cascadeUnlockedHistoryTodates(
        updatedHistory,
        parseProgressPlanMonthRank(monthLabel, efyLabel),
        totalLength
      );
      try {
        localStorage.setItem(`era_hist_backup_${project.id}`, JSON.stringify(cascaded));
      } catch {}
      updates.progressPlanHistory = cascaded;
    }

    if (autoSyncEfy && !project.efyPlans?.[linkedEfy.slot.efyYear]?.isLocked) {
      const { nextEfyPlans } = buildEfyPlansFromProgressPlan(
        project.efyPlans,
        monthLabel,
        efyLabel,
        nextPlan.contractor.month,
        nextPlan.era.month,
        nextPlan.actual.month
      );
      lastPushedEfySigRef.current = JSON.stringify(nextEfyPlans);
      updates.efyPlans = nextEfyPlans;
    }

    onUpdateProject(
      updates,
      `Pulled Monthly Cumulative Actual % (${matchedMonthly.key || monthLabel}: ${pct.toFixed(2)}%) into ${monthLabel}`
    );
    setSaveSuccessMsg(`Pulled ${pct.toFixed(2)}% Actual from Monthly Cumulative into ${monthLabel}!`);
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  // Toggle Approve & Lock for Directorate Admin / Unlock for Master Admin
  const handleToggleLockAndApproveRecord = (item: ProgressPlanHistoryItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();

    const isCurrentlyLocked = Boolean(item.isLocked);

    if (isCurrentlyLocked) {
      if (!isMasterAdmin) {
        alert(`Unauthorized: Monthly record for "${item.monthLabel}" is approved and locked by Directorate Admin. Only Master Admin is authorized to unlock it.`);
        return;
      }
      if (!window.confirm(`Unlock monthly record for "${item.monthLabel}"? This will allow authorized personnel to edit it until Directorate Admin re-approves and locks it.`)) {
        return;
      }
    } else {
      if (!isDirectorateAdmin) {
        alert('Unauthorized: Approving and locking monthly records is restricted exclusively to Directorate Admin.');
        return;
      }
      if (!window.confirm(`Approve & Lock monthly record for "${item.monthLabel}"? Once locked, it will be read-only for all users (including Master Admin) until Master Admin explicitly unlocks it.`)) {
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const actorName = currentUser?.fullName || currentUser?.name || currentUser?.username || (isCurrentlyLocked ? 'Master Admin' : 'Directorate Admin');
    const updatedItem: ProgressPlanHistoryItem = {
      ...item,
      isLocked: !isCurrentlyLocked,
      approvedByDirectorate: !isCurrentlyLocked,
      approvedAt: !isCurrentlyLocked ? nowIso : undefined,
      approvedBy: !isCurrentlyLocked ? actorName : undefined,
      lockedAt: !isCurrentlyLocked ? nowIso : undefined,
      lockedBy: !isCurrentlyLocked ? actorName : undefined,
      unlockedAt: isCurrentlyLocked ? nowIso : undefined,
      unlockedBy: isCurrentlyLocked ? actorName : undefined
    };

    const existing = project.progressPlanHistory && project.progressPlanHistory.length > 0 ? project.progressPlanHistory : historyList;
    const updatedHistory = existing.map(h => h.id === item.id ? updatedItem : h);
    const sortedHistory = sortProgressPlanHistoryDescending(updatedHistory);

    try {
      localStorage.setItem(`era_hist_backup_${project.id}`, JSON.stringify(sortedHistory));
    } catch {}

    onUpdateProject({ progressPlanHistory: sortedHistory }, !isCurrentlyLocked ? `Approved & Locked monthly status report for ${item.monthLabel} (${actorName})` : `Unlocked monthly status report for ${item.monthLabel} (${actorName})`);
    setSaveSuccessMsg(!isCurrentlyLocked ? `Monthly record for "${item.monthLabel}" approved & locked by Directorate Admin!` : `Monthly record for "${item.monthLabel}" unlocked by Master Admin.`);
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  // Delete an archived record (Directorate admin, Master admin, and CPM admin only, when unlocked)
  const handleDeleteSnapshot = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const existing = project.progressPlanHistory && project.progressPlanHistory.length > 0 ? project.progressPlanHistory : historyList;
    const target = existing.find(h => h.id === id);

    if (target?.isLocked) {
      alert(`Locked Record: Monthly record for "${target?.monthLabel || id}" is approved and locked by Directorate Admin. Master Admin must unlock it before it can be deleted.`);
      return;
    }

    if (!canDeleteHistory) {
      alert('Unauthorized: Deleting milestone history snapshots is restricted to Directorate admin, Master admin, and CPM admin only.');
      return;
    }
    if (!window.confirm('Are you sure you want to delete this archived snapshot?')) return;
    const updatedHistory = sortProgressPlanHistoryDescending(existing.filter(h => h.id !== id));
    try {
      localStorage.setItem(`era_hist_backup_${project.id}`, JSON.stringify(updatedHistory));
    } catch {}
    onUpdateProject({ progressPlanHistory: updatedHistory }, 'Archived milestone record deleted');
    if (selectedArchivedKey === id) {
      setSelectedArchivedKey(updatedHistory.length > 0 ? updatedHistory[0].id : 'live');
    }
  };

  // Delete all history records from this project (Directorate admin, Master admin, and CPM admin only)
  const handleClearThisProjectHistory = () => {
    const existing = project.progressPlanHistory && project.progressPlanHistory.length > 0 ? project.progressPlanHistory : historyList;
    if (existing.some(h => h.isLocked)) {
      alert('Locked Records Present: One or more elapsed month records are approved and locked by Directorate Admin. Master Admin must unlock locked records before clearing project history.');
      return;
    }

    if (!canDeleteHistory) {
      alert('Unauthorized: Clearing project milestone history is restricted to Directorate admin, Master admin, and CPM admin only.');
      return;
    }
    if (!window.confirm(`Are you sure you want to delete all elapsed months & EFY history records for project "${project.name || 'this project'}"?`)) return;
    try {
      localStorage.removeItem(`era_hist_backup_${project.id}`);
    } catch {}
    onUpdateProject({ progressPlanHistory: [] }, 'All elapsed months & EFY history records deleted');
    setSelectedArchivedKey('live');
    setSaveSuccessMsg('All elapsed history records for this project have been deleted.');
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  // Delete all history records from all projects (Restricted to Master Admin when locked records exist)
  const handleClearAllProjectsHistory = () => {
    if (!isMasterAdmin) {
      alert('Unauthorized: Deleting elapsed months & EFY history records across all projects is restricted exclusively to Master Admin.');
      return;
    }
    if (!window.confirm('Are you sure you want to delete all elapsed months & EFY history records across ALL projects? This action cannot be undone.')) return;
    try {
      (projects || []).forEach(p => {
        localStorage.removeItem(`era_hist_backup_${p.id}`);
      });
      localStorage.removeItem(`era_hist_backup_${project.id}`);
    } catch {}
    if (onClearAllProjectsHistory) {
      onClearAllProjectsHistory();
    } else {
      onUpdateProject({ progressPlanHistory: [] }, 'All elapsed months & EFY history records deleted');
    }
    setSelectedArchivedKey('live');
    setSaveSuccessMsg('All elapsed months & EFY history records cleared from all projects!');
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  // Open Edit Modal
  const handleOpenEditModal = (item: ProgressPlanHistoryItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (item.isLocked) {
      setEditingItem({
        ...item,
        quarterLabel: canonicalizeMilestoneQuarter(item.quarterLabel, item.monthLabel, item.efyLabel),
        contractorTodate: clampTodate(item.contractorTodate || 0),
        eraTodate: clampTodate(item.eraTodate || 0),
        actualTodate: clampTodate(item.actualTodate || 0)
      });
    } else {
      const prevTodates = resolvePreviousMonthTodate(historyList, item.monthLabel, item.efyLabel, {
        excludeId: item.id,
        maxLengthKm: totalLength,
        efyPlans: autoSyncEfy ? project.efyPlans : undefined
      });
      const cTodate = prevTodates.contractor !== null
        ? clampTodate(prevTodates.contractor + (item.contractorMonth || 0))
        : clampTodate(item.contractorTodate || 0);
      const eTodate = prevTodates.era !== null
        ? clampTodate(prevTodates.era + (item.eraMonth || 0))
        : clampTodate(item.eraTodate || 0);
      const aTodate = prevTodates.actual !== null
        ? clampTodate(prevTodates.actual + (item.actualMonth || 0))
        : clampTodate(item.actualTodate || 0);
      setEditingItem({
        ...item,
        quarterLabel: canonicalizeMilestoneQuarter(item.quarterLabel, item.monthLabel, item.efyLabel),
        contractorTodate: cTodate,
        eraTodate: eTodate,
        actualTodate: aTodate,
        physicalProgress: totalLength > 0 ? Number(((aTodate / totalLength) * 100).toFixed(2)) : item.physicalProgress
      });
    }
    setModalMode('edit');
    setIsModalOpen(true);
  };

  // Open Add Previous Milestone Modal with Smart Lower Defaults
  const handleOpenAddPreviousModal = () => {
    // Find reference baseline values from earliest history record or activePlan
    const sortedDesc = sortProgressPlanHistoryDescending(historyList);
    const earliestItem = sortedDesc.length > 0 ? sortedDesc[sortedDesc.length - 1] : null;

    const baseContractorTodate = earliestItem ? (earliestItem.contractorTodate || 0) : activePlan.contractor.todate;
    const baseEraTodate = earliestItem ? (earliestItem.eraTodate || 0) : activePlan.era.todate;
    const baseActualTodate = earliestItem ? (earliestItem.actualTodate || 0) : activePlan.actual.todate;

    const periodSuggestion = getPreviousPeriodSuggestion(historyList, monthLabel, quarterLabel, efyLabel);

    // Compute previous values strictly lower than current progress (decrement by ~1.0 - 1.5 Km)
    const prevContractorTodate = Number(Math.max(0, baseContractorTodate - 1.5).toFixed(2));
    const prevEraTodate = Number(Math.max(0, baseEraTodate - 1.2).toFixed(2));
    const prevActualTodate = Number(Math.max(0, baseActualTodate - 1.0).toFixed(2));

    const newId = `hist_${Date.now()}`;
    const prevItem: ProgressPlanHistoryItem = {
      id: newId,
      monthLabel: periodSuggestion.monthLabel,
      quarterLabel: periodSuggestion.quarterLabel,
      efyLabel: periodSuggestion.efyLabel,
      contractorMonth: 1.10,
      contractorQuarter: 2.20,
      contractorEfy: 4.50,
      contractorTodate: prevContractorTodate,
      eraMonth: 0.80,
      eraQuarter: 1.60,
      eraEfy: 3.20,
      eraTodate: prevEraTodate,
      actualMonth: 0.40,
      actualQuarter: 0.90,
      actualEfy: 2.10,
      actualTodate: prevActualTodate,
      physicalProgress: Number(((prevActualTodate / totalLength) * 100).toFixed(2))
    };

    setEditingItem(prevItem);
    setModalMode('add_previous');
    setIsModalOpen(true);
  };

  // Save Modal Updates
  const handleSaveModalUpdates = () => {
    if (!editingItem) return;

    const existingAll = project.progressPlanHistory && project.progressPlanHistory.length > 0 ? project.progressPlanHistory : historyList;
    const targetMonthKey = getCanonicalProgressPlanMonthKey(
      editingItem.monthLabel,
      editingItem.efyLabel,
      editingItem.id
    );
    const conflictingLockedSameMonth = existingAll.find(
      h =>
        h.isLocked &&
        (h.monthLabel.trim().toLowerCase() === editingItem.monthLabel.trim().toLowerCase() ||
          getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === targetMonthKey)
    );
    const existingSameMonth =
      conflictingLockedSameMonth ||
      existingAll.find(
        h =>
          h.monthLabel.trim().toLowerCase() === editingItem.monthLabel.trim().toLowerCase() ||
          getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === targetMonthKey
      ) ||
      existingAll.find(h => h.id === editingItem.id);
    if (editingItem.isLocked || existingSameMonth?.isLocked) {
      alert(`Locked Record: Monthly record for "${existingSameMonth?.monthLabel || editingItem.monthLabel}" is approved and locked by Directorate Admin. Master Admin must unlock it first before saving edits.`);
      return;
    }

    const cappedContractorTodate = clampTodate(editingItem.contractorTodate || 0);
    const cappedEraTodate = clampTodate(editingItem.eraTodate || 0);
    const cappedActualTodate = clampTodate(editingItem.actualTodate || 0);

    // Recalculate physical progress from actual todate / lengthKm
    const calculatedProgress = totalLength > 0 && editingItem.actualTodate !== undefined
      ? Number(((cappedActualTodate / totalLength) * 100).toFixed(2))
      : (editingItem.physicalProgress || 0);

    const updatedItem: ProgressPlanHistoryItem = {
      ...editingItem,
      quarterLabel: canonicalizeMilestoneQuarter(
        editingItem.quarterLabel,
        editingItem.monthLabel,
        editingItem.efyLabel
      ),
      id: existingSameMonth?.id || editingItem.id,
      contractorTodate: cappedContractorTodate,
      eraTodate: cappedEraTodate,
      actualTodate: cappedActualTodate,
      physicalProgress: calculatedProgress
    };

    const existing = project.progressPlanHistory || historyList;
    // Remove any duplicate entry for this ID or this canonical month (even if it had a different Quarter label)
    const remaining = existing.filter(
      h =>
        h.id !== updatedItem.id &&
        h.id !== editingItem.id &&
        h.monthLabel.trim().toLowerCase() !== updatedItem.monthLabel.trim().toLowerCase() &&
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) !== targetMonthKey
    );
    const updatedHistory = [updatedItem, ...remaining];

    const updatedItemRank = parseProgressPlanMonthRank(updatedItem.monthLabel, updatedItem.efyLabel);
    const sortedHistory = cascadeUnlockedHistoryTodates(updatedHistory, updatedItemRank, totalLength);
    try {
      localStorage.setItem(`era_hist_backup_${project.id}`, JSON.stringify(sortedHistory));
    } catch {}

    const activeCanonicalKey = getCanonicalProgressPlanMonthKey(monthLabel, efyLabel);
    const activeMatchedAfterCascade = sortedHistory.find(
      h =>
        (h.monthLabel && h.monthLabel.trim().toLowerCase() === monthLabel.trim().toLowerCase()) ||
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === activeCanonicalKey
    );

    const projectUpdates: Partial<Project> = {
      progressPlanHistory: sortedHistory
    };

    if (activeMatchedAfterCascade && !activeMatchedAfterCascade.isLocked) {
      const nextActivePlan: ProgressPlan = {
        contractor: {
          month: activeMatchedAfterCascade.contractorMonth,
          quarter: activeMatchedAfterCascade.contractorQuarter || 0,
          efy: activeMatchedAfterCascade.contractorEfy,
          todate: clampTodate(activeMatchedAfterCascade.contractorTodate || 0)
        },
        era: {
          month: activeMatchedAfterCascade.eraMonth,
          quarter: activeMatchedAfterCascade.eraQuarter || 0,
          efy: activeMatchedAfterCascade.eraEfy,
          todate: clampTodate(activeMatchedAfterCascade.eraTodate || 0)
        },
        actual: {
          month: activeMatchedAfterCascade.actualMonth,
          quarter: activeMatchedAfterCascade.actualQuarter || 0,
          efy: activeMatchedAfterCascade.actualEfy,
          todate: clampTodate(activeMatchedAfterCascade.actualTodate || 0)
        }
      };
      projectUpdates.progressPlan = nextActivePlan;
      projectUpdates.physicalProgress = totalLength > 0
        ? Number(((nextActivePlan.actual.todate / totalLength) * 100).toFixed(2))
        : (activeMatchedAfterCascade.physicalProgress || 0);
      setActivePlan(nextActivePlan);
    } else if (!activeMatchedAfterCascade && !isActiveMonthLocked) {
      const activePrevAfterCascade = resolvePreviousMonthTodate(sortedHistory, monthLabel, efyLabel, {
        maxLengthKm: totalLength,
        efyPlans: autoSyncEfy ? project.efyPlans : undefined
      });
      const updatedActive: ProgressPlan = {
        contractor: {
          ...activePlan.contractor,
          todate: activePrevAfterCascade.contractor !== null
            ? clampTodate(activePrevAfterCascade.contractor + activePlan.contractor.month)
            : clampTodate(activePlan.contractor.todate)
        },
        era: {
          ...activePlan.era,
          todate: activePrevAfterCascade.era !== null
            ? clampTodate(activePrevAfterCascade.era + activePlan.era.month)
            : clampTodate(activePlan.era.todate)
        },
        actual: {
          ...activePlan.actual,
          todate: activePrevAfterCascade.actual !== null
            ? clampTodate(activePrevAfterCascade.actual + activePlan.actual.month)
            : clampTodate(activePlan.actual.todate)
        }
      };
      projectUpdates.progressPlan = updatedActive;
      projectUpdates.physicalProgress = totalLength > 0
        ? Number(((updatedActive.actual.todate / totalLength) * 100).toFixed(2))
        : project.physicalProgress;
      setActivePlan(updatedActive);
    }

    if (autoSyncEfy && !updatedItem.isLocked) {
      const { nextEfyPlans } = buildEfyPlansFromProgressPlan(
        project.efyPlans,
        updatedItem.monthLabel,
        updatedItem.efyLabel,
        updatedItem.contractorMonth,
        updatedItem.eraMonth,
        updatedItem.actualMonth
      );
      lastPushedEfySigRef.current = JSON.stringify(nextEfyPlans);
      projectUpdates.efyPlans = nextEfyPlans;
      const modalPlanForMonthly: ProgressPlan = {
        contractor: {
          month: updatedItem.contractorMonth,
          quarter: updatedItem.contractorQuarter || 0,
          efy: updatedItem.contractorEfy,
          todate: cappedContractorTodate
        },
        era: {
          month: updatedItem.eraMonth,
          quarter: updatedItem.eraQuarter || 0,
          efy: updatedItem.eraEfy,
          todate: cappedEraTodate
        },
        actual: {
          month: updatedItem.actualMonth,
          quarter: updatedItem.actualQuarter || 0,
          efy: updatedItem.actualEfy,
          todate: cappedActualTodate
        }
      };
      Object.assign(
        projectUpdates,
        buildSyncedMonthlyPatch(updatedItem.monthLabel, updatedItem.efyLabel, modalPlanForMonthly)
      );
    }

    onUpdateProject(projectUpdates, modalMode === 'add_previous' ? `Added previous milestone record for ${updatedItem.monthLabel}` : `Milestone record ${updatedItem.monthLabel} updated`);
    setSelectedArchivedKey(updatedItem.id);
    setIsModalOpen(false);
    setEditingItem(null);
    setSaveSuccessMsg(modalMode === 'add_previous' ? `Previous milestone record for ${updatedItem.monthLabel} added successfully!` : `Milestone record ${updatedItem.monthLabel} updated successfully!`);
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  // Export comparison table to CSV
  const handleExportCsv = () => {
    const headers = [
      'Category',
      `Current Month (${monthLabel}) [Km]`,
      `Current Quarter (${displayQuarterLabel}) [Km]`,
      `Current EFY (${efyLabel}) [Km]`,
      'Cumulative To Date [Km]',
      'Cumulative Progress [%]'
    ];

    const rows = [
      [
        'Contractor Program Schedule',
        activePlan.contractor.month.toFixed(2),
        activePlan.contractor.quarter.toFixed(2),
        activePlan.contractor.efy.toFixed(2),
        activePlan.contractor.todate.toFixed(2),
        toPct(activePlan.contractor.todate)
      ],
      [
        'ERA Approved Milestone Plan',
        activePlan.era.month.toFixed(2),
        activePlan.era.quarter.toFixed(2),
        activePlan.era.efy.toFixed(2),
        activePlan.era.todate.toFixed(2),
        toPct(activePlan.era.todate)
      ],
      [
        'Actual Road Completed (Km)',
        activePlan.actual.month.toFixed(2),
        activePlan.actual.quarter.toFixed(2),
        activePlan.actual.efy.toFixed(2),
        activePlan.actual.todate.toFixed(2),
        toPct(activePlan.actual.todate)
      ],
      [
        '% of Actual Cumulative vs Project Length',
        ratioVsLength.month.toFixed(2) + '%',
        ratioVsLength.quarter.toFixed(2) + '%',
        ratioVsLength.efy.toFixed(2) + '%',
        ratioVsLength.todate.toFixed(2) + '%',
        matchedMonthly.actualPct !== null ? `${matchedMonthly.actualPct.toFixed(2)}%` : '-'
      ],
      [
        '% of Actual Divided by ERA Plan',
        activePlan.era.month > 0 ? `${((activePlan.actual.month / activePlan.era.month) * 100).toFixed(2)}%` : '0.00%',
        activePlan.era.quarter > 0 ? `${((activePlan.actual.quarter / activePlan.era.quarter) * 100).toFixed(2)}%` : '0.00%',
        activePlan.era.efy > 0 ? `${((activePlan.actual.efy / activePlan.era.efy) * 100).toFixed(2)}%` : '0.00%',
        activePlan.era.todate > 0 ? `${((activePlan.actual.todate / activePlan.era.todate) * 100).toFixed(2)}%` : '0.00%',
        '-'
      ]
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + 
      [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${project.name.replace(/[^a-zA-Z0-9]/g, '_')}_Monthly_Status_Report.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notification */}
      {saveSuccessMsg && (
        <div className="fixed top-20 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-emerald-600 text-white shadow-xl animate-in fade-in slide-in-from-top-4">
          <CheckCircle2 className="w-5 h-5 text-white" />
          <span className="text-sm font-bold">{saveSuccessMsg}</span>
        </div>
      )}

      {/* MAIN MONTHLY STATUS REPORT CARD */}
      <section className="bg-white dark:bg-slate-850 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-6">
        {/* Card Header & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-blue-500/20">
              <TrendingUp className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight flex items-center gap-2">
                Monthly Status Report
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                Compare Contractor Program Schedule vs ERA Approved Milestone Plan vs Actual Road Completed with dynamic period selection
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeRecordMatch && !isActiveMonthLocked && isDirectorateAdmin && (
              <button
                type="button"
                onClick={(e) => handleToggleLockAndApproveRecord(activeRecordMatch, e)}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-black uppercase tracking-wide flex items-center gap-2 transition cursor-pointer shadow-xs"
                title="Directorate Admin: Approve and lock this active monthly record against modifications & deletion"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Approve & Lock ({monthLabel})</span>
              </button>
            )}

            <button
              onClick={handleExportCsv}
              className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wide flex items-center gap-2 transition cursor-pointer shadow-xs border border-slate-700"
              title="Export comparison table to CSV/Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>

            <button
              onClick={() => setIsPdfModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 hover:from-rose-700 hover:to-red-800 text-white text-xs font-black uppercase tracking-wide flex items-center gap-2 transition cursor-pointer shadow-xs"
              title="Export official PDF report with statutory verification and approval sign-off views"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF Report</span>
            </button>
          </div>
        </div>

        {/* Active Period Lock Status Alert / Administrative Action Banner */}
        {isActiveMonthLocked && (
          <div className="p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 text-rose-950 dark:text-rose-100">
            <div className="flex items-start sm:items-center gap-3">
              <div className="p-2.5 rounded-xl shrink-0 bg-rose-200 dark:bg-rose-800 text-rose-900 dark:text-rose-100">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-black uppercase tracking-wider flex items-center gap-2 flex-wrap">
                  <span>Monthly Record Approved &amp; Locked ({monthLabel})</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-600 text-white font-black">
                    Directorate Admin Approved &amp; Locked
                  </span>
                </div>
                <p className="text-[11px] font-bold text-rose-950 dark:text-rose-100 opacity-100 mt-0.5 leading-relaxed">
                  {isMasterAdmin 
                    ? 'This monthly record is approved and locked by Directorate Admin (Read-Only). As Master Admin, you may click Unlock Record to reopen it for modifications.' 
                    : 'This monthly record has been approved and locked by Directorate Admin. All fields and historical snapshots are read-only for all roles until unlocked by Master Admin.'}
                  {activeRecordMatch?.approvedAt && (
                    <span className="ml-1 text-[10px] font-black text-rose-900 dark:text-rose-200 opacity-100">
                      • Locked on {new Date(activeRecordMatch.approvedAt).toLocaleDateString()} {activeRecordMatch.approvedBy ? `by ${activeRecordMatch.approvedBy}` : ''}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {isMasterAdmin && activeRecordMatch && (
              <button
                type="button"
                onClick={(e) => handleToggleLockAndApproveRecord(activeRecordMatch, e)}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black uppercase tracking-wide flex items-center gap-2 shrink-0 transition cursor-pointer shadow-xs"
                title="Master Admin: Unlock this monthly record for edits"
              >
                <Unlock className="w-4 h-4" />
                <span>Unlock Record (Master Admin)</span>
              </button>
            )}
          </div>
        )}

        {/* Category Selector Badges */}
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-black uppercase text-slate-500 dark:text-slate-400 mr-2">
            Progress Plan Category:
          </span>
          {[
            { id: 'all', label: 'All Categories' },
            { id: 'contractor', label: 'Contractor Program Schedule' },
            { id: 'era', label: 'ERA Approved Milestone Plan' },
            { id: 'actual', label: 'Actual Road Completed (Km)' }
          ].map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id as any)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${selectedCategory === cat.id ? 'bg-white' : 'bg-slate-400'}`}></span>
              {cat.label}
            </button>
          ))}
        </div>

        {/* Dynamic Period Headers Config */}
        <div className={`grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl border text-xs ${
          isActiveMonthLocked
            ? 'bg-slate-100 dark:bg-slate-900/70 border-slate-300 dark:border-slate-700'
            : 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800'
        }`}>
          <div className="flex items-center gap-2">
            <span className={`uppercase text-[11px] whitespace-nowrap ${isActiveMonthLocked ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-500'}`}>Month:</span>
            <CalendarMonthPickerField
              value={monthLabel}
              efyHint={efyLabel}
              disabled={isActiveMonthLocked}
              placeholder="e.g. Sep '24"
              inputClassName={`w-full px-2.5 py-1 rounded-lg border ${
                isActiveMonthLocked
                  ? 'locked-bold-field bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-slate-100'
              }`}
              onTextChange={(nextMonth) => {
                setMonthLabel(nextMonth);
                const resolved = resolvePeriodOnMonthInput(nextMonth, efyLabel);
                const nextEfy = resolved ? resolved.efyLabel : efyLabel;
                if (resolved) {
                  setQuarterLabel(resolved.quarterLabel);
                  setEfyLabel(resolved.efyLabel);
                }
                if (parseProgressPlanMonthRank(nextMonth, nextEfy) > 0) {
                  applyActivePeriodSelection(nextMonth, nextEfy);
                }
              }}
              onPickCalendarMonth={({ monthLabel: pickedMonth, quarterLabel: pickedQuarter, efyLabel: pickedEfy }) => {
                setMonthLabel(pickedMonth);
                setQuarterLabel(pickedQuarter);
                setEfyLabel(pickedEfy);
                applyActivePeriodSelection(pickedMonth, pickedEfy);
              }}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className={`uppercase text-[11px] whitespace-nowrap ${isActiveMonthLocked ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-500'}`}>Quarter:</span>
            <select
              value={displayQuarterLabel}
              disabled={isActiveMonthLocked}
              onChange={(e) => setQuarterLabel(canonicalizeMilestoneQuarter(e.target.value, undefined, efyLabel))}
              className={`w-full px-2.5 py-1 rounded-lg border ${
                isActiveMonthLocked
                  ? 'locked-bold-field bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-slate-100 cursor-pointer'
              }`}
            >
              {activeQuarterOptions.map(qOpt => (
                <option key={qOpt} value={qOpt}>{qOpt}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className={`uppercase text-[11px] whitespace-nowrap ${isActiveMonthLocked ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-500'}`}>EFY:</span>
            <input
              type="text"
              value={efyLabel}
              disabled={isActiveMonthLocked}
              onChange={(e) => {
                const nextEfy = e.target.value;
                setEfyLabel(nextEfy);
                const shiftedQuarter = resolveQuarterOnEfyInput(nextEfy, displayQuarterLabel);
                if (shiftedQuarter) {
                  setQuarterLabel(shiftedQuarter);
                }
                if (/\b(?:19|20)\d{2}\b/.test(nextEfy)) {
                  applyActivePeriodSelection(monthLabel, nextEfy);
                }
              }}
              className={`w-full px-2.5 py-1 rounded-lg border ${
                isActiveMonthLocked
                  ? 'locked-bold-field bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-slate-100'
              }`}
              placeholder="e.g. EFY 2017"
            />
          </div>
        </div>

        {/* EFY Physical Plan Link Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200/80 dark:border-blue-800/60 text-xs">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-800 dark:text-slate-100 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>Linked with {linkedEfy.slot.efyYear} EFY Physical Plan</span>
                <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                  ({linkedEfy.slot.gregorianMonthLabel} · Q{linkedEfy.slot.quarterIndex + 1})
                </span>
              </div>
              <div className={`text-[11px] mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 ${isActiveMonthLocked ? 'font-bold text-slate-800 dark:text-slate-200' : 'text-slate-600 dark:text-slate-400'}`}>
                {linkedEfy.hasContractorData || linkedEfy.hasEraData || linkedEfy.hasActualData ? (
                  <>
                    <span>
                      Contractor: <strong className="text-slate-900 dark:text-white font-black">{linkedEfy.contractor.month !== null ? `${linkedEfy.contractor.month.toFixed(2)} Km` : '—'}</strong>
                      {linkedEfy.contractor.quarter !== null && <> (Qtr thru {linkedEfy.slot.gregorianMonthLabel}: {linkedEfy.contractor.quarter.toFixed(2)}, EFY {linkedEfy.slot.efyRangeLabel}: {linkedEfy.contractor.efy?.toFixed(2)})</>}
                    </span>
                    <span>
                      ERA: <strong className="text-slate-900 dark:text-white font-black">{linkedEfy.era.month !== null ? `${linkedEfy.era.month.toFixed(2)} Km` : '—'}</strong>
                      {linkedEfy.era.quarter !== null && <> (Qtr thru {linkedEfy.slot.gregorianMonthLabel}: {linkedEfy.era.quarter.toFixed(2)}, EFY {linkedEfy.slot.efyRangeLabel}: {linkedEfy.era.efy?.toFixed(2)})</>}
                    </span>
                    {linkedEfy.hasActualData && (
                      <span>
                        Actual: <strong className="text-indigo-700 dark:text-indigo-300 font-black">{linkedEfy.actual.month !== null ? `${linkedEfy.actual.month.toFixed(2)} Km` : '—'}</strong>
                        {linkedEfy.actual.quarter !== null && <> (Qtr thru {linkedEfy.slot.gregorianMonthLabel}: {linkedEfy.actual.quarter.toFixed(2)}, EFY {linkedEfy.slot.efyRangeLabel}: {linkedEfy.actual.efy?.toFixed(2)})</>}
                      </span>
                    )}
                  </>
                ) : (
                  <span>
                    No values recorded yet in {linkedEfy.slot.efyYear} EFY Physical Plan for {linkedEfy.slot.gregorianMonthLabel}.
                  </span>
                )}
              </div>
              <div className={`text-[11px] mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 ${isActiveMonthLocked ? 'font-bold text-indigo-900 dark:text-indigo-200' : 'text-indigo-700 dark:text-indigo-300'}`}>
                <span className="font-semibold">
                  Monthly Cumulative ({matchedMonthly.key || linkedEfy.slot.gregorianMonthLabel}) Actual %:
                </span>
                <strong className="font-black text-indigo-900 dark:text-white">
                  {matchedMonthly.actualPct !== null ? `${matchedMonthly.actualPct.toFixed(2)}%` : 'Not Set'}
                </strong>
                <span className="text-slate-400">·</span>
                <span className="font-semibold">% of Actual / Project Length:</span>
                <strong className="font-black text-blue-800 dark:text-blue-200">
                  {lengthLinkPct.toFixed(2)}%
                </strong>
                {isTargetMonthAfterLive && (
                  <span className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold">
                    (Future month after {currentMonthKey})
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleAutoSyncEfy}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                autoSyncEfy
                  ? 'bg-emerald-600/10 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
              title="Toggle automatic synchronization across EFY Physical Plan, Monthly Status Report, and Monthly Cumulative Actual %"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Auto-Sync: {autoSyncEfy ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => handlePullFromEfyPlan(false)}
              disabled={(isActiveMonthLocked) || (!linkedEfy.hasContractorData && !linkedEfy.hasEraData && !linkedEfy.hasActualData)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 hover:bg-blue-600 hover:text-white border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              title={`Pull Contractor, ERA & Actual Month (${linkedEfy.slot.gregorianMonthLabel}), Quarter-to-date (${linkedEfy.slot.quarterRangeLabel}), and EFY-to-date (${linkedEfy.slot.efyRangeLabel}) sums from EFY Physical Plan`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>Pull from EFY Plan</span>
            </button>

            <button
              type="button"
              onClick={handlePushToEfyPlan}
              disabled={isActiveMonthLocked}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-2xs"
              title={`Push Contractor (${activePlan.contractor.month.toFixed(2)} Km), ERA (${activePlan.era.month.toFixed(2)} Km) & Actual (${activePlan.actual.month.toFixed(2)} Km) to ${linkedEfy.slot.efyYear} EFY Physical Plan (${linkedEfy.slot.gregorianMonthLabel})`}
            >
              <Save className="w-3 h-3" />
              <span>Push Month to EFY Plan</span>
            </button>

            <button
              type="button"
              onClick={handlePullActualFromMonthlyCumulative}
              disabled={isActiveMonthLocked || matchedMonthly.actualPct === null || totalLength <= 0}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 hover:bg-indigo-600 hover:text-white border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              title={`Pull Monthly Cumulative Actual % (${matchedMonthly.actualPct !== null ? `${matchedMonthly.actualPct.toFixed(2)}%` : '—'}) into Actual Road Completed via Project Length`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>Pull Actual %</span>
            </button>

            <button
              type="button"
              onClick={handlePushLengthRatioToMonthly}
              disabled={isMonthlyCumulativeLocked || isTargetMonthAfterLive || totalLength <= 0}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-2xs"
              title={
                isMonthlyCumulativeLocked
                  ? 'Monthly Cumulative Plans are locked by Directorate Admin'
                  : isTargetMonthAfterLive
                  ? `Cannot write Actual % to a future month after ${currentMonthKey}`
                  : `Push % of Actual Cumulative vs Project Length (${lengthLinkPct.toFixed(2)}%) to Monthly Cumulative (${matchedMonthly.key || linkedEfy.slot.gregorianMonthLabel})`
              }
            >
              <Link2 className="w-3 h-3" />
              <span>Push to Monthly %</span>
            </button>

            {onSwitchTab && (
              <button
                type="button"
                onClick={() => onSwitchTab('monthly')}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer flex items-center gap-1"
                title="Open Monthly Cumulative & EFY Plan Schedule"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open EFY Plan</span>
              </button>
            )}
          </div>
        </div>

        {/* Main Comparison Metrics Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100/80 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                <th className="p-4 w-1/4">Plan Category</th>
                <th className="p-4 text-center">
                  <div>Current Month (Km)</div>
                  <div className="text-[10px] text-blue-600 dark:text-blue-400 font-bold mt-0.5">{monthLabel}</div>
                </th>
                <th className="p-4 text-center">
                  <div>Current Quarter (Km)</div>
                  <div className="text-[10px] text-blue-600 dark:text-blue-400 font-bold mt-0.5">{displayQuarterLabel}</div>
                  <div className="text-[9px] text-slate-500 dark:text-slate-400 font-semibold normal-case mt-0.5">
                    Up to {linkedEfy.slot.gregorianMonthLabel}
                  </div>
                </th>
                <th className="p-4 text-center">
                  <div>Current EFY (Km)</div>
                  <div className="text-[10px] text-blue-600 dark:text-blue-400 font-bold mt-0.5">{efyLabel}</div>
                  <div className="text-[9px] text-slate-500 dark:text-slate-400 font-semibold normal-case mt-0.5">
                    {linkedEfy.slot.efyRangeLabel}
                  </div>
                </th>
                <th className="p-4 text-center bg-blue-50/50 dark:bg-blue-950/20">
                  <div>Cumulative to date (Km)</div>
                  <div className="text-[10px] text-blue-600 dark:text-blue-400 font-bold mt-0.5">Total: {totalLength} Km</div>
                </th>
              </tr>
            </thead>
            <tbody className={`divide-y divide-slate-100 dark:divide-slate-800 ${isActiveMonthLocked ? 'font-bold' : 'font-medium'}`}>
              {/* Row 1: Contractor Program Schedule */}
              {(selectedCategory === 'all' || selectedCategory === 'contractor') && (
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                  <td className="p-4 font-black text-slate-900 dark:text-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-xs shrink-0"></span>
                      <span>Contractor Program Schedule</span>
                    </div>
                    {linkedEfy.contractor.month !== null && (
                      <div className={`ml-4.5 mt-1 text-[10px] text-blue-600 dark:text-blue-400 flex items-center gap-1 ${isActiveMonthLocked ? 'font-bold' : 'font-semibold'}`}>
                        <Link2 className="w-2.5 h-2.5 shrink-0" />
                        <span>{linkedEfy.slot.efyYear} EFY ({linkedEfy.slot.gregorianMonthLabel}): {linkedEfy.contractor.month.toFixed(2)} Km</span>
                      </div>
                    )}
                  </td>
                  <td className="p-4 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={activePlan.contractor.month}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => handleActiveMonthInputChange('contractor', parseFloat(e.target.value) || 0)}
                        className={`w-22 text-center px-2 py-1 border rounded-lg font-black text-sm ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-500 dark:text-slate-400'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-slate-800 dark:text-slate-100 font-black' : 'text-slate-400 font-bold'}`}>({toPct(activePlan.contractor.month)})</div>
                  </td>
                  <td className="p-4 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={activePlan.contractor.quarter}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => setActivePlan({
                          ...activePlan,
                          contractor: { ...activePlan.contractor, quarter: parseFloat(e.target.value) || 0 }
                        })}
                        className={`w-22 text-center px-2 py-1 border rounded-lg font-black text-sm ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-500 dark:text-slate-400'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-slate-800 dark:text-slate-100 font-black' : 'text-slate-400 font-bold'}`}>({toPct(activePlan.contractor.quarter)})</div>
                  </td>
                  <td className="p-4 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={activePlan.contractor.efy}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => setActivePlan({
                          ...activePlan,
                          contractor: { ...activePlan.contractor, efy: parseFloat(e.target.value) || 0 }
                        })}
                        className={`w-22 text-center px-2 py-1 border rounded-lg font-black text-sm ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-500 dark:text-slate-400'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-slate-800 dark:text-slate-100 font-black' : 'text-slate-400 font-bold'}`}>({toPct(activePlan.contractor.efy)})</div>
                  </td>
                  <td className="p-4 text-center bg-blue-50/30 dark:bg-blue-950/10">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        max={totalLength}
                        value={activePlan.contractor.todate}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => {
                          manualTodateOverrideRef.current.contractor = true;
                          setActivePlan({
                            ...activePlan,
                            contractor: { ...activePlan.contractor, todate: clampTodate(parseFloat(e.target.value) || 0) }
                          });
                        }}
                        className={`w-22 text-center px-2 py-1 border rounded-lg font-black text-sm ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-blue-100 dark:bg-blue-900/60 border-blue-400 dark:border-blue-600 text-blue-950 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-blue-100/50 dark:bg-blue-900/30 border-blue-300 dark:border-blue-700 text-blue-900 dark:text-blue-100'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-blue-950 dark:text-white' : 'font-bold text-blue-800 dark:text-blue-200'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-blue-800 dark:text-blue-200 font-black' : 'text-blue-600 dark:text-blue-400 font-bold'}`}>
                      ({toPct(activePlan.contractor.todate)} of {totalLength} Km)
                      {activePlan.contractor.todate >= totalLength ? ' · Max Reached' : ''}
                    </div>
                    {prevMonthTodates.contractor !== null && (
                      <div className={`text-[9px] mt-0.5 ${isActiveMonthLocked ? 'text-slate-800 dark:text-slate-200 font-bold' : 'text-slate-500 dark:text-slate-400 font-medium'}`}>
                        {prevMonthTodates.prevItem
                          ? `Prev (${prevMonthTodates.prevItem.monthLabel}: ${prevMonthTodates.contractor.toFixed(2)} Km) + ${activePlan.contractor.month.toFixed(2)} Km`
                          : `Prev (${prevMonthTodates.contractor.toFixed(2)} Km) + ${activePlan.contractor.month.toFixed(2)} Km`}
                        {prevMonthTodates.contractor + activePlan.contractor.month > totalLength ? ` → ≤ ${totalLength} Km` : ''}
                      </div>
                    )}
                  </td>
                </tr>
              )}

              {/* Row 2: ERA Approved Milestone Plan */}
              {(selectedCategory === 'all' || selectedCategory === 'era') && (
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                  <td className="p-4 font-black text-slate-900 dark:text-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
                      <span>ERA Approved Milestone Plan</span>
                    </div>
                    {linkedEfy.era.month !== null && (
                      <div className={`ml-4.5 mt-1 text-[10px] text-blue-600 dark:text-blue-400 flex items-center gap-1 ${isActiveMonthLocked ? 'font-bold' : 'font-semibold'}`}>
                        <Link2 className="w-2.5 h-2.5 shrink-0" />
                        <span>{linkedEfy.slot.efyYear} EFY ({linkedEfy.slot.gregorianMonthLabel}): {linkedEfy.era.month.toFixed(2)} Km</span>
                      </div>
                    )}
                  </td>
                  <td className="p-4 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={activePlan.era.month}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => handleActiveMonthInputChange('era', parseFloat(e.target.value) || 0)}
                        className={`w-22 text-center px-2 py-1 border rounded-lg font-black text-sm ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-500 dark:text-slate-400'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-slate-800 dark:text-slate-100 font-black' : 'text-slate-400 font-bold'}`}>({toPct(activePlan.era.month)})</div>
                  </td>
                  <td className="p-4 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={activePlan.era.quarter}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => setActivePlan({
                          ...activePlan,
                          era: { ...activePlan.era, quarter: parseFloat(e.target.value) || 0 }
                        })}
                        className={`w-22 text-center px-2 py-1 border rounded-lg font-black text-sm ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-500 dark:text-slate-400'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-slate-800 dark:text-slate-100 font-black' : 'text-slate-400 font-bold'}`}>({toPct(activePlan.era.quarter)})</div>
                  </td>
                  <td className="p-4 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={activePlan.era.efy}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => setActivePlan({
                          ...activePlan,
                          era: { ...activePlan.era, efy: parseFloat(e.target.value) || 0 }
                        })}
                        className={`w-22 text-center px-2 py-1 border rounded-lg font-black text-sm ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-500 dark:text-slate-400'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-slate-800 dark:text-slate-100 font-black' : 'text-slate-400 font-bold'}`}>({toPct(activePlan.era.efy)})</div>
                  </td>
                  <td className="p-4 text-center bg-blue-50/30 dark:bg-blue-950/10">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        max={totalLength}
                        value={activePlan.era.todate}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => {
                          manualTodateOverrideRef.current.era = true;
                          setActivePlan({
                            ...activePlan,
                            era: { ...activePlan.era, todate: clampTodate(parseFloat(e.target.value) || 0) }
                          });
                        }}
                        className={`w-22 text-center px-2 py-1 border rounded-lg font-black text-sm ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-emerald-100 dark:bg-emerald-900/60 border-emerald-400 dark:border-emerald-600 text-emerald-950 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-emerald-100/50 dark:bg-emerald-900/30 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-emerald-950 dark:text-white' : 'font-bold text-emerald-800 dark:text-emerald-200'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-emerald-800 dark:text-emerald-200 font-black' : 'text-emerald-600 dark:text-emerald-400 font-bold'}`}>
                      ({toPct(activePlan.era.todate)} of {totalLength} Km)
                      {activePlan.era.todate >= totalLength ? ' · Max Reached' : ''}
                    </div>
                    {prevMonthTodates.era !== null && (
                      <div className={`text-[9px] mt-0.5 ${isActiveMonthLocked ? 'text-slate-800 dark:text-slate-200 font-bold' : 'text-slate-500 dark:text-slate-400 font-medium'}`}>
                        {prevMonthTodates.prevItem
                          ? `Prev (${prevMonthTodates.prevItem.monthLabel}: ${prevMonthTodates.era.toFixed(2)} Km) + ${activePlan.era.month.toFixed(2)} Km`
                          : `Prev (${prevMonthTodates.era.toFixed(2)} Km) + ${activePlan.era.month.toFixed(2)} Km`}
                        {prevMonthTodates.era + activePlan.era.month > totalLength ? ` → ≤ ${totalLength} Km` : ''}
                      </div>
                    )}
                  </td>
                </tr>
              )}

              {/* Row 3: Actual Road Completed (Km) */}
              {(selectedCategory === 'all' || selectedCategory === 'actual') && (
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition bg-blue-50/20 dark:bg-blue-950/10">
                  <td className="p-4 font-black text-blue-800 dark:text-blue-200">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 animate-pulse shrink-0"></span>
                      <span>Actual Road Completed (Km)</span>
                    </div>
                    {linkedEfy.actual.month !== null && (
                      <div className={`ml-4.5 mt-1 text-[10px] text-blue-600 dark:text-blue-400 flex items-center gap-1 ${isActiveMonthLocked ? 'font-bold' : 'font-semibold'}`}>
                        <Link2 className="w-2.5 h-2.5 shrink-0" />
                        <span>{linkedEfy.slot.efyYear} EFY ({linkedEfy.slot.gregorianMonthLabel}): {linkedEfy.actual.month.toFixed(2)} Km</span>
                      </div>
                    )}
                  </td>
                  <td className="p-4 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={activePlan.actual.month}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => handleActiveMonthInputChange('actual', parseFloat(e.target.value) || 0)}
                        className={`w-22 text-center px-2 py-1 border-2 rounded-lg font-black text-sm shadow-xs ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-white dark:bg-slate-800 border-indigo-400 dark:border-indigo-600 text-indigo-700 dark:text-indigo-300'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-indigo-950 dark:text-white' : 'font-bold text-indigo-700 dark:text-indigo-300'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-indigo-800 dark:text-indigo-200 font-black' : 'text-indigo-600 dark:text-indigo-400 font-bold'}`}>({toPct(activePlan.actual.month)})</div>
                  </td>
                  <td className="p-4 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={activePlan.actual.quarter}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => setActivePlan({
                          ...activePlan,
                          actual: { ...activePlan.actual, quarter: parseFloat(e.target.value) || 0 }
                        })}
                        className={`w-22 text-center px-2 py-1 border-2 rounded-lg font-black text-sm shadow-xs ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-white dark:bg-slate-800 border-indigo-400 dark:border-indigo-600 text-indigo-700 dark:text-indigo-300'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-indigo-950 dark:text-white' : 'font-bold text-indigo-700 dark:text-indigo-300'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-indigo-800 dark:text-indigo-200 font-black' : 'text-indigo-600 dark:text-indigo-400 font-bold'}`}>({toPct(activePlan.actual.quarter)})</div>
                  </td>
                  <td className="p-4 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        value={activePlan.actual.efy}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => setActivePlan({
                          ...activePlan,
                          actual: { ...activePlan.actual, efy: parseFloat(e.target.value) || 0 }
                        })}
                        className={`w-22 text-center px-2 py-1 border-2 rounded-lg font-black text-sm shadow-xs ${
                          isActiveMonthLocked
                            ? 'locked-bold-field bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-white dark:bg-slate-800 border-indigo-400 dark:border-indigo-600 text-indigo-700 dark:text-indigo-300'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-indigo-950 dark:text-white' : 'font-bold text-indigo-700 dark:text-indigo-300'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 ${isActiveMonthLocked ? 'text-indigo-800 dark:text-indigo-200 font-black' : 'text-indigo-600 dark:text-indigo-400 font-bold'}`}>({toPct(activePlan.actual.efy)})</div>
                  </td>
                  <td className="p-4 text-center bg-indigo-50/50 dark:bg-indigo-950/30">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="number"
                        step="0.01"
                        max={totalLength}
                        value={activePlan.actual.todate}
                        disabled={isActiveMonthLocked}
                        onChange={(e) => {
                          manualTodateOverrideRef.current.actual = true;
                          setActivePlan({
                            ...activePlan,
                            actual: { ...activePlan.actual, todate: clampTodate(parseFloat(e.target.value) || 0) }
                          });
                        }}
                        className={`w-22 text-center px-2 py-1 text-white border-2 rounded-lg font-black text-sm shadow-xs ${
                          isActiveMonthLocked
                            ? 'locked-bold-field-accent bg-indigo-700 border-indigo-800 cursor-not-allowed opacity-100'
                            : 'bg-indigo-600 border-indigo-700'
                        }`}
                      />
                      <span className={`text-[11px] ${isActiveMonthLocked ? 'font-black text-indigo-950 dark:text-white' : 'font-black text-indigo-800 dark:text-indigo-200'}`}>Km</span>
                    </div>
                    <div className={`text-[10px] mt-1 font-black ${isActiveMonthLocked ? 'text-indigo-800 dark:text-indigo-200' : 'text-indigo-600 dark:text-indigo-400'}`}>
                      ({toPct(activePlan.actual.todate)} of {totalLength} Km)
                      {activePlan.actual.todate >= totalLength ? ' · Max Reached' : ''}
                    </div>
                    {prevMonthTodates.actual !== null && (
                      <div className={`text-[9px] mt-0.5 ${isActiveMonthLocked ? 'text-indigo-800 dark:text-indigo-200 font-bold' : 'text-indigo-500/80 dark:text-indigo-300/80 font-medium'}`}>
                        {prevMonthTodates.prevItem
                          ? `Prev (${prevMonthTodates.prevItem.monthLabel}: ${prevMonthTodates.actual.toFixed(2)} Km) + ${activePlan.actual.month.toFixed(2)} Km`
                          : `Prev (${prevMonthTodates.actual.toFixed(2)} Km) + ${activePlan.actual.month.toFixed(2)} Km`}
                        {prevMonthTodates.actual + activePlan.actual.month > totalLength ? ` → ≤ ${totalLength} Km` : ''}
                      </div>
                    )}
                  </td>
                </tr>
              )}

              {/* % of Actual Cumulative vs Project Length (Linked with Monthly Cumulative Actual %) */}
              <tr className={`bg-blue-50/70 dark:bg-blue-950/30 text-xs ${isActiveMonthLocked ? 'font-black' : 'font-bold'} border-t border-slate-200 dark:border-slate-800`}>
                <td className="p-3.5 pl-6 font-black text-blue-800 dark:text-blue-200">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0"></span>
                    <span>% of Actual Cumulative vs Project Length</span>
                  </div>
                  <div className={`ml-4.5 mt-1 text-[10px] flex flex-wrap items-center gap-1.5 ${isActiveMonthLocked ? 'font-black text-indigo-800 dark:text-indigo-200' : 'font-semibold text-indigo-700 dark:text-indigo-300'}`}>
                    <Link2 className="w-2.5 h-2.5 shrink-0" />
                    <span>
                      Linked to Monthly Cumulative ({matchedMonthly.key || linkedEfy.slot.gregorianMonthLabel}) Actual %
                      {matchedMonthly.actualPct !== null
                        ? Math.abs(matchedMonthly.actualPct - Math.min(100, lengthLinkPct)) <= 0.05
                          ? ` · In Sync (${matchedMonthly.actualPct.toFixed(2)}%)`
                          : ` · Monthly: ${matchedMonthly.actualPct.toFixed(2)}%`
                        : ' · Not recorded yet'}
                    </span>
                  </div>
                </td>
                <td className="p-3.5 text-center">
                  <span className="text-sm font-black text-blue-700 dark:text-blue-300">
                    {ratioVsLength.month.toFixed(2)}%
                  </span>
                </td>
                <td className="p-3.5 text-center">
                  <span className="text-sm font-black text-blue-700 dark:text-blue-300">
                    {ratioVsLength.quarter.toFixed(2)}%
                  </span>
                </td>
                <td className="p-3.5 text-center">
                  <span className="text-sm font-black text-blue-700 dark:text-blue-300">
                    {ratioVsLength.efy.toFixed(2)}%
                  </span>
                </td>
                <td className="p-3.5 text-center bg-blue-100/60 dark:bg-blue-900/40">
                  <span className="text-sm font-black text-blue-900 dark:text-blue-100">
                    {ratioVsLength.todate.toFixed(2)}%
                  </span>
                  <div className={`text-[10px] mt-0.5 ${isActiveMonthLocked ? 'font-black text-indigo-900 dark:text-indigo-200' : 'font-bold text-indigo-700 dark:text-indigo-300'}`}>
                    Monthly Cumulative: {matchedMonthly.actualPct !== null ? `${matchedMonthly.actualPct.toFixed(2)}%` : '—'}
                  </div>
                </td>
              </tr>

              {/* % of Actual Divided by ERA Plan */}
              <tr className={`bg-emerald-50/60 dark:bg-emerald-950/30 text-xs ${isActiveMonthLocked ? 'font-black' : 'font-bold'} border-t border-slate-200 dark:border-slate-800`}>
                <td className="p-3.5 pl-6 font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                  % of Actual Divided by ERA Plan
                </td>
                <td className="p-3.5 text-center">
                  <span className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                    {activePlan.era.month > 0 ? `${((activePlan.actual.month / activePlan.era.month) * 100).toFixed(2)}%` : '0.00%'}
                  </span>
                </td>
                <td className="p-3.5 text-center">
                  <span className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                    {activePlan.era.quarter > 0 ? `${((activePlan.actual.quarter / activePlan.era.quarter) * 100).toFixed(2)}%` : '0.00%'}
                  </span>
                </td>
                <td className="p-3.5 text-center">
                  <span className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                    {activePlan.era.efy > 0 ? `${((activePlan.actual.efy / activePlan.era.efy) * 100).toFixed(2)}%` : '0.00%'}
                  </span>
                </td>
                <td className="p-3.5 text-center bg-emerald-100/50 dark:bg-emerald-900/40">
                  <span className="text-sm font-black text-emerald-800 dark:text-emerald-200">
                    {activePlan.era.todate > 0 ? `${((activePlan.actual.todate / activePlan.era.todate) * 100).toFixed(2)}%` : '0.00%'}
                  </span>
                </td>
              </tr>

              {/* Health Status vs ERA Plan (<50% Critical, 50-60 Lagging, 60-80 Needs Improvement, 80-99 Good, >=100 On Track) */}
              <tr className="bg-slate-50 dark:bg-slate-900 text-xs font-bold border-t border-slate-200 dark:border-slate-800">
                <td className="p-3.5 pl-6 font-black text-slate-850 dark:text-slate-100 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
                  Health Status (vs ERA Plan)
                </td>
                <td className="p-3.5 text-center">
                  {(() => {
                    const ratio = activePlan.era.month > 0 ? (activePlan.actual.month / activePlan.era.month) * 100 : 0;
                    const h = getProgressHealth(ratio);
                    return <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase inline-block ${h.badgeClass}`}>{h.label}</span>;
                  })()}
                </td>
                <td className="p-3.5 text-center">
                  {(() => {
                    const ratio = activePlan.era.quarter > 0 ? (activePlan.actual.quarter / activePlan.era.quarter) * 100 : 0;
                    const h = getProgressHealth(ratio);
                    return <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase inline-block ${h.badgeClass}`}>{h.label}</span>;
                  })()}
                </td>
                <td className="p-3.5 text-center">
                  {(() => {
                    const ratio = activePlan.era.efy > 0 ? (activePlan.actual.efy / activePlan.era.efy) * 100 : 0;
                    const h = getProgressHealth(ratio);
                    return <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase inline-block ${h.badgeClass}`}>{h.label}</span>;
                  })()}
                </td>
                <td className="p-3.5 text-center bg-blue-50/30 dark:bg-blue-950/20">
                  {(() => {
                    const ratio = activePlan.era.todate > 0 ? (activePlan.actual.todate / activePlan.era.todate) * 100 : 0;
                    const h = getProgressHealth(ratio);
                    return <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase inline-block ${h.badgeClass}`}>{h.label}</span>;
                  })()}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. TWO PANELS: ARCHIVED RECORD (LEFT) & HISTORY LIST (RIGHT) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANEL: ARCHIVED / ELAPSED RECORD */}
        <section className="lg:col-span-4 bg-white dark:bg-slate-850 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              ARCHIVED / ELAPSED RECORD
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[10px] font-black uppercase">
              {monthLabel}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className={`p-3 rounded-xl border ${isActiveMonthLocked ? 'bg-slate-100 dark:bg-slate-900/80 border-slate-300 dark:border-slate-700' : 'bg-slate-50 dark:bg-slate-900/60 border-slate-100 dark:border-slate-800'}`}>
              <div className={`text-[10px] uppercase ${isActiveMonthLocked ? 'font-black text-slate-800 dark:text-slate-200' : 'font-bold text-slate-400'}`}>Selected Period</div>
              <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">{monthLabel}</div>
              <div className={`text-[11px] ${isActiveMonthLocked ? 'text-slate-800 dark:text-slate-200 font-bold' : 'text-slate-500 font-medium'}`}>{displayQuarterLabel} | {efyLabel}</div>
            </div>

            {/* Lock Status & Quick Action in Left Panel */}
            {activeRecordMatch && (
              isActiveMonthLocked ? (
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                  isMasterAdmin 
                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100' 
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-950 dark:text-rose-100'
                }`}>
                  <div className="flex items-center gap-2 text-xs font-black">
                    <Lock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>Validated & Locked</span>
                  </div>
                  {isMasterAdmin && (
                    <button
                      type="button"
                      onClick={(e) => handleToggleLockAndApproveRecord(activeRecordMatch, e)}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-black uppercase flex items-center gap-1 cursor-pointer transition shadow-2xs"
                      title="Master Admin: Revert lock for this record"
                    >
                      <Unlock className="w-3 h-3" />
                      <span>Revert Lock</span>
                    </button>
                  )}
                </div>
              ) : (
                isDirectorateAdmin && (
                  <button
                    type="button"
                    onClick={(e) => handleToggleLockAndApproveRecord(activeRecordMatch, e)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold uppercase tracking-wide flex items-center justify-center gap-2 border border-slate-300 dark:border-slate-700 cursor-pointer transition"
                    title="Directorate Admin: Approve and lock this month against edits & deletion"
                  >
                    <Lock className="w-3.5 h-3.5 text-blue-600" />
                    <span>Approve & Lock Record</span>
                  </button>
                )
              )
            )}

            <div className={`p-3 rounded-xl border space-y-2 ${isActiveMonthLocked ? 'bg-slate-100 dark:bg-slate-900/70 border-slate-300 dark:border-slate-700' : 'bg-slate-50 dark:bg-slate-900/40 border-slate-100 dark:border-slate-800'}`}>
              <div className="flex items-center justify-between text-[11px]">
                <span className={isActiveMonthLocked ? 'text-slate-800 dark:text-slate-200 font-bold' : 'text-slate-500 font-medium'}>Contractor Plan:</span>
                <span className={isActiveMonthLocked ? 'font-black text-slate-950 dark:text-white' : 'font-bold text-slate-800 dark:text-slate-200'}>
                  {activePlan.contractor.month.toFixed(2)} Km ({toPct(activePlan.contractor.month)})
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className={isActiveMonthLocked ? 'text-slate-800 dark:text-slate-200 font-bold' : 'text-slate-500 font-medium'}>ERA Approved Plan:</span>
                <span className={isActiveMonthLocked ? 'font-black text-slate-950 dark:text-white' : 'font-bold text-slate-800 dark:text-slate-200'}>
                  {activePlan.era.month.toFixed(2)} Km ({toPct(activePlan.era.month)})
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200 dark:border-slate-800">
                <span className={`text-indigo-700 dark:text-indigo-300 ${isActiveMonthLocked ? 'font-black' : 'font-bold'}`}>Actual Road Completed:</span>
                <span className="font-black text-indigo-800 dark:text-indigo-200">
                  {activePlan.actual.month.toFixed(2)} Km ({toPct(activePlan.actual.month)})
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200 dark:border-slate-800">
                <span className={`text-blue-700 dark:text-blue-300 ${isActiveMonthLocked ? 'font-black' : 'font-bold'}`}>% Actual / Project Length:</span>
                <span className="font-black text-blue-800 dark:text-blue-200">
                  {lengthLinkPct.toFixed(2)}%
                </span>
              </div>
            </div>

            <div className="p-3 bg-indigo-50/50 dark:bg-indigo-950/20 rounded-xl border border-indigo-100 dark:border-indigo-900/40 flex items-center justify-between">
              <div>
                <div className={`text-[10px] text-indigo-700 dark:text-indigo-300 uppercase ${isActiveMonthLocked ? 'font-black' : 'font-bold'}`}>Cumulative Actual</div>
                <div className="text-base font-black text-indigo-900 dark:text-indigo-100">
                  {activePlan.actual.todate.toFixed(2)} Km
                </div>
              </div>
              <div className="text-right">
                <div className={`text-[10px] text-indigo-700 dark:text-indigo-300 uppercase ${isActiveMonthLocked ? 'font-black' : 'font-bold'}`}>Physical Progress</div>
                <div className="text-base font-black text-emerald-600 dark:text-emerald-400">
                  {toPct(activePlan.actual.todate)}
                </div>
              </div>
            </div>
          </div>

          <button
            onClick={handleSaveActiveToSnapshot}
            disabled={isActiveMonthLocked}
            className={`w-full py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition ${
              isActiveMonthLocked
                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-100 cursor-not-allowed border border-rose-300 dark:border-rose-700'
                : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white cursor-pointer'
            }`}
            title={isActiveMonthLocked ? 'Locked by Directorate Admin - Only Master Admin can modify or revert' : undefined}
          >
            {isActiveMonthLocked ? <Lock className="w-4 h-4 text-rose-700 dark:text-rose-300" /> : <Save className="w-4 h-4" />}
            <span>{isActiveMonthLocked ? `Locked Against Modification (${monthLabel})` : `Save & Update to ${monthLabel}`}</span>
          </button>
        </section>

        {/* RIGHT PANEL: ELAPSED MONTHS & EFY HISTORY LIST */}
        <section className="lg:col-span-8 bg-white dark:bg-slate-850 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-600" />
                  ELAPSED MONTHS & EFY HISTORY LIST
                </h3>
                <span className="text-[10px] font-black text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 rounded-full border border-blue-200 dark:border-blue-800">
                  {filteredHistoryList.length} Recorded
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Archived milestone snapshots recorded for this project (latest month always on top). Click on any card to view details or edit.
              </p>
            </div>

            {/* Controls Bar: Search, Vertical Scroll Toggle, Layout, and Record Button */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Search Filter */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={historySearchQuery}
                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                  placeholder="Filter period..."
                  className="pl-8 pr-2.5 py-1 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 w-32 focus:w-40 transition-all font-medium"
                />
                {historySearchQuery && (
                  <button
                    onClick={() => setHistorySearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Vertical Scrolling Toggle Option */}
              <button
                type="button"
                onClick={() => setIsVerticalScroll(!isVerticalScroll)}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border shadow-2xs ${
                  isVerticalScroll
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-800 font-black'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                }`}
                title="Toggle vertical scrolling view on or off"
              >
                <ChevronsUpDown className="w-3.5 h-3.5" />
                <span>Vertical Scroll: {isVerticalScroll ? 'ON' : 'OFF'}</span>
              </button>

              {/* Layout Switch (Grid / Compact List) */}
              <div className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setHistoryLayout('grid')}
                  className={`p-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    historyLayout === 'grid'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-400 hover:text-slate-600'
                  }`}
                  title="Grid View (Columns)"
                >
                  <Grid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryLayout('list')}
                  className={`p-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    historyLayout === 'list'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-400 hover:text-slate-600'
                  }`}
                  title="Compact List View"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Add Previous Data Button (Lower than current progress) */}
              <button
                type="button"
                onClick={handleOpenAddPreviousModal}
                className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wide flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                title="Add historical baseline data lower than current project progress"
              >
                <History className="w-3.5 h-3.5" />
                <span>Add Previous Data</span>
              </button>

              {/* Record Snapshot Button */}
              <button
                type="button"
                onClick={() => {
                  const targetKey = getCanonicalProgressPlanMonthKey(monthLabel, efyLabel);
                  const existingMatch = historyList.find(
                    h => getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === targetKey
                  );
                  if (existingMatch?.isLocked) {
                    alert(`Locked Record: "${existingMatch.monthLabel}" already has a locked monthly record. Only one record per month is allowed, and Master Admin must unlock it first to modify.`);
                    return;
                  }
                  const snapshotId = existingMatch?.id || `hist_${monthLabel.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
                  const cTodate = prevMonthTodates.contractor !== null && !manualTodateOverrideRef.current.contractor
                    ? clampTodate(prevMonthTodates.contractor + activePlan.contractor.month)
                    : clampTodate(activePlan.contractor.todate);
                  const eTodate = prevMonthTodates.era !== null && !manualTodateOverrideRef.current.era
                    ? clampTodate(prevMonthTodates.era + activePlan.era.month)
                    : clampTodate(activePlan.era.todate);
                  const aTodate = prevMonthTodates.actual !== null && !manualTodateOverrideRef.current.actual
                    ? clampTodate(prevMonthTodates.actual + activePlan.actual.month)
                    : clampTodate(activePlan.actual.todate);
                  const newItem: ProgressPlanHistoryItem = {
                    id: snapshotId,
                    monthLabel: monthLabel,
                    quarterLabel: displayQuarterLabel,
                    efyLabel: efyLabel,
                    contractorMonth: activePlan.contractor.month,
                    contractorQuarter: activePlan.contractor.quarter,
                    contractorEfy: activePlan.contractor.efy,
                    contractorTodate: cTodate,
                    eraMonth: activePlan.era.month,
                    eraQuarter: activePlan.era.quarter,
                    eraEfy: activePlan.era.efy,
                    eraTodate: eTodate,
                    actualMonth: activePlan.actual.month,
                    actualQuarter: activePlan.actual.quarter,
                    actualEfy: activePlan.actual.efy,
                    actualTodate: aTodate,
                    physicalProgress: totalLength > 0 ? Number(((aTodate / totalLength) * 100).toFixed(2)) : 0
                  };
                  setEditingItem(newItem);
                  setModalMode('edit');
                  setIsModalOpen(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wide flex items-center gap-1.5 transition cursor-pointer"
                title="Capture or update single milestone snapshot for the selected month"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record</span>
              </button>

              {/* Clear History Buttons (Directorate admin, Master admin, and CPM admin only) */}
              {canDeleteHistory && (
                <>
                  {historyList.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearThisProjectHistory}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border border-rose-200 dark:border-rose-900/50"
                      title="Authorized Admin: Delete all elapsed history records for this project"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                      <span>Clear Project History</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleClearAllProjectsHistory}
                    className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black uppercase tracking-wide transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                    title="Authorized Admin: Delete all elapsed months & EFY history records across all projects"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete All Projects Records</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Cards Container with Vertical Scrolling Option */}
          <div className={`${
            isVerticalScroll 
              ? 'max-h-[520px] overflow-y-auto pr-2 overscroll-contain space-y-3' 
              : 'space-y-3'
          }`}>
            {filteredHistoryList.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto shadow-xs">
                  <History className="w-6 h-6" />
                </div>
                {historySearchQuery ? (
                  <>
                    <p className="text-xs text-slate-500 font-bold">No milestone snapshots match your search filter.</p>
                    <button
                      onClick={() => setHistorySearchQuery('')}
                      className="mt-2 text-xs text-blue-600 font-bold hover:underline cursor-pointer"
                    >
                      Clear filter
                    </button>
                  </>
                ) : (
                  <>
                    <div>
                      <p className="text-xs text-slate-800 dark:text-slate-200 font-black uppercase tracking-tight">
                        No elapsed months & EFY history records exist
                      </p>
                      <p className="text-[11px] text-slate-400 max-w-md mx-auto mt-1">
                        You can add previous historical milestones (with values lower than current progress) to build chronological S-curves and audit comparisons.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={handleOpenAddPreviousModal}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wide flex items-center gap-2 transition cursor-pointer shadow-xs"
                      >
                        <History className="w-4 h-4" />
                        <span>Add Previous Data (Lower Than Current)</span>
                      </button>
                      <button
                        type="button"
                        disabled={isActiveMonthLocked}
                        onClick={handleSaveActiveToSnapshot}
                        className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide flex items-center gap-2 transition ${
                          isActiveMonthLocked
                            ? 'bg-slate-300 dark:bg-slate-700 text-slate-500 cursor-not-allowed'
                            : 'bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white cursor-pointer'
                        }`}
                      >
                        <Save className="w-4 h-4" />
                        <span>Save Current Active Period ({monthLabel})</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : historyLayout === 'grid' ? (
              /* Grid Layout */
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredHistoryList.map((item) => {
                  const isActive = item.id === selectedArchivedKey;
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        manualTodateOverrideRef.current = { contractor: false, era: false, actual: false };
                        setSelectedArchivedKey(item.id);
                        setMonthLabel(item.monthLabel);
                        setQuarterLabel(canonicalizeMilestoneQuarter(item.quarterLabel, item.monthLabel, item.efyLabel));
                        if (item.efyLabel) setEfyLabel(item.efyLabel);
                        const itemPrevTodates = item.isLocked
                          ? null
                          : resolvePreviousMonthTodate(historyList, item.monthLabel, item.efyLabel, {
                              excludeId: item.id,
                              maxLengthKm: totalLength,
                              efyPlans: autoSyncEfy ? project.efyPlans : undefined
                            });
                        setActivePlan({
                          contractor: {
                            month: item.contractorMonth,
                            quarter: item.contractorQuarter || 0,
                            efy: item.contractorEfy,
                            todate: itemPrevTodates && itemPrevTodates.contractor !== null
                              ? clampTodate(itemPrevTodates.contractor + item.contractorMonth)
                              : clampTodate(item.contractorTodate || 0)
                          },
                          era: {
                            month: item.eraMonth,
                            quarter: item.eraQuarter || 0,
                            efy: item.eraEfy,
                            todate: itemPrevTodates && itemPrevTodates.era !== null
                              ? clampTodate(itemPrevTodates.era + item.eraMonth)
                              : clampTodate(item.eraTodate || 0)
                          },
                          actual: {
                            month: item.actualMonth,
                            quarter: item.actualQuarter || 0,
                            efy: item.actualEfy,
                            todate: itemPrevTodates && itemPrevTodates.actual !== null
                              ? clampTodate(itemPrevTodates.actual + item.actualMonth)
                              : clampTodate(item.actualTodate || 0)
                          }
                        });
                      }}
                      className={`p-4 rounded-xl border transition cursor-pointer relative flex flex-col justify-between ${
                        isActive
                          ? 'border-blue-600 bg-blue-50/30 dark:bg-blue-950/20 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-black text-slate-900 dark:text-white">
                              {item.monthLabel}
                            </span>
                            {item.isLocked ? (
                              <span 
                                className="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 text-[9px] font-black uppercase tracking-wide flex items-center gap-1 border border-rose-200 dark:border-rose-900/50"
                                title={item.approvedBy ? `Validated & Locked by ${item.approvedBy} on ${item.approvedAt ? new Date(item.approvedAt).toLocaleDateString() : 'record'}` : 'Validated & Locked by Directorate Admin'}
                              >
                                <Lock className="w-2.5 h-2.5 text-rose-600" />
                                <span>Locked</span>
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800/80">
                                Open
                              </span>
                            )}
                          </div>
                          {isActive && (
                            <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[9px] font-black uppercase tracking-wider shrink-0">
                              Active View
                            </span>
                          )}
                        </div>
                        <div className={`text-[10px] mt-0.5 truncate ${item.isLocked ? 'text-slate-700 dark:text-slate-200 font-bold' : 'text-slate-400 font-medium'}`}>
                          {canonicalizeMilestoneQuarter(item.quarterLabel, item.monthLabel, item.efyLabel)} | {item.efyLabel}
                        </div>

                        <div className="mt-3 space-y-1 text-[11px]">
                          <div className={`flex justify-between ${item.isLocked ? 'text-slate-800 dark:text-slate-100 font-bold' : 'text-slate-600 dark:text-slate-400'}`}>
                            <span>Contractor:</span>
                            <span className={item.isLocked ? 'font-black text-slate-950 dark:text-white' : 'font-bold text-slate-800 dark:text-slate-200'}>
                              {item.contractorMonth.toFixed(2)} Km (Tot: {(item.contractorTodate || 0).toFixed(1)})
                            </span>
                          </div>
                          <div className={`flex justify-between ${item.isLocked ? 'text-slate-800 dark:text-slate-100 font-bold' : 'text-slate-600 dark:text-slate-400'}`}>
                            <span>ERA:</span>
                            <span className={item.isLocked ? 'font-black text-slate-950 dark:text-white' : 'font-bold text-slate-800 dark:text-slate-200'}>
                              {item.eraMonth.toFixed(2)} Km (Tot: {(item.eraTodate || 0).toFixed(1)})
                            </span>
                          </div>
                          <div className={`flex justify-between ${item.isLocked ? 'text-indigo-800 dark:text-indigo-200 font-black' : 'text-indigo-600 dark:text-indigo-400 font-bold'}`}>
                            <span>Actual:</span>
                            <span className="font-black">
                              {item.actualMonth.toFixed(2)} Km (Tot: {(item.actualTodate || 0).toFixed(1)})
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                        <span className={`text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md ${item.isLocked ? 'font-black' : 'font-bold'}`}>
                          {item.physicalProgress !== undefined ? `${item.physicalProgress.toFixed(2)}%` : toPct(item.actualTodate || 0)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {/* Lock / Unlock (Revert) Action Button */}
                          {item.isLocked ? (
                            isMasterAdmin ? (
                              <button
                                type="button"
                                onClick={(e) => handleToggleLockAndApproveRecord(item, e)}
                                className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 transition cursor-pointer"
                                title="Master Admin: Revert and unlock this monthly record"
                              >
                                <Unlock className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  alert(`Unauthorized: Monthly record for "${item.monthLabel}" has been validated and locked by Directorate Admin. Only Master Admin is authorized to revert changes.`);
                                }}
                                className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 cursor-not-allowed opacity-100 font-bold"
                                title="Validated & Locked by Directorate Admin. Only Master Admin can revert changes."
                              >
                                <Lock className="w-3.5 h-3.5" />
                              </button>
                            )
                          ) : (
                            isDirectorateAdmin && (
                              <button
                                type="button"
                                onClick={(e) => handleToggleLockAndApproveRecord(item, e)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 dark:bg-slate-800 dark:hover:bg-emerald-950/40 text-slate-600 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300 transition cursor-pointer"
                                title="Directorate Admin: Approve and lock this monthly record against edits & deletion"
                              >
                                <Lock className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}

                          <button
                            type="button"
                            onClick={(e) => handleOpenEditModal(item, e)}
                            disabled={item.isLocked}
                            className={`p-1.5 rounded-lg transition ${
                              item.isLocked
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed'
                                : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer'
                            }`}
                            title={item.isLocked ? 'Locked by Directorate Admin (Master Admin must unlock first)' : 'Edit archived record'}
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>

                          {canDeleteHistory && (
                            <button
                              type="button"
                              onClick={(e) => handleDeleteSnapshot(item.id, e)}
                              disabled={item.isLocked}
                              className={`p-1.5 rounded-lg transition ${
                                item.isLocked
                                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed'
                                  : 'bg-slate-100 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-950/40 text-slate-500 hover:text-rose-600 cursor-pointer'
                              }`}
                              title={item.isLocked ? 'Locked by Directorate Admin (Master Admin must unlock first)' : 'Delete snapshot (Directorate admin, Master admin, and CPM admin only)'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Compact List Layout */
              <div className="space-y-2">
                {filteredHistoryList.map((item) => {
                  const isActive = item.id === selectedArchivedKey;
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        manualTodateOverrideRef.current = { contractor: false, era: false, actual: false };
                        setSelectedArchivedKey(item.id);
                        setMonthLabel(item.monthLabel);
                        setQuarterLabel(canonicalizeMilestoneQuarter(item.quarterLabel, item.monthLabel, item.efyLabel));
                        if (item.efyLabel) setEfyLabel(item.efyLabel);
                        const itemPrevTodates = item.isLocked
                          ? null
                          : resolvePreviousMonthTodate(historyList, item.monthLabel, item.efyLabel, {
                              excludeId: item.id,
                              maxLengthKm: totalLength,
                              efyPlans: autoSyncEfy ? project.efyPlans : undefined
                            });
                        setActivePlan({
                          contractor: {
                            month: item.contractorMonth,
                            quarter: item.contractorQuarter || 0,
                            efy: item.contractorEfy,
                            todate: itemPrevTodates && itemPrevTodates.contractor !== null
                              ? clampTodate(itemPrevTodates.contractor + item.contractorMonth)
                              : clampTodate(item.contractorTodate || 0)
                          },
                          era: {
                            month: item.eraMonth,
                            quarter: item.eraQuarter || 0,
                            efy: item.eraEfy,
                            todate: itemPrevTodates && itemPrevTodates.era !== null
                              ? clampTodate(itemPrevTodates.era + item.eraMonth)
                              : clampTodate(item.eraTodate || 0)
                          },
                          actual: {
                            month: item.actualMonth,
                            quarter: item.actualQuarter || 0,
                            efy: item.actualEfy,
                            todate: itemPrevTodates && itemPrevTodates.actual !== null
                              ? clampTodate(itemPrevTodates.actual + item.actualMonth)
                              : clampTodate(item.actualTodate || 0)
                          }
                        });
                      }}
                      className={`p-3 rounded-xl border transition cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        isActive
                          ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="min-w-28">
                          <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{item.monthLabel}</span>
                            {item.isLocked ? (
                              <span 
                                className="px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 text-[9px] font-black uppercase flex items-center gap-0.5 border border-rose-200 dark:border-rose-900/50"
                                title="Validated & Locked by Directorate Admin"
                              >
                                <Lock className="w-2.5 h-2.5 text-rose-600" />
                                <span>Locked</span>
                              </span>
                            ) : (
                              <span className="px-1 py-0.2 rounded text-[9px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800/80">
                                Open
                              </span>
                            )}
                            {isActive && (
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>
                            )}
                          </div>
                          <div className={`text-[10px] ${item.isLocked ? 'text-slate-800 dark:text-slate-100 font-bold' : 'text-slate-400 font-medium'}`}>
                            {item.efyLabel}
                          </div>
                        </div>

                        <div className={`hidden sm:block text-[11px] max-w-52 truncate ${item.isLocked ? 'text-slate-800 dark:text-slate-100 font-bold' : 'text-slate-500'}`}>
                          {canonicalizeMilestoneQuarter(item.quarterLabel, item.monthLabel, item.efyLabel)}
                        </div>
                      </div>

                      {/* Numbers Strip */}
                      <div className={`flex items-center gap-4 text-xs ${item.isLocked ? 'font-bold' : 'font-medium'}`}>
                        <div>
                          <span className={`text-[9px] uppercase block ${item.isLocked ? 'text-slate-700 dark:text-slate-200 font-black' : 'text-slate-400 font-bold'}`}>Contractor</span>
                          <span className={item.isLocked ? 'font-black text-slate-950 dark:text-white' : 'font-bold text-slate-800 dark:text-slate-200'}>{item.contractorMonth.toFixed(2)} Km</span>
                        </div>
                        <div>
                          <span className={`text-[9px] uppercase block ${item.isLocked ? 'text-slate-700 dark:text-slate-200 font-black' : 'text-slate-400 font-bold'}`}>ERA</span>
                          <span className={item.isLocked ? 'font-black text-slate-950 dark:text-white' : 'font-bold text-slate-800 dark:text-slate-200'}>{item.eraMonth.toFixed(2)} Km</span>
                        </div>
                        <div>
                          <span className={`text-[9px] uppercase block ${item.isLocked ? 'text-indigo-700 dark:text-indigo-300 font-black' : 'text-indigo-500 font-bold'}`}>Actual</span>
                          <span className="font-black text-indigo-800 dark:text-indigo-200">{item.actualMonth.toFixed(2)} Km</span>
                        </div>
                        <div>
                          <span className={`text-[9px] uppercase block ${item.isLocked ? 'text-emerald-700 dark:text-emerald-300 font-black' : 'text-emerald-500 font-bold'}`}>Progress</span>
                          <span className="font-black text-emerald-700 dark:text-emerald-300">
                            {item.physicalProgress !== undefined ? `${item.physicalProgress.toFixed(2)}%` : toPct(item.actualTodate || 0)}
                          </span>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1.5 shrink-0 self-end md:self-auto">
                        {/* Lock / Revert Action */}
                        {item.isLocked ? (
                          isMasterAdmin ? (
                            <button
                              type="button"
                              onClick={(e) => handleToggleLockAndApproveRecord(item, e)}
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 transition cursor-pointer"
                              title="Master Admin: Revert and unlock this monthly record"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                alert(`Unauthorized: Monthly record for "${item.monthLabel}" has been validated and locked by Directorate Admin. Only Master Admin is authorized to revert changes.`);
                              }}
                              className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 cursor-not-allowed opacity-100 font-bold"
                              title="Validated & Locked by Directorate Admin. Only Master Admin can revert changes."
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </button>
                          )
                        ) : (
                          isDirectorateAdmin && (
                            <button
                              type="button"
                              onClick={(e) => handleToggleLockAndApproveRecord(item, e)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 dark:bg-slate-800 dark:hover:bg-emerald-950/40 text-slate-600 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300 transition cursor-pointer"
                              title="Directorate Admin: Approve and lock this monthly record against edits & deletion"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}

                        <button
                          type="button"
                          onClick={(e) => handleOpenEditModal(item, e)}
                          disabled={item.isLocked}
                          className={`p-1.5 rounded-lg transition ${
                            item.isLocked
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed'
                              : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer'
                          }`}
                          title={item.isLocked ? 'Locked by Directorate Admin (Master Admin must unlock first)' : 'Edit archived record'}
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>

                        {canDeleteHistory && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteSnapshot(item.id, e)}
                            disabled={item.isLocked}
                            className={`p-1.5 rounded-lg transition ${
                              item.isLocked
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed'
                                : 'bg-slate-100 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-950/40 text-slate-500 hover:text-rose-600 cursor-pointer'
                            }`}
                            title={item.isLocked ? 'Locked by Directorate Admin (Master Admin must unlock first)' : 'Delete snapshot (Directorate admin, Master admin, and CPM admin only)'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Vertical Scrolling Indicator */}
            {isVerticalScroll && filteredHistoryList.length > 3 && (
              <div className="pt-2 text-center text-[10px] font-bold text-slate-400 flex items-center justify-center gap-1.5">
                <ChevronsUpDown className="w-3 h-3 text-blue-500 animate-bounce" />
                <span>Showing all {filteredHistoryList.length} milestones • Scroll vertically to explore complete archive</span>
              </div>
            )}
          </div>
        </section>
      </div>


      {/* 4. MODAL: ADD PREVIOUS / EDIT ARCHIVED MILESTONE RECORD */}
      {isModalOpen && editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in overflow-y-auto">
          <div className="bg-white dark:bg-slate-850 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-3xl w-full p-6 space-y-5 animate-in zoom-in-95 my-6">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  modalMode === 'add_previous' 
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' 
                    : 'bg-emerald-600 text-white shadow-md shadow-emerald-500/20'
                }`}>
                  {modalMode === 'add_previous' ? <History className="w-5 h-5" /> : <Edit className="w-5 h-5" />}
                </div>
                <div>
                  <div className={`text-[10px] font-black uppercase tracking-wider ${
                    modalMode === 'add_previous' ? 'text-blue-600 dark:text-blue-400' : 'text-emerald-600 dark:text-emerald-400'
                  }`}>
                    {modalMode === 'add_previous' ? 'Previous Milestone Data Entry' : 'Archived Milestone Record'}
                  </div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
                    {modalMode === 'add_previous' ? 'Add Previous Milestone (Historical Data)' : `Edit Snapshot: ${editingItem.monthLabel}`}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {modalMode === 'add_previous' 
                      ? `Add earlier historical progress data lower than the current project progress (${activePlan.actual.todate.toFixed(2)} Km / ${toPct(activePlan.actual.todate)}).`
                      : 'Update recorded values for this snapshot period. All plans and actuals can be adjusted for this month.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Locked Milestone Notification Banner */}
            {editingItem.isLocked && (
              <div className="p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 text-rose-950 dark:text-rose-100">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl shrink-0 bg-rose-200 dark:bg-rose-800 text-rose-900 dark:text-rose-100">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider flex items-center gap-2 flex-wrap">
                      <span>Monthly Record Approved &amp; Locked</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-600 text-white font-black">
                        Directorate Admin Lock
                      </span>
                    </div>
                    <div className="text-[11px] font-bold text-rose-950 dark:text-rose-100 opacity-100 mt-0.5">
                      {isMasterAdmin 
                        ? 'This record is locked (Read-Only). Click Unlock Record to reopen this month for editing.' 
                        : 'This milestone record has been approved and locked by Directorate Admin. Master Admin must unlock it before edits are permitted.'}
                      {editingItem.approvedAt && (
                        <span className="ml-1 font-black text-rose-900 dark:text-rose-200 opacity-100">
                          (Locked on {new Date(editingItem.approvedAt).toLocaleDateString()}{editingItem.approvedBy ? ` by ${editingItem.approvedBy}` : ''})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {isMasterAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!window.confirm(`Unlock monthly record for "${editingItem.monthLabel}"?`)) return;
                      const nowIso = new Date().toISOString();
                      const actorName = currentUser?.fullName || currentUser?.name || currentUser?.username || 'Master Admin';
                      const unlockedDraft: ProgressPlanHistoryItem = {
                        ...editingItem,
                        isLocked: false,
                        approvedByDirectorate: false,
                        approvedAt: undefined,
                        approvedBy: undefined,
                        lockedAt: undefined,
                        lockedBy: undefined,
                        unlockedAt: nowIso,
                        unlockedBy: actorName
                      };
                      const existing = project.progressPlanHistory && project.progressPlanHistory.length > 0 ? project.progressPlanHistory : historyList;
                      const updatedHistory = existing.map(h => h.id === editingItem.id ? unlockedDraft : h);
                      const sortedHistory = sortProgressPlanHistoryDescending(updatedHistory);
                      try {
                        localStorage.setItem(`era_hist_backup_${project.id}`, JSON.stringify(sortedHistory));
                      } catch {}
                      onUpdateProject({ progressPlanHistory: sortedHistory }, `Unlocked monthly status report for ${editingItem.monthLabel} (${actorName})`);
                      setEditingItem(unlockedDraft);
                      setSaveSuccessMsg(`Monthly record for "${editingItem.monthLabel}" unlocked by Master Admin.`);
                      setTimeout(() => setSaveSuccessMsg(null), 3000);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black uppercase tracking-wide flex items-center gap-1.5 shrink-0 transition cursor-pointer shadow-xs"
                    title="Master Admin: Unlock this record to enable editing"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Unlock Record</span>
                  </button>
                )}
              </div>
            )}

            {/* Current Project Progress Benchmark Banner */}
            <div className="p-3.5 bg-gradient-to-r from-blue-50/90 to-indigo-50/90 dark:from-blue-950/40 dark:to-indigo-950/40 rounded-2xl border border-blue-200 dark:border-blue-900/50 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-blue-900 dark:text-blue-200">
                  <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Current Project Active Progress Benchmark:</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 bg-blue-600 text-white rounded-md text-[10px] font-black uppercase">
                    Active: {monthLabel}
                  </span>
                  <button
                    type="button"
                    disabled={editingItem.isLocked}
                    onClick={() => {
                      const decrActual = Math.max(0, Number((activePlan.actual.todate - 1.0).toFixed(2)));
                      const decrContr = Math.max(0, Number((activePlan.contractor.todate - 1.5).toFixed(2)));
                      const decrEra = Math.max(0, Number((activePlan.era.todate - 1.2).toFixed(2)));
                      setEditingItem({
                        ...editingItem,
                        actualTodate: decrActual,
                        contractorTodate: decrContr,
                        eraTodate: decrEra,
                        physicalProgress: Number(((decrActual / totalLength) * 100).toFixed(2))
                      });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-[10px] font-black uppercase tracking-wide transition cursor-pointer flex items-center gap-1 shadow-xs"
                    title="Set safe previous values lower by 1.0 Km"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Auto-Lower (-1.0 Km)</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="bg-white/80 dark:bg-slate-900/80 p-2.5 rounded-xl border border-blue-100 dark:border-blue-900/40">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Actual Completed (Current)</div>
                  <div className="text-sm font-black text-indigo-700 dark:text-indigo-300">
                    {activePlan.actual.todate.toFixed(2)} Km
                  </div>
                  <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                    {toPct(activePlan.actual.todate)} Physical
                  </div>
                </div>

                <div className="bg-white/80 dark:bg-slate-900/80 p-2.5 rounded-xl border border-red-200 dark:border-red-900/40">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Contractor Plan (Current)</div>
                  <div className="text-sm font-black text-red-600 dark:text-red-400">
                    {activePlan.contractor.todate.toFixed(2)} Km
                  </div>
                  <div className="text-[10px] font-bold text-slate-500">
                    {toPct(activePlan.contractor.todate)}
                  </div>
                </div>

                <div className="bg-white/80 dark:bg-slate-900/80 p-2.5 rounded-xl border border-blue-100 dark:border-blue-900/40">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">ERA Milestone (Current)</div>
                  <div className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                    {activePlan.era.todate.toFixed(2)} Km
                  </div>
                  <div className="text-[10px] font-bold text-slate-500">
                    {toPct(activePlan.era.todate)}
                  </div>
                </div>
              </div>
            </div>

            {/* Period Labels Inputs */}
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={`block text-[10px] uppercase mb-1 ${editingItem.isLocked ? 'font-black text-slate-800 dark:text-slate-100' : 'font-bold text-slate-400'}`}>Month Label</label>
                  <CalendarMonthPickerField
                    value={editingItem.monthLabel}
                    efyHint={editingItem.efyLabel}
                    disabled={editingItem.isLocked}
                    placeholder="e.g. Aug '24"
                    inputClassName={`w-full px-3 py-1.5 rounded-xl border text-xs ${
                      editingItem.isLocked
                        ? 'locked-bold-field bg-slate-100 dark:bg-slate-900 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white'
                    }`}
                    onTextChange={(nextMonth) => {
                      const resolved = resolvePeriodOnMonthInput(nextMonth, editingItem.efyLabel);
                      const nextEfy = resolved ? resolved.efyLabel : editingItem.efyLabel;
                      const nextPrev = parseProgressPlanMonthRank(nextMonth, nextEfy) > 0
                        ? resolvePreviousMonthTodate(historyList, nextMonth, nextEfy, {
                            excludeId: editingItem.id,
                            maxLengthKm: totalLength,
                            efyPlans: autoSyncEfy ? project.efyPlans : undefined
                          })
                        : null;
                      const cTodate = nextPrev && nextPrev.contractor !== null
                        ? clampTodate(nextPrev.contractor + (editingItem.contractorMonth || 0))
                        : editingItem.contractorTodate;
                      const eTodate = nextPrev && nextPrev.era !== null
                        ? clampTodate(nextPrev.era + (editingItem.eraMonth || 0))
                        : editingItem.eraTodate;
                      const aTodate = nextPrev && nextPrev.actual !== null
                        ? clampTodate(nextPrev.actual + (editingItem.actualMonth || 0))
                        : editingItem.actualTodate;
                      setEditingItem({
                        ...editingItem,
                        monthLabel: nextMonth,
                        ...(resolved ? { quarterLabel: resolved.quarterLabel, efyLabel: resolved.efyLabel } : {}),
                        contractorTodate: cTodate,
                        eraTodate: eTodate,
                        actualTodate: aTodate,
                        ...(aTodate !== undefined && totalLength > 0
                          ? { physicalProgress: Number(((aTodate / totalLength) * 100).toFixed(2)) }
                          : {})
                      });
                    }}
                    onPickCalendarMonth={({ monthLabel: pickedMonth, quarterLabel: pickedQuarter, efyLabel: pickedEfy }) => {
                      const nextPrev = resolvePreviousMonthTodate(historyList, pickedMonth, pickedEfy, {
                        excludeId: editingItem.id,
                        maxLengthKm: totalLength,
                        efyPlans: autoSyncEfy ? project.efyPlans : undefined
                      });
                      const cTodate = nextPrev.contractor !== null
                        ? clampTodate(nextPrev.contractor + (editingItem.contractorMonth || 0))
                        : editingItem.contractorTodate;
                      const eTodate = nextPrev.era !== null
                        ? clampTodate(nextPrev.era + (editingItem.eraMonth || 0))
                        : editingItem.eraTodate;
                      const aTodate = nextPrev.actual !== null
                        ? clampTodate(nextPrev.actual + (editingItem.actualMonth || 0))
                        : editingItem.actualTodate;
                      setEditingItem({
                        ...editingItem,
                        monthLabel: pickedMonth,
                        quarterLabel: pickedQuarter,
                        efyLabel: pickedEfy,
                        contractorTodate: cTodate,
                        eraTodate: eTodate,
                        actualTodate: aTodate,
                        ...(aTodate !== undefined && totalLength > 0
                          ? { physicalProgress: Number(((aTodate / totalLength) * 100).toFixed(2)) }
                          : {})
                      });
                    }}
                  />
                </div>
                <div>
                  <label className={`block text-[10px] uppercase mb-1 ${editingItem.isLocked ? 'font-black text-slate-800 dark:text-slate-100' : 'font-bold text-slate-400'}`}>Quarter Label</label>
                  {(() => {
                    const modalQuarterValue = canonicalizeMilestoneQuarter(
                      editingItem.quarterLabel,
                      editingItem.monthLabel,
                      editingItem.efyLabel
                    );
                    const modalQuarterOptions = buildEfyQuarterOptions(
                      editingItem.monthLabel,
                      editingItem.efyLabel,
                      modalQuarterValue
                    );
                    return (
                      <select
                        value={modalQuarterValue}
                        disabled={editingItem.isLocked}
                        onChange={(e) =>
                          setEditingItem({
                            ...editingItem,
                            quarterLabel: canonicalizeMilestoneQuarter(e.target.value, undefined, editingItem.efyLabel)
                          })
                        }
                        className={`w-full px-3 py-1.5 rounded-xl border text-xs ${
                          editingItem.isLocked
                            ? 'locked-bold-field bg-slate-100 dark:bg-slate-900 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white cursor-pointer'
                        }`}
                      >
                        {modalQuarterOptions.map(qOpt => (
                          <option key={qOpt} value={qOpt}>{qOpt}</option>
                        ))}
                      </select>
                    );
                  })()}
                </div>
                <div>
                  <label className={`block text-[10px] uppercase mb-1 ${editingItem.isLocked ? 'font-black text-slate-800 dark:text-slate-100' : 'font-bold text-slate-400'}`}>EFY Label</label>
                  <input
                    type="text"
                    value={editingItem.efyLabel}
                    disabled={editingItem.isLocked}
                    onChange={(e) => {
                      const nextEfy = e.target.value;
                      const currentModalQ = canonicalizeMilestoneQuarter(
                        editingItem.quarterLabel,
                        editingItem.monthLabel,
                        editingItem.efyLabel
                      );
                      const shiftedQuarter = resolveQuarterOnEfyInput(nextEfy, currentModalQ);
                      const nextPrev = /\b(?:19|20)\d{2}\b/.test(nextEfy)
                        ? resolvePreviousMonthTodate(historyList, editingItem.monthLabel, nextEfy, {
                            excludeId: editingItem.id,
                            maxLengthKm: totalLength,
                            efyPlans: autoSyncEfy ? project.efyPlans : undefined
                          })
                        : null;
                      const cTodate = nextPrev && nextPrev.contractor !== null
                        ? clampTodate(nextPrev.contractor + (editingItem.contractorMonth || 0))
                        : editingItem.contractorTodate;
                      const eTodate = nextPrev && nextPrev.era !== null
                        ? clampTodate(nextPrev.era + (editingItem.eraMonth || 0))
                        : editingItem.eraTodate;
                      const aTodate = nextPrev && nextPrev.actual !== null
                        ? clampTodate(nextPrev.actual + (editingItem.actualMonth || 0))
                        : editingItem.actualTodate;
                      setEditingItem({
                        ...editingItem,
                        efyLabel: nextEfy,
                        ...(shiftedQuarter ? { quarterLabel: shiftedQuarter } : {}),
                        contractorTodate: cTodate,
                        eraTodate: eTodate,
                        actualTodate: aTodate,
                        ...(aTodate !== undefined && totalLength > 0
                          ? { physicalProgress: Number(((aTodate / totalLength) * 100).toFixed(2)) }
                          : {})
                      });
                    }}
                    placeholder="e.g. EFY 2017"
                    className={`w-full px-3 py-1.5 rounded-xl border text-xs ${
                      editingItem.isLocked
                        ? 'locked-bold-field bg-slate-100 dark:bg-slate-900 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white'
                    }`}
                  />
                </div>
              </div>
              {(() => {
                const targetKey = getCanonicalProgressPlanMonthKey(editingItem.monthLabel, editingItem.efyLabel, editingItem.id);
                const clash = historyList.find(
                  h =>
                    h.id !== editingItem.id &&
                    getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === targetKey
                );
                if (!clash) return null;
                const clashQuarter = canonicalizeMilestoneQuarter(clash.quarterLabel, clash.monthLabel, clash.efyLabel);
                return (
                  <div
                    className={`text-[11px] font-bold px-3 py-1.5 rounded-xl border flex items-center gap-2 ${
                      clash.isLocked
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                        : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {clash.isLocked
                        ? `Locked record already exists for "${clash.monthLabel}" (${clashQuarter}). Only one record per month is allowed and it cannot be overwritten while locked.`
                        : `Record for "${clash.monthLabel}" (${clashQuarter}) already exists — saving will update this single monthly record (no duplicate Quarter entry will be kept).`}
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* Modal Matrix Table */}
            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-500">
                    <th className="p-3">Category</th>
                    <th className="p-3 text-center">Month (Km)</th>
                    <th className="p-3 text-center">Quarter (Km)</th>
                    <th className="p-3 text-center">EFY (Km)</th>
                    <th className="p-3 text-center bg-blue-50/50 dark:bg-blue-950/20">Cumulative To Date (Km)</th>
                  </tr>
                </thead>
                <tbody className={`divide-y divide-slate-100 dark:divide-slate-800 ${editingItem.isLocked ? 'font-bold' : 'font-medium'}`}>
                  {/* Contractor */}
                  <tr>
                    <td className="p-3 font-black text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-red-500 shadow-xs"></span>
                        <span>Contractor Plan</span>
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          value={editingItem.contractorMonth}
                          disabled={editingItem.isLocked}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            setEditingItem(prev => {
                              if (!prev) return prev;
                              const prevTodates = resolvePreviousMonthTodate(historyList, prev.monthLabel, prev.efyLabel, {
                                excludeId: prev.id,
                                maxLengthKm: totalLength,
                                efyPlans: autoSyncEfy ? project.efyPlans : undefined
                              });
                              const nextTodate = prevTodates.contractor !== null
                                ? clampTodate(prevTodates.contractor + val)
                                : clampTodate(Math.max(0, (prev.contractorTodate || 0) - (prev.contractorMonth || 0)) + val);
                              return { ...prev, contractorMonth: val, contractorTodate: nextTodate };
                            });
                          }}
                          className={`w-18 text-center px-2 py-1 border rounded-lg text-xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-slate-100 dark:bg-slate-900 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-slate-500">Km</span>
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          value={editingItem.contractorQuarter || 0}
                          disabled={editingItem.isLocked}
                          onChange={(e) => setEditingItem({ ...editingItem, contractorQuarter: parseFloat(e.target.value) || 0 })}
                          className={`w-18 text-center px-2 py-1 border rounded-lg text-xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-slate-100 dark:bg-slate-900 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-slate-500">Km</span>
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          value={editingItem.contractorEfy}
                          disabled={editingItem.isLocked}
                          onChange={(e) => setEditingItem({ ...editingItem, contractorEfy: parseFloat(e.target.value) || 0 })}
                          className={`w-18 text-center px-2 py-1 border rounded-lg text-xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-slate-100 dark:bg-slate-900 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-slate-500">Km</span>
                      </div>
                    </td>
                    <td className="p-3 text-center bg-blue-50/30 dark:bg-blue-950/10">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          max={totalLength}
                          value={editingItem.contractorTodate || 0}
                          disabled={editingItem.isLocked}
                          onChange={(e) => setEditingItem({ ...editingItem, contractorTodate: clampTodate(parseFloat(e.target.value) || 0) })}
                          className={`w-20 text-center px-2 py-1 border rounded-lg text-xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-blue-100 dark:bg-blue-900/60 border-blue-400 dark:border-blue-600 font-black text-blue-950 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-white dark:bg-slate-800 border-blue-300 dark:border-blue-700 font-bold text-blue-900 dark:text-blue-100'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300">Km</span>
                      </div>
                      <div className="text-[9px] mt-1 font-bold">
                        {editingItem.contractorTodate !== undefined && editingItem.contractorTodate <= activePlan.contractor.todate ? (
                          <span className="text-emerald-600 dark:text-emerald-400">✓ {(activePlan.contractor.todate - editingItem.contractorTodate).toFixed(2)} Km lower</span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">▲ Higher than active</span>
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* ERA */}
                  <tr>
                    <td className="p-3 font-black text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                        <span>ERA Milestone</span>
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          value={editingItem.eraMonth}
                          disabled={editingItem.isLocked}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            setEditingItem(prev => {
                              if (!prev) return prev;
                              const prevTodates = resolvePreviousMonthTodate(historyList, prev.monthLabel, prev.efyLabel, {
                                excludeId: prev.id,
                                maxLengthKm: totalLength,
                                efyPlans: autoSyncEfy ? project.efyPlans : undefined
                              });
                              const nextTodate = prevTodates.era !== null
                                ? clampTodate(prevTodates.era + val)
                                : clampTodate(Math.max(0, (prev.eraTodate || 0) - (prev.eraMonth || 0)) + val);
                              return { ...prev, eraMonth: val, eraTodate: nextTodate };
                            });
                          }}
                          className={`w-18 text-center px-2 py-1 border rounded-lg text-xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-slate-100 dark:bg-slate-900 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-slate-500">Km</span>
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          value={editingItem.eraQuarter || 0}
                          disabled={editingItem.isLocked}
                          onChange={(e) => setEditingItem({ ...editingItem, eraQuarter: parseFloat(e.target.value) || 0 })}
                          className={`w-18 text-center px-2 py-1 border rounded-lg text-xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-slate-100 dark:bg-slate-900 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-slate-500">Km</span>
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          value={editingItem.eraEfy}
                          disabled={editingItem.isLocked}
                          onChange={(e) => setEditingItem({ ...editingItem, eraEfy: parseFloat(e.target.value) || 0 })}
                          className={`w-18 text-center px-2 py-1 border rounded-lg text-xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-slate-100 dark:bg-slate-900 border-slate-400 dark:border-slate-600 font-black text-slate-900 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 font-bold'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-slate-500">Km</span>
                      </div>
                    </td>
                    <td className="p-3 text-center bg-blue-50/30 dark:bg-blue-950/10">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          max={totalLength}
                          value={editingItem.eraTodate || 0}
                          disabled={editingItem.isLocked}
                          onChange={(e) => setEditingItem({ ...editingItem, eraTodate: clampTodate(parseFloat(e.target.value) || 0) })}
                          className={`w-20 text-center px-2 py-1 border rounded-lg text-xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-emerald-100 dark:bg-emerald-900/60 border-emerald-400 dark:border-emerald-600 font-black text-emerald-950 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-white dark:bg-slate-800 border-emerald-300 dark:border-emerald-700 font-bold text-emerald-900 dark:text-emerald-100'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">Km</span>
                      </div>
                      <div className="text-[9px] mt-1 font-bold">
                        {editingItem.eraTodate !== undefined && editingItem.eraTodate <= activePlan.era.todate ? (
                          <span className="text-emerald-600 dark:text-emerald-400">✓ {(activePlan.era.todate - editingItem.eraTodate).toFixed(2)} Km lower</span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">▲ Higher than active</span>
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* Actual Completed */}
                  <tr className="bg-indigo-50/40 dark:bg-indigo-950/20">
                    <td className="p-3 font-black text-indigo-800 dark:text-indigo-200">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
                        <span>Actual Completed (Km)</span>
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          value={editingItem.actualMonth}
                          disabled={editingItem.isLocked}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            setEditingItem(prev => {
                              if (!prev) return prev;
                              const prevTodates = resolvePreviousMonthTodate(historyList, prev.monthLabel, prev.efyLabel, {
                                excludeId: prev.id,
                                maxLengthKm: totalLength,
                                efyPlans: autoSyncEfy ? project.efyPlans : undefined
                              });
                              const nextTodate = prevTodates.actual !== null
                                ? clampTodate(prevTodates.actual + val)
                                : clampTodate(Math.max(0, (prev.actualTodate || 0) - (prev.actualMonth || 0)) + val);
                              return {
                                ...prev,
                                actualMonth: val,
                                actualTodate: nextTodate,
                                physicalProgress: totalLength > 0 ? Number(((nextTodate / totalLength) * 100).toFixed(2)) : 0
                              };
                            });
                          }}
                          className={`w-18 text-center px-2 py-1 border rounded-lg text-xs font-black shadow-2xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-white dark:bg-slate-800 border-indigo-400 text-indigo-700 dark:text-indigo-300'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">Km</span>
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          value={editingItem.actualQuarter || 0}
                          disabled={editingItem.isLocked}
                          onChange={(e) => setEditingItem({ ...editingItem, actualQuarter: parseFloat(e.target.value) || 0 })}
                          className={`w-18 text-center px-2 py-1 border rounded-lg text-xs font-black shadow-2xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-white dark:bg-slate-800 border-indigo-400 text-indigo-700 dark:text-indigo-300'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">Km</span>
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          value={editingItem.actualEfy}
                          disabled={editingItem.isLocked}
                          onChange={(e) => setEditingItem({ ...editingItem, actualEfy: parseFloat(e.target.value) || 0 })}
                          className={`w-18 text-center px-2 py-1 border rounded-lg text-xs font-black shadow-2xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-white cursor-not-allowed opacity-100'
                              : 'bg-white dark:bg-slate-800 border-indigo-400 text-indigo-700 dark:text-indigo-300'
                          }`}
                        />
                        <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">Km</span>
                      </div>
                    </td>
                    <td className="p-3 text-center bg-indigo-100/40 dark:bg-indigo-900/30">
                      <div className="inline-flex items-center justify-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          max={totalLength}
                          value={editingItem.actualTodate || 0}
                          disabled={editingItem.isLocked}
                          onChange={(e) => {
                            const val = clampTodate(parseFloat(e.target.value) || 0);
                            setEditingItem({ 
                              ...editingItem, 
                              actualTodate: val,
                              physicalProgress: totalLength > 0 ? Number(((val / totalLength) * 100).toFixed(2)) : 0
                            });
                          }}
                          className={`w-20 text-center px-2 py-1 rounded-lg text-xs font-black shadow-xs ${
                            editingItem.isLocked
                              ? 'locked-bold-field-accent bg-indigo-700 text-white border border-indigo-800 cursor-not-allowed opacity-100'
                              : 'bg-indigo-600 text-white'
                          }`}
                        />
                        <span className="text-[10px] font-black text-indigo-800 dark:text-indigo-200">Km</span>
                      </div>
                      <div className="text-[9px] mt-1 font-bold">
                        {editingItem.actualTodate !== undefined && editingItem.actualTodate <= activePlan.actual.todate ? (
                          <span className="text-emerald-700 dark:text-emerald-300">✓ {(activePlan.actual.todate - editingItem.actualTodate).toFixed(2)} Km lower than current</span>
                        ) : (
                          <span className="text-rose-600 dark:text-rose-400 font-black">⚠️ {(editingItem.actualTodate! - activePlan.actual.todate).toFixed(2)} Km above current</span>
                        )}
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Physical Progress indicator and Warning if higher */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-100 dark:border-slate-800">
                <span className={`text-xs ${editingItem.isLocked ? 'font-black text-slate-800 dark:text-slate-100' : 'font-bold text-slate-500'}`}>Calculated Physical Progress for this Milestone:</span>
                <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                  {totalLength > 0 && editingItem.actualTodate !== undefined
                    ? `${((editingItem.actualTodate / totalLength) * 100).toFixed(2)}%`
                    : `${editingItem.physicalProgress || 0}%`}
                </span>
              </div>

              {editingItem.actualTodate !== undefined && editingItem.actualTodate > activePlan.actual.todate && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/30 rounded-xl border border-rose-200 dark:border-rose-900/50 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-300">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Note:</span> The entered cumulative actual ({editingItem.actualTodate.toFixed(2)} Km) is higher than the current project progress ({activePlan.actual.todate.toFixed(2)} Km). For previous historical milestones, values are typically lower.
                  </div>
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold uppercase bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 transition cursor-pointer"
              >
                Cancel
              </button>
              {(() => {
                const targetKey = getCanonicalProgressPlanMonthKey(editingItem.monthLabel, editingItem.efyLabel, editingItem.id);
                const lockedClash = historyList.some(
                  h =>
                    h.id !== editingItem.id &&
                    h.isLocked &&
                    getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === targetKey
                );
                const isBlocked = Boolean(editingItem.isLocked || lockedClash);
                return (
                  <button
                    type="button"
                    onClick={handleSaveModalUpdates}
                    disabled={isBlocked}
                    className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wide shadow-xs transition flex items-center gap-1.5 ${
                      isBlocked
                        ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-100 border border-rose-300 dark:border-rose-700 cursor-not-allowed'
                        : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white cursor-pointer'
                    }`}
                  >
                    {isBlocked ? <Lock className="w-4 h-4 text-rose-700 dark:text-rose-300" /> : <Check className="w-4 h-4" />}
                    <span>{isBlocked ? 'Locked Record (Master Admin Only)' : (modalMode === 'add_previous' ? 'Save Previous Milestone Record' : 'Save Updates')}</span>
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* 5. MODAL: PDF REPORTING WITH VERIFICATION & APPROVAL VIEWS */}
      {isPdfModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-850 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-2xl w-full p-6 space-y-6 animate-in zoom-in-95">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-red-500/20">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-red-600 dark:text-red-400">
                    Official Executive Milestone Report
                  </div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">
                    Monthly Status Report PDF
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Generate standardized ERA audit document in landscape A4 with statutory verification and approval sign-off stamps.
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsPdfModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Document Configuration Options */}
            <div className="space-y-3 bg-slate-50 dark:bg-slate-900/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Document Sections & Content Options:
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHistoryInPdf}
                  onChange={(e) => setIncludeHistoryInPdf(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                />
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  Include Elapsed Months & EFY Milestone Historical Audit Trail Table ({historyList.length} snapshots)
                </span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeVerificationInPdf}
                  onChange={(e) => setIncludeVerificationInPdf(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  Include Statutory Verification & Executive Approval Audit Stamps
                </span>
              </label>
            </div>

            {/* Verification & Approval Views Preview Box */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-black uppercase text-slate-500">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Included Verification & Approval Views:
                </span>
                <span className="text-[10px] text-slate-400 font-bold">Standardized ERA 3-Tier Sign-Off</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                {/* 1. Prepared By */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                    1. Prepared & Registered
                  </div>
                  <div className="font-bold text-slate-850 dark:text-slate-100">
                    {getCredentialSignatures(currentUser).printedBy}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {currentUser?.username || 'Authorized User'}
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[9px] text-slate-400 italic">
                    Digital Audit Record • {new Date().toLocaleDateString()}
                  </div>
                </div>

                {/* 2. Verified By Stamp */}
                <div className="p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/50 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black text-blue-700 dark:text-blue-300 uppercase tracking-wider">
                      2. Verified & Audited
                    </span>
                    <span className="px-1.5 py-0.5 bg-blue-600 text-white text-[8px] font-black rounded uppercase">
                      ✓ Audit
                    </span>
                  </div>
                  <div className="font-bold text-blue-900 dark:text-blue-200">
                    {getCredentialSignatures(currentUser).verifiedBy}
                  </div>
                  <div className="pt-2 border-t border-blue-200 dark:border-blue-800 text-[9px] text-blue-600 dark:text-blue-400 italic">
                    Verification Signature Line & Stamp
                  </div>
                </div>

                {/* 3. Approved By Seal */}
                <div className="p-3 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">
                      3. Statutory Approval
                    </span>
                    <span className="px-1.5 py-0.5 bg-emerald-600 text-white text-[8px] font-black rounded uppercase">
                      ★ Seal
                    </span>
                  </div>
                  <div className="font-bold text-emerald-900 dark:text-emerald-200">
                    {getCredentialSignatures(currentUser).approvedBy}
                  </div>
                  <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800 text-[9px] text-emerald-600 dark:text-emerald-400 italic">
                    Executive Seal & Statutory Stamp
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsPdfModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold uppercase bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGeneratePdf}
                disabled={isGeneratingPdf}
                className="px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wide bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-700 hover:to-rose-800 text-white shadow-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isGeneratingPdf ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Generating Official PDF...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Download Official PDF Report</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProgressPlanView;
