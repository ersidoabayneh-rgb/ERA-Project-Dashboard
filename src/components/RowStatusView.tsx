import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { 
  ShieldCheck, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  Coins, 
  MapPin, 
  Users, 
  HelpCircle, 
  TrendingUp, 
  AlertCircle,
  AlertTriangle,
  Zap,
  Wrench,
  Target,
  Clock,
  ArrowRight,
  Scale,
  Calendar
} from 'lucide-react';
import { Project, RowMetric, RowCompensationItem, UtilityCompensationItem, RowStatusItem, formatAccounting } from '../types';
import { defaultZeroRowMetrics, defaultProjectTemplate } from '../data/defaultProject';
import { parseLocalDate, toInputDateStr, formatShortDateStr } from '../lib/dateUtils';
import { getEffectiveRowEvaluation, normalizeRowSectionStatus as sharedNormalizeRowSectionStatus } from '../lib/rowUtils';

interface RowStatusViewProps {
  project: Project;
  onUpdateRowMetrics: (metrics: RowMetric[]) => void;
  onUpdateRowCompensation: (compensation: RowCompensationItem[]) => void;
  onUpdateUtilityCompensation: (utility: UtilityCompensationItem[]) => void;
  onUpdateRowStatus: (rowStatus: RowStatusItem[]) => void;
}

export default function RowStatusView({ 
  project, 
  onUpdateRowMetrics, 
  onUpdateRowCompensation,
  onUpdateUtilityCompensation,
  onUpdateRowStatus
}: RowStatusViewProps) {
  const metrics = (project.rowMetrics && project.rowMetrics.length > 0)
    ? project.rowMetrics
    : (project.id === 'proj_default' ? defaultProjectTemplate().rowMetrics : defaultZeroRowMetrics());
  const compensations = project.rowCompensation || [];

  // Metrics handlers
  const handleFieldChange = (idx: number, field: keyof RowMetric, value: any) => {
    const updated = metrics.map((m, i) => {
      if (i === idx) {
        return {
          ...m,
          [field]: field === 'value' ? (parseFloat(value) || 0) : value
        };
      }
      return m;
    });
    onUpdateRowMetrics(updated);
  };

  const handleAddRow = () => {
    const newMetric: RowMetric = {
      name: 'New Right-Of-Way Metric',
      value: 0,
      unit: 'Km'
    };
    onUpdateRowMetrics([...metrics, newMetric]);
  };

  const handleRemoveLastRow = () => {
    if (metrics.length > 0) {
      onUpdateRowMetrics(metrics.slice(0, -1));
    }
  };

  // Compensation handlers
  const handleCompFieldChange = (idx: number, field: keyof RowCompensationItem, value: any) => {
    const updated = compensations.map((c, i) => {
      if (i === idx) {
        const nextItem = {
          ...c,
          [field]: field === 'affectedPaps' 
            ? (parseInt(value) || 0) 
            : (field === 'compensationRequired' || field === 'compensationPaid') 
              ? (parseFloat(value) || 0) 
              : value
        };
        // Auto-calculate unpaid balance
        if (field === 'compensationRequired' || field === 'compensationPaid') {
          const req = field === 'compensationRequired' ? (parseFloat(value) || 0) : (c.compensationRequired || 0);
          const paid = field === 'compensationPaid' ? (parseFloat(value) || 0) : (c.compensationPaid || 0);
          nextItem.unpaidBalance = req - paid;
        }
        return nextItem;
      }
      return c;
    });
    onUpdateRowCompensation(updated);
  };

  const handleAddCompRow = () => {
    const newComp: RowCompensationItem = {
      id: `comp_${Date.now()}`,
      woreda: 'New Woreda / Kebele',
      affectedPaps: 0,
      compensationRequired: 0,
      compensationPaid: 0,
      unpaidBalance: 0,
      status: 'Unpaid',
      remarks: ''
    };
    onUpdateRowCompensation([...compensations, newComp]);
  };

  const handleRemoveCompRow = (idx: number) => {
    onUpdateRowCompensation(compensations.filter((_, i) => i !== idx));
  };

  // Utilities Compensation handlers
  const utilityCompensations = project.utilityCompensation || [];

  const handleUtilFieldChange = (idx: number, field: keyof UtilityCompensationItem, value: any) => {
    const updated = utilityCompensations.map((c, i) => {
      if (i === idx) {
        const nextItem = {
          ...c,
          [field]: (field === 'compensationRequired' || field === 'compensationPaid') 
            ? (parseFloat(value) || 0) 
            : value
        };
        // Auto-calculate unpaid balance by subtracting Paid from Required
        if (field === 'compensationRequired' || field === 'compensationPaid') {
          const req = field === 'compensationRequired' ? (parseFloat(value) || 0) : (c.compensationRequired || 0);
          const paid = field === 'compensationPaid' ? (parseFloat(value) || 0) : (c.compensationPaid || 0);
          nextItem.unpaidBalance = req - paid;
        }
        return nextItem;
      }
      return c;
    });
    onUpdateUtilityCompensation(updated);
  };

  const handleAddUtilRow = () => {
    const newUtil: UtilityCompensationItem = {
      id: `util_${Date.now()}`,
      utilityType: 'New Utility Infrastructure',
      ownerAgency: 'Owner Agency / Bureau',
      quantity: '1 Unit',
      compensationRequired: 0,
      compensationPaid: 0,
      unpaidBalance: 0,
      status: 'Unpaid',
      remarks: ''
    };
    onUpdateUtilityCompensation([...utilityCompensations, newUtil]);
  };

  const handleRemoveUtilRow = (idx: number) => {
    onUpdateUtilityCompensation(utilityCompensations.filter((_, i) => i !== idx));
  };

  // Calculate high-level summary stats for compensation
  const totalRequired = compensations.reduce((sum, c) => sum + (parseFloat(c.compensationRequired as any) || 0), 0);
  const totalPaid = compensations.reduce((sum, c) => sum + (parseFloat(c.compensationPaid as any) || 0), 0);
  const totalUnpaid = compensations.reduce((sum, c) => sum + (parseFloat(c.unpaidBalance as any) || 0), 0);
  const totalPaps = compensations.reduce((sum, c) => sum + (parseInt(c.affectedPaps as any) || 0), 0);

  // Calculate stats for utilities compensation
  const totalUtilRequired = utilityCompensations.reduce((sum, u) => sum + (parseFloat(u.compensationRequired as any) || 0), 0);
  const totalUtilPaid = utilityCompensations.reduce((sum, u) => sum + (parseFloat(u.compensationPaid as any) || 0), 0);
  const totalUtilUnpaid = utilityCompensations.reduce((sum, u) => sum + (parseFloat(u.unpaidBalance as any) || 0), 0);

  const paymentRate = totalRequired > 0 ? (totalPaid / totalRequired) * 100 : 0;

  // ROW Status Section Tracker handlers
  const rowStatusItems = project.rowStatus || [];

  const handleRowStatusFieldChange = (idx: number, field: keyof RowStatusItem, value: any) => {
    const updated = rowStatusItems.map((item, i) => {
      if (i === idx) {
        const nextItem = {
          ...item,
          [field]: value
        };

        // Auto-fill today's date when marking a section as Fully Handover if no date is set yet
        if (field === 'status' && value === 'Fully Handover' && !item.handedOverDate) {
          nextItem.handedOverDate = toInputDateStr(new Date());
        }

        // Automatically mark section as Fully Handover when a handover date is inserted
        // (preserve Partially Handover if the user already chose partial handover)
        if (field === 'handedOverDate' && value) {
          const currentNorm = (item.status || '').trim();
          if (currentNorm !== 'Partially Handover' && currentNorm !== 'Partially Cleared') {
            nextItem.status = 'Fully Handover';
          }
        }
        
        // Auto-calculate length if 'from' or 'to' changes
        if (field === 'from' || field === 'to') {
          const fromStr = field === 'from' ? value : item.from;
          const toStr = field === 'to' ? value : item.to;
          
          const parseKm = (s: string) => {
            if (!s) return null;
            const clean = s.toLowerCase().replace(/km/g, '').replace(/\s/g, '');
            if (clean.includes('+')) {
              const parts = clean.split('+');
              const km = parseFloat(parts[0]) || 0;
              const m = parseFloat(parts[1]) || 0;
              return km + (m / 1000);
            }
            return parseFloat(clean);
          };
          
          const fromVal = parseKm(fromStr);
          const toVal = parseKm(toStr);
          if (fromVal !== null && toVal !== null && !isNaN(fromVal) && !isNaN(toVal)) {
            const diff = Math.abs(toVal - fromVal);
            nextItem.length = `${diff.toFixed(2)} Km`;
          }
        }
        
        return nextItem;
      }
      return item;
    });
    onUpdateRowStatus(updated);
  };

  const handleAddRowStatus = () => {
    let lastFrom = "Km 0+000";
    let lastTo = "Km 01+000";
    if (rowStatusItems.length > 0) {
      const lastItem = rowStatusItems[rowStatusItems.length - 1];
      lastFrom = lastItem.to;
      
      const parseKm = (s: string) => {
        const clean = s.toLowerCase().replace(/km/g, '').replace(/\s/g, '');
        if (clean.includes('+')) {
          const parts = clean.split('+');
          const km = parseInt(parts[0]) || 0;
          const m = parseInt(parts[1]) || 0;
          return km * 1000 + m;
        }
        return (parseFloat(clean) || 0) * 1000;
      };
      
      const meters = parseKm(lastItem.to);
      const nextMeters = meters + 1000; 
      const kmPart = Math.floor(nextMeters / 1000);
      const mPart = nextMeters % 1000;
      
      const formatNum = (n: number, len: number) => {
        let str = n.toString();
        while (str.length < len) str = "0" + str;
        return str;
      };
      lastTo = `Km ${formatNum(kmPart, 2)}+${formatNum(mPart, 3)}`;
    }

    const newRowStatus: RowStatusItem = {
      id: `row_status_${Date.now()}`,
      from: lastFrom,
      to: lastTo,
      length: '1.00 Km',
      contractorRequestDate: toInputDateStr(new Date()),
      status: 'Not Handover',
      remark: ''
    };
    onUpdateRowStatus([...rowStatusItems, newRowStatus]);
  };

  const handleRemoveRowStatus = (idx: number) => {
    onUpdateRowStatus(rowStatusItems.filter((_, i) => i !== idx));
  };

  // Typical Project Contract Limits for ROW & Utilities Compensation
  const TYPICAL_WOREDA_COMPENSATION_LIMIT_M = 500; // 500 Million ETB
  const TYPICAL_PAP_LIMIT_PER_WOREDA = 5000;
  const TYPICAL_CORRIDOR_LENGTH_LIMIT_KM = 1000;

  // Validation and Contract Limit Warnings
  const rowValidationWarnings = useMemo(() => {
    const list: string[] = [];

    metrics.forEach((m) => {
      if ((m.value || 0) < 0) {
        list.push(`Metric "${m.name}": Entered value cannot be negative (${m.value}).`);
      }
      if (m.unit?.toLowerCase().includes('km') && (m.value || 0) > TYPICAL_CORRIDOR_LENGTH_LIMIT_KM) {
        list.push(`Metric "${m.name}": Value (${m.value} Km) exceeds typical corridor length limit (${TYPICAL_CORRIDOR_LENGTH_LIMIT_KM} Km).`);
      }
    });

    compensations.forEach((c) => {
      if ((c.affectedPaps || 0) < 0) {
        list.push(`ROW Compensation (${c.woreda || 'Woreda'}): PAP count cannot be negative.`);
      }
      if ((c.affectedPaps || 0) > TYPICAL_PAP_LIMIT_PER_WOREDA) {
        list.push(`ROW Compensation (${c.woreda || 'Woreda'}): PAP count (${c.affectedPaps}) exceeds typical limit (${TYPICAL_PAP_LIMIT_PER_WOREDA} PAPs).`);
      }
      if ((c.compensationRequired || 0) < 0) {
        list.push(`ROW Compensation (${c.woreda || 'Woreda'}): Required budget cannot be negative.`);
      }
      if ((c.compensationPaid || 0) < 0) {
        list.push(`ROW Compensation (${c.woreda || 'Woreda'}): Paid budget cannot be negative.`);
      }
      if ((c.compensationRequired || 0) > TYPICAL_WOREDA_COMPENSATION_LIMIT_M) {
        list.push(`ROW Compensation (${c.woreda || 'Woreda'}): Required budget (${formatAccounting(c.compensationRequired)} M) exceeds typical limit (${TYPICAL_WOREDA_COMPENSATION_LIMIT_M}M Birr).`);
      }
      if ((c.compensationPaid || 0) > TYPICAL_WOREDA_COMPENSATION_LIMIT_M) {
        list.push(`ROW Compensation (${c.woreda || 'Woreda'}): Paid budget (${formatAccounting(c.compensationPaid)} M) exceeds typical limit (${TYPICAL_WOREDA_COMPENSATION_LIMIT_M}M Birr).`);
      }
      if ((c.compensationPaid || 0) > (c.compensationRequired || 0) && (c.compensationRequired || 0) > 0) {
        list.push(`ROW Compensation (${c.woreda || 'Woreda'}): Paid amount (${formatAccounting(c.compensationPaid)} M) exceeds required budget (${formatAccounting(c.compensationRequired)} M).`);
      }
    });

    utilityCompensations.forEach((u) => {
      if ((u.compensationRequired || 0) < 0) {
        list.push(`Utility (${u.utilityType || 'Utility'}): Required budget cannot be negative.`);
      }
      if ((u.compensationPaid || 0) < 0) {
        list.push(`Utility (${u.utilityType || 'Utility'}): Paid budget cannot be negative.`);
      }
      if ((u.compensationRequired || 0) > TYPICAL_WOREDA_COMPENSATION_LIMIT_M) {
        list.push(`Utility (${u.utilityType || 'Utility'}): Required budget (${formatAccounting(u.compensationRequired)} M) exceeds typical limit (${TYPICAL_WOREDA_COMPENSATION_LIMIT_M}M Birr).`);
      }
      if ((u.compensationPaid || 0) > TYPICAL_WOREDA_COMPENSATION_LIMIT_M) {
        list.push(`Utility (${u.utilityType || 'Utility'}): Paid budget (${formatAccounting(u.compensationPaid)} M) exceeds typical limit (${TYPICAL_WOREDA_COMPENSATION_LIMIT_M}M Birr).`);
      }
      if ((u.compensationPaid || 0) > (u.compensationRequired || 0) && (u.compensationRequired || 0) > 0) {
        list.push(`Utility (${u.utilityType || 'Utility'}): Paid amount (${formatAccounting(u.compensationPaid)} M) exceeds required budget (${formatAccounting(u.compensationRequired)} M).`);
      }
    });

    return list;
  }, [metrics, compensations, utilityCompensations]);

  // ROW Evaluation KPI Variables (linked directly from ROW requested & handed-over sections when logged)
  const rowEval = useMemo(
    () => getEffectiveRowEvaluation({ rowStatus: rowStatusItems, rowMetrics: metrics, lengthKm: project.lengthKm }),
    [rowStatusItems, metrics, project.lengthKm]
  );
  const requestedKm = rowEval.requestedKm;
  const clearedKm = rowEval.clearedKm;
  const pendingKm = rowEval.pendingKm;
  const clearanceRate = rowEval.clearanceRatePct;

  // Evaluate 4-Month Priority Window & Handover Alerts for ROW Requested Sections
  const normalizeRowSectionStatus = sharedNormalizeRowSectionStatus;

  const evaluateRowSectionPriority = (item: RowStatusItem) => {
    const normalizedStatus = normalizeRowSectionStatus(item.status);
    const isHandedOver = normalizedStatus === 'Fully Handover';

    const reqDate = parseLocalDate(item.contractorRequestDate);
    const handedDate = parseLocalDate(item.handedOverDate);
    const handedOverLabel = handedDate ? formatShortDateStr(handedDate) : '—';
    const handedOverBeforeRequest = Boolean(reqDate && handedDate && handedDate.getTime() < reqDate.getTime());

    if (!reqDate) {
      return {
        normalizedStatus,
        isHandedOver,
        hasRequestDate: false,
        hasHandedOverDate: Boolean(handedDate),
        handedOverLabel,
        handedOverBeforeRequest: false,
        handoverDurationDays: null as number | null,
        handedOverLateDays: null as number | null,
        deadlineDate: null as Date | null,
        deadlineLabel: '—',
        daysRemaining: null as number | null,
        alertLevel: isHandedOver ? ('handed_over' as const) : ('no_date' as const),
      };
    }

    // Add 4 calendar months safely (clamp end-of-month overflow)
    const targetMonth = reqDate.getMonth() + 4;
    const deadlineDate = new Date(reqDate.getFullYear(), targetMonth, 1);
    const daysInTargetMonth = new Date(deadlineDate.getFullYear(), deadlineDate.getMonth() + 1, 0).getDate();
    deadlineDate.setDate(Math.min(reqDate.getDate(), daysInTargetMonth));
    deadlineDate.setHours(0, 0, 0, 0);

    const reqStart = new Date(reqDate.getFullYear(), reqDate.getMonth(), reqDate.getDate());
    reqStart.setHours(0, 0, 0, 0);

    let handoverDurationDays: number | null = null;
    let handedOverLateDays: number | null = null;
    if (handedDate) {
      const handedDay = new Date(handedDate.getFullYear(), handedDate.getMonth(), handedDate.getDate());
      handedDay.setHours(0, 0, 0, 0);
      handoverDurationDays = Math.round((handedDay.getTime() - reqStart.getTime()) / 86400000);
      handedOverLateDays = Math.round((handedDay.getTime() - deadlineDate.getTime()) / 86400000);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysRemaining = Math.round((deadlineDate.getTime() - today.getTime()) / 86400000);

    let alertLevel: 'handed_over' | 'overdue' | 'due_soon' | 'active' | 'no_date' = 'active';
    if (isHandedOver) {
      alertLevel = 'handed_over';
    } else if (daysRemaining <= 0) {
      alertLevel = 'overdue';
    } else if (daysRemaining <= 30) {
      alertLevel = 'due_soon';
    } else {
      alertLevel = 'active';
    }

    return {
      normalizedStatus,
      isHandedOver,
      hasRequestDate: true,
      hasHandedOverDate: Boolean(handedDate),
      handedOverLabel,
      handedOverBeforeRequest,
      handoverDurationDays,
      handedOverLateDays,
      deadlineDate,
      deadlineLabel: formatShortDateStr(deadlineDate),
      daysRemaining,
      alertLevel,
    };
  };

  const rowSectionEvaluations = useMemo(() => {
    return rowStatusItems.map((item) => ({
      item,
      evalInfo: evaluateRowSectionPriority(item),
    }));
  }, [rowStatusItems]);

  const overdueSections = rowSectionEvaluations.filter((e) => e.evalInfo.alertLevel === 'overdue');
  const dueSoonSections = rowSectionEvaluations.filter((e) => e.evalInfo.alertLevel === 'due_soon');

  return (
    <div className="space-y-6">
      {/* Input Validation and Contract Limit Warnings Banner */}
      {rowValidationWarnings.length > 0 && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 rounded-2xl text-amber-900 dark:text-amber-200 text-xs shadow-sm space-y-1.5 animate-fadeIn">
          <div className="flex items-center gap-2 font-bold text-sm text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Input Validation & Contract Limit Warnings ({rowValidationWarnings.length})</span>
          </div>
          <ul className="list-disc list-inside space-y-1 pl-1 text-xs opacity-90 font-medium">
            {rowValidationWarnings.map((warn, i) => (
              <li key={i}>{warn}</li>
            ))}
          </ul>
        </div>
      )}

      {/* SECTION 1: Right-Of-Way Clearance & Technical Relocation Metrics */}
      <div className="space-y-4">
        {/* Header and Controls */}
        <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-zinc-100 mb-1 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-500" />
              Right‑of‑Way (ROW) &amp; Utilities Relocation Status
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Corridor possession tracking and utilities removal. Evaluation is calculated between <strong>ROW Request By Contractor</strong> and <strong>ROW Obstruction free Section</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 self-start md:self-auto">
            <button
              onClick={handleAddRow}
              className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-250 text-xs font-bold py-1.5 px-3 rounded-xl transition flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Parameter
            </button>
            <button
              onClick={handleRemoveLastRow}
              className="bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/20 dark:text-rose-455 px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove Last
            </button>
          </div>
        </div>

        {/* ROW Evaluation KPI Cards: Direct Comparison between ROW Request By Contractor and ROW Obstruction free Section */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">ROW Request By Contractor</span>
              <span className="text-base font-black text-indigo-600 dark:text-indigo-400 font-mono">{requestedKm.toFixed(2)} Km</span>
              <span className="text-[10px] text-slate-400 block">
                {rowEval.isLinkedToSections
                  ? `Linked: ${rowEval.requestedCount} requested section${rowEval.requestedCount === 1 ? '' : 's'}`
                  : 'Baseline Contractor Demand'}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400">
              <Target className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">ROW Obstruction free Section</span>
              <span className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">{clearedKm.toFixed(2)} Km</span>
              <span className="text-[10px] text-slate-400 block">
                {rowEval.isLinkedToSections
                  ? `Linked: ${rowEval.handedOverCount} / ${rowEval.requestedCount} handed over`
                  : 'Corridor Site Handover'}
              </span>
            </div>
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">Pending Uncleared Corridor</span>
              <span className={`text-base font-black font-mono ${pendingKm > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-700 dark:text-zinc-200'}`}>
                {pendingKm.toFixed(2)} Km
              </span>
              <span className="text-[10px] text-slate-400 block">Requested but Uncleared</span>
            </div>
            <div className={`p-2 rounded-lg ${pendingKm > 0 ? 'bg-amber-50 dark:bg-amber-950/20 text-amber-600 dark:text-amber-400' : 'bg-slate-100 dark:bg-slate-700/40 text-slate-500'}`}>
              <AlertCircle className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">Clearance Handover Ratio</span>
              <span className={`text-base font-black font-mono ${clearanceRate >= 80 ? 'text-emerald-600 dark:text-emerald-400' : clearanceRate >= 50 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {clearanceRate.toFixed(1)}%
              </span>
              <span className="text-[10px] text-slate-400 block">
                {clearanceRate >= 100 ? '100% Cleared' : clearanceRate >= 80 ? 'Substantial (Low Risk)' : clearanceRate >= 50 ? 'Trailing Handover' : 'High Claim Exposure'}
              </span>
            </div>
            <div className={`p-2 rounded-lg ${clearanceRate >= 80 ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600' : clearanceRate >= 50 ? 'bg-amber-50 dark:bg-amber-950/20 text-amber-600' : 'bg-rose-50 dark:bg-rose-950/20 text-rose-600'}`}>
              <Scale className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Spreadsheet Tables */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-[500px] overflow-y-auto scroll-smooth">
            <table className="w-full text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 shadow-2xs">
                <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-700/60 text-slate-400 dark:text-slate-500 font-bold">
                  <th className="p-3 w-16 text-center">Row</th>
                  <th className="p-3">Objection Metric Parameter Description</th>
                  <th className="p-3 w-40 text-center">Value</th>
                  <th className="p-3 w-28 text-center font-bold">Execution Unit</th>
                  <th className="p-3 w-12 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-55 dark:divide-slate-700/40">
                {metrics.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400 dark:text-slate-500">
                      No ROW / Utility parameters registered. Click 'Add Parameter' above to define parameters.
                    </td>
                  </tr>
                ) : (
                  metrics.map((m, idx) => {
                    const isReqRow = m.name === 'ROW Request By Contractor';
                    const isClearedRow = m.name === 'ROW Obstruction free Section';
                    const isAutoLinked = rowEval.isLinkedToSections && (isReqRow || isClearedRow);
                    const displayedValue = isAutoLinked
                      ? (isReqRow ? rowEval.requestedKm : rowEval.clearedKm)
                      : m.value;
                    return (
                    <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/10">
                      <td className="p-3 text-center font-bold text-slate-400 font-mono">{idx + 1}</td>
                      <td className="p-3 font-semibold text-slate-750 dark:text-slate-350">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={m.name}
                            disabled={isAutoLinked}
                            onChange={(e) => handleFieldChange(idx, 'name', e.target.value)}
                            className={`w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none focus:border-blue-500 ${isAutoLinked ? 'opacity-80 cursor-not-allowed' : ''}`}
                          />
                          {isReqRow && (
                            <span className="shrink-0 px-2 py-0.5 rounded text-[10px] font-black uppercase font-mono bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                              {isAutoLinked ? 'Linked from Sections' : 'Evaluation Demand'}
                            </span>
                          )}
                          {isClearedRow && (
                            <span className="shrink-0 px-2 py-0.5 rounded text-[10px] font-black uppercase font-mono bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              {isAutoLinked ? 'Linked from Sections' : 'Evaluation Cleared'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <input
                            type="number"
                            step="0.01"
                            value={displayedValue}
                            readOnly={isAutoLinked}
                            disabled={isAutoLinked}
                            title={isAutoLinked ? 'Auto-summed from the ROW Section Status Tracker below' : undefined}
                            onChange={(e) => handleFieldChange(idx, 'value', e.target.value)}
                            className={`w-28 bg-slate-50 dark:bg-slate-900 border rounded-lg px-2 py-1 text-center font-mono font-extrabold text-xs focus:outline-none ${
                              isAutoLinked
                                ? isReqRow
                                  ? 'border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 bg-indigo-50/50 dark:bg-indigo-950/30 cursor-not-allowed'
                                  : 'border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/30 cursor-not-allowed'
                                : displayedValue < 0
                                ? 'border-rose-500 text-rose-600 bg-rose-50/50 dark:bg-rose-950/40'
                                : m.unit?.toLowerCase().includes('km') && displayedValue > TYPICAL_CORRIDOR_LENGTH_LIMIT_KM
                                ? 'border-amber-400 text-amber-700 bg-amber-50/40 dark:bg-amber-950/30'
                                : 'border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 focus:border-blue-500'
                            }`}
                          />
                          {isAutoLinked && (
                            <span className="text-[9px] text-slate-400 font-medium block">
                              Auto-summed ({isReqRow ? `${rowEval.requestedCount} req.` : `${rowEval.handedOverCount} handed over`})
                            </span>
                          )}
                          {!isAutoLinked && displayedValue < 0 && (
                            <span className="text-[10px] text-rose-500 font-bold block">Must be positive</span>
                          )}
                          {!isAutoLinked && displayedValue >= 0 && m.unit?.toLowerCase().includes('km') && displayedValue > TYPICAL_CORRIDOR_LENGTH_LIMIT_KM && (
                            <span className="text-[9px] text-amber-600 dark:text-amber-400 font-bold block">⚠️ &gt; 1,000 Km</span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-center font-mono">
                        <input
                          type="text"
                          value={m.unit}
                          onChange={(e) => handleFieldChange(idx, 'unit', e.target.value)}
                          className="w-16 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-1 py-1 text-center text-xs focus:outline-none focus:border-blue-500"
                        />
                      </td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => onUpdateRowMetrics(metrics.filter((_, i) => i !== idx))}
                          disabled={isAutoLinked}
                          title={isAutoLinked ? 'Linked to ROW Section Status Tracker' : 'Remove parameter'}
                          className={`p-1 rounded-lg transition ${isAutoLinked ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed' : 'text-slate-400 hover:text-rose-500'}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      
      {/* SECTION 2: Right‑of‑Way Chainage Clearance Status Tracker */}
      <div className="space-y-4 pt-6 border-t border-slate-100 dark:border-slate-700/50">
        <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-zinc-100 mb-1 flex items-center gap-2">
              <MapPin className="w-5 h-5 text-indigo-500" />
              Right‑of‑Way (ROW) Section Status Tracker
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tracks contractor ROW request dates, actual handover dates after obstruction removal, and a <strong>4-month priority handover window</strong> with alerts for sections not yet handed over.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
            {overdueSections.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-black bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {overdueSections.length} Overdue (&gt;4 Mo)
              </span>
            )}
            {dueSoonSections.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-black bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                {dueSoonSections.length} Due &le;30d
              </span>
            )}
            <button
              onClick={handleAddRowStatus}
              className="bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/20 dark:text-indigo-400 text-indigo-700 text-xs font-bold py-1.5 px-3 rounded-xl transition flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add ROW Section
            </button>
          </div>
        </div>

        {/* 4-Month Priority Handover Alert Banner */}
        {(overdueSections.length > 0 || dueSoonSections.length > 0) && (
          <div className={`p-4 rounded-2xl border shadow-sm space-y-2 ${
            overdueSections.length > 0
              ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70 text-rose-950 dark:text-rose-100'
              : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100'
          }`}>
            <div className="flex items-center gap-2 font-black text-xs uppercase tracking-wide">
              <AlertTriangle className={`w-4 h-4 shrink-0 ${overdueSections.length > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`} />
              <span>
                4-Month ROW Priority Handover Alert — Sections Not Handed Over ({overdueSections.length + dueSoonSections.length})
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
              {overdueSections.map(({ item, evalInfo }, i) => (
                <div key={item.id || `ov-${i}`} className="p-2.5 rounded-xl bg-white/90 dark:bg-slate-900/70 border border-rose-200/80 dark:border-rose-800/60 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-black text-rose-800 dark:text-rose-300">
                      {item.from} – {item.to} ({item.length})
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-400 font-mono">
                      Requested: {formatShortDateStr(item.contractorRequestDate)} • Priority Due: {evalInfo.deadlineLabel} • Status: {evalInfo.normalizedStatus}
                    </div>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-black font-mono">
                    {evalInfo.daysRemaining === 0 ? 'DUE TODAY' : `${Math.abs(evalInfo.daysRemaining || 0)}d OVERDUE`}
                  </span>
                </div>
              ))}
              {dueSoonSections.map(({ item, evalInfo }, i) => (
                <div key={item.id || `ds-${i}`} className="p-2.5 rounded-xl bg-white/90 dark:bg-slate-900/70 border border-amber-200/80 dark:border-amber-800/60 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-black text-amber-800 dark:text-amber-300">
                      {item.from} – {item.to} ({item.length})
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-400 font-mono">
                      Requested: {formatShortDateStr(item.contractorRequestDate)} • Priority Due: {evalInfo.deadlineLabel} • Status: {evalInfo.normalizedStatus}
                    </div>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-black font-mono">
                    {evalInfo.daysRemaining}d LEFT
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Editable ROW Section Status Table */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-[500px] overflow-y-auto scroll-smooth">
            <table className="w-full text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 shadow-2xs">
                <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-700/60 text-slate-400 dark:text-slate-500 font-bold">
                  <th className="p-3 w-12 text-center">No</th>
                  <th className="p-3 w-36">From</th>
                  <th className="p-3 w-36">To</th>
                  <th className="p-3 w-28 text-center">Length</th>
                  <th className="p-3 w-40 text-center">Contractor Request Date</th>
                  <th className="p-3 w-40 text-center">Handed Over Date</th>
                  <th className="p-3 w-52 text-center">4-Mo Priority &amp; Handover Alert</th>
                  <th className="p-3 w-44 text-center">Status</th>
                  <th className="p-3">Remark</th>
                  <th className="p-3 w-12 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-55 dark:divide-slate-700/40">
                {rowStatusItems.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-slate-400 dark:text-slate-500">
                      No ROW section status records registered. Click 'Add ROW Section' to create segment statuses.
                    </td>
                  </tr>
                ) : (
                  rowSectionEvaluations.map(({ item, evalInfo }, idx) => {
                    const rowTint =
                      evalInfo.alertLevel === 'overdue'
                        ? 'bg-rose-50/40 dark:bg-rose-950/15 hover:bg-rose-50/70 dark:hover:bg-rose-950/25'
                        : evalInfo.alertLevel === 'due_soon'
                          ? 'bg-amber-50/30 dark:bg-amber-950/10 hover:bg-amber-50/60 dark:hover:bg-amber-950/20'
                          : 'hover:bg-slate-50/50 dark:hover:bg-slate-900/10';

                    return (
                      <tr key={item.id || idx} className={rowTint}>
                        <td className="p-3 text-center font-bold text-slate-400 font-mono">{idx + 1}</td>
                        
                        {/* From Station */}
                        <td className="p-3">
                          <input
                            type="text"
                            value={item.from}
                            onChange={(e) => handleRowStatusFieldChange(idx, 'from', e.target.value)}
                            placeholder="e.g. Km 0+000"
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none focus:border-indigo-500"
                          />
                        </td>

                        {/* To Station */}
                        <td className="p-3">
                          <input
                            type="text"
                            value={item.to}
                            onChange={(e) => handleRowStatusFieldChange(idx, 'to', e.target.value)}
                            placeholder="e.g. Km 01+000"
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none focus:border-indigo-500"
                          />
                        </td>

                        {/* Length */}
                        <td className="p-3 text-center">
                          <input
                            type="text"
                            value={item.length}
                            onChange={(e) => handleRowStatusFieldChange(idx, 'length', e.target.value)}
                            placeholder="e.g. 1.00 Km"
                            className="w-24 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-center font-mono font-bold text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500"
                          />
                        </td>

                        {/* Date of Contractor Request */}
                        <td className="p-3 text-center">
                          <div className="relative flex items-center justify-center">
                            <input
                              type="date"
                              value={item.contractorRequestDate ? toInputDateStr(item.contractorRequestDate) : ''}
                              onChange={(e) => handleRowStatusFieldChange(idx, 'contractorRequestDate', e.target.value)}
                              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                        </td>

                        {/* Handed Over Date (After Obstruction Removal) */}
                        <td className="p-3 text-center">
                          <div className="flex flex-col items-center gap-0.5">
                            <input
                              type="date"
                              value={item.handedOverDate ? toInputDateStr(item.handedOverDate) : ''}
                              onChange={(e) => handleRowStatusFieldChange(idx, 'handedOverDate', e.target.value)}
                              title="Date handed over after obstruction removed"
                              className={`w-full bg-slate-50 dark:bg-slate-900 border rounded-lg px-2 py-1 text-xs font-mono font-semibold focus:outline-none ${
                                evalInfo.handedOverBeforeRequest
                                  ? 'border-rose-400 text-rose-600 dark:text-rose-400'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:border-indigo-500'
                              }`}
                            />
                            {evalInfo.handedOverBeforeRequest && (
                              <span className="text-[9.5px] font-bold text-rose-600 dark:text-rose-400">
                                Before request date
                              </span>
                            )}
                            {!evalInfo.handedOverBeforeRequest && evalInfo.hasHandedOverDate && (
                              <div className="inline-flex items-center gap-1 mt-1">
                                <button
                                  type="button"
                                  onClick={() => handleRowStatusFieldChange(idx, 'status', 'Fully Handover')}
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold transition cursor-pointer ${
                                    evalInfo.normalizedStatus === 'Fully Handover'
                                      ? 'bg-emerald-600 text-white shadow-2xs'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-emerald-50 hover:text-emerald-700'
                                  }`}
                                  title="Mark as Fully Handed Over"
                                >
                                  Full
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRowStatusFieldChange(idx, 'status', 'Partially Handover')}
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold transition cursor-pointer ${
                                    evalInfo.normalizedStatus === 'Partially Handover'
                                      ? 'bg-amber-500 text-white shadow-2xs'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-amber-50 hover:text-amber-700'
                                  }`}
                                  title="Mark as Partially Handed Over"
                                >
                                  Partial
                                </button>
                              </div>
                            )}
                            {!evalInfo.hasHandedOverDate && evalInfo.isHandedOver && (
                              <span className="text-[9.5px] font-semibold text-slate-400">
                                Enter handover date
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 4-Month Priority Window & Handover Alert */}
                        <td className="p-3 text-center">
                          {evalInfo.alertLevel === 'handed_over' && (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              {evalInfo.handedOverLateDays !== null && evalInfo.handedOverLateDays > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-[10px] font-black">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  Handed Over ({evalInfo.handedOverLateDays}d Late)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-black">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  Handed Over
                                  {evalInfo.handoverDurationDays !== null && evalInfo.handoverDurationDays >= 0
                                    ? ` (${evalInfo.handoverDurationDays}d)`
                                    : ''}
                                </span>
                              )}
                              {evalInfo.hasHandedOverDate ? (
                                <span className="text-[9.5px] font-mono text-slate-500 dark:text-slate-400">
                                  On: {evalInfo.handedOverLabel}
                                  {evalInfo.hasRequestDate ? ` • Due: ${evalInfo.deadlineLabel}` : ''}
                                </span>
                              ) : evalInfo.hasRequestDate ? (
                                <span className="text-[9.5px] font-mono text-slate-400">
                                  Priority: {evalInfo.deadlineLabel}
                                </span>
                              ) : null}
                            </div>
                          )}
                          {evalInfo.alertLevel === 'overdue' && (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-black shadow-2xs">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                {evalInfo.daysRemaining === 0
                                  ? 'Priority Due Today — Not Fully Handed Over'
                                  : `Not Handed Over (${Math.abs(evalInfo.daysRemaining || 0)}d overdue)`}
                              </span>
                              <span className="text-[9.5px] font-mono font-bold text-rose-600 dark:text-rose-400">
                                {evalInfo.normalizedStatus === 'Partially Handover' && evalInfo.hasHandedOverDate
                                  ? `Partial: ${evalInfo.handedOverLabel} • `
                                  : ''}
                                4-Mo Limit: {evalInfo.deadlineLabel}
                              </span>
                            </div>
                          )}
                          {evalInfo.alertLevel === 'due_soon' && (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-[10px] font-black">
                                <Clock className="w-3 h-3 shrink-0" />
                                Not Handed Over ({evalInfo.daysRemaining}d left)
                              </span>
                              <span className="text-[9.5px] font-mono font-semibold text-amber-700 dark:text-amber-400">
                                {evalInfo.normalizedStatus === 'Partially Handover' && evalInfo.hasHandedOverDate
                                  ? `Partial: ${evalInfo.handedOverLabel} • `
                                  : ''}
                                4-Mo Limit: {evalInfo.deadlineLabel}
                              </span>
                            </div>
                          )}
                          {evalInfo.alertLevel === 'active' && (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold">
                                <Calendar className="w-3 h-3 shrink-0" />
                                {evalInfo.daysRemaining}d left in 4-Mo Window
                              </span>
                              <span className="text-[9.5px] font-mono text-slate-400">
                                Priority Due: {evalInfo.deadlineLabel}
                              </span>
                            </div>
                          )}
                          {evalInfo.alertLevel === 'no_date' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-semibold">
                              Set request date
                            </span>
                          )}
                        </td>

                        {/* Status Selector */}
                        <td className="p-3 text-center">
                          <select
                            value={evalInfo.normalizedStatus}
                            onChange={(e) => handleRowStatusFieldChange(idx, 'status', e.target.value)}
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none focus:border-indigo-500"
                          >
                            <option value="Fully Handover">🟢 Fully Handover</option>
                            <option value="Partially Handover">🟡 Partially Handover</option>
                            <option value="Not Handover">🔴 Not Handover</option>
                            <option value="Under Dispute">🟠 Under Dispute</option>
                            <option value="Compensation Pending">🔵 Compensation Pending</option>
                          </select>
                        </td>

                        {/* Remark */}
                        <td className="p-3">
                          <input
                            type="text"
                            value={item.remark}
                            onChange={(e) => handleRowStatusFieldChange(idx, 'remark', e.target.value)}
                            placeholder="e.g. All properties compensated, ready for clearing"
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-600 dark:text-slate-300 focus:outline-none focus:border-indigo-500"
                          />
                        </td>

                        {/* Delete button */}
                        <td className="p-3 text-center">
                          <button
                            onClick={() => handleRemoveRowStatus(idx)}
                            className="p-1 text-slate-400 hover:text-rose-500 rounded-lg transition"
                            title="Delete section status"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* SECTION 3: Right-Of-Way Compensation Payment Breakdown */}
      <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-700/50">
        {/* ROW Compensation Payment Header */}
        <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-zinc-100 mb-1 flex items-center gap-2">
              <Coins className="w-5 h-5 text-amber-500" />
              Right‑of‑Way Compensation Payment & PAP Tracker
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage compensation distributions, Project Affected Persons (PAPs) metrics, disbursed amounts, and outstanding financial liabilities across regional Woredas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 self-start md:self-auto">
            <button
              onClick={handleAddCompRow}
              className="bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/20 dark:text-amber-400 text-amber-700 text-xs font-bold py-1.5 px-3 rounded-xl transition flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Compensation Record
            </button>
          </div>
        </div>

        {/* Mini KPI Block for Compensation summary stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">Total Required Budget</span>
              <span className="text-base font-black text-slate-800 dark:text-zinc-100 font-mono">{formatAccounting(totalRequired)} M</span>
            </div>
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400">
              <Coins className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">Total Paid to Date</span>
              <span className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">{formatAccounting(totalPaid)} M</span>
            </div>
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">Remaining Liability</span>
              <span className="text-base font-black text-rose-600 dark:text-rose-400 font-mono font-extrabold">{formatAccounting(totalUnpaid)} M</span>
            </div>
            <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">Total Impacted PAPs</span>
              <span className="text-base font-black text-violet-600 dark:text-violet-400 font-mono">
                {totalPaps} <span className="text-xs font-normal text-slate-400">Persons</span>
              </span>
            </div>
            <div className="p-2 rounded-lg bg-violet-50 dark:bg-violet-950/20 text-violet-600 dark:text-violet-400">
              <Users className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Editable Compensation Payment Table */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-[500px] overflow-y-auto scroll-smooth">
            <table className="w-full text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 shadow-2xs">
                <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-700/60 text-slate-400 dark:text-slate-500 font-bold">
                  <th className="p-3 w-12 text-center">No.</th>
                  <th className="p-3 w-48">Woreda / Location</th>
                  <th className="p-3 w-32 text-center">Affected PAPs</th>
                  <th className="p-3 w-36 text-center">Required (M Birr)</th>
                  <th className="p-3 w-36 text-center">Paid (M Birr)</th>
                  <th className="p-3 w-36 text-center">Unpaid Balance</th>
                  <th className="p-3 w-40 text-center">Payment Status</th>
                  <th className="p-3">Specific Remarks / Mitigation Actions</th>
                  <th className="p-3 w-12 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-55 dark:divide-slate-700/40">
                {compensations.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-400 dark:text-slate-500">
                      No compensation records registered. Click 'Add Compensation Record' to insert regional Woreda datasets.
                    </td>
                  </tr>
                ) : (
                  compensations.map((c, idx) => (
                    <tr key={c.id || idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/10">
                      <td className="p-3 text-center font-bold text-slate-400 font-mono">{idx + 1}</td>
                      
                      {/* Woreda/Location */}
                      <td className="p-3">
                        <div className="relative flex items-center">
                          <MapPin className="w-3.5 h-3.5 absolute left-2 text-slate-400" />
                          <input
                            type="text"
                            value={c.woreda}
                            onChange={(e) => handleCompFieldChange(idx, 'woreda', e.target.value)}
                            placeholder="Woreda Name"
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-7 pr-2 py-1 text-xs font-semibold focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </td>

                      {/* PAPs Count */}
                      <td className="p-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <input
                            type="number"
                            value={c.affectedPaps}
                            onChange={(e) => handleCompFieldChange(idx, 'affectedPaps', e.target.value)}
                            placeholder="0"
                            className={`w-24 bg-slate-50 dark:bg-slate-900 border rounded-lg px-2 py-1 text-center font-mono font-bold text-xs focus:outline-none ${
                              c.affectedPaps < 0
                                ? 'border-rose-500 text-rose-600 bg-rose-50/50 dark:bg-rose-950/40'
                                : c.affectedPaps > TYPICAL_PAP_LIMIT_PER_WOREDA
                                ? 'border-amber-400 text-amber-700 bg-amber-50/40 dark:bg-amber-950/30'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 focus:border-blue-500'
                            }`}
                          />
                          {c.affectedPaps < 0 && (
                            <span className="text-[10px] text-rose-500 font-bold block">Must be positive</span>
                          )}
                          {c.affectedPaps > TYPICAL_PAP_LIMIT_PER_WOREDA && (
                            <span className="text-[9px] text-amber-600 dark:text-amber-400 font-bold block">⚠️ &gt; 5,000 PAPs</span>
                          )}
                        </div>
                      </td>

                      {/* Required Budget */}
                      <td className="p-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <input
                            type="number"
                            step="0.01"
                            value={c.compensationRequired}
                            onChange={(e) => handleCompFieldChange(idx, 'compensationRequired', e.target.value)}
                            placeholder="0.00"
                            className={`w-28 bg-slate-50 dark:bg-slate-900 border rounded-lg px-2 py-1 text-center font-mono font-bold text-xs focus:outline-none ${
                              c.compensationRequired < 0
                                ? 'border-rose-500 text-rose-600 bg-rose-50/50 dark:bg-rose-950/40'
                                : c.compensationRequired > TYPICAL_WOREDA_COMPENSATION_LIMIT_M
                                ? 'border-amber-400 text-amber-700 bg-amber-50/40 dark:bg-amber-950/30'
                                : 'border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 focus:border-blue-500'
                            }`}
                          />
                          {c.compensationRequired < 0 && (
                            <span className="text-[10px] text-rose-500 font-bold block">Must be positive</span>
                          )}
                          {c.compensationRequired > TYPICAL_WOREDA_COMPENSATION_LIMIT_M && (
                            <span className="text-[9px] text-amber-600 dark:text-amber-400 font-bold block">⚠️ &gt; 500M Birr</span>
                          )}
                        </div>
                      </td>

                      {/* Paid Budget */}
                      <td className="p-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <input
                            type="number"
                            step="0.01"
                            value={c.compensationPaid}
                            onChange={(e) => handleCompFieldChange(idx, 'compensationPaid', e.target.value)}
                            placeholder="0.00"
                            className={`w-28 bg-slate-50 dark:bg-slate-900 border rounded-lg px-2 py-1 text-center font-mono font-bold text-xs focus:outline-none ${
                              c.compensationPaid < 0
                                ? 'border-rose-500 text-rose-600 bg-rose-50/50 dark:bg-rose-950/40'
                                : (c.compensationPaid > c.compensationRequired && c.compensationRequired > 0) || c.compensationPaid > TYPICAL_WOREDA_COMPENSATION_LIMIT_M
                                ? 'border-amber-400 text-amber-700 bg-amber-50/40 dark:bg-amber-950/30'
                                : 'border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 focus:border-blue-500'
                            }`}
                          />
                          {c.compensationPaid < 0 && (
                            <span className="text-[10px] text-rose-500 font-bold block">Must be positive</span>
                          )}
                          {c.compensationPaid >= 0 && c.compensationPaid > c.compensationRequired && c.compensationRequired > 0 && (
                            <span className="text-[9px] text-amber-600 dark:text-amber-400 font-bold block">⚠️ Exceeds required</span>
                          )}
                          {c.compensationPaid >= 0 && (c.compensationRequired <= 0 || c.compensationPaid <= c.compensationRequired) && c.compensationPaid > TYPICAL_WOREDA_COMPENSATION_LIMIT_M && (
                            <span className="text-[9px] text-amber-600 dark:text-amber-400 font-bold block">⚠️ &gt; 500M Birr</span>
                          )}
                        </div>
                      </td>

                      {/* Auto-calculated Unpaid Balance */}
                      <td className="p-3 text-center">
                        <span className={`font-mono font-black text-xs ${c.unpaidBalance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'}`}>
                          {formatAccounting(c.unpaidBalance ?? 0)} M
                        </span>
                      </td>

                      {/* Status Selector */}
                      <td className="p-3 text-center">
                        <select
                          value={c.status}
                          onChange={(e) => handleCompFieldChange(idx, 'status', e.target.value)}
                          className="w-32 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none focus:border-blue-500"
                        >
                          <option value="Unpaid">🔴 Unpaid</option>
                          <option value="In Progress">🟡 In Progress</option>
                          <option value="Partially Paid">🟠 Partially Paid</option>
                          <option value="Fully Paid">🟢 Fully Paid</option>
                        </select>
                      </td>

                      {/* Remarks */}
                      <td className="p-3">
                        <input
                          type="text"
                          value={c.remarks}
                          onChange={(e) => handleCompFieldChange(idx, 'remarks', e.target.value)}
                          placeholder="e.g. pending title deed validation"
                          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-600 dark:text-slate-300 focus:outline-none focus:border-blue-500"
                        />
                      </td>

                      {/* Delete button */}
                      <td className="p-3 text-center">
                        <button
                          onClick={() => handleRemoveCompRow(idx)}
                          className="p-1 text-slate-400 hover:text-rose-500 rounded-lg transition"
                          title="Delete compensation record"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* SECTION 4: Utilities Relocation Compensation Payment Tracker */}
      <div className="space-y-4 pt-6 border-t border-slate-100 dark:border-slate-700/50">
        <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-zinc-100 mb-1 flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-500" />
              Utilities Relocation Compensation Payment Tracker
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Track compensation payments and relocation status for public utilities infrastructure (electricity, telecom, water) with local authorities.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 self-start md:self-auto">
            <button
              onClick={handleAddUtilRow}
              className="bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/20 dark:text-amber-400 text-amber-700 text-xs font-bold py-1.5 px-3 rounded-xl transition flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Utility Record
            </button>
          </div>
        </div>

        {/* Mini KPI Block for Utilities Compensation summary stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">Total Required Budget</span>
              <span className="text-base font-black text-slate-800 dark:text-zinc-100 font-mono">{formatAccounting(totalUtilRequired)} M</span>
            </div>
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400">
              <Coins className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">Total Paid to Date</span>
              <span className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">{formatAccounting(totalUtilPaid)} M</span>
            </div>
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-4 rounded-xl shadow-sm flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-slate-400 dark:text-slate-500 text-[10px] font-bold uppercase tracking-wider block">Remaining Liability</span>
              <span className="text-base font-black text-rose-600 dark:text-rose-400 font-mono font-extrabold">{formatAccounting(totalUtilUnpaid)} M</span>
            </div>
            <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Editable Utilities Compensation Table */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-[500px] overflow-y-auto scroll-smooth">
            <table className="w-full text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 shadow-2xs">
                <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-700/60 text-slate-400 dark:text-slate-500 font-bold">
                  <th className="p-3 w-12 text-center">No.</th>
                  <th className="p-3 w-48">Utility Type</th>
                  <th className="p-3 w-48">Owner Agency / Bureau</th>
                  <th className="p-3 w-32 text-center">Quantity / Metric</th>
                  <th className="p-3 w-36 text-center">Required (M Birr)</th>
                  <th className="p-3 w-36 text-center">Paid (M Birr)</th>
                  <th className="p-3 w-36 text-center">Unpaid Balance</th>
                  <th className="p-3 w-40 text-center">Relocation Status</th>
                  <th className="p-3">Specific Remarks / Mitigation Actions</th>
                  <th className="p-3 w-12 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-55 dark:divide-slate-700/40">
                {utilityCompensations.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-slate-400 dark:text-slate-500">
                      No utility compensation records registered. Click 'Add Utility Record' to insert utility datasets.
                    </td>
                  </tr>
                ) : (
                  utilityCompensations.map((c, idx) => (
                    <tr key={c.id || idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/10">
                      <td className="p-3 text-center font-bold text-slate-400 font-mono">{idx + 1}</td>
                      
                      {/* Utility Type */}
                      <td className="p-3">
                        <div className="relative flex items-center">
                          <Wrench className="w-3.5 h-3.5 absolute left-2 text-slate-400" />
                          <input
                            type="text"
                            value={c.utilityType}
                            onChange={(e) => handleUtilFieldChange(idx, 'utilityType', e.target.value)}
                            placeholder="e.g. Water Pipeline"
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-7 pr-2 py-1 text-xs font-semibold focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </td>

                      {/* Owner Agency */}
                      <td className="p-3">
                        <input
                          type="text"
                          value={c.ownerAgency}
                          onChange={(e) => handleUtilFieldChange(idx, 'ownerAgency', e.target.value)}
                          placeholder="e.g. ethio telecom"
                          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none focus:border-blue-500"
                        />
                      </td>

                      {/* Quantity / Metric */}
                      <td className="p-3 text-center">
                        <input
                          type="text"
                          value={c.quantity}
                          onChange={(e) => handleUtilFieldChange(idx, 'quantity', e.target.value)}
                          placeholder="e.g. 15 Poles"
                          className="w-24 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-center font-bold text-slate-700 dark:text-slate-300 focus:outline-none focus:border-blue-500"
                        />
                      </td>

                      {/* Required Budget */}
                      <td className="p-3 text-center">
                        <input
                          type="number"
                          step="0.01"
                          value={c.compensationRequired}
                          onChange={(e) => handleUtilFieldChange(idx, 'compensationRequired', e.target.value)}
                          placeholder="0.00"
                          className="w-28 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-center font-mono font-bold text-blue-600 dark:text-blue-400 focus:outline-none focus:border-blue-500"
                        />
                      </td>

                      {/* Paid Budget */}
                      <td className="p-3 text-center">
                        <input
                          type="number"
                          step="0.01"
                          value={c.compensationPaid}
                          onChange={(e) => handleUtilFieldChange(idx, 'compensationPaid', e.target.value)}
                          placeholder="0.00"
                          className="w-28 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400 focus:outline-none focus:border-blue-500"
                        />
                      </td>

                      {/* Auto-calculated Unpaid Balance */}
                      <td className="p-3 text-center">
                        <span className={`font-mono font-black text-xs ${c.unpaidBalance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'}`}>
                          {formatAccounting(c.unpaidBalance ?? 0)} M
                        </span>
                      </td>

                      {/* Status Selector */}
                      <td className="p-3 text-center">
                        <select
                          value={c.status}
                          onChange={(e) => handleUtilFieldChange(idx, 'status', e.target.value)}
                          className="w-32 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none focus:border-blue-500"
                        >
                          <option value="Unpaid">🔴 Unpaid</option>
                          <option value="In Progress">🟡 In Progress</option>
                          <option value="Partially Paid">🟠 Partially Paid</option>
                          <option value="Fully Paid">🟢 Fully Paid</option>
                        </select>
                      </td>

                      {/* Remarks */}
                      <td className="p-3">
                        <input
                          type="text"
                          value={c.remarks}
                          onChange={(e) => handleUtilFieldChange(idx, 'remarks', e.target.value)}
                          placeholder="e.g. waiting for clearance"
                          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-600 dark:text-slate-300 focus:outline-none focus:border-blue-500"
                        />
                      </td>

                      {/* Delete button */}
                      <td className="p-3 text-center">
                        <button
                          onClick={() => handleRemoveUtilRow(idx)}
                          className="p-1 text-slate-400 hover:text-rose-500 rounded-lg transition"
                          title="Delete utility record"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
