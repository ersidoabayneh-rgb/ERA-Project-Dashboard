import React, { useMemo } from 'react';
import { CalendarClock } from 'lucide-react';
import { getCanonicalProgressPlanMonthKey, parseProgressPlanMonthRank } from '../lib/monthlySync';

export const FULL_GREGORIAN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
] as const;

const MONTH_TOKEN_TO_INDEX: Record<string, number> = {
  january: 0, jan: 0,
  february: 1, feb: 1,
  march: 2, mar: 2,
  april: 3, apr: 3,
  may: 4,
  june: 5, jun: 5,
  july: 6, jul: 6,
  august: 7, aug: 7,
  september: 8, sept: 8, sep: 8,
  october: 9, oct: 9,
  november: 10, nov: 10,
  december: 11, dec: 11,
};

export function isGenericMilestonePeriod(str?: string): boolean {
  if (!str || typeof str !== 'string') return true;
  const lower = str.trim().toLowerCase();
  return (
    lower === 'current month' ||
    lower === 'current quarter' ||
    lower === 'current efy' ||
    lower === 'current' ||
    lower === 'month' ||
    lower === 'quarter' ||
    lower === 'efy' ||
    lower === 'active' ||
    lower === 'live' ||
    lower === 'default'
  );
}

/**
 * Formats any month string (e.g. "Sep '26", "Sep 2026", "September 2026")
 * into a single canonical "MonthName YYYY" label.
 */
export function canonicalizeMilestoneMonth(rawMonth?: string, rawEfy?: string): string {
  const trimmed = (rawMonth || '').trim();
  if (!trimmed || isGenericMilestonePeriod(trimmed)) return '';
  const rank = parseProgressPlanMonthRank(trimmed, rawEfy);
  if (rank > 0) {
    const totalMonths = Math.floor(rank / 100) - 1;
    const year = Math.floor(totalMonths / 12);
    const monthIdx = totalMonths % 12;
    if (year >= 1900 && year <= 2100 && monthIdx >= 0 && monthIdx < 12) {
      return `${FULL_GREGORIAN_MONTHS[monthIdx]} ${year}`;
    }
  }
  return trimmed.replace(/\s+/g, ' ');
}

/**
 * Resolves the Ethiopian Fiscal Year (Jul..Jun) for a milestone month.
 * Jul-Dec YYYY -> EFY (YYYY - 7); Jan-Jun YYYY -> EFY (YYYY - 8).
 */
export function canonicalizeMilestoneEfy(rawEfy?: string, canonicalMonth?: string): string {
  if (canonicalMonth) {
    const rank = parseProgressPlanMonthRank(canonicalMonth, rawEfy);
    if (rank > 0) {
      const totalMonths = Math.floor(rank / 100) - 1;
      const year = Math.floor(totalMonths / 12);
      const monthIdx = totalMonths % 12;
      if (year >= 1900 && year <= 2100 && monthIdx >= 0 && monthIdx < 12) {
        return String(monthIdx >= 6 ? year - 7 : year - 8);
      }
    }
  }
  const cleaned = (rawEfy || '').replace(/^efy\s*/i, '').trim();
  if (cleaned && !isGenericMilestonePeriod(cleaned)) {
    return cleaned;
  }
  return '2017';
}

/**
 * Maps any month or quarter input strictly to one of the four 3-month EFY quarters
 * (starting in July and ending in June), formatted as "FirstMonth YYYY-LastMonth YYYY":
 * - Q1: July YYYY-September YYYY
 * - Q2: October YYYY-December YYYY
 * - Q3: January YYYY-March YYYY
 * - Q4: April YYYY-June YYYY
 */
export function formatThreeMonthEfyQuarter(gregYear: number, gregMonthIdx: number): string {
  if (gregMonthIdx >= 6 && gregMonthIdx <= 8) return `July ${gregYear}-September ${gregYear}`;
  if (gregMonthIdx >= 9 && gregMonthIdx <= 11) return `October ${gregYear}-December ${gregYear}`;
  if (gregMonthIdx >= 0 && gregMonthIdx <= 2) return `January ${gregYear}-March ${gregYear}`;
  return `April ${gregYear}-June ${gregYear}`;
}

export function canonicalizeMilestoneQuarter(
  rawQuarter?: string,
  canonicalMonth?: string,
  canonicalEfy?: string
): string {
  // 1. Always derive the exact 3-month July-June EFY quarter from the milestone's calendar month when valid
  if (canonicalMonth) {
    const rankFromMonth = parseProgressPlanMonthRank(canonicalMonth, canonicalEfy);
    if (rankFromMonth > 0) {
      const totalMonths = Math.floor(rankFromMonth / 100) - 1;
      const refYear = Math.floor(totalMonths / 12);
      const refMonthIdx = totalMonths % 12;
      if (refYear >= 1900 && refYear <= 2100 && refMonthIdx >= 0 && refMonthIdx < 12) {
        return formatThreeMonthEfyQuarter(refYear, refMonthIdx);
      }
    }
  }

  // 2. Fallback: parse rawQuarter string and snap it to the 3-month July-June EFY quarter
  const qStr = (rawQuarter || '').trim();
  if (qStr && !isGenericMilestonePeriod(qStr)) {
    const tokenRegex =
      /\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)(?:\s*['’-]?\s*((?:19|20)?\d{2}))?\b/gi;
    const matches = Array.from(qStr.matchAll(tokenRegex));
    const y4 = qStr.match(/\b((?:19|20)\d{2})\b/);
    const efyNum = parseInt((canonicalEfy || '').replace(/^efy\s*/i, ''), 10);
    const defaultYear = y4 ? parseInt(y4[1], 10) : !isNaN(efyNum) ? efyNum + 7 : 2024;

    if (matches.length > 0) {
      const targetMatch = matches[matches.length - 1];
      const mIdx = MONTH_TOKEN_TO_INDEX[targetMatch[1].toLowerCase()];
      const rawY = targetMatch[2];
      const parsedY = rawY
        ? (parseInt(rawY, 10) < 100 ? 2000 + parseInt(rawY, 10) : parseInt(rawY, 10))
        : defaultYear;
      if (mIdx !== undefined) {
        return formatThreeMonthEfyQuarter(parsedY, mIdx);
      }
    }

    const qNumMatch = qStr.match(/\bQ([1-4])\b/i);
    if (qNumMatch) {
      const qNum = parseInt(qNumMatch[1], 10);
      const explicitEfy = qStr.match(/\befy\s*(\d{4})\b/i);
      const resolvedEfy = explicitEfy
        ? parseInt(explicitEfy[1], 10)
        : !isNaN(efyNum)
        ? efyNum
        : 2017;
      const yr1 = resolvedEfy + 7;
      const yr2 = yr1 + 1;
      if (qNum === 1) return `July ${yr1}-September ${yr1}`;
      if (qNum === 2) return `October ${yr1}-December ${yr1}`;
      if (qNum === 3) return `January ${yr2}-March ${yr2}`;
      return `April ${yr2}-June ${yr2}`;
    }
  }

  return 'July 2024-September 2024';
}

export interface PortfolioMilestonePeriodSelectorProps {
  title?: string;
  variant?: 'portfolio' | 'performance';
  activeMonthLabel: string;
  activeQuarterLabel: string;
  activeEfyLabel: string;
  monthOptions: string[];
  quarterOptions: string[];
  efyOptions: string[];
  onSelectMonth: (monthLabel: string) => void;
  onSelectQuarter: (quarterLabel: string) => void;
  onSelectEfy: (efyLabel: string) => void;
}

export const PortfolioMilestonePeriodSelector: React.FC<PortfolioMilestonePeriodSelectorProps> = ({
  title = 'Select Portfolio Milestone Period:',
  variant = 'portfolio',
  activeMonthLabel,
  activeQuarterLabel,
  activeEfyLabel,
  monthOptions,
  quarterOptions,
  efyOptions,
  onSelectMonth,
  onSelectQuarter,
  onSelectEfy,
}) => {
  // Defensive deduplication to guarantee zero redundant monthly, quarterly, or EFY items
  const distinctMonths = useMemo(() => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of monthOptions) {
      const label = canonicalizeMilestoneMonth(raw) || raw.trim();
      if (!label) continue;
      const key = getCanonicalProgressPlanMonthKey(label);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(label);
      }
    }
    return result;
  }, [monthOptions]);

  const distinctQuarters = useMemo(() => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of quarterOptions) {
      const label = canonicalizeMilestoneQuarter(raw);
      const key = label.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(label);
      }
    }
    return result;
  }, [quarterOptions]);

  const distinctEfys = useMemo(() => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of efyOptions) {
      const clean = raw.replace(/^efy\s*/i, '').trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        result.push(clean);
      }
    }
    return result;
  }, [efyOptions]);

  const containerClasses =
    variant === 'performance'
      ? 'flex flex-wrap items-center justify-between gap-3 p-3 bg-indigo-50/40 dark:bg-slate-800/40 rounded-xl border border-indigo-100 dark:border-slate-800'
      : 'flex flex-wrap items-center justify-between gap-3 p-3 bg-white dark:bg-slate-850 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs';

  const fieldClasses =
    variant === 'performance'
      ? 'flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1'
      : 'flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1';

  return (
    <div className={containerClasses}>
      <div className="flex items-center gap-2">
        <CalendarClock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
        <span className="text-xs font-extrabold text-slate-700 dark:text-zinc-200 uppercase tracking-wider">
          {title}
        </span>
      </div>
      <div className="flex items-center gap-3 flex-wrap text-2xs font-bold">
        <label className={fieldClasses}>
          <span className="text-slate-400 dark:text-zinc-400 font-extrabold uppercase text-[9px]">Month:</span>
          <select
            aria-label="Milestone Month"
            value={activeMonthLabel}
            onChange={(e) => onSelectMonth(e.target.value)}
            className="bg-transparent text-slate-850 dark:text-zinc-100 outline-none cursor-pointer text-2xs"
          >
            {distinctMonths.map((m) => (
              <option key={m} value={m} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-white">
                {m}
              </option>
            ))}
          </select>
        </label>

        <label className={fieldClasses}>
          <span className="text-slate-400 dark:text-zinc-400 font-extrabold uppercase text-[9px]">Quarter:</span>
          <select
            aria-label="Milestone Quarter"
            value={activeQuarterLabel}
            onChange={(e) => onSelectQuarter(e.target.value)}
            className="bg-transparent text-slate-850 dark:text-zinc-100 outline-none cursor-pointer text-2xs"
          >
            {distinctQuarters.map((q) => (
              <option key={q} value={q} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-white">
                {q}
              </option>
            ))}
          </select>
        </label>

        <label className={fieldClasses}>
          <span className="text-slate-400 dark:text-zinc-400 font-extrabold uppercase text-[9px]">EFY Year:</span>
          <select
            aria-label="Milestone EFY Year"
            value={activeEfyLabel}
            onChange={(e) => onSelectEfy(e.target.value)}
            className="bg-transparent text-slate-850 dark:text-zinc-100 outline-none cursor-pointer text-2xs"
          >
            {distinctEfys.map((efy) => (
              <option key={efy} value={efy} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-white">
                EFY {efy}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
};
