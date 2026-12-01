import { Project, MonthlyProgress, ProjectLifecycleStatus, ProgressPlanHistoryItem } from '../types';

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const FULL_MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june', 
  'july', 'august', 'september', 'october', 'november', 'december'
];

export interface ParsedMonth {
  monthIndex: number; // 0-11
  year: number;       // e.g. 2026
  key: string;        // e.g. "Aug-26"
}

/**
 * Gets the current real-world calendar month key formatted as 'Mon-YY' (e.g. 'Sep-26').
 */
export function getCurrentCalendarMonthKey(): string {
  const now = new Date();
  const mIdx = now.getMonth();
  const yr = (now.getFullYear() % 100).toString().padStart(2, '0');
  return `${MONTH_NAMES[mIdx]}-${yr}`;
}

/**
 * Checks whether a project lifecycle is 'In Progress' or 'Completed' (active tracking lifecycles).
 */
export function isProjectActiveLifecycle(status?: string | ProjectLifecycleStatus | null): boolean {
  if (!status) return true; // Default project lifecycle status is 'In Progress'
  const s = status.trim().toLowerCase();
  return s === 'in progress' || s === 'completed';
}

/**
 * Parses any common month-year string into a normalized structure.
 * Supports: "Aug-26", "Aug 2026", "August 2026", "2026-08", "08/2026", "Aug-2026", etc.
 */
export function parseMonthKey(str: string | undefined | null): ParsedMonth | null {
  if (!str || typeof str !== 'string') return null;
  const s = str.trim();
  if (!s) return null;

  // 1. Format: YYYY-MM or YYYY/MM
  const yyyymm = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (yyyymm) {
    const year = parseInt(yyyymm[1], 10);
    const mNum = parseInt(yyyymm[2], 10);
    if (mNum >= 1 && mNum <= 12) {
      const monthIndex = mNum - 1;
      return {
        monthIndex,
        year,
        key: `${MONTH_NAMES[monthIndex]}-${(year % 100).toString().padStart(2, '0')}`
      };
    }
  }

  // 2. Format: MM/YYYY or MM-YYYY
  const mmyyyy = s.match(/^(\d{1,2})[-/](\d{4})$/);
  if (mmyyyy) {
    const mNum = parseInt(mmyyyy[1], 10);
    const year = parseInt(mmyyyy[2], 10);
    if (mNum >= 1 && mNum <= 12) {
      const monthIndex = mNum - 1;
      return {
        monthIndex,
        year,
        key: `${MONTH_NAMES[monthIndex]}-${(year % 100).toString().padStart(2, '0')}`
      };
    }
  }

  // 3. Format: Mon-YY or Mon-YYYY (e.g., Aug-26, Feb-2026)
  const monYearDash = s.match(/^([a-zA-Z]+)[-/\s]+(\d{2,4})$/);
  if (monYearDash) {
    const monStr = monYearDash[1].toLowerCase();
    let year = parseInt(monYearDash[2], 10);
    if (year < 100) year += 2000;

    let monthIndex = MONTH_NAMES.findIndex(m => m.toLowerCase() === monStr.substring(0, 3));
    if (monthIndex === -1) {
      monthIndex = FULL_MONTH_NAMES.findIndex(m => m.startsWith(monStr));
    }

    if (monthIndex !== -1) {
      return {
        monthIndex,
        year,
        key: `${MONTH_NAMES[monthIndex]}-${(year % 100).toString().padStart(2, '0')}`
      };
    }
  }

  // 4. Any string containing month name and a 2-digit or 4-digit number
  for (let i = 0; i < 12; i++) {
    const shortName = MONTH_NAMES[i].toLowerCase();
    const fullName = FULL_MONTH_NAMES[i];
    const sLower = s.toLowerCase();

    if (sLower.includes(shortName) || sLower.includes(fullName)) {
      const fourDigitMatch = s.match(/\b((?:19|20)\d{2})\b/);
      const twoDigitMatch = s.match(/\b(\d{2})\b/);
      const yearMatch = fourDigitMatch || twoDigitMatch;
      let year = yearMatch ? parseInt(yearMatch[1], 10) : new Date().getFullYear();
      if (year < 100) year += 2000;

      return {
        monthIndex: i,
        year,
        key: `${MONTH_NAMES[i]}-${(year % 100).toString().padStart(2, '0')}`
      };
    }
  }

  return null;
}

/**
 * Checks if two month strings represent the same month and year.
 */
export function isSameMonth(monthA: string | undefined | null, monthB: string | undefined | null): boolean {
  if (!monthA || !monthB) return false;
  const pA = parseMonthKey(monthA);
  const pB = parseMonthKey(monthB);

  if (pA && pB) {
    return pA.monthIndex === pB.monthIndex && pA.year === pB.year;
  }

  // Fallback string sanitization comparison
  const cleanA = monthA.toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanB = monthB.toLowerCase().replace(/[^a-z0-9]/g, '');
  return cleanA === cleanB && cleanA.length > 0;
}

/**
 * Resolves the target current month key for a project.
 * For projects in "In Progress" or "Completed" status (active lifecycles), the current month is ALWAYS the live calendar month.
 * For closed or frozen lifecycles, preserves project.progressPlanLabels.monthLabel if valid.
 */
export function resolveCurrentMonthKey(project: Partial<Project> | undefined): string {
  const isLive = isProjectActiveLifecycle(project?.status);
  if (isLive) {
    return getCurrentCalendarMonthKey();
  }

  if (project?.progressPlanLabels?.monthLabel) {
    const parsed = parseMonthKey(project.progressPlanLabels.monthLabel);
    if (parsed) {
      return parsed.key;
    }
  }

  return getCurrentCalendarMonthKey();
}

/**
 * Retrieves the closest preceding numeric value for a specific column in the monthly cumulative table.
 */
export function getPreviousColumnValue(
  monthly: MonthlyProgress[] | undefined,
  rowIndex: number,
  field: 'originalPlan' | 'revisedPlan' | 'actual'
): { prevValue: number | null; prevMonth: string | null; prevIndex: number } {
  if (!monthly || rowIndex <= 0) {
    return { prevValue: null, prevMonth: null, prevIndex: -1 };
  }

  for (let i = rowIndex - 1; i >= 0; i--) {
    const val = monthly[i]?.[field];
    if (val !== '' && val !== null && val !== undefined && !isNaN(Number(val))) {
      return {
        prevValue: Number(val),
        prevMonth: monthly[i].month,
        prevIndex: i
      };
    }
  }

  return { prevValue: null, prevMonth: null, prevIndex: -1 };
}

/**
 * Retrieves the closest following numeric value for a specific column in the monthly cumulative table.
 */
export function getNextColumnValue(
  monthly: MonthlyProgress[] | undefined,
  rowIndex: number,
  field: 'originalPlan' | 'revisedPlan' | 'actual'
): { nextValue: number | null; nextMonth: string | null; nextIndex: number } {
  if (!monthly || rowIndex >= monthly.length - 1) {
    return { nextValue: null, nextMonth: null, nextIndex: -1 };
  }

  for (let i = rowIndex + 1; i < monthly.length; i++) {
    const val = monthly[i]?.[field];
    if (val !== '' && val !== null && val !== undefined && !isNaN(Number(val))) {
      return {
        nextValue: Number(val),
        nextMonth: monthly[i].month,
        nextIndex: i
      };
    }
  }

  return { nextValue: null, nextMonth: null, nextIndex: -1 };
}

export interface ActualExceedingLiveInfo {
  rowIndex: number;
  month: string;
  actualValue: number;
  liveIndex: number;
  liveMonth: string;
  liveActualValue: number;
}

/**
 * Identifies any rows preceding the live month whose Actual value is greater than the live month's Actual value.
 */
export function findActualsExceedingLive(
  monthlyList: MonthlyProgress[] | undefined,
  currentMonthKey: string
): ActualExceedingLiveInfo[] {
  if (!monthlyList || monthlyList.length === 0) return [];
  const liveIdx = monthlyList.findIndex(m => isSameMonth(m.month, currentMonthKey));
  if (liveIdx === -1) return [];

  const liveRow = monthlyList[liveIdx];
  const liveActual = liveRow?.actual;
  if (liveActual === '' || liveActual === null || liveActual === undefined || isNaN(Number(liveActual))) {
    return [];
  }

  const liveNum = Number(liveActual);
  const results: ActualExceedingLiveInfo[] = [];

  for (let i = 0; i < liveIdx; i++) {
    const row = monthlyList[i];
    const act = row.actual;
    if (act !== '' && act !== null && act !== undefined && !isNaN(Number(act))) {
      const num = Number(act);
      if (num > liveNum) {
        results.push({
          rowIndex: i,
          month: row.month || `Row ${i + 1}`,
          actualValue: num,
          liveIndex: liveIdx,
          liveMonth: liveRow.month || 'Live Month',
          liveActualValue: liveNum
        });
      }
    }
  }

  return results;
}

/**
 * Automatically adjusts any preceding Actual values that exceed the live row's Actual value by clamping them down to the live value.
 */
export function clampActualsToLiveValue(
  monthlyList: MonthlyProgress[],
  currentMonthKey: string
): MonthlyProgress[] {
  const liveIdx = monthlyList.findIndex(m => isSameMonth(m.month, currentMonthKey));
  if (liveIdx === -1) return monthlyList;

  const liveVal = monthlyList[liveIdx]?.actual;
  if (liveVal === '' || liveVal === null || liveVal === undefined || isNaN(Number(liveVal))) {
    return monthlyList;
  }

  const liveNum = Number(liveVal);
  return monthlyList.map((m, idx) => {
    if (idx < liveIdx) {
      const act = m.actual;
      if (act !== '' && act !== null && act !== undefined && !isNaN(Number(act))) {
        if (Number(act) > liveNum) {
          return { ...m, actual: liveNum };
        }
      }
    }
    return m;
  });
}

/**
 * Validates that for the live month (or any row), values in a cumulative column are non-decreasing:
 * The live month must be >= the previous row / month in its column.
 * A previous row cannot exceed the live month in its column.
 */
export function validateMonthlyCellUpdate(
  monthlyList: MonthlyProgress[],
  rowIndex: number,
  field: 'originalPlan' | 'revisedPlan' | 'actual',
  newValue: number | '',
  currentMonthKey: string
): { isValid: boolean; error?: string; minAllowed?: number; maxAllowed?: number } {
  if (newValue === '') {
    return { isValid: true };
  }

  const liveIdx = monthlyList.findIndex(m => isSameMonth(m.month, currentMonthKey));
  const isLiveRow = liveIdx !== -1 && rowIndex === liveIdx;
  const isBeforeLive = liveIdx !== -1 && rowIndex < liveIdx;

  const colLabel = field === 'originalPlan' 
    ? 'Original Plan %' 
    : field === 'revisedPlan' 
    ? 'Revised Plan %' 
    : 'Actual %';

  const rowMonth = monthlyList[rowIndex]?.month || `Row ${rowIndex + 1}`;

  // Check previous value in this column
  const { prevValue, prevMonth } = getPreviousColumnValue(monthlyList, rowIndex, field);

  // If this is the live row (or any row), newValue MUST be >= prevValue
  if (prevValue !== null && newValue < prevValue) {
    return {
      isValid: false,
      minAllowed: prevValue,
      error: isLiveRow
        ? `The live month (${rowMonth}) ${colLabel} (${newValue.toFixed(2)}%) must be greater than or equal to the previous row (${prevValue.toFixed(2)}% in ${prevMonth || 'previous month'}).`
        : `The ${rowMonth} ${colLabel} (${newValue.toFixed(2)}%) must be greater than or equal to the previous row (${prevValue.toFixed(2)}% in ${prevMonth || 'previous month'}).`
    };
  }

  // If this row is before the live row, check if newValue exceeds the live row's value in this column
  if (isBeforeLive && liveIdx !== -1) {
    const liveVal = monthlyList[liveIdx]?.[field];
    if (liveVal !== '' && liveVal !== null && liveVal !== undefined && !isNaN(Number(liveVal))) {
      const liveNum = Number(liveVal);
      if (newValue > liveNum) {
        return {
          isValid: false,
          maxAllowed: liveNum,
          error: `The ${rowMonth} ${colLabel} (${newValue.toFixed(2)}%) cannot exceed the live month value (${liveNum.toFixed(2)}% in ${monthlyList[liveIdx]?.month || 'live month'}).`
        };
      }
    }
  }

  // Check next value if present
  const { nextValue, nextMonth } = getNextColumnValue(monthlyList, rowIndex, field);
  if (nextValue !== null && newValue > nextValue) {
    return {
      isValid: false,
      maxAllowed: nextValue,
      error: `The ${rowMonth} ${colLabel} (${newValue.toFixed(2)}%) cannot exceed the subsequent row (${nextValue.toFixed(2)}% in ${nextMonth || 'next month'}).`
    };
  }

  return { isValid: true, minAllowed: prevValue ?? undefined, maxAllowed: nextValue ?? undefined };
}

/**
 * Retrieves the last recorded value in the Actual column of the monthly cumulative table.
 * If targetMonthKey is already in the table, it checks the latest actual recorded prior to targetMonthKey.
 */
export function getLastActualProgress(
  monthly: MonthlyProgress[] | undefined,
  targetMonthKey?: string
): { lastValue: number | null; lastMonth: string | null; lastIndex: number } {
  if (!monthly || monthly.length === 0) {
    return { lastValue: null, lastMonth: null, lastIndex: -1 };
  }

  let limitIdx = monthly.length - 1;
  if (targetMonthKey) {
    const existingIdx = monthly.findIndex(m => isSameMonth(m.month, targetMonthKey));
    if (existingIdx !== -1) {
      // If editing existing month, check values before it
      limitIdx = existingIdx - 1;
    }
  }

  for (let i = limitIdx; i >= 0; i--) {
    const m = monthly[i];
    const val = m.actual;
    if (val !== '' && val !== null && val !== undefined && !isNaN(Number(val))) {
      return {
        lastValue: Number(val),
        lastMonth: m.month,
        lastIndex: i
      };
    }
  }

  return { lastValue: null, lastMonth: null, lastIndex: -1 };
}

/**
 * Resolves the numeric live actual progress from the monthly cumulative table.
 * If the live row exists and has a valid numeric actual, returns that value.
 * Otherwise returns the latest preceding valid numeric actual, or null.
 */
export function getLiveActualValue(
  monthlyList: MonthlyProgress[] | undefined,
  currentMonthKey: string
): number | null {
  if (!monthlyList || monthlyList.length === 0) return null;
  const liveIdx = monthlyList.findIndex(m => isSameMonth(m.month, currentMonthKey));
  if (liveIdx !== -1) {
    const act = monthlyList[liveIdx]?.actual;
    if (act !== '' && act !== null && act !== undefined && !isNaN(Number(act))) {
      return Number(act);
    }
  }

  // Fallback to the latest valid actual in the table
  const last = getLastActualProgress(monthlyList);
  return last.lastValue;
}

/**
 * Sorts monthly progress array in chronological order based on parsed month and year (ascending order).
 */
export function sortMonthlyChronologically(monthlyList: MonthlyProgress[]): MonthlyProgress[] {
  return [...monthlyList].sort((a, b) => {
    const pA = parseMonthKey(a.month);
    const pB = parseMonthKey(b.month);
    if (!pA && !pB) return 0;
    if (!pA) return 1;
    if (!pB) return -1;
    const timeA = pA.year * 12 + pA.monthIndex;
    const timeB = pB.year * 12 + pB.monthIndex;
    return timeA - timeB;
  });
}

/**
 * Deduplicates monthly progress records by month key and sorts them strictly in ascending chronological order.
 */
export function deduplicateAndSortMonthly(monthlyList: MonthlyProgress[] | undefined): MonthlyProgress[] {
  if (!monthlyList || monthlyList.length === 0) return [];

  const map = new Map<string, MonthlyProgress>();
  const unparsedList: MonthlyProgress[] = [];

  for (const item of monthlyList) {
    if (!item || !item.month) continue;
    const parsed = parseMonthKey(item.month);
    if (parsed) {
      const key = parsed.key; // e.g. "Dec-20"
      if (map.has(key)) {
        const existing = map.get(key)!;
        const mergedOrig = (existing.originalPlan !== '' && existing.originalPlan !== null && existing.originalPlan !== undefined)
          ? existing.originalPlan
          : (item.originalPlan ?? '');
        const mergedRev = (existing.revisedPlan !== '' && existing.revisedPlan !== null && existing.revisedPlan !== undefined)
          ? existing.revisedPlan
          : (item.revisedPlan ?? '');
        const mergedAct = (existing.actual !== '' && existing.actual !== null && existing.actual !== undefined)
          ? existing.actual
          : (item.actual ?? '');

        map.set(key, {
          ...existing,
          month: key,
          originalPlan: mergedOrig,
          revisedPlan: mergedRev,
          actual: mergedAct
        });
      } else {
        map.set(key, {
          ...item,
          month: key
        });
      }
    } else {
      const cleanStr = item.month.trim().toLowerCase();
      const existingIdx = unparsedList.findIndex(u => u.month.trim().toLowerCase() === cleanStr);
      if (existingIdx !== -1) {
        const existing = unparsedList[existingIdx];
        const mergedOrig = (existing.originalPlan !== '' && existing.originalPlan !== null && existing.originalPlan !== undefined)
          ? existing.originalPlan
          : (item.originalPlan ?? '');
        const mergedRev = (existing.revisedPlan !== '' && existing.revisedPlan !== null && existing.revisedPlan !== undefined)
          ? existing.revisedPlan
          : (item.revisedPlan ?? '');
        const mergedAct = (existing.actual !== '' && existing.actual !== null && existing.actual !== undefined)
          ? existing.actual
          : (item.actual ?? '');

        unparsedList[existingIdx] = {
          ...existing,
          originalPlan: mergedOrig,
          revisedPlan: mergedRev,
          actual: mergedAct
        };
      } else {
        unparsedList.push({ ...item });
      }
    }
  }

  const parsedArray = Array.from(map.values());
  const sortedParsed = sortMonthlyChronologically(parsedArray);

  return [...sortedParsed, ...unparsedList];
}

/**
 * Ensures that the live tracking month row is ALWAYS the last row for the Actual column ONLY.
 * - If the project is in "In Progress" or "Completed" status, the current calendar month is ensured to be present as the live tracking row.
 * - Until changed by the user, the live month takes the previous month's actual value.
 * - Other columns (Month, Original Plan %, Revised Plan %) can extend beyond the live row into future months.
 * - For the Actual % column, values are only allowed up to the live row; all rows after the live row have actual = ''.
 * - Ensures rows are strictly deduplicated and sorted in ascending chronological order.
 * - CRITICAL: The live row actual is ALWAYS guaranteed to be >= the previous row's actual value until updated by the user.
 */
export function ensureLiveRowForActual(
  monthlyList: MonthlyProgress[] | undefined,
  currentMonthKey: string,
  liveActualValue?: number,
  projectStatus?: ProjectLifecycleStatus | string
): MonthlyProgress[] {
  let list = deduplicateAndSortMonthly(monthlyList);
  const shouldHaveLiveRow = isProjectActiveLifecycle(projectStatus);

  if (list.length === 0) {
    if (shouldHaveLiveRow) {
      return [{
        month: currentMonthKey,
        originalPlan: '',
        revisedPlan: '',
        actual: liveActualValue !== undefined ? liveActualValue : 0
      }];
    }
    return [];
  }

  let liveIdx = list.findIndex(m => isSameMonth(m.month, currentMonthKey));

  if (liveIdx === -1 && shouldHaveLiveRow) {
    // Live row doesn't exist yet: create it and insert it into ascending list
    const newLiveRow: MonthlyProgress = {
      month: currentMonthKey,
      originalPlan: '',
      revisedPlan: '',
      actual: ''
    };
    list.push(newLiveRow);
    list = deduplicateAndSortMonthly(list);
    liveIdx = list.findIndex(m => isSameMonth(m.month, currentMonthKey));
  }

  if (liveIdx === -1) {
    return list;
  }

  // Find the previous actual value before liveIdx
  let prevActVal: number | null = null;
  for (let i = liveIdx - 1; i >= 0; i--) {
    const v = list[i]?.actual;
    if (v !== '' && v !== null && v !== undefined && !isNaN(Number(v))) {
      prevActVal = Number(v);
      break;
    }
  }

  // Now ensure that:
  // 1. The live row actual is guaranteed to take previous month's actual until changed by user (or use liveActualValue if explicitly provided)
  // 2. For the ACTUAL column ONLY: no row AFTER the live row can have an actual value (actual is set to '')
  return list.map((m, idx) => {
    if (idx === liveIdx) {
      let resolvedLiveActual = m.actual;
      if (liveActualValue !== undefined && !isNaN(liveActualValue)) {
        // If an explicit live actual is provided, it must be at least the previous actual value
        resolvedLiveActual = prevActVal !== null ? Math.max(liveActualValue, prevActVal) : liveActualValue;
      } else {
        // Guarantee: Live row actual takes the previous month actual until changed by the user
        if (resolvedLiveActual === '' || resolvedLiveActual === null || resolvedLiveActual === undefined || isNaN(Number(resolvedLiveActual))) {
          resolvedLiveActual = prevActVal !== null ? prevActVal : '';
        } else if (prevActVal !== null && Number(resolvedLiveActual) < prevActVal) {
          resolvedLiveActual = prevActVal;
        }
      }

      return {
        ...m,
        actual: resolvedLiveActual
      };
    } else if (idx > liveIdx) {
      // Rows after the live row are future months: keep Original and Revised plans, but clear Actual
      return {
        ...m,
        actual: ''
      };
    }
    return m;
  });
}

/**
 * Inserts a new month row directly ABOVE the live row so the live row remains the last row for the Actual column.
 */
export function insertMonthAboveLiveRow(
  monthlyList: MonthlyProgress[] | undefined,
  currentMonthKey: string,
  newRow: MonthlyProgress,
  liveActualValue?: number,
  projectStatus?: ProjectLifecycleStatus | string
): MonthlyProgress[] {
  const currentList = Array.isArray(monthlyList) ? [...monthlyList] : [];
  
  if (currentList.length === 0) {
    const liveRow: MonthlyProgress = {
      month: currentMonthKey,
      originalPlan: '',
      revisedPlan: '',
      actual: liveActualValue !== undefined ? liveActualValue : ''
    };
    return deduplicateAndSortMonthly([newRow, liveRow]);
  }

  const liveIdx = currentList.findIndex(m => isSameMonth(m.month, currentMonthKey));
  
  if (liveIdx !== -1) {
    currentList.splice(liveIdx, 0, newRow);
  } else {
    currentList.push(newRow);
  }

  return ensureLiveRowForActual(currentList, currentMonthKey, liveActualValue, projectStatus);
}

/**
 * Updates the monthly cumulative table following all user rules:
 * 1. If current month does not exist, insert it in its chronological position (above future plan months) and set Actual = newProgress.
 * 2. If current month already exists, edit the Actual column for that month.
 * 3. The live row is ALWAYS the last row for the Actual column (rows after it keep plan targets, but have no actuals).
 * 4. Validates that newProgress >= last recorded value in the Actual column before the live row.
 */
export function updateMonthlyWithProgress(
  project: Project,
  newProgress: number
): {
  updatedMonthly: MonthlyProgress[];
  action: 'added' | 'edited' | 'noop';
  monthKey: string;
  error?: string;
  lastActual?: number | null;
} {
  const currentMonthKey = resolveCurrentMonthKey(project);
  const monthlyList = Array.isArray(project.monthly) ? [...project.monthly] : [];

  // Validation: Dashboard Project Progress must be >= last value in the Actual column
  const { lastValue, lastMonth } = getLastActualProgress(monthlyList, currentMonthKey);
  if (lastValue !== null && newProgress < lastValue) {
    return {
      updatedMonthly: monthlyList,
      action: 'noop',
      monthKey: currentMonthKey,
      lastActual: lastValue,
      error: `The Project Progress value (${newProgress.toFixed(2)}%) must be greater than or equal to the last value in the Actual column of the monthly cumulative table (${lastValue.toFixed(2)}% in ${lastMonth}).`
    };
  }

  const existingIndex = monthlyList.findIndex(m => isSameMonth(m.month, currentMonthKey));
  const action = existingIndex !== -1 ? 'edited' : 'added';

  const updatedMonthly = ensureLiveRowForActual(monthlyList, currentMonthKey, newProgress, project.status);

  return {
    updatedMonthly,
    action,
    monthKey: currentMonthKey,
    lastActual: lastValue
  };
}

const ETHIOPIAN_MONTH_OFFSET_MAP: Record<string, { monthIndex: number; yearOffset: number; dayBias?: number }> = {
  meskerem: { monthIndex: 8, yearOffset: 7 },
  maskaram: { monthIndex: 8, yearOffset: 7 },
  tikimt: { monthIndex: 9, yearOffset: 7 },
  teqemt: { monthIndex: 9, yearOffset: 7 },
  tiqimt: { monthIndex: 9, yearOffset: 7 },
  hidar: { monthIndex: 10, yearOffset: 7 },
  hedar: { monthIndex: 10, yearOffset: 7 },
  tahsas: { monthIndex: 11, yearOffset: 7 },
  tahisas: { monthIndex: 11, yearOffset: 7 },
  tir: { monthIndex: 0, yearOffset: 8 },
  ter: { monthIndex: 0, yearOffset: 8 },
  yakatit: { monthIndex: 1, yearOffset: 8 },
  yekatit: { monthIndex: 1, yearOffset: 8 },
  megabit: { monthIndex: 2, yearOffset: 8 },
  miazia: { monthIndex: 3, yearOffset: 8 },
  miyazya: { monthIndex: 3, yearOffset: 8 },
  ginbot: { monthIndex: 4, yearOffset: 8 },
  genbot: { monthIndex: 4, yearOffset: 8 },
  sene: { monthIndex: 5, yearOffset: 8 },
  sane: { monthIndex: 5, yearOffset: 8 },
  hamle: { monthIndex: 6, yearOffset: 8 },
  hamile: { monthIndex: 6, yearOffset: 8 },
  nehase: { monthIndex: 7, yearOffset: 8 },
  nahase: { monthIndex: 7, yearOffset: 8 },
  pagume: { monthIndex: 7, yearOffset: 8, dayBias: 50 },
  pagumen: { monthIndex: 7, yearOffset: 8, dayBias: 50 },
};

const GREGORIAN_MONTH_TOKEN_MAP: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function extractEfyYear(text?: string | null): number | null {
  if (!text) return null;
  const fourDigit = text.match(/\b(20\d{2}|19\d{2})\b/);
  if (fourDigit) return parseInt(fourDigit[1], 10);
  const twoDigit = text.match(/\b(\d{2})\b/);
  if (twoDigit) return 2000 + parseInt(twoDigit[1], 10);
  return null;
}

/**
 * Parses a ProgressPlanHistoryItem monthLabel (e.g. "Sep '24", "Aug-26", "Nov26", "November 2026",
 * "2026-11", "11/26", "Meskerem 2018", "Jul" with efyLabel "EFY 2018")
 * into a monotonic chronological integer rank (Gregorian year * 12 + monthIndex + 1) * 100 + dayBias, or 0 if unparseable.
 */
export function parseProgressPlanMonthRank(
  monthLabel?: string | null,
  efyLabel?: string | null
): number {
  if (!monthLabel || typeof monthLabel !== 'string') {
    const efyOnly = extractEfyYear(efyLabel);
    return efyOnly ? ((efyOnly + 7) * 12 + 6 + 1) * 100 - 1 : 0;
  }

  const raw = monthLabel.trim();
  if (!raw) return 0;

  const efyInLabel = raw.match(/\befy\s*[-:]?\s*(\d{2,4})\b/i);
  const resolvedEfyYear = efyInLabel
    ? (parseInt(efyInLabel[1], 10) < 100 ? 2000 + parseInt(efyInLabel[1], 10) : parseInt(efyInLabel[1], 10))
    : extractEfyYear(efyLabel);

  // Strip explicit "EFY xxxx" tokens before looking for Gregorian calendar date/year
  const withoutEfy = raw.replace(/\befy\s*[-:]?\s*\d{2,4}\b/gi, ' ').trim();

  // 1. Numeric ISO: YYYY-MM, YYYY/M, YYYY-MM-DD
  const isoMatch = withoutEfy.match(/^((?:19|20)\d{2})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const mNum = parseInt(isoMatch[2], 10);
    if (mNum >= 1 && mNum <= 12) {
      return (year * 12 + (mNum - 1) + 1) * 100;
    }
  }

  // 2. Numeric MM/YYYY or MM-YYYY
  const mmyyyyMatch = withoutEfy.match(/^(\d{1,2})[-/]((?:19|20)\d{2})$/);
  if (mmyyyyMatch) {
    const mNum = parseInt(mmyyyyMatch[1], 10);
    const year = parseInt(mmyyyyMatch[2], 10);
    if (mNum >= 1 && mNum <= 12) {
      return (year * 12 + (mNum - 1) + 1) * 100;
    }
  }

  // 3. Numeric MM/YY or MM-YY (e.g. "11/26", "08-25")
  const mmyyMatch = withoutEfy.match(/^(\d{1,2})[-/](\d{2})$/);
  if (mmyyMatch) {
    const mNum = parseInt(mmyyMatch[1], 10);
    const year = 2000 + parseInt(mmyyMatch[2], 10);
    if (mNum >= 1 && mNum <= 12) {
      return (year * 12 + (mNum - 1) + 1) * 100;
    }
  }

  // Normalize punctuation/separators while keeping spaces clean
  const clean = withoutEfy
    .replace(/['’`.,_/]+/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 4. Ethiopian month names (e.g. "Meskerem 2018", "Hamle '17", "Tikimt")
  const ethRegex = new RegExp(
    `\\b(${Object.keys(ETHIOPIAN_MONTH_OFFSET_MAP).join('|')})(?=\\b|\\d)`,
    'gi'
  );
  const ethMatches = Array.from(clean.matchAll(ethRegex));
  if (ethMatches.length > 0) {
    const lastEth = ethMatches[ethMatches.length - 1];
    const ethKey = lastEth[1].toLowerCase();
    const mapping = ETHIOPIAN_MONTH_OFFSET_MAP[ethKey];
    const afterEth = clean.slice((lastEth.index || 0) + lastEth[0].length);
    const yearAfter = afterEth.match(/^\s*((?:19|20)\d{2}|\d{2})\b/);
    const anyFourDigit = clean.match(/\b((?:19|20)\d{2})\b/);
    const anyTwoDigit = clean.match(/\b(\d{2})\b/);

    let ethYear = resolvedEfyYear || 2018;
    if (yearAfter) {
      const parsedY = parseInt(yearAfter[1], 10);
      ethYear = parsedY < 100 ? 2000 + parsedY : parsedY;
    } else if (anyFourDigit) {
      ethYear = parseInt(anyFourDigit[1], 10);
    } else if (anyTwoDigit) {
      ethYear = 2000 + parseInt(anyTwoDigit[1], 10);
    }

    const gregYear = ethYear + mapping.yearOffset;
    return (gregYear * 12 + mapping.monthIndex + 1) * 100 + (mapping.dayBias || 0);
  }

  // 5. Gregorian month tokens (supports "Nov '26", "Aug-26", "Nov26", "November 2026", "26 Nov", "EFY 2018 - Oct 2025")
  const gregRegex = /\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)(?=\b|\d)/gi;
  const gregMatches = Array.from(clean.matchAll(gregRegex));
  if (gregMatches.length > 0) {
    const lastMatch = gregMatches[gregMatches.length - 1];
    const monthIndex = GREGORIAN_MONTH_TOKEN_MAP[lastMatch[1].toLowerCase()];
    const matchStart = lastMatch.index || 0;
    const afterMatch = clean.slice(matchStart + lastMatch[0].length);
    const beforeMatch = clean.slice(0, matchStart);

    let year: number | null = null;
    const afterYear = afterMatch.match(/^\s*((?:19|20)\d{2}|\d{2})\b/);
    const beforeYear = beforeMatch.match(/\b((?:19|20)\d{2}|\d{2})\s*$/);
    const allFourDigit = Array.from(clean.matchAll(/\b((?:19|20)\d{2})\b/g));
    const allTwoDigit = Array.from(clean.matchAll(/\b(\d{2})\b/g));

    if (afterYear) {
      const y = parseInt(afterYear[1], 10);
      year = y < 100 ? 2000 + y : y;
    } else if (beforeYear) {
      const y = parseInt(beforeYear[1], 10);
      year = y < 100 ? 2000 + y : y;
    } else if (allFourDigit.length > 0) {
      year = parseInt(allFourDigit[allFourDigit.length - 1][1], 10);
    } else if (allTwoDigit.length > 0) {
      year = 2000 + parseInt(allTwoDigit[allTwoDigit.length - 1][1], 10);
    } else if (resolvedEfyYear !== null) {
      // Month without explicit year in EFY: Jul..Dec -> EFY + 7, Jan..Jun -> EFY + 8
      year = monthIndex >= 6 ? resolvedEfyYear + 7 : resolvedEfyYear + 8;
    } else {
      year = new Date().getFullYear();
    }

    return (year * 12 + monthIndex + 1) * 100;
  }

  // 6. Standard parseMonthKey fallback
  const fallbackParsed = parseMonthKey(clean);
  if (fallbackParsed) {
    return (fallbackParsed.year * 12 + fallbackParsed.monthIndex + 1) * 100;
  }

  // 7. EFY-only or Gregorian year-only label fallback (e.g. "EFY 2018 Baseline Plan")
  if (resolvedEfyYear !== null) {
    return ((resolvedEfyYear + 7) * 12 + 6 + 1) * 100 - 1;
  }

  const standaloneYear = clean.match(/\b((?:19|20)\d{2})\b/);
  if (standaloneYear) {
    return (parseInt(standaloneYear[1], 10) * 12 + 1) * 100 - 1;
  }

  return 0;
}

function extractIdTimestamp(id?: string): number {
  if (!id) return 0;
  const m = id.match(/(\d{10,13})/);
  return m ? parseInt(m[1], 10) : 0;
}

/**
 * Produces a canonical monthly key (ignoring Quarter label & formatting variants)
 * so that a specific month can only ever have one record in ELAPSED MONTHS & EFY HISTORY LIST.
 */
export function getCanonicalProgressPlanMonthKey(
  monthLabel?: string,
  efyLabel?: string,
  id?: string
): string {
  const safeLabel = (monthLabel || '').trim();
  const safeId = (id || '').trim();

  if (safeId.startsWith('efy_') || /baseline plan/i.test(safeLabel)) {
    return `baseline::${(efyLabel || safeLabel || safeId).trim().toLowerCase()}`;
  }

  const rank = parseProgressPlanMonthRank(safeLabel, efyLabel);
  if (rank > 0) {
    return `ym::${Math.floor(rank / 100)}`;
  }

  return `raw::${safeLabel.toLowerCase().replace(/\s+/g, ' ') || safeId.toLowerCase()}`;
}

function getProgressPlanItemPriority(item: ProgressPlanHistoryItem): {
  lockedRank: number;
  auditTs: number;
  idTs: number;
  actualKm: number;
} {
  return {
    lockedRank: item.isLocked || item.approvedByDirectorate ? 1 : 0,
    auditTs: Date.parse(item.approvedAt || item.lockedAt || item.unlockedAt || '') || 0,
    idTs: extractIdTimestamp(item.id),
    actualKm: Number(item.actualTodate || item.physicalProgress || item.actualMonth || 0),
  };
}

/**
 * Collapses duplicate records sharing the same canonical month (including records with different Quarter labels)
 * so only one authoritative record exists per specific month.
 */
export function deduplicateProgressPlanHistory(
  items: ProgressPlanHistoryItem[]
): ProgressPlanHistoryItem[] {
  const map = new Map<string, ProgressPlanHistoryItem>();

  for (const item of items || []) {
    if (!item) continue;
    const key = getCanonicalProgressPlanMonthKey(item.monthLabel, item.efyLabel, item.id);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, item);
      continue;
    }

    const pNew = getProgressPlanItemPriority(item);
    const pOld = getProgressPlanItemPriority(existing);

    const isNewBetter =
      pNew.lockedRank !== pOld.lockedRank
        ? pNew.lockedRank > pOld.lockedRank
        : pNew.auditTs !== pOld.auditTs
        ? pNew.auditTs > pOld.auditTs
        : pNew.idTs !== pOld.idTs
        ? pNew.idTs > pOld.idTs
        : pNew.actualKm > pOld.actualKm;

    if (isNewBetter) {
      map.set(key, item);
    }
  }

  return Array.from(map.values());
}

/**
 * Deduplicates by canonical month and sorts elapsed month history items strictly in chronological order
 * (latest month on top by default).
 */
export function sortProgressPlanHistoryWithOrder(
  items: ProgressPlanHistoryItem[],
  order: 'desc' | 'asc' = 'desc'
): ProgressPlanHistoryItem[] {
  const deduped = deduplicateProgressPlanHistory(items || []);
  return deduped.sort((a, b) => {
    const valA = parseProgressPlanMonthRank(a.monthLabel, a.efyLabel);
    const valB = parseProgressPlanMonthRank(b.monthLabel, b.efyLabel);
    if (valA !== valB) {
      return order === 'desc' ? valB - valA : valA - valB;
    }

    const timeA = Date.parse(a.approvedAt || a.lockedAt || '') || 0;
    const timeB = Date.parse(b.approvedAt || b.lockedAt || '') || 0;
    if (timeA !== timeB) {
      return order === 'desc' ? timeB - timeA : timeA - timeB;
    }

    const idTsA = extractIdTimestamp(a.id);
    const idTsB = extractIdTimestamp(b.id);
    if (idTsA !== idTsB) {
      return order === 'desc' ? idTsB - idTsA : idTsA - idTsB;
    }

    const actA = Number(a.actualTodate || 0);
    const actB = Number(b.actualTodate || 0);
    if (actA !== actB) {
      return order === 'desc' ? actB - actA : actA - actB;
    }

    return 0;
  });
}

export function sortProgressPlanHistoryDescending(
  items: ProgressPlanHistoryItem[]
): ProgressPlanHistoryItem[] {
  return sortProgressPlanHistoryWithOrder(items, 'desc');
}
