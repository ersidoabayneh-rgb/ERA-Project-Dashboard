import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Plus,
  ArrowUpRight,
  TrendingDown,
  TrendingUp,
  Settings2,
  Calendar,
  Sparkles,
  Info,
  Check,
  X,
  Layers,
  Award,
  ChevronDown,
  ChevronUp,
  Sliders,
  RotateCcw,
  ShieldCheck,
  History,
  Users,
  ExternalLink,
  Lock,
  Unlock
} from 'lucide-react';
import {
  SupervisionConsultantInfo,
  ConsultantSubmittalKpi,
  EvaluationCriteriaItem,
  Project,
  ConsultantMonthlyEvaluationRecord,
  MonthlyGradingRecord,
  isIctUserAdmin,
  canUnlockLocks
} from '../types';
import ComprehensiveConsultantEvaluationMatrixView from './ComprehensiveConsultantEvaluationMatrixView';
import ConsultantPerformanceRoleWrapper from './ConsultantPerformanceRoleWrapper';
import {
  getRecentMonthOptions,
  getMonthlyReminderWindow
} from '../lib/monthlyReminderWindow';
import {
  isStrictDirectorateAdmin,
  isStrictMasterAdmin,
  normalizeMonthToYYYYMM,
  formatYYYYMMToMonYy,
  formatYYYYMMToMonthName
} from '../lib/monthlyEvaluationLocks';
import { 
  getProjectConsultantEvaluation, 
  evaluateQualitativeGrade, 
  DEFAULT_GRADE_THRESHOLDS,
  DEFAULT_SLA_TARGETS,
  DEFAULT_EVALUATION_CRITERIA,
  DEFAULT_SUBMITTAL_KPIS,
  calculateElapsedDays,
  checkSubmittalDelay,
  resolveProjectSubmittals
} from '../data/consultantEvaluationMatrix';

export {
  DEFAULT_SLA_TARGETS,
  DEFAULT_EVALUATION_CRITERIA,
  DEFAULT_SUBMITTAL_KPIS,
  calculateElapsedDays,
  checkSubmittalDelay,
  resolveProjectSubmittals
};

export interface ConsultantPerformanceKpiWidgetProps {
  project: Project;
  consultant: SupervisionConsultantInfo;
  onUpdateConsultant?: (updatedConsultant: SupervisionConsultantInfo, actionDescription?: string) => void;
  onUpdateProject?: (part: Partial<Project>, logReason?: string) => void;
  isReadonly?: boolean;
  compact?: boolean;
  isAdmin?: boolean;
  isMasterAdmin?: boolean;
  currentUser?: any;
}

export default function ConsultantPerformanceKpiWidget({
  project,
  consultant,
  onUpdateConsultant,
  onUpdateProject,
  isReadonly = false,
  compact = false,
  isAdmin = true,
  isMasterAdmin,
  currentUser
}: ConsultantPerformanceKpiWidgetProps) {
  // Consultant Tenure & Succession selection state ('current' or historical consultant id)
  const [selectedTenureConsultantId, setSelectedTenureConsultantId] = useState<string>('current');
  const [livePillar2Score, setLivePillar2Score] = useState<number | null>(null);
  const [selectedEvalMonthYYYYMM, setSelectedEvalMonthYYYYMM] = useState<string>(
    () => getMonthlyReminderWindow().monthYYYYMM
  );
  const [governanceFeedback, setGovernanceFeedback] = useState<string | null>(null);

  const isDirectorateAdmin = isStrictDirectorateAdmin(currentUser);
  const isMasterAdminStrict = isStrictMasterAdmin(currentUser);
  const canUnlockEvalMonth = canUnlockLocks(currentUser);

  const userRole = (currentUser?.role || '').toLowerCase().trim();

  const isCpmOrDirectorateAdmin = useMemo(() => {
    return (
      userRole === 'cpm_admin' ||
      userRole === 'cpm admin' ||
      userRole === 'directorate_admin' ||
      userRole === 'directorate admin'
    );
  }, [userRole]);

  const isPmoAdmin = useMemo(() => {
    return userRole === 'pmo_admin' || userRole === 'pmo admin';
  }, [userRole]);

  const isEraUser = useMemo(() => {
    return userRole === 'era_editor' || userRole === 'era_approver' || userRole === 'era editor' || userRole === 'era approver';
  }, [userRole]);

  const isContractorUser = useMemo(() => {
    return userRole.includes('contractor');
  }, [userRole]);

  const isMasterAdminRole = useMemo(() => {
    if (isIctUserAdmin(currentUser)) return false;
    if (isCpmOrDirectorateAdmin || isPmoAdmin || isEraUser || isContractorUser) return false;
    if (isMasterAdmin === true) return true;
    return (
      userRole === 'master_admin' ||
      userRole === 'master admin' ||
      (userRole === 'admin' && !userRole.includes('cpm') && !userRole.includes('pmo') && !userRole.includes('directorate'))
    );
  }, [currentUser, isCpmOrDirectorateAdmin, isPmoAdmin, isEraUser, isContractorUser, isMasterAdmin, userRole]);

  // Master Director and CPM Admin role verification
  const isMasterDirectorOrCpmAdmin = useMemo(() => {
    if (!currentUser) return false;
    const role = (currentUser.role || '').toLowerCase().trim();
    const username = (currentUser.username || '').toLowerCase().trim();
    const email = (currentUser.email || '').toLowerCase().trim();
    return (
      role === 'master_admin' ||
      role === 'master admin' ||
      role === 'cpm_admin' ||
      role === 'cpm admin' ||
      role === 'director_general' ||
      role === 'directorgeneral' ||
      username === 'proj_1781786415663' ||
      username.includes('ersido') ||
      email.includes('ersido')
    );
  }, [currentUser]);

  // Executive Summary Header & Scorecards visibility
  const showHeaderAndScorecards = useMemo(() => {
    if (isPmoAdmin) return false; // PMO Admin hides Executive Summary Header & Scorecards
    return true; // Master Admin, CPM Admin, Directorate Admin, ERA users, etc. show Header & Scorecards
  }, [isPmoAdmin]);

  // Section 1: Submittal Log & Operational SLA Turnaround (Pillar I)
  const showSection1 = useMemo(() => {
    if (isMasterAdminRole) return true; // Master Admin sees everything
    if (isCpmOrDirectorateAdmin) return false; // CPM & Directorate Admin hide Section 1
    if (isEraUser || isContractorUser) return false; // ERA & Contractor Users hide Section 1
    if (isPmoAdmin) return true; // PMO Admin shows Section 1
    return true;
  }, [isMasterAdminRole, isCpmOrDirectorateAdmin, isEraUser, isContractorUser, isPmoAdmin]);

  // Section 2: Supervision Consultant Performance Evaluation Criteria
  const showSection2 = useMemo(() => {
    if (isMasterAdminRole) return true; // Master Admin sees everything
    if (isCpmOrDirectorateAdmin) return false; // CPM & Directorate Admin hide Section 2
    if (isPmoAdmin) return true; // PMO Admin shows Section 2
    if (isEraUser || isContractorUser) return true; // ERA & Contractor Users show Section 2
    return true;
  }, [isMasterAdminRole, isCpmOrDirectorateAdmin, isPmoAdmin, isEraUser, isContractorUser]);

  const calculatedEvaluation = useMemo(() => {
    return getProjectConsultantEvaluation(project, consultant);
  }, [project, consultant]);

  const isViewingHistorical = selectedTenureConsultantId !== 'current';
  const historicalConsultant = useMemo(() => {
    if (!isViewingHistorical) return null;
    return (consultant.previousConsultants || []).find(h => h.id === selectedTenureConsultantId) || null;
  }, [isViewingHistorical, selectedTenureConsultantId, consultant.previousConsultants]);

  // Evaluation Criteria & Weightage state
  const evaluationCriteria: EvaluationCriteriaItem[] = useMemo(() => {
    if (isViewingHistorical && historicalConsultant?.evaluationCriteria && historicalConsultant.evaluationCriteria.length > 0) {
      return historicalConsultant.evaluationCriteria;
    }
    return consultant.evaluationCriteria && consultant.evaluationCriteria.length > 0
      ? consultant.evaluationCriteria
      : (DEFAULT_EVALUATION_CRITERIA as EvaluationCriteriaItem[]);
  }, [consultant.evaluationCriteria, isViewingHistorical, historicalConsultant]);

  const targetOverrides = useMemo(() => {
    const map: Record<string, number> = {};
    evaluationCriteria.forEach(c => {
      map[c.name] = c.targetDays;
    });
    const customOverrides = isViewingHistorical
      ? (historicalConsultant?.targetOverrides || {})
      : (consultant.targetOverrides || {});
    return {
      ...DEFAULT_SLA_TARGETS,
      ...map,
      ...customOverrides
    };
  }, [evaluationCriteria, consultant.targetOverrides, isViewingHistorical, historicalConsultant]);

  // State for submittals data, merging consultant submittals with live IPC tracker items
  const submittalsList: ConsultantSubmittalKpi[] = useMemo(() => {
    if (isViewingHistorical && historicalConsultant) {
      return historicalConsultant.submittalKpis || [];
    }

    let baseList: ConsultantSubmittalKpi[] = [];
    if (consultant.submittalKpis !== undefined) {
      baseList = [...consultant.submittalKpis];
    } else if (project?.id === 'proj_default') {
      baseList = [...DEFAULT_SUBMITTAL_KPIS];
    }

    // Active consultant assignment date filtering
    const commencementTime = consultant.commencementDate ? new Date(consultant.commencementDate).getTime() : null;

    if (project?.ipcTracker && project.ipcTracker.length > 0) {
      const ipcSubmittals: ConsultantSubmittalKpi[] = project.ipcTracker
        .map(ipc => {
          let actualDays: number | undefined = undefined;
          if (ipc.submissionDate && ipc.certificationDate) {
            const subTime = new Date(ipc.submissionDate).getTime();
            const certTime = new Date(ipc.certificationDate).getTime();
            if (!isNaN(subTime) && !isNaN(certTime) && certTime >= subTime) {
              actualDays = Math.max(0, Math.round((certTime - subTime) / (1000 * 60 * 60 * 24)));
            }
          }
          const target = targetOverrides['IPC Review'] || 7;
          const existing = baseList.find(s => s.id === `ipc_kpi_${ipc.id}` || s.submittalNo === ipc.paymentNo);

          return {
            id: `ipc_kpi_${ipc.id}`,
            submittalNo: ipc.paymentNo || 'IPC',
            type: 'IPC Review',
            title: `Interim Payment Certificate (${ipc.paymentNo || 'IPC'}) - Period: ${ipc.period || 'Monthly'}`,
            submittedDate: ipc.submissionDate || '',
            respondedDate: ipc.certificationDate || undefined,
            targetDays: target,
            actualDays: actualDays,
            status: ipc.certificationDate ? 'Approved / Closed' : 'Under Review',
            priority: 'High',
            assignedEngineer: existing?.assignedEngineer || consultant.residentEngineerName || 'Resident Engineer / Quantity Surveyor',
            notes: existing?.notes || ipc.remarks || `Financial IPC submitted by Contractor on ${ipc.submissionDate || 'N/A'}${ipc.certificationDate ? ` and certified on ${ipc.certificationDate} (${actualDays} days)` : ' (pending Engineer certification)'}.`
          };
        });

      const nonIpcItems = baseList.filter(s => s.type !== 'IPC Review' && !s.id.startsWith('ipc_kpi_'));
      return [...nonIpcItems, ...ipcSubmittals];
    }

    return baseList;
  }, [consultant.submittalKpis, project?.id, project?.ipcTracker, consultant.residentEngineerName, targetOverrides, isViewingHistorical, historicalConsultant]);

  // Modal states
  const [isTargetSettingsOpen, setIsTargetSettingsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(!compact);

  const [editCriteriaForm, setEditCriteriaForm] = useState<EvaluationCriteriaItem[]>(evaluationCriteria);
  const [newCritName, setNewCritName] = useState('');
  const [newCritTarget, setNewCritTarget] = useState(7);
  const [newCritWeight, setNewCritWeight] = useState(10);

  // Core Category KPI Statistics & Weighted Evaluation Scoring Calculation
  const categoryKpiStats = useMemo(() => {
    return evaluationCriteria.map((crit) => {
      const cat = crit.name;
      const weightPct = crit.weightPct || 0;
      const items = submittalsList.filter(s => s.type === cat || s.type.toLowerCase() === cat.toLowerCase());
      const targetDays = targetOverrides[cat] !== undefined ? targetOverrides[cat] : crit.targetDays;

      const evaluatedItems = items.map(item => {
        const delayInfo = checkSubmittalDelay(item, targetDays);
        return { ...item, ...delayInfo };
      });

      const resolvedItems = evaluatedItems.filter(i => i.isResolved);
      const pendingItems = evaluatedItems.filter(i => i.isPending);

      const resolvedDelayedItems = evaluatedItems.filter(i => i.isResolved && i.isDelayed);
      const pendingDelayedItems = evaluatedItems.filter(i => i.isPending && i.isDelayed);
      const totalDelayedCount = resolvedDelayedItems.length + pendingDelayedItems.length;
      const resolvedDelayedCount = resolvedDelayedItems.length;
      const pendingDelayedCount = pendingDelayedItems.length;

      const totalSubmittals = items.length;
      const resolvedCount = resolvedItems.length;
      const pendingCount = pendingItems.length;
      const onTimeCount = Math.max(0, totalSubmittals - totalDelayedCount);
      const onTimePct = totalSubmittals > 0 ? (onTimeCount / totalSubmittals) * 100 : 100;

      const avgActualDays = resolvedItems.length > 0
        ? parseFloat((resolvedItems.reduce((acc, cur) => acc + (cur.actualDays || 0), 0) / resolvedItems.length).toFixed(2))
        : (evaluatedItems.length > 0
            ? parseFloat((evaluatedItems.reduce((acc, cur) => acc + cur.elapsedDays, 0) / evaluatedItems.length).toFixed(2))
            : 0);

      const varianceDays = resolvedCount > 0 ? parseFloat((avgActualDays - targetDays).toFixed(1)) : 0;
      const isAverageFaster = avgActualDays <= targetDays;

      // Evaluation Mark Scoring & Delayed Penalty Formula:
      // Net Mark = Weightage − Deduction
      // Deduction = (Delayed ÷ Submitted) × Weightage
      let deduction = 0;
      if (totalSubmittals > 0 && totalDelayedCount > 0) {
        deduction = parseFloat(((totalDelayedCount / totalSubmittals) * weightPct).toFixed(2));
      }
      const earnedScore = parseFloat(Math.max(0, weightPct - deduction).toFixed(2));

      // Compliance determination
      const isComplying = totalSubmittals === 0
        ? true
        : (avgActualDays <= targetDays && pendingDelayedCount === 0 && resolvedDelayedCount === 0);

      let complianceBadge: { label: string; type: 'complying' | 'not-complying' | 'no-data' };
      if (totalSubmittals === 0) {
        complianceBadge = { label: 'Complying (No Data)', type: 'no-data' };
      } else if (pendingDelayedCount > 0) {
        complianceBadge = { label: `Not Complying (${pendingDelayedCount} Pending Overdue)`, type: 'not-complying' };
      } else if (isComplying) {
        complianceBadge = { label: 'Complying (Full Mark)', type: 'complying' };
      } else {
        complianceBadge = { label: 'Not Complying (Exceeds SLA)', type: 'not-complying' };
      }

      return {
        id: crit.id,
        category: cat,
        shortName: cat.length > 18 ? cat.substring(0, 16) + '...' : cat,
        targetDays,
        actualDays: avgActualDays,
        varianceDays,
        isFaster: isAverageFaster,
        isComplying,
        complianceBadge,
        weightPct,
        totalSubmittals,
        resolvedCount,
        pendingCount,
        delayedCount: totalDelayedCount,
        resolvedDelayedCount,
        pendingDelayedCount,
        onTimeCount,
        onTimePct,
        deduction,
        earnedScore,
        fidicClause: crit.fidicClause,
        pmbokDomain: crit.pmbokDomain,
        minDays: resolvedCount > 0 ? Math.min(...resolvedItems.map(s => s.actualDays || 0)) : 0,
        maxDays: resolvedCount > 0 ? Math.max(...resolvedItems.map(s => s.actualDays || 0)) : 0,
        status: totalSubmittals === 0 ? 'No Data' : isComplying ? 'Excellent' : (pendingDelayedCount > 0 ? 'Penalized (Pending Overdue)' : 'Needs Review')
      };
    });
  }, [submittalsList, targetOverrides, evaluationCriteria]);

  // Overall Headline Metrics & Evaluation Audit Summary
  const overallMetrics = useMemo(() => {
    const totalCount = submittalsList.length;
    
    // Evaluate delay status for all submittals
    const evaluatedAll = submittalsList.map(item => {
      const target = item.targetDays || targetOverrides[item.type] || 7;
      return { ...item, ...checkSubmittalDelay(item, target) };
    });

    const resolved = evaluatedAll.filter(s => s.isResolved);
    const resolvedCount = resolved.length;
    const pendingList = evaluatedAll.filter(s => s.isPending);
    const pendingCount = pendingList.length;
    const pendingOverdueCount = pendingList.filter(s => s.isDelayed).length;
    const pendingOnTrackCount = pendingList.filter(s => !s.isDelayed).length;

    // RFI specific stats
    const rfiStat = categoryKpiStats.find(s => s.category === 'RFI') || {
      actualDays: 0,
      targetDays: targetOverrides['RFI'] || 7,
      isComplying: true,
      varianceDays: 0,
      weightPct: 20,
      deduction: 0,
      earnedScore: 20,
      totalSubmittals: 0,
      resolvedCount: 0,
      pendingCount: 0,
      delayedCount: 0,
      resolvedDelayedCount: 0,
      pendingDelayedCount: 0,
      onTimeCount: 0,
      complianceBadge: { label: 'Complying', type: 'complying' as const }
    };

    const rfiItems = evaluatedAll.filter(s => s.type === 'RFI');
    const rfiResolved = rfiItems.filter(s => s.isResolved);
    const rfiTarget = targetOverrides['RFI'] || 7;
    const avgRfiDays = rfiStat.actualDays || (rfiResolved.length > 0
      ? parseFloat((rfiResolved.reduce((acc, cur) => acc + (cur.actualDays || 0), 0) / rfiResolved.length).toFixed(2))
      : 0);
    const rfiEfficiencyPct = (rfiTarget > 0 && avgRfiDays > 0) ? (((rfiTarget - avgRfiDays) / rfiTarget) * 100) : 0;

    // Total Weightage & Earned Evaluation Score
    const totalWeight = evaluationCriteria.reduce((sum, c) => sum + (c.weightPct || 0), 0);
    const totalEarnedScore = parseFloat(categoryKpiStats.reduce((sum, s) => sum + s.earnedScore, 0).toFixed(2));
    const totalDeductions = parseFloat(categoryKpiStats.reduce((sum, s) => sum + s.deduction, 0).toFixed(2));
    const totalDelayedSubmittals = categoryKpiStats.reduce((sum, s) => sum + s.delayedCount, 0);
    const totalPendingDelayedSubmittals = categoryKpiStats.reduce((sum, s) => sum + s.pendingDelayedCount, 0);
    const totalResolvedDelayedSubmittals = categoryKpiStats.reduce((sum, s) => sum + s.resolvedDelayedCount, 0);

    // Global on-time compliance
    const onTimeTotal = evaluatedAll.filter(s => !s.isDelayed).length;
    const complianceRate = totalCount > 0 ? (onTimeTotal / totalCount) * 100 : 100;

    // Overall Average turnaround
    const avgOverallDays = resolvedCount > 0
      ? parseFloat((resolved.reduce((acc, cur) => acc + (cur.actualDays || 0), 0) / resolvedCount).toFixed(2))
      : 0;

    // Overall Grading Tier
    let gradeLabel = 'Grade A (Excellent)';
    let gradeBadgeStyle = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
    
    if (totalPendingDelayedSubmittals > 0) {
      if (totalEarnedScore >= 90) {
        gradeLabel = `Grade A- (Penalized: ${totalPendingDelayedSubmittals} Pending Overdue)`;
        gradeBadgeStyle = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
      } else if (totalEarnedScore >= 75) {
        gradeLabel = `Grade B (Penalized: ${totalPendingDelayedSubmittals} Pending Overdue)`;
        gradeBadgeStyle = 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-700';
      } else if (totalEarnedScore >= 60) {
        gradeLabel = `Grade C (Penalized: ${totalPendingDelayedSubmittals} Pending Overdue)`;
        gradeBadgeStyle = 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700';
      } else if (totalEarnedScore >= 50) {
        gradeLabel = `Grade D (Penalized: ${totalPendingDelayedSubmittals} Pending Overdue)`;
        gradeBadgeStyle = 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300 border-orange-300 dark:border-orange-700';
      } else {
        gradeLabel = `Grade Failed (Non-Compliant: ${totalPendingDelayedSubmittals} Pending Overdue)`;
        gradeBadgeStyle = 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-700';
      }
    } else if (totalEarnedScore >= 90) {
      gradeLabel = 'Grade A (Excellent)';
      gradeBadgeStyle = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
    } else if (totalEarnedScore >= 75) {
      gradeLabel = 'Grade B (Satisfactory)';
      gradeBadgeStyle = 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-700';
    } else if (totalEarnedScore >= 60) {
      gradeLabel = 'Grade C (Needs Review)';
      gradeBadgeStyle = 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700';
    } else if (totalEarnedScore >= 50) {
      gradeLabel = 'Grade D (Deficient)';
      gradeBadgeStyle = 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300 border-orange-300 dark:border-orange-700';
    } else {
      gradeLabel = 'Grade Failed (Non-Compliant)';
      gradeBadgeStyle = 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-700';
    }

    return {
      totalCount,
      resolvedCount,
      pendingCount,
      pendingOverdueCount,
      pendingOnTrackCount,
      avgRfiDays,
      rfiTarget,
      rfiEfficiencyPct,
      rfiStat,
      totalWeight,
      totalEarnedScore,
      totalDeductions,
      totalDelayedSubmittals,
      totalPendingDelayedSubmittals,
      totalResolvedDelayedSubmittals,
      complianceRate,
      avgOverallDays,
      gradeLabel,
      gradeBadgeStyle
    };
  }, [submittalsList, targetOverrides, categoryKpiStats, evaluationCriteria]);

  const handleResetToDefaults = () => {
    if (effectiveReadonly) return;
    if (window.confirm('Reset all submittal evaluation criteria and targets to standard contract baseline benchmarks?')) {
      const updatedConsultant: SupervisionConsultantInfo = {
        ...consultant,
        evaluationCriteria: DEFAULT_EVALUATION_CRITERIA,
        targetOverrides: DEFAULT_SLA_TARGETS
      };
      if (onUpdateConsultant) {
        onUpdateConsultant(updatedConsultant, 'Reset submittal evaluation benchmarks to standard baseline');
      }
    }
  };

  // Monthly governance lookup for selectedEvalMonthYYYYMM
  const monthOptionsList = useMemo(() => {
    const base = getRecentMonthOptions(18);
    const seen = new Set(base.map(o => o.value));
    const extras: { value: string; label: string }[] = [];
    Object.keys(consultant.monthlyEvaluations || {}).forEach(k => {
      const ym = normalizeMonthToYYYYMM(k);
      if (ym && !seen.has(ym)) {
        seen.add(ym);
        extras.push({ value: ym, label: formatYYYYMMToMonthName(ym) });
      }
    });
    (project.monthlyGradingRecords || []).forEach(r => {
      const ym = normalizeMonthToYYYYMM(r.month);
      if (ym && !seen.has(ym)) {
        seen.add(ym);
        extras.push({ value: ym, label: r.monthName || formatYYYYMMToMonthName(ym) });
      }
    });
    return [...base, ...extras].sort((a, b) => b.value.localeCompare(a.value));
  }, [consultant.monthlyEvaluations, project.monthlyGradingRecords]);

  const activeMonthEval = useMemo<ConsultantMonthlyEvaluationRecord | null>(() => {
    return consultant.monthlyEvaluations?.[selectedEvalMonthYYYYMM] || null;
  }, [consultant.monthlyEvaluations, selectedEvalMonthYYYYMM]);

  const matchingGradingRec = useMemo<MonthlyGradingRecord | null>(() => {
    const matches = (project.monthlyGradingRecords || []).filter(
      r =>
        normalizeMonthToYYYYMM(r.month) === selectedEvalMonthYYYYMM ||
        normalizeMonthToYYYYMM(r.monthName) === selectedEvalMonthYYYYMM
    );
    return (
      matches.find(
        r => !r.unlockedOverride && (r.isLocked || r.approvedByDirectorate || r.status === 'Approved')
      ) ||
      matches[0] ||
      null
    );
  }, [project.monthlyGradingRecords, selectedEvalMonthYYYYMM]);

  const isSelectedMonthLocked = useMemo(() => {
    const evalLocked = Boolean(
      activeMonthEval &&
        !activeMonthEval.unlockedOverride &&
        (activeMonthEval.isLocked || activeMonthEval.approvedByDirectorate)
    );
    const gradingLocked = Boolean(
      matchingGradingRec &&
        !matchingGradingRec.unlockedOverride &&
        (matchingGradingRec.isLocked ||
          matchingGradingRec.approvedByDirectorate ||
          matchingGradingRec.status === 'Approved')
    );
    return evalLocked || gradingLocked;
  }, [activeMonthEval, matchingGradingRec]);

  const effectiveReadonly = isReadonly || isSelectedMonthLocked;
  const selectedEvalMonthLabel = formatYYYYMMToMonthName(selectedEvalMonthYYYYMM);

  const pillar1ScoreValue = useMemo(() => {
    if (activeMonthEval && typeof activeMonthEval.slaTurnaroundScore === 'number') {
      return activeMonthEval.slaTurnaroundScore;
    }
    return (overallMetrics.totalEarnedScore / (overallMetrics.totalWeight || 100)) * 100;
  }, [activeMonthEval, overallMetrics.totalEarnedScore, overallMetrics.totalWeight]);

  const pillar2ScoreValue = useMemo(() => {
    if (activeMonthEval && typeof activeMonthEval.fiveDimScore === 'number') {
      return activeMonthEval.fiveDimScore;
    }
    return livePillar2Score !== null ? livePillar2Score : calculatedEvaluation.fiveDimScore;
  }, [activeMonthEval, livePillar2Score, calculatedEvaluation.fiveDimScore]);

  const combinedAvgScoreValue = useMemo(() => {
    if (activeMonthEval && typeof activeMonthEval.overallScore === 'number') {
      return activeMonthEval.overallScore;
    }
    return (pillar1ScoreValue + pillar2ScoreValue) / 2;
  }, [activeMonthEval, pillar1ScoreValue, pillar2ScoreValue]);

  const combinedGradeInfo = useMemo(() => {
    const score = combinedAvgScoreValue;
    const thresholds = consultant.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS;
    const matched = evaluateQualitativeGrade(score, thresholds);
    return {
      grade: matched.grade.replace('Grade ', '').trim(),
      standing: matched.standing,
      style: 'bg-indigo-600 text-white'
    };
  }, [combinedAvgScoreValue, consultant.customGradeThresholds]);

  const showGovernanceToast = (msg: string) => {
    setGovernanceFeedback(msg);
    setTimeout(() => setGovernanceFeedback(null), 4500);
  };

  const upsertConsultantAndGradingMonth = (
    monthYYYYMM: string,
    nextMonthlyRec: ConsultantMonthlyEvaluationRecord,
    nextConsultantBase: SupervisionConsultantInfo,
    gradingPatch: Partial<MonthlyGradingRecord>,
    reason: string
  ) => {
    const updatedConsultant: SupervisionConsultantInfo = {
      ...nextConsultantBase,
      monthlyEvaluations: {
        ...(nextConsultantBase.monthlyEvaluations || {}),
        [monthYYYYMM]: nextMonthlyRec
      }
    };

    const existingList = project.monthlyGradingRecords || [];
    const existingIdx = existingList.findIndex(r => normalizeMonthToYYYYMM(r.month) === monthYYYYMM);
    const monYy = formatYYYYMMToMonYy(monthYYYYMM);
    const monFull = formatYYYYMMToMonthName(monthYYYYMM);
    const todayStr = new Date().toISOString().split('T')[0];

    let updatedGradingRecords: MonthlyGradingRecord[];
    if (existingIdx >= 0) {
      updatedGradingRecords = existingList.map((r, i) =>
        i === existingIdx
          ? {
              ...r,
              consultantName: updatedConsultant.firmName || r.consultantName,
              residentEngineer: updatedConsultant.residentEngineerName || r.residentEngineer,
              consultantSlaTurnaroundScore: nextMonthlyRec.slaTurnaroundScore ?? r.consultantSlaTurnaroundScore,
              consultantFiveDimScore: nextMonthlyRec.fiveDimScore ?? r.consultantFiveDimScore,
              consultantOverallScore: nextMonthlyRec.overallScore ?? r.consultantOverallScore,
              consultantGrade: (nextMonthlyRec.officialGrade || '').replace('Grade ', '').trim() || r.consultantGrade,
              consultantStanding: nextMonthlyRec.officialStanding || nextMonthlyRec.standing || r.consultantStanding,
              ...gradingPatch
            }
          : r
      );
    } else {
      const contractorActualCum = Number((project.physicalProgress || 0).toFixed(2));
      const contractorPlanCum = Number((project.progressPlan?.era?.todate ?? project.progressPlan?.contractor?.todate ?? 0).toFixed(2));
      const contractorGradeVal = Number((project.physicalProgress || 0).toFixed(1));
      const newGradingRec: MonthlyGradingRecord = {
        id: `mgrad_${monthYYYYMM}_${Date.now()}`,
        month: monthYYYYMM,
        monthName: monFull || monYy,
        recordedDate: todayStr,
        recordedBy: nextMonthlyRec.evaluatedBy,
        status: (gradingPatch.status as any) || 'Provisional',
        contractorName: project.contractor,
        contractorPlanMonthly: 0,
        contractorActualMonthly: 0,
        contractorVariance: 0,
        contractorPlanCumulative: contractorPlanCum,
        contractorActualCumulative: contractorActualCum,
        contractorSpi: Number((contractorActualCum / Math.max(1, contractorPlanCum || 1)).toFixed(2)),
        contractorScore: contractorGradeVal,
        contractorGrade: contractorGradeVal >= 85 ? 'A' : contractorGradeVal >= 70 ? 'B' : contractorGradeVal >= 55 ? 'C' : 'D',
        contractorStanding: 'Active Progress Tracking',
        consultantName: updatedConsultant.firmName || project.consultant || 'Supervision Consultant',
        residentEngineer: updatedConsultant.residentEngineerName,
        consultantSlaTurnaroundScore: nextMonthlyRec.slaTurnaroundScore ?? 85,
        consultantFiveDimScore: nextMonthlyRec.fiveDimScore ?? 80,
        consultantOverallScore: nextMonthlyRec.overallScore ?? 82.5,
        consultantGrade: nextMonthlyRec.officialGrade?.replace('Grade ', '').trim() || 'B',
        consultantStanding: nextMonthlyRec.officialStanding || nextMonthlyRec.standing || 'Satisfactory',
        ...gradingPatch
      };
      updatedGradingRecords = [newGradingRec, ...existingList];
    }

    if (onUpdateProject) {
      onUpdateProject(
        {
          supervisionConsultant: updatedConsultant,
          consultant: (updatedConsultant.firmName || '').trim(),
          monthlyGradingRecords: updatedGradingRecords
        },
        reason
      );
    } else if (onUpdateConsultant) {
      onUpdateConsultant(updatedConsultant, reason);
    }
  };

  const handleApproveAndLockMonth = () => {
    if (!isDirectorateAdmin) {
      alert('Only Directorate Admin is authorized to approve and lock monthly Supervision Consultant evaluations.');
      return;
    }
    if (!window.confirm(`Approve and LOCK Supervision Consultant Performance Evaluation for ${selectedEvalMonthLabel}?\n\nOnce locked by Directorate Admin, this month cannot be edited by anyone (including Master Admin) until Master Admin unlocks it.`)) {
      return;
    }
    const nowIso = new Date().toISOString();
    const approverLabel = `${currentUser?.fullName || currentUser?.username || 'Directorate Admin'} (Directorate Admin)`;
    const existing = activeMonthEval;
    const nextRec: ConsultantMonthlyEvaluationRecord = {
      monthKey: selectedEvalMonthYYYYMM,
      monthYYYYMM: selectedEvalMonthYYYYMM,
      monthLabel: selectedEvalMonthLabel,
      slaTurnaroundScore: Number((existing?.slaTurnaroundScore ?? pillar1ScoreValue).toFixed(1)),
      fiveDimScore: Number((existing?.fiveDimScore ?? pillar2ScoreValue).toFixed(1)),
      overallScore: Number((existing?.overallScore ?? combinedAvgScoreValue).toFixed(1)),
      officialGrade: existing?.officialGrade || `Grade ${combinedGradeInfo.grade}`,
      officialStanding: existing?.officialStanding || combinedGradeInfo.standing,
      detailedEvaluations: existing?.detailedEvaluations ?? consultant.detailedEvaluations,
      eraEvaluations: existing?.eraEvaluations ?? consultant.eraEvaluations,
      contractorEvaluations: existing?.contractorEvaluations ?? consultant.contractorEvaluations,
      eraEvaluationScore: existing?.eraEvaluationScore ?? consultant.eraEvaluationScore,
      contractorEvaluationScore: existing?.contractorEvaluationScore ?? consultant.contractorEvaluationScore,
      eraEvaluationMeta: existing?.eraEvaluationMeta ?? consultant.eraEvaluationMeta,
      contractorEvaluationMeta: existing?.contractorEvaluationMeta ?? consultant.contractorEvaluationMeta,
      soleEvaluations: existing?.soleEvaluations ?? consultant.soleEvaluations,
      jvLeadEvaluations: existing?.jvLeadEvaluations ?? consultant.jvLeadEvaluations,
      jvPartnerEvaluations: existing?.jvPartnerEvaluations ?? consultant.jvPartnerEvaluations,
      customCriterionWeights: existing?.customCriterionWeights ?? consultant.customCriterionWeights,
      evaluationChangeLog: existing?.evaluationChangeLog ?? consultant.evaluationChangeLog,
      evaluatedBy: existing?.evaluatedBy || approverLabel,
      evaluatedAt: existing?.evaluatedAt || nowIso,
      isLocked: true,
      approvedByDirectorate: true,
      approvedAt: nowIso,
      approvedBy: approverLabel,
      lockedAt: nowIso,
      lockedBy: approverLabel,
      unlockedOverride: false
    };

    upsertConsultantAndGradingMonth(
      selectedEvalMonthYYYYMM,
      nextRec,
      consultant,
      {
        status: 'Approved',
        isLocked: true,
        approvedByDirectorate: true,
        approvedAt: nowIso,
        approvedBy: approverLabel,
        lockedAt: nowIso,
        lockedBy: approverLabel,
        unlockedOverride: false
      },
      `Directorate Admin approved & locked ${selectedEvalMonthLabel} Supervision Consultant Performance Evaluation`
    );
    showGovernanceToast(`${selectedEvalMonthLabel} Supervision Consultant Evaluation approved & locked by Directorate Admin.`);
  };

  const handleUnlockMonth = () => {
    if (!canUnlockEvalMonth) {
      alert('Only Master Admin or ICT User Admin is authorized to unlock an approved monthly Supervision Consultant evaluation.');
      return;
    }
    const actorRoleLabel = isIctUserAdmin(currentUser) ? 'ICT User Admin' : 'Master Admin';
    if (!window.confirm(`${actorRoleLabel} Action: Unlock ${selectedEvalMonthLabel} Supervision Consultant Performance Evaluation?\n\nThis reopens ${selectedEvalMonthLabel} for edits until Directorate Admin approves and locks it again.`)) {
      return;
    }
    const nowIso = new Date().toISOString();
    const masterLabel = `${currentUser?.fullName || currentUser?.username || actorRoleLabel} (${actorRoleLabel})`;
    const existing = activeMonthEval;
    const nextRec: ConsultantMonthlyEvaluationRecord = {
      monthKey: selectedEvalMonthYYYYMM,
      monthYYYYMM: selectedEvalMonthYYYYMM,
      monthLabel: selectedEvalMonthLabel,
      slaTurnaroundScore: Number((existing?.slaTurnaroundScore ?? pillar1ScoreValue).toFixed(1)),
      fiveDimScore: Number((existing?.fiveDimScore ?? pillar2ScoreValue).toFixed(1)),
      overallScore: Number((existing?.overallScore ?? combinedAvgScoreValue).toFixed(1)),
      officialGrade: existing?.officialGrade || `Grade ${combinedGradeInfo.grade}`,
      officialStanding: existing?.officialStanding || combinedGradeInfo.standing,
      detailedEvaluations: existing?.detailedEvaluations ?? consultant.detailedEvaluations,
      eraEvaluations: existing?.eraEvaluations ?? consultant.eraEvaluations,
      contractorEvaluations: existing?.contractorEvaluations ?? consultant.contractorEvaluations,
      eraEvaluationScore: existing?.eraEvaluationScore ?? consultant.eraEvaluationScore,
      contractorEvaluationScore: existing?.contractorEvaluationScore ?? consultant.contractorEvaluationScore,
      eraEvaluationMeta: existing?.eraEvaluationMeta ?? consultant.eraEvaluationMeta,
      contractorEvaluationMeta: existing?.contractorEvaluationMeta ?? consultant.contractorEvaluationMeta,
      soleEvaluations: existing?.soleEvaluations ?? consultant.soleEvaluations,
      jvLeadEvaluations: existing?.jvLeadEvaluations ?? consultant.jvLeadEvaluations,
      jvPartnerEvaluations: existing?.jvPartnerEvaluations ?? consultant.jvPartnerEvaluations,
      customCriterionWeights: existing?.customCriterionWeights ?? consultant.customCriterionWeights,
      evaluationChangeLog: existing?.evaluationChangeLog ?? consultant.evaluationChangeLog,
      evaluatedBy: existing?.evaluatedBy || masterLabel,
      evaluatedAt: existing?.evaluatedAt || nowIso,
      isLocked: false,
      approvedByDirectorate: false,
      unlockedOverride: true,
      unlockedAt: nowIso,
      unlockedBy: masterLabel
    };

    upsertConsultantAndGradingMonth(
      selectedEvalMonthYYYYMM,
      nextRec,
      consultant,
      {
        status: 'Provisional',
        isLocked: false,
        approvedByDirectorate: false,
        unlockedOverride: true,
        unlockedAt: nowIso,
        unlockedBy: masterLabel
      },
      `${actorRoleLabel} unlocked ${selectedEvalMonthLabel} Supervision Consultant Performance Evaluation`
    );
    showGovernanceToast(`${selectedEvalMonthLabel} Supervision Consultant Evaluation unlocked by ${actorRoleLabel}.`);
  };

  const handleSaveMonthlyEvaluationFromMatrix = (payload: {
    monthYYYYMM: string;
    updatedConsultant: SupervisionConsultantInfo;
    slaScore: number;
    fiveDimScore: number;
    overallScore: number;
    officialGrade: string;
    officialStanding: string;
  }) => {
    if (effectiveReadonly) {
      alert('This month is approved & locked. Master Admin must unlock it first.');
      return;
    }
    const nowIso = new Date().toISOString();
    const evalBy = `${currentUser?.fullName || currentUser?.username || 'Authorized Evaluator'}`;
    const existing = consultant.monthlyEvaluations?.[payload.monthYYYYMM];
    const nextRec: ConsultantMonthlyEvaluationRecord = {
      ...(existing || {}),
      monthKey: payload.monthYYYYMM,
      monthYYYYMM: payload.monthYYYYMM,
      monthLabel: formatYYYYMMToMonthName(payload.monthYYYYMM),
      slaTurnaroundScore: Number(payload.slaScore.toFixed(1)),
      fiveDimScore: Number(payload.fiveDimScore.toFixed(1)),
      overallScore: Number(payload.overallScore.toFixed(1)),
      officialGrade: payload.officialGrade,
      officialStanding: payload.officialStanding,
      detailedEvaluations: payload.updatedConsultant.detailedEvaluations,
      eraEvaluations: payload.updatedConsultant.eraEvaluations,
      contractorEvaluations: payload.updatedConsultant.contractorEvaluations,
      eraEvaluationScore: payload.updatedConsultant.eraEvaluationScore,
      contractorEvaluationScore: payload.updatedConsultant.contractorEvaluationScore,
      eraEvaluationMeta: payload.updatedConsultant.eraEvaluationMeta,
      contractorEvaluationMeta: payload.updatedConsultant.contractorEvaluationMeta,
      soleEvaluations: payload.updatedConsultant.soleEvaluations,
      jvLeadEvaluations: payload.updatedConsultant.jvLeadEvaluations,
      jvPartnerEvaluations: payload.updatedConsultant.jvPartnerEvaluations,
      customCriterionWeights: payload.updatedConsultant.customCriterionWeights,
      evaluationChangeLog: payload.updatedConsultant.evaluationChangeLog,
      evaluatedBy: evalBy,
      evaluatedAt: nowIso,
      isLocked: false,
      approvedByDirectorate: false,
      unlockedOverride: existing?.unlockedOverride
    };

    upsertConsultantAndGradingMonth(
      payload.monthYYYYMM,
      nextRec,
      payload.updatedConsultant,
      {
        status: 'Provisional',
        isLocked: false,
        approvedByDirectorate: false
      },
      `Recorded ${formatYYYYMMToMonthName(payload.monthYYYYMM)} Supervision Consultant Performance Evaluation (${payload.overallScore.toFixed(1)}% • Pending Directorate Admin Approval & Lock)`
    );
  };

  return (
    <>
      <ConsultantPerformanceRoleWrapper
        userRole={currentUser?.role}
        isMasterAdmin={isMasterAdminRole}
        isAdmin={isAdmin}
        executiveSummary={(flags) => (
          <>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                    <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    Supervision Consultant Evaluation
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-mono">
                    {overallMetrics.complianceRate.toFixed(1)}% On-Time SLA
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                    📋 {submittalsList.length} Evaluated Submittal Records
                  </span>
                </div>

                <h3 className="text-lg md:text-xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                  Supervision Consultant Evaluation Matrix
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-3xl">
                  {isEraUser
                    ? 'Authorized portal for Ethiopian Roads Administration evaluators and approvers. Conduct ERA’s Section 2 evaluation across all 5 dimensions; the official Section 2 score is averaged equally with the Contractor stakeholder evaluation.'
                    : isContractorUser
                    ? 'Authorized portal for Contractor evaluators. Conduct the Contractor’s Section 2 evaluation of the Supervision Consultant across all 5 dimensions; the official Section 2 score is the arithmetic average of ERA and Contractor evaluations.'
                    : 'Real-time benchmarking of technical RFIs, material approvals, IPC verification, and design turnaround times against contract and Ethiopian Roads Administration targets. Section 2 scores represent the average of independent ERA and Contractor stakeholder evaluations.'}
                </p>
              </div>

              {/* Action Controls in Header */}
              <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
                {flags.canViewCriteria && (
                  <button
                    onClick={() => {
                      setEditCriteriaForm(evaluationCriteria);
                      setIsTargetSettingsOpen(true);
                    }}
                    title={flags.canEditCriteria ? "Configure Evaluation Criteria, Target Days & Weightages" : "View Contract Evaluation Criteria & Weightages"}
                    className="px-3.5 py-2 text-xs font-bold rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                  >
                    <Settings2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    Criteria & Weights
                  </button>
                )}

                {!effectiveReadonly && flags.canEditCriteria && (
                  <button
                    onClick={handleResetToDefaults}
                    title="Reset to standard contract benchmarks"
                    className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition text-xs font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}

                {flags.showSection1SubmittalLog && (
                  <button
                    onClick={() => setIsExpanded(!isExpanded)}
                    title={isExpanded ? "Collapse Section 1 SLA Turnaround Table" : "Expand Section 1 SLA Turnaround Table"}
                    className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition flex items-center gap-1 text-xs font-bold cursor-pointer"
                  >
                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                )}
              </div>
            </div>

            {/* Monthly Evaluation Governance & Lock Control Bar */}
            <div className={`p-3.5 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
              isSelectedMonthLocked
                ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-800/70'
                : 'bg-slate-50/80 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800'
            }`}>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 shadow-2xs">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span className="text-[10px] font-black uppercase text-slate-500">Eval Month:</span>
                  <select
                    aria-label="Select Consultant Evaluation Month"
                    value={monthOptionsList.some(o => o.value === selectedEvalMonthYYYYMM) ? selectedEvalMonthYYYYMM : '__custom__'}
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') setSelectedEvalMonthYYYYMM(e.target.value);
                    }}
                    className="text-xs font-bold bg-transparent text-slate-800 dark:text-zinc-100 outline-none cursor-pointer"
                  >
                    {monthOptionsList.map(opt => {
                      const rec = consultant.monthlyEvaluations?.[opt.value];
                      const gradMatches = (project.monthlyGradingRecords || []).filter(
                        r =>
                          normalizeMonthToYYYYMM(r.month) === opt.value ||
                          normalizeMonthToYYYYMM(r.monthName) === opt.value
                      );
                      const grad =
                        gradMatches.find(
                          r => !r.unlockedOverride && (r.isLocked || r.approvedByDirectorate || r.status === 'Approved')
                        ) || gradMatches[0];
                      const evalLocked = Boolean(
                        rec && !rec.unlockedOverride && (rec.isLocked || rec.approvedByDirectorate)
                      );
                      const gradLocked = Boolean(
                        grad &&
                          !grad.unlockedOverride &&
                          (grad.isLocked || grad.approvedByDirectorate || grad.status === 'Approved')
                      );
                      const mLocked = evalLocked || gradLocked;
                      return (
                        <option key={opt.value} value={opt.value} className="dark:bg-slate-900">
                          {opt.label} {mLocked ? '(🔒 Approved & Locked)' : rec || grad ? '(Open Draft)' : '(Open)'}
                        </option>
                      );
                    })}
                    {!monthOptionsList.some(o => o.value === selectedEvalMonthYYYYMM) && (
                      <option value="__custom__" className="dark:bg-slate-900">{selectedEvalMonthLabel}</option>
                    )}
                  </select>
                  <input
                    type="month"
                    aria-label="Pick Consultant Evaluation Month"
                    value={selectedEvalMonthYYYYMM}
                    onChange={(e) => { if (e.target.value) setSelectedEvalMonthYYYYMM(e.target.value); }}
                    className="text-[11px] font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-0.5 text-slate-700 dark:text-zinc-200 outline-none cursor-pointer"
                  />
                </div>

                {isSelectedMonthLocked ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-black bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 border border-rose-300 dark:border-rose-700">
                    <Lock className="w-3.5 h-3.5" />
                    Approved &amp; Locked ({activeMonthEval?.approvedBy || matchingGradingRec?.approvedBy || 'Directorate Admin'})
                  </span>
                ) : activeMonthEval?.unlockedOverride || matchingGradingRec?.unlockedOverride ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                    <Unlock className="w-3.5 h-3.5" />
                    Unlocked by Master Admin (Editable until Directorate Lock)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {activeMonthEval ? 'Recorded Draft • Pending Directorate Approval & Lock' : 'Open Evaluation Period'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {governanceFeedback && (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800">
                    {governanceFeedback}
                  </span>
                )}
                {!isSelectedMonthLocked && isDirectorateAdmin && (
                  <button
                    type="button"
                    onClick={handleApproveAndLockMonth}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                    title="Directorate Admin Only: Approve & Lock this month's Supervision Consultant evaluation"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Approve &amp; Lock {selectedEvalMonthLabel}
                  </button>
                )}
                {isSelectedMonthLocked && canUnlockEvalMonth && (
                  <button
                    type="button"
                    onClick={handleUnlockMonth}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                    title="Master Admin / ICT User Admin: Unlock this approved/locked Supervision Consultant evaluation"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Unlock {selectedEvalMonthLabel} ({isMasterAdminStrict ? 'Master Admin' : 'ICT User Admin'})
                  </button>
                )}
                {!isSelectedMonthLocked && !isDirectorateAdmin && (
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    Directorate Admin Approval Required to Lock
                  </span>
                )}
                {isSelectedMonthLocked && !canUnlockEvalMonth && (
                  <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                    Read-Only • Master Admin / ICT User Admin Unlock Only
                  </span>
                )}
              </div>
            </div>

            {/* Consultant Evaluation Scope & Succession History Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black uppercase text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                  <Users className="w-4 h-4" /> Evaluation Scope:
                </span>
                <span className="text-xs font-extrabold text-slate-800 dark:text-zinc-100">
                  {isViewingHistorical ? historicalConsultant?.firmName : consultant.firmName}
                </span>
                {(consultant.associationType === 'Sole Consultant' || (isViewingHistorical && historicalConsultant?.associationType === 'Sole Consultant')) ? (
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full font-black uppercase bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex items-center gap-1">
                    🏢 Sole Consultant Evaluation
                  </span>
                ) : (
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full font-black uppercase bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-800 flex items-center gap-1">
                    🤝 Joint Venture (JV) Evaluation
                  </span>
                )}
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                  {isViewingHistorical 
                    ? `Archived Term: ${historicalConsultant?.commencementDate || 'Start'} to ${historicalConsultant?.handoverDate || 'Archived'}`
                    : `Active Term: Since ${consultant.commencementDate || 'Assignment'}`}
                </span>
              </div>

              {consultant.previousConsultants && consultant.previousConsultants.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                    <History className="w-3.5 h-3.5" /> Consultant History:
                  </span>
                  <select
                    value={selectedTenureConsultantId}
                    onChange={(e) => setSelectedTenureConsultantId(e.target.value)}
                    aria-label="Select Consultant Evaluation Term"
                    className="px-2.5 py-1 text-xs font-bold rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-zinc-100 shadow-2xs focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="current">
                      🟢 Current: {consultant.firmName} (Since {consultant.commencementDate || 'Assignment'})
                    </option>
                    {consultant.previousConsultants.map((hist) => (
                      <option key={hist.id} value={hist.id}>
                        📜 Predecessor: {hist.firmName} ({hist.commencementDate || 'Start'} — {hist.handoverDate || 'Archived'})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Historical View Active Banner */}
            {isViewingHistorical && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="text-amber-900 dark:text-amber-200 font-medium">
                    Displaying archived performance evaluation for predecessor <strong>{historicalConsultant?.firmName}</strong> (Tenure: {historicalConsultant?.commencementDate || 'Start'} to {historicalConsultant?.handoverDate || 'Archived'}).
                  </span>
                </div>
                <button
                  onClick={() => setSelectedTenureConsultantId('current')}
                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-amber-200/80 hover:bg-amber-300 dark:bg-amber-900 dark:hover:bg-amber-800 text-amber-900 dark:text-amber-100 transition shrink-0 cursor-pointer"
                >
                  Switch to Active Consultant
                </button>
              </div>
            )}

            {/* Dynamic Dual-Pillar Composite Scorecard Banner */}
            {(isEraUser || isContractorUser) ? (
              <div className="p-5 rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-indigo-500/30 shadow-lg text-white space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-indigo-800/40 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
                      <Award className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-black text-white uppercase tracking-wider">
                          {isContractorUser ? 'Contractor Stakeholder Evaluation Portal' : 'ERA Performance Evaluation Portal'}
                        </h3>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-500/30 text-indigo-200 border border-indigo-400/40 font-mono">
                          {isContractorUser
                            ? 'Contractor Evaluator'
                            : currentUser?.role === 'era_approver' ? 'ERA Approver' : 'ERA Editor'}
                        </span>
                      </div>
                      <p className="text-xs text-indigo-200/80 mt-0.5">
                        {isContractorUser
                          ? 'Authorized to conduct the Contractor’s independent Section 2 performance evaluation across all 5 technical dimensions. Official Section 2 score = (ERA + Contractor) ÷ 2.'
                          : 'Authorized to conduct ERA’s independent Section 2 performance evaluation across all 5 technical dimensions. Official Section 2 score = (ERA + Contractor) ÷ 2.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 bg-white/5 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-white/10 shrink-0 font-mono tabular-nums">
                    <div className="text-right">
                      <span className="text-[9px] uppercase font-bold text-indigo-300 block">Combined Section 2 Avg</span>
                      <span className="text-2xl font-black text-emerald-400">
                        {pillar2ScoreValue.toFixed(1)}%
                      </span>
                    </div>
                    {isMasterDirectorOrCpmAdmin && (
                      <>
                        <div className="h-8 w-px bg-white/10" />
                        <div className="text-left">
                          <span className="text-[9px] uppercase font-bold text-indigo-300 block">Official Grade</span>
                          <span className="text-xs font-black text-amber-300 block mt-0.5">
                            Grade {combinedGradeInfo.grade}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
                <div className="text-[11px] text-indigo-300/80 flex items-center gap-2">
                  <span>
                    Dual-Stakeholder Model: ERA and Contractor evaluate Section 2 separately, and the official Section 2 score is averaged equally between both evaluations.
                  </span>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-5 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800/80 shadow-2xs">
                  {/* Pillar I Score Card */}
                  <div className="bg-white dark:bg-slate-950 p-4 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <div className="space-y-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                        Pillar I: Submittal SLA
                      </span>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-2xl font-black text-slate-800 dark:text-zinc-100 font-mono tabular-nums">
                          {pillar1ScoreValue.toFixed(1)}%
                        </span>
                        <span className="text-xs font-bold text-slate-400">score</span>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
                      <Clock className="w-5 h-5" />
                    </div>
                  </div>

                  {/* Pillar II Score Card */}
                  <div className="bg-white dark:bg-slate-950 p-4 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <div className="space-y-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                        Pillar II: Technical Audit (Avg)
                      </span>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-2xl font-black text-slate-800 dark:text-zinc-100 font-mono tabular-nums">
                          {pillar2ScoreValue.toFixed(1)}%
                        </span>
                        <span className="text-xs font-bold text-slate-400">score</span>
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        ERA {(activeMonthEval?.eraEvaluationScore ?? consultant.eraEvaluationScore ?? calculatedEvaluation.eraFiveDimScore ?? pillar2ScoreValue).toFixed(1)}% · Contr. {(activeMonthEval?.contractorEvaluationScore ?? consultant.contractorEvaluationScore ?? calculatedEvaluation.contractorFiveDimScore ?? pillar2ScoreValue).toFixed(1)}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
                      <Award className="w-5 h-5" />
                    </div>
                  </div>

                  {/* Combined Composite Overall Score */}
                  <div className="bg-indigo-950/30 dark:bg-indigo-950/60 p-4 rounded-xl border border-indigo-200/50 dark:border-indigo-900/60 flex items-center justify-between">
                    <div className="space-y-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 block">
                        Combined Overall Score (Avg)
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-3xl font-black text-indigo-900 dark:text-indigo-100 font-mono">
                          {combinedAvgScoreValue.toFixed(1)}%
                        </span>
                        {isMasterDirectorOrCpmAdmin && (
                          <div className="flex flex-col">
                            <span className="text-[10px] px-1.5 py-0.5 rounded font-black bg-indigo-600 text-white leading-tight">
                              Grade {combinedGradeInfo.grade}
                            </span>
                            <span className="text-[9px] font-bold text-indigo-700 dark:text-indigo-300 leading-none mt-1">
                              {combinedGradeInfo.standing}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-indigo-600 text-white shadow-xs">
                      <TrendingUp className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {/* Individual Consultant Firm Grades Banner when in Joint Venture */}
                {consultant.associationType !== 'Sole Consultant' && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs mt-3">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        Constituent Firm Evaluation Breakdown (Propagated from Joint Venture Evaluation):
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="px-2.5 py-1 rounded-xl bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 font-bold border border-amber-300 dark:border-amber-800">
                        👑 Lead ({consultant.leadFirmName || 'Lead Firm'}): Grade {consultant.leadFirmGrade || combinedGradeInfo.grade} ({(consultant.leadFirmScore || combinedAvgScoreValue).toFixed(1)}%)
                      </span>
                      <span className="px-2.5 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-200 font-bold border border-emerald-300 dark:border-emerald-800">
                        🤛 Associate ({consultant.partnerFirmName || 'JV Partner'}): Grade {consultant.partnerFirmGrade || combinedGradeInfo.grade} ({(consultant.partnerFirmScore || combinedAvgScoreValue).toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
        submittalLog={
          <div className="space-y-6 pb-8 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h4 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  ⚡ I. Submittal Log & Operational SLA Turnaround ({submittalsList.length} items - Pillar I)
                </h4>
              </div>

              <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-black transition flex items-center gap-1.5 cursor-pointer border border-slate-200 dark:border-slate-700 shadow-3xs"
              >
                {isExpanded ? (
                  <>
                    <ChevronUp className="w-4 h-4 text-indigo-600" /> Hide SLA Turnaround Table
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-4 h-4 text-indigo-600" /> Show SLA Turnaround Table
                  </>
                )}
              </button>
            </div>

            {/* Summary Highlight Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Avg RFI Response Time Card */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-indigo-50 to-blue-50/50 dark:from-indigo-950/40 dark:to-slate-900 border border-indigo-100 dark:border-indigo-900/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    Avg RFI Response Time
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border ${
                    overallMetrics.rfiStat.isComplying
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                      : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                  }`}>
                    {overallMetrics.rfiStat.isComplying ? '✓ Complying' : '✕ Not Complying'}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-black font-mono text-indigo-950 dark:text-white">
                      {overallMetrics.avgRfiDays}
                    </span>
                    <span className="text-xs text-slate-500 font-semibold">days</span>
                    <span className="text-[11px] text-slate-400 font-mono">/ {overallMetrics.rfiTarget}d target</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-black font-mono text-indigo-700 dark:text-indigo-300">
                      {overallMetrics.rfiStat.earnedScore.toFixed(1)} / {overallMetrics.rfiStat.weightPct} pts
                    </span>
                  </div>
                </div>

                <div className="pt-1 border-t border-indigo-100/80 dark:border-indigo-900/40 flex items-center justify-between text-[10px]">
                  <span className="text-slate-600 dark:text-slate-400">
                    {overallMetrics.rfiStat.deduction === 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">★ Full Mark (0 delayed)</span>
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400 font-bold">
                        -{overallMetrics.rfiStat.deduction.toFixed(2)} pts ({overallMetrics.rfiStat.delayedCount}/{overallMetrics.rfiStat.totalSubmittals} delayed)
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-indigo-600 dark:text-indigo-400 font-bold">
                    {overallMetrics.rfiEfficiencyPct >= 0 
                      ? `${Math.abs(overallMetrics.rfiEfficiencyPct).toFixed(0)}% faster` 
                      : `${Math.abs(overallMetrics.rfiEfficiencyPct).toFixed(0)}% over SLA`}
                  </span>
                </div>
              </div>

              {/* Total Consultant Evaluation Score Card */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50/50 dark:from-emerald-950/40 dark:to-slate-900 border border-emerald-100 dark:border-emerald-900/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Evaluation Score
                  </span>
                  {isMasterDirectorOrCpmAdmin && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border ${
                      overallMetrics.totalEarnedScore >= 85
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                        : overallMetrics.totalEarnedScore >= 70
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                        : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                    }`}>
                      {overallMetrics.gradeLabel}
                    </span>
                  )}
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-black font-mono text-emerald-950 dark:text-white">
                      {overallMetrics.totalEarnedScore.toFixed(1)}
                    </span>
                    <span className="text-xs text-slate-500 font-semibold">/ {overallMetrics.totalWeight} pts</span>
                  </div>
                  <span className="text-[11px] font-bold font-mono text-emerald-600 dark:text-emerald-400">
                    {((overallMetrics.totalEarnedScore / (overallMetrics.totalWeight || 100)) * 100).toFixed(1)}% Net
                  </span>
                </div>

                <div className="pt-1 border-t border-emerald-100/80 dark:border-emerald-900/40 flex items-center justify-between text-[10px]">
                  <span className="text-slate-600 dark:text-slate-400">
                    {overallMetrics.totalDeductions === 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">100% Full SLA Marks</span>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400 font-bold">
                        Deductions: -{overallMetrics.totalDeductions.toFixed(2)} pts ({overallMetrics.totalDelayedSubmittals} delayed items)
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-300 font-semibold">
                    {overallMetrics.complianceRate.toFixed(0)}% On-Time
                  </span>
                </div>
              </div>

              {/* Total Submittals Processed */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" />
                    Processed Submittals
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-mono">
                    {overallMetrics.complianceRate.toFixed(0)}% SLA
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black font-mono text-slate-900 dark:text-white">
                    {overallMetrics.resolvedCount}
                  </span>
                  <span className="text-xs text-slate-400 font-normal">/ {overallMetrics.totalCount} logged</span>
                  <span className="text-[11px] font-bold font-mono text-emerald-600 dark:text-emerald-400 ml-auto">
                    {overallMetrics.totalCount - overallMetrics.totalDelayedSubmittals} on-time
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 font-medium flex items-center justify-between">
                  <span>Avg: <strong className="font-mono text-slate-700 dark:text-slate-300">{overallMetrics.avgOverallDays} days</strong></span>
                  <span className="text-slate-400 font-normal">Completed reviews</span>
                </div>
              </div>

              {/* Pending Queue / In Review */}
              <div className="p-3.5 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Active Review Queue
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-200 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-mono">
                    {overallMetrics.pendingOverdueCount > 0 ? `${overallMetrics.pendingOverdueCount} Overdue` : 'On Track'}
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black font-mono text-amber-900 dark:text-amber-200">
                    {overallMetrics.pendingCount}
                  </span>
                  <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold">in review</span>
                  <span className="text-[11px] font-bold font-mono text-amber-700 dark:text-amber-300 ml-auto">
                    {overallMetrics.totalPendingDelayedSubmittals} delayed past target
                  </span>
                </div>
                <div className="text-[10px] text-amber-700 dark:text-amber-400 font-medium flex items-center justify-between">
                  <span>Pending Engineer certification</span>
                  <span className="text-amber-700 dark:text-amber-300 font-semibold">Active processing</span>
                </div>
              </div>
            </div>

            {/* Expanded Interactive Body */}
            {isExpanded && (
              <div className="space-y-4 pt-2">
                <div className="overflow-x-auto max-h-[550px] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs scroll-smooth">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-800 shadow-2xs">
                      <tr>
                        <th className="py-2.5 px-3.5">Submittal Criteria</th>
                        <th className="py-2.5 px-3 text-center">
                          Target SLA
                          <span className="text-[9px] font-normal text-indigo-500 block">Editable</span>
                        </th>
                        <th className="py-2.5 px-3 text-center">Actual Avg</th>
                        <th className="py-2.5 px-3.5 text-center">Compliance Status</th>
                        <th className="py-2.5 px-3 text-center">Submitted / Delayed</th>
                        <th className="py-2.5 px-2.5 text-center">Weight</th>
                        <th className="py-2.5 px-3 text-center">Deductions</th>
                        <th className="py-2.5 px-3.5 text-center">Evaluation Mark</th>
                        <th className="py-2.5 px-3 text-center">On-Time Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                      {categoryKpiStats.map((stat, sIdx) => (
                        <tr key={`stat-cat-${stat.category}-${sIdx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                          <td className="py-2.5 px-3.5 font-bold">
                            <div className="flex flex-col gap-0.5">
                              <div className="flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${
                                  stat.isComplying ? 'bg-indigo-600' : 'bg-rose-500'
                                }`}></span>
                                <span className="text-slate-900 dark:text-white font-semibold">
                                  {stat.category}
                                </span>
                              </div>
                              {stat.pmbokDomain && (
                                <div className="flex flex-wrap items-center gap-1.5 pl-4 text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                  <span className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.2 rounded border border-emerald-100 dark:border-emerald-900/50 font-medium">
                                    {stat.pmbokDomain}
                                  </span>
                                </div>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 text-center font-mono font-semibold">
                            {!effectiveReadonly ? (
                              <div className="inline-flex items-center justify-center gap-1">
                                <input
                                  type="number"
                                  min="1"
                                  max="90"
                                  value={targetOverrides[stat.category] !== undefined ? targetOverrides[stat.category] : stat.targetDays}
                                  onChange={(e) => {
                                    if (effectiveReadonly) return;
                                    const val = parseInt(e.target.value) || 1;
                                    const newOverrides = { ...targetOverrides, [stat.category]: val };
                                    const updatedConsultant: SupervisionConsultantInfo = {
                                      ...consultant,
                                      targetOverrides: newOverrides
                                    };
                                    if (onUpdateConsultant) {
                                      onUpdateConsultant(updatedConsultant, `Updated ${stat.category} target SLA to ${val} days`);
                                    }
                                  }}
                                  className="w-12 px-1 py-0.5 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md font-bold text-slate-900 dark:text-white text-xs"
                                />
                                <span className="text-slate-400 text-[11px]">d</span>
                              </div>
                            ) : (
                              <span className="text-slate-500">{stat.targetDays}d</span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-center font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {stat.actualDays}d
                          </td>

                          <td className="py-2.5 px-3.5 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold font-mono inline-flex items-center gap-1 border ${
                              stat.isComplying
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                            }`}>
                              {stat.isComplying ? '✓ Complying' : '✕ Not Complying'}
                            </span>
                          </td>

                          <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                            <span className="font-bold text-slate-800 dark:text-slate-200">{stat.totalSubmittals}</span>
                            <span className="text-slate-400 mx-1">/</span>
                            <span className={stat.delayedCount > 0 ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-emerald-600 dark:text-emerald-400 font-semibold'}>
                              {stat.delayedCount} delayed
                            </span>
                          </td>

                          <td className="py-2.5 px-2.5 text-center font-mono font-semibold text-slate-600 dark:text-slate-300">
                            {stat.weightPct}%
                          </td>

                          <td className="py-2.5 px-3 text-center font-mono">
                            {stat.deduction > 0 ? (
                              <span 
                                title={`Deduction formula: (${stat.delayedCount} delayed ÷ ${stat.totalSubmittals} submitted) × ${stat.weightPct}% = -${stat.deduction.toFixed(2)} pts`}
                                className="text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-950/50 px-1.5 py-0.5 rounded border border-rose-200 dark:border-rose-900 cursor-help"
                              >
                                -{stat.deduction.toFixed(2)}
                              </span>
                            ) : (
                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">
                                0.00 (Full)
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-3.5 text-center font-mono font-black text-xs">
                            <span className={`${
                              stat.earnedScore === stat.weightPct
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : stat.earnedScore >= stat.weightPct * 0.75
                                ? 'text-indigo-600 dark:text-indigo-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}>
                              {stat.earnedScore.toFixed(2)}
                            </span>
                            <span className="text-slate-400 text-[10px] font-normal"> / {stat.weightPct}</span>
                          </td>

                          <td className="py-2.5 px-3 text-center font-bold">
                            <div className="flex items-center justify-center gap-1.5">
                              <div className="w-12 bg-slate-200 dark:bg-slate-700 rounded-full h-1.5 overflow-hidden">
                                <motion.div
                                  initial={{ width: 0 }}
                                  whileInView={{ width: `${stat.onTimePct}%` }}
                                  viewport={{ once: true }}
                                  transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                                  className={`h-1.5 rounded-full ${
                                    stat.onTimePct >= 90 ? 'bg-emerald-500' : stat.onTimePct >= 70 ? 'bg-indigo-500' : 'bg-rose-500'
                                  }`}
                                />
                              </div>
                              <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                                {stat.onTimePct.toFixed(0)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>

                    <tfoot className="bg-slate-100/90 dark:bg-slate-800/95 font-bold border-t-2 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white">
                      <tr>
                        <td className="py-3 px-3.5 font-black uppercase text-[11px] text-slate-900 dark:text-white">
                          Total / Performance Matrix
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-slate-500">
                          —
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-black text-indigo-600 dark:text-indigo-400">
                          {overallMetrics.avgOverallDays}d avg
                        </td>
                        <td className="py-3 px-3.5 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black font-mono uppercase tracking-wide border ${
                            overallMetrics.totalEarnedScore >= 80
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300'
                          }`}>
                            {overallMetrics.totalEarnedScore >= 80 ? '✓ Compliant Portfolio' : '⚠ Attention Required'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-xs">
                          <span className="text-slate-900 dark:text-white font-bold">{overallMetrics.totalCount}</span>
                          <span className="text-slate-400 mx-1">/</span>
                          <span className={overallMetrics.totalDelayedSubmittals > 0 ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-emerald-600'}>
                            {overallMetrics.totalDelayedSubmittals} delayed
                          </span>
                        </td>
                        <td className="py-3 px-2.5 text-center font-mono font-bold text-slate-800 dark:text-slate-100">
                          {overallMetrics.totalWeight}%
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-black text-rose-600 dark:text-rose-400">
                          -{overallMetrics.totalDeductions.toFixed(2)} pts
                        </td>
                        <td className="py-3 px-3.5 text-center font-mono font-black text-sm text-emerald-600 dark:text-emerald-400">
                          {overallMetrics.totalEarnedScore.toFixed(2)} / {overallMetrics.totalWeight}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-slate-800 dark:text-slate-200">
                          {overallMetrics.complianceRate.toFixed(1)}%
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        }
        evaluationMatrix={
          <div className="space-y-4">
            <div className="flex items-center gap-2 mb-2">
              <Award className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <h4 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                🏆 Section 2 Supervision Consultant Performance Evaluation Criteria
              </h4>
            </div>
            <ComprehensiveConsultantEvaluationMatrixView
              project={project}
              consultant={
                isViewingHistorical && historicalConsultant
                  ? {
                      ...consultant,
                      ...historicalConsultant,
                      associationType: (historicalConsultant.associationType as SupervisionConsultantInfo['associationType']) ?? consultant.associationType,
                      performanceRating: (historicalConsultant.performanceRating as SupervisionConsultantInfo['performanceRating']) ?? consultant.performanceRating,
                      contractSignDate: consultant.contractSignDate,
                      originalCompletionDate: historicalConsultant.originalCompletionDate ?? consultant.originalCompletionDate,
                      originalFeeEtb: historicalConsultant.originalFeeEtb ?? consultant.originalFeeEtb,
                      personnel: historicalConsultant.personnel ?? [],
                      invoices: historicalConsultant.invoices ?? []
                    }
                  : consultant
              }
              onUpdateConsultant={onUpdateConsultant}
              isReadonly={effectiveReadonly}
              isAdmin={isAdmin || isEraUser || isContractorUser}
              isMasterAdmin={isMasterAdminRole}
              currentUser={currentUser}
              submittalsList={submittalsList}
              onScoreChange={setLivePillar2Score}
              selectedEvalMonthYYYYMM={selectedEvalMonthYYYYMM}
              selectedEvalMonthLabel={selectedEvalMonthLabel}
              isSelectedMonthLocked={isSelectedMonthLocked}
              lockMetadataLabel={
                activeMonthEval?.approvedBy || matchingGradingRec?.approvedBy
                  ? `Approved & Locked by ${activeMonthEval?.approvedBy || matchingGradingRec?.approvedBy}.`
                  : undefined
              }
              onSaveMonthlyEvaluation={handleSaveMonthlyEvaluationFromMatrix}
            />
          </div>
        }
      />

      {/* Target Settings & Weightages Modal */}
      <AnimatePresence>
        {isTargetSettingsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Settings2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  <h4 className="text-base font-bold text-slate-900 dark:text-white">
                    {isMasterAdminRole && !effectiveReadonly
                      ? 'Consultant Evaluation Criteria & Target SLA Weights'
                      : 'Consultant Evaluation Criteria & Target SLA Weights (Contract Benchmark)'}
                  </h4>
                </div>
                <button
                  onClick={() => setIsTargetSettingsOpen(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-slate-500">
                {isMasterAdminRole && !effectiveReadonly
                  ? 'Configure baseline response deadlines (in calendar days) and percentage weight distribution for consultant evaluation. The sum of all weights should equal 100%.'
                  : 'Official contract response deadlines (in calendar days) and percentage weight distribution for consultant evaluation benchmarked across PMBOK project supervision domains.'}
              </p>

              {/* Weight Distribution Balance Bar */}
              {(() => {
                const sumWeight = editCriteriaForm.reduce((s, c) => s + (c.weightPct || 0), 0);
                return (
                  <div className={`p-2.5 rounded-xl border text-xs flex items-center justify-between font-bold ${
                    sumWeight === 100
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                  }`}>
                    <span>Total Weight Allocated:</span>
                    <span className="font-mono text-sm">{sumWeight}% / 100% {sumWeight === 100 ? '✓ Balanced' : '⚠️ Adjust to 100%'}</span>
                  </div>
                );
              })()}

              <div className="space-y-2.5">
                {editCriteriaForm.map((crit, idx) => (
                  <div
                    key={crit.id || `crit_form_${idx}`}
                    className="flex items-center gap-2 p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <div className="flex-1 font-bold text-slate-800 dark:text-slate-200">
                      {crit.name}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-slate-400 text-[10px]">Target:</span>
                      <input
                        type="number"
                        min="1"
                        max="90"
                        disabled={!isMasterAdminRole || effectiveReadonly}
                        value={crit.targetDays}
                        onChange={(e) => {
                          const val = parseInt(e.target.value) || 1;
                          const updated = [...editCriteriaForm];
                          updated[idx] = { ...updated[idx], targetDays: val };
                          setEditCriteriaForm(updated);
                        }}
                        className={`w-14 px-1.5 py-1 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-xs ${
                          !isMasterAdminRole || effectiveReadonly ? 'opacity-70 cursor-not-allowed' : ''
                        }`}
                      />
                      <span className="text-slate-400 text-[10px]">days</span>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-slate-400 text-[10px]">Weight:</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        disabled={!isMasterAdminRole || effectiveReadonly}
                        value={crit.weightPct}
                        onChange={(e) => {
                          const val = parseInt(e.target.value) || 0;
                          const updated = [...editCriteriaForm];
                          updated[idx] = { ...updated[idx], weightPct: val };
                          setEditCriteriaForm(updated);
                        }}
                        className={`w-14 px-1.5 py-1 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-xs ${
                          !isMasterAdminRole || effectiveReadonly ? 'opacity-70 cursor-not-allowed' : ''
                        }`}
                      />
                      <span className="text-slate-400 text-[10px]">%</span>
                    </div>

                    {isMasterAdminRole && !effectiveReadonly && editCriteriaForm.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditCriteriaForm(editCriteriaForm.filter((_, i) => i !== idx));
                        }}
                        className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                        title="Remove criterion"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}

                {/* Add New Criterion Row (Master Admin Only) */}
                {isMasterAdminRole && !effectiveReadonly && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="text-[11px] font-bold text-slate-500">Add Custom Submittal Type:</div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="e.g. Environmental Clearance"
                        value={newCritName}
                        onChange={(e) => setNewCritName(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl"
                      />
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="1"
                          max="90"
                          placeholder="Days"
                          value={newCritTarget}
                          onChange={(e) => setNewCritTarget(parseInt(e.target.value) || 1)}
                          className="w-14 px-1.5 py-1.5 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-xs"
                        />
                        <span className="text-slate-400 text-[11px]">d</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          placeholder="Weight"
                          value={newCritWeight}
                          onChange={(e) => setNewCritWeight(parseInt(e.target.value) || 0)}
                          className="w-14 px-1.5 py-1.5 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-xs"
                        />
                        <span className="text-slate-400 text-[11px]">%</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newCritName.trim()) {
                          alert('Please enter a valid criterion name.');
                          return;
                        }
                        const newItem: EvaluationCriteriaItem = {
                          id: `crit_${Date.now()}`,
                          name: newCritName.trim(),
                          targetDays: newCritTarget,
                          weightPct: newCritWeight
                        };
                        setEditCriteriaForm([...editCriteriaForm, newItem]);
                        setNewCritName('');
                        setNewCritTarget(7);
                        setNewCritWeight(10);
                      }}
                      className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition shadow-xs cursor-pointer"
                    >
                      Add Criterion to Evaluation Matrix
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsTargetSettingsOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  {isMasterAdminRole && !effectiveReadonly ? 'Cancel' : 'Close'}
                </button>
                {isMasterAdminRole && !effectiveReadonly && (
                  <button
                    type="button"
                    onClick={() => {
                      if (effectiveReadonly) return;
                      const updatedOverrides: Record<string, number> = {};
                      editCriteriaForm.forEach(c => {
                        updatedOverrides[c.name] = c.targetDays;
                      });
                      const updatedConsultant: SupervisionConsultantInfo = {
                        ...consultant,
                        evaluationCriteria: editCriteriaForm,
                        targetOverrides: updatedOverrides
                      };
                      if (onUpdateConsultant) {
                        onUpdateConsultant(updatedConsultant, 'Updated evaluation criteria, target SLA days, and weightage percentages');
                      }
                      setIsTargetSettingsOpen(false);
                    }}
                    className="px-5 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs cursor-pointer"
                  >
                    Save Criteria & Weightages
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
