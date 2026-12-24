import React from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  Edit,
  FileText,
  History,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unlock,
  X
} from 'lucide-react';
import { ProgressPlan, ProgressPlanHistoryItem, Project, User } from '../types';
import { getCanonicalProgressPlanMonthKey, parseProgressPlanMonthRank } from '../lib/monthlySync';
import { resolvePreviousMonthTodate } from '../lib/efyPlanSync';
import { getCredentialSignatures } from '../lib/pdfReportEngine';
import { canonicalizeMilestoneQuarter } from './PortfolioMilestonePeriodSelector';
import { CalendarMonthPickerField } from './CalendarMonthPickerField';

export interface ConfirmModalState {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: 'danger' | 'warning' | 'primary';
  onConfirm: () => void;
}

export const ProgressConfirmModal: React.FC<{
  state: ConfirmModalState | null;
  onClose: () => void;
}> = ({ state, onClose }) => {
  if (!state) return null;

  const confirmClass =
    state.tone === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : state.tone === 'warning'
      ? 'bg-amber-600 hover:bg-amber-700 text-white'
      : 'bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {state.title}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {state.message}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const fn = state.onConfirm;
              onClose();
              fn();
            }}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${confirmClass}`}
          >
            {state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

interface MilestoneEditModalProps {
  isOpen: boolean;
  modalMode: 'edit' | 'add_previous';
  editingItem: ProgressPlanHistoryItem | null;
  setEditingItem: React.Dispatch<React.SetStateAction<ProgressPlanHistoryItem | null>>;
  onClose: () => void;
  onSave: () => void;
  onUnlockFromModal: () => void;
  activePlan: ProgressPlan;
  monthLabel: string;
  totalLength: number;
  historyList: ProgressPlanHistoryItem[];
  project: Project;
  autoSyncEfy: boolean;
  isMasterAdmin: boolean;
  clampTodate: (val: number) => number;
  toPct: (km: number) => string;
  resolvePeriodOnMonthInput: (
    nextMonth: string,
    currentEfy: string
  ) => { quarterLabel: string; efyLabel: string } | null;
  resolveQuarterOnEfyInput: (newEfy: string, currentQuarter: string) => string | null;
  buildEfyQuarterOptions: (
    monthStr?: string,
    efyStr?: string,
    currentQuarterStr?: string
  ) => string[];
}

export const MilestoneEditModal: React.FC<MilestoneEditModalProps> = ({
  isOpen,
  modalMode,
  editingItem,
  setEditingItem,
  onClose,
  onSave,
  onUnlockFromModal,
  activePlan,
  monthLabel,
  totalLength,
  historyList,
  project,
  autoSyncEfy,
  isMasterAdmin,
  clampTodate,
  toPct,
  resolvePeriodOnMonthInput,
  resolveQuarterOnEfyInput,
  buildEfyQuarterOptions
}) => {
  if (!isOpen || !editingItem) return null;

  const targetKey = getCanonicalProgressPlanMonthKey(
    editingItem.monthLabel,
    editingItem.efyLabel,
    editingItem.id
  );
  const clash = historyList.find(
    h =>
      h.id !== editingItem.id &&
      getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === targetKey
  );
  const isBlocked = Boolean(editingItem.isLocked || clash?.isLocked);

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

  const inputBase = editingItem.isLocked
    ? 'bg-slate-100 dark:bg-slate-800/70 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-not-allowed'
    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500';

  const handleRowMonthChange = (series: 'contractor' | 'era' | 'actual', val: number) => {
    setEditingItem(prev => {
      if (!prev) return prev;
      const prevTodates = resolvePreviousMonthTodate(historyList, prev.monthLabel, prev.efyLabel, {
        excludeId: prev.id,
        maxLengthKm: totalLength,
        efyPlans: autoSyncEfy ? project.efyPlans : undefined
      });
      if (series === 'contractor') {
        const nextTodate =
          prevTodates.contractor !== null
            ? clampTodate(prevTodates.contractor + val)
            : clampTodate(Math.max(0, (prev.contractorTodate || 0) - (prev.contractorMonth || 0)) + val);
        return { ...prev, contractorMonth: val, contractorTodate: nextTodate };
      }
      if (series === 'era') {
        const nextTodate =
          prevTodates.era !== null
            ? clampTodate(prevTodates.era + val)
            : clampTodate(Math.max(0, (prev.eraTodate || 0) - (prev.eraMonth || 0)) + val);
        return { ...prev, eraMonth: val, eraTodate: nextTodate };
      }
      const nextTodate =
        prevTodates.actual !== null
          ? clampTodate(prevTodates.actual + val)
          : clampTodate(Math.max(0, (prev.actualTodate || 0) - (prev.actualMonth || 0)) + val);
      return {
        ...prev,
        actualMonth: val,
        actualTodate: nextTodate,
        physicalProgress: totalLength > 0 ? Number(((nextTodate / totalLength) * 100).toFixed(2)) : 0
      };
    });
  };

  const applyPeriodUpdate = (nextMonth: string, nextEfy: string, explicitQuarter?: string) => {
    const nextPrev =
      parseProgressPlanMonthRank(nextMonth, nextEfy) > 0 || /\b(?:19|20)\d{2}\b/.test(nextEfy)
        ? resolvePreviousMonthTodate(historyList, nextMonth, nextEfy, {
            excludeId: editingItem.id,
            maxLengthKm: totalLength,
            efyPlans: autoSyncEfy ? project.efyPlans : undefined
          })
        : null;
    const cTodate =
      nextPrev && nextPrev.contractor !== null
        ? clampTodate(nextPrev.contractor + (editingItem.contractorMonth || 0))
        : editingItem.contractorTodate;
    const eTodate =
      nextPrev && nextPrev.era !== null
        ? clampTodate(nextPrev.era + (editingItem.eraMonth || 0))
        : editingItem.eraTodate;
    const aTodate =
      nextPrev && nextPrev.actual !== null
        ? clampTodate(nextPrev.actual + (editingItem.actualMonth || 0))
        : editingItem.actualTodate;

    setEditingItem({
      ...editingItem,
      monthLabel: nextMonth,
      efyLabel: nextEfy,
      ...(explicitQuarter ? { quarterLabel: explicitQuarter } : {}),
      contractorTodate: cTodate,
      eraTodate: eTodate,
      actualTodate: aTodate,
      ...(aTodate !== undefined && totalLength > 0
        ? { physicalProgress: Number(((aTodate / totalLength) * 100).toFixed(2)) }
        : {})
    });
  };

  const computedProgress =
    totalLength > 0 && editingItem.actualTodate !== undefined
      ? `${((editingItem.actualTodate / totalLength) * 100).toFixed(2)}%`
      : `${(editingItem.physicalProgress || 0).toFixed(2)}%`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-3xl w-full p-6 space-y-5 my-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              {modalMode === 'add_previous' ? (
                <History className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              ) : (
                <Edit className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>
                {modalMode === 'add_previous' ? 'Historical Entry' : 'Archived Snapshot'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Active: {monthLabel} ({activePlan.actual.todate.toFixed(2)} Km / {toPct(activePlan.actual.todate)})
              </span>
            </div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              {modalMode === 'add_previous'
                ? 'Add previous milestone'
                : `Edit milestone · ${editingItem.monthLabel}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Locked Notice */}
        {editingItem.isLocked && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-900 dark:text-rose-200">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold">Approved and locked by Directorate Admin</p>
                <p className="text-rose-700 dark:text-rose-300">
                  {isMasterAdmin
                    ? 'Unlock this record to modify its values.'
                    : 'Only Master Admin can unlock this snapshot for editing.'}
                  {editingItem.approvedAt &&
                    ` · Locked ${new Date(editingItem.approvedAt).toLocaleDateString()}${
                      editingItem.approvedBy ? ` by ${editingItem.approvedBy}` : ''
                    }`}
                </p>
              </div>
            </div>
            {isMasterAdmin && (
              <button
                type="button"
                onClick={onUnlockFromModal}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Unlock record</span>
              </button>
            )}
          </div>
        )}

        {/* Active Benchmark Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 border-y border-slate-100 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-slate-600 dark:text-slate-400 tabular-nums">
            <span>
              Contractor:{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {activePlan.contractor.todate.toFixed(2)} Km
              </strong>
            </span>
            <span>
              ERA:{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {activePlan.era.todate.toFixed(2)} Km
              </strong>
            </span>
            <span>
              Actual:{' '}
              <strong className="font-semibold text-blue-700 dark:text-blue-400">
                {activePlan.actual.todate.toFixed(2)} Km ({toPct(activePlan.actual.todate)})
              </strong>
            </span>
          </div>
          {!editingItem.isLocked && (
            <button
              type="button"
              onClick={() => {
                const decrActual = Math.max(0, Number((activePlan.actual.todate - 1.0).toFixed(2)));
                const decrContr = Math.max(0, Number((activePlan.contractor.todate - 1.5).toFixed(2)));
                const decrEra = Math.max(0, Number((activePlan.era.todate - 1.2).toFixed(2)));
                setEditingItem({
                  ...editingItem,
                  actualTodate: decrActual,
                  contractorTodate: decrContr,
                  eraTodate: decrEra,
                  physicalProgress: totalLength > 0 ? Number(((decrActual / totalLength) * 100).toFixed(2)) : 0
                });
              }}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              Lower below current (-1.0 Km)
            </button>
          )}
        </div>

        {/* Period Fields */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Month
              </label>
              <CalendarMonthPickerField
                value={editingItem.monthLabel}
                efyHint={editingItem.efyLabel}
                disabled={editingItem.isLocked}
                placeholder="e.g. Aug '24"
                inputClassName={`w-full px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${inputBase}`}
                onTextChange={(nextMonth) => {
                  const resolved = resolvePeriodOnMonthInput(nextMonth, editingItem.efyLabel);
                  const nextEfy = resolved ? resolved.efyLabel : editingItem.efyLabel;
                  applyPeriodUpdate(nextMonth, nextEfy, resolved?.quarterLabel);
                }}
                onPickCalendarMonth={({
                  monthLabel: pickedMonth,
                  quarterLabel: pickedQuarter,
                  efyLabel: pickedEfy
                }) => applyPeriodUpdate(pickedMonth, pickedEfy, pickedQuarter)}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Quarter
              </label>
              <select
                value={modalQuarterValue}
                disabled={editingItem.isLocked}
                onChange={(e) =>
                  setEditingItem({
                    ...editingItem,
                    quarterLabel: canonicalizeMilestoneQuarter(
                      e.target.value,
                      undefined,
                      editingItem.efyLabel
                    )
                  })
                }
                className={`w-full px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${inputBase}`}
              >
                {modalQuarterOptions.map(qOpt => (
                  <option key={qOpt} value={qOpt}>
                    {qOpt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                EFY
              </label>
              <input
                type="text"
                value={editingItem.efyLabel}
                disabled={editingItem.isLocked}
                onChange={(e) => {
                  const nextEfy = e.target.value;
                  const shiftedQuarter = resolveQuarterOnEfyInput(nextEfy, modalQuarterValue);
                  applyPeriodUpdate(
                    editingItem.monthLabel,
                    nextEfy,
                    shiftedQuarter || undefined
                  );
                }}
                placeholder="e.g. EFY 2017"
                className={`w-full px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${inputBase}`}
              />
            </div>
          </div>

          {clash && (
            <div
              className={`text-xs px-3.5 py-2.5 rounded-lg border flex items-center gap-2 ${
                clash.isLocked
                  ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
                  : 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-200'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {clash.isLocked
                  ? `Locked record exists for "${clash.monthLabel}". It cannot be overwritten while locked.`
                  : `A record for "${clash.monthLabel}" already exists. Saving will update that entry.`}
              </span>
            </div>
          )}
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-3.5 font-medium">Series</th>
                <th className="py-2.5 px-3 font-medium text-right">Month (Km)</th>
                <th className="py-2.5 px-3 font-medium text-right">Quarter (Km)</th>
                <th className="py-2.5 px-3 font-medium text-right">EFY (Km)</th>
                <th className="py-2.5 px-3.5 font-medium text-right">Cumulative (Km)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {/* Contractor */}
              <tr>
                <td className="py-3 px-3.5 font-medium text-slate-900 dark:text-slate-100">
                  Contractor plan
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.contractorMonth}
                    disabled={editingItem.isLocked}
                    onChange={(e) => handleRowMonthChange('contractor', parseFloat(e.target.value) || 0)}
                    className={`w-20 text-right px-2 py-1.5 rounded-lg border text-xs font-medium ${inputBase}`}
                  />
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.contractorQuarter || 0}
                    disabled={editingItem.isLocked}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        contractorQuarter: parseFloat(e.target.value) || 0
                      })
                    }
                    className={`w-20 text-right px-2 py-1.5 rounded-lg border text-xs font-medium ${inputBase}`}
                  />
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.contractorEfy}
                    disabled={editingItem.isLocked}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, contractorEfy: parseFloat(e.target.value) || 0 })
                    }
                    className={`w-20 text-right px-2 py-1.5 rounded-lg border text-xs font-medium ${inputBase}`}
                  />
                </td>
                <td className="py-2.5 px-3.5 text-right">
                  <input
                    type="number"
                    step="0.01"
                    max={totalLength}
                    value={editingItem.contractorTodate || 0}
                    disabled={editingItem.isLocked}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        contractorTodate: clampTodate(parseFloat(e.target.value) || 0)
                      })
                    }
                    className={`w-22 text-right px-2 py-1.5 rounded-lg border text-xs font-semibold ${inputBase}`}
                  />
                </td>
              </tr>

              {/* ERA */}
              <tr>
                <td className="py-3 px-3.5 font-medium text-slate-900 dark:text-slate-100">
                  ERA milestone
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.eraMonth}
                    disabled={editingItem.isLocked}
                    onChange={(e) => handleRowMonthChange('era', parseFloat(e.target.value) || 0)}
                    className={`w-20 text-right px-2 py-1.5 rounded-lg border text-xs font-medium ${inputBase}`}
                  />
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.eraQuarter || 0}
                    disabled={editingItem.isLocked}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, eraQuarter: parseFloat(e.target.value) || 0 })
                    }
                    className={`w-20 text-right px-2 py-1.5 rounded-lg border text-xs font-medium ${inputBase}`}
                  />
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.eraEfy}
                    disabled={editingItem.isLocked}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, eraEfy: parseFloat(e.target.value) || 0 })
                    }
                    className={`w-20 text-right px-2 py-1.5 rounded-lg border text-xs font-medium ${inputBase}`}
                  />
                </td>
                <td className="py-2.5 px-3.5 text-right">
                  <input
                    type="number"
                    step="0.01"
                    max={totalLength}
                    value={editingItem.eraTodate || 0}
                    disabled={editingItem.isLocked}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        eraTodate: clampTodate(parseFloat(e.target.value) || 0)
                      })
                    }
                    className={`w-22 text-right px-2 py-1.5 rounded-lg border text-xs font-semibold ${inputBase}`}
                  />
                </td>
              </tr>

              {/* Actual */}
              <tr className="bg-blue-50/35 dark:bg-blue-950/20">
                <td className="py-3 px-3.5 font-semibold text-blue-900 dark:text-blue-200">
                  Actual completed
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.actualMonth}
                    disabled={editingItem.isLocked}
                    onChange={(e) => handleRowMonthChange('actual', parseFloat(e.target.value) || 0)}
                    className={`w-20 text-right px-2 py-1.5 rounded-lg border text-xs font-semibold ${inputBase}`}
                  />
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.actualQuarter || 0}
                    disabled={editingItem.isLocked}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        actualQuarter: parseFloat(e.target.value) || 0
                      })
                    }
                    className={`w-20 text-right px-2 py-1.5 rounded-lg border text-xs font-semibold ${inputBase}`}
                  />
                </td>
                <td className="py-2.5 px-3 text-right">
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.actualEfy}
                    disabled={editingItem.isLocked}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, actualEfy: parseFloat(e.target.value) || 0 })
                    }
                    className={`w-20 text-right px-2 py-1.5 rounded-lg border text-xs font-semibold ${inputBase}`}
                  />
                </td>
                <td className="py-2.5 px-3.5 text-right">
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
                        physicalProgress:
                          totalLength > 0 ? Number(((val / totalLength) * 100).toFixed(2)) : 0
                      });
                    }}
                    className={`w-22 text-right px-2 py-1.5 rounded-lg border text-xs font-semibold ${
                      editingItem.isLocked
                        ? 'bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-not-allowed'
                        : 'bg-white dark:bg-slate-900 border-blue-400 dark:border-blue-600 text-blue-700 dark:text-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30'
                    }`}
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Summary & Warning */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs px-1">
            <span className="text-slate-600 dark:text-slate-400">
              Calculated physical progress
            </span>
            <span className="font-semibold text-emerald-700 dark:text-emerald-400 text-sm tabular-nums">
              {computedProgress}
            </span>
          </div>

          {editingItem.actualTodate !== undefined &&
            editingItem.actualTodate > activePlan.actual.todate && (
              <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Cumulative actual ({editingItem.actualTodate.toFixed(2)} Km) is higher than the
                  currently viewed period ({activePlan.actual.todate.toFixed(2)} Km). Earlier
                  milestones are usually lower.
                </span>
              </div>
            )}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isBlocked}
            className={`px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              isBlocked
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                : 'bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white cursor-pointer'
            }`}
          >
            {isBlocked ? <Lock className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
            <span>
              {isBlocked
                ? 'Locked record'
                : modalMode === 'add_previous'
                ? 'Save milestone'
                : 'Save changes'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface ProgressPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGenerate: () => void;
  isGenerating: boolean;
  includeHistory: boolean;
  setIncludeHistory: (val: boolean) => void;
  includeVerification: boolean;
  setIncludeVerification: (val: boolean) => void;
  historyCount: number;
  currentUser?: User | null;
}

export const ProgressPdfModal: React.FC<ProgressPdfModalProps> = ({
  isOpen,
  onClose,
  onGenerate,
  isGenerating,
  includeHistory,
  setIncludeHistory,
  includeVerification,
  setIncludeVerification,
  historyCount,
  currentUser
}) => {
  if (!isOpen) return null;
  const sigs = getCredentialSignatures(currentUser);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-xl w-full p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              <span>Landscape A4 report</span>
            </div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              Export monthly status PDF
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Options */}
        <div className="space-y-3">
          <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors">
            <input
              type="checkbox"
              checked={includeHistory}
              onChange={(e) => setIncludeHistory(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
            />
            <div className="text-xs space-y-0.5">
              <div className="font-medium text-slate-900 dark:text-slate-100">
                Include milestone history table
              </div>
              <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                Appends {historyCount} recorded monthly {historyCount === 1 ? 'snapshot' : 'snapshots'}.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors">
            <input
              type="checkbox"
              checked={includeVerification}
              onChange={(e) => setIncludeVerification(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
            />
            <div className="text-xs space-y-0.5">
              <div className="font-medium text-slate-900 dark:text-slate-100">
                Include verification and approval sign-off
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                Adds standard 3-tier Prepared, Verified, and Approved signature blocks.
              </div>
            </div>
          </label>
        </div>

        {/* Sign-off summary */}
        {includeVerification && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Sign-off blocks included</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
              <div className="p-3 space-y-0.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Prepared by</div>
                <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                  {sigs.printedBy}
                </div>
              </div>
              <div className="p-3 space-y-0.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Verified by</div>
                <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                  {sigs.verifiedBy}
                </div>
              </div>
              <div className="p-3 space-y-0.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Approved by</div>
                <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                  {sigs.approvedBy}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onGenerate}
            disabled={isGenerating}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isGenerating ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
