import {
  EfyAnnualLayerPlan,
  MonthlyProgress,
  ProgressPlan,
  ProgressPlanHistoryItem,
  Project,
  ProjectLifecycleStatus
} from '../types';
import {
  deduplicateAndSortMonthly,
  ensureLiveRowForActual,
  getCanonicalProgressPlanMonthKey,
  isProjectActiveLifecycle,
  isSameMonth,
  parseMonthKey,
  parseProgressPlanMonthRank,
  resolveCurrentMonthKey,
  sortProgressPlanHistoryDescending
} from './monthlySync';

export const EFY_MONTH_SHORT = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];

const GREGORIAN_MONTH_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export interface EfyPeriodSlot {
  efyYear: string;             // e.g. "2017", "2018", "2019"
  monthIndex: number;          // 0..11 (Jul=0 .. Jun=11)
  quarterIndex: 0 | 1 | 2 | 3; // 0=Q1(Jul-Sep), 1=Q2(Oct-Dec), 2=Q3(Jan-Mar), 3=Q4(Apr-Jun)
  quarterMonthIndices: [number, number, number];
  gregorianYear: number;       // e.g. 2024
  gregorianMonthIndex: number; // 0..11 (Jan=0 .. Dec=11)
  gregorianMonthLabel: string; // e.g. "Sep-24"
  quarterRangeLabel: string;   // e.g. "October 2026-November 2026" (up to current month)
  efyRangeLabel: string;       // e.g. "Jul-26 to Nov-26" (Jul up to current month)
}

export interface LinkedEfySeriesValues {
  month: number | null;
  quarter: number | null;
  efy: number | null;
  todate: number | null;
}

export interface LinkedEfyMetricsResult {
  slot: EfyPeriodSlot;
  hasYearPlan: boolean;
  hasContractorData: boolean;
  hasEraData: boolean;
  hasActualData: boolean;
  contractor: LinkedEfySeriesValues;
  era: LinkedEfySeriesValues;
  actual: LinkedEfySeriesValues;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function createEmpty12(): Array<number | null> {
  return Array.from({ length: 12 }, () => null);
}

export function normalize12(arr?: Array<number | null>): Array<number | null> {
  const out = createEmpty12();
  if (!Array.isArray(arr)) return out;
  for (let i = 0; i < 12; i++) {
    const v = arr[i];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[i] = v;
    } else {
      out[i] = null;
    }
  }
  return out;
}

export function normalizeEfyYearPlan(
  efyYear: string,
  raw?: Partial<EfyAnnualLayerPlan>
): EfyAnnualLayerPlan {
  return {
    efyYear,
    physicalContractorPlan: normalize12(raw?.physicalContractorPlan),
    physicalEraPlan: normalize12(raw?.physicalEraPlan),
    physicalActual: normalize12(raw?.physicalActual),
    subBasePlan: normalize12(raw?.subBasePlan),
    subBaseActual: normalize12(raw?.subBaseActual),
    baseCoursePlan: normalize12(raw?.baseCoursePlan),
    baseCourseActual: normalize12(raw?.baseCourseActual),
    asphaltPlan: normalize12(raw?.asphaltPlan),
    asphaltActual: normalize12(raw?.asphaltActual),
    updatedAt: raw?.updatedAt,
    isLocked: raw?.isLocked,
    approvedByDirectorate: raw?.approvedByDirectorate,
    approvedBy: raw?.approvedBy,
    approvedAt: raw?.approvedAt,
    lockedBy: raw?.lockedBy,
    lockedAt: raw?.lockedAt,
    unlockedBy: raw?.unlockedBy,
    unlockedAt: raw?.unlockedAt
  };
}

/**
 * Resolves a Monthly Status Report period (monthLabel, optional efyLabel)
 * to its exact Ethiopian Fiscal Year (Jul..Jun) slot and quarter indices.
 */
export function resolveEfySlot(
  monthLabel?: string | null,
  efyLabel?: string | null
): EfyPeriodSlot {
  let gregYear: number | null = null;
  let gregMonthIdx: number | null = null;

  const parsedStd = parseMonthKey(monthLabel);
  if (parsedStd) {
    gregYear = parsedStd.year;
    gregMonthIdx = parsedStd.monthIndex;
  } else {
    const rank = parseProgressPlanMonthRank(monthLabel, efyLabel);
    if (rank > 0) {
      const totalMonths = Math.floor(rank / 100) - 1;
      gregYear = Math.floor(totalMonths / 12);
      gregMonthIdx = totalMonths % 12;
    }
  }

  if (gregYear === null || gregMonthIdx === null) {
    const now = new Date();
    gregYear = now.getFullYear();
    gregMonthIdx = now.getMonth();
  }

  const efyYearNum = gregMonthIdx >= 6 ? gregYear - 7 : gregYear - 8;
  const monthIndex = gregMonthIdx >= 6 ? gregMonthIdx - 6 : gregMonthIdx + 6;
  const quarterIndex = Math.floor(monthIndex / 3) as 0 | 1 | 2 | 3;
  const qStart = quarterIndex * 3;
  const quarterMonthIndices: [number, number, number] = [qStart, qStart + 1, qStart + 2];

  const yy = String(gregYear % 100).padStart(2, '0');
  const gregorianMonthLabel = `${EFY_MONTH_SHORT[monthIndex]}-${yy}`;

  const qStartGregYear = quarterIndex < 2 ? efyYearNum + 7 : efyYearNum + 8;
  const qStartGregMonth = (qStart + 6) % 12;
  const quarterRangeLabel =
    monthIndex === qStart
      ? `${GREGORIAN_MONTH_FULL[qStartGregMonth]} ${qStartGregYear}`
      : `${GREGORIAN_MONTH_FULL[qStartGregMonth]} ${qStartGregYear}-${GREGORIAN_MONTH_FULL[gregMonthIdx]} ${gregYear}`;

  const efyStartYy = String((efyYearNum + 7) % 100).padStart(2, '0');
  const efyRangeLabel =
    monthIndex === 0
      ? `Jul-${efyStartYy}`
      : `Jul-${efyStartYy} to ${gregorianMonthLabel}`;

  return {
    efyYear: String(efyYearNum),
    monthIndex,
    quarterIndex,
    quarterMonthIndices,
    gregorianYear: gregYear,
    gregorianMonthIndex: gregMonthIdx,
    gregorianMonthLabel,
    quarterRangeLabel,
    efyRangeLabel
  };
}

export function clampTodateToProjectLength(val: number, maxLengthKm?: number): number {
  const safe = Math.max(0, Number.isFinite(val) ? val : 0);
  if (typeof maxLengthKm === 'number' && Number.isFinite(maxLengthKm) && maxLengthKm > 0) {
    return round2(Math.min(safe, maxLengthKm));
  }
  return round2(safe);
}

function computeSeriesValuesForSlot(
  efyPlans: Record<string, EfyAnnualLayerPlan> | undefined,
  slot: EfyPeriodSlot,
  field: 'physicalContractorPlan' | 'physicalEraPlan' | 'physicalActual',
  maxLengthKm?: number
): LinkedEfySeriesValues {
  const yearPlan = efyPlans?.[slot.efyYear];
  const arr = yearPlan ? normalize12(yearPlan[field]) : createEmpty12();

  const rawMonth = arr[slot.monthIndex];
  const month = typeof rawMonth === 'number' ? round2(rawMonth) : null;

  // Quarter-to-date within the active quarter: sum only months in this quarter up to slot.monthIndex
  // e.g. for November (Q2: Oct..Dec), sum October + November only.
  let hasQuarter = false;
  let qSum = 0;
  for (const idx of slot.quarterMonthIndices) {
    if (idx > slot.monthIndex) continue;
    const v = arr[idx];
    if (typeof v === 'number') {
      hasQuarter = true;
      qSum += v;
    }
  }
  const quarter = hasQuarter ? round2(qSum) : null;

  // EFY-to-date within the active EFY: sum months from July (index 0) up to slot.monthIndex
  // e.g. for November, sum July through November only.
  let hasEfy = false;
  let efySum = 0;
  for (let i = 0; i <= slot.monthIndex; i++) {
    const v = arr[i];
    if (typeof v === 'number') {
      hasEfy = true;
      efySum += v;
    }
  }
  const efy = hasEfy ? round2(efySum) : null;

  // Cumulative up to and including (slot.efyYear, slot.monthIndex) across all recorded EFY years
  const targetYearNum = Number(slot.efyYear);
  let hasTodate = false;
  let todateSum = 0;
  if (efyPlans) {
    const sortedYears = Object.keys(efyPlans)
      .filter(k => /^\d{4}$/.test(k))
      .sort((a, b) => Number(a) - Number(b));
    for (const yrKey of sortedYears) {
      const yrNum = Number(yrKey);
      if (yrNum > targetYearNum) continue;
      const yrArr = normalize12(efyPlans[yrKey]?.[field]);
      const limit = yrNum === targetYearNum ? slot.monthIndex : 11;
      for (let i = 0; i <= limit; i++) {
        const v = yrArr[i];
        if (typeof v === 'number') {
          hasTodate = true;
          todateSum += v;
        }
      }
    }
  }
  const todate = hasTodate ? clampTodateToProjectLength(todateSum, maxLengthKm) : null;

  return { month, quarter, efy, todate };
}

/**
 * Computes Contractor Program Schedule & ERA Approved Milestone Plan metrics
 * from project.efyPlans for the given Monthly Status Report period.
 */
export function computeLinkedEfyMetrics(
  efyPlans: Record<string, EfyAnnualLayerPlan> | undefined,
  monthLabel?: string | null,
  efyLabel?: string | null,
  maxLengthKm?: number
): LinkedEfyMetricsResult {
  const slot = resolveEfySlot(monthLabel, efyLabel);
  const yearPlan = efyPlans?.[slot.efyYear];
  const contractor = computeSeriesValuesForSlot(efyPlans, slot, 'physicalContractorPlan', maxLengthKm);
  const era = computeSeriesValuesForSlot(efyPlans, slot, 'physicalEraPlan', maxLengthKm);
  const actual = computeSeriesValuesForSlot(efyPlans, slot, 'physicalActual', maxLengthKm);

  return {
    slot,
    hasYearPlan: Boolean(yearPlan),
    hasContractorData: contractor.month !== null || contractor.quarter !== null || contractor.efy !== null,
    hasEraData: era.month !== null || era.quarter !== null || era.efy !== null,
    hasActualData: actual.month !== null || actual.quarter !== null || actual.efy !== null,
    contractor,
    era,
    actual
  };
}

export interface PreviousMonthTodateResult {
  prevItem: ProgressPlanHistoryItem | null;
  contractor: number | null;
  era: number | null;
  actual: number | null;
}

function getSlotMonthOrdinal(slot: EfyPeriodSlot): number {
  return slot.gregorianYear * 12 + slot.gregorianMonthIndex + 1;
}

function sumEfyPlansBetweenOrdinals(
  efyPlans: Record<string, EfyAnnualLayerPlan> | undefined,
  field: 'physicalContractorPlan' | 'physicalEraPlan' | 'physicalActual',
  exclusiveLowerOrdinal: number | null,
  exclusiveUpperOrdinal: number
): { hasData: boolean; sum: number } {
  if (!efyPlans) return { hasData: false, sum: 0 };
  let hasData = false;
  let sum = 0;

  const sortedYears = Object.keys(efyPlans)
    .filter(k => /^\d{4}$/.test(k))
    .sort((a, b) => Number(a) - Number(b));

  for (const yrKey of sortedYears) {
    const yrNum = Number(yrKey);
    const yrArr = normalize12(efyPlans[yrKey]?.[field]);
    for (let idx = 0; idx < 12; idx++) {
      const gregYear = idx < 6 ? yrNum + 7 : yrNum + 8;
      const gregMonthIdx = (idx + 6) % 12;
      const ord = gregYear * 12 + gregMonthIdx + 1;
      if (exclusiveLowerOrdinal !== null && ord <= exclusiveLowerOrdinal) continue;
      if (ord >= exclusiveUpperOrdinal) continue;
      const v = yrArr[idx];
      if (typeof v === 'number') {
        hasData = true;
        sum += v;
      }
    }
  }

  return { hasData, sum };
}

/**
 * Resolves the previous month's Cumulative To Date values (contractor, era, actual)
 * strictly preceding (targetMonthLabel, targetEfyLabel), clamped <= maxLengthKm.
 * Prefers the latest preceding snapshot in progressPlanHistory (e.g. Nov 2026 when target is Dec 2026),
 * and when auto-syncing with efyPlans, adds any intermediate recorded EFY months strictly between
 * that snapshot and the target month.
 */
export function resolvePreviousMonthTodate(
  history: ProgressPlanHistoryItem[] | undefined,
  targetMonthLabel?: string | null,
  targetEfyLabel?: string | null,
  options?: {
    excludeId?: string;
    maxLengthKm?: number;
    efyPlans?: Record<string, EfyAnnualLayerPlan>;
  }
): PreviousMonthTodateResult {
  let targetRank = parseProgressPlanMonthRank(targetMonthLabel, targetEfyLabel);
  if (targetRank <= 0 && targetMonthLabel) {
    const slot = resolveEfySlot(targetMonthLabel, targetEfyLabel);
    targetRank = getSlotMonthOrdinal(slot) * 100;
  }
  if (targetRank <= 0) {
    return { prevItem: null, contractor: null, era: null, actual: null };
  }

  const targetOrdinal = Math.floor(targetRank / 100);
  const sortedDesc = sortProgressPlanHistoryDescending(history || []);

  let prevItem: ProgressPlanHistoryItem | null = null;
  let prevOrdinal: number | null = null;

  for (const item of sortedDesc) {
    if (!item) continue;
    if (options?.excludeId && item.id === options.excludeId) continue;
    const itemRank = parseProgressPlanMonthRank(item.monthLabel, item.efyLabel);
    if (itemRank <= 0) continue;
    const itemOrdinal = Math.floor(itemRank / 100);
    if (itemOrdinal < targetOrdinal) {
      prevItem = item;
      prevOrdinal = itemOrdinal;
      break;
    }
  }

  const maxLen = options?.maxLengthKm;

  if (prevItem) {
    const interC = sumEfyPlansBetweenOrdinals(options?.efyPlans, 'physicalContractorPlan', prevOrdinal, targetOrdinal);
    const interE = sumEfyPlansBetweenOrdinals(options?.efyPlans, 'physicalEraPlan', prevOrdinal, targetOrdinal);
    const interA = sumEfyPlansBetweenOrdinals(options?.efyPlans, 'physicalActual', prevOrdinal, targetOrdinal);

    const baseC = clampTodateToProjectLength(prevItem.contractorTodate || 0, maxLen);
    const baseE = clampTodateToProjectLength(prevItem.eraTodate || 0, maxLen);
    const baseA = clampTodateToProjectLength(prevItem.actualTodate || 0, maxLen);

    return {
      prevItem,
      contractor: clampTodateToProjectLength(baseC + interC.sum, maxLen),
      era: clampTodateToProjectLength(baseE + interE.sum, maxLen),
      actual: clampTodateToProjectLength(baseA + interA.sum, maxLen)
    };
  }

  if (options?.efyPlans) {
    const priorC = sumEfyPlansBetweenOrdinals(options.efyPlans, 'physicalContractorPlan', null, targetOrdinal);
    const priorE = sumEfyPlansBetweenOrdinals(options.efyPlans, 'physicalEraPlan', null, targetOrdinal);
    const priorA = sumEfyPlansBetweenOrdinals(options.efyPlans, 'physicalActual', null, targetOrdinal);
    return {
      prevItem: null,
      contractor: priorC.hasData ? clampTodateToProjectLength(priorC.sum, maxLen) : null,
      era: priorE.hasData ? clampTodateToProjectLength(priorE.sum, maxLen) : null,
      actual: priorA.hasData ? clampTodateToProjectLength(priorA.sum, maxLen) : null
    };
  }

  return { prevItem: null, contractor: null, era: null, actual: null };
}

/**
 * Recomputes Cumulative To Date for all unlocked history items strictly after `afterMonthRank`
 * in chronological ascending order:
 *   todate = clamp(prevMonth.todate + currentMonth.month, maxLengthKm)
 * Locked records are never modified, and still pass their locked todate forward as the baseline
 * for subsequent unlocked records.
 */
export function cascadeUnlockedHistoryTodates(
  history: ProgressPlanHistoryItem[],
  afterMonthRank: number,
  maxLengthKm?: number
): ProgressPlanHistoryItem[] {
  if (!Array.isArray(history) || history.length === 0 || afterMonthRank <= 0) {
    return sortProgressPlanHistoryDescending(history || []);
  }

  const afterOrdinal = Math.floor(afterMonthRank / 100);
  const sortedAsc = [...sortProgressPlanHistoryDescending(history)].reverse();

  for (let i = 0; i < sortedAsc.length; i++) {
    const item = sortedAsc[i];
    const itemRank = parseProgressPlanMonthRank(item.monthLabel, item.efyLabel);
    const itemOrdinal = itemRank > 0 ? Math.floor(itemRank / 100) : 0;

    if (itemOrdinal <= afterOrdinal || item.isLocked) continue;

    const prev = i > 0 ? sortedAsc[i - 1] : null;
    if (!prev) continue;

    const nextContractorTodate = clampTodateToProjectLength(
      clampTodateToProjectLength(prev.contractorTodate || 0, maxLengthKm) + (item.contractorMonth || 0),
      maxLengthKm
    );
    const nextEraTodate = clampTodateToProjectLength(
      clampTodateToProjectLength(prev.eraTodate || 0, maxLengthKm) + (item.eraMonth || 0),
      maxLengthKm
    );
    const nextActualTodate = clampTodateToProjectLength(
      clampTodateToProjectLength(prev.actualTodate || 0, maxLengthKm) + (item.actualMonth || 0),
      maxLengthKm
    );
    const nextPhysicalProgress =
      typeof maxLengthKm === 'number' && maxLengthKm > 0
        ? round2((nextActualTodate / maxLengthKm) * 100)
        : item.physicalProgress;

    sortedAsc[i] = {
      ...item,
      contractorTodate: nextContractorTodate,
      eraTodate: nextEraTodate,
      actualTodate: nextActualTodate,
      physicalProgress: nextPhysicalProgress
    };
  }

  return sortProgressPlanHistoryDescending(sortedAsc);
}

function mergeSeriesTodate(
  baseTodate: number,
  baseMonth: number,
  linkedSeries: LinkedEfySeriesValues,
  prevLinkedSeries: LinkedEfySeriesValues | undefined,
  includeTodate: boolean | undefined,
  maxLen: number | undefined,
  maxCapped: number | null,
  previousMonthTodate?: number | null
): number {
  if (typeof previousMonthTodate === 'number' && Number.isFinite(previousMonthTodate)) {
    const prevCapped = clampTodateToProjectLength(previousMonthTodate, maxLen);
    const resolvedMonth = linkedSeries.month !== null ? linkedSeries.month : (baseMonth || 0);
    return clampTodateToProjectLength(prevCapped + resolvedMonth, maxLen);
  }
  if (includeTodate && linkedSeries.todate !== null) {
    return clampTodateToProjectLength(linkedSeries.todate, maxLen);
  }
  if (linkedSeries.todate !== null) {
    if (maxCapped !== null && baseTodate >= maxCapped) {
      if (
        prevLinkedSeries &&
        prevLinkedSeries.todate !== null &&
        prevLinkedSeries.todate >= maxCapped &&
        linkedSeries.todate < prevLinkedSeries.todate
      ) {
        const delta = linkedSeries.todate - prevLinkedSeries.todate;
        return clampTodateToProjectLength(baseTodate + delta, maxLen);
      }
      return maxCapped;
    }
    if (prevLinkedSeries && prevLinkedSeries.todate !== null) {
      const delta = linkedSeries.todate - prevLinkedSeries.todate;
      return clampTodateToProjectLength(baseTodate + delta, maxLen);
    }
    if (baseTodate === 0) {
      return clampTodateToProjectLength(linkedSeries.todate, maxLen);
    }
    if (linkedSeries.month !== null) {
      const delta = linkedSeries.month - (baseMonth || 0);
      if (delta !== 0) {
        return clampTodateToProjectLength(baseTodate + delta, maxLen);
      }
    }
  }
  return baseTodate;
}

/**
 * Builds an updated ProgressPlan object merging EFY Physical Plan numbers
 * into Contractor Program Schedule, ERA Approved Milestone Plan, and Actual Road Completed.
 * Preserves existing values when EFY Plan cells are null/empty.
 * Computes Cumulative To Date as (previous month cumulative + this month), strictly <= project length.
 */
export function mergeLinkedEfyIntoProgressPlan(
  basePlan: ProgressPlan,
  linked: LinkedEfyMetricsResult,
  prevLinked?: LinkedEfyMetricsResult,
  options?: {
    includeTodate?: boolean;
    maxLengthKm?: number;
    previousMonthTodate?: {
      contractor?: number | null;
      era?: number | null;
      actual?: number | null;
    } | null;
  }
): ProgressPlan {
  const maxLen = options?.maxLengthKm;
  const maxCapped = typeof maxLen === 'number' && Number.isFinite(maxLen) && maxLen > 0 ? round2(maxLen) : null;

  const baseContractorTodate = clampTodateToProjectLength(basePlan.contractor.todate || 0, maxLen);
  const baseEraTodate = clampTodateToProjectLength(basePlan.era.todate || 0, maxLen);
  const baseActualTodate = clampTodateToProjectLength(basePlan.actual.todate || 0, maxLen);

  const nextContractor = { ...basePlan.contractor, todate: baseContractorTodate };
  const nextEra = { ...basePlan.era, todate: baseEraTodate };
  const nextActual = { ...basePlan.actual, todate: baseActualTodate };

  if (linked.contractor.month !== null) nextContractor.month = linked.contractor.month;
  if (linked.contractor.quarter !== null) nextContractor.quarter = linked.contractor.quarter;
  if (linked.contractor.efy !== null) nextContractor.efy = linked.contractor.efy;
  nextContractor.todate = mergeSeriesTodate(
    baseContractorTodate,
    basePlan.contractor.month || 0,
    linked.contractor,
    prevLinked?.contractor,
    options?.includeTodate,
    maxLen,
    maxCapped,
    options?.previousMonthTodate?.contractor
  );

  if (linked.era.month !== null) nextEra.month = linked.era.month;
  if (linked.era.quarter !== null) nextEra.quarter = linked.era.quarter;
  if (linked.era.efy !== null) nextEra.efy = linked.era.efy;
  nextEra.todate = mergeSeriesTodate(
    baseEraTodate,
    basePlan.era.month || 0,
    linked.era,
    prevLinked?.era,
    options?.includeTodate,
    maxLen,
    maxCapped,
    options?.previousMonthTodate?.era
  );

  if (linked.actual.month !== null) nextActual.month = linked.actual.month;
  if (linked.actual.quarter !== null) nextActual.quarter = linked.actual.quarter;
  if (linked.actual.efy !== null) nextActual.efy = linked.actual.efy;
  nextActual.todate = mergeSeriesTodate(
    baseActualTodate,
    basePlan.actual.month || 0,
    linked.actual,
    prevLinked?.actual,
    options?.includeTodate,
    maxLen,
    maxCapped,
    options?.previousMonthTodate?.actual
  );

  return {
    contractor: nextContractor,
    era: nextEra,
    actual: nextActual
  };
}

/**
 * Given an updated project.efyPlans map (edited on Monthly Cumulative page),
 * synchronizes project.progressPlan, physicalProgress, and matching unlocked ProgressPlanHistoryItems
 * so Progress Comparisons Monthly Status Report reflects the change immediately.
 */
export function buildProjectUpdatesFromEfyPlans(
  project: Project,
  nextEfyPlans: Record<string, EfyAnnualLayerPlan>
): Partial<Project> | null {
  const activeMonth = project.progressPlanLabels?.monthLabel || "Sep '24";
  const activeEfy = project.progressPlanLabels?.efyLabel || 'EFY 2017';
  const maxLengthKm = project.lengthKm && project.lengthKm > 0 ? project.lengthKm : 65.0;

  const prevLinked = computeLinkedEfyMetrics(project.efyPlans, activeMonth, activeEfy, maxLengthKm);
  const nextLinked = computeLinkedEfyMetrics(nextEfyPlans, activeMonth, activeEfy, maxLengthKm);

  const history = Array.isArray(project.progressPlanHistory) ? project.progressPlanHistory : [];
  const updates: Partial<Project> = {};
  let hasAnyChange = false;

  let effectiveHistory = history;
  const changedMonthlySyncPeriods: Array<{ monthLabel: string; efyLabel: string; pct: number }> = [];

  if (history.length > 0) {
    let historyChanged = false;
    const sortedAsc = [...sortProgressPlanHistoryDescending(history)].reverse();
    const changedIds = new Set<string>();

    for (let i = 0; i < sortedAsc.length; i++) {
      const item = sortedAsc[i];
      if (item.isLocked) continue;

      const itemPrev = computeLinkedEfyMetrics(project.efyPlans, item.monthLabel, item.efyLabel, maxLengthKm);
      const itemNext = computeLinkedEfyMetrics(nextEfyPlans, item.monthLabel, item.efyLabel, maxLengthKm);
      const prevInHistory = resolvePreviousMonthTodate(sortedAsc.slice(0, i), item.monthLabel, item.efyLabel, {
        excludeId: item.id,
        maxLengthKm,
        efyPlans: nextEfyPlans
      });
      const prevChanged = Boolean(prevInHistory.prevItem && changedIds.has(prevInHistory.prevItem.id));

      if (!itemNext.hasYearPlan && !prevChanged) continue;

      const baseItemPlan: ProgressPlan = {
        contractor: {
          month: item.contractorMonth,
          quarter: item.contractorQuarter || 0,
          efy: item.contractorEfy,
          todate: item.contractorTodate || 0
        },
        era: {
          month: item.eraMonth,
          quarter: item.eraQuarter || 0,
          efy: item.eraEfy,
          todate: item.eraTodate || 0
        },
        actual: {
          month: item.actualMonth,
          quarter: item.actualQuarter || 0,
          efy: item.actualEfy,
          todate: item.actualTodate || 0
        }
      };

      const mergedItemPlan = mergeLinkedEfyIntoProgressPlan(baseItemPlan, itemNext, itemPrev, {
        maxLengthKm,
        previousMonthTodate: prevInHistory
      });
      const itemDiff =
        mergedItemPlan.contractor.month !== item.contractorMonth ||
        mergedItemPlan.contractor.quarter !== (item.contractorQuarter || 0) ||
        mergedItemPlan.contractor.efy !== item.contractorEfy ||
        mergedItemPlan.contractor.todate !== (item.contractorTodate || 0) ||
        mergedItemPlan.era.month !== item.eraMonth ||
        mergedItemPlan.era.quarter !== (item.eraQuarter || 0) ||
        mergedItemPlan.era.efy !== item.eraEfy ||
        mergedItemPlan.era.todate !== (item.eraTodate || 0) ||
        mergedItemPlan.actual.month !== item.actualMonth ||
        mergedItemPlan.actual.quarter !== (item.actualQuarter || 0) ||
        mergedItemPlan.actual.efy !== item.actualEfy ||
        mergedItemPlan.actual.todate !== (item.actualTodate || 0);

      if (!itemDiff) continue;
      historyChanged = true;
      changedIds.add(item.id);
      if (
        maxLengthKm > 0 &&
        (mergedItemPlan.actual.todate !== (item.actualTodate || 0) ||
          mergedItemPlan.actual.month !== item.actualMonth ||
          mergedItemPlan.actual.todate > 0)
      ) {
        changedMonthlySyncPeriods.push({
          monthLabel: item.monthLabel,
          efyLabel: item.efyLabel,
          pct: computeProgressPlanLengthLinkPct(mergedItemPlan, maxLengthKm)
        });
      }
      const nextPhysProgress =
        mergedItemPlan.actual.todate !== (item.actualTodate || 0) && maxLengthKm > 0
          ? round2((mergedItemPlan.actual.todate / maxLengthKm) * 100)
          : item.physicalProgress;

      sortedAsc[i] = {
        ...item,
        contractorMonth: mergedItemPlan.contractor.month,
        contractorQuarter: mergedItemPlan.contractor.quarter,
        contractorEfy: mergedItemPlan.contractor.efy,
        contractorTodate: mergedItemPlan.contractor.todate,
        eraMonth: mergedItemPlan.era.month,
        eraQuarter: mergedItemPlan.era.quarter,
        eraEfy: mergedItemPlan.era.efy,
        eraTodate: mergedItemPlan.era.todate,
        actualMonth: mergedItemPlan.actual.month,
        actualQuarter: mergedItemPlan.actual.quarter,
        actualEfy: mergedItemPlan.actual.efy,
        actualTodate: mergedItemPlan.actual.todate,
        physicalProgress: nextPhysProgress
      } as ProgressPlanHistoryItem;
    }

    if (historyChanged) {
      effectiveHistory = sortProgressPlanHistoryDescending(sortedAsc);
      updates.progressPlanHistory = effectiveHistory;
      hasAnyChange = true;
    }
  }

  const activeMonthKey = getCanonicalProgressPlanMonthKey(activeMonth, activeEfy);
  const activeMatch = effectiveHistory.find(
    h =>
      (h.monthLabel && h.monthLabel.trim().toLowerCase() === activeMonth.trim().toLowerCase()) ||
      getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === activeMonthKey
  );
  const isActiveLocked = Boolean(activeMatch?.isLocked);

  if (!isActiveLocked && project.progressPlan) {
    const activePrevTodate = resolvePreviousMonthTodate(effectiveHistory, activeMonth, activeEfy, {
      excludeId: activeMatch?.id,
      maxLengthKm,
      efyPlans: nextEfyPlans
    });
    const mergedPlan = mergeLinkedEfyIntoProgressPlan(project.progressPlan, nextLinked, prevLinked, {
      maxLengthKm,
      previousMonthTodate: activePrevTodate
    });
    const changed =
      mergedPlan.contractor.month !== project.progressPlan.contractor.month ||
      mergedPlan.contractor.quarter !== project.progressPlan.contractor.quarter ||
      mergedPlan.contractor.efy !== project.progressPlan.contractor.efy ||
      mergedPlan.contractor.todate !== project.progressPlan.contractor.todate ||
      mergedPlan.era.month !== project.progressPlan.era.month ||
      mergedPlan.era.quarter !== project.progressPlan.era.quarter ||
      mergedPlan.era.efy !== project.progressPlan.era.efy ||
      mergedPlan.era.todate !== project.progressPlan.era.todate ||
      mergedPlan.actual.month !== project.progressPlan.actual.month ||
      mergedPlan.actual.quarter !== project.progressPlan.actual.quarter ||
      mergedPlan.actual.efy !== project.progressPlan.actual.efy ||
      mergedPlan.actual.todate !== project.progressPlan.actual.todate;

    if (changed) {
      updates.progressPlan = mergedPlan;
      if (mergedPlan.actual.todate !== project.progressPlan.actual.todate && maxLengthKm > 0) {
        updates.physicalProgress = round2((mergedPlan.actual.todate / maxLengthKm) * 100);
      }
      if (
        maxLengthKm > 0 &&
        (mergedPlan.actual.todate !== project.progressPlan.actual.todate ||
          mergedPlan.actual.month !== project.progressPlan.actual.month ||
          mergedPlan.actual.todate > 0)
      ) {
        changedMonthlySyncPeriods.push({
          monthLabel: activeMonth,
          efyLabel: activeEfy,
          pct: computeProgressPlanLengthLinkPct(mergedPlan, maxLengthKm)
        });
      }
      hasAnyChange = true;
    }
  }

  if (!project.isMonthlyPlansLocked && changedMonthlySyncPeriods.length > 0) {
    const currentMonthKey = resolveCurrentMonthKey(project);
    let workingMonthly = Array.isArray(project.monthly) ? [...project.monthly] : [];
    let monthlyChanged = false;
    for (const periodSync of changedMonthlySyncPeriods) {
      const synced = syncMonthlyActualFromProgressPlan(
        workingMonthly,
        periodSync.monthLabel,
        periodSync.efyLabel,
        periodSync.pct,
        { currentMonthKey, projectStatus: project.status }
      );
      if (!synced.skippedFuture && synced.monthKey) {
        workingMonthly = synced.updatedMonthly;
        monthlyChanged = true;
      }
    }
    if (monthlyChanged) {
      updates.monthly = workingMonthly;
    }
  }

  return hasAnyChange ? updates : null;
}

/**
 * Extracts all recorded Progress Comparisons Actual (Month Km) values mapped by EFY year & monthIndex (0..11)
 * from project.progressPlanHistory and the active project.progressPlan.
 */
export function buildProgressComparisonsActualMap(
  project: Project
): Record<string, Record<number, number>> {
  const result: Record<string, Record<number, number>> = {};

  const setSlotVal = (monthLabel?: string, efyLabel?: string, val?: number) => {
    if (!monthLabel || typeof val !== 'number' || !Number.isFinite(val) || val < 0) return;
    if (/baseline plan/i.test(monthLabel)) return;
    const slot = resolveEfySlot(monthLabel, efyLabel);
    if (!result[slot.efyYear]) result[slot.efyYear] = {};
    result[slot.efyYear][slot.monthIndex] = round3(val);
  };

  const history = Array.isArray(project.progressPlanHistory) ? project.progressPlanHistory : [];
  // Apply oldest-to-newest so newer / authoritative records win if anything overlapped
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];
    if (!item || item.id?.startsWith('efy_')) continue;
    setSlotVal(item.monthLabel, item.efyLabel, Number(item.actualMonth));
  }

  if (project.progressPlanLabels?.monthLabel && project.progressPlan?.actual) {
    setSlotVal(
      project.progressPlanLabels.monthLabel,
      project.progressPlanLabels.efyLabel,
      Number(project.progressPlan.actual.month)
    );
  }

  return result;
}

/**
 * Pushes Contractor Program Schedule, ERA Approved Milestone Plan, and Actual Road Completed monthly values
 * from Progress Comparisons into project.efyPlans[slot.efyYear].
 */
export function buildEfyPlansFromProgressPlan(
  existingEfyPlans: Record<string, EfyAnnualLayerPlan> | undefined,
  monthLabel: string,
  efyLabel: string,
  contractorMonthKm: number,
  eraMonthKm: number,
  actualMonthKm?: number
): { nextEfyPlans: Record<string, EfyAnnualLayerPlan>; slot: EfyPeriodSlot } {
  const slot = resolveEfySlot(monthLabel, efyLabel);
  if (existingEfyPlans?.[slot.efyYear]?.isLocked) {
    return { nextEfyPlans: existingEfyPlans, slot };
  }
  const currentYearPlan = normalizeEfyYearPlan(slot.efyYear, existingEfyPlans?.[slot.efyYear]);

  const nextContractorArr = [...currentYearPlan.physicalContractorPlan];
  const nextEraArr = [...currentYearPlan.physicalEraPlan];
  const nextActualArr = [...normalize12(currentYearPlan.physicalActual)];

  nextContractorArr[slot.monthIndex] =
    Number.isFinite(contractorMonthKm) && contractorMonthKm >= 0 ? round3(contractorMonthKm) : null;
  nextEraArr[slot.monthIndex] =
    Number.isFinite(eraMonthKm) && eraMonthKm >= 0 ? round3(eraMonthKm) : null;
  if (typeof actualMonthKm === 'number' && Number.isFinite(actualMonthKm) && actualMonthKm >= 0) {
    nextActualArr[slot.monthIndex] = round3(actualMonthKm);
  }

  const nextEfyPlans: Record<string, EfyAnnualLayerPlan> = {
    ...(existingEfyPlans || {}),
    [slot.efyYear]: {
      ...currentYearPlan,
      physicalContractorPlan: nextContractorArr,
      physicalEraPlan: nextEraArr,
      physicalActual: nextActualArr,
      updatedAt: new Date().toISOString()
    }
  };

  return { nextEfyPlans, slot };
}

export function computeActualLengthRatioPct(actualKm: number, totalLength: number): number {
  if (!Number.isFinite(totalLength) || totalLength <= 0) return 0;
  const safeActual = Number.isFinite(actualKm) ? Math.max(0, actualKm) : 0;
  return round2((safeActual / totalLength) * 100);
}

export function computeProgressPlanLengthLinkPct(
  plan: Pick<ProgressPlan, 'actual'>,
  totalLength: number
): number {
  return computeActualLengthRatioPct(plan.actual.todate, totalLength);
}

export function computeContractorRatioPct(contractorKm: number, actualKm: number): number {
  if (!Number.isFinite(contractorKm) || contractorKm <= 0) return 0;
  const safeActual = Number.isFinite(actualKm) ? Math.max(0, actualKm) : 0;
  return round2((safeActual / contractorKm) * 100);
}

export function computeProgressPlanContractorLinkPct(
  plan: Pick<ProgressPlan, 'contractor' | 'actual'>
): number {
  if (plan.contractor.todate > 0) {
    return computeContractorRatioPct(plan.contractor.todate, plan.actual.todate);
  }
  if (plan.contractor.month > 0) {
    return computeContractorRatioPct(plan.contractor.month, plan.actual.month);
  }
  return 0;
}

export function resolveMonthlyProgressTargetKey(
  monthLabel?: string | null,
  efyLabel?: string | null
): string | null {
  if (!monthLabel || typeof monthLabel !== 'string') return null;
  const trimmed = monthLabel.trim();
  if (!trimmed || /baseline plan/i.test(trimmed)) return null;
  const parsed = parseMonthKey(trimmed);
  if (parsed) return parsed.key;
  const rank = parseProgressPlanMonthRank(trimmed, efyLabel);
  if (rank > 0) {
    return resolveEfySlot(trimmed, efyLabel).gregorianMonthLabel;
  }
  return null;
}

export function isMonthKeyAfterLive(
  targetKey: string | null,
  currentMonthKey: string,
  projectStatus?: ProjectLifecycleStatus | string
): boolean {
  if (!targetKey || !isProjectActiveLifecycle(projectStatus)) return false;
  const pTarget = parseMonthKey(targetKey);
  const pLive = parseMonthKey(currentMonthKey);
  if (!pTarget || !pLive) return false;
  return pTarget.year * 12 + pTarget.monthIndex > pLive.year * 12 + pLive.monthIndex;
}

export function findMonthlyProgressRowForPeriod(
  monthlyList: MonthlyProgress[] | undefined,
  monthLabel?: string | null,
  efyLabel?: string | null
): {
  row: MonthlyProgress | null;
  index: number;
  key: string | null;
  actualPct: number | null;
} {
  const key = resolveMonthlyProgressTargetKey(monthLabel, efyLabel);
  if (!key || !Array.isArray(monthlyList) || monthlyList.length === 0) {
    return { row: null, index: -1, key, actualPct: null };
  }
  const index = monthlyList.findIndex(m => isSameMonth(m.month, key));
  if (index === -1) {
    return { row: null, index: -1, key, actualPct: null };
  }
  const row = monthlyList[index];
  const raw = row?.actual;
  const num = raw !== '' && raw !== null && raw !== undefined ? Number(raw) : NaN;
  return {
    row,
    index,
    key,
    actualPct: Number.isFinite(num) ? round2(num) : null
  };
}

export function syncMonthlyActualFromProgressPlan(
  monthlyList: MonthlyProgress[] | undefined,
  monthLabel: string,
  efyLabel: string | undefined,
  contractorPct: number,
  options?: {
    currentMonthKey?: string;
    projectStatus?: ProjectLifecycleStatus | string;
  }
): {
  updatedMonthly: MonthlyProgress[];
  appliedPct: number;
  skippedFuture: boolean;
  monthKey: string | null;
} {
  const targetKey = resolveMonthlyProgressTargetKey(monthLabel, efyLabel);
  const baseList = Array.isArray(monthlyList) ? [...monthlyList] : [];
  if (!targetKey) {
    return { updatedMonthly: baseList, appliedPct: 0, skippedFuture: false, monthKey: null };
  }

  const clampedPct = round2(Math.min(100, Math.max(0, Number.isFinite(contractorPct) ? contractorPct : 0)));
  const liveKey = options?.currentMonthKey || '';
  if (liveKey && isMonthKeyAfterLive(targetKey, liveKey, options?.projectStatus)) {
    return { updatedMonthly: baseList, appliedPct: clampedPct, skippedFuture: true, monthKey: targetKey };
  }

  const existingIdx = baseList.findIndex(m => isSameMonth(m.month, targetKey));
  if (existingIdx !== -1) {
    baseList[existingIdx] = {
      ...baseList[existingIdx],
      month: targetKey,
      actual: clampedPct
    };
  } else {
    baseList.push({
      month: targetKey,
      originalPlan: '',
      revisedPlan: '',
      actual: clampedPct
    });
  }

  const sorted = deduplicateAndSortMonthly(baseList);
  const isTargetLive = Boolean(liveKey && isSameMonth(targetKey, liveKey));
  const ensured = liveKey
    ? ensureLiveRowForActual(sorted, liveKey, isTargetLive ? clampedPct : undefined, options?.projectStatus)
    : sorted;

  const finalMatch = ensured.find(m => isSameMonth(m.month, targetKey));
  const finalVal =
    finalMatch && finalMatch.actual !== '' && finalMatch.actual !== null && finalMatch.actual !== undefined
      ? Number(finalMatch.actual)
      : clampedPct;

  return {
    updatedMonthly: ensured,
    appliedPct: Number.isFinite(finalVal) ? round2(finalVal) : clampedPct,
    skippedFuture: false,
    monthKey: targetKey
  };
}

export function buildProjectUpdatesFromMonthlyActual(
  project: Project,
  nextMonthly: MonthlyProgress[],
  editedMonthKeys?: string[]
): Partial<Project> | null {
  if (!Array.isArray(nextMonthly) || nextMonthly.length === 0) return null;

  const maxLengthKm = project.lengthKm && project.lengthKm > 0 ? project.lengthKm : 65.0;
  const targets = nextMonthly.filter(m => {
    if (!m.month) return false;
    if (m.actual === '' || m.actual === null || m.actual === undefined || isNaN(Number(m.actual))) return false;
    if (Array.isArray(editedMonthKeys) && editedMonthKeys.length > 0) {
      return editedMonthKeys.some(k => isSameMonth(k, m.month));
    }
    return true;
  });

  if (targets.length === 0) return null;

  const findTargetPctForPeriod = (monthLabel?: string, efyLabel?: string): number | null => {
    const key = resolveMonthlyProgressTargetKey(monthLabel, efyLabel);
    if (!key) return null;
    const match = targets.find(t => isSameMonth(t.month, key));
    if (!match) return null;
    const num = Number(match.actual);
    return Number.isFinite(num) ? Math.min(100, Math.max(0, num)) : null;
  };

  const updates: Partial<Project> = {};
  let hasChange = false;
  let workingHistory = Array.isArray(project.progressPlanHistory) ? [...project.progressPlanHistory] : [];
  let workingEfyPlans = project.efyPlans;
  let efyPlansChanged = false;

  if (workingHistory.length > 0 && maxLengthKm > 0) {
    const sortedAsc = [...sortProgressPlanHistoryDescending(workingHistory)].reverse();
    let historyChanged = false;

    for (let i = 0; i < sortedAsc.length; i++) {
      const item = sortedAsc[i];
      if (!item || item.isLocked) continue;
      const pct = findTargetPctForPeriod(item.monthLabel, item.efyLabel);
      if (pct === null) continue;

      const prevTodate = resolvePreviousMonthTodate(sortedAsc.slice(0, i), item.monthLabel, item.efyLabel, {
        excludeId: item.id,
        maxLengthKm,
        efyPlans: workingEfyPlans
      });

      const rawTargetTodate = clampTodateToProjectLength((maxLengthKm * pct) / 100, maxLengthKm);

      const nextActualMonth =
        prevTodate.actual !== null
          ? round2(Math.max(0, rawTargetTodate - prevTodate.actual))
          : round2(Math.max(0, rawTargetTodate));

      const nextActualTodate =
        prevTodate.actual !== null
          ? clampTodateToProjectLength(prevTodate.actual + nextActualMonth, maxLengthKm)
          : rawTargetTodate;

      const deltaMonth = nextActualMonth - (item.actualMonth || 0);
      const nextActualQuarter = round2(Math.max(0, (item.actualQuarter || 0) + deltaMonth));
      const nextActualEfy = round2(Math.max(0, (item.actualEfy || 0) + deltaMonth));
      const nextPhysProgress =
        maxLengthKm > 0 ? round2((nextActualTodate / maxLengthKm) * 100) : item.physicalProgress;

      if (
        nextActualTodate === (item.actualTodate || 0) &&
        nextActualMonth === (item.actualMonth || 0) &&
        nextActualQuarter === (item.actualQuarter || 0) &&
        nextActualEfy === (item.actualEfy || 0)
      ) {
        continue;
      }

      historyChanged = true;
      sortedAsc[i] = {
        ...item,
        actualMonth: nextActualMonth,
        actualQuarter: nextActualQuarter,
        actualEfy: nextActualEfy,
        actualTodate: nextActualTodate,
        physicalProgress: nextPhysProgress
      };

      const itemRank = parseProgressPlanMonthRank(item.monthLabel, item.efyLabel);
      if (itemRank > 0) {
        const cascaded = cascadeUnlockedHistoryTodates(sortedAsc, itemRank, maxLengthKm);
        const cascadedAsc = [...sortProgressPlanHistoryDescending(cascaded)].reverse();
        for (let j = i + 1; j < sortedAsc.length; j++) {
          const updatedFollow = cascadedAsc.find(c => c.id === sortedAsc[j].id);
          if (updatedFollow && !sortedAsc[j].isLocked) {
            sortedAsc[j] = updatedFollow;
          }
        }
      }

      if (workingEfyPlans) {
        const slot = resolveEfySlot(item.monthLabel, item.efyLabel);
        if (!workingEfyPlans[slot.efyYear]?.isLocked) {
          const yearPlan = normalizeEfyYearPlan(slot.efyYear, workingEfyPlans[slot.efyYear]);
          const nextActArr = [...normalize12(yearPlan.physicalActual)];
          const roundedActMonth = round3(nextActualMonth);
          if (nextActArr[slot.monthIndex] !== roundedActMonth) {
            nextActArr[slot.monthIndex] = roundedActMonth;
            workingEfyPlans = {
              ...workingEfyPlans,
              [slot.efyYear]: {
                ...yearPlan,
                physicalActual: nextActArr,
                updatedAt: new Date().toISOString()
              }
            };
            efyPlansChanged = true;
          }
        }
      }
    }

    if (historyChanged) {
      workingHistory = sortProgressPlanHistoryDescending(sortedAsc);
      updates.progressPlanHistory = workingHistory;
      hasChange = true;
    }
  }

  const activeMonth = project.progressPlanLabels?.monthLabel || "Sep '24";
  const activeEfy = project.progressPlanLabels?.efyLabel || 'EFY 2017';
  const activeCanonicalKey = getCanonicalProgressPlanMonthKey(activeMonth, activeEfy);
  const activeHistoryMatch = workingHistory.find(
    h =>
      (h.monthLabel && h.monthLabel.trim().toLowerCase() === activeMonth.trim().toLowerCase()) ||
      getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === activeCanonicalKey
  );

  if (!activeHistoryMatch?.isLocked && project.progressPlan && maxLengthKm > 0) {
    const activePct = findTargetPctForPeriod(activeMonth, activeEfy);
    if (activePct !== null) {
      const prevTodate = resolvePreviousMonthTodate(workingHistory, activeMonth, activeEfy, {
        excludeId: activeHistoryMatch?.id,
        maxLengthKm,
        efyPlans: workingEfyPlans
      });

      const rawTargetTodate = clampTodateToProjectLength((maxLengthKm * activePct) / 100, maxLengthKm);

      const nextActualMonth =
        prevTodate.actual !== null
          ? round2(Math.max(0, rawTargetTodate - prevTodate.actual))
          : round2(Math.max(0, rawTargetTodate));

      const nextActualTodate =
        prevTodate.actual !== null
          ? clampTodateToProjectLength(prevTodate.actual + nextActualMonth, maxLengthKm)
          : rawTargetTodate;

      const deltaMonth = nextActualMonth - (project.progressPlan.actual?.month || 0);
      const slot = resolveEfySlot(activeMonth, activeEfy);
      let nextQuarter = round2(Math.max(0, (project.progressPlan.actual?.quarter || 0) + deltaMonth));
      let nextEfy = round2(Math.max(0, (project.progressPlan.actual?.efy || 0) + deltaMonth));

      if (workingEfyPlans?.[slot.efyYear]) {
        const yearAct = normalize12(workingEfyPlans[slot.efyYear].physicalActual);
        let hasPriorQ = false;
        let priorQ = 0;
        for (const qIdx of slot.quarterMonthIndices) {
          if (qIdx < slot.monthIndex && typeof yearAct[qIdx] === 'number') {
            hasPriorQ = true;
            priorQ += yearAct[qIdx] as number;
          }
        }
        if (hasPriorQ) nextQuarter = round2(priorQ + nextActualMonth);

        let hasPriorE = false;
        let priorE = 0;
        for (let eIdx = 0; eIdx < slot.monthIndex; eIdx++) {
          if (typeof yearAct[eIdx] === 'number') {
            hasPriorE = true;
            priorE += yearAct[eIdx] as number;
          }
        }
        if (hasPriorE) nextEfy = round2(priorE + nextActualMonth);
      }

      const nextPlan: ProgressPlan = {
        contractor: { ...project.progressPlan.contractor },
        era: { ...project.progressPlan.era },
        actual: {
          month: nextActualMonth,
          quarter: nextQuarter,
          efy: nextEfy,
          todate: nextActualTodate
        }
      };

      if (
        nextPlan.actual.todate !== project.progressPlan.actual.todate ||
        nextPlan.actual.month !== project.progressPlan.actual.month ||
        nextPlan.actual.quarter !== project.progressPlan.actual.quarter ||
        nextPlan.actual.efy !== project.progressPlan.actual.efy
      ) {
        updates.progressPlan = nextPlan;
        hasChange = true;
      }

      if (workingEfyPlans && !workingEfyPlans[slot.efyYear]?.isLocked) {
        const yearPlan = normalizeEfyYearPlan(slot.efyYear, workingEfyPlans[slot.efyYear]);
        const nextActArr = [...normalize12(yearPlan.physicalActual)];
        if (nextActArr[slot.monthIndex] !== round3(nextActualMonth)) {
          nextActArr[slot.monthIndex] = round3(nextActualMonth);
          workingEfyPlans = {
            ...workingEfyPlans,
            [slot.efyYear]: {
              ...yearPlan,
              physicalActual: nextActArr,
              updatedAt: new Date().toISOString()
            }
          };
          efyPlansChanged = true;
        }
      }
    }
  }

  if (efyPlansChanged && workingEfyPlans) {
    updates.efyPlans = workingEfyPlans;
    hasChange = true;
  }

  return hasChange ? updates : null;
}

export function resolveCurrentMonthForProject(project: Partial<Project> | undefined): string {
  return resolveCurrentMonthKey(project);
}
