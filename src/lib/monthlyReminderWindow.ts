import { Project } from '../types';

export interface MonthlyReminderWindowInfo {
  isWindowActive: boolean;
  isEndOfMonthDay: boolean;
  monthKey: string; // e.g., "Nov-26"
  monthYYYYMM: string; // e.g., "2026-11"
  monthFullName: string; // e.g., "November 2026"
  monthAbbr: string; // e.g., "Nov"
  fullYear: number;
  windowStart: Date;
  windowEnd: Date;
  windowStartFormatted: string;
  windowEndFormatted: string;
  dayOfWindow: number; // 0 on end-of-month day, 1..10 on days 1..10
  daysRemaining: number;
  countdown: {
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
  };
}

const MONTH_ABBRS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * Evaluates the recurring End-of-Month to 10-Day monthly evaluation & reporting window.
 * Active from 00:00:00 on the last calendar day of the month through 23:59:59.999 on the 10th day
 * of the following month.
 */
export function getMonthlyReminderWindow(now: Date = new Date()): MonthlyReminderWindowInfo {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const lastDayOfCurrentMonth = new Date(year, month + 1, 0).getDate();

  let targetYear = year;
  let targetMonth = month;
  let isWindowActive = false;
  let isEndOfMonthDay = false;
  let windowStart: Date;
  let windowEnd: Date;
  let dayOfWindow = 0;
  let daysRemaining = 0;

  if (day === lastDayOfCurrentMonth) {
    // End of the current month -> window opens today for the current month through the 10th of next month
    isWindowActive = true;
    isEndOfMonthDay = true;
    targetYear = year;
    targetMonth = month;
    windowStart = new Date(year, month, lastDayOfCurrentMonth, 0, 0, 0, 0);
    const nextMonth = (month + 1) % 12;
    const nextYear = month === 11 ? year + 1 : year;
    windowEnd = new Date(nextYear, nextMonth, 10, 23, 59, 59, 999);
    dayOfWindow = 0;
    daysRemaining = 10;
  } else if (day <= 10) {
    // Days 1..10 of the new month -> window is active for the just-completed previous month
    isWindowActive = true;
    isEndOfMonthDay = false;
    targetMonth = month === 0 ? 11 : month - 1;
    targetYear = month === 0 ? year - 1 : year;
    const prevLastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    windowStart = new Date(targetYear, targetMonth, prevLastDay, 0, 0, 0, 0);
    windowEnd = new Date(year, month, 10, 23, 59, 59, 999);
    dayOfWindow = day;
    daysRemaining = Math.max(1, 10 - day + 1);
  } else {
    // Mid-month (days 11 .. lastDay-1): outside active window, preview upcoming end-of-month window
    isWindowActive = false;
    isEndOfMonthDay = false;
    targetYear = year;
    targetMonth = month;
    windowStart = new Date(year, month, lastDayOfCurrentMonth, 0, 0, 0, 0);
    const nextMonth = (month + 1) % 12;
    const nextYear = month === 11 ? year + 1 : year;
    windowEnd = new Date(nextYear, nextMonth, 10, 23, 59, 59, 999);
    dayOfWindow = 0;
    daysRemaining = 10;
  }

  const monthAbbr = MONTH_ABBRS[targetMonth];
  const monthFullName = `${MONTH_FULL_NAMES[targetMonth]} ${targetYear}`;
  const monthKey = `${monthAbbr}-${String(targetYear).slice(-2)}`;
  const monthYYYYMM = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}`;

  const msLeft = Math.max(0, windowEnd.getTime() - now.getTime());
  const days = Math.floor(msLeft / (1000 * 60 * 60 * 24));
  const hours = Math.floor((msLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((msLeft % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((msLeft % (1000 * 60)) / 1000);

  const fmtDate = (d: Date) =>
    d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  return {
    isWindowActive,
    isEndOfMonthDay,
    monthKey,
    monthYYYYMM,
    monthFullName,
    monthAbbr,
    fullYear: targetYear,
    windowStart,
    windowEnd,
    windowStartFormatted: fmtDate(windowStart),
    windowEndFormatted: fmtDate(windowEnd),
    dayOfWindow,
    daysRemaining,
    countdown: { days, hours, minutes, seconds },
  };
}

/**
 * Builds a MonthlyReminderWindowInfo-compatible period descriptor for any specific YYYY-MM month
 * (e.g. "2026-11") so reports and audits can inspect any chosen month using unified logic.
 */
export function createPeriodForYearMonth(yearMonthYYYYMM: string, referenceNow: Date = new Date()): MonthlyReminderWindowInfo {
  const match = /^(\d{4})-(\d{2})$/.exec((yearMonthYYYYMM || '').trim());
  const fallbackNow = referenceNow;
  const targetYear = match ? parseInt(match[1], 10) : fallbackNow.getFullYear();
  const targetMonth = match ? Math.min(11, Math.max(0, parseInt(match[2], 10) - 1)) : fallbackNow.getMonth();

  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const windowStart = new Date(targetYear, targetMonth, lastDay, 0, 0, 0, 0);
  const nextMonth = (targetMonth + 1) % 12;
  const nextYear = targetMonth === 11 ? targetYear + 1 : targetYear;
  const windowEnd = new Date(nextYear, nextMonth, 10, 23, 59, 59, 999);

  const nowMs = referenceNow.getTime();
  const isWindowActive = nowMs >= windowStart.getTime() && nowMs <= windowEnd.getTime();
  const isEndOfMonthDay =
    referenceNow.getFullYear() === targetYear &&
    referenceNow.getMonth() === targetMonth &&
    referenceNow.getDate() === lastDay;

  const monthAbbr = MONTH_ABBRS[targetMonth];
  const monthFullName = `${MONTH_FULL_NAMES[targetMonth]} ${targetYear}`;
  const monthKey = `${monthAbbr}-${String(targetYear).slice(-2)}`;
  const monthYYYYMM = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}`;

  const msLeft = Math.max(0, windowEnd.getTime() - nowMs);
  const days = Math.floor(msLeft / (1000 * 60 * 60 * 24));
  const hours = Math.floor((msLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((msLeft % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((msLeft % (1000 * 60)) / 1000);

  const fmtDate = (d: Date) =>
    d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  return {
    isWindowActive,
    isEndOfMonthDay,
    monthKey,
    monthYYYYMM,
    monthFullName,
    monthAbbr,
    fullYear: targetYear,
    windowStart,
    windowEnd,
    windowStartFormatted: fmtDate(windowStart),
    windowEndFormatted: fmtDate(windowEnd),
    dayOfWindow: isWindowActive ? (isEndOfMonthDay ? 0 : referenceNow.getDate()) : 0,
    daysRemaining: isWindowActive ? (isEndOfMonthDay ? 10 : Math.max(1, 10 - referenceNow.getDate() + 1)) : 0,
    countdown: { days, hours, minutes, seconds },
  };
}

export interface MonthSelectOption {
  value: string; // YYYY-MM
  monthKey: string; // Mon-YY
  label: string; // Month YYYY (Mon-YY)
}

export function getRecentMonthOptions(count: number = 12, anchorDate: Date = new Date()): MonthSelectOption[] {
  const defaultWindow = getMonthlyReminderWindow(anchorDate);
  const baseMatch = /^(\d{4})-(\d{2})$/.exec(defaultWindow.monthYYYYMM);
  const startYear = baseMatch ? parseInt(baseMatch[1], 10) : anchorDate.getFullYear();
  const startMonth = baseMatch ? parseInt(baseMatch[2], 10) - 1 : anchorDate.getMonth();

  const options: MonthSelectOption[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(startYear, startMonth - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth();
    const value = `${y}-${String(m + 1).padStart(2, '0')}`;
    const monthAbbr = MONTH_ABBRS[m];
    const monthKey = `${monthAbbr}-${String(y).slice(-2)}`;
    const label = `${MONTH_FULL_NAMES[m]} ${y} (${monthKey})`;
    options.push({ value, monthKey, label });
  }
  return options;
}

export interface MonthlyTasksChecklist {
  kpi: {
    isCompleted: boolean;
    hasDraft: boolean;
    statusLabel: string;
    score?: number;
  };
  statusReport: {
    isCompleted: boolean;
    hasDraft: boolean;
    statusLabel: string;
  };
  consultantEvaluation: {
    isCompleted: boolean;
    hasDraft: boolean;
    statusLabel: string;
    score?: number;
    grade?: string;
  };
  missingCount: number;
}

export function getMonthlyTasksChecklist(
  project: Project,
  windowInfo: MonthlyReminderWindowInfo
): MonthlyTasksChecklist {
  const { monthKey, monthYYYYMM, monthFullName, monthAbbr, fullYear } = windowInfo;
  const fullLower = monthFullName.toLowerCase();
  const abbrYearLower = `${monthAbbr.toLowerCase()} ${fullYear}`;

  // 1. Monthly KPI Evaluation status (completed only when approved & locked by Directorate Admin)
  const kpiRecord = project.kpiMonthlyRecords?.[monthKey] || project.kpiMonthlyRecords?.[monthYYYYMM];
  const kpiCompleted = Boolean(kpiRecord?.isLocked);
  const kpiHasDraft = Boolean(kpiRecord && !kpiCompleted);
  const kpiStatusLabel = kpiCompleted
    ? `Approved & Locked by Directorate${kpiRecord?.overallScore !== undefined ? ` (${kpiRecord.overallScore.toFixed(1)}%)` : ''}`
    : kpiRecord
    ? `Draft Active${kpiRecord.overallScore !== undefined ? ` (${kpiRecord.overallScore.toFixed(1)}%)` : ''} • Pending Directorate Lock`
    : 'Not Started';

  // 2. Monthly Status Report status (completed only when archived AND approved/locked by Directorate Admin)
  const matchesTargetPeriod = (val?: string | null): boolean => {
    if (!val) return false;
    const norm = val.toLowerCase().trim();
    return (
      norm === monthYYYYMM ||
      norm === monthKey.toLowerCase() ||
      norm.includes(fullLower) ||
      norm.includes(abbrYearLower)
    );
  };

  const archivedReport = (project.progressPlanHistory || []).find(
    (h) => matchesTargetPeriod(h.monthLabel)
  );
  const currentReportMatches = matchesTargetPeriod(project.progressPlanLabels?.monthLabel);
  const statusReportCompleted = Boolean(archivedReport?.isLocked || archivedReport?.approvedByDirectorate);
  const statusReportHasDraft = Boolean(!statusReportCompleted && (archivedReport || currentReportMatches));
  const statusReportLabel = statusReportCompleted && archivedReport
    ? `Approved & Locked (${archivedReport.monthLabel})`
    : archivedReport
    ? `Archived (${archivedReport.monthLabel}) • Pending Directorate Lock`
    : currentReportMatches
    ? `Draft Active (${project.progressPlanLabels?.monthLabel}) • Pending Lock`
    : 'Pending Monthly Update & Lock';

  // 3. Monthly Supervision Consultant Performance Evaluation status (completed only when approved & locked by Directorate Admin)
  const consultantEvalRecord =
    project.supervisionConsultant?.monthlyEvaluations?.[monthYYYYMM] ||
    project.supervisionConsultant?.monthlyEvaluations?.[monthKey];
  const gradingRecord = (project.monthlyGradingRecords || []).find(
    (r) => matchesTargetPeriod(r.month) || matchesTargetPeriod(r.monthName)
  );
  const consultantCompleted = Boolean(
    consultantEvalRecord?.isLocked ||
      consultantEvalRecord?.approvedByDirectorate ||
      (gradingRecord &&
        (gradingRecord.isLocked ||
          gradingRecord.approvedByDirectorate ||
          gradingRecord.status === 'Approved' ||
          gradingRecord.status === 'Finalized'))
  );
  const draftScore = consultantEvalRecord?.overallScore ?? gradingRecord?.consultantOverallScore;
  const draftGrade = consultantEvalRecord?.officialGrade ?? gradingRecord?.consultantGrade;
  const consultantHasDraft = Boolean(
    !consultantCompleted && (consultantEvalRecord || (draftScore !== undefined && draftScore > 0))
  );
  const consultantLabel = consultantCompleted
    ? `Approved & Locked (${draftScore !== undefined ? `${draftScore.toFixed(1)}% · Grade ${draftGrade || 'B'}` : 'Locked'})`
    : consultantHasDraft
    ? `Draft (${draftScore !== undefined ? `${draftScore.toFixed(1)}% · Grade ${draftGrade || 'B'}` : 'Recorded'}) • Pending Directorate Lock`
    : 'Pending Monthly Evaluation';

  const missingCount =
    (kpiCompleted ? 0 : 1) +
    (statusReportCompleted ? 0 : 1) +
    (consultantCompleted ? 0 : 1);

  return {
    kpi: {
      isCompleted: kpiCompleted,
      hasDraft: kpiHasDraft,
      statusLabel: kpiStatusLabel,
      score: kpiRecord?.overallScore,
    },
    statusReport: {
      isCompleted: statusReportCompleted,
      hasDraft: statusReportHasDraft,
      statusLabel: statusReportLabel,
    },
    consultantEvaluation: {
      isCompleted: consultantCompleted,
      hasDraft: consultantHasDraft,
      statusLabel: consultantLabel,
      score: draftScore,
      grade: draftGrade,
    },
    missingCount,
  };
}
