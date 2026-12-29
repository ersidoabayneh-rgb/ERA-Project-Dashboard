import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Project,
  User,
  ProgressPlan,
  ProgressPlanHistoryItem,
  PlanSet,
  isIctUserAdmin
} from '../types';
import { isStrictDirectorateAdmin, isStrictMasterAdmin } from '../lib/monthlyEvaluationLocks';
import { getProgressHealth } from '../lib/healthUtils';
import {
  ArrowRightLeft,
  CheckCircle2,
  AlertCircle,
  Edit,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Grid,
  History,
  Link2,
  List,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Unlock,
  X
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
import {
  canonicalizeMilestoneEfy,
  canonicalizeMilestoneQuarter,
  formatThreeMonthEfyQuarter
} from './PortfolioMilestonePeriodSelector';
import { CalendarMonthPickerField } from './CalendarMonthPickerField';
import {
  ConfirmModalState,
  MilestoneEditModal,
  ProgressConfirmModal,
  ProgressPdfModal
} from './ProgressPlanModals';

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

  let refLabel = activeMonth;
  if (existingList.length > 0) {
    const sortedDesc = sortProgressPlanHistoryDescending(existingList);
    const earliest = sortedDesc[sortedDesc.length - 1];
    if (earliest && earliest.monthLabel) {
      refLabel = earliest.monthLabel;
    }
  }

  const normalizedRef = refLabel
    .trim()
    .replace(/['’`]+/g, ' ')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
    if (mIdx === -1) mIdx = 8;
  }

  mIdx -= 1;
  if (mIdx < 0) {
    mIdx = 11;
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
    quarterLabel:
      prevQuarterLabel || canonicalizeMilestoneQuarter(activeQuarter, prevMonthLabel, activeEfy),
    efyLabel: usesEfyPrefix ? `EFY ${prevEfyNum}` : String(prevEfyNum)
  };
};

interface HealthTextTone {
  textClass: string;
}

function getHealthTextTone(label: string): HealthTextTone {
  switch (label) {
    case 'Ahead':
      return { textClass: 'text-blue-700 dark:text-blue-400' };
    case 'On Track':
      return { textClass: 'text-emerald-700 dark:text-emerald-400' };
    case 'Needs Improvement':
    case 'Lagging':
      return { textClass: 'text-amber-700 dark:text-amber-400' };
    case 'Critical':
    default:
      return { textClass: 'text-rose-700 dark:text-rose-400' };
  }
}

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
  const totalLength = project.lengthKm && project.lengthKm > 0 ? project.lengthKm : 65.0;

  const isMasterAdmin = isStrictMasterAdmin(currentUser);
  const isDirectorateAdmin = isStrictDirectorateAdmin(currentUser);

  const canDeleteHistory = !isIctUserAdmin(currentUser) && Boolean(
    isMasterAdmin ||
      isDirectorateAdmin ||
      currentUser?.role === 'cpm_admin' ||
      (currentUser?.role && (currentUser.role.includes('admin') || currentUser.role.includes('cpm')))
  );

  // Filters & view state
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'contractor' | 'era' | 'actual'>('all');
  const [showSyncTools, setShowSyncTools] = useState<boolean>(false);
  const [historyLayout, setHistoryLayout] = useState<'list' | 'grid'>('list');
  const [historySearchQuery, setHistorySearchQuery] = useState<string>('');

  // Active labels
  const initialMonthLabel = project.progressPlanLabels?.monthLabel || "Sep '24";
  const initialEfyLabel = project.progressPlanLabels?.efyLabel || 'EFY 2017';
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

  // Active comparison values
  const initialPlan: ProgressPlan = useMemo(
    () => ({
      contractor: {
        month: project.progressPlan?.contractor?.month ?? 1.2,
        quarter: project.progressPlan?.contractor?.quarter ?? 3.7,
        efy: project.progressPlan?.contractor?.efy ?? 7.87,
        todate: clampTodateToProjectLength(project.progressPlan?.contractor?.todate ?? 85.12, totalLength)
      },
      era: {
        month: project.progressPlan?.era?.month ?? 0.85,
        quarter: project.progressPlan?.era?.quarter ?? 1.42,
        efy: project.progressPlan?.era?.efy ?? 3.8,
        todate: clampTodateToProjectLength(project.progressPlan?.era?.todate ?? 73.11, totalLength)
      },
      actual: {
        month: project.progressPlan?.actual?.month ?? 0.5,
        quarter: project.progressPlan?.actual?.quarter ?? 1.15,
        efy: project.progressPlan?.actual?.efy ?? 2.5,
        todate: clampTodateToProjectLength(project.progressPlan?.actual?.todate ?? 67.42, totalLength)
      }
    }),
    [project.progressPlan, totalLength]
  );

  const [activePlan, setActivePlan] = useState<ProgressPlan>(initialPlan);

  // Notifications & Confirm Modal (replaces browser alert/confirm)
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);

  const notify = (message: string, tone: 'success' | 'error' = 'success', durationMs = 3200) => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast(prev => (prev?.message === message ? null : prev));
    }, durationMs);
  };

  // Auto-sync preference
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

  // History list with persistent backup recovery
  const historyList: ProgressPlanHistoryItem[] = useMemo(() => {
    let raw =
      project.progressPlanHistory && project.progressPlanHistory.length > 0
        ? project.progressPlanHistory
        : [];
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

  // Auto-heal missing history from backup
  const hasRestoredHistoryRef = useRef<string | null>(null);
  useEffect(() => {
    if (hasRestoredHistoryRef.current === project.id) return;
    if ((!project.progressPlanHistory || project.progressPlanHistory.length === 0) && historyList.length > 0) {
      hasRestoredHistoryRef.current = project.id;
      onUpdateProject(
        { progressPlanHistory: historyList },
        'Restored saved history records from persistent backup'
      );
    }
  }, [project.id, project.progressPlanHistory?.length, historyList.length]);

  const [selectedArchivedKey, setSelectedArchivedKey] = useState<string>(
    historyList.length > 0 ? historyList[0].id : 'live'
  );

  useEffect(() => {
    setSelectedArchivedKey(historyList.length > 0 ? historyList[0].id : 'live');
  }, [project.id]);

  const manualTodateOverrideRef = useRef<{ contractor: boolean; era: boolean; actual: boolean }>({
    contractor: false,
    era: false,
    actual: false
  });

  useEffect(() => {
    manualTodateOverrideRef.current = { contractor: false, era: false, actual: false };
  }, [project.id, monthLabel, efyLabel]);

  // External sync watcher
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
    const nextEfyLabel = project.progressPlanLabels?.efyLabel || 'EFY 2017';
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

  // Linked EFY metrics
  const linkedEfy = useMemo(
    () => computeLinkedEfyMetrics(project.efyPlans, monthLabel, efyLabel, totalLength),
    [project.efyPlans, monthLabel, efyLabel, totalLength]
  );

  const lastPushedEfySigRef = useRef<string>('');
  const prevPeriodLinkedRef = useRef<{
    key: string;
    linked: ReturnType<typeof computeLinkedEfyMetrics>;
  } | null>(null);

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
    [project.id, project.status, project.startDate, project.origDays, project.eotDays, project.monthly]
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

  // Auto-merge EFY Physical Plan changes
  useEffect(() => {
    const efySig = JSON.stringify(project.efyPlans || {});
    const periodKey = `${project.id}::${monthLabel}::${efyLabel}`;

    if (isActiveMonthLocked) {
      prevPeriodLinkedRef.current = { key: periodKey, linked: linkedEfy };
      return;
    }

    const efyFromOwnPush =
      lastPushedEfySigRef.current === efySig && prevPeriodLinkedRef.current?.key === periodKey;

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

      const candidate: ProgressPlan = {
        contractor: { ...base.contractor, todate: resolveTodate('contractor', base.contractor) },
        era: { ...base.era, todate: resolveTodate('era', base.era) },
        actual: { ...base.actual, todate: resolveTodate('actual', base.actual) }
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
  }, [
    project.id,
    project.efyPlans,
    monthLabel,
    efyLabel,
    linkedEfy,
    autoSyncEfy,
    isActiveMonthLocked,
    totalLength,
    prevMonthTodates,
    initialPlan
  ]);

  // Modal states
  const [editingItem, setEditingItem] = useState<ProgressPlanHistoryItem | null>(null);
  const [modalMode, setModalMode] = useState<'edit' | 'add_previous'>('edit');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);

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

  // Metrics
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

  const actualVsEra = {
    month: activePlan.era.month > 0 ? (activePlan.actual.month / activePlan.era.month) * 100 : 0,
    quarter: activePlan.era.quarter > 0 ? (activePlan.actual.quarter / activePlan.era.quarter) * 100 : 0,
    efy: activePlan.era.efy > 0 ? (activePlan.actual.efy / activePlan.era.efy) * 100 : 0,
    todate: activePlan.era.todate > 0 ? (activePlan.actual.todate / activePlan.era.todate) * 100 : 0
  };

  const overallHealth = getProgressHealth(actualVsEra.todate);

  // Handlers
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
        const nextMonthVal =
          linkedSeries && linkedSeries.month !== null ? linkedSeries.month : baseSeries.month;
        const nextQuarterVal =
          linkedSeries && linkedSeries.quarter !== null ? linkedSeries.quarter : baseSeries.quarter;
        const nextEfyVal =
          linkedSeries && linkedSeries.efy !== null ? linkedSeries.efy : baseSeries.efy;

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

  const handleSelectHistoryItem = (item: ProgressPlanHistoryItem) => {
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
        todate:
          itemPrevTodates && itemPrevTodates.contractor !== null
            ? clampTodate(itemPrevTodates.contractor + item.contractorMonth)
            : clampTodate(item.contractorTodate || 0)
      },
      era: {
        month: item.eraMonth,
        quarter: item.eraQuarter || 0,
        efy: item.eraEfy,
        todate:
          itemPrevTodates && itemPrevTodates.era !== null
            ? clampTodate(itemPrevTodates.era + item.eraMonth)
            : clampTodate(item.eraTodate || 0)
      },
      actual: {
        month: item.actualMonth,
        quarter: item.actualQuarter || 0,
        efy: item.actualEfy,
        todate:
          itemPrevTodates && itemPrevTodates.actual !== null
            ? clampTodate(itemPrevTodates.actual + item.actualMonth)
            : clampTodate(item.actualTodate || 0)
      }
    });
  };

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

      return { ...prev, [series]: nextSeries };
    });
  };

  const handleSaveActiveToSnapshot = () => {
    const resolveSaveTodate = (series: 'contractor' | 'era' | 'actual', val: PlanSet): number => {
      const prevTodate = prevMonthTodates[series];
      if (prevTodate !== null && !manualTodateOverrideRef.current[series]) {
        return clampTodate(prevTodate + (val.month || 0));
      }
      return clampTodate(val.todate);
    };

    const cappedPlan: ProgressPlan = {
      contractor: {
        ...activePlan.contractor,
        todate: resolveSaveTodate('contractor', activePlan.contractor)
      },
      era: { ...activePlan.era, todate: resolveSaveTodate('era', activePlan.era) },
      actual: { ...activePlan.actual, todate: resolveSaveTodate('actual', activePlan.actual) }
    };

    const calculatedPhysicalProgress =
      totalLength > 0
        ? Number(((cappedPlan.actual.todate / totalLength) * 100).toFixed(2))
        : project.physicalProgress || 0;

    const snapshotId = `hist_${monthLabel.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
    const targetMonthKey = getCanonicalProgressPlanMonthKey(monthLabel, efyLabel, snapshotId);
    const existing =
      project.progressPlanHistory && project.progressPlanHistory.length > 0
        ? project.progressPlanHistory
        : historyList;
    const existingTarget = existing.find(
      h =>
        h.id === snapshotId ||
        h.monthLabel.trim().toLowerCase() === monthLabel.trim().toLowerCase() ||
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === targetMonthKey
    );

    if (existingTarget?.isLocked) {
      notify(
        `"${existingTarget.monthLabel}" is locked by Directorate Admin. Master Admin must unlock it before saving.`,
        'error'
      );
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
    setSelectedArchivedKey(resolvedId);
    notify(`Saved progress snapshot for ${monthLabel}.`);
  };

  const handlePullFromEfyPlan = (includeTodate = false) => {
    if (isActiveMonthLocked) {
      notify(`"${monthLabel}" is locked by Directorate Admin. Master Admin must unlock it first.`, 'error');
      return;
    }
    if (!linkedEfy.hasContractorData && !linkedEfy.hasEraData && !linkedEfy.hasActualData) {
      notify(`No ${linkedEfy.slot.efyYear} EFY plan data entered for ${linkedEfy.slot.gregorianMonthLabel} yet.`, 'error');
      return;
    }

    manualTodateOverrideRef.current = { contractor: false, era: false, actual: false };
    const mergedPlan = mergeLinkedEfyIntoProgressPlan(activePlan, linkedEfy, undefined, {
      includeTodate,
      maxLengthKm: totalLength,
      previousMonthTodate: prevMonthTodates
    });
    setActivePlan(mergedPlan);

    const existing =
      project.progressPlanHistory && project.progressPlanHistory.length > 0
        ? project.progressPlanHistory
        : historyList;
    const activeKey = getCanonicalProgressPlanMonthKey(monthLabel, efyLabel);
    const matchIdx = existing.findIndex(
      h =>
        (h.monthLabel && h.monthLabel.trim().toLowerCase() === monthLabel.trim().toLowerCase()) ||
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === activeKey
    );
    const syncedPhysicalProgress =
      totalLength > 0
        ? Number(((mergedPlan.actual.todate / totalLength) * 100).toFixed(2))
        : project.physicalProgress;
    const updates: Partial<Project> = {
      progressPlan: mergedPlan,
      progressPlanLabels: { monthLabel, quarterLabel: displayQuarterLabel, efyLabel },
      ...(mergedPlan.actual.todate !== activePlan.actual.todate
        ? { physicalProgress: syncedPhysicalProgress }
        : {})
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
              physicalProgress:
                totalLength > 0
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
    notify(`Pulled ${linkedEfy.slot.gregorianMonthLabel} from ${linkedEfy.slot.efyYear} EFY plan.`);
  };

  const handlePushToEfyPlan = () => {
    if (isActiveMonthLocked) {
      notify(`"${monthLabel}" is locked by Directorate Admin. Master Admin must unlock it first.`, 'error');
      return;
    }
    if (project.efyPlans?.[linkedEfy.slot.efyYear]?.isLocked) {
      notify(`${linkedEfy.slot.efyYear} EFY Plan is locked by Directorate Admin.`, 'error');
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
    notify(`Pushed ${slot.gregorianMonthLabel} to ${slot.efyYear} EFY plan.`);
  };

  const handlePushLengthRatioToMonthly = () => {
    if (totalLength <= 0) return;
    if (isMonthlyCumulativeLocked) {
      notify('Monthly Cumulative Plans are locked by Directorate Admin.', 'error');
      return;
    }
    if (isTargetMonthAfterLive) {
      notify(`Cannot update future month after live tracking month (${currentMonthKey}).`, 'error');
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
      notify(`Unable to map "${monthLabel}" to a Monthly Cumulative row.`, 'error');
      return;
    }
    onUpdateProject(
      { monthly: synced.updatedMonthly },
      `Synced Monthly Cumulative Actual % (${synced.monthKey}: ${synced.appliedPct.toFixed(2)}%) from Progress Comparisons (${monthLabel})`
    );
    notify(`Updated ${synced.monthKey} Actual % to ${synced.appliedPct.toFixed(2)}%.`);
  };

  const handlePullActualFromMonthlyCumulative = () => {
    if (totalLength <= 0) return;
    if (isActiveMonthLocked) {
      notify(`"${monthLabel}" is locked by Directorate Admin. Master Admin must unlock it first.`, 'error');
      return;
    }
    if (matchedMonthly.actualPct === null) {
      notify(`No Actual % recorded in Monthly Cumulative for ${matchedMonthly.key || monthLabel} yet.`, 'error');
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

    const existing =
      project.progressPlanHistory && project.progressPlanHistory.length > 0
        ? project.progressPlanHistory
        : historyList;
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
    notify(`Pulled ${pct.toFixed(2)}% actual from Monthly Cumulative.`);
  };

  const applyLockToggle = (item: ProgressPlanHistoryItem, onAfter?: (updated: ProgressPlanHistoryItem) => void) => {
    const isCurrentlyLocked = Boolean(item.isLocked);
    const nowIso = new Date().toISOString();
    const actorName =
      currentUser?.fullName ||
      currentUser?.username ||
      (isCurrentlyLocked ? 'Master Admin' : 'Directorate Admin');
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

    const existing =
      project.progressPlanHistory && project.progressPlanHistory.length > 0
        ? project.progressPlanHistory
        : historyList;
    const sortedHistory = sortProgressPlanHistoryDescending(
      existing.map(h => (h.id === item.id ? updatedItem : h))
    );

    try {
      localStorage.setItem(`era_hist_backup_${project.id}`, JSON.stringify(sortedHistory));
    } catch {}

    onUpdateProject(
      { progressPlanHistory: sortedHistory },
      !isCurrentlyLocked
        ? `Approved & Locked monthly status report for ${item.monthLabel} (${actorName})`
        : `Unlocked monthly status report for ${item.monthLabel} (${actorName})`
    );
    onAfter?.(updatedItem);
    notify(
      !isCurrentlyLocked
        ? `"${item.monthLabel}" approved and locked.`
        : `"${item.monthLabel}" unlocked.`
    );
  };

  const handleToggleLockAndApproveRecord = (item: ProgressPlanHistoryItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const isCurrentlyLocked = Boolean(item.isLocked);

    if (isCurrentlyLocked) {
      if (!isMasterAdmin) {
        notify(`"${item.monthLabel}" is locked by Directorate Admin. Only Master Admin can unlock it.`, 'error');
        return;
      }
      setConfirmModal({
        title: `Unlock ${item.monthLabel}?`,
        message: 'Authorized users will be able to edit this snapshot until Directorate Admin approves and locks it again.',
        confirmLabel: 'Unlock record',
        tone: 'warning',
        onConfirm: () => applyLockToggle(item)
      });
      return;
    }

    if (!isDirectorateAdmin) {
      notify('Approving and locking monthly records is restricted to Directorate Admin.', 'error');
      return;
    }
    setConfirmModal({
      title: `Approve and lock ${item.monthLabel}?`,
      message: 'This monthly record will become read-only for all roles until Master Admin unlocks it.',
      confirmLabel: 'Approve & lock',
      tone: 'primary',
      onConfirm: () => applyLockToggle(item)
    });
  };

  const handleDeleteSnapshot = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const existing =
      project.progressPlanHistory && project.progressPlanHistory.length > 0
        ? project.progressPlanHistory
        : historyList;
    const target = existing.find(h => h.id === id);

    if (target?.isLocked) {
      notify(`"${target.monthLabel}" is locked. Master Admin must unlock it before deletion.`, 'error');
      return;
    }
    if (!canDeleteHistory) {
      notify('Deleting snapshots is restricted to Directorate Admin, Master Admin, and CPM Admin.', 'error');
      return;
    }

    setConfirmModal({
      title: `Delete ${target?.monthLabel || 'snapshot'}?`,
      message: 'This archived monthly milestone will be removed from the project history.',
      confirmLabel: 'Delete snapshot',
      tone: 'danger',
      onConfirm: () => {
        const updatedHistory = sortProgressPlanHistoryDescending(existing.filter(h => h.id !== id));
        try {
          localStorage.setItem(`era_hist_backup_${project.id}`, JSON.stringify(updatedHistory));
        } catch {}
        onUpdateProject({ progressPlanHistory: updatedHistory }, 'Archived milestone record deleted');
        if (selectedArchivedKey === id) {
          setSelectedArchivedKey(updatedHistory.length > 0 ? updatedHistory[0].id : 'live');
        }
        notify(`Deleted snapshot ${target?.monthLabel || ''}.`);
      }
    });
  };

  const handleClearThisProjectHistory = () => {
    const existing =
      project.progressPlanHistory && project.progressPlanHistory.length > 0
        ? project.progressPlanHistory
        : historyList;
    if (existing.some(h => h.isLocked)) {
      notify('Locked records exist. Master Admin must unlock them before clearing history.', 'error');
      return;
    }
    if (!canDeleteHistory) {
      notify('Clearing project history is restricted to authorized administrators.', 'error');
      return;
    }
    setConfirmModal({
      title: 'Clear project history?',
      message: `All ${existing.length} elapsed milestone snapshots for "${project.name || 'this project'}" will be permanently deleted.`,
      confirmLabel: 'Clear history',
      tone: 'danger',
      onConfirm: () => {
        try {
          localStorage.removeItem(`era_hist_backup_${project.id}`);
        } catch {}
        onUpdateProject({ progressPlanHistory: [] }, 'All elapsed months & EFY history records deleted');
        setSelectedArchivedKey('live');
        notify('Project history cleared.');
      }
    });
  };

  const handleClearAllProjectsHistory = () => {
    if (!isMasterAdmin) {
      notify('Deleting history across all projects is restricted to Master Admin.', 'error');
      return;
    }
    setConfirmModal({
      title: 'Delete history across all projects?',
      message: 'All elapsed months and EFY history records for every project will be permanently removed. This cannot be undone.',
      confirmLabel: 'Delete all',
      tone: 'danger',
      onConfirm: () => {
        try {
          (projects || []).forEach(p => localStorage.removeItem(`era_hist_backup_${p.id}`));
          localStorage.removeItem(`era_hist_backup_${project.id}`);
        } catch {}
        if (onClearAllProjectsHistory) {
          onClearAllProjectsHistory();
        } else {
          onUpdateProject({ progressPlanHistory: [] }, 'All elapsed months & EFY history records deleted');
        }
        setSelectedArchivedKey('live');
        notify('History cleared across all projects.');
      }
    });
  };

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
      const cTodate =
        prevTodates.contractor !== null
          ? clampTodate(prevTodates.contractor + (item.contractorMonth || 0))
          : clampTodate(item.contractorTodate || 0);
      const eTodate =
        prevTodates.era !== null
          ? clampTodate(prevTodates.era + (item.eraMonth || 0))
          : clampTodate(item.eraTodate || 0);
      const aTodate =
        prevTodates.actual !== null
          ? clampTodate(prevTodates.actual + (item.actualMonth || 0))
          : clampTodate(item.actualTodate || 0);
      setEditingItem({
        ...item,
        quarterLabel: canonicalizeMilestoneQuarter(item.quarterLabel, item.monthLabel, item.efyLabel),
        contractorTodate: cTodate,
        eraTodate: eTodate,
        actualTodate: aTodate,
        physicalProgress:
          totalLength > 0 ? Number(((aTodate / totalLength) * 100).toFixed(2)) : item.physicalProgress
      });
    }
    setModalMode('edit');
    setIsModalOpen(true);
  };

  const handleOpenAddPreviousModal = () => {
    const sortedDesc = sortProgressPlanHistoryDescending(historyList);
    const earliestItem = sortedDesc.length > 0 ? sortedDesc[sortedDesc.length - 1] : null;
    const baseContractorTodate = earliestItem ? earliestItem.contractorTodate || 0 : activePlan.contractor.todate;
    const baseEraTodate = earliestItem ? earliestItem.eraTodate || 0 : activePlan.era.todate;
    const baseActualTodate = earliestItem ? earliestItem.actualTodate || 0 : activePlan.actual.todate;

    const periodSuggestion = getPreviousPeriodSuggestion(historyList, monthLabel, quarterLabel, efyLabel);

    const prevContractorTodate = Number(Math.max(0, baseContractorTodate - 1.5).toFixed(2));
    const prevEraTodate = Number(Math.max(0, baseEraTodate - 1.2).toFixed(2));
    const prevActualTodate = Number(Math.max(0, baseActualTodate - 1.0).toFixed(2));

    setEditingItem({
      id: `hist_${Date.now()}`,
      monthLabel: periodSuggestion.monthLabel,
      quarterLabel: periodSuggestion.quarterLabel,
      efyLabel: periodSuggestion.efyLabel,
      contractorMonth: 1.1,
      contractorQuarter: 2.2,
      contractorEfy: 4.5,
      contractorTodate: prevContractorTodate,
      eraMonth: 0.8,
      eraQuarter: 1.6,
      eraEfy: 3.2,
      eraTodate: prevEraTodate,
      actualMonth: 0.4,
      actualQuarter: 0.9,
      actualEfy: 2.1,
      actualTodate: prevActualTodate,
      physicalProgress: totalLength > 0 ? Number(((prevActualTodate / totalLength) * 100).toFixed(2)) : 0
    });
    setModalMode('add_previous');
    setIsModalOpen(true);
  };

  const handleSaveModalUpdates = () => {
    if (!editingItem) return;

    const existingAll =
      project.progressPlanHistory && project.progressPlanHistory.length > 0
        ? project.progressPlanHistory
        : historyList;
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
      notify(
        `"${existingSameMonth?.monthLabel || editingItem.monthLabel}" is locked by Directorate Admin.`,
        'error'
      );
      return;
    }

    const cappedContractorTodate = clampTodate(editingItem.contractorTodate || 0);
    const cappedEraTodate = clampTodate(editingItem.eraTodate || 0);
    const cappedActualTodate = clampTodate(editingItem.actualTodate || 0);

    const calculatedProgress =
      totalLength > 0 && editingItem.actualTodate !== undefined
        ? Number(((cappedActualTodate / totalLength) * 100).toFixed(2))
        : editingItem.physicalProgress || 0;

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
    const remaining = existing.filter(
      h =>
        h.id !== updatedItem.id &&
        h.id !== editingItem.id &&
        h.monthLabel.trim().toLowerCase() !== updatedItem.monthLabel.trim().toLowerCase() &&
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) !== targetMonthKey
    );
    const sortedHistory = cascadeUnlockedHistoryTodates(
      [updatedItem, ...remaining],
      parseProgressPlanMonthRank(updatedItem.monthLabel, updatedItem.efyLabel),
      totalLength
    );

    try {
      localStorage.setItem(`era_hist_backup_${project.id}`, JSON.stringify(sortedHistory));
    } catch {}

    const activeCanonicalKey = getCanonicalProgressPlanMonthKey(monthLabel, efyLabel);
    const activeMatchedAfterCascade = sortedHistory.find(
      h =>
        (h.monthLabel && h.monthLabel.trim().toLowerCase() === monthLabel.trim().toLowerCase()) ||
        getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === activeCanonicalKey
    );

    const projectUpdates: Partial<Project> = { progressPlanHistory: sortedHistory };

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
      projectUpdates.physicalProgress =
        totalLength > 0
          ? Number(((nextActivePlan.actual.todate / totalLength) * 100).toFixed(2))
          : activeMatchedAfterCascade.physicalProgress || 0;
      setActivePlan(nextActivePlan);
    } else if (!activeMatchedAfterCascade && !isActiveMonthLocked) {
      const activePrevAfterCascade = resolvePreviousMonthTodate(sortedHistory, monthLabel, efyLabel, {
        maxLengthKm: totalLength,
        efyPlans: autoSyncEfy ? project.efyPlans : undefined
      });
      const updatedActive: ProgressPlan = {
        contractor: {
          ...activePlan.contractor,
          todate:
            activePrevAfterCascade.contractor !== null
              ? clampTodate(activePrevAfterCascade.contractor + activePlan.contractor.month)
              : clampTodate(activePlan.contractor.todate)
        },
        era: {
          ...activePlan.era,
          todate:
            activePrevAfterCascade.era !== null
              ? clampTodate(activePrevAfterCascade.era + activePlan.era.month)
              : clampTodate(activePlan.era.todate)
        },
        actual: {
          ...activePlan.actual,
          todate:
            activePrevAfterCascade.actual !== null
              ? clampTodate(activePrevAfterCascade.actual + activePlan.actual.month)
              : clampTodate(activePlan.actual.todate)
        }
      };
      projectUpdates.progressPlan = updatedActive;
      projectUpdates.physicalProgress =
        totalLength > 0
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
      Object.assign(
        projectUpdates,
        buildSyncedMonthlyPatch(updatedItem.monthLabel, updatedItem.efyLabel, {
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
        })
      );
    }

    onUpdateProject(
      projectUpdates,
      modalMode === 'add_previous'
        ? `Added previous milestone record for ${updatedItem.monthLabel}`
        : `Milestone record ${updatedItem.monthLabel} updated`
    );
    setSelectedArchivedKey(updatedItem.id);
    setIsModalOpen(false);
    setEditingItem(null);
    notify(
      modalMode === 'add_previous'
        ? `Added milestone ${updatedItem.monthLabel}.`
        : `Updated milestone ${updatedItem.monthLabel}.`
    );
  };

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
      setIsPdfModalOpen(false);
      notify('PDF report downloaded.');
    } catch (err) {
      console.error('Error generating Progress Comparison PDF:', err);
      notify('Failed to generate PDF report.', 'error');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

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
        `${actualVsEra.month.toFixed(2)}%`,
        `${actualVsEra.quarter.toFixed(2)}%`,
        `${actualVsEra.efy.toFixed(2)}%`,
        `${actualVsEra.todate.toFixed(2)}%`,
        '-'
      ]
    ];

    const csvContent =
      'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute(
      'download',
      `${(project.name || 'Project').replace(/[^a-zA-Z0-9]/g, '_')}_Monthly_Status_Report.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    notify('CSV exported.');
  };

  const renderEditableRow = (
    series: 'contractor' | 'era' | 'actual',
    label: string,
    dotClass: string,
    accentRowClass: string,
    linkedValue: number | null
  ) => {
    const data = activePlan[series];
    const prevTodate = prevMonthTodates[series];
    const inputClass = isActiveMonthLocked
      ? 'bg-slate-100 dark:bg-slate-800/70 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-not-allowed'
      : series === 'actual'
      ? 'bg-white dark:bg-slate-900 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500'
      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500';

    return (
      <tr key={series} className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${accentRowClass}`}>
        <td className="py-3.5 px-4 align-middle">
          <div className="flex items-center gap-2.5">
            <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
            <span className={`text-sm ${series === 'actual' ? 'font-semibold text-blue-900 dark:text-blue-200' : 'font-medium text-slate-900 dark:text-slate-100'}`}>
              {label}
            </span>
          </div>
          {linkedValue !== null && (
            <div className="pl-4.5 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {linkedEfy.slot.efyYear} EFY plan: {linkedValue.toFixed(2)} Km
            </div>
          )}
        </td>

        {/* Month */}
        <td className="py-3 px-3 text-right align-middle tabular-nums">
          <div className="inline-flex items-center justify-end gap-1.5">
            <input
              type="number"
              step="0.01"
              value={data.month}
              disabled={isActiveMonthLocked}
              onChange={(e) => handleActiveMonthInputChange(series, parseFloat(e.target.value) || 0)}
              className={`w-20 text-right px-2.5 py-1.5 border rounded-lg text-sm font-medium transition-colors ${inputClass}`}
            />
            <span className="text-[11px] text-slate-400 w-5 text-left">Km</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pr-6">
            {toPct(data.month)}
          </div>
        </td>

        {/* Quarter */}
        <td className="py-3 px-3 text-right align-middle tabular-nums">
          <div className="inline-flex items-center justify-end gap-1.5">
            <input
              type="number"
              step="0.01"
              value={data.quarter}
              disabled={isActiveMonthLocked}
              onChange={(e) =>
                setActivePlan({
                  ...activePlan,
                  [series]: { ...data, quarter: parseFloat(e.target.value) || 0 }
                })
              }
              className={`w-20 text-right px-2.5 py-1.5 border rounded-lg text-sm font-medium transition-colors ${inputClass}`}
            />
            <span className="text-[11px] text-slate-400 w-5 text-left">Km</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pr-6">
            {toPct(data.quarter)}
          </div>
        </td>

        {/* EFY */}
        <td className="py-3 px-3 text-right align-middle tabular-nums">
          <div className="inline-flex items-center justify-end gap-1.5">
            <input
              type="number"
              step="0.01"
              value={data.efy}
              disabled={isActiveMonthLocked}
              onChange={(e) =>
                setActivePlan({
                  ...activePlan,
                  [series]: { ...data, efy: parseFloat(e.target.value) || 0 }
                })
              }
              className={`w-20 text-right px-2.5 py-1.5 border rounded-lg text-sm font-medium transition-colors ${inputClass}`}
            />
            <span className="text-[11px] text-slate-400 w-5 text-left">Km</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pr-6">
            {toPct(data.efy)}
          </div>
        </td>

        {/* Cumulative */}
        <td className="py-3 px-4 text-right align-middle tabular-nums bg-slate-50/60 dark:bg-slate-800/30">
          <div className="inline-flex items-center justify-end gap-1.5">
            <input
              type="number"
              step="0.01"
              max={totalLength}
              value={data.todate}
              disabled={isActiveMonthLocked}
              onChange={(e) => {
                manualTodateOverrideRef.current[series] = true;
                setActivePlan({
                  ...activePlan,
                  [series]: { ...data, todate: clampTodate(parseFloat(e.target.value) || 0) }
                });
              }}
              className={`w-24 text-right px-2.5 py-1.5 border rounded-lg text-sm font-semibold transition-colors ${
                series === 'actual' && !isActiveMonthLocked
                  ? 'bg-blue-600 border-blue-600 text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30'
                  : inputClass
              }`}
            />
            <span className="text-[11px] text-slate-400 w-5 text-left">Km</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pr-6">
            {toPct(data.todate)}
            {data.todate >= totalLength ? ' · Max' : ''}
            {prevTodate !== null ? ` · Prev ${prevTodate.toFixed(1)}` : ''}
          </div>
        </td>
      </tr>
    );
  };

  const renderSyncSummary =
    linkedEfy.hasContractorData || linkedEfy.hasEraData || linkedEfy.hasActualData
      ? `${linkedEfy.slot.efyYear} EFY (${linkedEfy.slot.gregorianMonthLabel}) linked`
      : `No ${linkedEfy.slot.efyYear} EFY plan values for ${linkedEfy.slot.gregorianMonthLabel}`;

  const periodInputClass = isActiveMonthLocked
    ? 'bg-slate-100 dark:bg-slate-800/70 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-not-allowed'
    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500';

  const renderHistoryActions = (item: ProgressPlanHistoryItem) => (
    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
      {item.isLocked ? (
        isMasterAdmin ? (
          <button
            type="button"
            onClick={(e) => handleToggleLockAndApproveRecord(item, e)}
            className="p-1.5 rounded-lg text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
            title="Unlock record"
          >
            <Unlock className="w-3.5 h-3.5" />
          </button>
        ) : (
          <span
            className="p-1.5 text-rose-500 dark:text-rose-400"
            title="Locked by Directorate Admin"
          >
            <Lock className="w-3.5 h-3.5" />
          </span>
        )
      ) : (
        isDirectorateAdmin && (
          <button
            type="button"
            onClick={(e) => handleToggleLockAndApproveRecord(item, e)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
            title="Approve & lock record"
          >
            <Lock className="w-3.5 h-3.5" />
          </button>
        )
      )}

      <button
        type="button"
        onClick={(e) => handleOpenEditModal(item, e)}
        disabled={item.isLocked}
        className={`p-1.5 rounded-lg transition-colors ${
          item.isLocked
            ? 'text-slate-300 dark:text-slate-700 cursor-not-allowed'
            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
        }`}
        title={item.isLocked ? 'Locked record' : 'Edit milestone'}
      >
        <Edit className="w-3.5 h-3.5" />
      </button>

      {canDeleteHistory && (
        <button
          type="button"
          onClick={(e) => handleDeleteSnapshot(item.id, e)}
          disabled={item.isLocked}
          className={`p-1.5 rounded-lg transition-colors ${
            item.isLocked
              ? 'text-slate-300 dark:text-slate-700 cursor-not-allowed'
              : 'text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer'
          }`}
          title={item.isLocked ? 'Locked record' : 'Delete snapshot'}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-20 right-6 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-xs font-medium shadow-lg ${
            toast.tone === 'error'
              ? 'bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Primary Workspace Card */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-1 min-w-0">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              Progress Comparisons
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <span>{monthLabel}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>{displayQuarterLabel}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>{efyLabel}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span className="tabular-nums">{totalLength.toFixed(2)} Km total length</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeRecordMatch && !isActiveMonthLocked && isDirectorateAdmin && (
              <button
                type="button"
                onClick={(e) => handleToggleLockAndApproveRecord(activeRecordMatch, e)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Approve &amp; lock</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setIsPdfModalOpen(true)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>

            <button
              type="button"
              onClick={handleSaveActiveToSnapshot}
              disabled={isActiveMonthLocked}
              className={`px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isActiveMonthLocked
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                  : 'bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white cursor-pointer'
              }`}
              title={isActiveMonthLocked ? 'Record is locked by Directorate Admin' : undefined}
            >
              {isActiveMonthLocked ? <Lock className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              <span>{isActiveMonthLocked ? 'Locked' : `Save ${monthLabel}`}</span>
            </button>
          </div>
        </div>

        {/* Unboxed 4-Metric Hairline Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800 border-b border-slate-100 dark:border-slate-800">
          <div className="px-5 py-2 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-[11px] leading-tight text-slate-500 dark:text-slate-400 truncate">Actual completed</div>
              <div className="text-[11px] leading-tight text-slate-400 dark:text-slate-500 tabular-nums truncate">
                {toPct(activePlan.actual.todate)} of {totalLength.toFixed(1)} Km
              </div>
            </div>
            <div className="text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight whitespace-nowrap shrink-0">
              {activePlan.actual.todate.toFixed(2)}
              <span className="text-[11px] font-normal text-slate-400 ml-0.5">Km</span>
            </div>
          </div>

          <div className="px-5 py-2 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-[11px] leading-tight text-slate-500 dark:text-slate-400 truncate">Monthly actual</div>
              <div className="text-[11px] leading-tight text-slate-400 dark:text-slate-500 tabular-nums truncate">
                {toPct(activePlan.actual.month)} in {monthLabel}
              </div>
            </div>
            <div className="text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight whitespace-nowrap shrink-0">
              {activePlan.actual.month.toFixed(2)}
              <span className="text-[11px] font-normal text-slate-400 ml-0.5">Km</span>
            </div>
          </div>

          <div className="px-5 py-2 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-[11px] leading-tight text-slate-500 dark:text-slate-400 truncate">Actual vs ERA plan</div>
              <div className={`text-[11px] leading-tight font-medium truncate ${getHealthTextTone(overallHealth.label).textClass}`}>
                {overallHealth.label}
              </div>
            </div>
            <div className="text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight whitespace-nowrap shrink-0">
              {actualVsEra.todate.toFixed(1)}%
            </div>
          </div>

          <div className="px-5 py-2 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-[11px] leading-tight text-slate-500 dark:text-slate-400 truncate">Monthly cumulative link</div>
              <div className="text-[11px] leading-tight text-slate-400 dark:text-slate-500 tabular-nums truncate">
                Length ratio: {lengthLinkPct.toFixed(2)}%
              </div>
            </div>
            <div className="text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight whitespace-nowrap shrink-0">
              {matchedMonthly.actualPct !== null ? `${matchedMonthly.actualPct.toFixed(2)}%` : '—'}
            </div>
          </div>
        </div>

        {/* Locked Notice Banner */}
        {isActiveMonthLocked && (
          <div className="px-6 py-3 bg-rose-50/80 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>
                <strong>{monthLabel}</strong> is approved and locked by Directorate Admin
                {activeRecordMatch?.approvedAt
                  ? ` on ${new Date(activeRecordMatch.approvedAt).toLocaleDateString()}`
                  : ''}
                {activeRecordMatch?.approvedBy ? ` by ${activeRecordMatch.approvedBy}` : ''}.
                {isMasterAdmin
                  ? ' Unlock to make changes.'
                  : ' Values are read-only until Master Admin unlocks it.'}
              </span>
            </div>
            {isMasterAdmin && activeRecordMatch && (
              <button
                type="button"
                onClick={(e) => handleToggleLockAndApproveRecord(activeRecordMatch, e)}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Unlock record</span>
              </button>
            )}
          </div>
        )}

        {/* Period & Filter Toolbar */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col xl:flex-row xl:items-end justify-between gap-4 bg-slate-50/40 dark:bg-slate-900/40">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1 max-w-2xl">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Month
              </label>
              <CalendarMonthPickerField
                value={monthLabel}
                efyHint={efyLabel}
                disabled={isActiveMonthLocked}
                placeholder="e.g. Sep '24"
                inputClassName={`w-full px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${periodInputClass}`}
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
                onPickCalendarMonth={({
                  monthLabel: pickedMonth,
                  quarterLabel: pickedQuarter,
                  efyLabel: pickedEfy
                }) => {
                  setMonthLabel(pickedMonth);
                  setQuarterLabel(pickedQuarter);
                  setEfyLabel(pickedEfy);
                  applyActivePeriodSelection(pickedMonth, pickedEfy);
                }}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Quarter
              </label>
              <select
                value={displayQuarterLabel}
                disabled={isActiveMonthLocked}
                onChange={(e) =>
                  setQuarterLabel(canonicalizeMilestoneQuarter(e.target.value, undefined, efyLabel))
                }
                className={`w-full px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${periodInputClass}`}
              >
                {activeQuarterOptions.map(qOpt => (
                  <option key={qOpt} value={qOpt}>
                    {qOpt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                EFY
              </label>
              <input
                type="text"
                value={efyLabel}
                disabled={isActiveMonthLocked}
                onChange={(e) => {
                  const nextEfy = e.target.value;
                  setEfyLabel(nextEfy);
                  const shiftedQuarter = resolveQuarterOnEfyInput(nextEfy, displayQuarterLabel);
                  if (shiftedQuarter) setQuarterLabel(shiftedQuarter);
                  if (/\b(?:19|20)\d{2}\b/.test(nextEfy)) {
                    applyActivePeriodSelection(monthLabel, nextEfy);
                  }
                }}
                placeholder="e.g. EFY 2017"
                className={`w-full px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${periodInputClass}`}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Segmented Category Filter */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
              {[
                { id: 'all', label: 'All' },
                { id: 'contractor', label: 'Contractor' },
                { id: 'era', label: 'ERA' },
                { id: 'actual', label: 'Actual' }
              ].map(cat => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id as 'all' | 'contractor' | 'era' | 'actual')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    selectedCategory === cat.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Sync Controls Toggle */}
            <button
              type="button"
              onClick={() => setShowSyncTools(prev => !prev)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                showSyncTools
                  ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Sync tools</span>
            </button>
          </div>
        </div>

        {/* Collapsible EFY & Monthly Cumulative Sync Strip */}
        {showSyncTools && (
          <div className="px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400 min-w-0">
              <Link2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="truncate">
                {renderSyncSummary}
                <span aria-hidden="true" className="mx-1.5">·</span>
                Monthly Cumulative ({matchedMonthly.key || linkedEfy.slot.gregorianMonthLabel}):{' '}
                <strong className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                  {matchedMonthly.actualPct !== null ? `${matchedMonthly.actualPct.toFixed(2)}%` : 'Not set'}
                </strong>
                {isTargetMonthAfterLive && ` · Future month after ${currentMonthKey}`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleAutoSyncEfy}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  autoSyncEfy
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Auto-sync {autoSyncEfy ? 'on' : 'off'}</span>
              </button>

              <button
                type="button"
                onClick={() => handlePullFromEfyPlan(false)}
                disabled={
                  isActiveMonthLocked ||
                  (!linkedEfy.hasContractorData && !linkedEfy.hasEraData && !linkedEfy.hasActualData)
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Pull EFY plan</span>
              </button>

              <button
                type="button"
                onClick={handlePushToEfyPlan}
                disabled={isActiveMonthLocked}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Save className="w-3 h-3" />
                <span>Push to EFY plan</span>
              </button>

              <button
                type="button"
                onClick={handlePullActualFromMonthlyCumulative}
                disabled={isActiveMonthLocked || matchedMonthly.actualPct === null || totalLength <= 0}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Pull actual %</span>
              </button>

              <button
                type="button"
                onClick={handlePushLengthRatioToMonthly}
                disabled={isMonthlyCumulativeLocked || isTargetMonthAfterLive || totalLength <= 0}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Link2 className="w-3 h-3" />
                <span>Push actual %</span>
              </button>

              {onSwitchTab && (
                <button
                  type="button"
                  onClick={() => onSwitchTab('monthly')}
                  className="px-2.5 py-1.5 rounded-lg text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open EFY plan</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Comparison Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-800/20">
                <th className="py-3 px-4 font-medium min-w-[230px]">Category</th>
                <th className="py-3 px-3 font-medium text-right whitespace-nowrap">
                  <div>Month</div>
                  <div className="text-[11px] font-normal text-slate-400">{monthLabel}</div>
                </th>
                <th className="py-3 px-3 font-medium text-right whitespace-nowrap">
                  <div>Quarter</div>
                  <div className="text-[11px] font-normal text-slate-400">
                    Thru {linkedEfy.slot.gregorianMonthLabel}
                  </div>
                </th>
                <th className="py-3 px-3 font-medium text-right whitespace-nowrap">
                  <div>EFY</div>
                  <div className="text-[11px] font-normal text-slate-400">{efyLabel}</div>
                </th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap bg-slate-50/80 dark:bg-slate-800/40">
                  <div>Cumulative</div>
                  <div className="text-[11px] font-normal text-slate-400 tabular-nums">
                    of {totalLength.toFixed(1)} Km
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(selectedCategory === 'all' || selectedCategory === 'contractor') &&
                renderEditableRow(
                  'contractor',
                  'Contractor program schedule',
                  'bg-slate-400 dark:bg-slate-500',
                  '',
                  linkedEfy.contractor.month
                )}
              {(selectedCategory === 'all' || selectedCategory === 'era') &&
                renderEditableRow(
                  'era',
                  'ERA approved milestone plan',
                  'bg-emerald-500',
                  '',
                  linkedEfy.era.month
                )}
              {(selectedCategory === 'all' || selectedCategory === 'actual') &&
                renderEditableRow(
                  'actual',
                  'Actual road completed',
                  'bg-blue-600 dark:bg-blue-500',
                  'bg-blue-50/25 dark:bg-blue-950/15',
                  linkedEfy.actual.month
                )}

              {/* Summary Ratio Rows */}
              <tr className="bg-slate-50/60 dark:bg-slate-800/20 text-xs tabular-nums">
                <td className="py-3 px-4 text-slate-600 dark:text-slate-400 font-medium">
                  Actual vs project length (%)
                </td>
                <td className="py-3 px-3 text-right font-medium text-slate-800 dark:text-slate-200 pr-9">
                  {ratioVsLength.month.toFixed(2)}%
                </td>
                <td className="py-3 px-3 text-right font-medium text-slate-800 dark:text-slate-200 pr-9">
                  {ratioVsLength.quarter.toFixed(2)}%
                </td>
                <td className="py-3 px-3 text-right font-medium text-slate-800 dark:text-slate-200 pr-9">
                  {ratioVsLength.efy.toFixed(2)}%
                </td>
                <td className="py-3 px-4 text-right font-semibold text-blue-700 dark:text-blue-400 pr-10 bg-slate-50/80 dark:bg-slate-800/40">
                  {ratioVsLength.todate.toFixed(2)}%
                </td>
              </tr>

              <tr className="bg-slate-50/60 dark:bg-slate-800/20 text-xs tabular-nums">
                <td className="py-3 px-4 text-slate-600 dark:text-slate-400 font-medium">
                  Actual vs ERA plan (%)
                </td>
                <td className="py-3 px-3 text-right font-medium text-slate-800 dark:text-slate-200 pr-9">
                  {actualVsEra.month.toFixed(2)}%
                </td>
                <td className="py-3 px-3 text-right font-medium text-slate-800 dark:text-slate-200 pr-9">
                  {actualVsEra.quarter.toFixed(2)}%
                </td>
                <td className="py-3 px-3 text-right font-medium text-slate-800 dark:text-slate-200 pr-9">
                  {actualVsEra.efy.toFixed(2)}%
                </td>
                <td className="py-3 px-4 text-right font-semibold text-slate-900 dark:text-slate-100 pr-10 bg-slate-50/80 dark:bg-slate-800/40">
                  {actualVsEra.todate.toFixed(2)}%
                </td>
              </tr>

              <tr className="text-xs">
                <td className="py-3 px-4 text-slate-600 dark:text-slate-400 font-medium">
                  Status vs ERA plan
                </td>
                {[actualVsEra.month, actualVsEra.quarter, actualVsEra.efy, actualVsEra.todate].map(
                  (ratio, idx) => {
                    const h = getProgressHealth(ratio);
                    return (
                      <td
                        key={idx}
                        className={`py-3 text-right font-medium ${
                          idx === 3
                            ? 'px-4 pr-10 bg-slate-50/80 dark:bg-slate-800/40'
                            : 'px-3 pr-9'
                        } ${getHealthTextTone(h.label).textClass}`}
                      >
                        {h.label}
                      </td>
                    );
                  }
                )}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Milestone History Archive */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Milestone history
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredHistoryList.length} recorded {filteredHistoryList.length === 1 ? 'month' : 'months'} · Select a period to load it above
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={historySearchQuery}
                onChange={(e) => setHistorySearchQuery(e.target.value)}
                placeholder="Search period..."
                className="pl-8 pr-7 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 w-36 focus:w-44 transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
              />
              {historySearchQuery && (
                <button
                  type="button"
                  onClick={() => setHistorySearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Layout Toggle */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
              <button
                type="button"
                onClick={() => setHistoryLayout('list')}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  historyLayout === 'list'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
                title="Table view"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setHistoryLayout('grid')}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  historyLayout === 'grid'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
                title="Card grid view"
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Add previous */}
            <button
              type="button"
              onClick={handleOpenAddPreviousModal}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <History className="w-3.5 h-3.5" />
              <span>Add previous</span>
            </button>

            {/* Record current month */}
            <button
              type="button"
              onClick={() => {
                const targetKey = getCanonicalProgressPlanMonthKey(monthLabel, efyLabel);
                const existingMatch = historyList.find(
                  h => getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === targetKey
                );
                if (existingMatch?.isLocked) {
                  notify(
                    `"${existingMatch.monthLabel}" is locked. Master Admin must unlock it before modifying.`,
                    'error'
                  );
                  return;
                }
                const snapshotId =
                  existingMatch?.id || `hist_${monthLabel.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
                const cTodate =
                  prevMonthTodates.contractor !== null && !manualTodateOverrideRef.current.contractor
                    ? clampTodate(prevMonthTodates.contractor + activePlan.contractor.month)
                    : clampTodate(activePlan.contractor.todate);
                const eTodate =
                  prevMonthTodates.era !== null && !manualTodateOverrideRef.current.era
                    ? clampTodate(prevMonthTodates.era + activePlan.era.month)
                    : clampTodate(activePlan.era.todate);
                const aTodate =
                  prevMonthTodates.actual !== null && !manualTodateOverrideRef.current.actual
                    ? clampTodate(prevMonthTodates.actual + activePlan.actual.month)
                    : clampTodate(activePlan.actual.todate);
                setEditingItem({
                  id: snapshotId,
                  monthLabel,
                  quarterLabel: displayQuarterLabel,
                  efyLabel,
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
                });
                setModalMode('edit');
                setIsModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record month</span>
            </button>

            {/* Admin clear controls */}
            {canDeleteHistory && historyList.length > 0 && (
              <button
                type="button"
                onClick={handleClearThisProjectHistory}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer whitespace-nowrap"
                title="Clear all history records for this project"
              >
                Clear project
              </button>
            )}
            {isMasterAdmin && (
              <button
                type="button"
                onClick={handleClearAllProjectsHistory}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 transition-colors cursor-pointer whitespace-nowrap"
                title="Delete history across all projects"
              >
                Clear all projects
              </button>
            )}
          </div>
        </div>

        {/* History Body */}
        {filteredHistoryList.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <History className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
            {historySearchQuery ? (
              <div className="space-y-2">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No milestones match "{historySearchQuery}"
                </p>
                <button
                  type="button"
                  onClick={() => setHistorySearchQuery('')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Clear search
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    No monthly snapshots recorded yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Save the active month or add earlier historical milestones to track progress over time.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenAddPreviousModal}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Add previous milestone</span>
                  </button>
                  <button
                    type="button"
                    disabled={isActiveMonthLocked}
                    onClick={handleSaveActiveToSnapshot}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save {monthLabel}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : historyLayout === 'list' ? (
          <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/90 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Period</th>
                  <th className="py-2.5 px-3 font-medium text-right">Contractor (Km)</th>
                  <th className="py-2.5 px-3 font-medium text-right">ERA (Km)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Actual (Km)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Progress</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {filteredHistoryList.map(item => {
                  const isActive = item.id === selectedArchivedKey;
                  const pctText =
                    item.physicalProgress !== undefined
                      ? `${item.physicalProgress.toFixed(2)}%`
                      : toPct(item.actualTodate || 0);
                  return (
                    <tr
                      key={item.id}
                      onClick={() => handleSelectHistoryItem(item)}
                      className={`transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50/60 dark:bg-blue-950/25'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-6">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {item.monthLabel}
                          {isActive && (
                            <span className="ml-2 text-[11px] font-normal text-blue-600 dark:text-blue-400">
                              Viewing
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {canonicalizeMilestoneQuarter(item.quarterLabel, item.monthLabel, item.efyLabel)} · {item.efyLabel}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right text-slate-700 dark:text-slate-300">
                        <div>{item.contractorMonth.toFixed(2)}</div>
                        <div className="text-[11px] text-slate-400">Tot {(item.contractorTodate || 0).toFixed(1)}</div>
                      </td>
                      <td className="py-3 px-3 text-right text-slate-700 dark:text-slate-300">
                        <div>{item.eraMonth.toFixed(2)}</div>
                        <div className="text-[11px] text-slate-400">Tot {(item.eraTodate || 0).toFixed(1)}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-medium text-slate-900 dark:text-slate-100">
                        <div>{item.actualMonth.toFixed(2)}</div>
                        <div className="text-[11px] font-normal text-slate-400">Tot {(item.actualTodate || 0).toFixed(1)}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                        {pctText}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`text-xs font-medium ${
                            item.isLocked
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {item.isLocked ? 'Locked' : 'Open'}
                        </span>
                      </td>
                      <td className="py-3 px-6 text-right">
                        <div className="inline-flex justify-end">{renderHistoryActions(item)}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6 max-h-[520px] overflow-y-auto grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredHistoryList.map(item => {
              const isActive = item.id === selectedArchivedKey;
              const pctText =
                item.physicalProgress !== undefined
                  ? `${item.physicalProgress.toFixed(2)}%`
                  : toPct(item.actualTodate || 0);
              return (
                <div
                  key={item.id}
                  onClick={() => handleSelectHistoryItem(item)}
                  className={`p-4 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
                    isActive
                      ? 'border-blue-500 bg-blue-50/35 dark:bg-blue-950/20'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.monthLabel}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.efyLabel} · {item.isLocked ? 'Locked' : 'Open'}
                          {isActive ? ' · Viewing' : ''}
                        </div>
                      </div>
                      <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                        {pctText}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs tabular-nums">
                      <div className="flex justify-between text-slate-600 dark:text-slate-400">
                        <span>Contractor</span>
                        <span className="text-slate-900 dark:text-slate-100 font-medium">
                          {item.contractorMonth.toFixed(2)} Km (Tot {(item.contractorTodate || 0).toFixed(1)})
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-slate-400">
                        <span>ERA plan</span>
                        <span className="text-slate-900 dark:text-slate-100 font-medium">
                          {item.eraMonth.toFixed(2)} Km (Tot {(item.eraTodate || 0).toFixed(1)})
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-slate-400">
                        <span>Actual</span>
                        <span className="text-blue-700 dark:text-blue-400 font-semibold">
                          {item.actualMonth.toFixed(2)} Km (Tot {(item.actualTodate || 0).toFixed(1)})
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400 truncate">
                      {canonicalizeMilestoneQuarter(item.quarterLabel, item.monthLabel, item.efyLabel)}
                    </span>
                    {renderHistoryActions(item)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modals */}
      <MilestoneEditModal
        isOpen={isModalOpen}
        modalMode={modalMode}
        editingItem={editingItem}
        setEditingItem={setEditingItem}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveModalUpdates}
        onUnlockFromModal={() => {
          if (!editingItem) return;
          setConfirmModal({
            title: `Unlock ${editingItem.monthLabel}?`,
            message: 'This record will become editable until Directorate Admin approves and locks it again.',
            confirmLabel: 'Unlock record',
            tone: 'warning',
            onConfirm: () => applyLockToggle(editingItem, updated => setEditingItem(updated))
          });
        }}
        activePlan={activePlan}
        monthLabel={monthLabel}
        totalLength={totalLength}
        historyList={historyList}
        project={project}
        autoSyncEfy={autoSyncEfy}
        isMasterAdmin={isMasterAdmin}
        clampTodate={clampTodate}
        toPct={toPct}
        resolvePeriodOnMonthInput={resolvePeriodOnMonthInput}
        resolveQuarterOnEfyInput={resolveQuarterOnEfyInput}
        buildEfyQuarterOptions={buildEfyQuarterOptions}
      />

      <ProgressPdfModal
        isOpen={isPdfModalOpen}
        onClose={() => setIsPdfModalOpen(false)}
        onGenerate={handleGeneratePdf}
        isGenerating={isGeneratingPdf}
        includeHistory={includeHistoryInPdf}
        setIncludeHistory={setIncludeHistoryInPdf}
        includeVerification={includeVerificationInPdf}
        setIncludeVerification={setIncludeVerificationInPdf}
        historyCount={historyList.length}
        currentUser={currentUser}
      />

      <ProgressConfirmModal state={confirmModal} onClose={() => setConfirmModal(null)} />
    </div>
  );
};

export default ProgressPlanView;
