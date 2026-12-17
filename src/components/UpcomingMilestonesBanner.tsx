import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Clock,
  ShieldAlert,
  X
} from 'lucide-react';
import { UpcomingMilestoneDeadline } from '../lib/upcomingMilestones';

interface UpcomingMilestonesBannerProps {
  projectId: string;
  deadlines: UpcomingMilestoneDeadline[];
  onNavigateTab?: (tabId: string) => void;
  onOpenDlpRegister?: () => void;
  onOpenMonthlyReminder?: () => void;
}

export const UpcomingMilestonesBanner: React.FC<UpcomingMilestonesBannerProps> = ({
  projectId,
  deadlines,
  onNavigateTab,
  onOpenDlpRegister,
  onOpenMonthlyReminder
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [dismissedForProject, setDismissedForProject] = useState<string | null>(null);

  const todayStamp = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const dismissKey = `era_upcoming_milestones_dismissed_${projectId}_${todayStamp}`;

  const isDismissed = useMemo(() => {
    if (dismissedForProject === dismissKey) return true;
    try {
      return sessionStorage.getItem(dismissKey) === 'true';
    } catch {
      return false;
    }
  }, [dismissedForProject, dismissKey]);

  if (deadlines.length === 0 || isDismissed) {
    return null;
  }

  const urgentCount = deadlines.filter(d => d.urgency === 'critical').length;
  const warningCount = deadlines.filter(d => d.urgency === 'warning').length;
  const hasCritical = urgentCount > 0;
  const hasWarning = !hasCritical && warningCount > 0;
  const nearest = deadlines[0];

  const visibleItems = isExpanded ? deadlines : deadlines.slice(0, 3);
  const hiddenCount = Math.max(0, deadlines.length - 3);

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(dismissKey, 'true');
    } catch {
      // Ignore storage failures in restricted contexts
    }
    setDismissedForProject(dismissKey);
  };

  const handleItemAction = (item: UpcomingMilestoneDeadline) => {
    if (item.actionType === 'dlp_register' && onOpenDlpRegister) {
      onOpenDlpRegister();
      return;
    }
    if (item.actionType === 'monthly_reminder' && onOpenMonthlyReminder) {
      onOpenMonthlyReminder();
      return;
    }
    if (item.tabTarget && onNavigateTab) {
      onNavigateTab(item.tabTarget);
    }
  };

  const bannerShellClass = hasCritical
    ? 'border-l-4 border-rose-500 bg-gradient-to-r from-rose-50/90 via-amber-50/40 to-white dark:from-rose-950/35 dark:via-slate-900 dark:to-slate-900 border border-rose-200/80 dark:border-rose-900/60'
    : hasWarning
      ? 'border-l-4 border-amber-500 bg-gradient-to-r from-amber-50/90 via-orange-50/30 to-white dark:from-amber-950/35 dark:via-slate-900 dark:to-slate-900 border border-amber-200/80 dark:border-amber-900/60'
      : 'border-l-4 border-blue-600 bg-gradient-to-r from-blue-50/90 via-indigo-50/30 to-white dark:from-blue-950/35 dark:via-slate-900 dark:to-slate-900 border border-blue-200/80 dark:border-blue-900/60';

  const iconWrapClass = hasCritical
    ? 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800'
    : hasWarning
      ? 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800'
      : 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/70 dark:text-blue-300 dark:border-blue-800';

  return (
    <section
      aria-label="Upcoming Milestone Deadlines within 30 Days"
      className={`${bannerShellClass} rounded-xl p-3 shadow-xs mb-2.5`}
    >
      {/* Banner Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`p-1.5 rounded-lg border shrink-0 ${iconWrapClass}`}>
            {hasCritical ? (
              <ShieldAlert className="w-4 h-4" />
            ) : (
              <CalendarClock className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white">
                Upcoming Milestone Deadlines (Next 30 Days)
              </h2>
              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-900 text-white dark:bg-slate-700 tabular-nums">
                {deadlines.length} Active
              </span>
              {urgentCount > 0 && (
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-600 text-white tabular-nums">
                  {urgentCount} Urgent (≤7d)
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
              Next due: <strong className="font-semibold text-slate-900 dark:text-white">{nearest.title}</strong> on{' '}
              <span className="font-mono font-semibold">{nearest.dueDateLabel}</span>{' '}
              ({nearest.daysRemaining === 0 ? 'Due Today' : `in ${nearest.daysRemaining} day${nearest.daysRemaining === 1 ? '' : 's'}`})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setIsExpanded(prev => !prev)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
            >
              <span>{isExpanded ? 'Show Fewer' : `View All (${deadlines.length})`}</span>
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            className="p-1 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-white/80 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition cursor-pointer"
            title="Dismiss reminder banner for today"
            aria-label="Dismiss upcoming milestone deadlines banner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Milestone Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {visibleItems.map(item => {
          const badgeStyles =
            item.urgency === 'critical'
              ? 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
              : item.urgency === 'warning'
                ? 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                : 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';

          const countdownText =
            item.daysRemaining === 0
              ? 'DUE TODAY'
              : item.daysRemaining === 1
                ? '1 DAY LEFT'
                : `${item.daysRemaining} DAYS LEFT`;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleItemAction(item)}
              className="text-left bg-white/95 dark:bg-slate-900/90 hover:bg-white dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 rounded-lg p-2.5 shadow-2xs transition flex flex-col justify-between gap-1.5 cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                  {item.category}
                </span>
                <span className={`text-[9.5px] font-black uppercase px-1.5 py-0.5 rounded border tabular-nums shrink-0 ${badgeStyles}`}>
                  {countdownText}
                </span>
              </div>

              <div className="min-w-0">
                <div className="text-[11px] font-extrabold text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                  {item.title}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {item.subtitle}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800 text-[10px]">
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700 dark:text-slate-300">
                  <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>{item.dueDateLabel}</span>
                </span>
                <span className="inline-flex items-center gap-0.5 font-bold text-blue-600 dark:text-blue-400 opacity-80 group-hover:opacity-100">
                  <span>Open</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
