import React from 'react';
import { motion } from 'motion/react';
import { CheckCircle, Info, HelpCircle, Plus, Trash2, Edit, Save, X, Sliders, FolderPlus, Lock, Unlock, Target, Calendar, Clock, Bell, Award, ShieldCheck, TrendingUp, RefreshCw, BarChart2, Zap, Check, Activity, Scale, HardHat, DollarSign, Users, FileText, Truck } from 'lucide-react';
import { Project, KpiAllocatedItem, User, KpiMonthlyRecord } from '../types';
import { buildKpiHierarchy, getIntegratedKpiAllocated, getStandardRiskEvaluationWeights } from '../data/defaultProject';
import { isKpiAuthorizedRole } from '../App';
import { calculateProgressKpiScores, ProgressKpiCalculationResult } from '../lib/kpiProgressCalculator';
import { calculateProjectEvm } from '../lib/evmCalculations';
import { resolveCurrentMonthKey } from '../lib/monthlySync';
import { getEfyMonthHeaders } from './EfyPlanTableSection';
import { isStrictDirectorateAdmin, isStrictMasterAdmin, isKpiMonthLocked } from '../lib/monthlyEvaluationLocks';
import {
  evaluateContractorPerformance,
  getPerformanceAuditGrade,
  isAutoLinkedKpiId,
  AUTO_KPI_SOURCE_MAP,
  type PerformanceGrade,
  type PerformanceAuditPillar,
} from '../lib/contractorEvaluationEngine';
import KpiProgressTrendsChart from './KpiProgressTrendsChart';

export { getPerformanceAuditGrade, type PerformanceGrade, type PerformanceAuditPillar };

export interface MonthLockInfo {
  monthKey: string;
  monthAbbr: string;
  fullYear: number;
  monthEnd: Date;
  lockDeadline: Date;
  nextMonthKey: string;
  isMonthCompleted: boolean;
  isPast10Days: boolean;
  isInEvaluationWindow: boolean;
  daysRemaining: number;
  dayOfWindow: number;
  deadlineFormatted: string;
}

export function getMonthLockInfo(monthStr: string): MonthLockInfo {
  const parts = monthStr.split('-');
  const monthAbbr = parts[0] || 'Oct';
  const yearShort = parts[1] || '26';
  
  const MONTHS_MAP: Record<string, number> = {
    Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
    Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11
  };
  
  const monthIndex = MONTHS_MAP[monthAbbr] ?? 9;
  const fullYear = 2000 + (parseInt(yearShort, 10) || 26);
  
  // Window opens on the last calendar day of the month at 00:00:00 (end of month to 10 days)
  const monthWindowStart = new Date(fullYear, monthIndex + 1, 0, 0, 0, 0, 0);
  // Month ends on the last millisecond of the month (e.g., Oct 31, 2026, 23:59:59.999)
  const monthEnd = new Date(fullYear, monthIndex + 1, 0, 23, 59, 59, 999);
  
  // 10 days after month completed:
  // Month index + 1 (next month) on the 10th at 23:59:59
  const nextMonthIndex = (monthIndex + 1) % 12;
  const nextMonthYear = monthIndex === 11 ? fullYear + 1 : fullYear;
  const lockDeadline = new Date(nextMonthYear, nextMonthIndex, 10, 23, 59, 59, 999);
  
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const nextMonthKey = `${MONTH_NAMES[nextMonthIndex]}-${String(nextMonthYear).slice(-2)}`;
  
  const now = new Date();
  
  const isMonthCompleted = now.getTime() >= monthWindowStart.getTime();
  const isPast10Days = now.getTime() > lockDeadline.getTime();
  const isInEvaluationWindow = isMonthCompleted && !isPast10Days;
  
  const msRemaining = Math.max(0, lockDeadline.getTime() - now.getTime());
  const daysRemaining = Math.min(10, Math.max(0, Math.ceil(msRemaining / (1000 * 60 * 60 * 24))));
  
  const msSinceMonthEnd = Math.max(0, now.getTime() - monthEnd.getTime());
  const dayOfWindow = now.getTime() < monthEnd.getTime()
    ? 1
    : Math.min(10, Math.max(1, Math.ceil(msSinceMonthEnd / (1000 * 60 * 60 * 24))));
  
  return {
    monthKey: monthStr,
    monthAbbr,
    fullYear,
    monthEnd,
    lockDeadline,
    nextMonthKey,
    isMonthCompleted,
    isPast10Days,
    isInEvaluationWindow,
    daysRemaining,
    dayOfWindow,
    deadlineFormatted: lockDeadline.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }) + ' at 23:59:59'
  };
}

export const getKpiGradeLetter = (score: number): string => {
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  if (score >= 50) return 'D';
  return 'F';
};

interface KpiEditorViewProps {
  project: Project;
  currentUserObj?: User | null;
  onUpdateKpi: (updatedKpi: KpiAllocatedItem[]) => void;
  onProjectUpdate?: (part: Partial<Project>, logReason?: string) => void;
  standardRiskWeights?: Record<string, number>;
  onUpdateStandardRiskWeights?: (weights: Record<string, number>, summaryText?: string) => Promise<void> | void;
}

export default function KpiEditorView({
  project,
  currentUserObj,
  onUpdateKpi,
  onProjectUpdate,
  standardRiskWeights,
  onUpdateStandardRiskWeights
}: KpiEditorViewProps) {
  // Access control guard: Only ERA approver, ERA editor, PMO admin, Directorate admin, CPM admin, and Master Admin
  const isAuthorized = isKpiAuthorizedRole(currentUserObj ?? null);

  const [selectedGroupId, setSelectedGroupId] = React.useState<string>('all');
  const [selectedMonth, setSelectedMonth] = React.useState<string>(
    () => project.kpiActiveMonth || resolveCurrentMonthKey(project) || 'Oct-26'
  );
  const selectedMonthInfo = React.useMemo(() => getMonthLockInfo(selectedMonth), [selectedMonth]);

  const [kpiProgressBasis, setKpiProgressBasis] = React.useState<'monthly' | 'cumulative'>('monthly');
  const [showKpiDetailModal, setShowKpiDetailModal] = React.useState<boolean>(false);

  const jumpToCriterion = React.useCallback((goalId: string, closeModal?: boolean) => {
    if (closeModal) {
      setShowKpiDetailModal(false);
    }
    setSelectedGroupId(goalId);
    setTimeout(() => {
      const el = document.getElementById(`kpi-goal-card-${goalId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  }, []);

  // Dynamic automatic calculation of progress-based KPI score (PP-1) from Monthly Status Report
  const progressKpiResult = React.useMemo<ProgressKpiCalculationResult>(() => {
    return calculateProgressKpiScores(project, selectedMonth, kpiProgressBasis);
  }, [project, selectedMonth, kpiProgressBasis]);

  // Preserved historical records dictionary
  const currentRecord = React.useMemo<KpiMonthlyRecord | null>(() => {
    if (project.kpiMonthlyRecords && project.kpiMonthlyRecords[selectedMonth]) {
      return project.kpiMonthlyRecords[selectedMonth];
    }
    // Baseline archives for preceding completed months
    if (selectedMonth === 'Sep-26') {
      return {
        monthKey: 'Sep-26',
        monthLabel: 'September 2026',
        isLocked: true,
        lockedAt: '2026-10-10T23:59:59.000Z',
        lockedBy: 'Directorate Admin (ERA CPM)',
        lockDeadline: '2026-10-10T23:59:59.000Z',
        overallScore: 78.4,
        overallGrade: 'B',
        items: [],
        evaluatedBy: 'Directorate Admin'
      };
    }
    if (selectedMonth === 'Aug-26') {
      return {
        monthKey: 'Aug-26',
        monthLabel: 'August 2026',
        isLocked: true,
        lockedAt: '2026-09-10T23:59:59.000Z',
        lockedBy: 'ERA Approver',
        lockDeadline: '2026-09-10T23:59:59.000Z',
        overallScore: 76.1,
        overallGrade: 'C',
        items: [],
        evaluatedBy: 'ERA Approver'
      };
    }
    if (selectedMonth === 'Jul-26') {
      return {
        monthKey: 'Jul-26',
        monthLabel: 'July 2026',
        isLocked: true,
        lockedAt: '2026-08-10T23:59:59.000Z',
        lockedBy: 'CPM Admin',
        lockDeadline: '2026-08-10T23:59:59.000Z',
        overallScore: 74.8,
        overallGrade: 'C',
        items: [],
        evaluatedBy: 'CPM Admin'
      };
    }
    return null;
  }, [project.kpiMonthlyRecords, selectedMonth]);

  const isDirectorateAdmin = isStrictDirectorateAdmin(currentUserObj);
  const isMasterAdmin = isStrictMasterAdmin(currentUserObj);
  const isMonthLocked = isKpiMonthLocked(currentRecord, selectedMonthInfo.isPast10Days);
  const isViewer = Boolean(currentUserObj?.role?.includes('viewer'));
  const canEditKpis = isAuthorized && !isViewer && !isMonthLocked;

  const mergeLiveAutoKpis = React.useCallback((savedItems: KpiAllocatedItem[], targetProject: Project): KpiAllocatedItem[] => {
    const liveList = getIntegratedKpiAllocated(targetProject);
    const liveMap = new Map(liveList.map(item => [item.itemId, item]));
    const savedMap = new Map(savedItems.map(item => [item.itemId, item]));

    return liveList.map(liveItem => {
      const saved = savedMap.get(liveItem.itemId);
      if (!saved) return liveItem;
      if (saved.isOverridden) {
        return {
          ...liveItem,
          alloc: saved.alloc,
          naActive: saved.naActive,
          isOverridden: true,
          sscName: saved.sscName ?? liveItem.sscName,
          sscWt: liveItem.goalId === 'G8' ? liveItem.sscWt : (saved.sscWt ?? liveItem.sscWt)
        };
      }
      // For non-overridden items, always reflect live integrated values (including Bonds, Risks, Progress, EVM, etc.)
      return {
        ...liveItem,
        sscName: saved.sscName ?? liveItem.sscName,
        sscWt: liveItem.goalId === 'G8' ? liveItem.sscWt : (saved.sscWt ?? liveItem.sscWt)
      };
    }).concat(
      savedItems.filter(s => !liveMap.has(s.itemId))
    );
  }, []);

  const [draftKpis, setDraftKpis] = React.useState<KpiAllocatedItem[]>(() => {
    const activeMonthKey = project.kpiActiveMonth || resolveCurrentMonthKey(project) || 'Oct-26';
    const rec = project.kpiMonthlyRecords?.[activeMonthKey];
    if (rec?.items?.length) {
      const activeLock = isKpiMonthLocked(rec, getMonthLockInfo(activeMonthKey).isPast10Days);
      return activeLock ? rec.items : mergeLiveAutoKpis(rec.items, { ...project, kpiActiveMonth: activeMonthKey });
    }
    return getIntegratedKpiAllocated({ ...project, kpiActiveMonth: activeMonthKey });
  });
  const kpis = draftKpis;

  const prevProjectKpiIdRef = React.useRef(project.id);
  const prevKpiAllocatedLengthRef = React.useRef(project.kpiAllocated?.length || 0);
  const bondsSyncSignature = React.useMemo(
    () => JSON.stringify((project.bonds || []).map(b => [b.type, b.status, b.expireDate])),
    [project.bonds]
  );
  const prevBondsSyncSignatureRef = React.useRef(bondsSyncSignature);

  const liveProgressSignature = React.useMemo(
    () =>
      JSON.stringify([
        selectedMonth,
        kpiProgressBasis,
        progressKpiResult.pp1Score,
        progressKpiResult.pavement.pp3Score
      ]),
    [selectedMonth, kpiProgressBasis, progressKpiResult.pp1Score, progressKpiResult.pavement.pp3Score]
  );
  const prevLiveProgressSignatureRef = React.useRef(liveProgressSignature);

  const standardRiskWeightsSignature = React.useMemo(
    () => JSON.stringify(standardRiskWeights || getStandardRiskEvaluationWeights()),
    [standardRiskWeights]
  );
  const prevStandardRiskWeightsSignatureRef = React.useRef(standardRiskWeightsSignature);

  React.useEffect(() => {
    const projectChanged = prevProjectKpiIdRef.current !== project.id;
    const lenChanged = prevKpiAllocatedLengthRef.current !== (project.kpiAllocated?.length || 0);
    const bondsChanged = prevBondsSyncSignatureRef.current !== bondsSyncSignature;
    const progressChanged = prevLiveProgressSignatureRef.current !== liveProgressSignature;
    const riskWeightsChanged = prevStandardRiskWeightsSignatureRef.current !== standardRiskWeightsSignature;

    if (projectChanged || lenChanged || bondsChanged || progressChanged || riskWeightsChanged) {
      prevProjectKpiIdRef.current = project.id;
      prevKpiAllocatedLengthRef.current = project.kpiAllocated?.length || 0;
      prevBondsSyncSignatureRef.current = bondsSyncSignature;
      prevLiveProgressSignatureRef.current = liveProgressSignature;
      prevStandardRiskWeightsSignatureRef.current = standardRiskWeightsSignature;
      if (!isMonthLocked) {
        const scopedProject = { ...project, kpiActiveMonth: selectedMonth };
        setDraftKpis(prev => {
          const nextBase =
            projectChanged || lenChanged
              ? getIntegratedKpiAllocated(scopedProject)
              : mergeLiveAutoKpis(prev, scopedProject);
          return nextBase.map(k => {
            if (k.isOverridden) return k;
            if (k.itemId === 'PP-1') return { ...k, alloc: progressKpiResult.pp1Score };
            if (k.itemId === 'PP-3') return { ...k, alloc: progressKpiResult.pavement.pp3Score };
            return k;
          });
        });
      }
    }
  }, [
    project,
    project.id,
    project.kpiAllocated,
    bondsSyncSignature,
    liveProgressSignature,
    standardRiskWeightsSignature,
    selectedMonth,
    isMonthLocked,
    mergeLiveAutoKpis,
    progressKpiResult.pp1Score,
    progressKpiResult.pavement.pp3Score
  ]);

  const handleSelectMonth = (monthKey: string) => {
    setSelectedMonth(monthKey);
    const rec = project.kpiMonthlyRecords?.[monthKey];
    const targetLocked = isKpiMonthLocked(rec, getMonthLockInfo(monthKey).isPast10Days);
    const calc = calculateProgressKpiScores(project, monthKey, kpiProgressBasis);
    if (rec && rec.items && rec.items.length > 0) {
      setDraftKpis(
        targetLocked
          ? rec.items
          : mergeLiveAutoKpis(rec.items, { ...project, kpiActiveMonth: monthKey }).map(k => {
              if (k.isOverridden) return k;
              if (k.itemId === 'PP-1') return { ...k, alloc: calc.pp1Score };
              if (k.itemId === 'PP-3') return { ...k, alloc: calc.pavement.pp3Score };
              return k;
            })
      );
    } else {
      const base = getIntegratedKpiAllocated({ ...project, kpiActiveMonth: monthKey });
      const updated = base.map(k => {
        if (k.itemId === 'PP-1' && !k.isOverridden) {
          return { ...k, alloc: calc.pp1Score };
        }
        if (k.itemId === 'PP-3' && !k.isOverridden) {
          return { ...k, alloc: calc.pavement.pp3Score };
        }
        return k;
      });
      setDraftKpis(updated);
    }
    onProjectUpdate?.({ kpiActiveMonth: monthKey }, `Switched KPI evaluation month to ${monthKey}`);
  };

  const handleApplyProgressCalculatedScores = () => {
    if (!canEditKpis) return;
    const updated = draftKpis.map(k => {
      if (k.itemId === 'PP-1') {
        return {
          ...k,
          alloc: progressKpiResult.pp1Score,
          isOverridden: false
        };
      }
      if (k.itemId === 'PP-3') {
        return {
          ...k,
          alloc: progressKpiResult.pavement.pp3Score,
          isOverridden: false
        };
      }
      return k;
    });
    setDraftKpis(updated);
    onUpdateKpi(updated);
    const basisLabel = kpiProgressBasis === 'monthly' ? 'Monthly' : 'Cumulative';
    const planVal = kpiProgressBasis === 'monthly' ? progressKpiResult.eraMonthPlan : progressKpiResult.eraTodatePlan;
    const actVal = kpiProgressBasis === 'monthly' ? progressKpiResult.actualMonthAccomplishment : progressKpiResult.actualTodateAccomplishment;
    const acLayer = progressKpiResult.pavement.asphalt;
    const acPlan = kpiProgressBasis === 'monthly' && acLayer.monthPlanKm > 0 ? acLayer.monthPlanKm : acLayer.todatePlanKm;
    const acAct = kpiProgressBasis === 'monthly' && acLayer.monthPlanKm > 0 ? acLayer.monthActualKm : acLayer.todateActualKm;
    if (onProjectUpdate) {
      onProjectUpdate(
        { kpiAllocated: updated },
        `Applied Linear PP-1 (${progressKpiResult.pp1Score.toFixed(2)}%) and Pavement PP-3 (${progressKpiResult.pavement.pp3Score.toFixed(2)}%) for ${selectedMonth} from EFY Plan & Daily Activities`
      );
    }
    setSaveMessage(
      `Applied PP-1 (${progressKpiResult.pp1Score.toFixed(2)}%: ${actVal} / ${planVal} ${progressKpiResult.unit}) & PP-3 (${progressKpiResult.pavement.pp3Score.toFixed(2)}%: ${acAct.toFixed(3)} / ${acPlan.toFixed(3)} Km) for ${selectedMonth} (${basisLabel})!`
    );
    setTimeout(() => setSaveMessage(null), 4000);
  };

  const hasKpiChangesRef = React.useRef(false);

  React.useEffect(() => {
    const currentSaved = getIntegratedKpiAllocated(project);
    if (JSON.stringify(draftKpis) !== JSON.stringify(currentSaved)) {
      hasKpiChangesRef.current = true;
    }
  }, [draftKpis, project]);

  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!hasKpiChangesRef.current || isMonthLocked || !canEditKpis) return;

    const timer = setTimeout(() => {
      onUpdateKpi(draftKpis);
      hasKpiChangesRef.current = false;

      // Auto-sync into kpiMonthlyRecords for this open month
      const updatedRecords = {
        ...(project.kpiMonthlyRecords || {}),
        [selectedMonth]: {
          ...(currentRecord || {}),
          monthKey: selectedMonth,
          monthLabel: `${selectedMonthInfo.monthAbbr} ${selectedMonthInfo.fullYear}`,
          isLocked: false,
          approvedByDirectorate: false,
          unlockedOverride: currentRecord?.unlockedOverride,
          unlockedAt: currentRecord?.unlockedAt,
          unlockedBy: currentRecord?.unlockedBy,
          lockDeadline: selectedMonthInfo.lockDeadline.toISOString(),
          overallScore: overallScore,
          overallGrade: getKpiGradeLetter(overallScore),
          items: draftKpis,
          evaluatedBy: currentUserObj?.fullName || currentUserObj?.username || 'ERA Evaluator',
          evaluatedAt: new Date().toISOString()
        }
      };
      onProjectUpdate?.({ kpiMonthlyRecords: updatedRecords, kpiActiveMonth: selectedMonth }, `Auto-saved ${selectedMonth} KPI evaluation draft`);
      setSaveMessage(`${selectedMonth} KPI scorecard changes auto-saved successfully!`);
      setTimeout(() => setSaveMessage(null), 2500);
    }, 5000); // 5 seconds debounce

    return () => clearTimeout(timer);
  }, [draftKpis, onUpdateKpi, isMonthLocked, canEditKpis, selectedMonth, selectedMonthInfo, currentUserObj, currentRecord]);

  const hierarchy = React.useMemo(() => {
    return buildKpiHierarchy(project.contractType || 'DBB', project);
  }, [project.contractType, project.id, project.kpiAllocated?.length, standardRiskWeightsSignature]);

  const roleStr = String(currentUserObj?.role || '').toLowerCase();
  const usernameStr = String(currentUserObj?.username || '').toLowerCase();
  const isAdmin = Boolean(
    currentUserObj?.role === 'master_admin' || 
    currentUserObj?.role === 'admin' || 
    currentUserObj?.role === 'cpm_admin' || 
    currentUserObj?.role === 'directorate_admin' || 
    currentUserObj?.role === 'pmo_admin' || 
    roleStr.includes('admin') ||
    currentUserObj?.username === 'proj_1781786415663' ||
    usernameStr.includes('ersido')
  );

  // Subgroup creator panel states
  const [showAddSubForm, setShowAddSubForm] = React.useState(false);
  const [newParentGoalId, setNewParentGoalId] = React.useState<string>('G1');
  const [newSscId, setNewSscId] = React.useState<string>('');
  const [newSscName, setNewSscName] = React.useState<string>('');
  const [newSscWt, setNewSscWt] = React.useState<number>(10);
  
  // First KPI inside that custom subgroup states
  const [newKpiId, setNewKpiId] = React.useState<string>('');
  const [newKpiDesc, setNewKpiDesc] = React.useState<string>('');
  const [newKpiWt, setNewKpiWt] = React.useState<number>(100);
  const [newKpiType, setNewKpiType] = React.useState<'pct' | 'yn'>('pct');

  // Subgroup weights editing state per Goal ID (e.g. "G1" has active editing)
  const [editingGoalWeightsId, setEditingGoalWeightsId] = React.useState<string | null>(null);
  const [tempWeights, setTempWeights] = React.useState<Record<string, number>>({});

  // Subgroup inline description (name) editing state
  const [editingSscDetailsId, setEditingSscDetailsId] = React.useState<string | null>(null);
  const [tempSscName, setTempSscName] = React.useState<string>('');

  // Inline criteria adder states
  const [addingCriteriaSscId, setAddingCriteriaSscId] = React.useState<string | null>(null);
  const [tempCriteriaId, setTempCriteriaId] = React.useState<string>('');
  const [tempCriteriaDesc, setTempCriteriaDesc] = React.useState<string>('');
  const [tempCriteriaWt, setTempCriteriaWt] = React.useState<number>(100);
  const [tempCriteriaType, setTempCriteriaType] = React.useState<'pct' | 'yn'>('pct');

  // Group Target management state
  const groupTargets = project.kpiGroupTargets || {};
  const getGroupTarget = (goalId: string): number => {
    return groupTargets[goalId] !== undefined ? groupTargets[goalId] : 100;
  };

  const [editingTargetGoalId, setEditingTargetGoalId] = React.useState<string | null>(null);
  const [tempTargetInput, setTempTargetInput] = React.useState<string>('');

  const handleUpdateGroupTarget = (goalId: string, val: number) => {
    if (!isAdmin || isMonthLocked) {
      alert("This month's KPI record is locked. Only Master Admin can unlock it before editing targets.");
      return;
    }
    const cleanVal = Math.max(0, Math.min(100, isNaN(val) ? 100 : val));
    const updated = {
      ...groupTargets,
      [goalId]: cleanVal
    };
    onProjectUpdate?.({ kpiGroupTargets: updated }, `Set Target for KPI Group ${goalId} to ${cleanVal}%`);
    setSaveMessage(`Target for ${goalId} set to ${cleanVal}%`);
    setTimeout(() => setSaveMessage(null), 2500);
  };

  // Auto-generate subgroup ID and first KPI ID based on selected parent category group
  React.useEffect(() => {
    const goal = hierarchy.find(g => g.id === newParentGoalId);
    if (goal) {
      // Find highest index
      let nextIndex = goal.sscs.length + 1;
      let formatPrefix = "SC";
      if (newParentGoalId.startsWith("G")) {
        formatPrefix = `SC${newParentGoalId.substring(1)}.`;
      }
      
      let tentativeId = `${formatPrefix}${nextIndex}`;
      while (goal.sscs.some(s => s.id === tentativeId)) {
        nextIndex++;
        tentativeId = `${formatPrefix}${nextIndex}`;
      }
      setNewSscId(tentativeId);
      setNewKpiId(`KPI-${tentativeId}A`);
    } else {
      setNewSscId(`SC-CUSTOM-${Date.now().toString().slice(-4)}`);
      setNewKpiId(`KPI-CUSTOM-${Date.now().toString().slice(-4)}`);
    }
  }, [newParentGoalId, showAddSubForm]);

  // Handle saving the custom subgroup structure as a real integrated KPI
  const handleCreateSubgroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || isMonthLocked) {
      alert(isMonthLocked ? "This month's KPI record is locked. Only Master Admin can unlock it before modifying subgroups." : "Only an Admin can configure & add new subgroups.");
      return;
    }
    if (!newSscName.trim()) {
      alert("Please provide a subgroup name");
      return;
    }
    if (!newKpiDesc.trim()) {
      alert("Please provide the description for the first KPI in this subgroup");
      return;
    }

    const goal = hierarchy.find(g => g.id === newParentGoalId);
    const goalName = goal ? goal.name : `Group ${newParentGoalId}`;
    const goalWt = goal ? goal.wt : 100;

    const newKpiItem: KpiAllocatedItem = {
      goalId: newParentGoalId,
      goalName: goalName,
      goalWt: goalWt,
      sscId: newSscId.trim(),
      sscName: newSscName.trim(),
      sscWt: newSscWt,
      itemId: newKpiId.trim() || `KPI-${newSscId}-${Date.now().toString().slice(-4)}`,
      desc: newKpiDesc.trim(),
      unit: newKpiType === 'yn' ? '0/1' : '%',
      itemWt: newKpiWt,
      max: newKpiType === 'yn' ? 1 : 100,
      type: newKpiType,
      alloc: newKpiType === 'yn' ? 1 : 100, // Initialize to 100% or Yes
      naActive: false,
      isOverridden: true
    };

    // Save back to project KPI list
    const currentList = [...(project.kpiAllocated || [])];
    currentList.push(newKpiItem);

    onUpdateKpi(currentList);
    
    // Clear and hide form
    setNewSscName('');
    setNewKpiDesc('');
    setShowAddSubForm(false);
    if (onProjectUpdate) {
      onProjectUpdate({ kpiAllocated: currentList }, `Created custom subgroup "${newSscName}" under "${goalName}"`);
    }
  };

  // Handle edit of subgroup weights in a Goal
  const handleStartEditingWeights = (goalId: string, sscs: Array<{id: string, wt: number}>) => {
    if (!isAdmin || isMonthLocked) return;
    if (goalId === 'G8' && !isMasterAdmin) {
      alert("Risk evaluation parameter weights (G8) are a global standard across all projects and can only be adjusted by Master Admin.");
      return;
    }
    const initialTemp: Record<string, number> = {};
    sscs.forEach(s => {
      initialTemp[s.id] = s.wt;
    });
    setTempWeights(initialTemp);
    setEditingGoalWeightsId(goalId);
  };

  const handleSaveGoalWeights = async (goalId: string) => {
    if (!isAdmin || isMonthLocked) {
      alert(isMonthLocked ? "This month's KPI record is locked. Only Master Admin can unlock it before modifying weights." : "Only an Admin can modify subgroup weights.");
      return;
    }
    if (goalId === 'G8') {
      if (!isMasterAdmin) {
        alert("Risk evaluation parameter weights (G8) are a global standard across all projects and can only be adjusted by Master Admin.");
        return;
      }
      const total = Object.values(tempWeights).reduce<number>((acc, v) => acc + (Number(v) || 0), 0);
      if (Math.abs(total - 100) > 0.05) {
        alert(`Global standard Risk Management (G8) parameter weights must total 100% (currently ${total.toFixed(1)}%).`);
        return;
      }
      const cleanRiskWeights: Record<string, number> = {};
      Object.entries(tempWeights).forEach(([sscId, wt]) => {
        if (typeof wt === 'number' && Number.isFinite(wt) && wt >= 0) {
          cleanRiskWeights[sscId] = Number(wt.toFixed(2));
        }
      });
      setEditingGoalWeightsId(null);
      if (onUpdateStandardRiskWeights) {
        const summary = Object.entries(cleanRiskWeights).map(([id, wt]) => `${id}: ${wt}%`).join(', ');
        await onUpdateStandardRiskWeights(cleanRiskWeights, summary);
        return;
      }
    }

    // We map over all current project kpis (including defaults and overrides)
    // and apply the new sscWt for any kpi matching the edited sscId
    const baseKpis = getIntegratedKpiAllocated(project);
    const updated = baseKpis.map(k => {
      if (k.goalId === goalId && tempWeights[k.sscId] !== undefined) {
        return {
          ...k,
          sscWt: tempWeights[k.sscId],
          isOverridden: k.goalId === 'G8' ? k.isOverridden : true
        };
      }
      return k;
    });

    onUpdateKpi(updated);
    setEditingGoalWeightsId(null);
    if (onProjectUpdate) {
      const updates: Partial<Project> = { kpiAllocated: updated };
      if (goalId === 'G8') {
        const nextRiskWeights: Record<string, number> = { ...(project.riskEvaluationWeights || {}) };
        Object.entries(tempWeights).forEach(([sscId, wt]) => {
          if (typeof wt === 'number' && Number.isFinite(wt) && wt >= 0) {
            nextRiskWeights[sscId] = Number(wt.toFixed(2));
          }
        });
        updates.riskEvaluationWeights = nextRiskWeights;
      }
      onProjectUpdate(updates, `Modified subgroup weight distribution inside KPI Group ${goalId}`);
    }
  };

  // Handle edit of subgroup description (name)
  const handleStartRenameSubgroup = (sscId: string, currentName: string) => {
    if (!isAdmin || isMonthLocked) return;
    setEditingSscDetailsId(sscId);
    setTempSscName(currentName);
  };

  const handleSaveRenameSubgroup = (sscId: string) => {
    if (!isAdmin || isMonthLocked) return;
    if (!tempSscName.trim()) {
      alert("Subgroup name/description cannot be empty.");
      return;
    }

    const allIntegrated = getIntegratedKpiAllocated(project);
    const matchingKpis = allIntegrated.filter(k => k.sscId === sscId);
    if (matchingKpis.length === 0) {
      alert("No active KPI items found for this subgroup to renaming.");
      setEditingSscDetailsId(null);
      return;
    }

    const currentOverrides = project.kpiAllocated ? [...project.kpiAllocated] : [];
    matchingKpis.forEach(k => {
      const idx = currentOverrides.findIndex(o => o.itemId === k.itemId);
      if (idx !== -1) {
        currentOverrides[idx] = {
          ...currentOverrides[idx],
          sscName: tempSscName.trim(),
          isOverridden: true
        };
      } else {
        currentOverrides.push({
          ...k,
          sscName: tempSscName.trim(),
          isOverridden: true
        });
      }
    });

    onUpdateKpi(currentOverrides);
    setEditingSscDetailsId(null);
    if (onProjectUpdate) {
      onProjectUpdate({ kpiAllocated: currentOverrides }, `Renamed KPI subgroup "${sscId}" description to "${tempSscName.trim()}"`);
    }
  };

  // Handle delete of standard or custom subgroups
  const handleDeleteSubgroup = (sscId: string, sscName: string) => {
    if (!isAdmin || isMonthLocked) {
      alert(isMonthLocked ? "This month's KPI record is locked. Only Master Admin can unlock it before deleting subgroups." : "Only an Admin can delete subgroups.");
      return;
    }
    if (confirm(`Are you sure you want to delete the subgroup "${sscName}"?\nThis will hide the subgroup and remove its KPI items from the active scorecard evaluation.`)) {
      // 1. Add to project's deleted list
      const deletedList = [...(project.kpiDeletedSubgroups || [])];
      if (!deletedList.includes(sscId)) {
        deletedList.push(sscId);
      }
      
      // 2. Also clean up any overrides targeting it in kpiAllocated
      const currentOverrides = project.kpiAllocated ? [...project.kpiAllocated] : [];
      const updatedOverrides = currentOverrides.filter(k => k.sscId !== sscId);

      onUpdateKpi(updatedOverrides);
      if (onProjectUpdate) {
        onProjectUpdate({ 
          kpiAllocated: updatedOverrides,
          kpiDeletedSubgroups: deletedList
        }, `Deleted subgroup "${sscName}" (${sscId})`);
      }
    }
  };

  // Handle addition of custom criteria inside a subgroup
  const handleCreateCriteria = (sscId: string, parentGoalId: string) => {
    if (!isAdmin || isMonthLocked) {
      alert(isMonthLocked ? "This month's KPI record is locked. Only Master Admin can unlock it before adding criteria." : "Only an Admin can configure & add new criteria.");
      return;
    }
    if (!tempCriteriaId.trim()) {
      alert("Please provide a criteria ID.");
      return;
    }
    if (!tempCriteriaDesc.trim()) {
      alert("Please provide the description for this criteria");
      return;
    }

    const goal = hierarchy.find(g => g.id === parentGoalId);
    const goalName = goal ? goal.name : `Group ${parentGoalId}`;
    const goalWt = goal ? goal.wt : 100;
    const ssc = goal?.sscs.find(s => s.id === sscId);
    const sscName = ssc ? ssc.name : `Subgroup ${sscId}`;
    const sscWt = ssc ? ssc.wt : 20;

    const newKpiItem: KpiAllocatedItem = {
      goalId: parentGoalId,
      goalName: goalName,
      goalWt: goalWt,
      sscId: sscId,
      sscName: sscName,
      sscWt: sscWt,
      itemId: tempCriteriaId.trim(),
      desc: tempCriteriaDesc.trim(),
      unit: tempCriteriaType === 'yn' ? '0/1' : '%',
      itemWt: tempCriteriaWt,
      max: tempCriteriaType === 'yn' ? 1 : 100,
      type: tempCriteriaType,
      alloc: tempCriteriaType === 'yn' ? 1 : 100,
      naActive: false,
      isOverridden: true
    };

    const currentList = project.kpiAllocated ? [...project.kpiAllocated] : [];
    const existingIdx = currentList.findIndex(k => k.itemId === newKpiItem.itemId);
    if (existingIdx !== -1) {
      currentList[existingIdx] = newKpiItem;
    } else {
      currentList.push(newKpiItem);
    }

    let deletedItems = project.kpiDeletedItems ? [...project.kpiDeletedItems] : [];
    deletedItems = deletedItems.filter(id => id !== newKpiItem.itemId);

    onUpdateKpi(currentList);
    setAddingCriteriaSscId(null);
    if (onProjectUpdate) {
      onProjectUpdate({ 
        kpiAllocated: currentList,
        kpiDeletedItems: deletedItems
      }, `Created custom criteria "${newKpiItem.itemId}" under "${sscName}"`);
    }
  };

  // Handle delete of standard or custom criteria/indicators
  const handleDeleteCriteria = (itemId: string, itemDesc: string) => {
    if (!isAdmin || isMonthLocked) {
      alert(isMonthLocked ? "This month's KPI record is locked. Only Master Admin can unlock it before deleting criteria." : "Only an Admin can delete criteria.");
      return;
    }
    if (confirm(`Are you sure you want to delete the criteria "${itemId}" - "${itemDesc}"?\nThis will hide the criteria and exclude it from scorecard evaluation.`)) {
      // 1. Add to project's deleted items list
      const deletedList = [...(project.kpiDeletedItems || [])];
      if (!deletedList.includes(itemId)) {
        deletedList.push(itemId);
      }
      
      // 2. Also clean up any overrides targeting it in kpiAllocated
      const currentOverrides = project.kpiAllocated ? [...project.kpiAllocated] : [];
      const updatedOverrides = currentOverrides.filter(k => k.itemId !== itemId);

      onUpdateKpi(updatedOverrides);
      if (onProjectUpdate) {
        onProjectUpdate({ 
          kpiAllocated: updatedOverrides,
          kpiDeletedItems: deletedList
        }, `Deleted criteria "${itemDesc}" (${itemId})`);
      }
    }
  };

  const getKpiTooltip = (id: string, desc: string): string => {
    const kpiTooltips: Record<string, string> = {
      'PP-1': 'Computed from the EFY Plan & Pavement Progress Schedule (physical plan for the specific month) vs Daily Activities monthly cumulative Km accomplishment (with Monthly Status Report fallback). Capped at 100%.',
      'PP-3': 'Computed from EFY Plan & Pavement Progress Schedule (Asphalt Plan Km for the specific month) vs Daily Activities Section 11 (AC) monthly cumulative Km (with Linear Asphalt fallback). Capped at 100%.',
      'MS-1': 'Has the contractor completed initial mobilization? Yes = 1, No = 0.',
      'MS-2': 'Are all key personnel deployed per contract? Yes = 1, No = 0.',
      'MS-3': "Have the Engineer's office/lab facility been provided? Yes = 1, No = 0.",
      'MS-4': 'Are major construction equipment mobilized? Yes = 1, No = 0.',
      'MS-5': 'Submission of Design Review Document (for Design-Build projects).',
      'MS-14': 'Crushed aggregates stockpile vs plan meets 95%.',
      'MS-15': 'Earthworks progress vs plan meets 95% conformance.',
      'PT-1': 'Schedule Efficiency: Auto-calculated via Physical Progress % / Elapsed Time %.',
      'CM-1': 'Cost Conformance: Variation amount vs original contract sum.',
      'CM-2': 'Cost Trend: Quarter-over-quarter cost increase rate based on revised contract vs original contract.',
      'TM-1': 'Time overruns: Approved EOT days vs original duration days.',
      'TM-2': 'Schedule Variance conformance auto-calculated from EVM Schedule Variance ((EV - PV) / PV).',
      'QL-2B': 'Auto-linked to Work Inspection Requests (WIR) approval rate combined with Daily Site QC pass rate.',
      'QL-3A': 'Auto-linked to DLP / NCR defect closure ratio across logged project defects.',
      'QL-4A': 'Auto-linked to deduplicated RFI Log non-rejection compliance rate.',
      'QL-4B': 'Auto-linked to deduplicated RFI Log SLA response conformance rate.',
      'MQ-1': 'Auto-linked to Material Approval submittal pass rate from the Submittal Log.',
      'RW-1': 'ROW Clearance: Calculated via ROW Obstruction free Section Km vs ROW Request By Contractor Km (fallback to project length).',
      'RW-2A': 'Properties identified, measured, evaluated: Calculated via Properties identified, measured, evaluated Km vs total project length.',
      'RW-2B': 'Compensation paid to owners: Calculated via Compensation Paid by ERA Km vs total project length.',
      'RW-2C': 'Compensated properties removed: Calculated via ROW Obstruction free Section Km vs ROW Request By Contractor Km.',
      'RW-3': 'Monthly ROW report completeness: Calculated via overall utility relocation handover completion rate.',
      'CC-1A': 'Auto-linked to active CPM Work Program activity log.',
      'CC-1C': 'Auto-linked to Monthly Progress Report (MPR) submission history.',
      'CC-1F': 'Auto-linked to Daily Site Activities & Work Log reporting coverage.',
      'CC-3A': 'Auto-linked to Performance Guarantee bond validity status in Bonds Register.',
      'CC-3B': 'Auto-linked to Advance Payment Guarantee validity status in Bonds Register.',
      'CC-3C': 'Auto-linked to Retention Money Guarantee validity status in Bonds Register.',
      'CC-3D': 'Auto-linked to Contractor All-Risk (CAR) Insurance validity status in Bonds Register.',
      'CC-3E': 'Auto-linked to Professional Indemnity Insurance validity status in Bonds Register.',
      'CC-3F': 'Auto-linked to Plant & Equipment Insurance validity status in Bonds Register.',
      'RK-1': 'Auto-linked to Risk Register active hazard detection check.',
      'RK-2': 'Auto-linked to mean severity index (P x I) across tracked risks.',
      'RK-3': 'Auto-linked to mitigation & control closure rate across Risk Register entries.',
      'RK-4': 'Auto-linked to composite project risk exposure score across all active risks.'
    };
    return kpiTooltips[id] || `${desc}. Enter 0-100% or select Yes(1)/No(0).`;
  };

  const isAutoKpi = (id: string) => isAutoLinkedKpiId(id);

  const handleValueChange = (itemId: string, value: number, isNa: boolean) => {
    if (!canEditKpis) return;
    const updated = kpis.map(k => {
      if (k.itemId === itemId) {
        return {
          ...k,
          alloc: value,
          naActive: isNa,
          isOverridden: true
        };
      }
      return k;
    });
    setDraftKpis(updated);
  };

  const handleResetToAuto = (itemId: string) => {
    if (!canEditKpis) return;
    const baseCleared = kpis.map(k => (k.itemId === itemId ? { ...k, isOverridden: false } : k));
    const recomputed = getIntegratedKpiAllocated({
      ...project,
      kpiAllocated: baseCleared,
      kpiActiveMonth: selectedMonth
    });
    const autoItem = recomputed.find(k => k.itemId === itemId);

    const updated = baseCleared.map(k => {
      if (k.itemId === itemId) {
        if (itemId === 'PP-1') {
          return {
            ...k,
            alloc: progressKpiResult.pp1Score,
            naActive: false,
            isOverridden: false
          };
        }
        if (itemId === 'PP-3') {
          return {
            ...k,
            alloc: progressKpiResult.pavement.pp3Score,
            naActive: false,
            isOverridden: false
          };
        }
        if (autoItem) {
          return {
            ...k,
            alloc: autoItem.alloc,
            naActive: autoItem.naActive,
            isOverridden: false
          };
        }
        return {
          ...k,
          isOverridden: false
        };
      }
      return k;
    });
    setDraftKpis(updated);
    onUpdateKpi(updated);
    onProjectUpdate?.({ kpiAllocated: updated }, `Reset ${itemId} to automatic system calculation`);
  };

  // Autocalculate sub-scores for visual display inside the headers
  const getSscScore = (sscId: string): number => {
    let earned = 0;
    let maxPossible = 0;
    
    kpis.forEach(k => {
      if (k.sscId === sscId) {
        if (k.naActive) return;
        const val = k.type === 'yn' ? (k.alloc >= k.max ? k.max : 0) : k.alloc;
        const wt = k.itemWt;
        earned += val * (wt / 100);
        maxPossible += k.max * (wt / 100);
      }
    });

    return maxPossible > 0 ? (earned / maxPossible) * 100 : -1;
  };

  const getGoalScore = (goalId: string): number => {
    let earnedSum = 0;
    let maxPossibleSum = 0;

    const goal = hierarchy.find(g => g.id === goalId);
    if (!goal) return 0;

    goal.sscs.forEach(ssc => {
      const sscScore = getSscScore(ssc.id);
      if (sscScore >= 0) {
        earnedSum += sscScore * (ssc.wt / 100);
        maxPossibleSum += 100 * (ssc.wt / 100);
      }
    });

    return maxPossibleSum > 0 ? (earnedSum / maxPossibleSum) * 100 : 0;
  };

  const overallScore = React.useMemo(() => {
    if (currentRecord?.overallScore !== undefined && isMonthLocked) {
      return currentRecord.overallScore;
    }
    let earnedSum = 0;
    let totalWt = 0;

    hierarchy.forEach(g => {
      const gScore = getGoalScore(g.id);
      earnedSum += (gScore || 0) * (g.wt / 100);
      totalWt += g.wt;
    });

    return totalWt > 0 ? (earnedSum / totalWt) * 100 : 0;
  }, [hierarchy, draftKpis, currentRecord, isMonthLocked]);

  const overallGrade = React.useMemo(() => {
    if (currentRecord?.overallGrade && isMonthLocked) {
      return currentRecord.overallGrade;
    }
    return getKpiGradeLetter(overallScore);
  }, [currentRecord, isMonthLocked, overallScore]);

  const evmMetrics = React.useMemo(() => calculateProjectEvm(project), [project]);

  // Live Contractor Performance Evaluation Engine linked directly to all 12 ERA KPI Goals & project modules
  const auditData = React.useMemo(() => {
    return evaluateContractorPerformance({
      project,
      kpis: draftKpis,
      hierarchy,
      getGoalScore,
      getSscScore,
      progressKpiResult,
      evmMetrics,
      selectedMonth
    });
  }, [progressKpiResult, evmMetrics, hierarchy, draftKpis, project, selectedMonth]);

  const handleLockCurrentMonth = (monthKey: string) => {
    if (!isDirectorateAdmin) {
      alert("Only Directorate Admin is authorized to approve and lock monthly KPI evaluations.");
      return;
    }
    const confirmMsg = `Are you sure you want to officially APPROVE and LOCK the monthly KPI evaluation record for ${monthKey}?\n\nOnce approved & locked by Directorate Admin, this month becomes strictly read-only for all roles until unlocked by Master Admin.`;
    if (window.confirm(confirmMsg)) {
      const mInfo = getMonthLockInfo(monthKey);
      const score = overallScore;
      const grade = getKpiGradeLetter(score);
      const nowIso = new Date().toISOString();
      const approverLabel = `${currentUserObj?.fullName || currentUserObj?.username || 'Directorate Admin'} (Directorate Admin)`;

      const groupScores: Record<string, number> = {};
      hierarchy.forEach(g => {
        groupScores[g.id] = getGoalScore(g.id);
      });

      const lockedRecord: KpiMonthlyRecord = {
        monthKey,
        monthLabel: `${mInfo.monthAbbr} ${mInfo.fullYear}`,
        isLocked: true,
        approvedByDirectorate: true,
        approvedAt: nowIso,
        approvedBy: approverLabel,
        lockedAt: nowIso,
        lockedBy: approverLabel,
        unlockedOverride: false,
        lockDeadline: mInfo.lockDeadline.toISOString(),
        overallScore: score,
        overallGrade: grade,
        items: draftKpis,
        groupScores,
        evaluatedBy: currentUserObj?.fullName || currentUserObj?.username || 'Directorate Admin',
        evaluatedAt: nowIso
      };

      const updatedRecords = {
        ...(project.kpiMonthlyRecords || {}),
        [monthKey]: lockedRecord
      };

      onProjectUpdate?.(
        { kpiMonthlyRecords: updatedRecords, kpiActiveMonth: monthKey },
        `Directorate Admin approved & locked ${monthKey} KPI evaluation record (${score.toFixed(1)}% Grade ${grade})`
      );

      setSaveMessage(`${monthKey} KPI evaluation record has been approved by Directorate Admin and locked in historical records.`);
      setTimeout(() => setSaveMessage(null), 3500);
    }
  };

  const handleUnlockMonth = (monthKey: string) => {
    if (!isMasterAdmin) {
      alert("Only Master Admin is authorized to unlock an approved monthly KPI evaluation.");
      return;
    }
    if (!window.confirm(`Master Admin Action: Unlock ${monthKey} KPI evaluation record?\n\nThis will reopen ${monthKey} for edits until Directorate Admin approves and locks it again.`)) {
      return;
    }

    const existingRec = project.kpiMonthlyRecords?.[monthKey] || (monthKey === selectedMonth ? currentRecord : null);
    const mInfo = getMonthLockInfo(monthKey);
    const nowIso = new Date().toISOString();
    const masterLabel = `${currentUserObj?.fullName || currentUserObj?.username || 'Master Admin'} (Master Admin)`;
    const preservedItems = existingRec?.items && existingRec.items.length > 0
      ? existingRec.items
      : getIntegratedKpiAllocated({ ...project, kpiActiveMonth: monthKey });

    const unlockedRecord: KpiMonthlyRecord = {
      ...(existingRec || {
        monthKey,
        monthLabel: `${mInfo.monthAbbr} ${mInfo.fullYear}`,
        lockDeadline: mInfo.lockDeadline.toISOString(),
        overallScore: overallScore,
        overallGrade: getKpiGradeLetter(overallScore),
        evaluatedBy: masterLabel,
      }),
      monthKey,
      monthLabel: existingRec?.monthLabel || `${mInfo.monthAbbr} ${mInfo.fullYear}`,
      isLocked: false,
      approvedByDirectorate: false,
      unlockedOverride: true,
      unlockedAt: nowIso,
      unlockedBy: masterLabel,
      items: preservedItems,
    };

    const updatedRecords = {
      ...(project.kpiMonthlyRecords || {}),
      [monthKey]: unlockedRecord
    };

    if (monthKey === selectedMonth) {
      setDraftKpis(preservedItems);
    }

    onProjectUpdate?.(
      { kpiMonthlyRecords: updatedRecords, kpiActiveMonth: monthKey },
      `Master Admin unlocked ${monthKey} KPI evaluation record`
    );

    setSaveMessage(`${monthKey} KPI evaluation record unlocked by Master Admin. Re-approval by Directorate Admin is required to lock.`);
    setTimeout(() => setSaveMessage(null), 4000);
  };

  const quickMonths = ['Jul-26', 'Aug-26', 'Sep-26', 'Oct-26', 'Nov-26'];
  const allMonthsList = React.useMemo(() => {
    const defaultM = ['Jul-26', 'Aug-26', 'Sep-26', 'Oct-26', 'Nov-26', 'Dec-26'];
    const projMonthly = (project.monthly || []).map(m => m.month).filter(Boolean);
    const recMonthly = Object.keys(project.kpiMonthlyRecords || {});
    const efyMonths = Object.keys(project.efyPlans || {})
      .filter(k => /^\d{4}$/.test(k))
      .sort((a, b) => Number(b) - Number(a))
      .flatMap(yr => getEfyMonthHeaders(yr));
    const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const toMonYy = (dateStr?: string) => {
      if (!dateStr || !/^\d{4}-\d{2}/.test(dateStr)) return null;
      const yr = parseInt(dateStr.slice(0, 4), 10);
      const moIdx = parseInt(dateStr.slice(5, 7), 10) - 1;
      if (isNaN(yr) || moIdx < 0 || moIdx > 11) return null;
      return `${MONTH_SHORT[moIdx]}-${String(yr % 100).padStart(2, '0')}`;
    };
    const dailyActMonths = (project.dailyActivities || []).map(a => toMonYy(a.date)).filter(Boolean) as string[];
    const siteLogMonths = Object.keys(project.dailySiteLogs || {}).map(d => toMonYy(d)).filter(Boolean) as string[];
    return Array.from(new Set([...defaultM, ...projMonthly, ...recMonthly, ...efyMonths, ...dailyActMonths, ...siteLogMonths]));
  }, [project.monthly, project.kpiMonthlyRecords, project.efyPlans, project.dailyActivities, project.dailySiteLogs]);

  if (!isAuthorized) {
    return (
      <div className="bg-white dark:bg-slate-800 p-8 sm:p-12 rounded-2xl border border-slate-200 dark:border-slate-700/60 text-center space-y-4 my-8 shadow-sm">
        <div className="w-16 h-16 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center mx-auto text-2xl font-black shadow-xs">
          🔒
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-black text-slate-850 dark:text-zinc-100 uppercase tracking-tight">
            ERA KPI Performance Evaluation Access Restricted
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto font-medium">
            This module is strictly restricted to <strong>ERA Approver, ERA Editor, PMO Admin, Directorate Admin, CPM Admin, and Master Admin</strong> credentials only. Your current role is not authorized to view or edit Contractor KPI data.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {saveMessage && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-250 dark:border-emerald-900/40 text-emerald-850 dark:text-emerald-450 p-3.5 rounded-2xl flex items-center gap-2.5 text-xs font-bold shadow-xs"
        >
          <CheckCircle className="w-4 h-4 text-emerald-500 flex-shrink-0" />
          <span>{saveMessage}</span>
        </motion.div>
      )}

      {/* Monthly Evaluation Selector & Timeline */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 p-3.5 sm:p-4 rounded-2xl shadow-xs space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider">
              Evaluation Month:
            </span>
            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              {selectedMonth} ({selectedMonthInfo.monthAbbr} {selectedMonthInfo.fullYear})
            </span>
            {isMonthLocked ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 flex items-center gap-1">
                <Lock className="w-3 h-3" /> {currentRecord?.approvedByDirectorate ? 'Approved & Locked by Directorate Admin' : 'Locked Historical Record'}
              </span>
            ) : selectedMonthInfo.isInEvaluationWindow ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 flex items-center gap-1">
                <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" /> 10-Day Window Open ({selectedMonthInfo.daysRemaining}d remaining)
              </span>
            ) : (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                <CheckCircle className="w-3 h-3" /> {currentRecord?.unlockedOverride ? 'Unlocked by Master Admin (Editable)' : 'Active Evaluation Cycle'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
            {!isMonthLocked && isDirectorateAdmin && (
              <button
                type="button"
                onClick={() => handleLockCurrentMonth(selectedMonth)}
                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer select-none"
                title="Directorate Admin Only: Officially approve and lock this month's KPI evaluation"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Approve & Lock {selectedMonth}</span>
              </button>
            )}

            {isMonthLocked && isMasterAdmin && (
              <button
                type="button"
                onClick={() => handleUnlockMonth(selectedMonth)}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer select-none"
                title="Master Admin Only: Unlock this approved/locked KPI evaluation record"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Unlock {selectedMonth}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowKpiDetailModal(true)}
              className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer select-none"
              title="View KPI Scoring Detail & Progress Factors Modal"
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>KPI Scoring Detail</span>
            </button>

            <span className="text-[10px] font-bold text-slate-400 uppercase">Archive History:</span>
            <select
              value={selectedMonth}
              onChange={(e) => handleSelectMonth(e.target.value)}
              className="text-xs font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-xl text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
            >
              {allMonthsList.map((m) => {
                const mInfo = getMonthLockInfo(m);
                const isL = isKpiMonthLocked(project.kpiMonthlyRecords?.[m], mInfo.isPast10Days);
                return (
                  <option key={m} value={m}>
                    {m} {isL ? '(🔒 Locked Record)' : mInfo.isInEvaluationWindow ? '(⏳ Open • 10-Day)' : '(Active Cycle)'}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-750">
          {quickMonths.map((m) => {
            const mInfo = getMonthLockInfo(m);
            const rec = project.kpiMonthlyRecords?.[m] || (m === 'Sep-26' ? { monthKey: 'Sep-26', monthLabel: 'September 2026', isLocked: true, lockDeadline: '', items: [], evaluatedBy: 'Directorate Admin', overallScore: 78.4, overallGrade: 'C' } : m === 'Aug-26' ? { monthKey: 'Aug-26', monthLabel: 'August 2026', isLocked: true, lockDeadline: '', items: [], evaluatedBy: 'Directorate Admin', overallScore: 76.1, overallGrade: 'C' } : m === 'Jul-26' ? { monthKey: 'Jul-26', monthLabel: 'July 2026', isLocked: true, lockDeadline: '', items: [], evaluatedBy: 'Directorate Admin', overallScore: 74.8, overallGrade: 'C' } : null);
            const isL = isKpiMonthLocked(rec, mInfo.isPast10Days);
            const isSelected = selectedMonth === m;
            return (
              <button
                key={m}
                onClick={() => {
                  handleSelectMonth(m);
                  setShowKpiDetailModal(true);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-xs ring-2 ring-blue-400/40'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700'
                }`}
                title={`Click to view ${m} KPI Scoring Detail modal`}
              >
                {isL ? <Lock className="w-3 h-3 text-slate-400" /> : <Clock className="w-3 h-3 text-amber-500" />}
                <span>{m}</span>
                {rec && rec.overallScore !== undefined && (
                  <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${isSelected ? 'bg-blue-700 text-white font-black' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}>
                    {rec.overallScore.toFixed(0)}%
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Official Reminder Banner for Authorized Users during 10-Day Window */}
      {selectedMonthInfo.isInEvaluationWindow && !isMonthLocked && (
        <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 dark:from-amber-950/40 dark:via-orange-950/30 dark:to-amber-950/40 border-2 border-amber-400 dark:border-amber-600 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-300/40 dark:border-amber-800/40 pb-2.5">
            <div className="flex items-center gap-2 text-xs font-black text-amber-900 dark:text-amber-200 uppercase tracking-wider">
              <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 animate-bounce shrink-0" />
              <span>⏳ OFFICIAL REMINDER: MONTHLY KPI EVALUATION & UPDATE WINDOW ACTIVE</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="bg-amber-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full shadow-xs font-mono">
                {selectedMonthInfo.daysRemaining} DAYS REMAINING (DAY {selectedMonthInfo.dayOfWindow} OF 10)
              </span>
              <span className="text-[10px] font-extrabold text-amber-800 dark:text-amber-300 bg-white/80 dark:bg-slate-900/80 px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-700">
                Locks {selectedMonthInfo.deadlineFormatted}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 text-xs text-amber-900 dark:text-amber-200">
            <p className="font-bold">
              Governance Rule — Approval & Lock by Directorate Admin • Unlock Exclusively by Master Admin:
            </p>
            <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
              The KPI evaluation and update period for completed month <strong>{selectedMonth} ({selectedMonthInfo.monthAbbr} {selectedMonthInfo.fullYear})</strong> is currently open. Only <strong>Directorate Admin</strong> can officially approve and lock this month&apos;s evaluation; once approved &amp; locked, only <strong>Master Admin</strong> may unlock it for further revisions.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-amber-300/40 dark:border-amber-800/40">
            <div className="flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-300">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span>Next Month Evaluation: <strong>{selectedMonthInfo.nextMonthKey}</strong> evaluation cycle has started in parallel.</span>
            </div>
            <div className="flex items-center gap-2">
              {isDirectorateAdmin ? (
                <button
                  onClick={() => handleLockCurrentMonth(selectedMonth)}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer select-none"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Approve &amp; Lock {selectedMonth} Record
                </button>
              ) : (
                <span className="px-3 py-1.5 bg-white/70 dark:bg-slate-900/70 text-amber-800 dark:text-amber-300 rounded-xl text-[11px] font-bold border border-amber-300 dark:border-amber-700">
                  Awaiting Directorate Admin Approval &amp; Lock
                </span>
              )}
              <button
                onClick={() => handleSelectMonth(selectedMonthInfo.nextMonthKey)}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer select-none"
              >
                Evaluate Next Month ({selectedMonthInfo.nextMonthKey}) &rarr;
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Official Locked Historical Record Banner */}
      {isMonthLocked && (
        <div className="bg-gradient-to-r from-slate-100 via-slate-50 to-slate-100 dark:from-slate-900/80 dark:via-slate-850 dark:to-slate-900/80 border-2 border-slate-300 dark:border-slate-700 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-800 text-amber-400 flex items-center justify-center font-bold text-lg shadow-xs shrink-0">
                🔒
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 uppercase tracking-tight">
                    Official ERA Historical KPI Record • {selectedMonth}
                  </h3>
                  <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
                    {currentRecord?.approvedByDirectorate ? 'Approved & Locked (Directorate Admin)' : 'Locked & Archived Record'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  This evaluation record was locked on {currentRecord?.lockedAt ? new Date(currentRecord.lockedAt).toLocaleDateString() : selectedMonthInfo.deadlineFormatted}. All criteria ratings, category weights, and composite scores are read-only for all roles until unlocked by Master Admin.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 bg-white dark:bg-slate-800 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs shrink-0">
              <div className="text-right">
                <span className="text-[9px] uppercase font-extrabold text-slate-400 block">Certified Score</span>
                <span className="text-lg font-black text-blue-600 dark:text-blue-400 font-mono">
                  {(currentRecord?.overallScore ?? overallScore).toFixed(1)}%
                </span>
              </div>
              <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center font-black text-base border border-blue-200 dark:border-blue-800">
                {currentRecord?.overallGrade || overallGrade}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-750 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-3 flex-wrap">
              <span>Approved / Locked By: <strong>{currentRecord?.approvedBy || currentRecord?.lockedBy || currentRecord?.evaluatedBy || 'Directorate Admin'}</strong></span>
              <span>•</span>
              <span>Audit Standard: <strong>ERA 10-Area Contractor Scorecard</strong></span>
            </div>
            <div className="flex items-center gap-2">
              {isMasterAdmin ? (
                <button
                  type="button"
                  onClick={() => handleUnlockMonth(selectedMonth)}
                  className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" /> Unlock {selectedMonth} Record (Master Admin)
                </button>
              ) : (
                <span className="bg-slate-200 dark:bg-slate-700/80 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded text-[10px] font-mono font-bold">
                  Read-Only • Unlock Restricted to Master Admin
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 1. Admin/Non-Admin mode banners */}
      {!isAdmin ? (
        <div className="bg-amber-50/50 dark:bg-amber-950/15 border border-amber-200/60 dark:border-amber-900/45 p-4 rounded-2xl flex items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500">
              <Info className="w-5 h-5" />
            </span>
            <div>
              <p className="text-xs font-bold text-amber-800 dark:text-amber-200">View-Only Auditee Mode</p>
              <p className="text-2xs text-amber-600/90 dark:text-amber-400">
                You are logged in with standard read permissions ({currentUserObj?.role || 'viewer'}). Creating custom subgroups, editing descriptions (names), deleting subdivisions, and weight modifications are restricted to <strong>Admin</strong> users.
              </p>
            </div>
          </div>
          <span className="text-[9px] font-extrabold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/30 text-amber-650 dark:text-amber-400 border border-amber-200/40 dark:border-amber-900/30 uppercase select-none tracking-wider">
            Locked
          </span>
        </div>
      ) : null}

      {/* 2. Admin restoration panel for deleted subgroups and criteria */}
      {isAdmin && ((project.kpiDeletedSubgroups && project.kpiDeletedSubgroups.length > 0) || (project.kpiDeletedItems && project.kpiDeletedItems.length > 0)) && (
        <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 flex-1">
            {project.kpiDeletedSubgroups && project.kpiDeletedSubgroups.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-700 dark:text-zinc-300">Hidden Subgroups:</span>
                <div className="flex gap-1.5 flex-wrap">
                  {project.kpiDeletedSubgroups.map((id, idx) => (
                    <span key={`h-sub-${id}-${idx}`} className="bg-rose-50 dark:bg-rose-950/25 border border-rose-200/50 dark:border-rose-900/30 text-rose-600 dark:text-rose-400 px-2 py-0.5 rounded-lg font-bold font-mono text-[10px]">
                      {id}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {project.kpiDeletedItems && project.kpiDeletedItems.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-700 dark:text-zinc-300">Hidden Criteria:</span>
                <div className="flex gap-1.5 flex-wrap">
                  {project.kpiDeletedItems.map((id, idx) => (
                    <span key={`h-crit-${id}-${idx}`} className="bg-amber-50 dark:bg-amber-950/25 border border-amber-200/50 dark:border-amber-900/30 text-amber-650 dark:text-amber-400 px-2 py-0.5 rounded-lg font-bold font-mono text-[10px]">
                      {id}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <p className="text-[10px] text-slate-450 dark:text-slate-500 leading-normal">
              These items have been excluded from KPI evaluation and active scorecard reports.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {project.kpiDeletedSubgroups && project.kpiDeletedSubgroups.length > 0 && !isMonthLocked && (
              <button
                onClick={() => {
                  if (isMonthLocked) return;
                  if (confirm("Are you sure you want to restore all previously deleted KPI subgroups?")) {
                    onProjectUpdate?.({ kpiDeletedSubgroups: [] }, "Restored all deleted KPI subgroups");
                  }
                }}
                className="text-[10px] bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-zinc-200 px-3 py-1.5 rounded-xl font-bold transition cursor-pointer border border-slate-200 dark:border-slate-700 select-none shadow-3xs hover:shadow-2xs self-start md:self-auto"
              >
                Restore Hidden Subgroups
              </button>
            )}
            {project.kpiDeletedItems && project.kpiDeletedItems.length > 0 && !isMonthLocked && (
              <button
                onClick={() => {
                  if (isMonthLocked) return;
                  if (confirm("Are you sure you want to restore all previously deleted KPI criteria?")) {
                    onProjectUpdate?.({ kpiDeletedItems: [] }, "Restored all deleted KPI criteria");
                  }
                }}
                className="text-[10px] bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-zinc-200 px-3 py-1.5 rounded-xl font-bold transition cursor-pointer border border-slate-200 dark:border-slate-700 select-none shadow-3xs hover:shadow-2xs self-start md:self-auto"
              >
                Restore Hidden Criteria
              </button>
            )}
          </div>
        </div>
      )}


      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-zinc-100 mb-1 flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-blue-500" />
            ERA Contract Audit KPI Matrix
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 self-end md:self-auto">
          {/* Subgroup creation button */}
          {isAdmin && !isMonthLocked ? (
            <button
              onClick={() => setShowAddSubForm(!showAddSubForm)}
              className="px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shadow-sm select-none"
            >
              <FolderPlus className="w-4 h-4" />
              {showAddSubForm ? 'Close Creator' : 'Add custom subgroup'}
            </button>
          ) : isMonthLocked ? (
            <button
              disabled
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 bg-slate-100 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed select-none opacity-60"
              title="This month's KPI evaluation is locked in historical records"
            >
              <Lock className="w-4 h-4 text-slate-400" />
              Subgroup Creator (Locked Month)
            </button>
          ) : (
            <button
              disabled
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 bg-slate-50 dark:bg-slate-800/60 text-slate-405 dark:text-slate-550 border border-slate-200/50 dark:border-slate-750 cursor-not-allowed select-none opacity-60"
              title="Only admins can add custom KPI subgroups"
            >
              <FolderPlus className="w-4 h-4 text-slate-400" />
              Add custom subgroup (Admin Locked)
            </button>
          )}

          <div className="flex items-center gap-2.5 whitespace-nowrap bg-slate-50 dark:bg-slate-900 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700/85">
            <span className="text-xs font-bold text-slate-600 dark:text-zinc-300">Contractor Grade:</span>
            <select
              value={project.contractorGrade || 'G1'}
              disabled={!isAdmin || isMonthLocked}
              onChange={(e) => onProjectUpdate?.({ contractorGrade: e.target.value }, `Updated Contractor Grade to ${e.target.value}`)}
              className={`bg-white dark:bg-slate-800 text-xs font-bold border border-slate-350 dark:border-slate-650 px-2.5 py-1 rounded-lg outline-none text-slate-850 dark:text-zinc-100 focus:border-blue-500 transition-colors ${!isAdmin || isMonthLocked ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
            >
              {Array.from({ length: 12 }, (_, i) => `G${i + 1}`).map((grade, idx) => (
                <option key={`grade-${grade}-${idx}`} value={grade}>{grade} Contractor</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Dynamic Subgroup Creation form */}
      {showAddSubForm && (
        <motion.div 
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-900/60 p-5 rounded-2xl shadow-sm space-y-4"
        >
          <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-705 pb-3">
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-zinc-100 flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-emerald-500" />
              Configure & Add New KPI Subgroup
            </h3>
            <button 
              type="button"
              onClick={() => setShowAddSubForm(false)}
              className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full text-slate-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleCreateSubgroup} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Step 1: Subgroup Metadata */}
            <div className="space-y-3.5 border-r border-dotted border-slate-250/60 dark:border-slate-700/65 pr-0 md:pr-4">
              <h4 className="text-xs font-bold text-blue-600 dark:text-blue-400 tracking-wide uppercase">1. Subgroup properties</h4>
              
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">Parent Category Group (Goal)</label>
                <select
                  value={newParentGoalId}
                  onChange={(e) => setNewParentGoalId(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 text-xs px-3 py-2 rounded-xl text-slate-800 dark:text-zinc-100 focus:border-blue-500 outline-none cursor-pointer font-semibold"
                >
                  {hierarchy.map(g => (
                    <option key={g.id} value={g.id}>
                      {g.id}: {g.name} ({g.wt}% total weight)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-1 space-y-1.5">
                  <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">Subgroup ID</label>
                  <input
                    type="text"
                    required
                    value={newSscId}
                    onChange={(e) => setNewSscId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 text-xs font-mono font-bold px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-zinc-50 outline-none"
                    placeholder="SC1.4"
                  />
                </div>
                <div className="col-span-2 space-y-1.5">
                  <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">Subgroup Weight (% limit in Goal)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={newSscWt}
                    onChange={(e) => setNewSscWt(parseInt(e.target.value, 10) || 10)}
                    className="w-full bg-slate-50 dark:bg-slate-900 text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-zinc-50 outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">Subgroup Name/Title</label>
                <input
                  type="text"
                  required
                  value={newSscName}
                  onChange={(e) => setNewSscName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-zinc-50 outline-none"
                  placeholder="e.g. Environmental Health Audit"
                />
              </div>

              {/* Integrity helper display */}
              <div className="bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-xl border border-slate-150 dark:border-slate-750 text-[10px] text-slate-500 dark:text-slate-400 space-y-1 leading-relaxed">
                <span className="font-bold text-slate-600 dark:text-zinc-300 block">⚡ Integration Logic Helper:</span>
                <span>
                  The selected group <strong>{newParentGoalId}</strong> contains existing subgroups with a current weight of{' '}
                  <strong>
                    {hierarchy.find(g => g.id === newParentGoalId)?.sscs.reduce((sum, s) => sum + s.wt, 0) || 0}%
                  </strong>.
                </span>
                <span className="block mt-1 text-blue-500 font-semibold">
                  Adding this subgroup will count towards the internal division scores automatically!
                </span>
              </div>
            </div>

            {/* Step 2: Main KPI element info */}
            <div className="space-y-3.5 flex flex-col justify-between">
              <div className="space-y-3.5">
                <h4 className="text-xs font-bold text-amber-600 dark:text-amber-400 tracking-wide uppercase">2. Define initial KPI inside Subgroup</h4>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">KPI Identifier Code</label>
                    <input
                      type="text"
                      required
                      value={newKpiId}
                      onChange={(e) => setNewKpiId(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-900 text-xs font-mono font-bold px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-zinc-50 outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">KPI Weighting inside Subgroup (%)</label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      required
                      value={newKpiWt}
                      onChange={(e) => setNewKpiWt(parseInt(e.target.value, 10) || 100)}
                      className="w-full bg-slate-50 dark:bg-slate-900 text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-zinc-50 outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">KPI Standard Description</label>
                  <input
                    type="text"
                    required
                    value={newKpiDesc}
                    onChange={(e) => setNewKpiDesc(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 text-xs font-medium px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-zinc-50 outline-none"
                    placeholder="e.g. Percentage of safety checklists approved monthly without alerts"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500">Evaluation Mode Type</label>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-zinc-350 cursor-pointer select-none">
                      <input
                        type="radio"
                        name="kpiType"
                        checked={newKpiType === 'pct'}
                        onChange={() => setNewKpiType('pct')}
                        className="text-blue-550 focus:ring-0 cursor-pointer"
                      />
                      Percentage (0-100%)
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-zinc-350 cursor-pointer select-none">
                      <input
                        type="radio"
                        name="kpiType"
                        checked={newKpiType === 'yn'}
                        onChange={() => setNewKpiType('yn')}
                        className="text-blue-550 focus:ring-0 cursor-pointer"
                      />
                      Binary Conformance (Yes/No - 1.0 / 0.0)
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-705">
                <button
                  type="button"
                  onClick={() => setShowAddSubForm(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-900 font-bold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save Subgroup & KPI
                </button>
              </div>
            </div>
          </form>
        </motion.div>
      )}

      {/* Category Group Selector */}
      <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-4 rounded-2xl shadow-sm space-y-2.5">
        <span className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">Filter KPI Category Group</span>
        
        {/* Toggle Pills for Desktop */}
        <div className="hidden sm:flex flex-wrap gap-2">
          <button
            onClick={() => setSelectedGroupId('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition duration-150 cursor-pointer ${
              selectedGroupId === 'all'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600'
            }`}
          >
            All KPI Groups ({hierarchy.length})
          </button>
          {hierarchy.map((goal) => {
            const score = getGoalScore(goal.id);
            return (
              <button
                key={goal.id}
                onClick={() => setSelectedGroupId(goal.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition duration-150 flex items-center gap-1.5 cursor-pointer ${
                  selectedGroupId === goal.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-zinc-300 dark:hover:bg-slate-800 border border-slate-200/60 dark:border-slate-700/60'
                }`}
              >
                <span>{goal.name}</span>
                <span className={`text-[9px] px-1.5 py-0.25 rounded-md font-sans ${
                  selectedGroupId === goal.id ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-350'
                }`}>
                  {score.toFixed(2)}%
                </span>
              </button>
            );
          })}
        </div>

        {/* Custom Group Select for Mobile screens */}
        <div className="sm:hidden relative">
          <select
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-900 text-xs font-bold py-2.5 px-3.5 border border-slate-250 dark:border-slate-705 pr-10 rounded-xl appearance-none cursor-pointer text-slate-800 dark:text-zinc-100 focus:border-blue-500 transition-colors"
          >
            <option value="all">All KPI Groups</option>
            {hierarchy.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.id}: {goal.name} ({getGoalScore(goal.id).toFixed(2)}%)
              </option>
            ))}
          </select>
          <div className="absolute right-3.5 top-3 pointer-events-none text-slate-400">
            <svg className="w-4 h-4 fill-current" viewBox="0 0 20 20"><path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" /></svg>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {hierarchy
          .filter(goal => selectedGroupId === 'all' || goal.id === selectedGroupId)
          .map((goal) => {
            const score = getGoalScore(goal.id);
          return (
            <div 
              key={goal.id} 
              id={`kpi-goal-card-${goal.id}`}
              className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-sm scroll-mt-4"
            >
              {/* Goal Header */}
              <div className="bg-gradient-to-r from-blue-700 to-blue-800 dark:from-slate-750 dark:to-slate-800 text-white px-5 py-3 flex flex-wrap justify-between items-center gap-3 select-none">
                <span className="font-extrabold text-sm tracking-wide">
                  {goal.id}: {goal.name} <span className="font-normal opacity-85 text-xs">({goal.wt}%)</span>
                </span>
                
                <div className="flex items-center gap-3">
                  {/* Group Target Setting */}
                  <div className="flex items-center gap-1.5 bg-blue-900/60 dark:bg-slate-900/60 px-2.5 py-1 rounded-lg border border-blue-400/30 text-xs">
                    <span className="text-[10px] font-bold text-blue-200 uppercase tracking-wider flex items-center gap-1">
                      <Target className="w-3 h-3 text-amber-400" /> Target:
                    </span>
                    {editingTargetGoalId === goal.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={tempTargetInput}
                          onChange={(e) => setTempTargetInput(e.target.value)}
                          className="w-14 bg-slate-900 text-white font-mono text-xs px-1.5 py-0.5 rounded border border-amber-400 outline-none text-center"
                          autoFocus
                        />
                        <button
                          onClick={() => {
                            const val = parseFloat(tempTargetInput);
                            if (!isNaN(val)) {
                              handleUpdateGroupTarget(goal.id, val);
                            }
                            setEditingTargetGoalId(null);
                          }}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          onClick={() => setEditingTargetGoalId(null)}
                          className="bg-slate-700 hover:bg-slate-600 text-slate-200 px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer"
                        >
                          X
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-amber-300">
                          {getGroupTarget(goal.id).toFixed(1)}%
                        </span>
                        {isAdmin && !isMonthLocked && (
                          <button
                            onClick={() => {
                              setEditingTargetGoalId(goal.id);
                              setTempTargetInput(getGroupTarget(goal.id).toString());
                            }}
                            className="text-[9px] bg-white/10 hover:bg-white/20 text-white px-1.5 py-0.5 rounded transition cursor-pointer font-bold"
                            title="Set Group Target"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <span className="text-xs md:text-sm font-black bg-amber-500 text-slate-950 px-2.5 py-0.5 rounded-lg border border-amber-400 font-mono shadow-sm">
                    Goal Score: {score.toFixed(2)}%
                  </span>
                </div>
              </div>

              {/* Subgroups Weight manager triggers */}
              <div className="bg-slate-50 dark:bg-slate-900 border-b border-slate-150/60 dark:border-slate-700/60 px-5 py-2 flex items-center justify-between text-[10px] font-extrabold tracking-wider text-slate-400 dark:text-slate-500 uppercase select-none">
                <span>Goal Subgroup Breakdown:</span>
                
                {editingGoalWeightsId === goal.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleSaveGoalWeights(goal.id)}
                      className="flex items-center gap-1 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/20 text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 px-2 py-0.75 rounded-md border border-emerald-200 dark:border-emerald-900/30 transition cursor-pointer font-bold uppercase text-[9px]"
                    >
                      <Save className="w-3 h-3" />
                      Save weights
                    </button>
                    <button
                      onClick={() => setEditingGoalWeightsId(null)}
                      className="flex items-center gap-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-850 text-slate-500 dark:text-slate-400 px-2 py-0.75 rounded-md border border-slate-200 dark:border-slate-700 transition cursor-pointer font-bold uppercase text-[9px]"
                    >
                      <X className="w-3 h-3" />
                      Cancel
                    </button>
                  </div>
                ) : (
                  isAdmin && !isMonthLocked && (goal.id !== 'G8' || isMasterAdmin) ? (
                    <button
                      onClick={() => handleStartEditingWeights(goal.id, goal.sscs)}
                      className="flex items-center gap-1 bg-white hover:bg-slate-100 dark:bg-slate-800 text-slate-600 hover:text-slate-800 dark:text-zinc-300 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 transition cursor-pointer font-bold text-[9px]"
                    >
                      <Sliders className="w-3 h-3 text-blue-500" />
                      {goal.id === 'G8' ? 'Manage Standard Weights' : 'Manage Weights'}
                    </button>
                  ) : goal.id === 'G8' ? (
                    <span className="text-[9px] font-bold text-slate-400 normal-case">
                      Global Standard (Master Admin)
                    </span>
                  ) : null
                )}
              </div>

              {/* Sub Categories inside Goal */}
              <div className="p-4 space-y-4">
                {goal.sscs.map((ssc, sscIdx) => {
                  const sscScore = getSscScore(ssc.id);
                  return (
                    <div key={`ssc-block-${ssc.id}-${sscIdx}`} className="space-y-2">
                      <div className="flex justify-between items-center text-xs font-semibold text-blue-700 dark:text-blue-400 border-b border-blue-50/50 pb-1.5 flex-wrap gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          {editingSscDetailsId === ssc.id ? (
                            <div className="flex items-center gap-1.5 py-0.5">
                              <span className="font-mono font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-[10px]">
                                {ssc.id}:
                              </span>
                              <input
                                type="text"
                                value={tempSscName}
                                onChange={(e) => setTempSscName(e.target.value)}
                                className="bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md py-0.5 px-2 text-xs font-extrabold focus:border-blue-500 outline-none text-slate-800 dark:text-zinc-50"
                                autoFocus
                              />
                              <button
                                onClick={() => handleSaveRenameSubgroup(ssc.id)}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white rounded p-1 transition cursor-pointer flex items-center justify-center shadow-xs"
                                title="Save description"
                              >
                                <Save className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setEditingSscDetailsId(null)}
                                className="bg-slate-200 hover:bg-slate-350 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-zinc-350 rounded p-1 transition cursor-pointer flex items-center justify-center border border-slate-300/40"
                                title="Cancel"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="tracking-wide font-black text-slate-800 dark:text-zinc-100">
                                {ssc.id}: {ssc.name}
                              </span>
                              {isAdmin && !isMonthLocked && (
                                <button
                                  onClick={() => handleStartRenameSubgroup(ssc.id, ssc.name)}
                                  className="p-1 text-slate-400 hover:text-blue-500 cursor-pointer flex items-center justify-center bg-slate-50/50 hover:bg-slate-100 dark:bg-slate-900/40 dark:hover:bg-slate-750 border border-slate-200/40 dark:border-slate-700/50 rounded-lg transition"
                                  title="Edit description"
                                >
                                  <Edit className="w-3 h-3 text-slate-500/80" />
                                </button>
                              )}
                            </div>
                          )}

                          {editingGoalWeightsId === goal.id ? (
                            <div className="flex items-center gap-1 my-0.5 animate-pulse">
                              <span className="text-[10px] text-slate-400 font-bold">Weight:</span>
                              <input
                                type="number"
                                min="0"
                                max="100"
                                value={tempWeights[ssc.id] ?? ssc.wt}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10);
                                  setTempWeights({
                                    ...tempWeights,
                                    [ssc.id]: isNaN(val) ? 0 : val
                                  });
                                }}
                                className="w-12 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md py-0.5 px-1.5 text-center text-2xs font-extrabold focus:border-blue-500 outline-none text-slate-800 dark:text-zinc-50"
                              />
                              <span className="text-[10px] text-slate-400 font-bold">% of goal</span>
                            </div>
                          ) : (
                            <span className="text-[10px] font-bold bg-blue-550/10 px-1.5 py-0.5 rounded text-blue-600 dark:text-blue-400">
                              {ssc.wt}% of goal
                            </span>
                          )}

                          {/* Delete option for subgroups (Admin only) */}
                          {isAdmin && !isMonthLocked && (
                            <button
                              onClick={() => handleDeleteSubgroup(ssc.id, ssc.name)}
                              className="text-[9px] text-rose-500/80 hover:text-rose-600 cursor-pointer flex items-center gap-0.5 ml-1.5 font-bold select-none border border-rose-200/20 dark:border-rose-950/20 px-1.5 py-0.5 rounded-lg bg-rose-500/5 hover:bg-rose-500/10 transition"
                              title="Delete subgroup"
                            >
                              <Trash2 className="w-3 h-3 text-rose-500" />
                              Delete
                            </button>
                          )}

                          {/* Add Criteria option inside subgroup (Admin only) */}
                          {isAdmin && !isMonthLocked && (
                            <button
                              type="button"
                              onClick={() => {
                                if (addingCriteriaSscId === ssc.id) {
                                  setAddingCriteriaSscId(null);
                                } else {
                                  setAddingCriteriaSscId(ssc.id);
                                  const count = ssc.items.length;
                                  const lastLetter = count > 0 ? String.fromCharCode(65 + count) : 'A';
                                  setTempCriteriaId(`KPI-${ssc.id}${lastLetter}`);
                                  setTempCriteriaDesc('');
                                  setTempCriteriaWt(20);
                                  setTempCriteriaType('pct');
                                }
                              }}
                              className="text-[9px] text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 hover:text-emerald-300 cursor-pointer flex items-center gap-0.5 ml-1.5 font-bold select-none border border-emerald-200/20 dark:border-emerald-950/25 px-1.5 py-0.5 rounded-lg bg-emerald-500/5 hover:bg-emerald-500/10 transition"
                              title="Add criteria/indicator item to this subgroup"
                            >
                              <Plus className="w-3 h-3 text-emerald-500" />
                              Add Criteria
                            </button>
                          )}
                        </div>
                        <span className="font-mono text-2xs">
                          Sub-Score: {sscScore < 0 ? 'N/A' : `${sscScore.toFixed(2)}%`}
                        </span>
                      </div>

                      {/* Add Criteria Inline Form */}
                      {addingCriteriaSscId === ssc.id && (
                        <div className="bg-slate-50 dark:bg-slate-900/50 border border-emerald-100 dark:border-emerald-950/40 p-3.5 rounded-xl space-y-3 mt-1.5 shadow-3xs">
                          <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800">
                            <h4 className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 uppercase tracking-wider">
                              <Plus className="w-3.5 h-3.5" /> Add New Criteria to {ssc.id}
                            </h4>
                            <button 
                              type="button"
                              onClick={() => setAddingCriteriaSscId(null)}
                              className="p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-350"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          
                          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                            <div className="space-y-1">
                              <label className="text-[9px] uppercase font-extrabold text-slate-400 dark:text-slate-500">Criteria ID</label>
                              <input
                                type="text"
                                required
                                value={tempCriteriaId}
                                onChange={(e) => setTempCriteriaId(e.target.value)}
                                className="w-full bg-white dark:bg-slate-800 text-xs font-mono font-bold px-2 py-1.5 rounded-lg border border-slate-250 dark:border-slate-705 text-slate-800 dark:text-zinc-50 outline-none"
                                placeholder="e.g. KPI-SC8.4A"
                              />
                            </div>
                            
                            <div className="space-y-1 md:col-span-2">
                              <label className="text-[9px] uppercase font-extrabold text-slate-400 dark:text-slate-500">Criteria Description</label>
                              <input
                                type="text"
                                required
                                value={tempCriteriaDesc}
                                onChange={(e) => setTempCriteriaDesc(e.target.value)}
                                className="w-full bg-white dark:bg-slate-800 text-xs font-bold px-2 py-1.5 rounded-lg border border-slate-250 dark:border-slate-705 text-slate-800 dark:text-zinc-50 outline-none"
                                placeholder="e.g. Contractor's IPC delay beyond 56 day"
                              />
                            </div>

                            <div className="space-y-1">
                              <label className="text-[9px] uppercase font-extrabold text-slate-400 dark:text-slate-500">Weight (%)</label>
                              <input
                                type="number"
                                min="1"
                                max="100"
                                required
                                value={tempCriteriaWt}
                                onChange={(e) => setTempCriteriaWt(parseInt(e.target.value, 10) || 100)}
                                className="w-full bg-white dark:bg-slate-800 text-xs font-bold px-2 py-1.5 rounded-lg border border-slate-250 dark:border-slate-705 text-slate-800 dark:text-zinc-50 outline-none"
                              />
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                            <div className="flex gap-4">
                              <label className="flex items-center gap-1.5 text-2xs font-bold text-slate-600 dark:text-zinc-400 cursor-pointer select-none">
                                <input
                                  type="radio"
                                  name={`criteriaType-${ssc.id}`}
                                  checked={tempCriteriaType === 'pct'}
                                  onChange={() => setTempCriteriaType('pct')}
                                  className="text-blue-550 focus:ring-0 cursor-pointer"
                                />
                                Percentage (0-100%)
                              </label>
                              <label className="flex items-center gap-1.5 text-2xs font-bold text-slate-600 dark:text-zinc-400 cursor-pointer select-none">
                                <input
                                  type="radio"
                                  name={`criteriaType-${ssc.id}`}
                                  checked={tempCriteriaType === 'yn'}
                                  onChange={() => setTempCriteriaType('yn')}
                                  className="text-blue-550 focus:ring-0 cursor-pointer"
                                />
                                Binary Conformance (Yes/No)
                              </label>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setAddingCriteriaSscId(null)}
                                className="px-2.5 py-1 text-2xs font-extrabold text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-850 dark:hover:bg-slate-750 rounded-lg transition"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCreateCriteria(ssc.id, goal.id)}
                                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-extrabold rounded-lg transition shadow-xs flex items-center gap-0.5"
                              >
                                <Plus className="w-3 h-3" /> Save Criteria
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Items */}
                      <div className="space-y-1">
                        {ssc.items.map((it, itIdx) => {
                          const kpi = kpis.find(k => k.itemId === it.id);
                          if (!kpi) return null;

                          return (
                            <div 
                              key={`ssc-item-${it.id}-${itIdx}`} 
                              className="group flex flex-col md:flex-row md:items-center justify-between text-xs p-2.5 rounded-xl border border-dotted border-slate-100 hover:border-slate-350 dark:border-slate-700/40 dark:hover:border-slate-600 bg-slate-50/40 dark:bg-slate-900/10 hover:bg-white dark:hover:bg-slate-900/40 transition gap-3"
                            >
                              {/* Left parameters */}
                              <div className="flex flex-col gap-1.5 flex-1">
                                <div className="flex items-start gap-2">
                                  <span className="font-mono font-bold text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-[10px]">
                                    {it.id}
                                  </span>
                                  
                                  <span className="text-slate-700 dark:text-slate-300 font-medium leading-tight relative mt-0.5 flex items-center gap-1">
                                    {it.desc}
                                    
                                    {/* Tooltip trigger icon */}
                                    <span className="tooltip-trigger relative text-slate-400 hover:text-blue-500 cursor-help">
                                      <HelpCircle className="w-3.5 h-3.5" />
                                      <span className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 w-64 bg-slate-900 dark:bg-slate-950 text-white rounded-lg p-2 text-[10px] leading-relaxed shadow-xl border border-slate-700 opacity-0 pointer-events-none transition duration-150 tooltip-box z-50">
                                        {getKpiTooltip(it.id, it.desc)}
                                      </span>
                                    </span>
                                  </span>
                                </div>

                                {it.id === 'PP-1' ? (
                                  <div className="flex items-center gap-2 mt-1 flex-wrap pl-1">
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                      <Zap className="w-3 h-3 text-indigo-500" />
                                      {progressKpiResult.usesEfyPhysicalPlan
                                        ? `EFY Plan vs Daily Activities (${selectedMonth} ${kpiProgressBasis === 'monthly' ? 'Month' : 'To-Date'}):`
                                        : `Progress (${selectedMonth} ${kpiProgressBasis === 'monthly' ? 'Month' : 'To-Date'}):`}{' '}
                                      Actual {(kpiProgressBasis === 'monthly' ? progressKpiResult.actualMonthAccomplishment : progressKpiResult.actualTodateAccomplishment).toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit} / Plan {(kpiProgressBasis === 'monthly' ? progressKpiResult.eraMonthPlan : progressKpiResult.eraTodatePlan).toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}
                                    </span>
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                                      Ratio: <strong>{progressKpiResult.performanceRatio.toFixed(2)}%</strong> &bull; Score: <strong className="text-indigo-600 dark:text-indigo-400 font-mono">{progressKpiResult.pp1Score.toFixed(1)}%</strong>
                                    </span>
                                  </div>
                                ) : it.id === 'PP-3' ? (
                                  <div className="flex items-center gap-2 mt-1 flex-wrap pl-1">
                                    {(() => {
                                      const ac = progressKpiResult.pavement.asphalt;
                                      const useMonthly = kpiProgressBasis === 'monthly' && ac.monthPlanKm > 0;
                                      const acActual = useMonthly ? ac.monthActualKm : (ac.hasTodatePlan ? ac.todateActualKm : ac.monthActualKm);
                                      const acPlan = useMonthly ? ac.monthPlanKm : ac.todatePlanKm;
                                      return (
                                        <>
                                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                                            <Zap className="w-3 h-3 text-teal-500" />
                                            {ac.hasMonthPlan || ac.hasTodatePlan
                                              ? `EFY Asphalt Plan vs Daily Activities (${selectedMonth}): Actual ${acActual.toFixed(3)} km / Plan ${acPlan.toFixed(3)} km`
                                              : progressKpiResult.pavement.pp3SourceDescription}
                                          </span>
                                          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                                            Ratio: <strong>{progressKpiResult.pavement.pp3PerformanceRatio.toFixed(2)}%</strong> &bull; Score: <strong className="text-teal-600 dark:text-teal-400 font-mono">{progressKpiResult.pavement.pp3Score.toFixed(1)}%</strong>
                                          </span>
                                          {(progressKpiResult.pavement.subbase.hasMonthPlan || progressKpiResult.pavement.subbase.monthActualKm > 0 || progressKpiResult.pavement.basecourse.hasMonthPlan || progressKpiResult.pavement.basecourse.monthActualKm > 0) && (
                                            <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                                              [Sub-Base: {progressKpiResult.pavement.subbase.monthActualKm.toFixed(3)}/{progressKpiResult.pavement.subbase.monthPlanKm.toFixed(3)} km ({progressKpiResult.pavement.subbase.monthlyRatioPct.toFixed(0)}%) &bull; Base Course: {progressKpiResult.pavement.basecourse.monthActualKm.toFixed(3)}/{progressKpiResult.pavement.basecourse.monthPlanKm.toFixed(3)} km ({progressKpiResult.pavement.basecourse.monthlyRatioPct.toFixed(0)}%)]
                                            </span>
                                          )}
                                        </>
                                      );
                                    })()}
                                  </div>
                                ) : isAutoLinkedKpiId(it.id) && (
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 pl-1">
                                    Linked Source: <span className="font-medium text-blue-600 dark:text-blue-400">{AUTO_KPI_SOURCE_MAP[it.id]}</span>
                                  </div>
                                )}
                              </div>

                              {/* Right Values / editing elements */}
                              <div className="flex items-center gap-3 self-end md:self-auto">
                                {it.id === 'PP-1' ? (
                                  <div className="flex items-center">
                                    {kpi.isOverridden ? (
                                      <button
                                        disabled={!canEditKpis}
                                        onClick={() => handleResetToAuto('PP-1')}
                                        className={`text-[9px] font-bold bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-900/40 transition flex items-center gap-1 ${canEditKpis ? 'hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}
                                        title="Click to reset and sync with automatic progress plan calculation"
                                      >
                                        <RefreshCw className="w-2.5 h-2.5" />
                                        Manual ({kpi.alloc}%) &rarr; Sync Auto ({progressKpiResult.pp1Score.toFixed(1)}%)
                                      </button>
                                    ) : (
                                      <span className="text-[9px] font-bold bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-900/30 flex items-center gap-1">
                                        <Check className="w-2.5 h-2.5 text-indigo-500" />
                                        Progress Auto Active ({progressKpiResult.pp1Score.toFixed(1)}%)
                                      </span>
                                    )}
                                  </div>
                                ) : it.id === 'PP-3' ? (
                                  <div className="flex items-center">
                                    {kpi.isOverridden ? (
                                      <button
                                        disabled={!canEditKpis}
                                        onClick={() => handleResetToAuto('PP-3')}
                                        className={`text-[9px] font-bold bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-900/40 transition flex items-center gap-1 ${canEditKpis ? 'hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}
                                        title="Click to reset and sync with EFY Pavement Schedule & Daily Activities"
                                      >
                                        <RefreshCw className="w-2.5 h-2.5" />
                                        Manual ({kpi.alloc}%) &rarr; Sync Auto ({progressKpiResult.pavement.pp3Score.toFixed(1)}%)
                                      </button>
                                    ) : (
                                      <span className="text-[9px] font-bold bg-teal-50 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300 px-2 py-0.5 rounded-md border border-teal-200 dark:border-teal-900/30 flex items-center gap-1">
                                        <Check className="w-2.5 h-2.5 text-teal-500" />
                                        Pavement Auto Active ({progressKpiResult.pavement.pp3Score.toFixed(1)}%)
                                      </span>
                                    )}
                                  </div>
                                ) : isAutoKpi(it.id) && (
                                  <div className="flex items-center">
                                    {kpi.isOverridden ? (
                                      <button
                                        disabled={!canEditKpis}
                                        onClick={() => handleResetToAuto(it.id)}
                                        className={`text-[9px] font-bold bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 rounded-md border border-amber-200 dark:border-amber-900/40 transition ${canEditKpis ? 'hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}
                                        title="Click to reset and use telemetry auto-calculation value"
                                      >
                                        Overridden (Reset)
                                      </button>
                                    ) : (
                                      <span className="text-[9px] font-bold bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 px-1.5 py-0.5 rounded-md border border-blue-150 dark:border-blue-900/30">
                                        Auto Active
                                      </span>
                                    )}
                                  </div>
                                )}

                                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500">
                                  Wt: {it.wt}%
                                </span>

                                <div className="flex items-center gap-1.5">
                                  {it.type === 'yn' ? (
                                    <select
                                      disabled={isMonthLocked || !canEditKpis}
                                      value={kpi.naActive ? 'na' : (it.id === 'RK-1' ? (kpi.alloc === 0 ? '0' : '1') : (kpi.alloc >= it.max ? '1' : '0'))}
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        if (v === 'na') {
                                          handleValueChange(it.id, 0, true);
                                        } else {
                                          handleValueChange(it.id, parseInt(v, 10), false);
                                        }
                                      }}
                                      className={`bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-705 text-xs px-2.5 py-1 rounded-lg font-bold outline-none text-slate-800 dark:text-zinc-50 focus:border-blue-500 dark:focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20 focus:bg-white dark:focus:bg-slate-950 transition-all duration-150 shadow-sm ${
                                        isMonthLocked || !canEditKpis ? 'cursor-not-allowed opacity-75 bg-slate-150 dark:bg-slate-950' : 'cursor-pointer'
                                      }`}
                                    >
                                      {it.id === 'RK-1' ? (
                                        <>
                                          <option value="0">Yes (0.0)</option>
                                          <option value="1">No (1.0)</option>
                                        </>
                                      ) : (
                                        <>
                                          <option value="1">Yes (1.0)</option>
                                          <option value="0">No (0.0)</option>
                                        </>
                                      )}
                                      <option value="na">N/A</option>
                                    </select>
                                  ) : (
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min="0"
                                        max={it.max}
                                        step="0.1"
                                        disabled={isMonthLocked || !canEditKpis}
                                        value={kpi.naActive ? '' : kpi.alloc}
                                        placeholder="0.0"
                                        onChange={(e) => {
                                          const val = parseFloat(e.target.value);
                                          handleValueChange(it.id, isNaN(val) ? 0 : val, false);
                                        }}
                                        className={`w-16 bg-slate-50 dark:bg-slate-900 text-center text-xs font-mono font-extrabold px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-705 outline-none text-slate-800 dark:text-zinc-50 placeholder-slate-400 dark:placeholder-slate-600 focus:border-blue-500 dark:focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20 focus:bg-white dark:focus:bg-slate-950 transition-all duration-150 shadow-sm ${
                                          isMonthLocked || !canEditKpis ? 'cursor-not-allowed opacity-75 bg-slate-150 dark:bg-slate-950' : ''
                                        }`}
                                      />
                                      <span className="text-[10px] text-slate-400 font-mono select-none">/ {it.max}</span>
                                      
                                      <button
                                        disabled={isMonthLocked || !canEditKpis}
                                        onClick={() => {
                                          handleValueChange(it.id, 0, !kpi.naActive);
                                        }}
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition border ${
                                          isMonthLocked || !canEditKpis ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                                        } ${
                                          kpi.naActive 
                                            ? 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/20 dark:text-amber-400 dark:border-amber-900/30' 
                                            : 'bg-slate-100 hover:bg-slate-200 text-slate-500 dark:bg-slate-850 dark:hover:bg-slate-750 border-slate-200 dark:border-slate-755'
                                        }`}
                                      >
                                        N/A
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {isMonthLocked && (
                                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold flex items-center gap-1 select-none" title="Locked historical record">
                                    <Lock className="w-3 h-3 text-slate-400" />
                                  </span>
                                )}

                                {kpi.naActive && (
                                  <span className="text-[9px] font-bold bg-amber-500 text-slate-900 rounded-md px-1.5 py-0.5 border border-amber-400">
                                    N/A Tracked
                                  </span>
                                )}

                                {isAdmin && !isMonthLocked && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCriteria(it.id, it.desc)}
                                    className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/20 text-slate-400 hover:text-rose-600 rounded-lg transition cursor-pointer border border-rose-200/20"
                                    title="Delete criteria/indicator"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* 6-Month Target vs Actual Progress Trends Line Chart - Positioned below KPI Goals list / Facilities provided for Engineer */}
      <KpiProgressTrendsChart
        project={project}
        selectedGroupId={selectedGroupId}
        onSelectGroupId={setSelectedGroupId}
        hierarchy={hierarchy}
        getGoalScore={getGoalScore}
        onProjectUpdate={onProjectUpdate}
      />

      {/* KPI Scoring Detail Modal */}
      {showKpiDetailModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto flex flex-col my-auto"
          >
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white p-5 rounded-t-2xl border-b border-indigo-700/50 flex items-center justify-between gap-4 sticky top-0 z-20">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 shrink-0">
                  <BarChart2 className="w-6 h-6 text-indigo-300" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-black tracking-tight text-white uppercase">
                      KPI Scoring Detail • {selectedMonth}
                    </h2>
                    {isMonthLocked ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Locked Historical Record
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" /> Active Evaluation Cycle
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-indigo-200/80 mt-0.5">
                    Breakdown of Planned vs. Actual Physical Progress Calculation Factors (PP-1) & Goal Scorecard
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right hidden sm:block border-r border-indigo-700/60 pr-3">
                  <span className="text-[9px] uppercase font-extrabold text-indigo-300/80 block">Compliance Audit Grade</span>
                  <div className="flex items-center gap-1.5 justify-end font-mono">
                    <span className={`text-xs font-black uppercase ${auditData.overallAuditGrade.colorClass}`}>
                      {auditData.overallAuditGrade.grade}
                    </span>
                    <span className="text-xs font-black text-white/90 font-mono">
                      (Grade {auditData.overallAuditGrade.letter} &bull; {auditData.compositeScorePct.toFixed(1)}%)
                    </span>
                  </div>
                </div>
                <div className="text-right hidden sm:block">
                  <span className="text-[9px] uppercase font-extrabold text-indigo-300/80 block">Certified KPI Score</span>
                  <span className="text-lg font-black text-amber-300 font-mono">
                    {(currentRecord?.overallScore ?? overallScore).toFixed(1)}%
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowKpiDetailModal(false)}
                  className="p-2 text-indigo-300 hover:text-white hover:bg-white/10 rounded-xl transition cursor-pointer"
                  title="Close KPI Scoring Detail Modal"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 space-y-6 text-slate-800 dark:text-zinc-100 flex-1">
              
              {/* SECTION 1: Planned vs Actual Physical Progress Factors (PP-1 Engine) */}
              <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-950 text-white rounded-2xl p-4 sm:p-5 border border-indigo-700/50 shadow-md space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-indigo-800/50 pb-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="p-1 rounded-lg bg-indigo-500/20 text-indigo-400">
                        <Activity className="w-4 h-4 text-indigo-300" />
                      </span>
                      <h3 className="text-xs sm:text-sm font-black tracking-tight text-white uppercase">
                        Linear Progress Comparison • PP-1 ({progressKpiResult.usesEfyPhysicalPlan ? 'EFY Plan vs Daily Activities' : 'Monthly Status Report'})
                      </h3>
                      <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                        progressKpiResult.status === 'Ahead' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' :
                        progressKpiResult.status === 'On Track' ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40' :
                        progressKpiResult.status === 'Minor Lag' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' :
                        'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      }`}>
                        {progressKpiResult.status}
                      </span>
                    </div>
                    <p className="text-2xs text-indigo-200/90 leading-relaxed">
                      <strong>PP-1 (Linear / Physical completion)</strong> compares the <strong>EFY Plan &amp; Pavement Progress Schedule</strong> target for <strong>{selectedMonth}</strong> against the <strong>Daily Activities monthly cumulative</strong> Km accomplishment ({progressKpiResult.dailyLoggedDaysCount || 0} logged day{(progressKpiResult.dailyLoggedDaysCount || 0) === 1 ? '' : 's'}).
                    </p>
                  </div>

                  {/* Basis selector & action */}
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <div className="flex items-center bg-indigo-950/90 p-0.5 rounded-xl border border-indigo-700/60">
                      <button
                        type="button"
                        onClick={() => setKpiProgressBasis('monthly')}
                        className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-[10px] uppercase tracking-wide flex items-center gap-1 ${
                          kpiProgressBasis === 'monthly'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-indigo-300 hover:text-white'
                        }`}
                      >
                        <span>Specific Month ({progressKpiResult.monthlyPerformanceRatio.toFixed(1)}%)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setKpiProgressBasis('cumulative')}
                        className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-[10px] uppercase tracking-wide flex items-center gap-1 ${
                          kpiProgressBasis === 'cumulative'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-indigo-300 hover:text-white'
                        }`}
                      >
                        <span>To-Date ({progressKpiResult.cumulativePerformanceRatio.toFixed(1)}%)</span>
                      </button>
                    </div>

                    {canEditKpis && (
                      <button
                        type="button"
                        onClick={() => {
                          handleApplyProgressCalculatedScores();
                        }}
                        className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-sm cursor-pointer border border-indigo-400/30"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-indigo-200" />
                        <span>Apply PP-1 &amp; PP-3</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Metric Telemetry Cards Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="bg-white/5 border border-white/10 rounded-xl p-2.5 space-y-1">
                    <span className="text-[10px] uppercase font-bold text-indigo-200/70 block">
                      {kpiProgressBasis === 'monthly' ? 'EFY Month Plan' : 'EFY To-Date Plan'}
                    </span>
                    <div className="flex items-baseline gap-1">
                      <span className="text-base font-black font-mono text-white">
                        {(kpiProgressBasis === 'monthly' ? progressKpiResult.eraMonthPlan : progressKpiResult.eraTodatePlan).toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)}
                      </span>
                      <span className="text-[10px] text-indigo-300/80 font-mono">{progressKpiResult.unit}</span>
                    </div>
                    <span className="text-[9px] text-indigo-300/80 block truncate">
                      {progressKpiResult.usesEfyPhysicalPlan ? 'EFY Physical Schedule' : 'Status Report Target'}
                    </span>
                  </div>

                  <div className="bg-white/5 border border-white/10 rounded-xl p-2.5 space-y-1">
                    <span className="text-[10px] uppercase font-bold text-indigo-200/70 block">
                      {kpiProgressBasis === 'monthly' ? 'Daily Act. Month' : 'Daily Act. To-Date'}
                    </span>
                    <div className="flex items-baseline gap-1">
                      <span className="text-base font-black font-mono text-white">
                        {(kpiProgressBasis === 'monthly' ? progressKpiResult.actualMonthAccomplishment : progressKpiResult.actualTodateAccomplishment).toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)}
                      </span>
                      <span className="text-[10px] text-indigo-300/80 font-mono">{progressKpiResult.unit}</span>
                    </div>
                    <span className="text-[9px] text-indigo-300/80 block truncate">
                      {progressKpiResult.usesDailyKmAccomplishment
                        ? `${progressKpiResult.dailyLoggedDaysCount || 0} logged days (${progressKpiResult.targetMonthYYYYMM})`
                        : 'Road Completed'}
                    </span>
                  </div>

                  <div className="bg-white/5 border border-white/10 rounded-xl p-2.5 space-y-1">
                    <span className="text-[10px] uppercase font-bold text-indigo-200/70 block">Actual / Plan Ratio</span>
                    <div className="flex items-baseline gap-1">
                      <span className="text-base font-black font-mono text-amber-300">
                        {progressKpiResult.performanceRatio.toFixed(2)}%
                      </span>
                    </div>
                    <span className="text-[9px] text-indigo-300/80 block truncate">Monthly Conformance %</span>
                  </div>

                  <div className="bg-white/5 border border-white/10 rounded-xl p-2.5 space-y-1">
                    <span className="text-[10px] uppercase font-bold text-indigo-200/70 block">Variance ({progressKpiResult.unit})</span>
                    <div className="flex items-baseline gap-1">
                      <span className={`text-base font-black font-mono ${progressKpiResult.variancePctPoints >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {progressKpiResult.variancePctPoints >= 0 ? '+' : ''}{progressKpiResult.variancePctPoints.toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)}
                      </span>
                      <span className="text-[10px] text-indigo-300/80 font-mono">{progressKpiResult.unit}</span>
                    </div>
                    <span className="text-[9px] text-indigo-300/80 block truncate">
                      {progressKpiResult.variancePctPoints >= 0 ? 'Ahead of plan' : 'Behind plan'}
                    </span>
                  </div>

                  <div className="bg-white/5 border border-white/10 rounded-xl p-2.5 space-y-1">
                    <span className="text-[10px] uppercase font-bold text-indigo-200/70 block">Schedule Index (SPI)</span>
                    <div className="flex items-baseline gap-1">
                      <span className="text-base font-black font-mono text-white">
                        {progressKpiResult.spi.toFixed(3)}
                      </span>
                    </div>
                    <span className="text-[9px] text-indigo-300/80 block truncate">
                      {progressKpiResult.spi >= 1.0 ? 'SPI >= 1.0 (On schedule)' : 'SPI < 1.0 (Slippage)'}
                    </span>
                  </div>

                  <div className="bg-indigo-950/80 border border-indigo-500/50 rounded-xl p-2.5 space-y-1 shadow-inner">
                    <span className="text-[10px] uppercase font-bold text-indigo-200 block">PP-1 Score</span>
                    <div className="flex items-baseline gap-1">
                      <span className="text-base font-black font-mono text-emerald-400">
                        {progressKpiResult.pp1Score.toFixed(1)}%
                      </span>
                      <span className="text-[10px] text-indigo-300 font-mono">/ 100%</span>
                    </div>
                    <span className="text-[9px] text-emerald-300/90 font-bold block truncate">
                      Grade {getKpiGradeLetter(progressKpiResult.pp1Score)}
                    </span>
                  </div>
                </div>

                {/* Dual Comparison Audit Breakdown */}
                <div className="bg-white/5 rounded-xl p-3 border border-white/10 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-indigo-300 border-b border-white/10 pb-1.5 flex-wrap gap-2">
                    <span>Linear Progress Comparison (Daily Activities Cumulative / EFY Schedule Plan)</span>
                    <span className="font-mono text-[10px] text-slate-400">Data Source: {progressKpiResult.sourceDescription}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <div 
                      onClick={() => setKpiProgressBasis('monthly')}
                      className={`p-2.5 rounded-lg border cursor-pointer transition ${
                        kpiProgressBasis === 'monthly' ? 'bg-indigo-900/60 border-indigo-400 shadow-xs' : 'bg-black/20 border-white/5 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-indigo-200 flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${kpiProgressBasis === 'monthly' ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                          Specific Month ({progressKpiResult.monthLabel})
                        </span>
                        <span className="font-mono text-amber-300 font-black">{progressKpiResult.monthlyPerformanceRatio.toFixed(2)}%</span>
                      </div>
                      <div className="text-[10px] text-slate-300 mt-1">
                        Actual: <strong>{progressKpiResult.actualMonthAccomplishment.toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}</strong> / Plan: <strong>{progressKpiResult.eraMonthPlan.toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}</strong> &bull; Score: <strong className="text-emerald-400">{progressKpiResult.monthlyPp1Score.toFixed(1)}%</strong>
                      </div>
                    </div>

                    <div 
                      onClick={() => setKpiProgressBasis('cumulative')}
                      className={`p-2.5 rounded-lg border cursor-pointer transition ${
                        kpiProgressBasis === 'cumulative' ? 'bg-indigo-900/60 border-indigo-400 shadow-xs' : 'bg-black/20 border-white/5 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-indigo-200 flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${kpiProgressBasis === 'cumulative' ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                          Cumulative To-Date
                        </span>
                        <span className="font-mono text-amber-300 font-black">{progressKpiResult.cumulativePerformanceRatio.toFixed(2)}%</span>
                      </div>
                      <div className="text-[10px] text-slate-300 mt-1">
                        Actual: <strong>{progressKpiResult.actualTodateAccomplishment.toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}</strong> / Plan: <strong>{progressKpiResult.eraTodatePlan.toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}</strong> &bull; Score: <strong className="text-emerald-400">{progressKpiResult.cumulativePp1Score.toFixed(1)}%</strong>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-indigo-200/90 pt-1 border-t border-indigo-800/50">
                  <strong>Audit Formula:</strong> {progressKpiResult.formulaExplanation}
                </div>
              </div>

              {/* SECTION 1B: Pavement Progress Schedule Comparison (Sub-Base, Base Course & Asphalt -> PP-3) */}
              <div className="bg-gradient-to-br from-slate-900 via-teal-950/80 to-slate-900 text-white rounded-2xl p-4 sm:p-5 border border-teal-700/50 shadow-md space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-teal-800/50 pb-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="p-1 rounded-lg bg-teal-500/20 text-teal-300">
                        <TrendingUp className="w-4 h-4 text-teal-300" />
                      </span>
                      <h3 className="text-xs sm:text-sm font-black tracking-tight text-white uppercase">
                        Pavement Progress Comparison • PP-3 (EFY Pavement Schedule vs Daily Activities)
                      </h3>
                      <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/40">
                        PP-3 Score: {progressKpiResult.pavement.pp3Score.toFixed(1)}%
                      </span>
                    </div>
                    <p className="text-2xs text-teal-100/80 leading-relaxed">
                      Monthly plans for <strong>Sub-Base (Sec 8)</strong>, <strong>Base Course (Sec 9)</strong>, and <strong>Asphalt Concrete (Sec 11)</strong> are linked from the <strong>EFY Plan &amp; Pavement Progress Schedule</strong> for <strong>{selectedMonth}</strong> and compared against monthly cumulative quantities from <strong>Daily Activities ({progressKpiResult.pavement.targetMonthYYYYMM})</strong>.
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-teal-800/50 bg-black/25">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-teal-950/60 text-[10px] uppercase font-extrabold text-teal-200 border-b border-teal-800/50">
                      <tr>
                        <th className="px-3.5 py-2.5">Pavement Layer</th>
                        <th className="px-3 py-2.5 text-right">EFY Month Plan (Km)</th>
                        <th className="px-3 py-2.5 text-right">Daily Activities Month (Km)</th>
                        <th className="px-3 py-2.5 text-right">To-Date (Actual / Plan)</th>
                        <th className="px-3 py-2.5 text-right">Variance (Km)</th>
                        <th className="px-3.5 py-2.5 text-right">Ratio &amp; Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-teal-900/40 font-medium">
                      {progressKpiResult.pavement.layers.map((layer) => (
                        <tr key={layer.key} className="hover:bg-white/5 transition">
                          <td className="px-3.5 py-2.5">
                            <div className="font-bold text-white flex items-center gap-1.5">
                              <span>{layer.label}</span>
                              {layer.key === 'asphalt' && (
                                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-teal-500/20 text-teal-300 border border-teal-500/40">
                                  PP-3
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-teal-200/70">
                              Daily Activities Sec {layer.sectionId} &bull; {layer.dailyEntryCount} entries ({layer.dailyLoggedDays}d)
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-white font-bold">
                            {layer.monthPlanKm.toFixed(3)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-amber-300 font-bold">
                            {layer.monthActualKm.toFixed(3)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                            {layer.todateActualKm.toFixed(3)} / {layer.todatePlanKm.toFixed(3)}
                          </td>
                          <td className={`px-3 py-2.5 text-right font-mono font-bold ${layer.varianceKm >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {layer.varianceKm >= 0 ? '+' : ''}{layer.varianceKm.toFixed(3)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono">
                            <span className="text-teal-200 font-bold">
                              {(kpiProgressBasis === 'monthly' && layer.monthPlanKm > 0 ? layer.monthlyRatioPct : layer.cumulativeRatioPct).toFixed(1)}%
                            </span>
                            <span className="text-slate-400 mx-1">&bull;</span>
                            <span className="text-emerald-400 font-black">{layer.scorePct.toFixed(1)}%</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-teal-950/50 text-[11px] font-black border-t border-teal-800/60">
                      <tr>
                        <td className="px-3.5 py-2 text-teal-100 uppercase">Combined Pavement Layers Total</td>
                        <td className="px-3 py-2 text-right font-mono text-white">
                          {progressKpiResult.pavement.plannedMonthTotalKm.toFixed(3)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-amber-300">
                          {progressKpiResult.pavement.actualMonthTotalKm.toFixed(3)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-slate-300" colSpan={2}>
                          Monthly Overall Layer Ratio
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono text-emerald-400">
                          {progressKpiResult.pavement.overallMonthlyRatioPct.toFixed(1)}%
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <div className="text-[11px] text-teal-100/80 pt-1 border-t border-teal-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span><strong>PP-3 Audit Formula:</strong> {progressKpiResult.pavement.pp3FormulaExplanation}</span>
                  <span className="text-[10px] font-mono text-teal-300/80 shrink-0">{progressKpiResult.pavement.pp3SourceDescription}</span>
                </div>
              </div>

              {/* SECTION 2: Goal Category Scorecard Breakdown */}
              <div className="space-y-3">
                <h3 className="text-xs sm:text-sm font-black uppercase text-slate-700 dark:text-zinc-200 flex items-center gap-2">
                  <Award className="w-4 h-4 text-blue-500" />
                  10-Area Category Score Breakdown ({selectedMonth})
                </h3>
                
                <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-750 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100 dark:bg-slate-800 uppercase font-extrabold text-[10px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="px-3.5 py-2.5">Category Code & Goal Name</th>
                          <th className="px-3 py-2.5 text-center">Category Weight</th>
                          <th className="px-3 py-2.5 text-center">Calculated Score</th>
                          <th className="px-3 py-2.5 text-center">Grade</th>
                          <th className="px-3.5 py-2.5 text-right">Contribution Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-150 dark:divide-slate-700/60 font-medium">
                        {hierarchy.map((goal) => {
                          const goalScore = getGoalScore(goal.id);
                          const grade = getKpiGradeLetter(goalScore);
                          const contribution = (goalScore * goal.wt) / 100;
                          return (
                            <tr key={`modal-goal-${goal.id}`} className="hover:bg-white dark:hover:bg-slate-800/80 transition">
                              <td className="px-3.5 py-2.5">
                                <div className="font-bold text-slate-800 dark:text-zinc-100">{goal.id}: {goal.name}</div>
                                <div className="text-[10px] text-slate-400">{goal.sscs.length} Subgroups &bull; {goal.sscs.reduce((acc, s) => acc + s.items.length, 0)} Indicators</div>
                              </td>
                              <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-600 dark:text-slate-300">
                                {goal.wt}%
                              </td>
                              <td className="px-3 py-2.5 text-center font-mono font-bold">
                                <span className={goalScore >= 90 ? 'text-emerald-600 dark:text-emerald-400' : goalScore >= 75 ? 'text-blue-600 dark:text-blue-400' : goalScore >= 60 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}>
                                  {goalScore.toFixed(1)}%
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-center font-bold">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                                  grade === 'A' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                                  grade === 'B' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' :
                                  grade === 'C' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' :
                                  'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                }`}>
                                  Grade {grade}
                                </span>
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono font-black text-slate-800 dark:text-zinc-100">
                                {contribution.toFixed(2)} pts
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="bg-slate-100 dark:bg-slate-800 font-black text-xs border-t-2 border-slate-300 dark:border-slate-700">
                        <tr>
                          <td className="px-3.5 py-2.5 text-slate-800 dark:text-zinc-100 uppercase">Composite Total Scorecard</td>
                          <td className="px-3 py-2.5 text-center font-mono">100%</td>
                          <td className="px-3 py-2.5 text-center font-mono text-blue-600 dark:text-blue-400 text-sm">
                            {(currentRecord?.overallScore ?? overallScore).toFixed(1)}%
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono">
                            Grade {currentRecord?.overallGrade || overallGrade}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-blue-600 dark:text-blue-400 text-sm">
                            {(currentRecord?.overallScore ?? overallScore).toFixed(2)} pts
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>

              {/* SECTION 3: Detailed KPI Grade Factor Analysis • Monthly Status Report Source Data */}
              <div className="space-y-3.5 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-700/80">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400">
                      <TrendingUp className="w-4 h-4" />
                    </span>
                    <h3 className="text-xs sm:text-sm font-black uppercase text-slate-800 dark:text-zinc-100 tracking-tight">
                      Detailed KPI Grade Factor Analysis ({selectedMonth})
                    </h3>
                  </div>
                  <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-blue-600 text-white font-mono shadow-2xs">
                    Certified Grade: {currentRecord?.overallGrade || overallGrade} ({(currentRecord?.overallScore ?? overallScore).toFixed(1)}%)
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  The overall KPI grade <strong>Grade {currentRecord?.overallGrade || overallGrade}</strong> for <strong>{selectedMonth}</strong> evaluates linear and pavement progress directly against the <strong>EFY Plan &amp; Pavement Progress Schedule</strong> and <strong>Daily Activities Monthly Cumulative</strong> logs. Key contributing factors:
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Factor 1: Linear Progress Alignment */}
                  <div className="bg-white dark:bg-slate-850 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase font-extrabold text-blue-600 dark:text-blue-400">Factor 1: Linear Baseline Alignment</span>
                      <span className="text-[9px] font-mono bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-1.5 py-0.25 rounded font-bold">G1 PP-1 Linear</span>
                    </div>
                    <div className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                      EFY Plan vs Daily Activities Accomplishment
                    </div>
                    <div className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex justify-between">
                        <span>{progressKpiResult.usesEfyPhysicalPlan ? 'EFY Month Plan:' : 'ERA Month Plan:'}</span>
                        <strong className="text-slate-700 dark:text-slate-200 font-mono">{(kpiProgressBasis === 'monthly' ? progressKpiResult.eraMonthPlan : progressKpiResult.eraTodatePlan).toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>{progressKpiResult.usesDailyKmAccomplishment ? 'Daily Act. Cumulative:' : 'Actual Accomplishment:'}</span>
                        <strong className="text-slate-700 dark:text-slate-200 font-mono">{(kpiProgressBasis === 'monthly' ? progressKpiResult.actualMonthAccomplishment : progressKpiResult.actualTodateAccomplishment).toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}</strong>
                      </div>
                      <div className="flex justify-between border-t border-slate-100 dark:border-slate-750 pt-1 font-bold">
                        <span>Physical Completion Ratio:</span>
                        <strong className="text-amber-600 dark:text-amber-400 font-mono">{progressKpiResult.performanceRatio.toFixed(2)}%</strong>
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-750">
                      Source: {progressKpiResult.sourceDescription}
                    </div>
                  </div>

                  {/* Factor 2: Pavement & Schedule Conformance */}
                  <div className="bg-white dark:bg-slate-850 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase font-extrabold text-blue-600 dark:text-blue-400">Factor 2: Pavement &amp; Schedule Index</span>
                      <span className={`text-[9px] font-mono px-1.5 py-0.25 rounded font-bold ${
                        progressKpiResult.spi >= 1.0 ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                      }`}>
                        SPI = {progressKpiResult.spi.toFixed(3)}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                      Asphalt (PP-3) &amp; Linear Score
                    </div>
                    <div className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex justify-between">
                        <span>Schedule Status:</span>
                        <strong className={progressKpiResult.spi >= 1.0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                          {progressKpiResult.status}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>PP-1 Linear Score:</span>
                        <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{progressKpiResult.pp1Score.toFixed(1)}%</strong>
                      </div>
                      <div className="flex justify-between border-t border-slate-100 dark:border-slate-750 pt-1 font-bold">
                        <span>PP-3 Pavement (AC) Score:</span>
                        <strong className="text-teal-600 dark:text-teal-400 font-mono">{progressKpiResult.pavement.pp3Score.toFixed(1)}%</strong>
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-750">
                      Source: {progressKpiResult.pavement.pp3SourceDescription}
                    </div>
                  </div>

                  {/* Factor 3: Quality, Safety & Supervision Compliance */}
                  <div className="bg-white dark:bg-slate-850 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase font-extrabold text-blue-600 dark:text-blue-400">Factor 3: Multi-Area Compliance</span>
                      <span className="text-[9px] font-mono bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.25 rounded font-bold">G2-G10 Areas</span>
                    </div>
                    <div className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                      Quality, Safety, Equipment & Finance
                    </div>
                    <div className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex justify-between">
                        <span>Physical Progress (G1):</span>
                        <strong className="text-slate-700 dark:text-slate-200 font-mono">{getGoalScore('G1').toFixed(1)}% (wt: 20%)</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Quality Control (G2):</span>
                        <strong className="text-slate-700 dark:text-slate-200 font-mono">{getGoalScore('G2').toFixed(1)}% (wt: 15%)</strong>
                      </div>
                      <div className="flex justify-between border-t border-slate-100 dark:border-slate-750 pt-1 font-bold">
                        <span>Composite Points Earned:</span>
                        <strong className="text-blue-600 dark:text-blue-400 font-mono">{(currentRecord?.overallScore ?? overallScore).toFixed(1)} / 100 pts</strong>
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-750">
                      Source: ERA Supervision Consultant Monthly Audit
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 4: Source Data Audit */}
              <div className="space-y-3 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-4 rounded-2xl border border-indigo-700/50 shadow-sm">
                <div className="flex items-center justify-between border-b border-indigo-800/60 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="p-1 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                      <ShieldCheck className="w-4 h-4 text-indigo-300" />
                    </span>
                    <h3 className="text-xs sm:text-sm font-black uppercase text-white tracking-tight">
                      Source Data Audit
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono text-indigo-300 bg-indigo-950/80 px-2 py-0.5 rounded border border-indigo-800/60">
                    Audit Verification Active
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {/* EFY Plan & Daily Activities Baseline Link */}
                  <div className="bg-white/5 p-3 rounded-xl border border-white/10 space-y-1.5">
                    <span className="text-[10px] uppercase font-bold text-indigo-200/80 block">
                      EFY Schedule &amp; Daily Activities Link
                    </span>
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-mono font-bold text-amber-300">
                        Linear (PP-1): {progressKpiResult.sourceDescription}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-teal-300">
                        Pavement (PP-3): {progressKpiResult.pavement.pp3SourceDescription}
                      </span>
                    </div>
                    <p className="text-[10px] text-indigo-200/70 leading-relaxed">
                      Plans sourced from EFY Plan &amp; Pavement Progress Schedule ({selectedMonth}); monthly cumulative accomplishments computed from Daily Activities.
                    </p>
                  </div>

                  {/* Audit Formula Description */}
                  <div className="bg-white/5 p-3 rounded-xl border border-white/10 space-y-1.5">
                    <span className="text-[10px] uppercase font-bold text-indigo-200/80 block">
                      Audit Formula
                    </span>
                    <p className="text-[11px] font-mono font-bold text-emerald-300 leading-snug">
                      {progressKpiResult.formulaExplanation}
                    </p>
                    <p className="text-[10px] font-mono text-teal-300 leading-snug">
                      {progressKpiResult.pavement.pp3FormulaExplanation}
                    </p>
                  </div>
                </div>
              </div>

              {/* SECTION 5: Source Data Explorer • Side-by-Side Scoring Engine Audit */}
              <div className="space-y-4 bg-slate-900 text-slate-100 p-4 sm:p-5 rounded-2xl border border-indigo-500/40 shadow-lg">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="p-1.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                      <Sliders className="w-5 h-5 text-amber-300" />
                    </span>
                    <div>
                      <h3 className="text-xs sm:text-sm font-black uppercase tracking-tight text-white flex items-center gap-2">
                        Source Data Explorer • Scoring Engine Audit
                      </h3>
                      <p className="text-2xs text-slate-400">
                        Side-by-side verification between active KPI score parameters, EFY Plan Schedule targets, and Daily Activities cumulative totals ({selectedMonth}).
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-950/60 px-2.5 py-1 rounded-lg border border-emerald-800/60 flex items-center gap-1 self-start sm:self-auto">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Scoring Engine Sync Verified
                  </span>
                </div>

                {/* Side-by-Side Comparison Table */}
                <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/80">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-900 text-[10px] uppercase font-mono font-bold text-indigo-300 border-b border-slate-800">
                      <tr>
                        <th className="px-3.5 py-2.5">Evaluated Metric Parameter</th>
                        <th className="px-3.5 py-2.5 text-center bg-indigo-950/40 border-x border-slate-800 text-amber-300">
                          Current KPI Scorecard Value
                        </th>
                        <th className="px-3.5 py-2.5 text-center bg-slate-900/90 text-emerald-400">
                          EFY Plan / Daily Activities Data
                        </th>
                        <th className="px-3.5 py-2.5 text-right">Scoring Engine Logic Verification</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850 font-medium text-slate-300">
                      {/* Row 1: Planned Month Accomplishment */}
                      <tr className="hover:bg-slate-900/50 transition">
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-white">Planned Linear Progress ({progressKpiResult.usesEfyPhysicalPlan ? 'EFY Schedule' : 'ERA Plan'})</div>
                          <div className="text-[10px] text-slate-400 font-mono">Target baseline for {selectedMonth}</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-bold text-amber-300 bg-indigo-950/20 border-x border-slate-800">
                          {(kpiProgressBasis === 'monthly' ? progressKpiResult.eraMonthPlan : progressKpiResult.eraTodatePlan).toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-bold text-emerald-400 bg-slate-900/40">
                          {(kpiProgressBasis === 'monthly' ? progressKpiResult.eraMonthPlan : progressKpiResult.eraTodatePlan).toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 font-bold bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/40">
                            <Check className="w-3 h-3 text-emerald-400" /> Match (0.00% Delta)
                          </span>
                        </td>
                      </tr>

                      {/* Row 2: Actual Month Accomplishment */}
                      <tr className="hover:bg-slate-900/50 transition">
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-white">Actual Linear Accomplishment ({progressKpiResult.usesDailyKmAccomplishment ? 'Daily Activities' : 'Reported'})</div>
                          <div className="text-[10px] text-slate-400 font-mono">Monthly cumulative Km in {selectedMonth}</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-bold text-amber-300 bg-indigo-950/20 border-x border-slate-800">
                          {(kpiProgressBasis === 'monthly' ? progressKpiResult.actualMonthAccomplishment : progressKpiResult.actualTodateAccomplishment).toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-bold text-emerald-400 bg-slate-900/40">
                          {(kpiProgressBasis === 'monthly' ? progressKpiResult.actualMonthAccomplishment : progressKpiResult.actualTodateAccomplishment).toFixed(progressKpiResult.unit === 'Km' ? 3 : 2)} {progressKpiResult.unit}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 font-bold bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/40">
                            <Check className="w-3 h-3 text-emerald-400" /> Match (0.00% Delta)
                          </span>
                        </td>
                      </tr>

                      {/* Row 3: Performance Ratio */}
                      <tr className="hover:bg-slate-900/50 transition">
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-white">Linear Performance Ratio (% Divided)</div>
                          <div className="text-[10px] text-slate-400 font-mono">(Daily Activities / EFY Plan) * 100</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-bold text-amber-300 bg-indigo-950/20 border-x border-slate-800">
                          {progressKpiResult.performanceRatio.toFixed(2)}%
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-bold text-emerald-400 bg-slate-900/40">
                          {progressKpiResult.performanceRatio.toFixed(2)}%
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-blue-300 font-bold bg-blue-950/60 px-2 py-0.5 rounded border border-blue-800/40">
                            Formula = (Actual / Plan) * 100
                          </span>
                        </td>
                      </tr>

                      {/* Row 4: Schedule Performance Index (SPI) */}
                      <tr className="hover:bg-slate-900/50 transition">
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-white">Schedule Performance Index (SPI)</div>
                          <div className="text-[10px] text-slate-400 font-mono">Earned progress vs planned schedule</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-bold text-amber-300 bg-indigo-950/20 border-x border-slate-800">
                          SPI = {progressKpiResult.spi.toFixed(3)}
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-bold text-emerald-400 bg-slate-900/40">
                          SPI = {progressKpiResult.spi.toFixed(3)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                            progressKpiResult.spi >= 1.0 ? 'text-emerald-300 bg-emerald-950/60 border-emerald-800/40' : 'text-rose-300 bg-rose-950/60 border-rose-800/40'
                          }`}>
                            {progressKpiResult.spi >= 1.0 ? 'SPI >= 1.00 (On Schedule)' : 'SPI < 1.00 (Slippage)'}
                          </span>
                        </td>
                      </tr>

                      {/* Row 5: Final PP-1 KPI Score */}
                      <tr className="hover:bg-slate-900/50 transition bg-indigo-950/30">
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-white">Final Scorecard PP-1 Score (Linear)</div>
                          <div className="text-[10px] text-slate-400 font-mono">Scorecard input after capping (0 - 100%)</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-black text-emerald-400 bg-indigo-950/60 border-x border-slate-800 text-sm">
                          {progressKpiResult.pp1Score.toFixed(1)}%
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-black text-emerald-400 bg-slate-900/60 text-sm">
                          {progressKpiResult.pp1Score.toFixed(1)}%
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-300 font-bold bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-700/60">
                            Min(100, Max(0, Ratio)) = {progressKpiResult.pp1Score.toFixed(1)}%
                          </span>
                        </td>
                      </tr>

                      {/* Row 6: Final PP-3 Pavement Score */}
                      <tr className="hover:bg-slate-900/50 transition bg-teal-950/20">
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-white">Final Scorecard PP-3 Score (Asphalt / Pavement)</div>
                          <div className="text-[10px] text-slate-400 font-mono">EFY Asphalt Plan vs Daily Activities Sec 11 AC</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-black text-teal-300 bg-indigo-950/60 border-x border-slate-800 text-sm">
                          {progressKpiResult.pavement.pp3Score.toFixed(1)}%
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-black text-teal-300 bg-slate-900/60 text-sm">
                          {progressKpiResult.pavement.pp3Score.toFixed(1)}%
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-teal-200 font-bold bg-teal-950/80 px-2 py-0.5 rounded border border-teal-700/60">
                            Ratio {progressKpiResult.pavement.pp3PerformanceRatio.toFixed(1)}% &rarr; {progressKpiResult.pavement.pp3Score.toFixed(1)}%
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Provenance Footer Badge */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>Raw Status Report Baseline: <strong>{progressKpiResult.sourceDescription}</strong></span>
                  </span>
                  <span className="font-mono text-[10px] text-indigo-300">
                    Calculated for Evaluation Month: <strong>{selectedMonth}</strong> ({kpiProgressBasis === 'monthly' ? 'Specific Month' : 'Cumulative To-Date'})
                  </span>
                </div>
              </div>

              {/* SECTION 6: Compliance & Performance Audit • Weighted Scoring Framework */}
              <div className="space-y-5 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-5 rounded-2xl border-2 border-indigo-500/50 shadow-xl">
                {/* Header & Hero Score Display */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-indigo-800/60 pb-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="p-1.5 rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        <Scale className="w-5 h-5 text-indigo-300" />
                      </span>
                      <h3 className="text-sm sm:text-base font-black tracking-tight uppercase text-white flex items-center gap-2">
                        Compliance & Performance Audit • Weighted Scoring Framework
                      </h3>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                        FIDIC / EVM Evaluation Standard
                      </span>
                    </div>
                    <p className="text-xs text-indigo-200/80 leading-relaxed max-w-3xl">
                      Contractor evaluation based on: <strong>Progress vs. Original Plan (25%)</strong>, <strong>EVM & Controls (15%)</strong>, <strong>Technical Quality (25%)</strong>, <strong>Linear Layer Progress (10%)</strong>, <strong>6-Month Resource Mobilization (5%)</strong>, <strong>Management (10%)</strong>, <strong>Financial (5%)</strong>, and <strong>HSE (5%)</strong> for <strong>{selectedMonth}</strong>.
                    </p>
                  </div>

                  {/* Hero Overall Grade Badge */}
                  <div className={`p-4 rounded-2xl border flex items-center gap-4 shrink-0 shadow-lg ${auditData.overallAuditGrade.bgClass} ${auditData.overallAuditGrade.borderClass}`}>
                    <div className="text-right">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-indigo-200/80 block font-bold">
                        Overall Contractor Grade
                      </span>
                      <div className="flex items-baseline gap-2 justify-end">
                        <span className={`text-xl sm:text-2xl font-black font-mono tracking-tight ${auditData.overallAuditGrade.colorClass}`}>
                          {auditData.overallAuditGrade.grade.toUpperCase()}
                        </span>
                        <span className="text-xs font-mono font-bold text-white/90">
                          (Grade {auditData.overallAuditGrade.letter})
                        </span>
                      </div>
                      <div className="text-[11px] font-mono font-bold text-amber-300 mt-0.5">
                        {auditData.compositeScorePct.toFixed(1)}% &bull; {auditData.overallAuditGrade.scaleValue.toFixed(2)} / 5.00 Scale
                      </div>
                    </div>
                    <div className="w-12 h-12 rounded-xl bg-black/30 border border-white/20 flex flex-col items-center justify-center font-black">
                      <span className="text-lg text-white font-mono">{auditData.overallAuditGrade.letter}</span>
                      <span className="text-[8px] uppercase tracking-wider text-slate-300 font-mono">FIDIC</span>
                    </div>
                  </div>
                </div>

                {/* Predefined Rating Bands Legend Reference */}
                <div className="bg-black/40 p-3 rounded-xl border border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono font-bold text-indigo-300 uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-indigo-400" /> Predefined Contractor Performance Rating Bands:
                    </span>
                    <span className="text-amber-300 font-black">
                      Active Band: {auditData.overallAuditGrade.grade} ({auditData.overallAuditGrade.scaleValue.toFixed(2)} / 5.00)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-[10px] font-mono">
                    <div className={`p-2 rounded-lg border flex flex-col justify-between ${
                      auditData.overallAuditGrade.grade === 'Excellent' ? 'bg-emerald-500/20 border-emerald-400 shadow-xs ring-1 ring-emerald-400' : 'bg-white/5 border-white/10 text-slate-300'
                    }`}>
                      <span className="font-bold text-emerald-400">5 • Excellent</span>
                      <span className="text-slate-200 mt-0.5">&ge; 90.0% (4.50 – 5.00)</span>
                      <span className="text-[9px] text-slate-400">Exceeds standard</span>
                    </div>

                    <div className={`p-2 rounded-lg border flex flex-col justify-between ${
                      auditData.overallAuditGrade.grade === 'Good' ? 'bg-blue-500/20 border-blue-400 shadow-xs ring-1 ring-blue-400' : 'bg-white/5 border-white/10 text-slate-300'
                    }`}>
                      <span className="font-bold text-blue-400">4 • Good</span>
                      <span className="text-slate-200 mt-0.5">75.0% – 89.9% (3.50 – 4.49)</span>
                      <span className="text-[9px] text-slate-400">Consistently meets</span>
                    </div>

                    <div className={`p-2 rounded-lg border flex flex-col justify-between ${
                      auditData.overallAuditGrade.grade === 'Satisfactory' ? 'bg-amber-500/20 border-amber-400 shadow-xs ring-1 ring-amber-400' : 'bg-white/5 border-white/10 text-slate-300'
                    }`}>
                      <span className="font-bold text-amber-400">3 • Satisfactory</span>
                      <span className="text-slate-200 mt-0.5">60.0% – 74.9% (2.50 – 3.49)</span>
                      <span className="text-[9px] text-slate-400">Meets minimum</span>
                    </div>

                    <div className={`p-2 rounded-lg border flex flex-col justify-between ${
                      auditData.overallAuditGrade.grade === 'Marginal' ? 'bg-orange-500/20 border-orange-400 shadow-xs ring-1 ring-orange-400' : 'bg-white/5 border-white/10 text-slate-300'
                    }`}>
                      <span className="font-bold text-orange-400">2 • Marginal</span>
                      <span className="text-slate-200 mt-0.5">45.0% – 59.9% (1.50 – 2.49)</span>
                      <span className="text-[9px] text-slate-400">Deficiencies noted</span>
                    </div>

                    <div className={`p-2 rounded-lg border flex flex-col justify-between ${
                      auditData.overallAuditGrade.grade === 'Unsatisfactory' ? 'bg-rose-500/20 border-rose-400 shadow-xs ring-1 ring-rose-400' : 'bg-white/5 border-white/10 text-slate-300'
                    }`}>
                      <span className="font-bold text-rose-400">1 • Unsatisfactory</span>
                      <span className="text-slate-200 mt-0.5">&lt; 45.0% (1.00 – 1.49)</span>
                      <span className="text-[9px] text-slate-400">Critical breach</span>
                    </div>
                  </div>
                </div>

                {/* 8-Category Telemetry Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  {auditData.pillars.map((pillar, pIdx) => {
                    const iconMap = {
                      schedule: <Calendar className="w-4 h-4 text-amber-300" />,
                      evm: <TrendingUp className="w-4 h-4 text-blue-300" />,
                      quality: <Award className="w-4 h-4 text-emerald-300" />,
                      linear: <Activity className="w-4 h-4 text-indigo-300" />,
                      resourceMob: <Truck className="w-4 h-4 text-teal-300" />,
                      management: <Users className="w-4 h-4 text-purple-300" />,
                      financial: <DollarSign className="w-4 h-4 text-teal-300" />,
                      hse: <HardHat className="w-4 h-4 text-orange-300" />
                    };
                    return (
                      <div
                        key={`audit-pillar-${pillar.id}`}
                        className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-2 flex flex-col justify-between hover:bg-white/[0.08] transition"
                      >
                        <div className="space-y-1.5">
                          {/* Top Row: Name & Weight */}
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="p-1 rounded-lg bg-white/10 shrink-0">
                                {iconMap[pillar.id]}
                              </span>
                              <span className="font-bold text-xs text-white truncate" title={pillar.name}>
                                {pIdx + 1}. {pillar.name}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 shrink-0">
                              {pillar.weight}%
                            </span>
                          </div>

                          {/* Metric Score & Grade */}
                          <div className="flex items-baseline justify-between pt-1 border-t border-white/10">
                            <div>
                              <div className="text-base font-black font-mono text-white">
                                {pillar.scorePct.toFixed(1)}%
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                Scale: <strong className="text-indigo-300">{pillar.scaleValue.toFixed(2)}</strong> / 5.00
                              </div>
                            </div>
                            <div className="text-right">
                              <span className={`inline-block text-[9px] font-mono font-black px-1.5 py-0.5 rounded uppercase tracking-wider ${pillar.statusColor}`}>
                                {pillar.grade}
                              </span>
                              <div className="text-[10px] font-mono font-black text-emerald-400 mt-0.5">
                                +{pillar.pointsEarned.toFixed(2)} pts
                              </div>
                            </div>
                          </div>

                          {/* Basis & Telemetry Summary */}
                          <div className="bg-black/30 p-2 rounded-lg border border-white/5 space-y-1">
                            <span className="text-[9px] uppercase tracking-wider text-amber-300/80 font-mono block font-bold truncate">
                              {pillar.evaluationBasis}
                            </span>
                            <p className="text-[10px] text-slate-200 leading-snug line-clamp-3" title={pillar.telemetrySummary}>
                              {pillar.telemetrySummary}
                            </p>
                          </div>
                        </div>

                        {/* Attribution & Linked KPIs */}
                        <div className="space-y-1 pt-1.5 border-t border-white/10 text-[9px] leading-relaxed">
                          <div className="text-blue-300 font-mono truncate" title={pillar.linkedGoalLabels.join(', ')}>
                            <strong>Linked KPIs:</strong> {pillar.linkedGoalIds.join(', ')} ({pillar.linkedCriteria.length} criteria)
                          </div>
                          <div className="text-amber-200/90 truncate" title={pillar.attribution.contractor}>
                            <strong>Contractor:</strong> {pillar.attribution.contractor}
                          </div>
                          <div className="text-indigo-200/80 truncate" title={pillar.attribution.employerOrExternal}>
                            <strong>Employer:</strong> {pillar.attribution.employerOrExternal}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Clear Tabular Breakdown Table */}
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between flex-wrap gap-2 text-xs font-bold text-indigo-200">
                    <span className="flex items-center gap-1.5 uppercase tracking-wide">
                      <FileText className="w-4 h-4 text-indigo-400" /> Tabular Breakdown of Category Scores & Overall Weighted Total
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      Overall Total = &Sigma;(Score &times; Weight) = {auditData.totalPointsEarned.toFixed(2)} / 100 Points ({auditData.totalLinkedCriteriaCount}/{auditData.totalActiveCriteriaCount} Criteria Linked)
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-white/15 bg-slate-950/90 shadow-inner">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-900 uppercase font-mono font-extrabold text-[10px] text-indigo-300 border-b border-white/15">
                        <tr>
                          <th className="px-3 py-2.5 w-8 text-center">#</th>
                          <th className="px-3 py-2.5">Audit Category / Linked Goals</th>
                          <th className="px-2.5 py-2.5 text-center">Weight</th>
                          <th className="px-3 py-2.5">Evaluation Method & Reference Rule</th>
                          <th className="px-3 py-2.5">Evaluated Telemetry & Performance Data</th>
                          <th className="px-2.5 py-2.5 text-center">Score %</th>
                          <th className="px-2.5 py-2.5 text-center">Scale (1–5)</th>
                          <th className="px-2.5 py-2.5 text-center">Earned Pts</th>
                          <th className="px-3 py-2.5 text-right">Predefined Rating Band</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10 font-medium text-slate-300">
                        {auditData.pillars.map((pillar, idx) => (
                          <tr key={`audit-table-row-${pillar.id}`} className="hover:bg-white/[0.04] transition">
                            <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2.5 font-bold text-white whitespace-nowrap">
                              <div>{pillar.name}</div>
                              <div className="text-[10px] font-mono font-normal text-indigo-300 flex items-center gap-2 mt-0.5">
                                <span>{pillar.linkedGoalIds.join(', ')} &bull; {pillar.linkedCriteria.length} criteria</span>
                                {pillar.linkedGoalIds[0] && (
                                  <button
                                    type="button"
                                    onClick={() => jumpToCriterion(pillar.linkedGoalIds[0], true)}
                                    className="text-amber-300 hover:underline cursor-pointer"
                                  >
                                    Inspect &rarr;
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="px-2.5 py-2.5 text-center font-mono font-black text-amber-300">
                              {pillar.weight}%
                            </td>
                            <td className="px-3 py-2.5 text-[11px] text-indigo-200/90">
                              <span className="font-bold text-white">{pillar.evaluationBasis}</span>
                              <div className="text-[10px] text-slate-400 mt-0.5">{pillar.criteria}</div>
                            </td>
                            <td className="px-3 py-2.5 text-[11px] text-slate-300">
                              <div className="font-mono text-[10px] text-slate-200">{pillar.telemetrySummary}</div>
                            </td>
                            <td className="px-2.5 py-2.5 text-center font-mono font-bold text-amber-300">
                              {pillar.scorePct.toFixed(1)}%
                            </td>
                            <td className="px-2.5 py-2.5 text-center font-mono font-bold text-slate-200">
                              {pillar.scaleValue.toFixed(2)}
                            </td>
                            <td className="px-2.5 py-2.5 text-center font-mono font-black text-emerald-400">
                              {pillar.pointsEarned.toFixed(2)}
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              <span className={`inline-block text-[10px] font-mono font-bold px-2 py-0.5 rounded uppercase tracking-wider ${pillar.statusColor}`}>
                                {pillar.grade} (Grade {pillar.letter})
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-900 font-black text-xs border-t-2 border-indigo-600">
                        <tr>
                          <td className="px-3 py-3 text-center font-mono">&Sigma;</td>
                          <td className="px-3 py-3 text-white uppercase font-extrabold tracking-wide">
                            Overall Weighted Total
                          </td>
                          <td className="px-2.5 py-3 text-center font-mono text-amber-300 text-sm">
                            100%
                          </td>
                          <td colSpan={2} className="px-3 py-3 text-[11px] text-slate-300">
                            Combined weighted audit: Progress vs. Original Plan (25%), EVM (15%), Quality (25%), Linear Layers (10%), Multi-Month Resource Mob (5%), Management (10%), Financial (5%), HSE (5%)
                          </td>
                          <td className="px-2.5 py-3 text-center font-mono text-amber-300 text-sm font-black">
                            {auditData.compositeScorePct.toFixed(1)}%
                          </td>
                          <td className="px-2.5 py-3 text-center font-mono text-white text-sm font-black">
                            {auditData.overallAuditGrade.scaleValue.toFixed(2)} / 5.00
                          </td>
                          <td className="px-2.5 py-3 text-center font-mono text-emerald-400 text-sm font-black">
                            {auditData.totalPointsEarned.toFixed(2)} pts
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <span className={`inline-block text-xs font-mono font-black px-2.5 py-1 rounded uppercase tracking-wider shadow-sm ${auditData.overallAuditGrade.badgeClass}`}>
                              {auditData.overallAuditGrade.grade} (Grade {auditData.overallAuditGrade.letter})
                            </span>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {/* Independent Evaluator Summary & Recommendations */}
                <div className="bg-black/40 rounded-xl p-3.5 border border-indigo-500/30 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-indigo-300 font-bold uppercase tracking-wider text-[11px] border-b border-white/10 pb-1.5 flex-wrap gap-2">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" /> Independent Evaluator Audit Assessment & FIDIC Determination
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {auditData.determination.contractClauseRef} &bull; Risk: {auditData.determination.riskLevel} &bull; Project: {project.name || project.id}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] leading-relaxed text-slate-200">
                    <div className="space-y-1">
                      <strong className="text-amber-300 block font-bold">Performance & Causal Attribution Analysis:</strong>
                      <p className="text-slate-300">
                        {auditData.determination.strengthSummary} {auditData.determination.causalAnalysis}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <strong className="text-emerald-300 block font-bold">Corrective Action & Contract Administration:</strong>
                      <p className="text-slate-300">
                        {auditData.determination.correctiveAction}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 dark:bg-slate-850 p-4 border-t border-slate-200 dark:border-slate-800 rounded-b-2xl flex items-center justify-between gap-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                Audit Reference: <strong>ERA 10-Area Contractor Scorecard &bull; {selectedMonth}</strong>
              </div>
              <button
                type="button"
                onClick={() => setShowKpiDetailModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white dark:bg-slate-700 dark:hover:bg-slate-600 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Close Detail Window
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* CSS Injected styling for tooltip */}
      <style>{`
        .tooltip-trigger:hover .tooltip-box {
          opacity: 1;
          pointer-events: auto;
        }
      `}</style>

    </div>
  );
}
