import { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Filter,
} from 'lucide-react';
import {
  Project,
  RowMetric,
  RowCompensationItem,
  UtilityCompensationItem,
  RowStatusItem,
  formatAccounting,
} from '../types';
import { defaultZeroRowMetrics, defaultProjectTemplate } from '../data/defaultProject';
import { parseLocalDate, toInputDateStr, formatShortDateStr } from '../lib/dateUtils';
import {
  getEffectiveRowEvaluation,
  getRowSectionRoadType,
  normalizeRowSectionStatus as sharedNormalizeRowSectionStatus,
} from '../lib/rowUtils';

interface RowStatusViewProps {
  project: Project;
  onUpdateRowMetrics: (metrics: RowMetric[]) => void;
  onUpdateRowCompensation: (compensation: RowCompensationItem[]) => void;
  onUpdateUtilityCompensation: (utility: UtilityCompensationItem[]) => void;
  onUpdateRowStatus: (rowStatus: RowStatusItem[]) => void;
  onToggleSpurRoad?: (hasSpurRoad: boolean) => void;
}

type SectionTab = 'all' | 'sections' | 'compensation' | 'utilities' | 'parameters';
type RoadFilter = 'all' | 'main' | 'spur';

const TYPICAL_WOREDA_COMPENSATION_LIMIT_M = 500;
const TYPICAL_PAP_LIMIT_PER_WOREDA = 5000;
const TYPICAL_CORRIDOR_LENGTH_LIMIT_KM = 1000;

export default function RowStatusView({
  project,
  onUpdateRowMetrics,
  onUpdateRowCompensation,
  onUpdateUtilityCompensation,
  onUpdateRowStatus,
  onToggleSpurRoad,
}: RowStatusViewProps) {
  const [activeTab, setActiveTab] = useState<SectionTab>('all');
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [roadFilter, setRoadFilter] = useState<RoadFilter>('all');

  const hasSpurRoad = project.hasSpurRoad !== false;
  const effectiveRoadFilter: RoadFilter = hasSpurRoad ? roadFilter : 'main';
  const spurTargetKm = hasSpurRoad ? (project.spurRoadLengthKm || 0) : 0;
  const mainTargetKm = Math.max(0, Number(((project.lengthKm || 0) - spurTargetKm).toFixed(2)));

  const metrics =
    project.rowMetrics && project.rowMetrics.length > 0
      ? project.rowMetrics
      : project.id === 'proj_default'
        ? defaultProjectTemplate().rowMetrics
        : defaultZeroRowMetrics();

  const compensations = project.rowCompensation || [];
  const utilityCompensations = project.utilityCompensation || [];
  const rowStatusItems = project.rowStatus || [];
  const activeRowStatusItems = useMemo(
    () =>
      hasSpurRoad
        ? rowStatusItems
        : rowStatusItems.filter((item) => getRowSectionRoadType(item) === 'main'),
    [rowStatusItems, hasSpurRoad]
  );
  const mainSectionsCount = useMemo(
    () => rowStatusItems.filter((item) => getRowSectionRoadType(item) === 'main').length,
    [rowStatusItems]
  );
  const spurSectionsCount = useMemo(
    () => rowStatusItems.filter((item) => getRowSectionRoadType(item) === 'spur').length,
    [rowStatusItems]
  );

  // Metrics handlers
  const handleFieldChange = (idx: number, field: keyof RowMetric, value: string) => {
    const updated = metrics.map((m, i) => {
      if (i !== idx) return m;
      return {
        ...m,
        [field]: field === 'value' ? parseFloat(value) || 0 : value,
      };
    });
    onUpdateRowMetrics(updated);
  };

  const handleAddRow = () => {
    const newMetric: RowMetric = {
      name: 'New ROW / Utility Parameter',
      value: 0,
      unit: 'No.',
    };
    onUpdateRowMetrics([...metrics, newMetric]);
  };

  // ROW Compensation handlers
  const handleCompFieldChange = (
    idx: number,
    field: keyof RowCompensationItem,
    value: string
  ) => {
    const updated = compensations.map((c, i) => {
      if (i !== idx) return c;
      const nextItem: RowCompensationItem = {
        ...c,
        [field]:
          field === 'affectedPaps'
            ? parseInt(value, 10) || 0
            : field === 'compensationRequired' || field === 'compensationPaid'
              ? parseFloat(value) || 0
              : value,
      };
      if (field === 'compensationRequired' || field === 'compensationPaid') {
        const req =
          field === 'compensationRequired'
            ? parseFloat(value) || 0
            : c.compensationRequired || 0;
        const paid =
          field === 'compensationPaid'
            ? parseFloat(value) || 0
            : c.compensationPaid || 0;
        nextItem.unpaidBalance = req - paid;
      }
      return nextItem;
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
      remarks: '',
    };
    onUpdateRowCompensation([...compensations, newComp]);
  };

  const handleRemoveCompRow = (idx: number) => {
    onUpdateRowCompensation(compensations.filter((_, i) => i !== idx));
  };

  // Utilities Compensation handlers
  const handleUtilFieldChange = (
    idx: number,
    field: keyof UtilityCompensationItem,
    value: string
  ) => {
    const updated = utilityCompensations.map((c, i) => {
      if (i !== idx) return c;
      const nextItem: UtilityCompensationItem = {
        ...c,
        [field]:
          field === 'compensationRequired' || field === 'compensationPaid'
            ? parseFloat(value) || 0
            : value,
      };
      if (field === 'compensationRequired' || field === 'compensationPaid') {
        const req =
          field === 'compensationRequired'
            ? parseFloat(value) || 0
            : c.compensationRequired || 0;
        const paid =
          field === 'compensationPaid'
            ? parseFloat(value) || 0
            : c.compensationPaid || 0;
        nextItem.unpaidBalance = req - paid;
      }
      return nextItem;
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
      remarks: '',
    };
    onUpdateUtilityCompensation([...utilityCompensations, newUtil]);
  };

  const handleRemoveUtilRow = (idx: number) => {
    onUpdateUtilityCompensation(utilityCompensations.filter((_, i) => i !== idx));
  };

  // ROW Section Status handlers
  const handleRowStatusFieldChange = (
    idx: number,
    field: keyof RowStatusItem,
    value: string
  ) => {
    const updated = rowStatusItems.map((item, i) => {
      if (i !== idx) return item;
      const nextItem: RowStatusItem = {
        ...item,
        [field]: value,
      };

      if (field === 'status' && value === 'Fully Handover' && !item.handedOverDate) {
        nextItem.handedOverDate = toInputDateStr(new Date());
      }

      if (field === 'handedOverDate' && value) {
        const currentNorm = (item.status || '').trim();
        if (currentNorm !== 'Partially Handover' && currentNorm !== 'Partially Cleared') {
          nextItem.status = 'Fully Handover';
        }
      }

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
            return km + m / 1000;
          }
          return parseFloat(clean);
        };

        const fromVal = parseKm(fromStr);
        const toVal = parseKm(toStr);
        if (fromVal !== null && toVal !== null && !isNaN(fromVal) && !isNaN(toVal)) {
          nextItem.length = `${Math.abs(toVal - fromVal).toFixed(2)} Km`;
        }
      }

      return nextItem;
    });
    onUpdateRowStatus(updated);
  };

  const handleAddRowStatus = (targetRoad?: 'main' | 'spur') => {
    const roadType: 'main' | 'spur' =
      targetRoad || (hasSpurRoad && effectiveRoadFilter === 'spur' ? 'spur' : 'main');
    const sameRoadItems = rowStatusItems.filter(
      (item) => getRowSectionRoadType(item) === roadType
    );

    let lastFrom = 'Km 0+000';
    let lastTo = 'Km 01+000';
    if (sameRoadItems.length > 0) {
      const lastItem = sameRoadItems[sameRoadItems.length - 1];
      lastFrom = lastItem.to;

      const parseKm = (s: string) => {
        const clean = s.toLowerCase().replace(/km/g, '').replace(/\s/g, '');
        if (clean.includes('+')) {
          const parts = clean.split('+');
          const km = parseInt(parts[0], 10) || 0;
          const m = parseInt(parts[1], 10) || 0;
          return km * 1000 + m;
        }
        return (parseFloat(clean) || 0) * 1000;
      };

      const meters = parseKm(lastItem.to);
      const nextMeters = meters + 1000;
      const kmPart = Math.floor(nextMeters / 1000);
      const mPart = nextMeters % 1000;
      lastTo = `Km ${String(kmPart).padStart(2, '0')}+${String(mPart).padStart(3, '0')}`;
    }

    const newRowStatus: RowStatusItem = {
      id: `row_status_${Date.now()}`,
      roadType,
      sectionType: 'rural',
      from: lastFrom,
      to: lastTo,
      length: '1.00 Km',
      contractorRequestDate: toInputDateStr(new Date()),
      status: 'Not Handover',
      remark: '',
    };
    onUpdateRowStatus([...rowStatusItems, newRowStatus]);
  };

  const handleRemoveRowStatus = (idx: number) => {
    onUpdateRowStatus(rowStatusItems.filter((_, i) => i !== idx));
  };

  // Summary totals
  const totalRequired = compensations.reduce(
    (sum, c) => sum + (Number(c.compensationRequired) || 0),
    0
  );
  const totalPaid = compensations.reduce(
    (sum, c) => sum + (Number(c.compensationPaid) || 0),
    0
  );
  const totalUnpaid = compensations.reduce(
    (sum, c) => sum + (Number(c.unpaidBalance) || 0),
    0
  );
  const totalPaps = compensations.reduce(
    (sum, c) => sum + (Number(c.affectedPaps) || 0),
    0
  );
  const rowPaymentRate = totalRequired > 0 ? (totalPaid / totalRequired) * 100 : 0;

  const totalUtilRequired = utilityCompensations.reduce(
    (sum, u) => sum + (Number(u.compensationRequired) || 0),
    0
  );
  const totalUtilPaid = utilityCompensations.reduce(
    (sum, u) => sum + (Number(u.compensationPaid) || 0),
    0
  );
  const totalUtilUnpaid = utilityCompensations.reduce(
    (sum, u) => sum + (Number(u.unpaidBalance) || 0),
    0
  );
  const utilPaymentRate = totalUtilRequired > 0 ? (totalUtilPaid / totalUtilRequired) * 100 : 0;

  // Linked ROW Evaluation KPIs
  const rowEval = useMemo(
    () =>
      getEffectiveRowEvaluation({
        rowStatus: rowStatusItems,
        rowMetrics: metrics,
        lengthKm: project.lengthKm,
        hasSpurRoad: project.hasSpurRoad,
        spurRoadLengthKm: project.spurRoadLengthKm,
      }),
    [rowStatusItems, metrics, project.lengthKm, project.hasSpurRoad, project.spurRoadLengthKm]
  );

  // Rural (4-month) / Town (6-month) Priority Evaluation per Section
  const evaluateRowSectionPriority = (item: RowStatusItem) => {
    const normalizedStatus = sharedNormalizeRowSectionStatus(item.status);
    const isHandedOver = normalizedStatus === 'Fully Handover';
    const sectionType: 'rural' | 'town' = item.sectionType === 'town' ? 'town' : 'rural';
    const limitMonths = sectionType === 'town' ? 6 : 4;

    const reqDate = parseLocalDate(item.contractorRequestDate);
    const handedDate = parseLocalDate(item.handedOverDate);
    const handedOverBeforeRequest = Boolean(
      reqDate && handedDate && handedDate.getTime() < reqDate.getTime()
    );

    if (!reqDate) {
      return {
        normalizedStatus,
        isHandedOver,
        sectionType,
        limitMonths,
        hasRequestDate: false,
        hasHandedOverDate: Boolean(handedDate),
        handedOverBeforeRequest: false,
        handoverDurationDays: null as number | null,
        handedOverLateDays: null as number | null,
        deadlineLabel: '—',
        daysRemaining: null as number | null,
        alertLevel: isHandedOver ? ('handed_over' as const) : ('no_date' as const),
      };
    }

    const targetMonth = reqDate.getMonth() + limitMonths;
    const deadlineDate = new Date(reqDate.getFullYear(), targetMonth, 1);
    const daysInTargetMonth = new Date(
      deadlineDate.getFullYear(),
      deadlineDate.getMonth() + 1,
      0
    ).getDate();
    deadlineDate.setDate(Math.min(reqDate.getDate(), daysInTargetMonth));
    deadlineDate.setHours(0, 0, 0, 0);

    const reqStart = new Date(reqDate.getFullYear(), reqDate.getMonth(), reqDate.getDate());
    reqStart.setHours(0, 0, 0, 0);

    let handoverDurationDays: number | null = null;
    let handedOverLateDays: number | null = null;
    if (handedDate) {
      const handedDay = new Date(
        handedDate.getFullYear(),
        handedDate.getMonth(),
        handedDate.getDate()
      );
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
    } else if (daysRemaining < 0) {
      alertLevel = 'overdue';
    } else if (daysRemaining <= 30) {
      alertLevel = 'due_soon';
    }

    return {
      normalizedStatus,
      isHandedOver,
      sectionType,
      limitMonths,
      hasRequestDate: true,
      hasHandedOverDate: Boolean(handedDate),
      handedOverBeforeRequest,
      handoverDurationDays,
      handedOverLateDays,
      deadlineLabel: formatShortDateStr(deadlineDate),
      daysRemaining,
      alertLevel,
    };
  };

  const rowSectionEvaluations = useMemo(
    () =>
      rowStatusItems
        .map((item, idx) => ({
          idx,
          item,
          roadType: getRowSectionRoadType(item),
          evalInfo: evaluateRowSectionPriority(item),
        }))
        .filter((entry) => (hasSpurRoad ? true : entry.roadType === 'main')),
    [rowStatusItems, hasSpurRoad]
  );

  const overdueSections = rowSectionEvaluations.filter(
    (e) => e.evalInfo.alertLevel === 'overdue'
  );
  const overdueRuralCount = overdueSections.filter(
    (e) => e.evalInfo.sectionType === 'rural'
  ).length;
  const overdueTownCount = overdueSections.filter(
    (e) => e.evalInfo.sectionType === 'town'
  ).length;
  const dueSoonSections = rowSectionEvaluations.filter(
    (e) => e.evalInfo.alertLevel === 'due_soon'
  );
  const attentionCount = overdueSections.length + dueSoonSections.length;
  const isClearanceBelowThreshold =
    rowEval.requestedKm > 0 && rowEval.clearanceRatePct < 75;

  const displayedSectionRows = useMemo(() => {
    const byRoad =
      effectiveRoadFilter === 'all'
        ? rowSectionEvaluations
        : rowSectionEvaluations.filter((e) => e.roadType === effectiveRoadFilter);
    return attentionOnly
      ? byRoad.filter(
          (e) => e.evalInfo.alertLevel === 'overdue' || e.evalInfo.alertLevel === 'due_soon'
        )
      : byRoad;
  }, [rowSectionEvaluations, effectiveRoadFilter, attentionOnly]);

  const showRoadColumn = hasSpurRoad;
  const sectionColCount = showRoadColumn ? 12 : 11;
  const groupedDisplayedRows = useMemo(() => {
    const mainRows = displayedSectionRows.filter((r) => r.roadType === 'main');
    const spurRows = displayedSectionRows.filter((r) => r.roadType === 'spur');
    return {
      shouldGroup: hasSpurRoad && effectiveRoadFilter === 'all' && spurRows.length > 0,
      mainRows,
      spurRows,
    };
  }, [displayedSectionRows, hasSpurRoad, effectiveRoadFilter]);

  // Filter out metrics that duplicate Section Status Tracker totals when linked
  const visibleMetricRows = useMemo(
    () =>
      metrics
        .map((metric, originalIdx) => ({ metric, originalIdx }))
        .filter(({ metric }) => {
          if (!rowEval.isLinkedToSections) return true;
          return (
            metric.name !== 'ROW Request By Contractor' &&
            metric.name !== 'ROW Obstruction free Section'
          );
        }),
    [metrics, rowEval.isLinkedToSections]
  );

  // Validation warnings
  const rowValidationWarnings = useMemo(() => {
    const list: string[] = [];

    metrics.forEach((m) => {
      if ((m.value || 0) < 0) {
        list.push(`Parameter "${m.name}": value cannot be negative.`);
      }
      if (
        m.unit?.toLowerCase().includes('km') &&
        (m.value || 0) > TYPICAL_CORRIDOR_LENGTH_LIMIT_KM
      ) {
        list.push(
          `Parameter "${m.name}": ${m.value} Km exceeds ${TYPICAL_CORRIDOR_LENGTH_LIMIT_KM} Km.`
        );
      }
    });

    compensations.forEach((c) => {
      if ((c.affectedPaps || 0) < 0) {
        list.push(`ROW Compensation (${c.woreda || 'Woreda'}): PAP count cannot be negative.`);
      }
      if ((c.affectedPaps || 0) > TYPICAL_PAP_LIMIT_PER_WOREDA) {
        list.push(
          `ROW Compensation (${c.woreda || 'Woreda'}): ${c.affectedPaps} PAPs exceeds typical ${TYPICAL_PAP_LIMIT_PER_WOREDA} limit.`
        );
      }
      if ((c.compensationRequired || 0) < 0 || (c.compensationPaid || 0) < 0) {
        list.push(`ROW Compensation (${c.woreda || 'Woreda'}): budget cannot be negative.`);
      }
      if (
        (c.compensationRequired || 0) > TYPICAL_WOREDA_COMPENSATION_LIMIT_M ||
        (c.compensationPaid || 0) > TYPICAL_WOREDA_COMPENSATION_LIMIT_M
      ) {
        list.push(
          `ROW Compensation (${c.woreda || 'Woreda'}): amount exceeds ${TYPICAL_WOREDA_COMPENSATION_LIMIT_M}M Birr.`
        );
      }
      if (
        (c.compensationPaid || 0) > (c.compensationRequired || 0) &&
        (c.compensationRequired || 0) > 0
      ) {
        list.push(
          `ROW Compensation (${c.woreda || 'Woreda'}): paid exceeds required budget.`
        );
      }
    });

    utilityCompensations.forEach((u) => {
      if ((u.compensationRequired || 0) < 0 || (u.compensationPaid || 0) < 0) {
        list.push(`Utility (${u.utilityType || 'Utility'}): budget cannot be negative.`);
      }
      if (
        (u.compensationRequired || 0) > TYPICAL_WOREDA_COMPENSATION_LIMIT_M ||
        (u.compensationPaid || 0) > TYPICAL_WOREDA_COMPENSATION_LIMIT_M
      ) {
        list.push(
          `Utility (${u.utilityType || 'Utility'}): amount exceeds ${TYPICAL_WOREDA_COMPENSATION_LIMIT_M}M Birr.`
        );
      }
      if (
        (u.compensationPaid || 0) > (u.compensationRequired || 0) &&
        (u.compensationRequired || 0) > 0
      ) {
        list.push(`Utility (${u.utilityType || 'Utility'}): paid exceeds required budget.`);
      }
    });

    return list;
  }, [metrics, compensations, utilityCompensations]);

  const showSections = activeTab === 'all' || activeTab === 'sections';
  const showCompensation = activeTab === 'all' || activeTab === 'compensation';
  const showUtilities = activeTab === 'all' || activeTab === 'utilities';
  const showParameters = activeTab === 'all' || activeTab === 'parameters';

  return (
    <div className="space-y-6">
      {/* Compact Page Header & Filter Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Right-of-Way &amp; Utilities
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track section handover status, priority deadlines (4 mo Rural / 6 mo Town), PAP compensation, and utility relocation.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 self-start lg:self-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'sections', label: `ROW Sections (${activeRowStatusItems.length})` },
              { id: 'compensation', label: `Compensation (${compensations.length})` },
              { id: 'utilities', label: `Utilities (${utilityCompensations.length})` },
              { id: 'parameters', label: `Parameters (${visibleMetricRows.length})` },
            ] as { id: SectionTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Single Unboxed 4-Metric Executive Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <div
          className={`p-4 ${
            isClearanceBelowThreshold ? 'bg-rose-50/50 dark:bg-rose-950/20' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>ROW Cleared / Requested</span>
            {isClearanceBelowThreshold && (
              <span
                className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 normal-case tracking-normal font-bold"
                title="ROW cleared divided by requested is below 75%"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                &lt; 75%
              </span>
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span className="text-lg font-bold text-slate-900 dark:text-zinc-100">
              {rowEval.clearedKm.toFixed(2)} / {rowEval.requestedKm.toFixed(2)} Km
            </span>
            <span
              className={`inline-flex items-center gap-1 text-xs font-bold ${
                rowEval.clearanceRatePct >= 75
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {isClearanceBelowThreshold && (
                <AlertTriangle className="w-3 h-3 shrink-0" />
              )}
              {rowEval.clearanceRatePct.toFixed(1)}%
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {isClearanceBelowThreshold ? (
              <span className="font-semibold text-rose-600 dark:text-rose-400">
                Warning: Below 75% target
              </span>
            ) : (
              `${rowEval.pendingKm.toFixed(2)} Km pending`
            )}
            {rowEval.isLinkedToSections
              ? ` · ${rowEval.handedOverCount}/${rowEval.requestedCount} sections`
              : ''}
            {hasSpurRoad && rowEval.spur.totalSections > 0 && (
              <span className="block text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                Main: {rowEval.main.clearedKm.toFixed(2)}/{rowEval.main.requestedKm.toFixed(2)} · Spur: {rowEval.spur.clearedKm.toFixed(2)}/{rowEval.spur.requestedKm.toFixed(2)} Km
              </span>
            )}
          </div>
        </div>

        <div
          className={`p-4 ${
            overdueSections.length > 0 ? 'bg-rose-50/50 dark:bg-rose-950/20' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>Priority Window (4m / 6m)</span>
            {overdueSections.length > 0 && (
              <AlertTriangle
                className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0"
                aria-label="Overdue ROW request warning"
              />
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span
              className={`inline-flex items-center gap-1.5 text-lg font-bold ${
                overdueSections.length > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : dueSoonSections.length > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {overdueSections.length > 0 && (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              {overdueSections.length > 0
                ? `${overdueSections.length} Overdue`
                : dueSoonSections.length > 0
                  ? `${dueSoonSections.length} Due Soon`
                  : 'On Track'}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {overdueSections.length > 0 ? (
              <span className="font-medium text-rose-600 dark:text-rose-400">
                {[
                  overdueRuralCount > 0 ? `${overdueRuralCount} Rural (>4m)` : '',
                  overdueTownCount > 0 ? `${overdueTownCount} Town (>6m)` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                {dueSoonSections.length > 0 ? ` · ${dueSoonSections.length} due soon` : ''}
              </span>
            ) : dueSoonSections.length > 0 ? (
              `${dueSoonSections.length} due within 30 days`
            ) : (
              'Rural 4m · Town 6m — No overdue'
            )}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            ROW Compensation (PAPs)
          </div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span className="text-lg font-bold text-slate-900 dark:text-zinc-100">
              {formatAccounting(totalPaid)} / {formatAccounting(totalRequired)} M
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {rowPaymentRate.toFixed(0)}%
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {formatAccounting(totalUnpaid)} M unpaid · {totalPaps} PAPs
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Utilities Relocation
          </div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span className="text-lg font-bold text-slate-900 dark:text-zinc-100">
              {formatAccounting(totalUtilPaid)} / {formatAccounting(totalUtilRequired)} M
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {utilPaymentRate.toFixed(0)}%
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {formatAccounting(totalUtilUnpaid)} M unpaid · {utilityCompensations.length} items
          </div>
        </div>
      </div>

      {/* ROW Clearance (<75%) & Overdue Request (Rural >4m / Town >6m) Warnings */}
      {(isClearanceBelowThreshold || overdueSections.length > 0) && (
        <div
          role="alert"
          className="px-4 py-3 bg-rose-50 dark:bg-rose-950/35 border border-rose-300 dark:border-rose-800 rounded-xl text-rose-900 dark:text-rose-100 text-xs space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>ROW Warning Notice</span>
            </div>
            {overdueSections.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('sections');
                  setAttentionOnly(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer whitespace-nowrap shrink-0"
              >
                View Overdue ({overdueSections.length})
              </button>
            )}
          </div>
          <ul className="space-y-1 pl-6 list-disc">
            {isClearanceBelowThreshold && (
              <li>
                <span className="font-semibold">Low ROW Clearance:</span> Cleared / Requested is{' '}
                <strong className="tabular-nums">{rowEval.clearanceRatePct.toFixed(1)}%</strong>{' '}
                <span className="tabular-nums">
                  ({rowEval.clearedKm.toFixed(2)} / {rowEval.requestedKm.toFixed(2)} Km)
                </span>
                , which is below the <strong>75%</strong> minimum threshold.
              </li>
            )}
            {overdueRuralCount > 0 && (
              <li>
                <span className="font-semibold">Overdue Rural Request (&gt; 4 months):</span>{' '}
                {overdueRuralCount} rural section{overdueRuralCount === 1 ? '' : 's'} ha
                {overdueRuralCount === 1 ? 's' : 've'} been pending for more than 4 months (
                <span className="font-medium">
                  {overdueSections
                    .filter((e) => e.evalInfo.sectionType === 'rural')
                    .slice(0, 4)
                    .map(({ item, roadType }) =>
                      `${hasSpurRoad && spurSectionsCount > 0 ? `[${roadType === 'spur' ? 'Spur' : 'Main'}] ` : ''}${item.from}–${item.to}`
                    )
                    .join(', ')}
                  {overdueRuralCount > 4 ? ` +${overdueRuralCount - 4} more` : ''}
                </span>
                ).
              </li>
            )}
            {overdueTownCount > 0 && (
              <li>
                <span className="font-semibold">Overdue Town Request (&gt; 6 months):</span>{' '}
                {overdueTownCount} town section{overdueTownCount === 1 ? '' : 's'} ha
                {overdueTownCount === 1 ? 's' : 've'} been pending for more than 6 months (
                <span className="font-medium">
                  {overdueSections
                    .filter((e) => e.evalInfo.sectionType === 'town')
                    .slice(0, 4)
                    .map(({ item, roadType }) =>
                      `${hasSpurRoad && spurSectionsCount > 0 ? `[${roadType === 'spur' ? 'Spur' : 'Main'}] ` : ''}${item.from}–${item.to}`
                    )
                    .join(', ')}
                  {overdueTownCount > 4 ? ` +${overdueTownCount - 4} more` : ''}
                </span>
                ).
              </li>
            )}
          </ul>
        </div>
      )}

      {/* Validation Warnings (shown only when entries violate limits) */}
      {rowValidationWarnings.length > 0 && (
        <div className="px-4 py-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl text-amber-900 dark:text-amber-200 text-xs">
          <div className="flex items-center gap-2 font-semibold mb-1">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Check Input Values ({rowValidationWarnings.length})</span>
          </div>
          <ul className="list-disc list-inside space-y-0.5 pl-1 opacity-90">
            {rowValidationWarnings.map((warn, i) => (
              <li key={i}>{warn}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 1. ROW SECTION STATUS TRACKER (Placed above ROW Compensation & Utilities) */}
      {showSections && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                ROW Section Status Tracker
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Entering a handover date marks the section Fully Handover (switchable to Partial). Sums link automatically to ROW evaluation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Spur Road Option Toggle Switch */}
              {onToggleSpurRoad && (
                <label className="inline-flex items-center gap-2 cursor-pointer px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition shrink-0">
                  <span className="relative inline-flex items-center shrink-0">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={hasSpurRoad}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        onToggleSpurRoad(enabled);
                        if (!enabled && roadFilter === 'spur') {
                          setRoadFilter('main');
                        }
                      }}
                    />
                    <span className="w-8 h-4.5 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-600 peer-checked:after:translate-x-3.5 peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all dark:border-slate-500 peer-checked:bg-emerald-600"></span>
                  </span>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    Spur Road {hasSpurRoad ? 'On' : 'Off'}
                  </span>
                </label>
              )}

              {attentionCount > 0 && (
                <button
                  type="button"
                  onClick={() => setAttentionOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    attentionOnly
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  {attentionOnly ? `Showing Alerts (${attentionCount})` : `Alerts Only (${attentionCount})`}
                </button>
              )}

              <button
                type="button"
                onClick={() => handleAddRowStatus()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {hasSpurRoad && effectiveRoadFilter === 'spur'
                  ? 'Add Spur Section'
                  : hasSpurRoad && effectiveRoadFilter === 'main'
                    ? 'Add Main Section'
                    : 'Add Section'}
              </button>
            </div>
          </div>

          {/* Main Road / Spur Road Separation Bar (when Spur Road is switched ON) */}
          {hasSpurRoad && (
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setRoadFilter('all')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                    effectiveRoadFilter === 'all'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-zinc-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  All Roads ({activeRowStatusItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRoadFilter('main')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                    effectiveRoadFilter === 'main'
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Main Road ({mainSectionsCount}){mainTargetKm > 0 ? ` · ${mainTargetKm.toFixed(2)} Km` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setRoadFilter('spur')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                    effectiveRoadFilter === 'spur'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Spur Road ({spurSectionsCount}){spurTargetKm > 0 ? ` · ${spurTargetKm.toFixed(2)} Km` : ''}
                </button>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span>
                  Main: <strong className="text-slate-700 dark:text-slate-200">{rowEval.main.clearedKm.toFixed(2)} / {rowEval.main.requestedKm.toFixed(2)} Km</strong>
                </span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span>
                  Spur: <strong className="text-emerald-700 dark:text-emerald-400">{rowEval.spur.clearedKm.toFixed(2)} / {rowEval.spur.requestedKm.toFixed(2)} Km</strong>
                </span>
              </div>
            </div>
          )}

          {/* Single Concise Alert Strip (replaces duplicate header badges + multi-card alert banner) */}
          {attentionCount > 0 && (
            <div
              className={`px-4 py-2 border-b text-xs flex flex-wrap items-center justify-between gap-2 ${
                overdueSections.length > 0
                  ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
                  : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {overdueSections.length > 0 &&
                    `${overdueSections.length} section${overdueSections.length === 1 ? '' : 's'} overdue (${[
                      overdueRuralCount > 0 ? `${overdueRuralCount} Rural >4m` : '',
                      overdueTownCount > 0 ? `${overdueTownCount} Town >6m` : '',
                    ]
                      .filter(Boolean)
                      .join(', ')})`}
                  {overdueSections.length > 0 && dueSoonSections.length > 0 && ' · '}
                  {dueSoonSections.length > 0 &&
                    `${dueSoonSections.length} due within 30 days`}
                  {': '}
                  <span className="font-semibold">
                    {[...overdueSections, ...dueSoonSections]
                      .slice(0, 3)
                      .map(({ item, roadType, evalInfo }) =>
                        `${hasSpurRoad && spurSectionsCount > 0 ? `[${roadType === 'spur' ? 'Spur' : 'Main'}] ` : ''}${item.from}–${item.to} [${evalInfo.sectionType === 'town' ? 'Town 6m' : 'Rural 4m'}]`
                      )
                      .join(', ')}
                    {attentionCount > 3 ? ` (+${attentionCount - 3} more)` : ''}
                  </span>
                </span>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  {showRoadColumn && <th className="py-2.5 px-2 w-24">Road</th>}
                  <th className="py-2.5 px-3 w-32">From</th>
                  <th className="py-2.5 px-3 w-32">To</th>
                  <th className="py-2.5 px-3 w-24 text-center">Length</th>
                  <th className="py-2.5 px-2 w-28">Area</th>
                  <th className="py-2.5 px-3 w-36">Requested Date</th>
                  <th className="py-2.5 px-3 w-44">Handed Over Date</th>
                  <th className="py-2.5 px-3 w-44">Deadline (4m/6m)</th>
                  <th className="py-2.5 px-3 w-44">Status</th>
                  <th className="py-2.5 px-3 min-w-[160px]">Remark</th>
                  <th className="py-2.5 px-3 w-10 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {displayedSectionRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={sectionColCount}
                      className="py-8 px-4 text-center text-slate-400 dark:text-slate-500 space-y-2"
                    >
                      <div>
                        {attentionOnly
                          ? 'No overdue or due-soon sections match the alert filter.'
                          : effectiveRoadFilter === 'spur'
                            ? 'No Spur Road sections logged yet.'
                            : 'No ROW sections logged yet. Click "Add Section" to begin.'}
                      </div>
                      {!attentionOnly && effectiveRoadFilter === 'spur' && (
                        <button
                          type="button"
                          onClick={() => handleAddRowStatus('spur')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Spur Section
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  (groupedDisplayedRows.shouldGroup
                    ? [
                        { key: 'main', label: 'Main Road', rows: groupedDisplayedRows.mainRows, breakdown: rowEval.main, tone: 'blue' as const },
                        { key: 'spur', label: 'Spur Road', rows: groupedDisplayedRows.spurRows, breakdown: rowEval.spur, tone: 'emerald' as const },
                      ]
                    : [{ key: 'flat', label: '', rows: displayedSectionRows, breakdown: null, tone: 'blue' as const }]
                  ).flatMap((group) => {
                    const headerRow = groupedDisplayedRows.shouldGroup
                      ? [
                          <tr
                            key={`group-hdr-${group.key}`}
                            className={
                              group.tone === 'emerald'
                                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-y border-emerald-200 dark:border-emerald-900/60'
                                : 'bg-blue-50/70 dark:bg-blue-950/25 border-y border-blue-200 dark:border-blue-900/60'
                            }
                          >
                            <td colSpan={sectionColCount} className="py-1.5 px-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span
                                  className={`font-bold ${
                                    group.tone === 'emerald'
                                      ? 'text-emerald-800 dark:text-emerald-300'
                                      : 'text-blue-800 dark:text-blue-300'
                                  }`}
                                >
                                  {group.label} ({group.rows.length} {group.rows.length === 1 ? 'section' : 'sections'})
                                </span>
                                <div className="flex items-center gap-3">
                                  {group.breakdown && (
                                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                                      Handed over: {group.breakdown.clearedKm.toFixed(2)} / {group.breakdown.requestedKm.toFixed(2)} Km ({group.breakdown.clearanceRatePct.toFixed(1)}%)
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleAddRowStatus(group.key === 'spur' ? 'spur' : 'main')}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                                      group.tone === 'emerald'
                                        ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40'
                                        : 'text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40'
                                    }`}
                                  >
                                    <Plus className="w-3 h-3" />
                                    Add {group.tone === 'emerald' ? 'Spur' : 'Main'}
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>,
                        ]
                      : [];

                    const dataRows = group.rows.map(({ idx, item, roadType, evalInfo }, localIdx) => {
                    const rowTint =
                      evalInfo.alertLevel === 'overdue'
                        ? 'bg-rose-50/40 dark:bg-rose-950/15'
                        : evalInfo.alertLevel === 'due_soon'
                          ? 'bg-amber-50/30 dark:bg-amber-950/10'
                          : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30';

                    return (
                      <tr key={item.id || idx} className={rowTint}>
                        <td className="py-2 px-3 text-center font-mono text-slate-400">
                          {localIdx + 1}
                        </td>

                        {showRoadColumn && (
                          <td className="py-2 px-2">
                            <select
                              value={roadType}
                              onChange={(e) =>
                                handleRowStatusFieldChange(
                                  idx,
                                  'roadType',
                                  e.target.value as 'main' | 'spur'
                                )
                              }
                              aria-label="Road type"
                              className={`w-full rounded-md border px-1.5 py-1 text-xs font-semibold outline-none cursor-pointer ${
                                roadType === 'spur'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <option value="main">Main</option>
                              <option value="spur">Spur</option>
                            </select>
                          </td>
                        )}

                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={item.from}
                            onChange={(e) =>
                              handleRowStatusFieldChange(idx, 'from', e.target.value)
                            }
                            placeholder="Km 0+000"
                            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500"
                          />
                        </td>

                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={item.to}
                            onChange={(e) =>
                              handleRowStatusFieldChange(idx, 'to', e.target.value)
                            }
                            placeholder="Km 01+000"
                            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500"
                          />
                        </td>

                        <td className="py-2 px-2 text-center">
                          <input
                            type="text"
                            value={item.length}
                            onChange={(e) =>
                              handleRowStatusFieldChange(idx, 'length', e.target.value)
                            }
                            placeholder="1.00 Km"
                            className="w-24 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-center font-mono font-semibold tabular-nums focus:outline-none focus:border-indigo-500"
                          />
                        </td>

                        <td className="py-2 px-2">
                          <select
                            value={evalInfo.sectionType}
                            onChange={(e) =>
                              handleRowStatusFieldChange(
                                idx,
                                'sectionType',
                                e.target.value as 'rural' | 'town'
                              )
                            }
                            aria-label="Section area type"
                            title="Rural sections have a 4-month limit; Town sections have a 6-month limit"
                            className={`w-full rounded-md border px-1.5 py-1 text-xs font-semibold outline-none cursor-pointer ${
                              evalInfo.sectionType === 'town'
                                ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-300'
                                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <option value="rural">Rural (4m)</option>
                            <option value="town">Town (6m)</option>
                          </select>
                        </td>

                        <td className="py-2 px-2">
                          <input
                            type="date"
                            value={
                              item.contractorRequestDate
                                ? toInputDateStr(item.contractorRequestDate)
                                : ''
                            }
                            onChange={(e) =>
                              handleRowStatusFieldChange(
                                idx,
                                'contractorRequestDate',
                                e.target.value
                              )
                            }
                            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-mono focus:outline-none focus:border-indigo-500"
                          />
                        </td>

                        <td className="py-2 px-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="date"
                              value={
                                item.handedOverDate
                                  ? toInputDateStr(item.handedOverDate)
                                  : ''
                              }
                              onChange={(e) =>
                                handleRowStatusFieldChange(
                                  idx,
                                  'handedOverDate',
                                  e.target.value
                                )
                              }
                              title="Date handed over after obstruction removed"
                              className={`w-full bg-slate-50 dark:bg-slate-950 border rounded-md px-2 py-1 text-xs font-mono focus:outline-none ${
                                evalInfo.handedOverBeforeRequest
                                  ? 'border-rose-400 text-rose-600 dark:text-rose-400'
                                  : 'border-slate-200 dark:border-slate-700 focus:border-indigo-500'
                              }`}
                            />
                            {!evalInfo.handedOverBeforeRequest && evalInfo.hasHandedOverDate && (
                              <div className="inline-flex shrink-0 rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRowStatusFieldChange(idx, 'status', 'Fully Handover')
                                  }
                                  className={`px-1.5 py-1 text-[10px] font-semibold transition cursor-pointer ${
                                    evalInfo.normalizedStatus === 'Fully Handover'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-50'
                                  }`}
                                  title="Mark as Fully Handed Over"
                                >
                                  Full
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRowStatusFieldChange(
                                      idx,
                                      'status',
                                      'Partially Handover'
                                    )
                                  }
                                  className={`px-1.5 py-1 text-[10px] font-semibold transition cursor-pointer ${
                                    evalInfo.normalizedStatus === 'Partially Handover'
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-50'
                                  }`}
                                  title="Mark as Partially Handed Over"
                                >
                                  Part
                                </button>
                              </div>
                            )}
                          </div>
                          {evalInfo.handedOverBeforeRequest && (
                            <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 font-medium">
                              Earlier than request date
                            </div>
                          )}
                        </td>

                        {/* Concise Single-Line Priority Column (no duplicate status/dates) */}
                        <td className="py-2 px-3 tabular-nums">
                          {evalInfo.alertLevel === 'handed_over' && (
                            <div
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                                evalInfo.handedOverLateDays !== null &&
                                evalInfo.handedOverLateDays > 0
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {evalInfo.handedOverLateDays !== null &&
                                evalInfo.handedOverLateDays > 0
                                  ? `${evalInfo.handedOverLateDays}d late`
                                  : evalInfo.handoverDurationDays !== null &&
                                      evalInfo.handoverDurationDays >= 0
                                    ? `Cleared in ${evalInfo.handoverDurationDays}d`
                                    : 'On time'}
                              </span>
                            </div>
                          )}

                          {evalInfo.alertLevel === 'overdue' && (
                            <div className="text-rose-600 dark:text-rose-400">
                              <div className="inline-flex items-center gap-1 font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {Math.abs(evalInfo.daysRemaining || 0)}d overdue
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                Limit: {evalInfo.deadlineLabel} ({evalInfo.limitMonths}m {evalInfo.sectionType === 'town' ? 'Town' : 'Rural'})
                              </div>
                            </div>
                          )}

                          {evalInfo.alertLevel === 'due_soon' && (
                            <div className="text-amber-700 dark:text-amber-400">
                              <div className="inline-flex items-center gap-1 font-semibold">
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {evalInfo.daysRemaining === 0
                                    ? 'Due today'
                                    : `${evalInfo.daysRemaining}d left`}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                Limit: {evalInfo.deadlineLabel} ({evalInfo.limitMonths}m {evalInfo.sectionType === 'town' ? 'Town' : 'Rural'})
                              </div>
                            </div>
                          )}

                          {evalInfo.alertLevel === 'active' && (
                            <div>
                              <div className="text-slate-700 dark:text-slate-300 font-medium">
                                {evalInfo.daysRemaining}d remaining
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono">
                                Limit: {evalInfo.deadlineLabel} ({evalInfo.limitMonths}m {evalInfo.sectionType === 'town' ? 'Town' : 'Rural'})
                              </div>
                            </div>
                          )}

                          {evalInfo.alertLevel === 'no_date' && (
                            <span className="text-slate-400">Set request date</span>
                          )}
                        </td>

                        <td className="py-2 px-2">
                          <select
                            value={evalInfo.normalizedStatus}
                            onChange={(e) =>
                              handleRowStatusFieldChange(idx, 'status', e.target.value)
                            }
                            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500"
                          >
                            <option value="Fully Handover">Fully Handover</option>
                            <option value="Partially Handover">Partially Handover</option>
                            <option value="Not Handover">Not Handover</option>
                            <option value="Under Dispute">Under Dispute</option>
                            <option value="Compensation Pending">Compensation Pending</option>
                          </select>
                        </td>

                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={item.remark}
                            onChange={(e) =>
                              handleRowStatusFieldChange(idx, 'remark', e.target.value)
                            }
                            placeholder="Notes or obstructions"
                            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs focus:outline-none focus:border-indigo-500"
                          />
                        </td>

                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveRowStatus(idx)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                            title="Delete section"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                    });

                    return [...headerRow, ...dataRows];
                  })
                )}
              </tbody>
              {activeRowStatusItems.length > 0 && (
                <tfoot>
                  {hasSpurRoad && effectiveRoadFilter === 'all' && rowEval.spur.totalSections > 0 && (
                    <>
                      <tr className="bg-blue-50/40 dark:bg-blue-950/15 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        <td colSpan={showRoadColumn ? 4 : 3} className="py-2 px-3 font-semibold text-blue-800 dark:text-blue-300">
                          Main Road Subtotal ({rowEval.main.requestedCount} requested · {rowEval.main.handedOverCount} handed over)
                        </td>
                        <td className="py-2 px-3 text-center font-mono font-semibold">
                          {rowEval.main.requestedKm.toFixed(2)} Km
                        </td>
                        <td colSpan={7} className="py-2 px-3 text-right">
                          Handed over: <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{rowEval.main.clearedKm.toFixed(2)} Km</span> ({rowEval.main.clearanceRatePct.toFixed(1)}%)
                        </td>
                      </tr>
                      <tr className="bg-emerald-50/40 dark:bg-emerald-950/15 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        <td colSpan={showRoadColumn ? 4 : 3} className="py-2 px-3 font-semibold text-emerald-800 dark:text-emerald-300">
                          Spur Road Subtotal ({rowEval.spur.requestedCount} requested · {rowEval.spur.handedOverCount} handed over)
                        </td>
                        <td className="py-2 px-3 text-center font-mono font-semibold">
                          {rowEval.spur.requestedKm.toFixed(2)} Km
                        </td>
                        <td colSpan={7} className="py-2 px-3 text-right">
                          Handed over: <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{rowEval.spur.clearedKm.toFixed(2)} Km</span> ({rowEval.spur.clearanceRatePct.toFixed(1)}%)
                        </td>
                      </tr>
                    </>
                  )}
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 font-semibold text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                    <td colSpan={showRoadColumn ? 4 : 3} className="py-2.5 px-3">
                      {effectiveRoadFilter === 'main'
                        ? `Main Road Totals (${rowEval.main.requestedCount} requested · ${rowEval.main.handedOverCount} fully handed over)`
                        : effectiveRoadFilter === 'spur'
                          ? `Spur Road Totals (${rowEval.spur.requestedCount} requested · ${rowEval.spur.handedOverCount} fully handed over)`
                          : `Linked Combined Totals (${rowEval.requestedCount} requested · ${rowEval.handedOverCount} fully handed over)`}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono">
                      {(effectiveRoadFilter === 'main'
                        ? rowEval.main.requestedKm
                        : effectiveRoadFilter === 'spur'
                          ? rowEval.spur.requestedKm
                          : rowEval.requestedKm
                      ).toFixed(2)}{' '}
                      Km
                    </td>
                    <td colSpan={7} className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400">
                      Handed over:{' '}
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">
                        {(effectiveRoadFilter === 'main'
                          ? rowEval.main.clearedKm
                          : effectiveRoadFilter === 'spur'
                            ? rowEval.spur.clearedKm
                            : rowEval.clearedKm
                        ).toFixed(2)}{' '}
                        Km
                      </span>{' '}
                      (
                      {(effectiveRoadFilter === 'main'
                        ? rowEval.main.clearanceRatePct
                        : effectiveRoadFilter === 'spur'
                          ? rowEval.spur.clearanceRatePct
                          : rowEval.clearanceRatePct
                      ).toFixed(1)}
                      %)
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* 2. ROW COMPENSATION PAYMENT & PAP TRACKER */}
      {showCompensation && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                ROW Compensation Payment &amp; PAPs
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Affected persons, required vs. paid amounts, and unpaid balances by Woreda.
              </p>
            </div>

            <button
              type="button"
              onClick={handleAddCompRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Woreda
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3 w-48">Woreda / Location</th>
                  <th className="py-2.5 px-3 w-28 text-center">Affected PAPs</th>
                  <th className="py-2.5 px-3 w-32 text-center">Required (M Birr)</th>
                  <th className="py-2.5 px-3 w-32 text-center">Paid (M Birr)</th>
                  <th className="py-2.5 px-3 w-32 text-right">Unpaid (M Birr)</th>
                  <th className="py-2.5 px-3 w-36">Status</th>
                  <th className="py-2.5 px-3 min-w-[160px]">Remarks</th>
                  <th className="py-2.5 px-3 w-10 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {compensations.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="py-8 px-4 text-center text-slate-400 dark:text-slate-500"
                    >
                      No ROW compensation records logged. Click "Add Woreda" to add one.
                    </td>
                  </tr>
                ) : (
                  compensations.map((c, idx) => (
                    <tr
                      key={c.id || idx}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                    >
                      <td className="py-2 px-3 text-center font-mono text-slate-400">
                        {idx + 1}
                      </td>

                      <td className="py-2 px-2">
                        <div className="relative flex items-center">
                          <MapPin className="w-3.5 h-3.5 absolute left-2 text-slate-400 pointer-events-none" />
                          <input
                            type="text"
                            value={c.woreda}
                            onChange={(e) =>
                              handleCompFieldChange(idx, 'woreda', e.target.value)
                            }
                            placeholder="Woreda name"
                            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md pl-7 pr-2 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      </td>

                      <td className="py-2 px-2 text-center">
                        <input
                          type="number"
                          value={c.affectedPaps}
                          onChange={(e) =>
                            handleCompFieldChange(idx, 'affectedPaps', e.target.value)
                          }
                          className={`w-24 bg-slate-50 dark:bg-slate-950 border rounded-md px-2 py-1 text-center font-mono font-semibold tabular-nums focus:outline-none ${
                            c.affectedPaps < 0
                              ? 'border-rose-500 text-rose-600'
                              : c.affectedPaps > TYPICAL_PAP_LIMIT_PER_WOREDA
                                ? 'border-amber-400 text-amber-700 dark:text-amber-400'
                                : 'border-slate-200 dark:border-slate-700 focus:border-indigo-500'
                          }`}
                        />
                      </td>

                      <td className="py-2 px-2 text-center">
                        <input
                          type="number"
                          step="0.01"
                          value={c.compensationRequired}
                          onChange={(e) =>
                            handleCompFieldChange(idx, 'compensationRequired', e.target.value)
                          }
                          className={`w-28 bg-slate-50 dark:bg-slate-950 border rounded-md px-2 py-1 text-center font-mono font-semibold tabular-nums focus:outline-none ${
                            c.compensationRequired < 0
                              ? 'border-rose-500 text-rose-600'
                              : c.compensationRequired > TYPICAL_WOREDA_COMPENSATION_LIMIT_M
                                ? 'border-amber-400 text-amber-700 dark:text-amber-400'
                                : 'border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 focus:border-indigo-500'
                          }`}
                        />
                      </td>

                      <td className="py-2 px-2 text-center">
                        <input
                          type="number"
                          step="0.01"
                          value={c.compensationPaid}
                          onChange={(e) =>
                            handleCompFieldChange(idx, 'compensationPaid', e.target.value)
                          }
                          className={`w-28 bg-slate-50 dark:bg-slate-950 border rounded-md px-2 py-1 text-center font-mono font-semibold tabular-nums focus:outline-none ${
                            c.compensationPaid < 0
                              ? 'border-rose-500 text-rose-600'
                              : (c.compensationPaid > c.compensationRequired &&
                                    c.compensationRequired > 0) ||
                                  c.compensationPaid > TYPICAL_WOREDA_COMPENSATION_LIMIT_M
                                ? 'border-amber-400 text-amber-700 dark:text-amber-400'
                                : 'border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 focus:border-indigo-500'
                          }`}
                        />
                      </td>

                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                        <span
                          className={
                            c.unpaidBalance > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-400'
                          }
                        >
                          {formatAccounting(c.unpaidBalance ?? 0)}
                        </span>
                      </td>

                      <td className="py-2 px-2">
                        <select
                          value={c.status}
                          onChange={(e) =>
                            handleCompFieldChange(idx, 'status', e.target.value)
                          }
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500"
                        >
                          <option value="Unpaid">Unpaid</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Partially Paid">Partially Paid</option>
                          <option value="Fully Paid">Fully Paid</option>
                        </select>
                      </td>

                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={c.remarks}
                          onChange={(e) =>
                            handleCompFieldChange(idx, 'remarks', e.target.value)
                          }
                          placeholder="Remarks"
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs focus:outline-none focus:border-indigo-500"
                        />
                      </td>

                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveCompRow(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                          title="Delete compensation record"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {compensations.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 font-semibold text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                    <td colSpan={2} className="py-2.5 px-3">
                      Total ({compensations.length} Woredas)
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono">{totalPaps}</td>
                    <td className="py-2.5 px-3 text-center font-mono">
                      {formatAccounting(totalRequired)} M
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-emerald-600 dark:text-emerald-400">
                      {formatAccounting(totalPaid)} M
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-rose-600 dark:text-rose-400">
                      {formatAccounting(totalUnpaid)} M
                    </td>
                    <td colSpan={3} className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400">
                      {rowPaymentRate.toFixed(1)}% paid
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* 3. UTILITIES RELOCATION & COMPENSATION TRACKER */}
      {showUtilities && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                Utilities Relocation &amp; Compensation
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Relocation progress and compensation payments for electric, telecom, and water utilities.
              </p>
            </div>

            <button
              type="button"
              onClick={handleAddUtilRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Utility
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3 w-48">Utility Type</th>
                  <th className="py-2.5 px-3 w-44">Owner Agency</th>
                  <th className="py-2.5 px-3 w-28 text-center">Quantity</th>
                  <th className="py-2.5 px-3 w-32 text-center">Required (M Birr)</th>
                  <th className="py-2.5 px-3 w-32 text-center">Paid (M Birr)</th>
                  <th className="py-2.5 px-3 w-32 text-right">Unpaid (M Birr)</th>
                  <th className="py-2.5 px-3 w-36">Status</th>
                  <th className="py-2.5 px-3 min-w-[160px]">Remarks</th>
                  <th className="py-2.5 px-3 w-10 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {utilityCompensations.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="py-8 px-4 text-center text-slate-400 dark:text-slate-500"
                    >
                      No utility records logged. Click "Add Utility" to add one.
                    </td>
                  </tr>
                ) : (
                  utilityCompensations.map((c, idx) => (
                    <tr
                      key={c.id || idx}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                    >
                      <td className="py-2 px-3 text-center font-mono text-slate-400">
                        {idx + 1}
                      </td>

                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={c.utilityType}
                          onChange={(e) =>
                            handleUtilFieldChange(idx, 'utilityType', e.target.value)
                          }
                          placeholder="e.g. Water Pipeline"
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500"
                        />
                      </td>

                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={c.ownerAgency}
                          onChange={(e) =>
                            handleUtilFieldChange(idx, 'ownerAgency', e.target.value)
                          }
                          placeholder="e.g. EEU / Ethio Telecom"
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs focus:outline-none focus:border-indigo-500"
                        />
                      </td>

                      <td className="py-2 px-2 text-center">
                        <input
                          type="text"
                          value={c.quantity}
                          onChange={(e) =>
                            handleUtilFieldChange(idx, 'quantity', e.target.value)
                          }
                          placeholder="e.g. 15 Poles"
                          className="w-24 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-center font-medium focus:outline-none focus:border-indigo-500"
                        />
                      </td>

                      <td className="py-2 px-2 text-center">
                        <input
                          type="number"
                          step="0.01"
                          value={c.compensationRequired}
                          onChange={(e) =>
                            handleUtilFieldChange(idx, 'compensationRequired', e.target.value)
                          }
                          className="w-28 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-center font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums focus:outline-none focus:border-indigo-500"
                        />
                      </td>

                      <td className="py-2 px-2 text-center">
                        <input
                          type="number"
                          step="0.01"
                          value={c.compensationPaid}
                          onChange={(e) =>
                            handleUtilFieldChange(idx, 'compensationPaid', e.target.value)
                          }
                          className="w-28 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-center font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums focus:outline-none focus:border-indigo-500"
                        />
                      </td>

                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                        <span
                          className={
                            c.unpaidBalance > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-400'
                          }
                        >
                          {formatAccounting(c.unpaidBalance ?? 0)}
                        </span>
                      </td>

                      <td className="py-2 px-2">
                        <select
                          value={c.status}
                          onChange={(e) =>
                            handleUtilFieldChange(idx, 'status', e.target.value)
                          }
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500"
                        >
                          <option value="Unpaid">Unpaid</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Partially Paid">Partially Paid</option>
                          <option value="Fully Paid">Fully Paid</option>
                        </select>
                      </td>

                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={c.remarks}
                          onChange={(e) =>
                            handleUtilFieldChange(idx, 'remarks', e.target.value)
                          }
                          placeholder="Remarks"
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs focus:outline-none focus:border-indigo-500"
                        />
                      </td>

                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveUtilRow(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                          title="Delete utility record"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {utilityCompensations.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 font-semibold text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                    <td colSpan={4} className="py-2.5 px-3">
                      Total ({utilityCompensations.length} utilities)
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono">
                      {formatAccounting(totalUtilRequired)} M
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-emerald-600 dark:text-emerald-400">
                      {formatAccounting(totalUtilPaid)} M
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-rose-600 dark:text-rose-400">
                      {formatAccounting(totalUtilUnpaid)} M
                    </td>
                    <td colSpan={3} className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400">
                      {utilPaymentRate.toFixed(1)}% paid
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* 4. ADDITIONAL ROW & UTILITY QUANTITIES (Auto-synced section totals hidden to prevent duplication) */}
      {showParameters && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                Other ROW &amp; Utility Counts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Supporting counts used for evaluation (material sources, pole removals, documents sent, compensation length).
              </p>
            </div>

            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Parameter
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3">Parameter Description</th>
                  <th className="py-2.5 px-3 w-36 text-center">Value</th>
                  <th className="py-2.5 px-3 w-28 text-center">Unit</th>
                  <th className="py-2.5 px-3 w-10 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {visibleMetricRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 px-4 text-center text-slate-400 dark:text-slate-500"
                    >
                      No additional parameters defined. Click "Add Parameter" to add one.
                    </td>
                  </tr>
                ) : (
                  visibleMetricRows.map(({ metric, originalIdx }, displayIdx) => (
                    <tr
                      key={`${metric.name}-${originalIdx}`}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                    >
                      <td className="py-2 px-3 text-center font-mono text-slate-400">
                        {displayIdx + 1}
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={metric.name}
                          onChange={(e) =>
                            handleFieldChange(originalIdx, 'name', e.target.value)
                          }
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500"
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input
                          type="number"
                          step="0.01"
                          value={metric.value}
                          onChange={(e) =>
                            handleFieldChange(originalIdx, 'value', e.target.value)
                          }
                          className={`w-28 bg-slate-50 dark:bg-slate-950 border rounded-md px-2 py-1 text-center font-mono font-semibold tabular-nums focus:outline-none ${
                            metric.value < 0
                              ? 'border-rose-500 text-rose-600'
                              : metric.unit?.toLowerCase().includes('km') &&
                                  metric.value > TYPICAL_CORRIDOR_LENGTH_LIMIT_KM
                                ? 'border-amber-400 text-amber-700 dark:text-amber-400'
                                : 'border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 focus:border-indigo-500'
                          }`}
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input
                          type="text"
                          value={metric.unit}
                          onChange={(e) =>
                            handleFieldChange(originalIdx, 'unit', e.target.value)
                          }
                          className="w-20 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-center font-mono text-xs focus:outline-none focus:border-indigo-500"
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateRowMetrics(metrics.filter((_, i) => i !== originalIdx))
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                          title="Remove parameter"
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
        </section>
      )}
    </div>
  );
}
