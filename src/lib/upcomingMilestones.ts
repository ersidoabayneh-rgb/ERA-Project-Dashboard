import { Project, isProjectClosed } from '../types';
import { addDaysToDate, getOriginalCompletionDate, getRevisedCompletionDate, parseLocalDate } from './dateUtils';
import { getProjectDlpInfo } from './dlpUtils';
import { getMonthlyReminderWindow } from './monthlyReminderWindow';

export type MilestoneUrgency = 'critical' | 'warning' | 'upcoming';

export type MilestoneCategory =
  | 'CPM Milestone'
  | 'Schedule Deliverable'
  | 'Contract Completion'
  | 'Security Guarantee'
  | 'IPC Payment Due'
  | 'DLP & Defects'
  | 'Monthly Reporting';

export interface UpcomingMilestoneDeadline {
  id: string;
  title: string;
  subtitle: string;
  category: MilestoneCategory;
  dueDate: Date;
  dueDateLabel: string;
  daysRemaining: number;
  urgency: MilestoneUrgency;
  tabTarget?: string;
  actionType?: 'tab' | 'dlp_register' | 'monthly_reminder';
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function calcDaysBetween(fromDay: Date, toDay: Date): number {
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.round((toDay.getTime() - fromDay.getTime()) / msPerDay);
}

function formatDueDate(d: Date): string {
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

function resolveUrgency(daysRemaining: number, isCriticalFlag: boolean = false): MilestoneUrgency {
  if (daysRemaining <= 7 || (isCriticalFlag && daysRemaining <= 14)) return 'critical';
  if (daysRemaining <= 15) return 'warning';
  return 'upcoming';
}

export function getUpcomingMilestoneDeadlines(
  project: Project,
  now: Date = new Date(),
  horizonDays: number = 30
): UpcomingMilestoneDeadline[] {
  const today = startOfLocalDay(now);
  const items: UpcomingMilestoneDeadline[] = [];
  const isClosed = isProjectClosed(project.status);
  const isCompleted = project.status === 'Completed' || project.status === 'Completed and Closed';
  const isTerminated = project.status === 'Terminated' || project.status === 'Terminated and Closed';

  if (isClosed || isTerminated) {
    return [];
  }

  // 1. Work Program / CPM Activities & Milestones
  if (!isCompleted && Array.isArray(project.workProgram)) {
    project.workProgram.forEach((act, idx) => {
      if (!act.finish) return;
      const finishDate = parseLocalDate(act.finish);
      if (!finishDate) return;
      const finishDay = startOfLocalDay(finishDate);
      const daysRemaining = calcDaysBetween(today, finishDay);
      if (daysRemaining >= 0 && daysRemaining <= horizonDays) {
        const isMilestone = act.duration === 0 || /milestone/i.test(act.name || '');
        const category: MilestoneCategory = isMilestone || act.critical ? 'CPM Milestone' : 'Schedule Deliverable';
        items.push({
          id: `wp_${act.id || idx}`,
          title: act.name || `Activity ${act.id || idx + 1}`,
          subtitle: act.critical
            ? `Critical Path${act.id ? ` • ID ${act.id}` : ''}`
            : `Work Program${act.duration === 0 ? ' Milestone' : ` (${act.duration}d)`}`,
          category,
          dueDate: finishDay,
          dueDateLabel: formatDueDate(finishDay),
          daysRemaining,
          urgency: resolveUrgency(daysRemaining, Boolean(act.critical || isMilestone)),
          tabTarget: 'workProgram',
          actionType: 'tab'
        });
      }
    });
  }

  // 2. Contract Completion Deadlines (Original & Revised)
  if (!isCompleted && project.startDate) {
    const revDate = getRevisedCompletionDate(
      project.startDate,
      project.origDays,
      project.eotDays || 0,
      project.interimEotDays || 0
    );
    const origDate = getOriginalCompletionDate(project.startDate, project.origDays);

    if (revDate) {
      const revDay = startOfLocalDay(revDate);
      const daysRemaining = calcDaysBetween(today, revDay);
      if (daysRemaining >= 0 && daysRemaining <= horizonDays) {
        const hasEot = (project.eotDays || 0) + (project.interimEotDays || 0) > 0;
        items.push({
          id: 'contract_rev_completion',
          title: hasEot ? 'Revised Contract Completion Deadline' : 'Contract Completion Deadline',
          subtitle: hasEot
            ? `Includes +${(project.eotDays || 0) + (project.interimEotDays || 0)}d EOT`
            : 'Original Contract Schedule',
          category: 'Contract Completion',
          dueDate: revDay,
          dueDateLabel: formatDueDate(revDay),
          daysRemaining,
          urgency: resolveUrgency(daysRemaining, true),
          tabTarget: 'workProgram',
          actionType: 'tab'
        });
      }
    }

    if (origDate && (!revDate || startOfLocalDay(origDate).getTime() !== startOfLocalDay(revDate).getTime())) {
      const origDay = startOfLocalDay(origDate);
      const daysRemaining = calcDaysBetween(today, origDay);
      if (daysRemaining >= 0 && daysRemaining <= horizonDays) {
        items.push({
          id: 'contract_orig_completion',
          title: 'Original Contract Completion Milestone',
          subtitle: 'Baseline Contract Term',
          category: 'Contract Completion',
          dueDate: origDay,
          dueDateLabel: formatDueDate(origDay),
          daysRemaining,
          urgency: resolveUrgency(daysRemaining, false),
          tabTarget: 'workProgram',
          actionType: 'tab'
        });
      }
    }
  }

  // 3. Bank Guarantees / Bonds Expiry Deadlines
  if (Array.isArray(project.bonds)) {
    project.bonds.forEach((bond, idx) => {
      const st = (bond.status || '').toLowerCase();
      if (st.includes('recover') || st.includes('return') || st === 'n/a' || st === 'expired') return;
      if (!bond.expireDate) return;
      const expDate = parseLocalDate(bond.expireDate);
      if (!expDate) return;
      const expDay = startOfLocalDay(expDate);
      const daysRemaining = calcDaysBetween(today, expDay);
      if (daysRemaining >= 0 && daysRemaining <= horizonDays) {
        items.push({
          id: `bond_${bond.sno ?? idx}_${bond.expireDate}`,
          title: `${bond.type || 'Bank Guarantee'} Expiry`,
          subtitle: bond.bank ? `Issuer: ${bond.bank}` : 'Contractor Security Guarantee',
          category: 'Security Guarantee',
          dueDate: expDay,
          dueDateLabel: formatDueDate(expDay),
          daysRemaining,
          urgency: resolveUrgency(daysRemaining, true),
          tabTarget: 'bonds',
          actionType: 'tab'
        });
      }
    });
  }

  // 4. FIDIC 56-Day IPC Payment Deadlines
  if (Array.isArray(project.ipcTracker)) {
    project.ipcTracker.forEach((ipc, idx) => {
      const etbSt = ipc.statusEtb || ipc.status;
      const usdSt = ipc.statusUsd || ipc.status;
      const hasUnpaidEtb = etbSt === 'Unpaid' || etbSt === 'Partially Paid';
      const hasUnpaidUsd = usdSt === 'Unpaid' || usdSt === 'Partially Paid';
      if (!hasUnpaidEtb && !hasUnpaidUsd) return;
      if (!ipc.submissionDate) return;
      const subDate = parseLocalDate(ipc.submissionDate);
      if (!subDate) return;
      const dueDate = startOfLocalDay(addDaysToDate(subDate, 56));
      const daysRemaining = calcDaysBetween(today, dueDate);
      if (daysRemaining >= 0 && daysRemaining <= horizonDays) {
        items.push({
          id: `ipc_due_${ipc.id || idx}`,
          title: `${ipc.paymentNo || `IPC #${idx + 1}`} 56-Day Payment Cutoff`,
          subtitle: `Submitted ${formatDueDate(subDate)} • FIDIC Cl. 14.7`,
          category: 'IPC Payment Due',
          dueDate,
          dueDateLabel: formatDueDate(dueDate),
          daysRemaining,
          urgency: resolveUrgency(daysRemaining, true),
          tabTarget: 'seriesEditor',
          actionType: 'tab'
        });
      }
    });
  }

  // 5. DLP End & Open Defect Rectification Deadlines
  if (isCompleted) {
    const dlpInfo = getProjectDlpInfo(project, now);
    if (!dlpInfo.isExpired && dlpInfo.daysRemaining >= 0 && dlpInfo.daysRemaining <= horizonDays) {
      const endDay = startOfLocalDay(dlpInfo.endDate);
      items.push({
        id: 'dlp_end_milestone',
        title: 'Defect Liability Period (DLP) End',
        subtitle: `FAC Eligibility • ${dlpInfo.dlpDays}-day DLP term`,
        category: 'DLP & Defects',
        dueDate: endDay,
        dueDateLabel: formatDueDate(endDay),
        daysRemaining: dlpInfo.daysRemaining,
        urgency: resolveUrgency(dlpInfo.daysRemaining, true),
        actionType: 'dlp_register'
      });
    }
  }

  if (Array.isArray(project.dlpDefects)) {
    project.dlpDefects.forEach((defect, idx) => {
      const st = (defect.status || '').toLowerCase();
      if (st === 'closed' || st === 'verified') return;
      if (!defect.targetRectificationDate) return;
      const targetDate = parseLocalDate(defect.targetRectificationDate);
      if (!targetDate) return;
      const targetDay = startOfLocalDay(targetDate);
      const daysRemaining = calcDaysBetween(today, targetDay);
      if (daysRemaining >= 0 && daysRemaining <= horizonDays) {
        items.push({
          id: `dlp_defect_${defect.id || idx}`,
          title: `Defect Rectification: ${defect.title || defect.locationStation || `Defect #${idx + 1}`}`,
          subtitle: `Severity: ${defect.severity || 'Standard'}`,
          category: 'DLP & Defects',
          dueDate: targetDay,
          dueDateLabel: formatDueDate(targetDay),
          daysRemaining,
          urgency: resolveUrgency(daysRemaining, defect.severity === 'Critical'),
          actionType: 'dlp_register'
        });
      }
    });
  }

  // 6. Monthly KPI & Status Reporting Window Deadline
  if (!isCompleted) {
    const winInfo = getMonthlyReminderWindow(now);
    const targetDate = startOfLocalDay(winInfo.isWindowActive ? winInfo.windowEnd : winInfo.windowStart);
    const daysRemaining = calcDaysBetween(today, targetDate);
    if (daysRemaining >= 0 && daysRemaining <= horizonDays) {
      items.push({
        id: `monthly_reporting_${winInfo.monthYYYYMM}_${winInfo.isWindowActive ? 'close' : 'open'}`,
        title: winInfo.isWindowActive
          ? `${winInfo.monthFullName} Monthly Reporting Cutoff`
          : `${winInfo.monthFullName} Reporting Window Opens`,
        subtitle: winInfo.isWindowActive
          ? 'KPIs, Status & Consultant Evaluation submission due'
          : `Submission window: ${winInfo.windowStartFormatted} – ${winInfo.windowEndFormatted}`,
        category: 'Monthly Reporting',
        dueDate: targetDate,
        dueDateLabel: formatDueDate(targetDate),
        daysRemaining,
        urgency: resolveUrgency(daysRemaining, winInfo.isWindowActive),
        actionType: 'monthly_reminder'
      });
    }
  }

  const urgencyRank: Record<MilestoneUrgency, number> = {
    critical: 0,
    warning: 1,
    upcoming: 2
  };

  return items.sort((a, b) => {
    if (a.daysRemaining !== b.daysRemaining) return a.daysRemaining - b.daysRemaining;
    return urgencyRank[a.urgency] - urgencyRank[b.urgency];
  });
}
