import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  CalendarRange, Plus, Trash2, Activity, ArrowUpToLine, AlertCircle, AlertTriangle, X,
  ClipboardList, MessageSquare, CheckCircle2, Lock, Unlock, ShieldCheck, Link2
} from 'lucide-react';
import { Project, MonthlyProgress, EfyAnnualLayerPlan, User, canUnlockLocks, isIctUserAdmin } from '../types';
import { 
  resolveCurrentMonthKey, 
  isSameMonth, 
  ensureLiveRowForActual, 
  insertMonthAboveLiveRow, 
  parseMonthKey, 
  MONTH_NAMES,
  getPreviousColumnValue,
  validateMonthlyCellUpdate,
  findActualsExceedingLive,
  clampActualsToLiveValue
} from '../lib/monthlySync';
import { isStrictDirectorateAdmin, isStrictMasterAdmin } from '../lib/monthlyEvaluationLocks';
import { aggregateDailyDataByMonth, MonthlyDailySyncSummary } from '../lib/dailyActivitiesSync';
import {
  buildProjectUpdatesFromMonthlyActual,
  computeProgressPlanLengthLinkPct,
  resolveMonthlyProgressTargetKey
} from '../lib/efyPlanSync';
import { EfyPlanTableSection } from './EfyPlanTableSection';
import { SubmittalConfirmModal, ConfirmDialogState } from './SubmittalModals';

interface MonthlyScurveViewProps {
  project: Project;
  isReadonly?: boolean;
  currentUser?: User | null;
  onUpdateMonthly: (monthly: MonthlyProgress[]) => void;
  onUpdateEfyPlans?: (efyPlans: Record<string, EfyAnnualLayerPlan>, actionDesc?: string) => void;
  onProjectUpdate?: (updates: Partial<Project>, reason?: string) => void;
}

interface EditableCellProps {
  id?: string;
  value: number | string | null | undefined;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: string;
  className?: string;
  placeholder?: string;
  title?: string;
  onCommit: (val: number | '') => void;
}

const EditableCell: React.FC<EditableCellProps> = ({
  id,
  value,
  disabled,
  min,
  max,
  step = '0.01',
  className = '',
  placeholder = '',
  title = '',
  onCommit,
}) => {
  const formatInitial = (v: number | string | null | undefined) => {
    if (v === null || v === undefined || v === '') return '';
    return String(v);
  };

  const [textValue, setTextValue] = useState<string>(() => formatInitial(value));
  const [isFocused, setIsFocused] = useState<boolean>(false);

  // Synchronize with external value changes when not actively typing/focused
  React.useEffect(() => {
    if (!isFocused) {
      setTextValue(formatInitial(value));
    }
  }, [value, isFocused]);

  const commitValue = () => {
    const trimmed = textValue.trim();
    const prevNorm = value === null || value === undefined || value === '' ? '' : Number(value);
    if (trimmed === '') {
      if (prevNorm !== '') onCommit('');
      return;
    }
    const num = parseFloat(trimmed);
    if (isNaN(num)) {
      setTextValue(formatInitial(value));
      return;
    }
    const clamped = Math.min(100, Math.max(0, num));
    if (prevNorm === clamped) return;
    onCommit(clamped);
  };

  return (
    <input
      id={id}
      type="number"
      step={step}
      min={min}
      max={max}
      value={textValue}
      disabled={disabled}
      placeholder={placeholder}
      title={title}
      className={className}
      onFocus={(e) => {
        setIsFocused(true);
        e.target.select();
      }}
      onChange={(e) => {
        setTextValue(e.target.value);
      }}
      onBlur={() => {
        setIsFocused(false);
        commitValue();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setTextValue(formatInitial(value));
          setIsFocused(false);
          e.currentTarget.blur();
        }
      }}
    />
  );
};

export default function MonthlyScurveView({
  project,
  isReadonly = false,
  currentUser,
  onUpdateMonthly,
  onUpdateEfyPlans,
  onProjectUpdate
}: MonthlyScurveViewProps) {
  const isDirectorateAdmin = isStrictDirectorateAdmin(currentUser);
  const isMasterAdmin = isStrictMasterAdmin(currentUser);
  const canUnlockMonthlyPlans = canUnlockLocks(currentUser);
  const isMonthlyPlansLocked = Boolean(project.isMonthlyPlansLocked);
  const isEffectiveReadonly = Boolean(isReadonly || isMonthlyPlansLocked);

  const currentMonthKey = resolveCurrentMonthKey(project);
  const [tableError, setTableError] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [syncPulseTick, setSyncPulseTick] = useState(0);
  const [months, setMonths] = useState<MonthlyProgress[]>(() => {
    return ensureLiveRowForActual(project.monthly || [], currentMonthKey, project.physicalProgress, project.status);
  });

  const lastSyncedHashRef = React.useRef<string>('');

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

  const dailyByMonth = useMemo(
    () => aggregateDailyDataByMonth(project),
    [project.dailyActivities, project.dailySiteLogs, project.lastModifiedAt, syncPulseTick]
  );

  const totalSyncedDailyNotes = useMemo(
    () => dailyByMonth.allDays.filter(d => Boolean(d.dailyNotes)).length,
    [dailyByMonth.allDays]
  );

  const totalSyncedLabor = useMemo(
    () => dailyByMonth.allDays.reduce((s, d) => s + d.totalLabor, 0),
    [dailyByMonth.allDays]
  );

  const totalLength = project.lengthKm && project.lengthKm > 0 ? project.lengthKm : 65.0;

  const statusReportLengthRatioMap = useMemo(() => {
    const map: Record<string, { ratioPct: number; isLocked: boolean; sourceLabel: string }> = {};
    const history = Array.isArray(project.progressPlanHistory) ? project.progressPlanHistory : [];
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i];
      if (!h) continue;
      const key = resolveMonthlyProgressTargetKey(h.monthLabel, h.efyLabel);
      if (!key) continue;
      const ratioPct = computeProgressPlanLengthLinkPct({
        actual: {
          month: h.actualMonth || 0,
          quarter: h.actualQuarter || 0,
          efy: h.actualEfy || 0,
          todate: h.actualTodate || 0
        }
      }, totalLength);
      map[key] = {
        ratioPct,
        isLocked: Boolean(h.isLocked),
        sourceLabel: h.monthLabel || key
      };
    }

    if (project.progressPlanLabels?.monthLabel && project.progressPlan) {
      const key = resolveMonthlyProgressTargetKey(
        project.progressPlanLabels.monthLabel,
        project.progressPlanLabels.efyLabel
      );
      if (key) {
        const histLock = map[key]?.isLocked || false;
        map[key] = {
          ratioPct: computeProgressPlanLengthLinkPct(project.progressPlan, totalLength),
          isLocked: histLock,
          sourceLabel: project.progressPlanLabels.monthLabel
        };
      }
    }

    return map;
  }, [project.progressPlanHistory, project.progressPlanLabels, project.progressPlan, totalLength]);

  React.useEffect(() => {
    const ensured = ensureLiveRowForActual(project.monthly || [], currentMonthKey, project.physicalProgress, project.status);
    setMonths(ensured);

    // If current month was added as live row or actual was defaulted from previous month, synchronize with parent
    const originalMonthly = project.monthly || [];
    const isDifferent = originalMonthly.length !== ensured.length ||
      originalMonthly.some((m, i) => 
        m.month !== ensured[i]?.month || 
        m.actual !== ensured[i]?.actual || 
        m.originalPlan !== ensured[i]?.originalPlan || 
        m.revisedPlan !== ensured[i]?.revisedPlan
      );

    const ensuredHash = `${project.id}_${ensured.length}_${ensured.map(m => `${m.month}:${m.actual}:${m.originalPlan}:${m.revisedPlan}`).join(';')}`;

    if (!isEffectiveReadonly && isDifferent && lastSyncedHashRef.current !== ensuredHash) {
      lastSyncedHashRef.current = ensuredHash;
      onUpdateMonthly(ensured);
    }
  }, [project.id, currentMonthKey, project.status, project.monthly, isEffectiveReadonly]);

  // Check for any actuals in previous rows that exceed the live month's value
  const exceedingActuals = findActualsExceedingLive(months, currentMonthKey);

  const handleAdjustExceedingActuals = () => {
    if (isEffectiveReadonly) return;
    const adjusted = clampActualsToLiveValue(months, currentMonthKey);
    const finalEnsured = ensureLiveRowForActual(adjusted, currentMonthKey, undefined, project.status);
    setMonths(finalEnsured);
    onUpdateMonthly(finalEnsured);
    setTableError(null);
  };

  const executeToggleLockMonthlyPlans = (currentlyLocked: boolean) => {
    if (!onProjectUpdate) return;
    const nowIso = new Date().toISOString();
    const unlockerRoleLabel = isIctUserAdmin(currentUser) ? 'ICT User Admin' : 'Master Admin';
    const actorName =
      currentUser?.fullName ||
      currentUser?.username ||
      (currentlyLocked ? unlockerRoleLabel : 'Directorate Admin');

    onProjectUpdate(
      {
        isMonthlyPlansLocked: !currentlyLocked,
        monthlyPlansApprovedByDirectorate: !currentlyLocked,
        monthlyPlansApprovedBy: !currentlyLocked ? actorName : undefined,
        monthlyPlansApprovedAt: !currentlyLocked ? nowIso : undefined,
        monthlyPlansLockedBy: !currentlyLocked ? actorName : undefined,
        monthlyPlansLockedAt: !currentlyLocked ? nowIso : undefined,
        monthlyPlansUnlockedBy: currentlyLocked ? actorName : undefined,
        monthlyPlansUnlockedAt: currentlyLocked ? nowIso : undefined
      },
      !currentlyLocked
        ? `Directorate Admin (${actorName}) approved & locked Monthly Cumulative Plans`
        : `${unlockerRoleLabel} (${actorName}) unlocked Monthly Cumulative Plans`
    );
  };

  const handleToggleLockMonthlyPlans = () => {
    if (!onProjectUpdate) return;
    const currentlyLocked = Boolean(project.isMonthlyPlansLocked);
    if (currentlyLocked) {
      if (!canUnlockMonthlyPlans) {
        setTableError('Unauthorized: Monthly Cumulative Plans are approved and locked by Directorate Admin. Only Master Admin or ICT User Admin is authorized to unlock them.');
        return;
      }
      setConfirmDialog({
        title: 'Unlock Monthly Cumulative Plans',
        message: 'Unlock Monthly Cumulative Plans so authorized personnel can edit plan rows until Directorate Admin re-approves and locks them?',
        confirmLabel: 'Unlock Plans',
        onConfirm: () => {
          setConfirmDialog(null);
          executeToggleLockMonthlyPlans(true);
        }
      });
    } else {
      if (!isDirectorateAdmin) {
        setTableError('Unauthorized: Approving and locking Monthly Cumulative Plans is restricted exclusively to Directorate Admin.');
        return;
      }
      setConfirmDialog({
        title: 'Approve & Lock Monthly Cumulative Plans',
        message: 'Approve and lock Original Plan %, Revised Plan %, and Actual %? Once locked, all entries and rows will be read-only for all users until unlocked by Master Admin.',
        confirmLabel: 'Approve & Lock',
        onConfirm: () => {
          setConfirmDialog(null);
          executeToggleLockMonthlyPlans(false);
        }
      });
    }
  };

  // Auto-dismiss table error after 6 seconds
  React.useEffect(() => {
    if (tableError) {
      const timer = setTimeout(() => setTableError(null), 6000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [tableError]);

  const convertToInputMonthFormat = (monthStr: string): string => {
    try {
      const parts = monthStr.split('-');
      if (parts.length === 2) {
        const monthsList = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const mIdx = monthsList.indexOf(parts[0]);
        let year = parseInt(parts[1], 10);
        if (isNaN(year)) return '';
        if (year < 100) {
          year = year + 2000;
        }
        if (mIdx !== -1) {
          const monthNum = (mIdx + 1).toString().padStart(2, '0');
          return `${year}-${monthNum}`;
        }
      }
    } catch (e) {}
    return '';
  };

  const formatFromInputMonth = (inputVal: string): string => {
    try {
      const parts = inputVal.split('-');
      if (parts.length === 2) {
        const year = parts[0].slice(-2);
        const mIdx = parseInt(parts[1], 10) - 1;
        const monthsList = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        if (mIdx >= 0 && mIdx < 12) {
          return `${monthsList[mIdx]}-${year}`;
        }
      }
    } catch (e) {}
    return inputVal;
  };

  const handleFieldChange = (idx: number, field: keyof MonthlyProgress, value: any) => {
    if (isEffectiveReadonly) return;
    const liveIdx = months.findIndex(m => isSameMonth(m.month, currentMonthKey));
    const isFutureRow = liveIdx !== -1 && idx > liveIdx;

    // Prevent entering actuals on future months
    if (field === 'actual' && isFutureRow) {
      return;
    }

    if (field !== 'month') {
      // If a previous row reached 100%, do not allow changes
      const isColDisabled = idx > 0 && months.slice(0, idx).some(m => {
        const val = m[field];
        return (val !== '' && val !== null && val !== undefined && !isNaN(Number(val)) && Number(val) >= 100);
      });
      if (isColDisabled) return;
    }

    let parsedVal: any = value;
    if (field !== 'month') {
      if (value === '' || value === null || value === undefined) {
        parsedVal = ''; // Leave it empty when user deletes/leaves blank - NEVER fill with zero
      } else {
        const num = parseFloat(value);
        if (isNaN(num)) {
          parsedVal = '';
        } else {
          parsedVal = Math.min(100, Math.max(0, num));
        }
      }
    }

    // Monotonic validation rule: Live month (and cumulative entries) must always be >= previous row in that column
    if (field !== 'month' && parsedVal !== '') {
      const validation = validateMonthlyCellUpdate(
        months,
        idx,
        field as 'originalPlan' | 'revisedPlan' | 'actual',
        parsedVal,
        currentMonthKey
      );

      if (!validation.isValid) {
        setTableError(validation.error || 'Value must be greater than or equal to the previous row.');
        return;
      }
    }

    setTableError(null);

    let updated = months.map((m, i) => {
      if (i === idx) {
        return {
          ...m,
          [field]: parsedVal
        };
      }
      return m;
    });

    // Ensure the live row always remains the last row for the Actual column only
    updated = ensureLiveRowForActual(
      updated, 
      currentMonthKey, 
      idx === liveIdx && field === 'actual' && parsedVal !== '' ? parsedVal : undefined,
      project.status
    );

    setMonths(updated);
    if (field === 'actual' && onProjectUpdate) {
      const targetMonth = months[idx]?.month;
      const linkedUpdates = buildProjectUpdatesFromMonthlyActual(
        project,
        updated,
        targetMonth ? [targetMonth] : undefined
      );
      if (linkedUpdates) {
        onProjectUpdate(
          { monthly: updated, ...linkedUpdates },
          `Updated Monthly Cumulative Actual % (${targetMonth || 'row'}) & synced Progress Comparisons`
        );
        return;
      }
    }
    onUpdateMonthly(updated);
  };

  const handleAddRow = () => {
    if (isEffectiveReadonly) return;
    // Determine the highest month in the list to generate the next unique month
    let maxYear = 2020;
    let maxMIdx = 0;
    let foundValid = false;

    months.forEach(m => {
      const p = parseMonthKey(m.month);
      if (p) {
        foundValid = true;
        if (p.year * 12 + p.monthIndex > maxYear * 12 + maxMIdx) {
          maxYear = p.year;
          maxMIdx = p.monthIndex;
        }
      }
    });

    let nextName = 'New Month';
    if (foundValid) {
      const nextMIdx = (maxMIdx + 1) % 12;
      const nextYear = nextMIdx === 0 ? maxYear + 1 : maxYear;
      nextName = `${MONTH_NAMES[nextMIdx]}-${(nextYear % 100).toString().padStart(2, '0')}`;
    }

    const newRow: MonthlyProgress = { month: nextName, originalPlan: '', revisedPlan: '', actual: '' };
    const updated = insertMonthAboveLiveRow(months, currentMonthKey, newRow, undefined, project.status);
    setMonths(updated);
    onUpdateMonthly(updated);
  };

  const handleAddFuturePlanRow = () => {
    if (isEffectiveReadonly) return;
    // Add a future month row at the end of the schedule
    let maxYear = 2020;
    let maxMIdx = 0;
    let foundValid = false;

    months.forEach(m => {
      const p = parseMonthKey(m.month);
      if (p) {
        foundValid = true;
        if (p.year * 12 + p.monthIndex > maxYear * 12 + maxMIdx) {
          maxYear = p.year;
          maxMIdx = p.monthIndex;
        }
      }
    });

    let nextName = 'New Month';
    if (foundValid) {
      const nextMIdx = (maxMIdx + 1) % 12;
      const nextYear = nextMIdx === 0 ? maxYear + 1 : maxYear;
      nextName = `${MONTH_NAMES[nextMIdx]}-${(nextYear % 100).toString().padStart(2, '0')}`;
    }

    const newRow: MonthlyProgress = { month: nextName, originalPlan: '', revisedPlan: '', actual: '' };
    const updated = ensureLiveRowForActual([...months, newRow], currentMonthKey, undefined, project.status);
    setMonths(updated);
    onUpdateMonthly(updated);
  };

  const handleInsertAboveRow = (idx: number) => {
    if (isEffectiveReadonly) return;
    let nextName = 'New Month';
    if (idx > 0 && months[idx - 1]?.month) {
      const parsed = parseMonthKey(months[idx - 1].month);
      if (parsed) {
        const nextMIdx = (parsed.monthIndex + 1) % 12;
        const nextYear = nextMIdx === 0 ? parsed.year + 1 : parsed.year;
        nextName = `${MONTH_NAMES[nextMIdx]}-${(nextYear % 100).toString().padStart(2, '0')}`;
      }
    } else if (months[idx]?.month) {
      const parsed = parseMonthKey(months[idx].month);
      if (parsed) {
        const prevMIdx = (parsed.monthIndex + 11) % 12;
        const prevYear = prevMIdx === 11 ? parsed.year - 1 : parsed.year;
        nextName = `${MONTH_NAMES[prevMIdx]}-${(prevYear % 100).toString().padStart(2, '0')}`;
      }
    }

    const newRow: MonthlyProgress = { month: nextName, originalPlan: '', revisedPlan: '', actual: '' };
    const copy = [...months];
    copy.splice(idx, 0, newRow);
    const updated = ensureLiveRowForActual(copy, currentMonthKey, undefined, project.status);
    setMonths(updated);
    onUpdateMonthly(updated);
  };

  const handleRemoveRow = () => {
    if (isEffectiveReadonly) return;
    if (months.length === 0) return;
    const liveIdx = months.findIndex(m => isSameMonth(m.month, currentMonthKey));
    let updated: MonthlyProgress[];
    if (liveIdx !== -1 && liveIdx < months.length - 1) {
      // If there are future plan rows at the end, remove the last future plan row
      updated = months.slice(0, -1);
    } else if (liveIdx > 0) {
      // Remove the row immediately above the live row
      const copy = [...months];
      copy.splice(liveIdx - 1, 1);
      updated = copy;
    } else {
      updated = months.slice(0, -1);
    }
    const finalUpdated = ensureLiveRowForActual(updated, currentMonthKey, undefined, project.status);
    setMonths(finalUpdated);
    onUpdateMonthly(finalUpdated);
  };

  const handleDeleteRow = (idx: number) => {
    if (isEffectiveReadonly) return;
    if (months.length <= 1) return;
    const copy = months.filter((_, i) => i !== idx);
    const updated = ensureLiveRowForActual(copy, currentMonthKey, undefined, project.status);
    setMonths(updated);
    onUpdateMonthly(updated);
  };

  return (
    <div className="space-y-6">
      {/* EFY Plan & Pavement Progress Schedule (Km) */}
      <EfyPlanTableSection
        project={project}
        isReadonly={isReadonly}
        currentUser={currentUser}
        onSaveEfyPlans={onUpdateEfyPlans}
      />

      {/* S-Curve Analysis (Monthly Cumulative %) */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-zinc-100 flex items-center gap-2">
            <CalendarRange className="w-5 h-5 text-blue-500" />
            S‑Curve Analysis (Monthly Cumulative %)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 self-start md:self-auto">
          <button
            type="button"
            disabled={isEffectiveReadonly}
            onClick={handleAddRow}
            title={isEffectiveReadonly ? 'Plans are locked / read-only' : 'Add a month row directly above the live tracking row'}
            className="bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/40 text-xs font-bold py-1.5 px-3 rounded-xl transition flex items-center gap-1 cursor-pointer border border-blue-200/60 dark:border-blue-800/40 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Month Above Live
          </button>
          <button
            type="button"
            disabled={isEffectiveReadonly}
            onClick={handleAddFuturePlanRow}
            title={isEffectiveReadonly ? 'Plans are locked / read-only' : 'Add a future planning month at the end of the schedule (for Original & Revised Plan %)'}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700/60 dark:text-slate-200 dark:hover:bg-slate-700 text-xs font-bold py-1.5 px-3 rounded-xl transition flex items-center gap-1 cursor-pointer border border-slate-200 dark:border-slate-600 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Future Plan Month
          </button>
          <button
            type="button"
            disabled={isEffectiveReadonly}
            onClick={handleRemoveRow}
            title={isEffectiveReadonly ? 'Plans are locked / read-only' : 'Remove month row'}
            className="bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/20 dark:text-rose-400 px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer border border-rose-200/60 dark:border-rose-900/30 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove Month
          </button>

          {onProjectUpdate && !isMonthlyPlansLocked && isDirectorateAdmin && (
            <button
              type="button"
              onClick={handleToggleLockMonthlyPlans}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-1.5 px-3 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Directorate Admin Only: Approve & Lock Monthly Cumulative Plans against modifications"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Approve &amp; Lock Plans</span>
            </button>
          )}

          {onProjectUpdate && isMonthlyPlansLocked && canUnlockMonthlyPlans && (
            <button
              type="button"
              onClick={handleToggleLockMonthlyPlans}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold py-1.5 px-3 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Master Admin / ICT User Admin: Unlock Monthly Cumulative Plans for modifications"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>{isMasterAdmin ? 'Unlock Plans (Master Admin)' : 'Unlock Plans'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Directorate Admin Approval & Lock Status Banner */}
      {isMonthlyPlansLocked && (
        <div className="p-3.5 rounded-2xl border bg-rose-50/90 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 flex flex-wrap items-center justify-between gap-3 text-rose-950 dark:text-rose-200 shadow-xs">
          <div className="flex items-center gap-2.5 text-xs">
            <div className="p-2 rounded-xl bg-rose-200 dark:bg-rose-800 text-rose-900 dark:text-rose-100 shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold uppercase tracking-wide flex flex-wrap items-center gap-2">
                <span>Monthly Cumulative Plans Approved &amp; Locked</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-600 text-white font-bold">
                  Directorate Admin Approved &amp; Locked
                </span>
              </div>
              <p className="text-[11px] opacity-90 mt-0.5">
                Locked by <strong>{project.monthlyPlansLockedBy || project.monthlyPlansApprovedBy || 'Directorate Admin'}</strong>
                {project.monthlyPlansApprovedAt ? ` on ${new Date(project.monthlyPlansApprovedAt).toLocaleDateString()}` : ''}. All S‑Curve plan percentages and month rows are read-only until unlocked by Master Admin.
              </p>
            </div>
          </div>
          {isMasterAdmin && onProjectUpdate && (
            <button
              type="button"
              onClick={handleToggleLockMonthlyPlans}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Unlock Plans (Master Admin)</span>
            </button>
          )}
        </div>
      )}

      {/* Live Daily Activities & Manager Notes Real-Time Sync Summary Strip */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl p-3.5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 shrink-0">
            <ClipboardList className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Daily Activities Real-Time Feed
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <CheckCircle2 className="w-3 h-3" />
                {dailyByMonth.latestUpdatedAt
                  ? `Synced ${new Date(dailyByMonth.latestUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : 'Live Ready'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {dailyByMonth.allDays.find(d => Boolean(d.dailyNotes))?.dailyNotes
                ? `Latest Manager Note (${dailyByMonth.allDays.find(d => Boolean(d.dailyNotes))?.date}): "${dailyByMonth.allDays.find(d => Boolean(d.dailyNotes))?.dailyNotes}"`
                : 'Daily labor, equipment, material inputs, and Daily Notes saved in Daily Activities roll up automatically by month below.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums shrink-0">
          <span className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
            {dailyByMonth.allDays.length} Logged Days
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
            {totalSyncedLabor.toLocaleString()} Total Crew
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-semibold">
            {totalSyncedDailyNotes} Manager Notes
          </span>
        </div>
      </div>

      {/* Alert notification when any preceding actual value exceeds the live value */}
      {exceedingActuals.length > 0 && (
        <motion.div 
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-700/60 p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-3 text-rose-900 dark:text-rose-200 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <div className="p-2 bg-rose-100 dark:bg-rose-900/60 text-rose-600 dark:text-rose-300 rounded-xl shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-black text-rose-800 dark:text-rose-200 uppercase tracking-wide mb-0.5">
                Actual Progress Exceeds Live Month — Adjustment Required
              </p>
              <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                {exceedingActuals.map(item => (
                  <span key={item.rowIndex} className="inline-block mr-3">
                    • <strong>{item.month}</strong> Actual is <strong>{item.actualValue}%</strong>, which is greater than the live month (<strong>{item.liveMonth}</strong>, <strong>{item.liveActualValue}%</strong>).
                  </span>
                ))}
                In cumulative S-Curve tracking, historical progress cannot exceed the live tracking month. Please adjust the highlighted cell(s) or auto-clamp to the live value.
              </p>
            </div>
          </div>
          {!isEffectiveReadonly && (
            <button
              type="button"
              onClick={handleAdjustExceedingActuals}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition shadow-sm flex items-center justify-center gap-1.5 shrink-0 cursor-pointer self-start md:self-center"
              title={`Clamp all preceding actuals exceeding ${exceedingActuals[0]?.liveActualValue}%`}
            >
              <Activity className="w-3.5 h-3.5" />
              Auto-Adjust Cells to Live Value ({exceedingActuals[0]?.liveActualValue}%)
            </button>
          )}
        </motion.div>
      )}

      {/* Validation Error Alert Banner */}
      {tableError && (
        <motion.div 
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 p-4 rounded-2xl flex items-start justify-between gap-3 text-amber-900 dark:text-amber-200 shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-amber-800 dark:text-amber-300 mb-0.5">
                Cumulative Progression Rule
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {tableError}
              </p>
            </div>
          </div>
          <button 
            onClick={() => setTableError(null)}
            className="p-1 text-amber-600 hover:text-amber-900 dark:text-amber-400 dark:hover:text-amber-100 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/40 transition cursor-pointer"
            title="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}

      {/* Raw spreadsheet fields table */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto max-h-96 md:max-h-[500px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-700/60 text-slate-400 dark:text-slate-500 font-bold sticky top-0 z-10">
                <th className="p-3 w-16 text-center">Row</th>
                <th className="p-3 md:w-80">Month-Year (Text & Calendar Picker)</th>
                <th className="p-3 w-32 text-center">Original Plan %</th>
                <th className="p-3 w-32 text-center">Revised Plan %</th>
                <th className="p-3 w-36 text-center">
                  <div>Actual %</div>
                  <div className="text-[9px] font-semibold text-indigo-600 dark:text-indigo-400 normal-case mt-0.5">
                    Linked: Actual / Project Length %
                  </div>
                </th>
                <th className="p-3 min-w-[190px] text-left">Daily Activities &amp; Notes</th>
                <th className="p-3 w-24 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/40">
              {months.map((m, idx) => {
                const liveIdx = months.findIndex(item => isSameMonth(item.month, currentMonthKey));
                const isCurrentMonthRow = isSameMonth(m.month, currentMonthKey);
                const isFutureRow = liveIdx !== -1 && idx > liveIdx;

                const isExceedingLive = exceedingActuals.some(item => item.rowIndex === idx);
                const exceedingItem = exceedingActuals.find(item => item.rowIndex === idx);

                const prevOrig = getPreviousColumnValue(months, idx, 'originalPlan');
                const prevRev = getPreviousColumnValue(months, idx, 'revisedPlan');
                const prevAct = getPreviousColumnValue(months, idx, 'actual');

                const isOrigDisabled = isEffectiveReadonly || (idx > 0 && months.slice(0, idx).some(prev => {
                  const v = prev.originalPlan;
                  return (v !== '' && v !== null && v !== undefined && !isNaN(Number(v)) && Number(v) >= 100);
                }));
                const isRevDisabled = isEffectiveReadonly || (idx > 0 && months.slice(0, idx).some(prev => {
                  const v = prev.revisedPlan;
                  return (v !== '' && v !== null && v !== undefined && !isNaN(Number(v)) && Number(v) >= 100);
                }));
                const isActDisabled = isEffectiveReadonly || isFutureRow || (idx > 0 && months.slice(0, idx).some(prev => {
                  const v = prev.actual;
                  return (v !== '' && v !== null && v !== undefined && !isNaN(Number(v)) && Number(v) >= 100);
                }));
                const monthDailyStats: MonthlyDailySyncSummary | undefined =
                  dailyByMonth.byMonth[m.month] ||
                  Object.values(dailyByMonth.byMonth).find((b: MonthlyDailySyncSummary) => isSameMonth(b.monthKey, m.month));
                const parsedRowMonthKey = parseMonthKey(m.month || '')?.key || m.month;
                const linkedStatusRatio =
                  statusReportLengthRatioMap[parsedRowMonthKey] ||
                  Object.entries(statusReportLengthRatioMap).find(([k]) => isSameMonth(k, m.month || ''))?.[1];

                return (
                  <tr 
                    key={`month-row-${m.month || idx}-${idx}`} 
                    className={`border-b transition-colors ${
                      isCurrentMonthRow 
                        ? 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-200/60 dark:border-blue-900/40' 
                        : isFutureRow
                        ? 'bg-slate-50/30 dark:bg-slate-900/5 hover:bg-slate-50/60 border-slate-100 dark:border-slate-800'
                        : 'hover:bg-slate-50/50 dark:hover:bg-slate-900/10 border-slate-100 dark:border-slate-800'
                    }`}
                  >
                    <td className="p-3 text-center font-bold text-slate-400 font-mono">
                      <div className="flex flex-col items-center gap-0.5">
                        <span>{idx + 1}</span>
                        {isCurrentMonthRow ? (
                          <span className="text-[8px] bg-blue-500 text-white font-bold px-1 py-0.5 rounded leading-tight" title="Live tracking month (Last row for Actual progress)">
                            LIVE
                          </span>
                        ) : isFutureRow ? (
                          <span className="text-[8px] bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-medium px-1 py-0.5 rounded leading-tight" title="Future schedule plan month">
                            PLAN
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        {/* Text editing field */}
                        <div className="relative flex-1">
                          <input
                            type="text"
                            disabled={isEffectiveReadonly}
                            value={m.month || ''}
                            onChange={(e) => handleFieldChange(idx, 'month', e.target.value)}
                            className={`w-full bg-slate-50 dark:bg-slate-900/60 border text-xs text-slate-800 dark:text-zinc-50 pl-2.5 pr-8 py-1 rounded-lg outline-none focus:ring-2 transition-all duration-150 h-8 disabled:opacity-60 disabled:cursor-not-allowed ${
                              isCurrentMonthRow 
                                ? 'border-blue-300 dark:border-blue-700 focus:border-blue-500 focus:ring-blue-500/20 font-bold' 
                                : 'border-slate-300 dark:border-slate-700 focus:border-blue-500 focus:ring-blue-500/20'
                            }`}
                            placeholder="Dec-20"
                            title="Format: Month-Year (e.g., Dec-20)"
                          />
                          <div className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                            <CalendarRange className="w-3.5 h-3.5" />
                          </div>
                        </div>

                        {/* Calendar Dropdown / Picker */}
                        <div className="flex items-center gap-1">
                          {/* Desktop wide calendar picker displaying month with a dropdown arrow */}
                          <div className="relative hidden md:flex items-center">
                            <input
                              type="month"
                              disabled={isEffectiveReadonly}
                              value={convertToInputMonthFormat(m.month || '')}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val) {
                                  const formatted = formatFromInputMonth(val);
                                  handleFieldChange(idx, 'month', formatted);
                                }
                              }}
                              className="w-40 h-8 px-2 pl-8 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/30 dark:hover:bg-blue-900/40 border border-blue-200 dark:border-blue-800/65 rounded-lg outline-none cursor-pointer focus:ring-2 focus:ring-blue-500/20 text-blue-700 dark:text-blue-300 font-medium text-xs transition-all relative z-10 disabled:opacity-60 disabled:cursor-not-allowed"
                              title="Choose month/year from calendar dropdown"
                            />
                            <div className="absolute left-2.5 top-1/2 -translate-y-1/2 text-blue-500 dark:text-blue-400 pointer-events-none z-20">
                              <CalendarRange className="w-4 h-4" />
                            </div>
                            {/* Dropdown caret/indicator indicating it's a calendar dropdown */}
                            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-blue-500 dark:text-blue-400 z-20">
                              <span className="text-[10px]">▼</span>
                            </div>
                          </div>

                          {/* Mobile compact calendar picker */}
                          <div className="relative block md:hidden">
                            <input
                              type="month"
                              disabled={isEffectiveReadonly}
                              value={convertToInputMonthFormat(m.month || '')}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val) {
                                  const formatted = formatFromInputMonth(val);
                                  handleFieldChange(idx, 'month', formatted);
                                }
                              }}
                              className="w-9 h-8 p-0 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/30 dark:hover:bg-blue-900/40 border border-blue-200 dark:border-blue-800/65 rounded-lg outline-none cursor-pointer focus:ring-2 focus:ring-blue-500/20 text-center text-blue-600 dark:text-blue-400 font-bold text-xs disabled:opacity-60 disabled:cursor-not-allowed"
                              title="Choose month/year from calendar"
                            />
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      <EditableCell
                        id={`orig-plan-input-${idx}`}
                        step="0.01"
                        min={prevOrig.prevValue !== null ? prevOrig.prevValue : 0}
                        max={100}
                        value={m.originalPlan}
                        disabled={isOrigDisabled}
                        onCommit={(val) => handleFieldChange(idx, 'originalPlan', val)}
                        placeholder={isOrigDisabled ? '-' : prevOrig.prevValue !== null && isCurrentMonthRow ? `≥${prevOrig.prevValue}%` : ''}
                        className={`w-full text-center font-mono font-bold text-xs px-2 py-1 rounded-lg outline-none transition-all duration-150 h-7 ${
                          isOrigDisabled 
                            ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 cursor-not-allowed border-none' 
                            : 'bg-slate-50 dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20 focus:bg-white dark:focus:bg-slate-950 text-slate-800 dark:text-zinc-50'
                        }`}
                        title={
                          isOrigDisabled 
                            ? (isEffectiveReadonly ? 'Plans are locked / read-only' : 'Column locked: a previous row reached 100%') 
                            : prevOrig.prevValue !== null 
                            ? isCurrentMonthRow 
                              ? `Live Month Original Plan: Must be ≥ ${prevOrig.prevValue}% (${prevOrig.prevMonth})` 
                              : `Must be ≥ ${prevOrig.prevValue}% (${prevOrig.prevMonth})` 
                            : "Original cumulative plan %"
                        }
                      />
                    </td>
                    <td className="p-3">
                      <EditableCell
                        id={`rev-plan-input-${idx}`}
                        step="0.01"
                        min={prevRev.prevValue !== null ? prevRev.prevValue : 0}
                        max={100}
                        value={m.revisedPlan}
                        disabled={isRevDisabled}
                        onCommit={(val) => handleFieldChange(idx, 'revisedPlan', val)}
                        placeholder={isRevDisabled ? '-' : prevRev.prevValue !== null && isCurrentMonthRow ? `≥${prevRev.prevValue}%` : ''}
                        className={`w-full text-center font-mono font-bold text-xs px-2 py-1 rounded-lg outline-none transition-all duration-150 h-7 ${
                          isRevDisabled 
                            ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 cursor-not-allowed border-none' 
                            : 'bg-slate-50 dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20 focus:bg-white dark:focus:bg-slate-950 text-slate-800 dark:text-zinc-50'
                        }`}
                        title={
                          isRevDisabled 
                            ? (isEffectiveReadonly ? 'Plans are locked / read-only' : 'Column locked: a previous row reached 100%') 
                            : prevRev.prevValue !== null 
                            ? isCurrentMonthRow 
                              ? `Live Month Revised Plan: Must be ≥ ${prevRev.prevValue}% (${prevRev.prevMonth})` 
                              : `Must be ≥ ${prevRev.prevValue}% (${prevRev.prevMonth})` 
                            : "Revised cumulative plan %"
                        }
                      />
                    </td>
                    <td className="p-3">
                      {isFutureRow ? (
                        <div 
                          className="w-full text-center font-mono text-xs px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500 select-none h-7 flex items-center justify-center cursor-not-allowed"
                          title="Actual progress is only recorded up to the current live tracking month"
                        >
                          —
                        </div>
                      ) : (
                        <div className="relative flex flex-col items-center">
                          <EditableCell
                            id={`actual-input-${idx}`}
                            step="0.01"
                            min={prevAct.prevValue !== null ? prevAct.prevValue : 0}
                            max={100}
                            value={m.actual}
                            disabled={isActDisabled}
                            onCommit={(val) => handleFieldChange(idx, 'actual', val)}
                            placeholder={isActDisabled ? '-' : prevAct.prevValue !== null && isCurrentMonthRow ? `≥${prevAct.prevValue}%` : ''}
                            className={`w-full text-center font-mono font-black text-xs px-2 py-1 rounded-lg outline-none transition-all duration-150 h-7 ${
                              isExceedingLive
                                ? 'bg-rose-50 dark:bg-rose-950/60 border-2 border-rose-500 dark:border-rose-400 text-rose-700 dark:text-rose-200 ring-2 ring-rose-400/40 focus:ring-rose-500 shadow-sm animate-pulse'
                                : isActDisabled 
                                ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 cursor-not-allowed border-none' 
                                : isCurrentMonthRow
                                ? 'bg-blue-50 dark:bg-blue-950/40 border-2 border-blue-500 focus:ring-2 focus:ring-blue-500/30 text-blue-700 dark:text-blue-300 font-extrabold'
                                : 'bg-slate-50 dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 focus:border-blue-500 dark:focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20 focus:bg-white dark:focus:bg-slate-950 text-blue-600 dark:text-blue-400'
                            }`}
                            title={
                              isExceedingLive && exceedingItem
                                ? `⚠️ ADJUSTMENT REQUIRED: Actual progress (${m.actual}%) is greater than the live month progress (${exceedingItem.liveActualValue}% in ${exceedingItem.liveMonth}). Please adjust this cell to be ≤ ${exceedingItem.liveActualValue}%.`
                                : isActDisabled 
                                ? (isEffectiveReadonly ? 'Plans are locked / read-only' : 'Column locked: a previous row reached 100%') 
                                : isCurrentMonthRow 
                                ? prevAct.prevValue !== null 
                                  ? `Live project actual progress: Must be ≥ ${prevAct.prevValue}% (${prevAct.prevMonth})` 
                                  : "Live project actual progress"
                                : prevAct.prevValue !== null
                                ? `Must be ≥ ${prevAct.prevValue}% (${prevAct.prevMonth})`
                                : "Actual cumulative progress %"
                            }
                          />
                          {isExceedingLive && exceedingItem && !isEffectiveReadonly && (
                            <button
                              type="button"
                              onClick={() => handleFieldChange(idx, 'actual', exceedingItem.liveActualValue)}
                              className="flex items-center justify-center gap-1 text-[9px] font-black text-rose-600 dark:text-rose-400 mt-1 cursor-pointer hover:underline whitespace-nowrap bg-rose-100/80 dark:bg-rose-900/50 px-1.5 py-0.5 rounded"
                              title={`Click to auto-clamp this cell to live value (${exceedingItem.liveActualValue}%)`}
                            >
                              <AlertTriangle className="w-2.5 h-2.5 text-rose-500 shrink-0" />
                              <span>Exceeds Live ({exceedingItem.liveActualValue}%)</span>
                            </button>
                          )}
                          {linkedStatusRatio && (() => {
                            const clampedTarget = Math.min(100, Math.max(0, Number(linkedStatusRatio.ratioPct.toFixed(2))));
                            const curNum = m.actual !== '' && m.actual !== null && m.actual !== undefined ? Number(m.actual) : NaN;
                            const inSync = Number.isFinite(curNum) && Math.abs(curNum - clampedTarget) <= 0.05;
                            if (inSync) {
                              return (
                                <span
                                  className="mt-1 inline-flex items-center gap-1 text-[9px] font-semibold text-indigo-700 dark:text-indigo-300 whitespace-nowrap"
                                  title={`In sync with Progress Comparisons (${linkedStatusRatio.sourceLabel}) % of Actual Cumulative vs Project Length: ${linkedStatusRatio.ratioPct.toFixed(2)}%`}
                                >
                                  <Link2 className="w-2.5 h-2.5 shrink-0" />
                                  <span>Status Rpt: {linkedStatusRatio.ratioPct.toFixed(2)}%</span>
                                </span>
                              );
                            }
                            if (!isActDisabled) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleFieldChange(idx, 'actual', clampedTarget)}
                                  className="mt-1 inline-flex items-center gap-1 text-[9px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 px-1.5 py-0.5 rounded cursor-pointer whitespace-nowrap"
                                  title={`Sync Actual % from Progress Comparisons (${linkedStatusRatio.sourceLabel}) % of Actual Cumulative vs Project Length (${linkedStatusRatio.ratioPct.toFixed(2)}%)`}
                                >
                                  <Link2 className="w-2.5 h-2.5 shrink-0" />
                                  <span>Sync ({clampedTarget.toFixed(2)}%)</span>
                                </button>
                              );
                            }
                            return (
                              <span
                                className="mt-1 inline-flex items-center gap-1 text-[9px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
                                title={`Progress Comparisons (${linkedStatusRatio.sourceLabel}) % of Actual Cumulative vs Project Length: ${linkedStatusRatio.ratioPct.toFixed(2)}%`}
                              >
                                <Link2 className="w-2.5 h-2.5 shrink-0" />
                                <span>Status Rpt: {linkedStatusRatio.ratioPct.toFixed(2)}%</span>
                              </span>
                            );
                          })()}
                        </div>
                      )}
                    </td>
                    <td className="p-2.5 text-left">
                      {monthDailyStats ? (
                        <div className="w-full text-left px-2.5 py-1.5 rounded-lg border text-[11px] bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                          <div className="flex items-center justify-between gap-1 font-semibold tabular-nums">
                            <span>{monthDailyStats.loggedDaysCount}d · {monthDailyStats.totalActivitiesCount} tasks</span>
                            <span className="text-blue-600 dark:text-blue-400 flex items-center gap-0.5">
                              <MessageSquare className="w-3 h-3" />
                              {monthDailyStats.notesCount}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 truncate">
                            {monthDailyStats.totalLaborHeadcount} crew · {monthDailyStats.operatingEquipmentUnits}/{monthDailyStats.totalEquipmentUnits} equip
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[11px]">—</span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          disabled={isEffectiveReadonly}
                          onClick={() => handleInsertAboveRow(idx)}
                          title={isEffectiveReadonly ? 'Plans are locked / read-only' : 'Insert a new month above this row'}
                          className="p-1 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-600 dark:text-blue-400 rounded-md transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <ArrowUpToLine className="w-3.5 h-3.5" />
                        </button>
                        {!isCurrentMonthRow ? (
                          <button
                            type="button"
                            disabled={isEffectiveReadonly}
                            onClick={() => handleDeleteRow(idx)}
                            title={isEffectiveReadonly ? 'Plans are locked / read-only' : 'Delete this month row'}
                            className="p-1 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-500 dark:text-rose-400 rounded-md transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[9px] bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold px-1.5 py-0.5 rounded" title="Live row is the active tracking period for Actual progress">
                            LIVE
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <SubmittalConfirmModal dialog={confirmDialog} onCancel={() => setConfirmDialog(null)} />
    </div>
  );
}
