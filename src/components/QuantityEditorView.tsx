import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, Sliders, Link2, RefreshCw, CheckCircle2 } from 'lucide-react';
import { Project, QtyItem } from '../types';
import { matchPavementLayer, syncQuantitiesWithLinear } from '../utils/quantityLinearSync';

interface QuantityEditorViewProps {
  project: Project;
  onUpdateQuantities: (quantities: QtyItem[]) => void;
  onUpdateProject?: (project: Project, sectionName: string) => void;
}

export default function QuantityEditorView({ project, onUpdateQuantities }: QuantityEditorViewProps) {
  const quantities = project.quantities || [];
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  const handleFieldChange = (idx: number, field: keyof QtyItem, value: string | number) => {
    const updated = quantities.map((q, i) => {
      if (i === idx) {
        const parsed = parseFloat(value.toString().replace(/,/g, ''));
        return {
          ...q,
          [field]: field === 'name' ? String(value) : (Number.isFinite(parsed) ? parsed : 0)
        };
      }
      return q;
    });
    onUpdateQuantities(updated);
  };

  const handleManualSyncWithLinear = () => {
    const synced = syncQuantitiesWithLinear(project);
    onUpdateQuantities(synced);
    setSyncFeedback('Pavement quantities synchronized with Linear Diagram baseline & actuals');
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = setTimeout(() => setSyncFeedback(null), 3500);
  };

  const handleAddQtyRow = () => {
    const newQty: QtyItem = {
      name: 'New Work Quantity Item',
      design: 0,
      plan: 0,
      exec: 0
    };
    onUpdateQuantities([...quantities, newQty]);
  };

  const handleRemoveLastRow = () => {
    if (quantities.length > 0) {
      onUpdateQuantities(quantities.slice(0, -1));
    }
  };

  const formatMoney = (v: number) =>
    new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number.isFinite(v) ? v : 0);

  return (
    <div className="space-y-4">
      {/* Header element */}
      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-zinc-100 mb-1 flex items-center gap-2">
            <Sliders className="w-5 h-5 text-blue-500" />
            Engineering Quantities & Construction Conformance
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Define design volumes vs planned scheduling, against actually completed milestones. This data correlates directly with the dashboard charts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 self-start md:self-auto">
          <button
            onClick={handleManualSyncWithLinear}
            className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-900/60 text-xs font-bold py-1.5 px-3 rounded-xl transition flex items-center gap-1.5 border border-indigo-200 dark:border-indigo-800/60 cursor-pointer"
            title="Explicitly synchronize Subgrade, Capping, Sub-base, Base-Course, and Asphalt Concrete with Linear Diagram"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync with Linear Diagram
          </button>
          <button
            onClick={handleAddQtyRow}
            className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-bold py-1.5 px-3 rounded-xl transition flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Qty Row
          </button>
          <button
            onClick={handleRemoveLastRow}
            className="bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/20 dark:text-rose-400 px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove Last
          </button>
        </div>
      </div>

      {/* Sync Notification Banner */}
      {syncFeedback && (
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 p-3 rounded-xl flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{syncFeedback}</span>
        </div>
      )}

      {/* Spreadsheet Tables */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-700/60 text-slate-400 dark:text-slate-500 font-bold sticky top-0 z-10">
                <th className="p-3 w-16 text-center">Row</th>
                <th className="p-3">Quantified Engineering Item Description</th>
                <th className="p-3 w-32 text-right">Design Drawings Qty</th>
                <th className="p-3 w-32 text-right">Program Scheduled Plan</th>
                <th className="p-3 w-32 text-right">To-Date Contractor Executed</th>
                <th className="p-3 w-28 text-center">% Plan Conformance</th>
                <th
                  className="p-3 w-32 text-center"
                  title="Percentage of Design Drawings Quantity Executed (To-Date Executed ÷ Design Drawings Qty × 100)"
                >
                  % Design Qty Executed
                </th>
                <th className="p-3 w-12 text-center">Del</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/40">
              {quantities.map((q, idx) => {
                const layerKey = matchPavementLayer(q.name || '');
                const isLinkedLayer = Boolean(layerKey);
                const designVal = Number(q.design) || 0;
                const planVal = Number(q.plan) || 0;
                const execVal = Number(q.exec) || 0;

                const planPct = planVal > 0 ? (execVal / planVal) * 100 : 0;
                let pctColor = 'text-slate-500';
                if (planPct >= 95) {
                  pctColor = 'text-emerald-600 dark:text-emerald-400 font-black';
                } else if (planPct >= 75) {
                  pctColor = 'text-amber-500 font-bold';
                } else {
                  pctColor = 'text-rose-500 font-bold';
                }

                const designPct = designVal > 0 ? (execVal / designVal) * 100 : 0;
                let designPctColor = 'text-slate-400 font-semibold';
                if (designVal > 0) {
                  if (designPct >= 95) {
                    designPctColor = 'text-emerald-600 dark:text-emerald-400 font-black';
                  } else if (designPct >= 50) {
                    designPctColor = 'text-blue-600 dark:text-blue-400 font-bold';
                  } else {
                    designPctColor = 'text-slate-600 dark:text-slate-300 font-bold';
                  }
                }

                return (
                  <tr key={idx} className={`hover:bg-slate-50/50 dark:hover:bg-slate-900/10 ${isLinkedLayer ? 'bg-indigo-50/20 dark:bg-indigo-950/10' : ''}`}>
                    <td className="p-3 text-center font-bold text-slate-400 font-mono">{idx + 1}</td>
                    <td className="p-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={q.name}
                            onChange={(e) => handleFieldChange(idx, 'name', e.target.value)}
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold px-2.5 py-1 rounded-lg text-slate-800 dark:text-slate-100"
                          />
                          {isLinkedLayer && (
                            <span 
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 whitespace-nowrap"
                              title="Dynamically synchronized with Linear Diagram baseline plan and actual progress"
                            >
                              <Link2 className="w-3 h-3" />
                              Linked to Linear Diagram
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="p-3 text-right">
                      <input
                        type="text"
                        value={formatMoney(designVal)}
                        onChange={(e) => handleFieldChange(idx, 'design', e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-right font-mono text-xs px-2.5 py-1 rounded-lg"
                      />
                    </td>
                    <td className="p-3 text-right">
                      <div className="relative">
                        <input
                          type="text"
                          value={formatMoney(planVal)}
                          onChange={(e) => handleFieldChange(idx, 'plan', e.target.value)}
                          className={`w-full bg-slate-50 dark:bg-slate-900 border ${isLinkedLayer ? 'border-amber-300 dark:border-amber-700 font-bold' : 'border-slate-200 dark:border-slate-700'} text-right font-mono text-xs px-2.5 py-1 rounded-lg text-amber-600 dark:text-amber-400`}
                          title={isLinkedLayer ? 'Program Scheduled Plan (Updates Linear Diagram Plan Baseline)' : 'Program Scheduled Plan'}
                        />
                      </div>
                    </td>
                    <td className="p-3 text-right">
                      <div className="relative">
                        <input
                          type="text"
                          value={formatMoney(execVal)}
                          onChange={(e) => handleFieldChange(idx, 'exec', e.target.value)}
                          className={`w-full bg-slate-50 dark:bg-slate-900 border ${isLinkedLayer ? 'border-blue-300 dark:border-blue-700 font-bold' : 'border-slate-200 dark:border-slate-700'} text-right font-mono text-blue-600 dark:text-blue-400 font-bold text-xs px-2.5 py-1 rounded-lg`}
                          title={isLinkedLayer ? 'To-Date Contractor Executed (Updates Linear Diagram Actual Progress)' : 'To-Date Contractor Executed'}
                        />
                      </div>
                    </td>
                    <td className={`p-3 text-center font-mono ${pctColor}`}>
                      {planPct.toFixed(2)}%
                    </td>
                    <td
                      className={`p-3 text-center font-mono ${designPctColor}`}
                      title={designVal > 0 ? `${formatMoney(execVal)} / ${formatMoney(designVal)} (${designPct.toFixed(2)}%)` : 'No Design Qty specified'}
                    >
                      {designPct.toFixed(2)}%
                    </td>
                    <td className="p-3 text-center">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantities(quantities.filter((_, i) => i !== idx))}
                        className="p-1 hover:bg-rose-50 dark:hover:bg-rose-950/20 text-slate-400 hover:text-rose-500 rounded-lg transition cursor-pointer"
                        aria-label={`Delete quantity row ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
