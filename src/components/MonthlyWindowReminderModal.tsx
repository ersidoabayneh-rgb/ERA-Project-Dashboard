import React, { useEffect } from 'react';
import {
  Bell,
  Clock,
  ClipboardCheck,
  FileBarChart2,
  Award,
  ArrowRight,
  CheckCircle2,
  X,
  Calendar,
} from 'lucide-react';
import { Project } from '../types';
import {
  MonthlyReminderWindowInfo,
  getMonthlyTasksChecklist,
} from '../lib/monthlyReminderWindow';

interface MonthlyWindowReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
  windowInfo: MonthlyReminderWindowInfo;
  onNavigate?: (tabId: string) => void;
}

export default function MonthlyWindowReminderModal({
  isOpen,
  onClose,
  project,
  windowInfo,
  onNavigate,
}: MonthlyWindowReminderModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const checklist = getMonthlyTasksChecklist(project, windowInfo);
  const pad = (n: number) => String(n).padStart(2, '0');
  const { countdown } = windowInfo;

  const handleGoTo = (tabId: string) => {
    onClose();
    if (onNavigate) {
      onNavigate(tabId);
    }
  };

  const reminderItems = [
    {
      id: 'kpi',
      tabId: 'kpiEditor',
      title: 'Monthly KPI Evaluation & Update Window',
      subtitle: `Target Cycle: ${windowInfo.monthKey} (${windowInfo.monthFullName})`,
      description: `Review scores, update indicator weights, and finalize the ${windowInfo.monthKey} KPI scorecard before the 10-day window closes on ${windowInfo.windowEndFormatted}.`,
      ctaLabel: 'Open KPI Evaluation',
      icon: ClipboardCheck,
      iconColor: 'text-amber-600 dark:text-amber-400',
      iconBg: 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800',
      status: checklist.kpi,
    },
    {
      id: 'statusReport',
      tabId: 'progressPlanEditor',
      title: 'Monthly Status Report',
      subtitle: `Reporting Month: ${windowInfo.monthFullName}`,
      description: `Update Contractor Program Schedule, ERA Approved Milestone Plan, and Actual Km progress, then archive the ${windowInfo.monthFullName} Monthly Status Report.`,
      ctaLabel: 'Open Monthly Status Report',
      icon: FileBarChart2,
      iconColor: 'text-blue-600 dark:text-blue-400',
      iconBg: 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800',
      status: checklist.statusReport,
    },
    {
      id: 'consultantEval',
      tabId: 'consultant',
      title: 'Monthly Supervision Consultant Performance Evaluation',
      subtitle: `Evaluation Period: ${windowInfo.monthFullName}`,
      description: `Complete the monthly Supervision Consultant SLA turnaround audit and 5-Dimension Performance Evaluation Criteria for ${windowInfo.monthFullName}.`,
      ctaLabel: 'Open Consultant Evaluation',
      icon: Award,
      iconColor: 'text-indigo-600 dark:text-indigo-400',
      iconBg: 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800',
      status: checklist.consultantEvaluation,
    },
  ];

  const completedCount = [
    checklist.kpi.isCompleted,
    checklist.statusReport.isCompleted,
    checklist.consultantEvaluation.isCompleted,
  ].filter(Boolean).length;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="monthly-reminder-modal-title"
    >
      <div
        className="w-full max-w-3xl bg-white dark:bg-slate-900 border-2 border-amber-400 dark:border-amber-600 rounded-2xl shadow-2xl overflow-hidden my-auto text-slate-800 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Official Reminder Header */}
        <div className="bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-amber-500/20 dark:from-amber-950/70 dark:via-orange-950/50 dark:to-amber-950/70 border-b border-amber-300/70 dark:border-amber-800/70 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500 text-white shadow-sm shrink-0 mt-0.5">
                <Bell className="w-5 h-5 animate-bounce" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-600 text-white">
                    {windowInfo.isWindowActive
                      ? windowInfo.isEndOfMonthDay
                        ? 'End-of-Month Window Active • 10 Days'
                        : `Window Active • Day ${windowInfo.dayOfWindow} of 10 (${windowInfo.daysRemaining}d Left)`
                      : 'Monthly Window Schedule Preview'}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/80 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-mono">
                    {project.name}
                  </span>
                </div>
                <h2
                  id="monthly-reminder-modal-title"
                  className="text-sm sm:text-base font-black text-amber-950 dark:text-amber-100 uppercase tracking-tight"
                >
                  OFFICIAL REMINDER: MONTHLY KPI EVALUATION &amp; UPDATE WINDOW ACTIVE
                </h2>
                <p className="text-xs text-amber-900/90 dark:text-amber-200/90 font-medium">
                  End-of-month to 10-day reporting cycle for{' '}
                  <strong>{windowInfo.monthFullName} ({windowInfo.monthKey})</strong> — covers Monthly KPI Evaluation, Monthly Status Report, and Monthly Supervision Consultant Performance Evaluation.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-amber-900/70 hover:text-amber-950 dark:text-amber-300 dark:hover:text-white hover:bg-amber-200/60 dark:hover:bg-amber-900/50 transition cursor-pointer shrink-0"
              aria-label="Close reminder popup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Window Countdown & Dates Strip */}
          <div className="mt-3.5 pt-3 border-t border-amber-300/50 dark:border-amber-800/50 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-3 text-amber-900 dark:text-amber-200 font-semibold">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                Window: <strong>{windowInfo.windowStartFormatted}</strong> &rarr;{' '}
                <strong>{windowInfo.windowEndFormatted}</strong>
              </span>
              <span className="hidden sm:inline text-amber-500">•</span>
              <span>
                Progress: <strong>{completedCount} of 3 Completed</strong>
              </span>
            </div>

            {windowInfo.isWindowActive && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 text-amber-300 font-mono text-[11px] font-bold shadow-2xs">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  Closes in {countdown.days}d {pad(countdown.hours)}h {pad(countdown.minutes)}m {pad(countdown.seconds)}s
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 3 Monthly Mandatory Submission & Evaluation Cards */}
        <div className="p-4 sm:p-5 space-y-3 bg-slate-50/60 dark:bg-slate-900/60">
          {reminderItems.map((item, index) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className={`p-3.5 sm:p-4 rounded-xl border bg-white dark:bg-slate-800 shadow-2xs transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  item.status.isCompleted
                    ? 'border-emerald-200 dark:border-emerald-800/70'
                    : 'border-slate-200 dark:border-slate-700/70 hover:border-amber-300 dark:hover:border-amber-700'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className={`p-2 rounded-xl border shrink-0 ${item.iconBg}`}>
                    <Icon className={`w-5 h-5 ${item.iconColor}`} />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        {index + 1}. {item.title}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                          item.status.isCompleted
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                        }`}
                      >
                        {item.status.isCompleted ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {item.status.statusLabel}
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {item.subtitle}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>

                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => handleGoTo(item.tabId)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shrink-0 cursor-pointer whitespace-nowrap ${
                      item.status.isCompleted
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-slate-200'
                        : 'bg-amber-600 hover:bg-amber-700 text-white shadow-xs'
                    }`}
                  >
                    <span>{item.ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Authorized Roles: ERA Approver · ERA Editor · PMO Admin · Directorate Admin · CPM Admin · Supervision Consultant
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-bold text-xs transition cursor-pointer self-end sm:self-auto"
          >
            Acknowledge &amp; Close
          </button>
        </div>
      </div>
    </div>
  );
}
