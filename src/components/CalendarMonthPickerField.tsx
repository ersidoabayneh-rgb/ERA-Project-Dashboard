import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { parseProgressPlanMonthRank } from '../lib/monthlySync';
import { formatThreeMonthEfyQuarter } from './PortfolioMilestonePeriodSelector';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const CALENDAR_QUARTER_ROWS: Array<{
  quarterTag: string;
  rangeLabel: (year: number) => string;
  months: Array<{ index: number; short: string }>;
}> = [
  {
    quarterTag: 'Q3',
    rangeLabel: (y) => `January ${y}-March ${y}`,
    months: [
      { index: 0, short: 'Jan' },
      { index: 1, short: 'Feb' },
      { index: 2, short: 'Mar' }
    ]
  },
  {
    quarterTag: 'Q4',
    rangeLabel: (y) => `April ${y}-June ${y}`,
    months: [
      { index: 3, short: 'Apr' },
      { index: 4, short: 'May' },
      { index: 5, short: 'Jun' }
    ]
  },
  {
    quarterTag: 'Q1',
    rangeLabel: (y) => `July ${y}-September ${y}`,
    months: [
      { index: 6, short: 'Jul' },
      { index: 7, short: 'Aug' },
      { index: 8, short: 'Sep' }
    ]
  },
  {
    quarterTag: 'Q2',
    rangeLabel: (y) => `October ${y}-December ${y}`,
    months: [
      { index: 9, short: 'Oct' },
      { index: 10, short: 'Nov' },
      { index: 11, short: 'Dec' }
    ]
  }
];

function parseMonthYearFromValue(
  value: string,
  efyHint?: string
): { year: number; monthIndex: number } | null {
  if (!value || !/\d/.test(value)) return null;
  const rank = parseProgressPlanMonthRank(value, efyHint);
  if (rank <= 0) return null;
  const totalMonths = Math.floor(rank / 100) - 1;
  const year = Math.floor(totalMonths / 12);
  const monthIndex = totalMonths % 12;
  if (year < 1900 || year > 2100 || monthIndex < 0 || monthIndex >= 12) return null;
  return { year, monthIndex };
}

export interface CalendarMonthPickResult {
  monthLabel: string;
  quarterLabel: string;
  efyLabel: string;
  year: number;
  monthIndex: number;
}

interface CalendarMonthPickerFieldProps {
  value: string;
  efyHint?: string;
  disabled?: boolean;
  placeholder?: string;
  inputClassName?: string;
  buttonClassName?: string;
  onTextChange: (nextMonthLabel: string) => void;
  onPickCalendarMonth: (result: CalendarMonthPickResult) => void;
}

export const CalendarMonthPickerField: React.FC<CalendarMonthPickerFieldProps> = ({
  value,
  efyHint = 'EFY 2017',
  disabled = false,
  placeholder = "e.g. Sep '24",
  inputClassName = '',
  buttonClassName = '',
  onTextChange,
  onPickCalendarMonth
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const parsedCurrent = useMemo(() => parseMonthYearFromValue(value, efyHint), [value, efyHint]);

  const [isOpen, setIsOpen] = useState(false);
  const [displayYear, setDisplayYear] = useState<number>(() => parsedCurrent?.year ?? new Date().getFullYear());

  useEffect(() => {
    if (isOpen && parsedCurrent?.year) {
      setDisplayYear(parsedCurrent.year);
    }
  }, [isOpen, parsedCurrent?.year]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const selectCalendarMonth = (year: number, monthIndex: number) => {
    const shortYear = String(year).slice(-2);
    const monthLabel = `${SHORT_MONTHS[monthIndex]} '${shortYear}`;
    const quarterLabel = formatThreeMonthEfyQuarter(year, monthIndex);
    const efyNum = monthIndex >= 6 ? year - 7 : year - 8;
    const usesEfyPrefix = /^\s*efy\b/i.test(efyHint) || !efyHint.trim();
    const efyLabel = usesEfyPrefix ? `EFY ${efyNum}` : String(efyNum);

    onPickCalendarMonth({
      monthLabel,
      quarterLabel,
      efyLabel,
      year,
      monthIndex
    });
    setIsOpen(false);
  };

  const now = new Date();

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5 w-full">
      <input
        type="text"
        value={value}
        disabled={disabled}
        onChange={(e) => onTextChange(e.target.value)}
        className={inputClassName}
        placeholder={placeholder}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setDisplayYear(parsedCurrent?.year ?? new Date().getFullYear());
          setIsOpen((prev) => !prev);
        }}
        title="Select month from calendar"
        aria-label="Select month from calendar"
        aria-expanded={isOpen}
        className={
          buttonClassName ||
          `shrink-0 p-1.5 rounded-lg border transition flex items-center justify-center ${
            disabled
              ? 'bg-slate-100 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-300 dark:text-slate-600 cursor-not-allowed'
              : isOpen
              ? 'bg-blue-600 border-blue-600 text-white shadow-xs cursor-pointer'
              : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer'
          }`
        }
      >
        <Calendar className="w-3.5 h-3.5" />
      </button>

      {isOpen && !disabled && (
        <div
          className="absolute left-0 top-full mt-1.5 z-50 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2.5 animate-in fade-in zoom-in-95"
          role="dialog"
          aria-label="Month Calendar Picker"
        >
          {/* Year Navigation Header */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setDisplayYear((y) => Math.max(1990, y - 1))}
              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
              title="Previous Year"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-center">
              <div className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                {displayYear}
              </div>
              <div className="text-[10px] font-semibold text-slate-400">
                Select Month (Auto-adjusts Quarter &amp; EFY)
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDisplayYear((y) => Math.min(2099, y + 1))}
              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
              title="Next Year"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Quarter-aligned 4x3 Month Grid */}
          <div className="space-y-1.5">
            {CALENDAR_QUARTER_ROWS.map((row) => (
              <div key={row.quarterTag} className="space-y-1">
                <div className="flex items-center justify-between px-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  <span>{row.quarterTag}</span>
                  <span>{row.rangeLabel(displayYear)}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {row.months.map((m) => {
                    const isSelected =
                      parsedCurrent?.year === displayYear && parsedCurrent?.monthIndex === m.index;
                    const isTodayMonth =
                      now.getFullYear() === displayYear && now.getMonth() === m.index;
                    return (
                      <button
                        key={m.short}
                        type="button"
                        onClick={() => selectCalendarMonth(displayYear, m.index)}
                        className={`py-1.5 px-2 rounded-xl text-xs font-bold transition cursor-pointer border ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : isTodayMonth
                            ? 'bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50'
                            : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200/70 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {m.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Footer: Quick Current Month Selection */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px]">
            <button
              type="button"
              onClick={() => selectCalendarMonth(now.getFullYear(), now.getMonth())}
              className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-black uppercase tracking-wide transition cursor-pointer"
            >
              This Month ({SHORT_MONTHS[now.getMonth()]} &apos;{String(now.getFullYear()).slice(-2)})
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="px-2 py-1 rounded-lg text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CalendarMonthPickerField;
