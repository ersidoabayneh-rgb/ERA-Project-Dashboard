import { IpcItem, Project, isProjectClosed } from '../types';

export interface IpcMaturationDetails {
  submissionDate: string | null; // Contractor Submission Date
  dueDate: string | null; // Contractor Submission Date + 56 days (FIDIC Sub-Clause 14.7)
  daysElapsed: number; // calendar days counted from Contractor Submission Date
  isMatured: boolean; // daysElapsed > 56
  isOverdue: boolean; // isMatured && !isFullyPaid
  overdueDays: number; // max(0, daysElapsed - 56) when overdue
  annualInterestRate: number; // e.g. 16.5%
  dailyRate: number; // (annualInterestRate / 100) / 365
  unpaidCertifiedEtb: number;
  unpaidCertifiedUsd: number;
  paidCertifiedEtb: number;
  paidCertifiedUsd: number;
  autoAccruedInterestEtb: number;
  autoAccruedInterestUsd: number;
  accruedInterestEtb: number;
  accruedInterestUsd: number;
  accruedInterestEqvEtb: number;
  isCustomDelayInterest: boolean;
  totalClaimableEtb: number; // unpaidCertifiedEtb + accruedInterestEtb
  totalClaimableUsd: number; // unpaidCertifiedUsd + accruedInterestUsd
  totalClaimableEqvEtb: number; // totalClaimableEtb + (totalClaimableUsd * exchangeRate)
  isFullyPaid: boolean;
  statusBadge: {
    label: string;
    subLabel: string;
    variant: 'paid' | 'active' | 'matured-overdue' | 'unsubmitted';
    bgClass: string;
    textClass: string;
    borderClass: string;
  };
}

/**
 * Calculates the 56-day statutory maturation and FIDIC Sub-Clause 14.8 delayed payment interest reflection
 * for a single Interim Payment Certificate (IPC).
 * 
 * Milestone Date Semantics:
 * - submissionDate: Contractor Submission Date (date Contractor submitted IPC to Engineer)
 * - certificationDate: Engineer's Submission Date (date Engineer certified & submitted IPC to Employer)
 * - paymentDate: Payment Date / Disbursement Date (date Employer disbursed payment to Contractor)
 */
export function calculateIpcMaturation(
  ipc: IpcItem,
  defaultAnnualRate: number = 16.5,
  exchangeRate: number = 57.5,
  referenceDate: Date = new Date(),
  enableUsd: boolean = true
): IpcMaturationDetails {
  const etbStatus = ipc.statusEtb || ipc.status || 'Unpaid';
  const usdStatus = ipc.statusUsd || ipc.status || 'Unpaid';

  const totalCertEtb = ipc.certifiedEtb || 0;
  const totalCertUsd = enableUsd ? (ipc.certifiedUsd || 0) : 0;

  let paidCertifiedEtb = 0;
  if (etbStatus === 'Paid') {
    paidCertifiedEtb = totalCertEtb;
  } else if (etbStatus === 'Partially Paid') {
    paidCertifiedEtb = ipc.paidAmountEtb !== undefined ? Math.min(totalCertEtb, Math.max(0, ipc.paidAmountEtb)) : totalCertEtb * 0.5;
  } else {
    paidCertifiedEtb = 0;
  }
  const unpaidCertifiedEtb = Math.max(0, totalCertEtb - paidCertifiedEtb);

  let paidCertifiedUsd = 0;
  if (enableUsd) {
    if (usdStatus === 'Paid') {
      paidCertifiedUsd = totalCertUsd;
    } else if (usdStatus === 'Partially Paid') {
      paidCertifiedUsd = ipc.paidAmountUsd !== undefined ? Math.min(totalCertUsd, Math.max(0, ipc.paidAmountUsd)) : totalCertUsd * 0.5;
    } else {
      paidCertifiedUsd = 0;
    }
  }
  const unpaidCertifiedUsd = enableUsd ? Math.max(0, totalCertUsd - paidCertifiedUsd) : 0;

  const isFullyPaid = unpaidCertifiedEtb <= 0 && (!enableUsd || unpaidCertifiedUsd <= 0);

  let daysElapsed = 0;
  let dueDate: string | null = null;
  let hasValidSubmissionDate = false;

  if (ipc.submissionDate) {
    const subDate = new Date(ipc.submissionDate);
    if (!isNaN(subDate.getTime())) {
      hasValidSubmissionDate = true;
      // 56-day FIDIC Sub-Clause 14.7 payment deadline from Contractor Submission Date
      const dueTime = new Date(subDate.getTime() + 56 * 24 * 60 * 60 * 1000);
      dueDate = dueTime.toISOString().split('T')[0];

      const parsedPaymentDate = ipc.paymentDate && isFullyPaid ? new Date(ipc.paymentDate) : null;
      const endDate = parsedPaymentDate && !isNaN(parsedPaymentDate.getTime()) ? parsedPaymentDate : referenceDate;
      daysElapsed = Math.max(0, Math.floor((endDate.getTime() - subDate.getTime()) / (1000 * 60 * 60 * 24)));
    }
  }

  const isMatured = daysElapsed > 56;
  const isOverdue = isMatured && !isFullyPaid;
  const overdueDays = isOverdue ? Math.max(0, daysElapsed - 56) : 0;

  const annualInterestRate =
    ipc.customAnnualInterestRate !== undefined &&
    Number.isFinite(ipc.customAnnualInterestRate) &&
    ipc.customAnnualInterestRate >= 0
      ? ipc.customAnnualInterestRate
      : defaultAnnualRate;

  const dailyRate = (annualInterestRate / 100) / 365;

  const autoAccruedInterestEtb = overdueDays > 0 ? unpaidCertifiedEtb * dailyRate * overdueDays : 0;
  const autoAccruedInterestUsd = enableUsd && overdueDays > 0 ? unpaidCertifiedUsd * dailyRate * overdueDays : 0;

  const isCustomDelayInterest = ipc.delayInterestEtb !== undefined && ipc.delayInterestEtb !== null;
  const accruedInterestEtb = isCustomDelayInterest 
    ? (Number(ipc.delayInterestEtb) || 0) 
    : autoAccruedInterestEtb;

  const isCustomDelayInterestUsd = enableUsd && ipc.delayInterestUsd !== undefined && ipc.delayInterestUsd !== null;
  const accruedInterestUsd = !enableUsd ? 0 : (isCustomDelayInterestUsd 
    ? (Number(ipc.delayInterestUsd) || 0) 
    : autoAccruedInterestUsd);

  const accruedInterestEqvEtb = accruedInterestEtb + (enableUsd ? (accruedInterestUsd * exchangeRate) : 0);

  const totalClaimableEtb = unpaidCertifiedEtb + accruedInterestEtb;
  const totalClaimableUsd = enableUsd ? (unpaidCertifiedUsd + accruedInterestUsd) : 0;
  const totalClaimableEqvEtb = totalClaimableEtb + (enableUsd ? (totalClaimableUsd * exchangeRate) : 0);

  let statusBadge: IpcMaturationDetails['statusBadge'];
  if (isFullyPaid) {
    statusBadge = {
      label: 'Paid (Settled)',
      subLabel: ipc.paymentDate ? `Paid on ${ipc.paymentDate}` : 'Disbursed / Paid',
      variant: 'paid',
      bgClass: 'bg-emerald-50 dark:bg-emerald-950/40',
      textClass: 'text-emerald-700 dark:text-emerald-300',
      borderClass: 'border-emerald-200 dark:border-emerald-800'
    };
  } else if (!hasValidSubmissionDate) {
    statusBadge = {
      label: 'Pending Contractor Submission',
      subLabel: 'No submission date',
      variant: 'unsubmitted',
      bgClass: 'bg-slate-100 dark:bg-slate-800',
      textClass: 'text-slate-600 dark:text-slate-400',
      borderClass: 'border-slate-200 dark:border-slate-700'
    };
  } else if (isOverdue) {
    statusBadge = {
      label: `⚠️ Matured / Overdue (+${overdueDays}d)`,
      subLabel: `Exceeded 56d payment limit (Day ${daysElapsed})`,
      variant: 'matured-overdue',
      bgClass: 'bg-rose-50 dark:bg-rose-950/50',
      textClass: 'text-rose-700 dark:text-rose-300 font-extrabold',
      borderClass: 'border-rose-300 dark:border-rose-800'
    };
  } else {
    const daysRemaining = 56 - daysElapsed;
    statusBadge = {
      label: `Active (${daysElapsed}/56 days)`,
      subLabel: `${daysRemaining} days until 56d payment maturity`,
      variant: 'active',
      bgClass: 'bg-blue-50 dark:bg-blue-950/40',
      textClass: 'text-blue-700 dark:text-blue-300 font-semibold',
      borderClass: 'border-blue-200 dark:border-blue-800'
    };
  }

  return {
    submissionDate: ipc.submissionDate || null,
    dueDate,
    daysElapsed,
    isMatured,
    isOverdue,
    overdueDays,
    annualInterestRate,
    dailyRate,
    unpaidCertifiedEtb,
    unpaidCertifiedUsd,
    paidCertifiedEtb,
    paidCertifiedUsd,
    autoAccruedInterestEtb,
    autoAccruedInterestUsd,
    isCustomDelayInterest,
    accruedInterestEtb,
    accruedInterestUsd,
    accruedInterestEqvEtb,
    totalClaimableEtb,
    totalClaimableUsd,
    totalClaimableEqvEtb,
    isFullyPaid,
    statusBadge,
  };
}

export interface ProjectIpcAggregatedSummary {
  totalIpcCount: number;
  paidIpcCount: number;
  unpaidIpcCount: number;
  maturedOverdueIpcCount: number;
  totalCertifiedEqvEtb: number;
  totalPaidEqvEtb: number;
  totalUnpaidEqvEtb: number;
  totalMaturedPrincipalEqvEtb: number;
  totalAccruedInterestEqvEtb: number;
  totalClaimableExposureEqvEtb: number;
}

/**
 * Calculates aggregated IPC statistics including 56-day maturation and accrued interest across a project's IPC tracker.
 */
export function calculateProjectIpcSummary(
  project: Project,
  referenceDate: Date = new Date()
): ProjectIpcAggregatedSummary {
  const isClosed = isProjectClosed(project.status);
  const ipcTracker = project.ipcTracker || [];
  const exchangeRate = project.usdExchangeRate !== undefined ? project.usdExchangeRate : 57.50;
  const defaultAnnualRate = project.annualInterestRate !== undefined ? project.annualInterestRate : 16.50;
  const isUsdEnabled = project.enableUsdPayments !== undefined
    ? Boolean(project.enableUsdPayments)
    : Boolean(project.supervisionConsultant?.enableUsdPayments);

  let totalIpcCount = ipcTracker.length;
  let paidIpcCount = 0;
  let unpaidIpcCount = 0;
  let maturedOverdueIpcCount = 0;

  let totalCertifiedEqvEtb = 0;
  let totalPaidEqvEtb = 0;
  let totalUnpaidEqvEtb = 0;
  let totalMaturedPrincipalEqvEtb = 0;
  let totalAccruedInterestEqvEtb = 0;

  ipcTracker.forEach(ipc => {
    const maturation = calculateIpcMaturation(ipc, defaultAnnualRate, exchangeRate, referenceDate, isUsdEnabled);
    const certEqv = (ipc.certifiedEtb || 0) + (isUsdEnabled ? ((ipc.certifiedUsd || 0) * exchangeRate) : 0);
    totalCertifiedEqvEtb += certEqv;

    const paidEqv = maturation.paidCertifiedEtb + (isUsdEnabled ? (maturation.paidCertifiedUsd * exchangeRate) : 0);
    const unpaidEqv = maturation.unpaidCertifiedEtb + (isUsdEnabled ? (maturation.unpaidCertifiedUsd * exchangeRate) : 0);

    totalPaidEqvEtb += paidEqv;
    totalUnpaidEqvEtb += unpaidEqv;

    if (maturation.isFullyPaid || isClosed) {
      paidIpcCount++;
    } else {
      unpaidIpcCount++;
      if (maturation.isOverdue && !isClosed) {
        maturedOverdueIpcCount++;
        totalMaturedPrincipalEqvEtb += unpaidEqv;
      }
      if (maturation.accruedInterestEqvEtb > 0 && !isClosed) {
        totalAccruedInterestEqvEtb += maturation.accruedInterestEqvEtb;
      }
    }
  });

  if (isClosed) {
    maturedOverdueIpcCount = 0;
    totalMaturedPrincipalEqvEtb = 0;
    totalAccruedInterestEqvEtb = 0;
  }

  const totalClaimableExposureEqvEtb = totalUnpaidEqvEtb + totalAccruedInterestEqvEtb;

  return {
    totalIpcCount,
    paidIpcCount,
    unpaidIpcCount,
    maturedOverdueIpcCount,
    totalCertifiedEqvEtb,
    totalPaidEqvEtb,
    totalUnpaidEqvEtb,
    totalMaturedPrincipalEqvEtb,
    totalAccruedInterestEqvEtb,
    totalClaimableExposureEqvEtb,
  };
}
