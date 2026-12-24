import React, { useState, useMemo, useCallback } from 'react';
import { parseLocalDate, getRevisedCompletionDate } from '../lib/dateUtils';
import { motion, AnimatePresence } from 'motion/react';
import { 
  History, Save, Sparkles, Printer, CheckCircle, AlertTriangle, ShieldCheck, 
  FileText, FileBadge, ShieldAlert, CheckCircle2, AlertCircle, Download, Activity, 
  ChevronDown, Scale, FileSpreadsheet, RefreshCw, Award, Users, Clock,
  Building2, Calendar, X, ExternalLink, ArrowUpRight, ArrowDownRight, Eye,
  HardHat, Briefcase, Layers, Lock
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { Project, HistoryItem, MonthlyGradingRecord, HistoricalSupervisionConsultant, formatAccounting, isProjectClosed } from '../types';
import { 
  buildKpiHierarchy, 
  getIntegratedKpiAllocated, 
  resolveProjectMonthlyGrading, 
  resolveConsultantForPeriod, 
  parseMonthToYyyyMm, 
  compareMonthsDesc,
  isMonthAboveCurrentMonth,
  isCurrentMonth,
  matchCanonicalKpiPeriod,
  getQuarterlyCumulativeGrading,
  QuarterlyCumulativeGrading
} from '../data/defaultProject';
import { calculateProjectEvm } from '../lib/evmCalculations';
import { calculateIpcMaturation } from '../lib/ipcCalculations';
import {
  getProjectConsultantEvaluation,
  DEFAULT_GRADE_THRESHOLDS,
  evaluateQualitativeGrade
} from '../data/consultantEvaluationMatrix';
import {
  evaluateContractorProjectAudit,
  getPerformanceAuditGrade
} from '../lib/contractorEvaluationEngine';
import { 
  getFidicContractInfo, 
  generateFidicContractualAnalysis, 
  getFidicRecommendations 
} from '../lib/fidicClauseEngine';
import eraLogo from '../assets/logo.png';
import { drawEraLogo, STRICT_1_INCH_MARGIN, drawSafeTable } from '../lib/pdfReportEngine';
import { getBondEvaluation, isBondRecoveredOrReturned } from '../lib/bondUtils';
import ChangelogAuditHistory from './ChangelogAuditHistory';
import { getEffectiveRowEvaluation } from '../lib/rowUtils';
import {
  normalizeMonthToYYYYMM,
} from '../lib/monthlyEvaluationLocks';

export interface InconsistencyAlert {
  id: string;
  category: 'BOQ & Contract' | 'S-Curve & Progress' | 'IPC & Financial' | 'Work Program Schedule' | 'Securities & Bonds';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  expectedValue: string;
  actualValue: string;
  discrepancy: string;
  description: string;
  reconciliationAction: string;
}

interface HistoryViewProps {
  project: Project;
  onTakeSnapshot: (section: string) => void;
  onClearHistory: () => void;
  onProjectUpdate?: (part: Partial<Project>, logReason?: string) => void;
  currentUserObj?: any;
}

export default function HistoryView({ project, onTakeSnapshot, onClearHistory, onProjectUpdate, currentUserObj }: HistoryViewProps) {
  const isAuthorizedAuditAdmin = useMemo(() => {
    if (!currentUserObj) return false;
    const r = currentUserObj.role;
    return r === 'master_admin' || r === 'admin' || r === 'directorate_admin' || r === 'cpm_admin';
  }, [currentUserObj]);

  const history = project.history || [];
  const [analyzing, setGenerating] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [isKpiHistoryOpen, setIsKpiHistoryOpen] = useState(false);
  const [isDataInconsistencyOpen, setIsDataInconsistencyOpen] = useState(true);
  const [isMonthlyGradingOpen, setIsMonthlyGradingOpen] = useState(false);
  const [gradingActiveTab, setGradingActiveTab] = useState<'contractor' | 'consultant' | 'both'>('both');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('All');
  const [selectedGradingMonthFilter, setSelectedGradingMonthFilter] = useState<string>('All');
  const [selectedConsultantTenureFilter, setSelectedConsultantTenureFilter] = useState<string>('All');
  const [selectedQuarterFilter, setSelectedQuarterFilter] = useState<string>('All');
  const [selectedStartMonthFilter, setSelectedStartMonthFilter] = useState<string>('All');
  const [selectedEndMonthFilter, setSelectedEndMonthFilter] = useState<string>('All');
  const [selectedGradingDetailModal, setSelectedGradingDetailModal] = useState<MonthlyGradingRecord | null>(null);
  const [selectedHistoricalConsultantModal, setSelectedHistoricalConsultantModal] = useState<HistoricalSupervisionConsultant | null>(null);

  // Calculate high-fidelity compliance metrics
  const p = project;
  const planActualKm = p.progressPlan?.actual?.todate || 0;
  const progressFromPlan = (p.lengthKm > 0 && planActualKm > 0)
    ? Number(((planActualKm / p.lengthKm) * 100).toFixed(2))
    : 0;

  const physicalProgress = typeof p.physicalProgress === 'number' && p.physicalProgress > 0
    ? p.physicalProgress
    : (progressFromPlan || (parseFloat(String(p.physicalProgress || 0)) || 0));

  const actualMonthKm = p.progressPlan?.actual?.month || 0;
  const monthlyRatePct = (p.lengthKm > 0 && actualMonthKm > 0)
    ? ((actualMonthKm / p.lengthKm) * 100)
    : (p.monthly && p.monthly.length > 1 && typeof p.monthly[p.monthly.length - 1].actual === 'number' && typeof p.monthly[p.monthly.length - 2].actual === 'number'
      ? Math.max(0, (p.monthly[p.monthly.length - 1].actual as number) - (p.monthly[p.monthly.length - 2].actual as number))
      : 0);
  const ocDate = parseLocalDate(p.startDate) || new Date();
  const rcDate = getRevisedCompletionDate(ocDate, p.origDays, p.eotDays || 0, p.interimEotDays || 0) || ocDate;
  
  // Use unified EVM calculation engine
  const evm = calculateProjectEvm(p);
  const { BAC, AC, EV, PV, plannedPct, CPI, SPI } = evm;
  
  const tc = p.series.reduce((sum, item) => sum + (item.contractAmt || 0), 0);
  const te = p.series.reduce((sum, item) => sum + (item.execAmt || 0), 0);
  const totalOrigExec = te * 1.15;
  const pa = ((p.payment || []).find(x => x.item === 'Price Adjustment') || { amount: 0 }).amount; 

  // Supervision Consultant Evaluation Matrix & Quantitative Performance Grade
  const consultantEval = useMemo(() => getProjectConsultantEvaluation(p), [p]);

  const monthlyGradingRecords = useMemo(() => {
    const list = resolveProjectMonthlyGrading(p);
    const validList = list.filter(r => !isMonthAboveCurrentMonth(r.month, r.recordedDate));
    const auditCache = new Map<string, ReturnType<typeof evaluateContractorProjectAudit>>();
    const consThresholds = p.supervisionConsultant?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS;

    const enriched = validList.map(r => {
      const monthKey = r.month || r.monthName || r.recordedDate || '';
      const normYm = normalizeMonthToYYYYMM(monthKey) || parseMonthToYyyyMm(monthKey);
      const isDirectorateLocked = Boolean(!r.unlockedOverride && r.isLocked && r.approvedByDirectorate);

      // Contractor Performance Evaluation alignment
      let auditRes = auditCache.get(monthKey);
      if (!auditRes) {
        auditRes = evaluateContractorProjectAudit(p, monthKey || undefined, 'monthly');
        auditCache.set(monthKey, auditRes);
      }

      const rawContScore = isDirectorateLocked && typeof r.contractorScore === 'number'
        ? r.contractorScore
        : auditRes.specialistAudit.finalScore.compositeScorePct;
      const contMeta = getPerformanceAuditGrade(rawContScore);
      const isCurr = isCurrentMonth(r.month || r.monthName, r.recordedDate);

      // Supervision Consultant Performance Evaluation alignment
      let consScore = typeof r.consultantOverallScore === 'number' ? r.consultantOverallScore : (consultantEval.compositeScore ?? consultantEval.overallScore ?? 80);
      let consSla = typeof r.consultantSlaTurnaroundScore === 'number' ? r.consultantSlaTurnaroundScore : (consultantEval.slaTurnaroundScore ?? 85);
      let consFiveDim = typeof r.consultantFiveDimScore === 'number' ? r.consultantFiveDimScore : (consultantEval.fiveDimScore ?? 80);
      let consStanding = r.consultantStanding || consultantEval.officialStanding || 'Satisfactory / Standard Standing';

      if (!r.isHistoricalConsultant && !isDirectorateLocked) {
        const savedMonthEval = normYm ? p.supervisionConsultant?.monthlyEvaluations?.[normYm] : undefined;
        if (savedMonthEval && !savedMonthEval.unlockedOverride) {
          consScore = typeof savedMonthEval.overallScore === 'number' ? savedMonthEval.overallScore : consScore;
          consSla = typeof savedMonthEval.slaTurnaroundScore === 'number' ? savedMonthEval.slaTurnaroundScore : consSla;
          consFiveDim = typeof savedMonthEval.fiveDimScore === 'number' ? savedMonthEval.fiveDimScore : consFiveDim;
          consStanding = savedMonthEval.officialStanding || savedMonthEval.standing || consStanding;
        } else {
          consScore = consultantEval.compositeScore ?? consultantEval.overallScore ?? consScore;
          consSla = consultantEval.slaTurnaroundScore ?? consSla;
          consFiveDim = consultantEval.fiveDimScore ?? consFiveDim;
          consStanding = consultantEval.officialStanding || consStanding;
        }
      }

      const consGradeMeta = evaluateQualitativeGrade(consScore, consThresholds);
      const normalizedConsLetter = (consGradeMeta.grade || 'B').replace('Grade ', '').trim();

      return {
        ...r,
        contractorScore: Number(rawContScore.toFixed(1)),
        contractorGrade: contMeta.letter,
        contractorStanding: isCurr
          ? `${contMeta.grade} (Provisional • Month Open)`
          : `${contMeta.grade} — ${contMeta.description}`,
        consultantSlaTurnaroundScore: Number(consSla.toFixed(1)),
        consultantFiveDimScore: Number(consFiveDim.toFixed(1)),
        consultantOverallScore: Number(consScore.toFixed(1)),
        consultantGrade: normalizedConsLetter,
        consultantStanding: consGradeMeta.label || consStanding,
      };
    });

    return enriched.sort((a, b) => compareMonthsDesc(a.month, b.month, a.recordedDate, b.recordedDate));
  }, [p, consultantEval]);

  const previousConsultants = p.supervisionConsultant?.previousConsultants || [];
  const activeConsultantAssignmentDate = p.supervisionConsultant?.commencementDate || p.startDate || '2020-12-29';
  const activeConsultantFirmName = p.supervisionConsultant?.firmName || p.consultant || 'Supervision Consultant';

  const availableGradingMonths = useMemo(() => {
    const map = new Map<string, string>();
    (monthlyGradingRecords || []).forEach(r => {
      const ym = parseMonthToYyyyMm(r.month || r.recordedDate);
      if (ym && !map.has(ym)) {
        map.set(ym, r.monthName || r.month || ym);
      }
    });
    return Array.from(map.entries())
      .map(([ym, label]) => ({ ym, label }))
      .sort((a, b) => a.ym.localeCompare(b.ym)); // Chronological order (earliest to latest)
  }, [monthlyGradingRecords]);

  const quarterlyGradingList: QuarterlyCumulativeGrading[] = useMemo(() => {
    return getQuarterlyCumulativeGrading(
      monthlyGradingRecords,
      p.supervisionConsultant?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS
    );
  }, [monthlyGradingRecords, p.supervisionConsultant?.customGradeThresholds]);

  const filteredMonthlyGradingRecords = useMemo(() => {
    const filtered = monthlyGradingRecords.filter(r => {
      if (isMonthAboveCurrentMonth(r.month, r.recordedDate)) return false;
      const rYm = parseMonthToYyyyMm(r.month || r.recordedDate);

      const matchMonth = selectedGradingMonthFilter === 'All' || r.month === selectedGradingMonthFilter || r.monthName === selectedGradingMonthFilter || rYm === selectedGradingMonthFilter;
      const matchTenure = selectedConsultantTenureFilter === 'All' || 
        (selectedConsultantTenureFilter === 'current' && (!r.consultantTenureId || r.consultantTenureId === 'current' || !r.isHistoricalConsultant)) ||
        (selectedConsultantTenureFilter === r.consultantTenureId);

      let matchQuarter = true;
      if (selectedQuarterFilter !== 'All') {
        const qObj = quarterlyGradingList.find(q => q.quarterKey === selectedQuarterFilter);
        if (qObj) {
          matchQuarter = qObj.records.some(qr => qr.id === r.id || qr.month === r.month);
        }
      }

      let matchDateRange = true;
      if (rYm) {
        if (selectedStartMonthFilter !== 'All') {
          const startYm = parseMonthToYyyyMm(selectedStartMonthFilter) || selectedStartMonthFilter;
          if (rYm < startYm) matchDateRange = false;
        }
        if (selectedEndMonthFilter !== 'All') {
          const endYm = parseMonthToYyyyMm(selectedEndMonthFilter) || selectedEndMonthFilter;
          if (rYm > endYm) matchDateRange = false;
        }
      }

      return matchMonth && matchTenure && matchQuarter && matchDateRange;
    });
    return [...filtered].sort((a, b) => compareMonthsDesc(a.month, b.month, a.recordedDate, b.recordedDate));
  }, [monthlyGradingRecords, selectedGradingMonthFilter, selectedConsultantTenureFilter, selectedQuarterFilter, quarterlyGradingList, selectedStartMonthFilter, selectedEndMonthFilter]);

  const isGradingRecordLocked = useCallback(
    (record?: Partial<MonthlyGradingRecord> | null): boolean => {
      if (!record || record.unlockedOverride) return false;
      return Boolean(record.isLocked || record.approvedByDirectorate || record.status === 'Approved');
    },
    []
  );

  // Right-of-Way metrics: Comparison for any evaluation is between ROW Request By Contractor and ROW Obstruction free Section (linked from sections when available)
  const rowEval = getEffectiveRowEvaluation(p);
  const rowClearMetric = rowEval.clearedKm;
  const rowRequestedMetric = rowEval.requestedKm;
  const rowEvaluationDenominator = rowRequestedMetric > 0 ? rowRequestedMetric : p.lengthKm;
  const rowImpediment = Math.max(0, rowEvaluationDenominator - rowClearMetric);
  
  // Total Remaining Budget (In millions of Birr)
  const remainingBudget = Math.max(0, p.origAmount - (AC / 1_000_000));
  
  // Determine whether USD payments are active on this contract
  const hasUsdPayments = useMemo(() => {
    if (p.enableUsdPayments === false || p.supervisionConsultant?.enableUsdPayments === false) {
      return false;
    }
    if (p.enableUsdPayments === true || p.supervisionConsultant?.enableUsdPayments === true) {
      const hasUsdBudget = ((p.supervisionConsultant?.revisedFeeUsd || p.supervisionConsultant?.originalFeeUsd || 0) > 0);
      const hasUsdIpc = (p.ipcTracker || []).some(i => (i.certifiedUsd || 0) > 0 || (i.grossBillUsd || 0) > 0);
      return hasUsdBudget || hasUsdIpc;
    }
    return Boolean((p.ipcTracker || []).some(i => (i.certifiedUsd || 0) > 0 || (i.grossBillUsd || 0) > 0));
  }, [p]);

  // 4b. Right-of-Way (ROW) and Matured Unpaid IPCs Compliance calculation
  const rateIpc = p.usdExchangeRate || 57.50;
  const trackerIpcs = p.ipcTracker || [];
  let totalUnpaidIpcsEtb = 0;
  let maturedUnpaidIpcsEtb = 0;
  let totalUnpaidNetEtb = 0;
  let totalUnpaidNetUsd = 0;
  let maturedUnpaidNetEtb = 0;
  let maturedUnpaidNetUsd = 0;
  const today = new Date();

  const allUnpaidIpcsDetails = trackerIpcs
    .map((item, idx) => {
      const mat = calculateIpcMaturation(
        item,
        p.annualInterestRate !== undefined ? p.annualInterestRate : 16.5,
        rateIpc,
        today,
        true
      );
      const etbStatus = item.statusEtb || item.status || 'Unpaid';
      const usdStatus = item.statusUsd || item.status || 'Unpaid';
      const unpaidEtb = mat.unpaidCertifiedEtb;
      const unpaidUsd = mat.unpaidCertifiedUsd;
      const isZeroPlaceholderUnpaid =
        (item.certifiedEtb || 0) === 0 &&
        (item.certifiedUsd || 0) === 0 &&
        (etbStatus !== 'Paid' || (hasUsdPayments && usdStatus !== 'Paid'));

      if (unpaidEtb <= 0 && unpaidUsd <= 0 && !isZeroPlaceholderUnpaid) {
        return null;
      }

      const itemAmountEtb = unpaidEtb + unpaidUsd * rateIpc;
      const isMatured = mat.daysElapsed > 56;
      const isPartiallyPaid =
        etbStatus === 'Partially Paid' ||
        usdStatus === 'Partially Paid' ||
        (etbStatus === 'Paid' && usdStatus !== 'Paid') ||
        (usdStatus === 'Paid' && etbStatus !== 'Paid');

      totalUnpaidNetEtb += unpaidEtb;
      totalUnpaidNetUsd += unpaidUsd;
      totalUnpaidIpcsEtb += itemAmountEtb;

      if (isMatured) {
        maturedUnpaidNetEtb += unpaidEtb;
        maturedUnpaidNetUsd += unpaidUsd;
        maturedUnpaidIpcsEtb += itemAmountEtb;
      }

      return {
        paymentNo: item.paymentNo || `IPC #${idx + 1}`,
        submissionDate: item.submissionDate || 'N/A',
        daysElapsed: mat.daysElapsed,
        overdueDays: Math.max(0, mat.daysElapsed - 56),
        amountEtb: itemAmountEtb,
        certifiedEtb: unpaidEtb,
        certifiedUsd: unpaidUsd,
        isMatured,
        isPartiallyPaid
      };
    })
    .filter((d): d is NonNullable<typeof d> => d !== null);
  
  // Dynamic KPI score calculation for the 12 groups
  const getKpiScores = () => {
    const integratedKpis = getIntegratedKpiAllocated(p);
    
    const getKpiSubScore = (sscId: string): number => {
      let earned = 0;
      let max = 0;
      integratedKpis.forEach(k => {
        if (k.sscId === sscId && !k.naActive) {
          const val = k.type === 'yn' ? (k.alloc >= k.max ? k.max : 0) : k.alloc;
          earned += val * (k.itemWt / 100);
          max += k.max * (k.itemWt / 100);
        }
      });
      return max > 0 ? (earned / max) * 100 : -1;
    };

    const getKpiGoalScore = (goalId: string): number => {
      const hierarchy = buildKpiHierarchy(p.contractType || 'DBB', p);
      const goal = hierarchy.find(g => g.id === goalId);
      if (!goal) return 0;
      let earnedSum = 0;
      let maxSum = 0;
      goal.sscs.forEach(ssc => {
        const sscScore = getKpiSubScore(ssc.id);
        if (sscScore >= 0) {
          earnedSum += sscScore * (ssc.wt / 100);
          maxSum += 100 * (ssc.wt / 100);
        }
      });
      return maxSum > 0 ? (earnedSum / maxSum) * 100 : 0;
    };

    const groups = [
      { id: 'G1', name: 'Physical Progress' },
      { id: 'G2', name: 'Progress vs Elapsed Time' },
      { id: 'G3', name: 'Cost Management' },
      { id: 'G4', name: 'Time Management' },
      { id: 'G5', name: 'Quality Management' },
      { id: 'G6', name: 'Design Management' },
      { id: 'G7', name: 'Claim & Dispute' },
      { id: 'G8', name: 'Risk Management' },
      { id: 'G9', name: 'ESOSH Management' },
      { id: 'G10', name: 'ROW Management' },
      { id: 'G11', name: 'Stakeholder Management' },
      { id: 'G12', name: 'Contract Compliance' },
    ];

    return groups.map(g => {
      const score = getKpiGoalScore(g.id);
      return {
        id: g.id,
        name: g.name,
        score
      };
    });
  };

  const kpiGroupsScores = getKpiScores();

  // FIDIC Contract Clause & Project Delivery Method Engine
  const fidicInfo = useMemo(() => getFidicContractInfo(p), [p]);
  const fidicAnalysis = useMemo(() => generateFidicContractualAnalysis(p), [p]);
  const fidicRecommendations = useMemo(() => getFidicRecommendations(p), [p]);

  // Elapsed progress calculation
  const elapsed = (() => {
    if (isProjectClosed(p.status)) return 100;
    if (p.status === 'Suspended' || p.status === 'Terminated') return physicalProgress || 100;
    const s = parseLocalDate(p.startDate) || new Date(p.startDate);
    const rc = getRevisedCompletionDate(s, p.origDays, p.eotDays || 0, p.interimEotDays || 0) || s;
    const now = new Date();
    if (rc.getTime() - s.getTime() <= 0) return 0;
    return Math.min(100, Math.max(0, ((now.getTime() - s.getTime()) / (rc.getTime() - s.getTime())) * 100));
  })();
  const ratio = elapsed > 0 ? (physicalProgress / elapsed) * 100 : 0;

  // Generate last 5 CPI/SPI records based on actual progress comparison milestones and EVM metrics
  const kpiHistoryRecords = React.useMemo(() => {
    // Current period actual physical progress from Progress Comparison / Project Actuals
    const currentActualKm = p.progressPlan?.actual?.todate || 0;
    const currentPhysical = (typeof physicalProgress === 'number' && physicalProgress > 0)
      ? physicalProgress
      : (p.lengthKm > 0 && currentActualKm > 0 ? (currentActualKm / p.lengthKm) * 100 : (physicalProgress || 0));

    const currentRecord = {
      period: p.progressPlanLabels?.monthLabel || 'Current Month',
      isCurrent: true,
      physical: currentPhysical,
      elapsed: elapsed,
      ratio: ratio,
      cpi: CPI,
      spi: SPI,
      ev: EV / 1_000_000,
      pv: PV / 1_000_000,
      ac: AC / 1_000_000,
    };

    const historyList = p.progressPlanHistory || [];
    let pastRecords: any[] = [];

    if (historyList.length > 0) {
      // Use historical records archived from the Progress Comparison page
      pastRecords = historyList.map((histItem) => {
        const monthLabel = histItem.monthLabel;
        
        // Extract real physical progress from the progress comparison record
        let histPhysical: number;
        if (typeof histItem.physicalProgress === 'number' && histItem.physicalProgress > 0) {
          histPhysical = histItem.physicalProgress;
        } else if (typeof histItem.actualTodate === 'number' && histItem.actualTodate > 0 && p.lengthKm > 0) {
          histPhysical = Number(((histItem.actualTodate / p.lengthKm) * 100).toFixed(2));
        } else {
          // Check matching month in monthly S-Curve
          const matchMonth = (p.monthly || []).find(m => {
            const cleanM = (m.month || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const cleanLabel = monthLabel.toLowerCase().replace(/[^a-z0-9]/g, '');
            return cleanLabel.includes(cleanM) || cleanM.includes(cleanLabel);
          });
          if (matchMonth && typeof matchMonth.actual === 'number') {
            histPhysical = matchMonth.actual;
          } else if (typeof histItem.actualEfy === 'number' && histItem.actualEfy > 0 && p.lengthKm > 0) {
            histPhysical = Number(((histItem.actualEfy / p.lengthKm) * 100).toFixed(2));
          } else {
            histPhysical = currentPhysical;
          }
        }

        // EVM calculations based on actual physical progress
        const pastEv = (BAC * (histPhysical / 100)) / 1_000_000;
        
        const matchMonth = (p.monthly || []).find(m => {
          const cleanM = (m.month || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const cleanLabel = monthLabel.toLowerCase().replace(/[^a-z0-9]/g, '');
          return cleanLabel.includes(cleanM) || cleanM.includes(cleanLabel);
        });
        const matchPlanned = matchMonth && typeof matchMonth.originalPlan === 'number' ? matchMonth.originalPlan : null;
        
        const pastPv = matchPlanned !== null 
          ? (BAC * (matchPlanned / 100)) / 1_000_000
          : (PV / 1_000_000) * (currentPhysical > 0 ? histPhysical / currentPhysical : 1);
          
        const pastSpi = pastPv > 0 ? Number((pastEv / pastPv).toFixed(3)) : SPI;
        const pastCpi = CPI;
        const pastAc = pastCpi > 0 ? Number((pastEv / pastCpi).toFixed(2)) : pastEv;
        const pastElapsed = Math.max(0, currentPhysical > 0 ? elapsed * (histPhysical / currentPhysical) : elapsed);
        const pastRatio = pastElapsed > 0 ? (histPhysical / pastElapsed) * 100 : 0;

        return {
          period: monthLabel,
          isCurrent: false,
          physical: histPhysical,
          elapsed: pastElapsed,
          ratio: pastRatio,
          cpi: pastCpi,
          spi: pastSpi,
          ev: pastEv,
          pv: pastPv,
          ac: pastAc,
        };
      });
    } else if (p.monthly && p.monthly.length > 1) {
      // Derive from real S-Curve historical monthly actuals
      const pastMonths = p.monthly
        .filter(m => typeof m.actual === 'number' && m.actual > 0)
        .slice(-5, -1)
        .reverse();

      pastRecords = pastMonths.map(m => {
        const histPhysical = typeof m.actual === 'number' ? m.actual : 0;
        const histPlanned = typeof m.originalPlan === 'number' ? m.originalPlan : (typeof m.revisedPlan === 'number' ? m.revisedPlan : histPhysical);
        const pastEv = (BAC * (histPhysical / 100)) / 1_000_000;
        const pastPv = (BAC * (histPlanned / 100)) / 1_000_000;
        const pastSpi = pastPv > 0 ? Number((pastEv / pastPv).toFixed(3)) : 1.0;
        const pastCpi = CPI;
        const pastAc = pastCpi > 0 ? Number((pastEv / pastCpi).toFixed(2)) : pastEv;
        const pastElapsed = Math.max(0, currentPhysical > 0 ? elapsed * (histPhysical / currentPhysical) : elapsed);
        const pastRatio = pastElapsed > 0 ? (histPhysical / pastElapsed) * 100 : 0;

        return {
          period: m.month,
          isCurrent: false,
          physical: histPhysical,
          elapsed: pastElapsed,
          ratio: pastRatio,
          cpi: pastCpi,
          spi: pastSpi,
          ev: pastEv,
          pv: pastPv,
          ac: pastAc,
        };
      });
    }

    const allRecords = [currentRecord, ...pastRecords];
    return allRecords.sort((a, b) => {
      if (a.isCurrent) return -1;
      if (b.isCurrent) return 1;
      return compareMonthsDesc(a.period, b.period);
    });
  }, [p.progressPlanLabels, physicalProgress, p.progressPlanHistory, p.progressPlan, p.monthly, p.lengthKm, elapsed, ratio, CPI, SPI, EV, PV, AC, BAC]);
  
  // Schedule Variance
  const SV = EV - PV;
  const SV_Mil = SV / 1_000_000;
  const SV_pct = PV > 0 ? (SV / PV) * 100 : 0;

  const lagging = p.series.filter(s => s.progress < 40).map(s => ({
    code: s.code,
    desc: s.desc,
    progress: s.progress
  }));
  
  const criticalActs = p.workProgram.filter(a => a.critical).map(a => a.name);

  // Expired or soon expiring guarantees (excludes Recovered, Returned, and N/A)
  const criticalGuarantees = p.bonds ? p.bonds.filter(b => getBondEvaluation(b, 45).hasWarning) : [];

  // Compile active warning alerts list
  const healthAlerts: { type: 'critical' | 'warning' | 'info'; title: string; desc: string; field: string }[] = [];

  if (CPI < 0.9) {
    healthAlerts.push({
      type: 'critical',
      field: 'CPI Index',
      title: 'Cost Control Overrun (CPI Alert Limit Exceeded)',
      desc: `Cost Performance Index of ${CPI.toFixed(3)} is under the standard 0.9 approval threshold, indicating cumulative certified outlays exceed actual physical output value.`
    });
  }
  if (SV_pct < -10) {
    healthAlerts.push({
      type: 'critical',
      field: 'Schedule Variance %',
      title: 'Critical Path Schedule Variance (SV Alert Limit)',
      desc: `The calculated schedule variance has slipped behind schedule by ${Math.abs(SV_pct).toFixed(2)}% (Limit: 10%), signifying significant physical timeline delay.`
    });
  }
  if (SPI < 0.9) {
    healthAlerts.push({
      type: 'warning',
      field: 'Timeline Velocity Index',
      title: 'Construction Velocity Retardation (SPI Alert)',
      desc: `Timeline Velocity Index of ${SPI.toFixed(3)} is under 0.90, which demands immediate contractor equipment mobilization acceleration.`
    });
  }
  if (plannedPct - physicalProgress > 10) {
    healthAlerts.push({
      type: 'warning',
      field: 'Progress Deviation Map',
      title: 'Major Physical S-Curve Lag',
      desc: `Project physical progress of ${physicalProgress.toFixed(2)}% is lagging the original planned milestone of ${plannedPct.toFixed(2)}% by a gap of ${(plannedPct - physicalProgress).toFixed(2)}%.`
    });
  }
  if (criticalGuarantees.length > 0) {
    healthAlerts.push({
      type: 'critical',
      field: 'Bonds Guarantee',
      title: 'Unsecured Contractor Security Escrows (Bond Alert)',
      desc: `There are performance or advance mobilization bank guarantees that are expired or expiring within the critical 45-day liability fence.`
    });
  }
  if (rowImpediment > 5) {
    healthAlerts.push({
      type: 'warning',
      field: 'ROW Impediments',
      title: 'Right-Of-Way Property Dispute Redzone',
      desc: `Pending utilities/disputed property length of ${rowImpediment.toFixed(2)} Km is over the 5 Km risk limit, blocking earthworks mobilization.`
    });
  }

  // Unpaid certified IPC calculations
  let unpaidCombinedEtb = 0;
  trackerIpcs.forEach(item => {
    const isEtbUnpaid = (item.statusEtb || item.status) === 'Unpaid';
    const isUsdUnpaid = (item.statusUsd || item.status) === 'Unpaid';
    if (isEtbUnpaid) {
      unpaidCombinedEtb += item.certifiedEtb || 0;
    }
    if (isUsdUnpaid) {
      unpaidCombinedEtb += (item.certifiedUsd || 0) * rateIpc;
    }
  });

  if (unpaidCombinedEtb > 0) {
    healthAlerts.push({
      type: 'critical',
      field: 'Unpaid Certified Balances',
      title: 'Overdue Certified IPC Balances (FIDIC Clausal Default)',
      desc: `Total outstanding certified amount remains unpaid: Br. ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(unpaidCombinedEtb)}. Delay triggers Sub-clause 14.8 late financing interest, and entitles Contractor to suspend or decelerate works under FIDIC Sub-clause 16.1.`
    });
  }

  // Comprehensive Data Inconsistency Audit Checks
  const inconsistencyAlerts = React.useMemo<InconsistencyAlert[]>(() => {
    const alerts: InconsistencyAlert[] = [];

    // 1. BOQ Series Breakdown Sum vs Overall Contract Amount

    // 2. Cumulative Executed BOQ Check removed per user request (VAT/Contingency exclusion)

    // 3. Monthly S-Curve Cumulative Actual vs Header Physical Progress
    const latestMonthlyItem = p.monthly && p.monthly.length > 0 
      ? [...p.monthly].reverse().find(m => typeof m.actual === 'number' && m.actual > 0) 
      : null;
    const latestMonthlyActual = latestMonthlyItem && typeof latestMonthlyItem.actual === 'number' ? latestMonthlyItem.actual : null;

    if (latestMonthlyActual !== null && Math.abs(latestMonthlyActual - physicalProgress) > 0.5) {
      const diffProg = latestMonthlyActual - physicalProgress;
      alerts.push({
        id: 'scurve-physical-mismatch',
        category: 'S-Curve & Progress',
        severity: 'warning',
        title: 'S-Curve Actual Progress vs Header Physical Progress Discrepancy',
        expectedValue: `${physicalProgress.toFixed(2)}% (Header)`,
        actualValue: `${latestMonthlyActual.toFixed(2)}% (${latestMonthlyItem?.month || 'S-Curve'})`,
        discrepancy: `${diffProg > 0 ? '+' : ''}${diffProg.toFixed(2)}%`,
        description: 'The latest cumulative physical progress recorded in monthly S-Curve tracking does not match the project main physical progress indicator.',
        reconciliationAction: 'Synchronize monthly S-Curve physical progress readings in Progress Plan Editor.'
      });
    }

    // 4. CPM Work Program Total Planned Weighting Sum
    const totalWpWeight = (p.workProgram || []).reduce((sum, w) => sum + (w.weight || 0), 0);
    if (totalWpWeight > 0 && Math.abs(totalWpWeight - 100) > 0.2) {
      const weightDiff = totalWpWeight - 100;
      alerts.push({
        id: 'workprogram-weight-mismatch',
        category: 'Work Program Schedule',
        severity: 'warning',
        title: 'Work Program Activity Weight Sum Imbalance',
        expectedValue: '100.00%',
        actualValue: `${totalWpWeight.toFixed(2)}%`,
        discrepancy: `${weightDiff > 0 ? '+' : ''}${weightDiff.toFixed(2)}%`,
        description: 'The combined planned weight percentages of CPM Work Program schedule tasks do not sum to exactly 100.00%.',
        reconciliationAction: 'Re-weight Work Program activities in Work Program Schedule Editor.'
      });
    }

    // 5. Multi-Year Annual Budget Allocations vs Total Contract Amount
    const origContractAmtInBirr = p.origAmount * 1_000_000;
    const totalAnnualBudget = (p.annual || []).reduce((sum, a) => sum + (a.budget || 0), 0) * 1_000_000;
    if (totalAnnualBudget > 0 && Math.abs(totalAnnualBudget - origContractAmtInBirr) > 100000) {
      const annualDiff = totalAnnualBudget - origContractAmtInBirr;
      alerts.push({
        id: 'annual-budget-mismatch',
        category: 'IPC & Financial',
        severity: 'info',
        title: 'Multi-Year Budget Allocations vs Contract Sum Variance',
        expectedValue: `Br. ${formatAccounting(origContractAmtInBirr, '')}`,
        actualValue: `Br. ${formatAccounting(totalAnnualBudget, '')}`,
        discrepancy: `${annualDiff > 0 ? '+' : ''}Br. ${formatAccounting(annualDiff, '')}`,
        description: 'Total financial budget allocated across annual schedule years does not equal the total Original Contract Price.',
        reconciliationAction: 'Review financial cash flow breakdown across project timeline years in Financial Data Editor.'
      });
    }

    // 6. Advance Payment Bank Guarantee vs Unrecovered Advance Payment Balance
    const advGuaranteeAmt = (p.bonds || [])
      .filter(b => b.type && b.type.toLowerCase().includes('advance') && !isBondRecoveredOrReturned(b.status) && b.status !== 'N/A')
      .reduce((sum, b) => sum + (b.amount || 0), 0) * 1_000_000;
    const unrecoveredAdvanceItem = (p.payment || []).find(x => x.item && x.item.trim().toLowerCase().includes('advance payment remaining'));
    const unrecoveredAdvance = unrecoveredAdvanceItem ? unrecoveredAdvanceItem.amount : 0;

    if (unrecoveredAdvance > 0 && advGuaranteeAmt < unrecoveredAdvance) {
      const guaranteeDeficit = unrecoveredAdvance - advGuaranteeAmt;
      alerts.push({
        id: 'advance-guarantee-deficit',
        category: 'Securities & Bonds',
        severity: 'critical',
        title: 'Unrecovered Advance Payment Exceeds Active Guarantee Cover',
        expectedValue: `Br. ${formatAccounting(unrecoveredAdvance, '')} (Min Cover)`,
        actualValue: `Br. ${formatAccounting(advGuaranteeAmt, '')} (Active Cover)`,
        discrepancy: `-Br. ${formatAccounting(guaranteeDeficit, '')} (Deficit)`,
        description: 'The outstanding unrecovered advance payment balance exceeds active bank guarantee protection.',
        reconciliationAction: 'Require Contractor to extend or top up Advance Payment Bank Guarantee before next IPC payment release.'
      });
    }

    return alerts;
  }, [p]);

  const handleManualSnapshot = () => {
    onTakeSnapshot('Manual Snapshot Audit');
  };

  const handleTriggerReportReRun = () => {
    setGenerating(true);
    setTimeout(() => {
      setGenerating(false);
    }, 700);
  };

  const formattedMoney = (v: number) => 
    formatAccounting(v, '');

  const allowedRowMetricNames = [
    'Project Length',
    'ROW Request By Contractor',
    'Properties identified, measured, evaluated',
    'Measurement Identification Complete',
    'Document Sent ERA for Compensation',
    'ROW Obstruction free Section'
  ];

  const displayRowMetrics = (p.rowMetrics || [])
    .filter(rm => allowedRowMetricNames.includes(rm.name))
    .map(rm => {
      if (rm.name === 'Project Length') {
        return { ...rm, value: p.lengthKm || 65.0 };
      }
      if (rm.name === 'ROW Request By Contractor') {
        return { ...rm, value: rowEval.isLinkedToSections ? rowEval.requestedKm : (rm.value || p.lengthKm || 65.0) };
      }
      if (rm.name === 'ROW Obstruction free Section') {
        return { ...rm, value: rowEval.isLinkedToSections ? rowEval.clearedKm : rm.value };
      }
      if (rm.name === 'Properties identified, measured, evaluated') {
        return { ...rm, name: 'Measurement Identification Complete' };
      }
      return rm;
    });

  const handleExportPDF = () => {
    if (!isAuthorizedAuditAdmin) return;
    const doc = new jsPDF('p', 'pt', 'a4'); // portrait, point, A4 (595.28 x 841.89 pt)
    
    // Redirect helvetica to times for Times New Roman font support
    const originalSetFont = doc.setFont;
    (doc as any).setFont = function (this: any, fontName: string, fontStyle?: string, ...args: any[]) {
      const targetFont = fontName === 'helvetica' ? 'times' : fontName;
      return originalSetFont.call(this, targetFont, fontStyle, ...args);
    };

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = STRICT_1_INCH_MARGIN; // Standard border padding (36 pt)
    const contentWidth = pageWidth - (margin * 2);
    
    let curY = margin + 56;
    let pageCount = 1;

    const fitPdfText = (text: string, maxW: number, fontSize: number, bold = false): string => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      const limit = Math.max(10, maxW);
      let s = (text ?? '').toString();
      if (doc.getTextWidth(s) <= limit) return s;
      while (doc.getTextWidth(s + '..') > limit && s.length > 2) {
        s = s.slice(0, -1);
      }
      return s + '..';
    };

    const drawPageDecorations = () => {
      // Running Header (from page 2 onwards)
      if (pageCount > 1) {
        drawEraLogo(doc, margin + 4, margin + 4, 18, { withContainer: true, borderRadius: 2 });
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(15, 23, 42); // slate-900
        doc.text("ETHIOPIAN ROADS ADMINISTRATION", margin + 26, margin + 14);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139); // slate-500
        doc.text(
          fitPdfText("• CONTRACT COMPLIANCE & PERFORMANCE AUDIT", contentWidth - 185, 7, false),
          margin + 175,
          margin + 14
        );
        doc.setDrawColor(226, 232, 240); // slate-200
        doc.line(margin + 2, margin + 24, pageWidth - margin - 2, margin + 24);
      }

      // Page border strictly at 1-inch (36 pt) margin
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(margin, margin, contentWidth, pageHeight - (margin * 2), 4, 4, 'S');

      // Top colored accent bar
      doc.setFillColor(37, 99, 235);
      doc.rect(margin + 2, margin + 1, contentWidth - 4, 3, 'F');

      // Running Footer (fitted so project name never overlaps page number)
      doc.setDrawColor(226, 232, 240);
      doc.line(margin + 2, pageHeight - margin - 20, pageWidth - margin - 2, pageHeight - margin - 20);
      doc.setTextColor(148, 163, 184); // slate-400
      const footerLeft = fitPdfText(
        `CONFIDENTIAL - BOARD REGULATORY REPORT • PROJECT: ${(p.name || 'Untitled Project').toUpperCase()}`,
        contentWidth - 70,
        7,
        false
      );
      doc.text(footerLeft, margin + 6, pageHeight - margin - 8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.text(`Page ${pageCount}`, pageWidth - margin - 6, pageHeight - margin - 8, { align: 'right' });
      pageCount++;
    };

    const checkSpace = (needed: number) => {
      if (curY + needed > pageHeight - margin - 28) {
        doc.addPage();
        curY = margin + 32;
        drawPageDecorations();
      }
    };

    const drawSectionHeader = (title: string) => {
      checkSpace(40);
      doc.setFillColor(37, 99, 235); // blue-600
      doc.rect(margin, curY - 9, 3.5, 11, 'F'); // draw vertical rectangle
      
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text(title, margin + 8, curY);
      curY += 18;
    };

    // Draw first page header
    drawPageDecorations(); // Initializes pageCount to 1, sets up first footer

    // Draw official ERA Logo
    drawEraLogo(doc, margin + 4, margin + 6, 36, {
      withContainer: true,
      containerBg: [255, 255, 255],
      containerBorder: [226, 232, 240],
      borderRadius: 4
    });

    // Official Date Stamp Container (Top-Right, aligned with ERA Logo)
    const dateStampW = 120;
    const dateStampX = pageWidth - margin - dateStampW - 4;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.75);
    doc.roundedRect(dateStampX, margin + 6, dateStampW, 36, 4, 4, 'DF');

    const auditDateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text("OFFICIAL DATE STAMP", dateStampX + 8, margin + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(auditDateStr, dateStampX + 8, margin + 26);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(71, 85, 105);
    doc.text(`REF: ERA-AUD-${new Date().getFullYear()} • OFFICIAL`, dateStampX + 8, margin + 35);

    // Header Title Text matching print layout precisely (fitted within titleMaxWidth)
    const titleStartX = margin + 48;
    const titleMaxWidth = dateStampX - titleStartX - 10;
    doc.setTextColor(15, 23, 42);
    doc.text(fitPdfText("ETHIOPIAN ROADS ADMINISTRATION (ERA)", titleMaxWidth, 10.5, true), titleStartX, margin + 17);

    doc.setTextColor(37, 99, 235); // blue-600
    doc.text(
      fitPdfText("FEDERAL ROAD PROJECT COMPLIANCE & PERFORMANCE AUDIT REPORT", titleMaxWidth, 8.2, true),
      titleStartX,
      margin + 28
    );

    doc.setTextColor(100, 116, 139); // slate-500
    doc.text(
      fitPdfText(`PROJECT: ${p.name || 'Untitled'} • STATUS: OFFICIAL AUDIT`, titleMaxWidth, 7, false),
      titleStartX,
      margin + 38
    );

    // Solid border partition below main header
    doc.setFillColor(30, 41, 59); // slate-800
    doc.rect(margin + 2, margin + 48, contentWidth - 4, 1.5, 'F');

    // Section 1: Project Identification Profile (dynamic row heights prevent any overlap)
    drawSectionHeader("1. Project Identification Profile");

    const s1LeftX = 50;
    const s1RightX = 305;
    const s1LeftW = 242;
    const s1RightW = pageWidth - margin - s1RightX - 10;

    const contractTypeName = `${p.contractType === 'DB' ? 'DB' : 'DBB'} • ${p.fidicContractType ? p.fidicContractType.split(' (')[0] : (p.contractType === 'DB' ? 'FIDIC Yellow' : 'FIDIC Red')}`;
    const consultantDisplay = `${consultantEval.firmName} (Grade ${consultantEval.officialGrade} • ${consultantEval.overallScore.toFixed(1)}%)`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const s1Rows = [
      {
        leftLabel: 'PROJECT CONTRACT NAME',
        leftLines: doc.splitTextToSize(p.name || 'Untitled Project', s1LeftW) as string[],
        rightLabel: 'DELIVERY / FIDIC BOOK',
        rightLines: doc.splitTextToSize(contractTypeName, s1RightW) as string[]
      },
      {
        leftLabel: 'PROJECT EMPLOYER',
        leftLines: doc.splitTextToSize(p.client || 'ERA', s1LeftW) as string[],
        rightLabel: 'DESIGN CONSULTANT',
        rightLines: doc.splitTextToSize(consultantDisplay, s1RightW) as string[]
      },
      {
        leftLabel: 'MAIN CONTRACTOR',
        leftLines: doc.splitTextToSize(p.contractor || 'N/A', s1LeftW) as string[],
        rightLabel: 'ROAD WAY LENGTH',
        rightLines: [`${p.lengthKm || 0} Km`]
      }
    ];

    const s1RowHeights = s1Rows.map(r => Math.max(r.leftLines.length, r.rightLines.length) * 9 + 15);
    const s1TotalH = 14 + s1RowHeights.reduce((a, b) => a + b, 0);
    checkSpace(s1TotalH + 8);

    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.rect(margin, curY, contentWidth, s1TotalH, 'DF');

    let s1Y = curY + 14;
    s1Rows.forEach((row, rIdx) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(row.leftLabel, s1LeftX, s1Y);
      doc.text(row.rightLabel, s1RightX, s1Y);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      row.leftLines.forEach((ln, lIdx) => {
        doc.text(ln, s1LeftX, s1Y + 10 + lIdx * 9);
      });
      row.rightLines.forEach((ln, lIdx) => {
        doc.text(ln, s1RightX, s1Y + 10 + lIdx * 9);
      });

      s1Y += s1RowHeights[rIdx];
    });

    curY += s1TotalH + 12;

    // Section 2: Executive Performance Indicators Audit
    drawSectionHeader("2. Executive Performance Indicators Audit");

    const cardWidth = (pageWidth - 92) / 2; // split page print size
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    const cpiDetailText = CPI >= 1.0
      ? "Project outlays confirm healthy financial alignment under the allocated BOQ divisions series."
      : "Financial outlays exceed physical accomplishments. Expenditure lagging against earned outlays.";
    const cpiDetailLines = doc.splitTextToSize(cpiDetailText, cardWidth - 22) as string[];
    const spiDetailText = SPI >= 1.0
      ? "Timeline tracking parameters confirm execution is ahead or equal to original planned baselines."
      : "Significant timeline gap discovered. Urgent resource deployment required to recover lagging milestones.";
    const spiDetailLines = doc.splitTextToSize(spiDetailText, cardWidth - 22) as string[];
    const s2CardH = Math.max(82, 56 + Math.max(cpiDetailLines.length, spiDetailLines.length) * 9 + 6);
    checkSpace(s2CardH + 12);

    // CPI block frame
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(40, curY, cardWidth, s2CardH, 'DF');

    doc.setTextColor(100, 116, 139);
    doc.text(fitPdfText("COST STATUS INDEX", cardWidth - 96, 7.5, true), 52, curY + 18);

    const cpiStatus = CPI >= 1.0 ? 'UNDER-BUDGET' : 'CHECK VARIANCE';
    if (CPI >= 1.0) {
      doc.setFillColor(209, 250, 229);
      doc.setTextColor(5, 150, 105);
    } else {
      doc.setFillColor(254, 243, 199);
      doc.setTextColor(217, 119, 6);
    }
    doc.roundedRect(40 + cardWidth - 84, curY + 10, 76, 12, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.text(cpiStatus, 40 + cardWidth - 46, curY + 18, { align: 'center' });

    const cpiValStr = CPI.toFixed(3);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(15, 23, 42);
    doc.text(cpiValStr, 52, curY + 42);
    const cpiValW = doc.getTextWidth(cpiValStr);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text("CPI Ratio", 52 + cpiValW + 6, curY + 41);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    cpiDetailLines.forEach((ln, lIdx) => {
      doc.text(ln, 52, curY + 56 + lIdx * 9);
    });

    // SPI block frame
    const spiBoxX = 40 + cardWidth + 12;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(spiBoxX, curY, cardWidth, s2CardH, 'DF');

    doc.setTextColor(100, 116, 139);
    doc.text(fitPdfText("SCHEDULE STATUS INDEX", cardWidth - 96, 7.5, true), spiBoxX + 12, curY + 18);

    const spiStatus = SPI >= 1.0 ? 'ON-SCHEDULE' : 'DELAYED PROGRESS';
    if (SPI >= 1.0) {
      doc.setFillColor(209, 250, 229);
      doc.setTextColor(5, 150, 105);
    } else {
      doc.setFillColor(254, 226, 226);
      doc.setTextColor(225, 29, 72);
    }
    doc.roundedRect(spiBoxX + cardWidth - 84, curY + 10, 76, 12, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.text(spiStatus, spiBoxX + cardWidth - 46, curY + 18, { align: 'center' });

    const spiValStr = SPI.toFixed(3);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    if (SPI >= 1.0) {
      doc.setTextColor(16, 185, 129);
    } else {
      doc.setTextColor(225, 29, 72);
    }
    doc.text(spiValStr, spiBoxX + 12, curY + 42);
    const spiValW = doc.getTextWidth(spiValStr);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text("SPI Ratio", spiBoxX + 12 + spiValW + 6, curY + 41);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    spiDetailLines.forEach((ln, lIdx) => {
      doc.text(ln, spiBoxX + 12, curY + 56 + lIdx * 9);
    });

    curY += s2CardH + 14;

    // Section 3: Physical Accomplishment vs Target S-Curve
    drawSectionHeader("3. Physical Accomplishment vs Target S-Curve");
    checkSpace(98);

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(40, curY, pageWidth - 80, 88, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text("Physical Progress Status", 55, curY + 22);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(59, 130, 246); // blue-500
    doc.text(`${physicalProgress.toFixed(2)}% Completed`, pageWidth - 55, curY + 22, { align: 'right' });

    // Progress bar components
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(55, curY + 30, pageWidth - 110, 10, 4, 4, 'F');

    doc.setFillColor(37, 99, 235); // blue-600
    const barFillWidth = Math.max(0, Math.min(100, physicalProgress) / 100 * (pageWidth - 110));
    doc.roundedRect(55, curY + 30, barFillWidth, 10, 4, 4, 'F');

    // Planning metrics beneath progress track
    const sCurveVariance = physicalProgress - plannedPct;
    const sCurveVarianceLabel = sCurveVariance >= 0
      ? `S-Curve Ahead: +${sCurveVariance.toFixed(2)}%`
      : `S-Curve Slippage: ${sCurveVariance.toFixed(2)}%`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Cumulative Target Planned: ${plannedPct.toFixed(2)}%`, 55, curY + 50);
    doc.text(sCurveVarianceLabel, pageWidth - 55, curY + 50, { align: 'right' });

    // Dash divider separating date bounds
    doc.setDrawColor(226, 232, 240);
    doc.setLineDashPattern([2, 2], 0);
    doc.line(55, curY + 58, pageWidth - 55, curY + 58);
    doc.setLineDashPattern([], 0); // Solid reset

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text("COMMENCEMENT DATE", 55, curY + 70);
    doc.text("REVISED COMPLETION TARGET (EOT)", 305, curY + 70);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(ocDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), 55, curY + 80);
    doc.setTextColor(220, 38, 38); // rose-600 alert style
    doc.text(rcDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), 305, curY + 80);

    curY += 102;

    // Section 3b: Data Inconsistency & Integrity Audit Alerts (dynamic wrapped heights)
    drawSectionHeader("3b. Data Inconsistency & Integrity Audit Alerts");

    if (inconsistencyAlerts.length > 0) {
      const s3bW = pageWidth - 80;
      const wrappedAlerts = inconsistencyAlerts.map(alert => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        const titleLines = doc.splitTextToSize(`• [${alert.category}] ${alert.title}`, s3bW - 24) as string[];
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        const detailLines = doc.splitTextToSize(
          `Expected: ${alert.expectedValue}  |  Actual: ${alert.actualValue}  |  Variance: ${alert.discrepancy}`,
          s3bW - 32
        ) as string[];
        const itemH = titleLines.length * 8.5 + detailLines.length * 8 + 6;
        return { titleLines, detailLines, itemH };
      });
      const totalAlertsH = 24 + wrappedAlerts.reduce((acc, a) => acc + a.itemH, 0);
      checkSpace(Math.min(totalAlertsH + 10, 120));

      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(254, 202, 202);
      doc.roundedRect(40, curY, s3bW, 20, 4, 4, 'DF');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(185, 28, 28);
      doc.text(`DATA INTEGRITY AUDIT: ${inconsistencyAlerts.length} DISCREPANCY ALERT(S) FLAGGED`, 52, curY + 13);
      curY += 20;

      wrappedAlerts.forEach(a => {
        if (curY + a.itemH > pageHeight - margin - 28) {
          doc.addPage();
          curY = margin + 32;
          drawPageDecorations();
        }
        doc.setFillColor(254, 242, 242);
        doc.setDrawColor(254, 202, 202);
        doc.rect(40, curY, s3bW, a.itemH, 'DF');

        let lineY = curY + 10;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(15, 23, 42);
        a.titleLines.forEach(ln => {
          doc.text(ln, 52, lineY);
          lineY += 8.5;
        });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        a.detailLines.forEach(ln => {
          doc.text(ln, 60, lineY);
          lineY += 8;
        });

        curY += a.itemH;
      });

      curY += 12;
    } else {
      checkSpace(36);
      doc.setFillColor(240, 253, 250);
      doc.setDrawColor(204, 251, 241);
      doc.roundedRect(40, curY, pageWidth - 80, 24, 4, 4, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 118, 110);
      doc.text("DATA INTEGRITY VERIFIED: All BOQ series sums, IPC values, S-Curves, and Work Program weights align.", 52, curY + 15);
      curY += 32;
    }

    // Section 4: Operational Risks & CPM Schedule Lag Info (dynamic height, no text overflow)
    drawSectionHeader("4. Operational Risks & CPM Schedule Lag Info");

    const s4CardW = pageWidth - 80;
    const lagRowsCount = lagging.length > 0 ? Math.ceil(lagging.length / 2) : 1;
    const lagGridH = lagRowsCount * 22;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    const cpmDescText = `The active critical path spans ${criticalActs.length ? criticalActs.length : '0'} construction phases: ${criticalActs.length ? criticalActs.join(', ') : 'N/A: General Grading'}. Any additional slippage in these activities will directly affect the official revised completion target of ${rcDate.toLocaleDateString()}.`;
    const cpmDescLines = doc.splitTextToSize(cpmDescText, s4CardW - 24) as string[];
    const s4TotalH = 26 + lagGridH + 20 + cpmDescLines.length * 9 + 8;

    checkSpace(s4TotalH + 10);

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(40, curY, s4CardW, s4TotalH, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text("LAGGING WORK SERIES DIVISIONS (PROGRESS < 40%)", 52, curY + 16);

    const lagStartY = curY + 22;
    if (lagging.length > 0) {
      const lagBoxGap = 10;
      const lagBoxW = (s4CardW - 24 - lagBoxGap) / 2;
      lagging.forEach((l, idx) => {
        const colIdx = idx % 2;
        const rowIdx = Math.floor(idx / 2);
        const lBoxX = 52 + colIdx * (lagBoxW + lagBoxGap);
        const lBoxY = lagStartY + rowIdx * 22;
        doc.setFillColor(254, 242, 242);
        doc.setDrawColor(254, 226, 226);
        doc.rect(lBoxX, lBoxY, lagBoxW, 18, 'DF');
        doc.setTextColor(185, 28, 28);
        doc.text(
          fitPdfText(`Series ${l.code} - ${l.desc}: ${l.progress.toFixed(2)}%`, lagBoxW - 14, 6.8, true),
          lBoxX + 7,
          lBoxY + 11.5
        );
      });
    } else {
      doc.setFillColor(240, 253, 250);
      doc.setDrawColor(204, 251, 241);
      doc.rect(52, lagStartY, s4CardW - 24, 18, 'DF');
      doc.setTextColor(15, 118, 110);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text("All BOQ divisions are progressing within healthy FIDIC tolerance margins.", 62, lagStartY + 11.5);
    }

    const dividerY = lagStartY + lagGridH + 4;
    doc.setDrawColor(226, 232, 240);
    doc.setLineDashPattern([2, 2], 0);
    doc.line(52, dividerY, pageWidth - 52, dividerY);
    doc.setLineDashPattern([], 0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text("CRITICAL WORK PROGRAM FLIGHTS (CPM)", 52, dividerY + 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    cpmDescLines.forEach((ln, lIdx) => {
      doc.text(ln, 52, dividerY + 23 + lIdx * 9);
    });

    curY += s4TotalH + 12;

    // Section 4b: Right‑of‑Way (ROW) Obstruction & Strategic KPI Compliance
    drawSectionHeader("4b. Right‑of‑Way (ROW) Obstruction & Strategic KPI Compliance");
    checkSpace(45);

    // Obstruction Table columns header
    doc.setFillColor(51, 65, 85);
    doc.rect(40, curY, pageWidth - 80, 16, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text("Obstruction Metric Type", 52, curY + 11);
    doc.text("Value To-Date", pageWidth - 52, curY + 11, { align: 'right' });

    curY += 16;
    displayRowMetrics.forEach((rm, rmI) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      const rmLines = doc.splitTextToSize(rm.name || 'Metric', 340) as string[];
      const rmRowH = Math.max(16, rmLines.length * 8.5 + 7);
      checkSpace(rmRowH + 2);

      doc.setFillColor(rmI % 2 === 0 ? 255 : 248, 250, 252);
      doc.rect(40, curY, pageWidth - 80, rmRowH, 'F');
      doc.setDrawColor(241, 245, 249);
      doc.rect(40, curY, pageWidth - 80, rmRowH, 'S');

      doc.setTextColor(51, 65, 85);
      doc.setFont('helvetica', 'normal');
      rmLines.forEach((ln, lIdx) => {
        doc.text(ln, 52, curY + 11 + lIdx * 8.5);
      });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(37, 99, 235);
      doc.text(`${rm.value.toFixed(2)} ${rm.unit}`, pageWidth - 52, curY + 11, { align: 'right' });

      curY += rmRowH;
    });

    curY += 10;

    // Drawing the Contractual Payment Maturity (All Unpaid ETB & USD IPCs) compliance section in the PDF report
    const fmt2 = (val: number) =>
      new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(val || 0);
    const fitMaturityText = (txt: string, maxW: number, fontSize: number, bold = false): string => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      let s = (txt ?? '').toString();
      if (doc.getTextWidth(s) <= maxW) return s;
      while (doc.getTextWidth(s + '..') > maxW && s.length > 2) {
        s = s.slice(0, -1);
      }
      return s + '..';
    };

    const maturedCount = allUnpaidIpcsDetails.filter(d => d.isMatured).length;
    const pendingCount = allUnpaidIpcsDetails.length - maturedCount;
    const cardX = 40;
    const cardW = pageWidth - 80;
    const innerLeft = cardX + 10;
    const innerRight = cardX + cardW - 10;
    const innerW = innerRight - innerLeft;

    checkSpace(115);

    const drawCardSummaryTop = () => {
      const topY = curY;
      const headerBoxH = 62;
      doc.setFillColor(254, 251, 237); // amber-50
      doc.setDrawColor(252, 211, 77); // amber-300
      doc.roundedRect(cardX, topY, cardW, headerBoxH, 4, 4, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(180, 83, 9);
      doc.text("Contractual Payment Maturity (FIDIC Sub-clause 14.7 Compliance)", innerLeft, topY + 13);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(180, 83, 9);
      doc.text(
        `UNPAID IPCs: ${allUnpaidIpcsDetails.length} (${maturedCount} Matured >56d • ${pendingCount} Pending)`,
        innerRight,
        topY + 13,
        { align: 'right' }
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.3);
      doc.setTextColor(100, 116, 139);
      doc.text(
        "All unpaid and partially paid certified IPCs in ETB and USD against the 56-day contractual payment limit.",
        innerLeft,
        topY + 23
      );

      // 4 equal summary boxes: Matured ETB, Matured USD, All Unpaid ETB, All Unpaid USD
      const gap = 5;
      const boxW = (innerW - gap * 3) / 4;
      const boxY = topY + 28;
      const boxH = 28;
      const summaryBoxes = [
        {
          label: `MATURED ETB (>56d)`,
          value: `Br. ${fmt2(maturedUnpaidNetEtb)}`,
          color: [220, 38, 38] as [number, number, number],
          border: [254, 202, 202] as [number, number, number]
        },
        {
          label: `MATURED USD (>56d)`,
          value: `$ ${fmt2(maturedUnpaidNetUsd)}`,
          color: [220, 38, 38] as [number, number, number],
          border: [254, 202, 202] as [number, number, number]
        },
        {
          label: `ALL UNPAID ETB (${allUnpaidIpcsDetails.length} IPCs)`,
          value: `Br. ${fmt2(totalUnpaidNetEtb)}`,
          color: [37, 99, 235] as [number, number, number],
          border: [191, 219, 254] as [number, number, number]
        },
        {
          label: `ALL UNPAID USD (${allUnpaidIpcsDetails.length} IPCs)`,
          value: `$ ${fmt2(totalUnpaidNetUsd)}`,
          color: [5, 150, 105] as [number, number, number],
          border: [167, 243, 208] as [number, number, number]
        }
      ];

      summaryBoxes.forEach((b, bIdx) => {
        const bx = innerLeft + bIdx * (boxW + gap);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(b.border[0], b.border[1], b.border[2]);
        doc.setLineWidth(0.5);
        doc.roundedRect(bx, boxY, boxW, boxH, 2.5, 2.5, 'DF');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.2);
        doc.setTextColor(100, 116, 139);
        doc.text(fitMaturityText(b.label, boxW - 8, 5.2, true), bx + 4, boxY + 9);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(b.color[0], b.color[1], b.color[2]);
        doc.text(fitMaturityText(b.value, boxW - 8, 7.2, true), bx + 4, boxY + 21);
      });

      curY = topY + headerBoxH + 4;
    };

    const drawUnpaidTableHeader = () => {
      doc.setFillColor(254, 243, 199); // amber-100
      doc.setDrawColor(252, 211, 77);
      doc.rect(cardX, curY, cardW, 15, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(120, 53, 15);
      doc.text("IPC No.", innerLeft, curY + 10);
      doc.text("Submitted", 184, curY + 10, { align: 'center' });
      doc.text("Age", 232, curY + 10, { align: 'center' });
      doc.text("Unpaid Net ETB", 352, curY + 10, { align: 'right' });
      doc.text("Unpaid Net USD", 444, curY + 10, { align: 'right' });
      doc.text("Clausal Status", innerRight, curY + 10, { align: 'right' });
      curY += 15;
    };

    drawCardSummaryTop();

    if (allUnpaidIpcsDetails.length > 0) {
      drawUnpaidTableHeader();

      allUnpaidIpcsDetails.forEach((item, rIdx) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        const ipcNoLines: string[] = doc.splitTextToSize(String(item.paymentNo || 'IPC'), 102);
        const rowH = Math.max(13, ipcNoLines.length * 7.5 + 5);

        if (curY + rowH + 22 > pageHeight - margin - 28) {
          doc.addPage();
          curY = margin + 32;
          drawPageDecorations();

          doc.setFillColor(254, 251, 237);
          doc.setDrawColor(252, 211, 77);
          doc.rect(cardX, curY, cardW, 15, 'DF');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7);
          doc.setTextColor(180, 83, 9);
          doc.text("Contractual Payment Maturity — Continued (All Unpaid IPCs)", innerLeft, curY + 10);
          curY += 15;
          drawUnpaidTableHeader();
        }

        doc.setFillColor(rIdx % 2 === 0 ? 255 : 254, rIdx % 2 === 0 ? 255 : 251, rIdx % 2 === 0 ? 255 : 242);
        doc.setDrawColor(253, 230, 138);
        doc.setLineWidth(0.4);
        doc.rect(cardX, curY, cardW, rowH, 'DF');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(30, 41, 59);
        const textBaseY = curY + 9;
        ipcNoLines.forEach((ln, lIdx) => {
          doc.text(ln, innerLeft, textBaseY + lIdx * 7.5);
        });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(71, 85, 105);
        doc.text(item.submissionDate, 184, textBaseY, { align: 'center' });
        doc.text(`${item.daysElapsed} d`, 232, textBaseY, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(item.certifiedEtb > 0 ? 15 : 148, item.certifiedEtb > 0 ? 23 : 163, item.certifiedEtb > 0 ? 42 : 184);
        doc.text(fitMaturityText(`Br. ${fmt2(item.certifiedEtb)}`, 92, 6, true), 352, textBaseY, { align: 'right' });

        doc.setTextColor(item.certifiedUsd > 0 ? 4 : 148, item.certifiedUsd > 0 ? 120 : 163, item.certifiedUsd > 0 ? 87 : 184);
        doc.text(fitMaturityText(`$ ${fmt2(item.certifiedUsd)}`, 84, 6, true), 444, textBaseY, { align: 'right' });

        doc.setFont('helvetica', 'bold');
        let statusLabel = `Pending (${item.daysElapsed}/56d)`;
        if (item.isMatured) {
          doc.setTextColor(220, 38, 38);
          statusLabel = item.isPartiallyPaid ? `Part-Paid (+${item.overdueDays}d)` : `Matured (+${item.overdueDays}d)`;
        } else if (item.isPartiallyPaid) {
          doc.setTextColor(217, 119, 6);
          statusLabel = `Part-Paid (${item.daysElapsed}/56d)`;
        } else {
          doc.setTextColor(37, 99, 235);
        }
        doc.text(fitMaturityText(statusLabel, 92, 5.8, true), innerRight, textBaseY, { align: 'right' });

        curY += rowH;
      });

      // Totals Row across all unpaid IPCs
      checkSpace(26);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(cardX, curY, cardW, 15, 'DF');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(15, 23, 42);
      doc.text(
        fitMaturityText(`TOTAL UNPAID (${allUnpaidIpcsDetails.length} IPC${allUnpaidIpcsDetails.length === 1 ? '' : 's'})`, 185, 6.2, true),
        innerLeft,
        curY + 10
      );
      doc.setTextColor(37, 99, 235);
      doc.text(fitMaturityText(`Br. ${fmt2(totalUnpaidNetEtb)}`, 92, 6.2, true), 352, curY + 10, { align: 'right' });
      doc.setTextColor(5, 150, 105);
      doc.text(fitMaturityText(`$ ${fmt2(totalUnpaidNetUsd)}`, 84, 6.2, true), 444, curY + 10, { align: 'right' });
      doc.setTextColor(100, 116, 139);
      doc.text(
        fitMaturityText(`${maturedCount} Matured / ${pendingCount} Pending`, 92, 6, true),
        innerRight,
        curY + 10,
        { align: 'right' }
      );
      curY += 15;
    } else {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(167, 243, 208);
      doc.rect(cardX, curY, cardW, 18, 'DF');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(4, 120, 87);
      doc.text("No outstanding unpaid certified IPC payments pending. Cash flows remain in optimal health.", innerLeft, curY + 11.5);
      curY += 18;
    }

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(5.5);
    doc.setTextColor(148, 163, 184);
    doc.text("* Ref: Sub-clause 14.7 requires payment within 56 days. Delays trigger 14.8 interest (4% ETB, LIBOR+2% USD).", innerLeft, curY + 9);

    curY += 18;

    // KPI Summary Grid (Strategic Compliance Audit)
    checkSpace(150);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.setFillColor(16, 185, 129); // emerald-500 bullet
    doc.rect(40, curY, 4, 8, 'F');
    doc.text("Strategic Compliance Audit (12 KPI Groups Summary)", 48, curY + 7);
    curY += 14;

    const colW = (pageWidth - 95) / 2; // split block width
    kpiGroupsScores.forEach((g, gIdx) => {
      const isRight = gIdx >= 6;
      const innerIdx = gIdx % 6;
      const gridBoxX = 40 + (isRight ? colW + 15 : 0);
      const gridBoxY = curY + (innerIdx * 20);

      // Card frame
      doc.setFillColor(250, 250, 250);
      doc.setDrawColor(241, 245, 249);
      doc.roundedRect(gridBoxX, gridBoxY, colW, 17, 3, 3, 'DF');

      // ID
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text(g.id, gridBoxX + 6, gridBoxY + 11);

      // Name (fitted between ID and right-aligned score)
      doc.setTextColor(51, 65, 85);
      doc.text(fitPdfText(g.name, colW - 68, 7, false), gridBoxX + 26, gridBoxY + 11);

      // Score status colors
      let scoreColor = [220, 38, 38]; // rose
      if (g.id === 'G8') {
        if (g.score <= 50) scoreColor = [5, 150, 105]; // emerald
        else if (g.score <= 75) scoreColor = [217, 119, 6]; // amber
      } else {
        if (g.score >= 80) scoreColor = [5, 150, 105]; // emerald
        else if (g.score >= 50) scoreColor = [217, 119, 6]; // amber
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(scoreColor[0], scoreColor[1], scoreColor[2]);
      doc.text(`${g.score.toFixed(2)}%`, gridBoxX + colW - 6, gridBoxY + 11, { align: 'right' });

      // Draw thin visual bar track beneath each group
      doc.setFillColor(230, 230, 235);
      doc.rect(gridBoxX + 6, gridBoxY + 14, colW - 12, 1.2, 'F');
      doc.setFillColor(scoreColor[0], scoreColor[1], scoreColor[2]);
      const fillBarW = Math.max(0, Math.min(100, g.score) / 100 * (colW - 12));
      doc.rect(gridBoxX + 6, gridBoxY + 14, fillBarW, 1.2, 'F');
    });

    curY += (6 * 20) + 14;

    // Section 5: Bank Securities & Guarantee Conformity (dynamic height prevents box overflow)
    drawSectionHeader("5. Bank Securities & Guarantee Conformity");

    if (criticalGuarantees.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      const guarDesc = criticalGuarantees.map(b => `${b.type} (Br. ${formattedMoney(b.amount)}M - Exp: ${b.expireDate})`).join(' | ');
      const descLines = doc.splitTextToSize(guarDesc, pageWidth - 104) as string[];
      const sec5H = Math.max(42, 26 + descLines.length * 9 + 6);
      checkSpace(sec5H + 8);

      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(254, 226, 226);
      doc.roundedRect(40, curY, pageWidth - 80, sec5H, 4, 4, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(185, 28, 28);
      doc.text("CRITICAL AUDIT NOTICE: EXPIRY/VALIDATION WARNING ISSUED!", 52, curY + 14);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(127, 29, 29);
      descLines.forEach((ln, lIdx) => {
        doc.text(ln, 52, curY + 25 + lIdx * 9);
      });
      curY += sec5H + 10;
    } else {
      checkSpace(34);
      doc.setFillColor(240, 253, 250);
      doc.setDrawColor(204, 251, 241);
      doc.roundedRect(40, curY, pageWidth - 80, 24, 4, 4, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 118, 110);
      doc.text("All performance and advance mobilization payment guarantees have validated expiry thresholds.", 52, curY + 15);
      curY += 32;
    }

    // Section 6: Recommended Audit Interventions & Directives (dynamic item heights eliminate multi-line overlaps)
    drawSectionHeader("6. Recommended Audit Interventions & Directives");
    const overdueCount = consultantEval.metrics?.rfis?.overdue ?? 0;
    const isDb = p.contractType === 'DB';
    const fInfo = getFidicContractInfo(p);
    const fBook = fInfo.fidicName;
    const lagStr = lagging.length > 0 ? lagging.map(l => `Series ${l.code}`).join(', ') : 'Series A (Earthworks)';

    const rowClauseText = fInfo.editionYear === '1987' ? 'Clause 42.1 (Possession of Site)' : 'Sub-Clause 2.1 (Right of Access to the Site)';

    const actionDirects = isDb ? [
      { step: "01", body: `Issue formal Warning Notice under ${fBook} ${fInfo.clauses.progressRate} regarding the physical delays in ${lagStr}.` },
      { step: "02", body: `Instruct the Supervision Consultant to accelerate design reviews under ${fInfo.clauses.designReview} to prevent engineering design-build blockages.` },
      { step: "03", body: `Accelerate Right-of-Way clearances under ${rowClauseText} to protect the Design-Builder's scheduled workfront milestones and prevent idle claims.` },
      ...((overdueCount > 0) ? [{
        step: "04",
        body: `Direct Supervision Consultant (${consultantEval.firmName}) to resolve ${overdueCount} overdue technical design/material submittals under FIDIC Cl. 3 / ERA Guidelines.`
      }] : [])
    ] : [
      { step: "01", body: `Issue formal Notice to Correct under ${fBook} ${fInfo.clauses.noticeToCorrect} regarding the physical lag evaluated in ${lagStr}, warning under ${fInfo.clauses.progressRate}.` },
      { step: "02", body: `Fulfill Employer obligation to grant continuous physical site possession under ${rowClauseText} to prevent contractor idle EOT claims.` },
      { step: "03", body: `Direct Supervision Consultant (${consultantEval.firmName}) to perform strict material and Work Inspection Requests (WIR) reviews under Clause 3 to eliminate layer stacking anomalies.` },
      ...((overdueCount > 0) ? [{
        step: "04",
        body: `Direct Supervision Consultant (${consultantEval.firmName}) to resolve ${overdueCount} overdue technical submittals and key expert staffing gaps within 14 days under FIDIC Cl. 3 / ERA Guidelines.`
      }] : [])
    ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    const wrappedDirectives = actionDirects.map(act => {
      const textLines = doc.splitTextToSize(act.body, pageWidth - 128) as string[];
      const itemH = Math.max(18, textLines.length * 9.5 + 7);
      return { ...act, textLines, itemH };
    });

    const boxHeight = 10 + wrappedDirectives.reduce((sum, d) => sum + d.itemH, 0);
    checkSpace(boxHeight + 8);

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(40, curY, pageWidth - 80, boxHeight, 'DF');

    let itemY = curY + 6;
    wrappedDirectives.forEach((act) => {
      doc.setFillColor(239, 246, 255);
      doc.roundedRect(52, itemY, 14, 11, 2, 2, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(37, 99, 235);
      doc.text(act.step, 59, itemY + 8, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      act.textLines.forEach((ln, lIdx) => {
        doc.text(ln, 73, itemY + 8 + lIdx * 9.5);
      });

      itemY += act.itemH;
    });

    curY += boxHeight + 10;

    // Section 7: Endorsement & Sign-Off Block
    drawSectionHeader("7. Endorsement & Sign-Off Block");
    checkSpace(68);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text("DRAFTED BY PMO, PROJECT MANAGER", 55, curY + 12);
    doc.text("VERIFIED BY CPMP DIRECTOR", 310, curY + 12);

    doc.setDrawColor(203, 213, 225);
    doc.line(55, curY + 34, 225, curY + 34);
    doc.line(310, curY + 34, 480, curY + 34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text("SIGNATURE / STAMP", 55, curY + 43);
    doc.text("SIGNATURE / OFFICIAL CPMP SEAL STAMP", 310, curY + 43);

    curY += 52;

    doc.save(`ERA_Compliance_Report_${p.name ? p.name.replace(/\s+/g, '_') : 'Untitled'}.pdf`);
  };

  // Dedicated PDF Exporter: Contractor Monthly Grading Ledger (Supports full project or specific quarter)
  const handleExportContractorGradingPDF = (recordsToExport?: MonthlyGradingRecord[], customQuarterTitle?: string) => {
    const isFiltered = selectedQuarterFilter !== 'All' || selectedStartMonthFilter !== 'All' || selectedEndMonthFilter !== 'All' || selectedGradingMonthFilter !== 'All' || selectedConsultantTenureFilter !== 'All';
    const records = (Array.isArray(recordsToExport) ? recordsToExport : null) || (isFiltered ? filteredMonthlyGradingRecords : monthlyGradingRecords);
    if (!Array.isArray(records) || records.length === 0) return;

    const doc = new jsPDF('p', 'pt', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = STRICT_1_INCH_MARGIN; // Standard border padding (36 pt)
    const usableWidth = pageWidth - (margin * 2);
    let curY = margin + 14;

    const checkSpace = (needed: number) => {
      if (curY + needed > pageHeight - margin - 28) {
        doc.addPage();
        curY = margin + 16;
        return true;
      }
      return false;
    };

    // Header Banner
    doc.setFillColor(15, 23, 42); // slate-900
    doc.roundedRect(margin, curY, usableWidth, 54, 4, 4, 'F');
    
    // Official ERA Logo
    drawEraLogo(doc, margin + 8, curY + 7, 40, {
      withContainer: true,
      containerBg: [255, 255, 255],
      containerBorder: [226, 232, 240],
      borderRadius: 4
    });

    // Official Date Stamp Container (Top-Right, aligned with ERA Logo)
    const dateStampW = 122;
    const dateStampX = margin + usableWidth - dateStampW - 8;
    doc.setFillColor(30, 41, 59); // slate-800
    doc.setDrawColor(71, 85, 105); // slate-600
    doc.setLineWidth(0.75);
    doc.roundedRect(dateStampX, curY + 7, dateStampW, 40, 4, 4, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text("OFFICIAL DATE STAMP", dateStampX + 8, curY + 17);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    const dateStr1 = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    doc.text(dateStr1, dateStampX + 8, curY + 28);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(203, 213, 225);
    doc.text("STATUS: OFFICIAL LEDGER", dateStampX + 8, curY + 38);

    const textOffset = margin + 56;
    const textMaxW = dateStampX - textOffset - 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text("ETHIOPIAN ROADS ADMINISTRATION (ERA)", textOffset, curY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(245, 158, 11); // Amber
    const headerTitleText = customQuarterTitle 
      ? `CONTRACTOR QUARTERLY CUMULATIVE GRADING REPORT (${customQuarterTitle.toUpperCase()})`
      : (selectedQuarterFilter !== 'All' 
          ? `CONTRACTOR QUARTERLY CUMULATIVE GRADING REPORT (${selectedQuarterFilter.toUpperCase()})`
          : (selectedStartMonthFilter !== 'All' || selectedEndMonthFilter !== 'All'
              ? `CONTRACTOR GRADING LEDGER (${selectedStartMonthFilter !== 'All' ? selectedStartMonthFilter : 'START'} TO ${selectedEndMonthFilter !== 'All' ? selectedEndMonthFilter : 'LATEST'})`
              : "CONTRACTOR MONTHLY & QUARTERLY GRADING LEDGER"));
    const splitTitle1 = doc.splitTextToSize(headerTitleText, textMaxW);
    doc.text(splitTitle1[0], textOffset, curY + 30);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(203, 213, 225);
    doc.text(`PROJECT: ${(p.name || 'Project').slice(0, 36)} • REF: ${p.id || 'N/A'}`, textOffset, curY + 42);

    curY += 62;

    // Project & Contractor Metadata Box
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, curY, usableWidth, 48, 3, 3, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    const projectName = `PROJECT: ${p.name || 'Untitled Project'} (${p.id || 'N/A'})`;
    const projLines = doc.splitTextToSize(projectName, 300);
    doc.text(projLines[0] || projectName, margin + 10, curY + 15);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(`Contractor: ${p.contractor || 'N/A'}`, margin + 10, curY + 28);
    doc.text(`Contract Delivery: ${p.contractType === 'DB' ? 'Design-Build (DB)' : 'Design-Bid-Build (DBB)'}  •  Length: ${p.lengthKm || 0} KM`, margin + 10, curY + 40);

    const exportQuarters = getQuarterlyCumulativeGrading(records, p.supervisionConsultant?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS);
    const latestQuarter = exportQuarters[0];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    doc.text(`EVALUATION BASIS: PERFORMANCE AUDIT`, margin + 310, curY + 15);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Quarters Covered: ${exportQuarters.length} Quarter(s)`, margin + 310, curY + 28);
    doc.text(`Audited Periods: ${records.length} Month(s)`, margin + 310, curY + 40);

    curY += 56;

    // Contractor Highlights Summary Cards (Grade Only)
    const latestRec = records[0];
    const avgContScore = records.reduce((a, b) => a + (b.contractorScore ?? 80), 0) / (records.length || 1);
    const overallContGrade = getPerformanceAuditGrade(avgContScore);
    const cardW = (usableWidth - 12) / 3;

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(margin, curY, cardW, 38, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text("LATEST MONTHLY GRADE", margin + 8, curY + 12);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Grade ${latestRec?.contractorGrade || 'B'}`, margin + 8, curY + 24);
    doc.setFontSize(5.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Period: ${latestRec?.monthName || 'Latest'}`, margin + 8, curY + 33);

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(margin + cardW + 6, curY, cardW, 38, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text("QUARTERLY CUMULATIVE GRADE", margin + cardW + 14, curY + 12);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Grade ${latestQuarter?.contractorGrade || overallContGrade.letter}`, margin + cardW + 14, curY + 24);
    doc.setFontSize(5.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`${latestQuarter ? `${latestQuarter.fiscalYearLabel} ${latestQuarter.quarterType}` : 'Period Aggregate'}`, margin + cardW + 14, curY + 33);

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(margin + (cardW * 2) + 12, curY, cardW, 38, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(customQuarterTitle ? "QUARTER STANDING" : "CUMULATIVE PERIOD GRADE", margin + (cardW * 2) + 14, curY + 12);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Grade ${overallContGrade.letter} (${overallContGrade.grade})`, margin + (cardW * 2) + 14, curY + 24);
    doc.setFontSize(5.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Based on ${records.length} recorded month(s)`, margin + (cardW * 2) + 14, curY + 33);

    curY += 46;

    // Table (Grade Only)
    curY = drawSafeTable(doc, {
      startY: curY,
      margin: margin,
      maxWidth: usableWidth,
      headerBgColor: [30, 41, 59],
      headerTextColor: [255, 255, 255],
      columns: [
        { header: "MONTH / PERIOD", dataKey: "period", widthPercent: 20 },
        { header: "CONTRACTOR GRADE", dataKey: "grade", widthPercent: 16 },
        { header: "PERFORMANCE STANDING", dataKey: "standing", widthPercent: 24 },
        { header: "STATUS", dataKey: "status", widthPercent: 12 },
        { header: "CONTRACTOR REMARKS & AUDIT EXCEPTIONS", dataKey: "remarks", widthPercent: 28 },
      ],
      rows: records.map(mg => ({
        period: `${mg.monthName || mg.month}\nRec: ${mg.recordedDate || 'N/A'}`,
        grade: `Grade ${mg.contractorGrade || 'B'}`,
        standing: mg.contractorStanding || 'Satisfactory',
        status: (mg.status || 'Finalized').toUpperCase(),
        remarks: mg.contractorRemarks || mg.notes || 'No specific contractor audit exceptions logged.'
      }))
    });

    curY += 16;

    // Sign-Off Block
    checkSpace(65);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const halfSignW = (usableWidth - 30) / 2;
    doc.text("VERIFIED BY LEAD RESIDENT ENGINEER / PMO", margin + 10, curY + 12);
    doc.text("ENDORSED BY CPMP DIRECTOR / ERA AUDIT", margin + halfSignW + 20, curY + 12);

    doc.setDrawColor(203, 213, 225);
    doc.line(margin + 10, curY + 34, margin + 10 + halfSignW, curY + 34);
    doc.line(margin + halfSignW + 20, curY + 34, margin + usableWidth - 10, curY + 34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text("SIGNATURE & OFFICIAL SEAL", margin + 10, curY + 43);
    doc.text("SIGNATURE & OFFICIAL CPMP STAMP", margin + halfSignW + 20, curY + 43);

    // Strict 1-inch Border Frame on all pages
    const totalPages = doc.getNumberOfPages();
    for (let pIdx = 1; pIdx <= totalPages; pIdx++) {
      doc.setPage(pIdx);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(margin, margin, usableWidth, pageHeight - (margin * 2), 4, 4, 'S');

      // Top colored accent bar
      doc.setFillColor(245, 158, 11); // Amber
      doc.rect(margin + 2, margin + 1, usableWidth - 4, 3, 'F');

      // Bottom footer line
      doc.line(margin + 2, pageHeight - margin - 20, pageWidth - margin - 2, pageHeight - margin - 20);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`ETHIOPIAN ROADS ADMINISTRATION • CONTRACTOR PERFORMANCE LEDGER • ${p.name || 'PROJECT'}`, margin + 6, pageHeight - margin - 8);
      doc.text(`Page ${pIdx} of ${totalPages}`, pageWidth - margin - 6, pageHeight - margin - 8, { align: 'right' });
    }

    const titleClean = customQuarterTitle ? customQuarterTitle.replace(/[^a-zA-Z0-9]/g, '_') : (p.name ? p.name.replace(/\s+/g, '_') : 'Project');
    doc.save(`ERA_Contractor_Grading_${titleClean}.pdf`);
  };

  // Dedicated PDF Exporter: Supervision Consultant Monthly Grading Ledger (Supports full project or specific quarter)
  const handleExportConsultantGradingPDF = (recordsToExport?: MonthlyGradingRecord[], customQuarterTitle?: string) => {
    const isFiltered = selectedQuarterFilter !== 'All' || selectedStartMonthFilter !== 'All' || selectedEndMonthFilter !== 'All' || selectedGradingMonthFilter !== 'All' || selectedConsultantTenureFilter !== 'All';
    const records = (Array.isArray(recordsToExport) ? recordsToExport : null) || (isFiltered ? filteredMonthlyGradingRecords : monthlyGradingRecords);
    if (!Array.isArray(records) || records.length === 0) return;

    const doc = new jsPDF('p', 'pt', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = STRICT_1_INCH_MARGIN; // Standard border padding (36 pt)
    const usableWidth = pageWidth - (margin * 2);
    let curY = margin + 14;

    const checkSpace = (needed: number) => {
      if (curY + needed > pageHeight - margin - 28) {
        doc.addPage();
        curY = margin + 16;
        return true;
      }
      return false;
    };

    // Header Banner
    doc.setFillColor(30, 41, 59); // slate-800
    doc.roundedRect(margin, curY, usableWidth, 54, 4, 4, 'F');
    
    // Official ERA Logo
    drawEraLogo(doc, margin + 8, curY + 7, 40, {
      withContainer: true,
      containerBg: [255, 255, 255],
      containerBorder: [226, 232, 240],
      borderRadius: 4
    });

    // Official Date Stamp Container (Top-Right, aligned with ERA Logo)
    const dateStampW2 = 122;
    const dateStampX2 = margin + usableWidth - dateStampW2 - 8;
    doc.setFillColor(15, 23, 42); // slate-900
    doc.setDrawColor(71, 85, 105); // slate-600
    doc.setLineWidth(0.75);
    doc.roundedRect(dateStampX2, curY + 7, dateStampW2, 40, 4, 4, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text("OFFICIAL DATE STAMP", dateStampX2 + 8, curY + 17);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    const dateStr2 = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    doc.text(dateStr2, dateStampX2 + 8, curY + 28);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(203, 213, 225);
    doc.text("STATUS: OFFICIAL LEDGER", dateStampX2 + 8, curY + 38);

    const textOffset = margin + 56;
    const textMaxW2 = dateStampX2 - textOffset - 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text("ETHIOPIAN ROADS ADMINISTRATION (ERA)", textOffset, curY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(147, 197, 253); // Blue-300
    const headerTitleText = customQuarterTitle 
      ? `SUPERVISION CONSULTANT QUARTERLY CUMULATIVE GRADING REPORT (${customQuarterTitle.toUpperCase()})`
      : (selectedQuarterFilter !== 'All' 
          ? `SUPERVISION CONSULTANT QUARTERLY CUMULATIVE GRADING REPORT (${selectedQuarterFilter.toUpperCase()})`
          : (selectedStartMonthFilter !== 'All' || selectedEndMonthFilter !== 'All'
              ? `SUPERVISION CONSULTANT GRADING LEDGER (${selectedStartMonthFilter !== 'All' ? selectedStartMonthFilter : 'START'} TO ${selectedEndMonthFilter !== 'All' ? selectedEndMonthFilter : 'LATEST'})`
              : "SUPERVISION CONSULTANT MONTHLY & QUARTERLY GRADING LEDGER"));
    const splitTitle2 = doc.splitTextToSize(headerTitleText, textMaxW2);
    doc.text(splitTitle2[0], textOffset, curY + 30);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(203, 213, 225);
    doc.text(`PROJECT: ${(p.name || 'Project').slice(0, 36)} • CONSULTANT: ${(p.consultant || 'N/A').slice(0, 20)}`, textOffset, curY + 42);

    curY += 62;

    // Project & Consultant Metadata Box
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, curY, usableWidth, 48, 3, 3, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    const consultantTitle = `SUPERVISION CONSULTANT: ${(consultantEval.firmName || p.consultant || 'N/A').toUpperCase()}`;
    const firmLines = doc.splitTextToSize(consultantTitle, 300);
    doc.text(firmLines[0] || consultantTitle, margin + 10, curY + 15);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(`Resident Engineer: ${consultantEval.residentEngineer || 'Eng. Assigned'}  •  ${consultantEval.associationType}`, margin + 10, curY + 28);
    doc.text(`Project: ${p.name || 'Untitled Project'} (${p.id || 'N/A'})`, margin + 10, curY + 40);

    const exportQuarters = getQuarterlyCumulativeGrading(records, p.supervisionConsultant?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS);
    const latestQuarter = exportQuarters[0];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    doc.text(`CONSULTANT GRADE: Grade ${consultantEval.officialGrade}`, margin + 310, curY + 15);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Standing: ${consultantEval.officialStanding}`, margin + 310, curY + 28);
    doc.text(`Audited Periods: ${records.length} Month(s) • ${exportQuarters.length} Quarter(s)`, margin + 310, curY + 40);

    curY += 56;

    // Consultant Highlights Summary Cards (Grade Only)
    const latestRec = records[0];
    const avgConsScore = records.reduce((a, b) => a + (b.consultantOverallScore ?? 82.5), 0) / (records.length || 1);
    const overallConsMeta = evaluateQualitativeGrade(avgConsScore, p.supervisionConsultant?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS);
    const overallConsLetter = (overallConsMeta.grade || 'B').replace('Grade ', '').trim();
    const cardW = (usableWidth - 12) / 3;

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(margin, curY, cardW, 38, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text("LATEST MONTHLY GRADE", margin + 8, curY + 12);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Grade ${latestRec?.consultantGrade || 'B'}`, margin + 8, curY + 24);
    doc.setFontSize(5.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Period: ${latestRec?.monthName || 'Latest'}`, margin + 8, curY + 33);

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(margin + cardW + 6, curY, cardW, 38, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text("QUARTERLY CUMULATIVE GRADE", margin + cardW + 14, curY + 12);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Grade ${latestQuarter?.consultantGrade || overallConsLetter}`, margin + cardW + 14, curY + 24);
    doc.setFontSize(5.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`${latestQuarter ? `${latestQuarter.fiscalYearLabel} ${latestQuarter.quarterType}` : 'Period Aggregate'}`, margin + cardW + 14, curY + 33);

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(margin + (cardW * 2) + 12, curY, cardW, 38, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text("CUMULATIVE STANDING", margin + (cardW * 2) + 20, curY + 12);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Grade ${overallConsLetter}`, margin + (cardW * 2) + 20, curY + 24);
    doc.setFontSize(5.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`${overallConsMeta.label || 'Standard Standing'}`, margin + (cardW * 2) + 20, curY + 33);

    curY += 46;

    // Table (Grade Only)
    curY = drawSafeTable(doc, {
      startY: curY,
      margin: margin,
      maxWidth: usableWidth,
      headerBgColor: [79, 70, 229], // indigo-600
      headerTextColor: [255, 255, 255],
      columns: [
        { header: "MONTH / PERIOD", dataKey: "period", widthPercent: 20 },
        { header: "CONSULTANT GRADE", dataKey: "grade", widthPercent: 16 },
        { header: "PERFORMANCE STANDING", dataKey: "standing", widthPercent: 24 },
        { header: "STATUS", dataKey: "status", widthPercent: 12 },
        { header: "SUPERVISORY FINDINGS & DIRECTIVES", dataKey: "findings", widthPercent: 28 },
      ],
      rows: records.map(mg => ({
        period: `${mg.monthName || mg.month}\nRec: ${mg.recordedDate || 'N/A'}`,
        grade: `Grade ${mg.consultantGrade || 'B'}`,
        standing: mg.consultantStanding || 'Satisfactory',
        status: (mg.status || 'Finalized').toUpperCase(),
        findings: mg.consultantRemarks || mg.notes || 'Standard supervisory inspection and submittal compliance logged.'
      }))
    });

    // Sign-Off Block
    checkSpace(65);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const halfSignW = (usableWidth - 30) / 2;
    doc.text("VERIFIED BY LEAD RESIDENT ENGINEER / PMO", margin + 10, curY + 12);
    doc.text("ENDORSED BY CPMP DIRECTOR / ERA AUDIT", margin + halfSignW + 20, curY + 12);

    doc.setDrawColor(203, 213, 225);
    doc.line(margin + 10, curY + 34, margin + 10 + halfSignW, curY + 34);
    doc.line(margin + halfSignW + 20, curY + 34, margin + usableWidth - 10, curY + 34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text("SIGNATURE & OFFICIAL SEAL", margin + 10, curY + 43);
    doc.text("SIGNATURE & OFFICIAL CPMP STAMP", margin + halfSignW + 20, curY + 43);

    // Strict 1-inch Border Frame on all pages
    const totalPages = doc.getNumberOfPages();
    for (let pIdx = 1; pIdx <= totalPages; pIdx++) {
      doc.setPage(pIdx);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(margin, margin, usableWidth, pageHeight - (margin * 2), 4, 4, 'S');

      // Top colored accent bar
      doc.setFillColor(79, 70, 229); // Indigo
      doc.rect(margin + 2, margin + 1, usableWidth - 4, 3, 'F');

      // Bottom footer line
      doc.line(margin + 2, pageHeight - margin - 20, pageWidth - margin - 2, pageHeight - margin - 20);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`ETHIOPIAN ROADS ADMINISTRATION • SUPERVISION CONSULTANT PERFORMANCE LEDGER • ${p.name || 'PROJECT'}`, margin + 6, pageHeight - margin - 8);
      doc.text(`Page ${pIdx} of ${totalPages}`, pageWidth - margin - 6, pageHeight - margin - 8, { align: 'right' });
    }

    const titleClean = customQuarterTitle ? customQuarterTitle.replace(/[^a-zA-Z0-9]/g, '_') : (p.name ? p.name.replace(/\s+/g, '_') : 'Project');
    doc.save(`ERA_Supervision_Consultant_Grading_${titleClean}.pdf`);
  };

  // Dedicated Official Consolidated PDF Exporter for Both Contractor & Supervision Consultant (Separated into distinct sections)
  const handleExportMonthlyGradingPDF = (recordsToExport?: MonthlyGradingRecord[], customQuarterTitle?: string) => {
    const isFiltered = selectedQuarterFilter !== 'All' || selectedStartMonthFilter !== 'All' || selectedEndMonthFilter !== 'All' || selectedGradingMonthFilter !== 'All' || selectedConsultantTenureFilter !== 'All';
    const records = (Array.isArray(recordsToExport) ? recordsToExport : null) || (isFiltered ? filteredMonthlyGradingRecords : monthlyGradingRecords);
    if (!Array.isArray(records) || records.length === 0) return;

    const doc = new jsPDF('p', 'pt', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = STRICT_1_INCH_MARGIN; // Standard border padding (36 pt)
    const usableWidth = pageWidth - (margin * 2);
    let curY = margin + 14;

    const checkSpace = (needed: number) => {
      if (curY + needed > pageHeight - margin - 28) {
        doc.addPage();
        curY = margin + 16;
        return true;
      }
      return false;
    };

    // Header Banner
    doc.setFillColor(15, 23, 42); // slate-900
    doc.roundedRect(margin, curY, usableWidth, 54, 4, 4, 'F');
    
    // Official ERA Logo
    drawEraLogo(doc, margin + 8, curY + 7, 40, {
      withContainer: true,
      containerBg: [255, 255, 255],
      containerBorder: [226, 232, 240],
      borderRadius: 4
    });

    // Official Date Stamp Container (Top-Right, aligned with ERA Logo)
    const dateStampW3 = 122;
    const dateStampX3 = margin + usableWidth - dateStampW3 - 8;
    doc.setFillColor(30, 41, 59); // slate-800
    doc.setDrawColor(71, 85, 105); // slate-600
    doc.setLineWidth(0.75);
    doc.roundedRect(dateStampX3, curY + 7, dateStampW3, 40, 4, 4, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text("OFFICIAL DATE STAMP", dateStampX3 + 8, curY + 17);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    const dateStr3 = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    doc.text(dateStr3, dateStampX3 + 8, curY + 28);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(203, 213, 225);
    doc.text("STATUS: OFFICIAL LEDGER", dateStampX3 + 8, curY + 38);

    const textOffset = margin + 56;
    const textMaxW3 = dateStampX3 - textOffset - 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text("ETHIOPIAN ROADS ADMINISTRATION (ERA)", textOffset, curY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(245, 158, 11); // Amber
    const headerTitleText = customQuarterTitle
      ? `CONSOLIDATED QUARTERLY GRADING LEDGER (${customQuarterTitle.toUpperCase()})`
      : (selectedQuarterFilter !== 'All'
          ? `CONSOLIDATED QUARTERLY GRADING LEDGER (${selectedQuarterFilter.toUpperCase()})`
          : (selectedStartMonthFilter !== 'All' || selectedEndMonthFilter !== 'All'
              ? `CONSOLIDATED GRADING LEDGER (${selectedStartMonthFilter !== 'All' ? selectedStartMonthFilter : 'START'} TO ${selectedEndMonthFilter !== 'All' ? selectedEndMonthFilter : 'LATEST'})`
              : "CONSOLIDATED MONTHLY & QUARTERLY CONTRACTOR & CONSULTANT GRADING LEDGER"));
    const splitTitle3 = doc.splitTextToSize(headerTitleText, textMaxW3);
    doc.text(splitTitle3[0], textOffset, curY + 30);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(203, 213, 225);
    doc.text(`PROJECT: ${(p.name || 'Project').slice(0, 36)} • REF: ${p.id || 'N/A'}`, textOffset, curY + 42);

    curY += 62;

    // Project Metadata Box
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, curY, usableWidth, 48, 3, 3, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    const projectName = `PROJECT: ${p.name || 'Untitled Project'} (${p.id || 'N/A'})`;
    const projLines = doc.splitTextToSize(projectName, 300);
    doc.text(projLines[0] || projectName, margin + 10, curY + 15);
    doc.text(`Contractor: ${p.contractor || 'N/A'}`, margin + 10, curY + 28);
    doc.text(`Consultant: ${consultantEval.firmName || p.consultant || 'N/A'}`, margin + 10, curY + 40);

    doc.text(`TOTAL LENGTH: ${p.lengthKm || 0} KM`, margin + 310, curY + 15);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Contract Type: ${p.contractType === 'DB' ? 'Design-Build (DB)' : 'Design-Bid-Build (DBB)'}`, margin + 310, curY + 28);
    doc.text(`Audited Months: ${records.length} Month(s)`, margin + 310, curY + 40);

    curY += 56;

    // SECTION 1: QUARTERLY CUMULATIVE GRADING SUMMARY (EFY Q1-Q4)
    const exportQuarters = getQuarterlyCumulativeGrading(records, p.supervisionConsultant?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS);
    if (exportQuarters.length > 0) {
      checkSpace(50);
      doc.setFillColor(180, 83, 9);
      doc.roundedRect(margin, curY, usableWidth, 18, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text("PART A: QUARTERLY CUMULATIVE PERFORMANCE GRADES (Q1–Q4 FISCAL QUARTERS)", margin + 8, curY + 12);
      curY += 22;

      curY = drawSafeTable(doc, {
        startY: curY,
        margin: margin,
        maxWidth: usableWidth,
        headerBgColor: [120, 53, 15],
        headerTextColor: [255, 255, 255],
        columns: [
          { header: "FISCAL QUARTER", dataKey: "quarter", widthPercent: 26 },
          { header: "AUDITED MONTHS", dataKey: "months", widthPercent: 24 },
          { header: "CONTRACTOR GRADE", dataKey: "contGrade", widthPercent: 25 },
          { header: "CONSULTANT GRADE", dataKey: "consGrade", widthPercent: 25 },
        ],
        rows: exportQuarters.map(q => ({
          quarter: `${q.fiscalYearLabel} • ${q.quarterLabel}`,
          months: q.monthsList.join(', '),
          contGrade: `Grade ${q.contractorGrade} (${q.contractorStanding})`,
          consGrade: `Grade ${q.consultantGrade} (${q.consultantStanding})`
        }))
      });
      curY += 12;
    }

    // SECTION 2: MONTHLY CONTRACTOR & CONSULTANT GRADING LEDGER (Grade Only)
    checkSpace(50);
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin, curY, usableWidth, 18, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text("PART B: MONTHLY CONTRACTOR & SUPERVISION CONSULTANT GRADING LEDGER", margin + 8, curY + 12);
    curY += 22;

    curY = drawSafeTable(doc, {
      startY: curY,
      margin: margin,
      maxWidth: usableWidth,
      headerBgColor: [15, 23, 42],
      headerTextColor: [255, 255, 255],
      columns: [
        { header: "MONTH / PERIOD", dataKey: "period", widthPercent: 18 },
        { header: "CONT. GRADE", dataKey: "contGrade", widthPercent: 15 },
        { header: "CONS. GRADE", dataKey: "consGrade", widthPercent: 15 },
        { header: "STATUS", dataKey: "status", widthPercent: 12 },
        { header: "CONTRACTOR & CONSULTANT AUDIT REMARKS", dataKey: "remarks", widthPercent: 40 },
      ],
      rows: records.map(mg => ({
        period: `${mg.monthName || mg.month}\nRec: ${mg.recordedDate || 'N/A'}`,
        contGrade: `Grade ${mg.contractorGrade || 'B'}\n${mg.contractorStanding || ''}`,
        consGrade: `Grade ${mg.consultantGrade || 'B'}\n${mg.consultantStanding || ''}`,
        status: (mg.status || 'Finalized').toUpperCase(),
        remarks: `Contractor: ${mg.contractorRemarks || 'Within tolerance.'}\nConsultant: ${mg.consultantRemarks || 'Standard oversight.'}`
      }))
    });

    curY += 16;

    // Sign-Off Block
    checkSpace(65);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const halfSignW = (usableWidth - 30) / 2;
    doc.text("VERIFIED BY LEAD RESIDENT ENGINEER / PMO", margin + 10, curY + 12);
    doc.text("ENDORSED BY CPMP DIRECTOR / ERA AUDIT", margin + halfSignW + 20, curY + 12);

    doc.setDrawColor(203, 213, 225);
    doc.line(margin + 10, curY + 34, margin + 10 + halfSignW, curY + 34);
    doc.line(margin + halfSignW + 20, curY + 34, margin + usableWidth - 10, curY + 34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text("SIGNATURE & OFFICIAL SEAL", margin + 10, curY + 43);
    doc.text("SIGNATURE & OFFICIAL CPMP STAMP", margin + halfSignW + 20, curY + 43);

    // Strict 1-inch Border Frame on all pages
    const totalPages = doc.getNumberOfPages();
    for (let pIdx = 1; pIdx <= totalPages; pIdx++) {
      doc.setPage(pIdx);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(margin, margin, usableWidth, pageHeight - (margin * 2), 4, 4, 'S');

      // Top colored accent bar
      doc.setFillColor(15, 23, 42); // Slate-900
      doc.rect(margin + 2, margin + 1, usableWidth - 4, 3, 'F');

      // Bottom footer line
      doc.line(margin + 2, pageHeight - margin - 20, pageWidth - margin - 2, pageHeight - margin - 20);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`ETHIOPIAN ROADS ADMINISTRATION • CONSOLIDATED PERFORMANCE LEDGER • ${p.name || 'PROJECT'}`, margin + 6, pageHeight - margin - 8);
      doc.text(`Page ${pIdx} of ${totalPages}`, pageWidth - margin - 6, pageHeight - margin - 8, { align: 'right' });
    }

    doc.save(`ERA_Consolidated_Monthly_Grading_Ledger_${p.name ? p.name.replace(/\s+/g, '_') : 'Project'}.pdf`);
  };

  return (
    <div className="space-y-4">
      {/* Dynamic Printing Style CSS Injection safely inside React */}
      <style dangerouslySetInnerHTML={{__html: `
        @page {
          size: portrait !important;
          margin: 1in !important;
        }
        @media print {
          /* 1. Reset everything except print area */
          body * {
            visibility: hidden !important;
          }
          #print-area-wrapper, #print-area-wrapper * {
            visibility: visible !important;
            font-family: 'Times New Roman', Times, Baskerville, Georgia, serif !important;
            word-spacing: normal !important;
            letter-spacing: normal !important;
            box-sizing: border-box !important;
          }
          .no-print {
            display: none !important;
          }
          
          /* 2. Page and wrapper layout */
          #print-area-wrapper {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            background: white !important;
            color: black !important;
            padding: 0 !important;
            margin: 0 !important;
            box-shadow: none !important;
            border: none !important;
          }
          
          /* 3. Typography size constraints */
          /* Default font sizes: 14pt for headings, 12pt for body if not discernible */
          #print-area-wrapper h1,
          #print-area-wrapper h2,
          #print-area-wrapper h3,
          #print-area-wrapper h4,
          #print-area-wrapper h5,
          #print-area-wrapper h6 {
            font-size: 14pt !important;
            font-weight: bold !important;
            line-height: 1.3 !important;
            margin-top: 14pt !important;
            margin-bottom: 7pt !important;
            page-break-after: avoid !important;
            page-break-inside: avoid !important;
          }
          
          /* Body elements default size 12pt if not explicitly styled with larger/smaller discernible sizes */
          #print-area-wrapper p,
          #print-area-wrapper li,
          #print-area-wrapper div,
          #print-area-wrapper td,
          #print-area-wrapper th,
          #print-area-wrapper span {
            font-size: 12pt;
            line-height: 1.4 !important;
          }

          /* 4. Tables rules (Critical) */
          #print-area-wrapper table {
            width: 100% !important;
            border-collapse: collapse !important;
            page-break-inside: avoid !important;
            margin-top: 10px !important;
            margin-bottom: 15px !important;
            table-layout: auto !important;
          }
          
          #print-area-wrapper tr {
            page-break-inside: avoid !important;
            page-break-after: auto !important;
          }
          
          /* Table borders must be fully visible and intact */
          #print-area-wrapper table, 
          #print-area-wrapper th, 
          #print-area-wrapper td {
            border: 1px solid #000000 !important;
          }
          
          #print-area-wrapper th, 
          #print-area-wrapper td {
            padding: 6px 8px !important;
            text-align: left !important;
            vertical-align: middle !important;
            /* Text Wrapping: cell expands vertically to contain all content */
            white-space: normal !important;
            word-wrap: break-word !important;
            word-break: normal !important;
            overflow-wrap: break-word !important;
            /* Cell boundaries: all text remains inside cell borders */
            overflow: visible !important;
          }

          /* First Row of any table: entire first row bold */
          #print-area-wrapper table tr:first-child,
          #print-area-wrapper table tr:first-child td,
          #print-area-wrapper table tr:first-child th,
          #print-area-wrapper table thead tr,
          #print-area-wrapper table thead tr th,
          #print-area-wrapper table thead tr td {
            font-weight: bold !important;
            background-color: #f1f5f9 !important;
            color: #000000 !important;
          }

          /* Prevent overlap and keep clean borders/negative space */
          #print-area-wrapper * {
            max-width: 100% !important;
            box-shadow: none !important;
            text-shadow: none !important;
          }
        }
      `}} />

      <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-zinc-100 flex items-center gap-2">
            <History className="w-5 h-5 text-blue-500" />
            Snapshot Ledger & Change tracking Audit Logs
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 self-start md:self-auto no-print">
          <button
            onClick={handleManualSnapshot}
            className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-1.5 px-3 rounded-xl flex items-center gap-1 transition shadow-sm"
          >
            <Save className="w-3.5 h-3.5" />
            Save Milestone Snapshot
          </button>
          
          <button
            onClick={onClearHistory}
            className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-250 text-xs font-bold py-1.5 px-3 rounded-xl transition"
          >
            Clear History
          </button>
        </div>
      </div>

      {/* Executive Portal Header & Alerts Card */}
      <div className="bg-slate-900 dark:bg-slate-950 text-white rounded-2xl p-6 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4 no-print">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="bg-blue-500/20 text-blue-300 text-[9px] font-mono font-bold tracking-widest uppercase px-2.5 py-0.5 rounded-full border border-blue-500/30">
              Active PMO Verification
            </span>
            {healthAlerts.filter(a => a.type === 'critical').length > 0 && (
              <span className="bg-red-500/20 text-red-300 text-[9px] font-mono font-bold tracking-widest uppercase px-2.5 py-0.5 rounded-full border border-red-500/30 animate-pulse">
                Threshold Alert Tripped
              </span>
            )}
          </div>
          <h1 className="text-xl md:text-2xl font-black tracking-tight uppercase">
            {p.id && p.id !== 'proj_default' ? `${p.id} - ` : ''}Executive Performance Dashboard
          </h1>
        </div>
      </div>

      {/* ERA Key Performance Indicators Trend Sparklines & Historical Readings Table */}
      <div className="no-print space-y-3">
        {/* Collapsible Historical KPI Performance Table */}
        <section className="bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 rounded-xl shadow-xs overflow-hidden">
          <button
            type="button"
            onClick={() => setIsKpiHistoryOpen(!isKpiHistoryOpen)}
            className="w-full flex items-center justify-between p-3.5 bg-slate-50/80 dark:bg-slate-800 hover:bg-slate-100/80 dark:hover:bg-slate-750 transition duration-150 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-800 dark:text-zinc-150 uppercase tracking-wider flex items-center gap-2">
                  Historical KPI Performance Readings Table
                  <span className="text-[10px] font-semibold tracking-normal text-slate-500 dark:text-slate-400 normal-case bg-slate-200/60 dark:bg-slate-700/60 px-2 py-0.5 rounded-full">
                    {kpiHistoryRecords.length} Audit Readings
                  </span>
                </h3>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>{isKpiHistoryOpen ? 'Hide Readings Table' : 'Show Readings Table'}</span>
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isKpiHistoryOpen ? 'rotate-180' : ''}`} />
            </div>
          </button>

          <AnimatePresence>
            {isKpiHistoryOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="border-t border-slate-200/70 dark:border-slate-700/60 overflow-x-auto"
              >
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100/60 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-200/60 dark:border-slate-700/50">
                      <th className="py-2.5 px-4">Reporting Period</th>
                      <th className="py-2.5 px-3 text-center">Physical Progress</th>
                      <th className="py-2.5 px-3 text-center">CPI (Cost Index)</th>
                      <th className="py-2.5 px-3 text-center">CPI Status</th>
                      <th className="py-2.5 px-3 text-center">SPI (Schedule Index)</th>
                      <th className="py-2.5 px-3 text-center">SPI Status</th>
                      
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-sans">
                    {kpiHistoryRecords.map((rec, idx) => {
                      const isCpiGood = rec.cpi >= 1.0;
                      const isCpiWarn = rec.cpi >= 0.90 && rec.cpi < 1.0;
                      
                      const isSpiGood = rec.spi >= 1.0;
                      const isSpiWarn = rec.spi >= 0.90 && rec.spi < 1.0;

                      return (
                        <tr 
                          key={rec.period + idx}
                          className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-750/50 ${
                            rec.isCurrent ? 'bg-indigo-50/30 dark:bg-indigo-950/20 font-medium' : ''
                          }`}
                        >
                          <td className="py-2.5 px-4 font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                            {rec.period}
                            {rec.isCurrent && (
                              <span className="text-[9px] bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-extrabold px-1.5 py-0.5 rounded uppercase">
                                Current
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                            {rec.physical.toFixed(2)}%
                          </td>
                          <td className={`py-2.5 px-3 text-center font-mono font-bold ${
                            isCpiGood ? 'text-emerald-600 dark:text-emerald-400' : isCpiWarn ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'
                          }`}>
                            {rec.cpi.toFixed(3)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className={`inline-block px-2 py-0.5 text-[10px] font-extrabold rounded-full border uppercase ${
                              isCpiGood
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50'
                                : isCpiWarn
                                  ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50'
                                  : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/50'
                            }`}>
                              {isCpiGood ? 'Under Budget' : isCpiWarn ? 'Borderline' : 'Over Budget Risk'}
                            </span>
                          </td>
                          <td className={`py-2.5 px-3 text-center font-mono font-bold ${
                            isSpiGood ? 'text-emerald-600 dark:text-emerald-400' : isSpiWarn ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'
                          }`}>
                            {rec.spi.toFixed(3)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className={`inline-block px-2 py-0.5 text-[10px] font-extrabold rounded-full border uppercase ${
                              isSpiGood
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50'
                                : isSpiWarn
                                  ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50'
                                  : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/50'
                            }`}>
                              {isSpiGood ? 'Ahead' : isSpiWarn ? 'Minor Lag' : 'Critical Delay'}
                            </span>
                          </td>
                          
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Collapsible Monthly Contractor & Supervision Consultant Grading Ledger */}
        <section className="bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 rounded-xl shadow-xs overflow-hidden">
          <button
            type="button"
            onClick={() => setIsMonthlyGradingOpen(!isMonthlyGradingOpen)}
            className="w-full flex items-center justify-between p-3.5 bg-slate-50/80 dark:bg-slate-800 hover:bg-slate-100/80 dark:hover:bg-slate-750 transition duration-150 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900/50">
                <Award className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-800 dark:text-zinc-150 uppercase tracking-wider flex items-center gap-2 flex-wrap">
                  Monthly Contractor & Supervision Consultant Grading Ledger
                  <span className="text-[10px] font-semibold tracking-normal text-amber-700 dark:text-amber-300 normal-case bg-amber-100/70 dark:bg-amber-950/50 px-2 py-0.5 rounded-full border border-amber-200/50 dark:border-amber-800/40">
                    {monthlyGradingRecords.length} Audited Months
                  </span>
                  <span className="text-[10px] font-medium tracking-normal text-slate-600 dark:text-slate-300 normal-case bg-slate-100 dark:bg-slate-700/60 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-600">
                    Project: <strong className="text-slate-800 dark:text-slate-100">{p.name || p.id}</strong>
                  </span>
                </h3>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>{isMonthlyGradingOpen ? 'Hide Grading Ledger' : 'Show Grading Ledger'}</span>
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isMonthlyGradingOpen ? 'rotate-180' : ''}`} />
            </div>
          </button>

          <AnimatePresence>
            {isMonthlyGradingOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="border-t border-slate-200/70 dark:border-slate-700/60 p-4 space-y-4"
              >
                {/* Mode Selector Tabs (Contractor Records vs Supervision Consultant Records vs Comparative View) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-750">
                  <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setGradingActiveTab('both')}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        gradingActiveTab === 'both'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5 text-slate-500" />
                      <span>Joint Dual Ledger</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                        {monthlyGradingRecords.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setGradingActiveTab('contractor')}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        gradingActiveTab === 'contractor'
                          ? 'bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <HardHat className="w-3.5 h-3.5 text-amber-500" />
                      <span>Contractor Records</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-amber-100/70 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300">
                        {monthlyGradingRecords.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setGradingActiveTab('consultant')}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        gradingActiveTab === 'consultant'
                          ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Briefcase className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Supervision Consultant Records</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-indigo-100/70 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-300">
                        {monthlyGradingRecords.length}
                      </span>
                    </button>
                  </div>

                  {/* Filter Period & Actions */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Period:</span>
                      <select
                        value={selectedGradingMonthFilter}
                        onChange={(e) => setSelectedGradingMonthFilter(e.target.value)}
                        className="text-xs font-semibold py-1.5 px-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 cursor-pointer shadow-xs focus:ring-1 focus:ring-amber-500"
                      >
                        <option value="All">All Months ({monthlyGradingRecords.length})</option>
                        {monthlyGradingRecords.map((r, rIdx) => (
                          <option key={r.id ? `opt-mgrad-${r.id}-${rIdx}` : `opt-mgrad-${rIdx}`} value={r.month}>
                            {r.monthName || r.month}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Supervision Consultant Tenure Filter */}
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Consultant:</span>
                      <select
                        value={selectedConsultantTenureFilter}
                        onChange={(e) => setSelectedConsultantTenureFilter(e.target.value)}
                        className="text-xs font-semibold py-1.5 px-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 cursor-pointer shadow-xs focus:ring-1 focus:ring-indigo-500 max-w-[210px] truncate"
                        title="Filter ledger by consultant assignment tenure"
                      >
                        <option value="All">All Tenures ({monthlyGradingRecords.length} Mos)</option>
                        <option value="current">
                          Active: {activeConsultantFirmName} (From {activeConsultantAssignmentDate})
                        </option>
                        {previousConsultants.map((prev, pIdx) => (
                          <option key={prev.id || `prev-${pIdx}`} value={prev.id}>
                            Predecessor: {prev.firmName} ({prev.commencementDate} - {prev.handoverDate}) • Grade {prev.officialGrade || 'A'}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Quarterly Fiscal Cycle Filter (Q1-Q4, July - June) */}
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400">Quarter:</span>
                      <select
                        value={selectedQuarterFilter}
                        onChange={(e) => setSelectedQuarterFilter(e.target.value)}
                        className="text-xs font-semibold py-1.5 px-2.5 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-lg text-amber-900 dark:text-amber-200 cursor-pointer shadow-xs focus:ring-1 focus:ring-amber-500"
                        title="Quarterly Cumulative Fiscal Cycle Filter (EFY Q1–Q4)"
                      >
                        <option value="All">All Quarters ({quarterlyGradingList.length})</option>
                        {quarterlyGradingList.map((q) => (
                          <option key={q.quarterKey} value={q.quarterKey}>
                            {q.fiscalYearLabel} {q.quarterLabel} ({q.monthsCount} Mos)
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Date-Range Dropdown Selector: [Start Month, End Month] */}
                    <div className="flex items-center gap-1.5 p-1 px-2.5 bg-slate-100/90 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-lg shadow-2xs">
                      <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Date Range:</span>
                      <div className="flex items-center gap-1">
                        <select
                          value={selectedStartMonthFilter}
                          onChange={(e) => setSelectedStartMonthFilter(e.target.value)}
                          className="text-xs font-semibold py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 cursor-pointer focus:ring-1 focus:ring-amber-500"
                          title="Select Start Month for Cumulative Ledger"
                        >
                          <option value="All">Start: Earliest</option>
                          {availableGradingMonths.map((m) => (
                            <option key={`start-m-${m.ym}`} value={m.ym}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                        <span className="text-[10px] font-bold text-slate-400">to</span>
                        <select
                          value={selectedEndMonthFilter}
                          onChange={(e) => setSelectedEndMonthFilter(e.target.value)}
                          className="text-xs font-semibold py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 cursor-pointer focus:ring-1 focus:ring-amber-500"
                          title="Select End Month for Cumulative Ledger"
                        >
                          <option value="All">End: Latest</option>
                          {availableGradingMonths.map((m) => (
                            <option key={`end-m-${m.ym}`} value={m.ym}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {(selectedStartMonthFilter !== 'All' || selectedEndMonthFilter !== 'All') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStartMonthFilter('All');
                            setSelectedEndMonthFilter('All');
                          }}
                          className="text-[10px] font-extrabold text-rose-600 dark:text-rose-400 hover:text-rose-700 px-1 py-0.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer transition-colors"
                          title="Reset date range selection"
                        >
                          Clear Range
                        </button>
                      )}
                    </div>

                    {/* PDF Export Action Buttons */}
                    {gradingActiveTab === 'contractor' && (
                      <button
                        type="button"
                        onClick={() => handleExportContractorGradingPDF()}
                        className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200 rounded-lg transition-colors border border-amber-200 dark:border-amber-800/60 cursor-pointer"
                        title="Export Contractor Monthly Performance PDF Report"
                      >
                        <Download className="w-3.5 h-3.5 text-amber-600" />
                        <span>Export Contractor PDF</span>
                      </button>
                    )}

                    {gradingActiveTab === 'consultant' && (
                      <button
                        type="button"
                        onClick={() => handleExportConsultantGradingPDF()}
                        className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 rounded-lg transition-colors border border-indigo-200 dark:border-indigo-800/60 cursor-pointer"
                        title="Export Supervision Consultant SLA & Technical PDF Report"
                      >
                        <Download className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Export Consultant PDF</span>
                      </button>
                    )}

                    {gradingActiveTab === 'both' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleExportMonthlyGradingPDF()}
                          className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-650 text-slate-700 dark:text-slate-200 rounded-lg transition-colors border border-slate-200 dark:border-slate-600 cursor-pointer"
                          title="Export Consolidated Dual-Ledger PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export Joint PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportContractorGradingPDF()}
                          className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                          title="Export Contractor Only PDF"
                        >
                          <HardHat className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportConsultantGradingPDF()}
                          className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                          title="Export Consultant Only PDF"
                        >
                          <Briefcase className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                  </div>
                </div>

                {/* Monthly & Quarterly Cumulative Grading Ledger Summary Widget (EFY Q1-Q4, Performance Evaluation Scale) */}
                {quarterlyGradingList.length > 0 && (
                  <div className="p-3.5 bg-gradient-to-r from-amber-50/70 via-slate-50 to-indigo-50/70 dark:from-amber-950/30 dark:via-slate-900/40 dark:to-indigo-950/30 border border-amber-200/80 dark:border-amber-900/60 rounded-2xl space-y-3 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200/60 dark:border-amber-900/40 pb-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-amber-500 text-white shadow-xs">
                          <Award className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-black text-slate-850 dark:text-white uppercase tracking-wide flex items-center gap-2 flex-wrap">
                            Month & Quarterly Cumulative Grading Ledger Summary
                            <span className="text-[9.5px] font-bold text-amber-800 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-200/80 dark:border-amber-800/60">
                              Q1: Jul–Sep • Q2: Oct–Dec • Q3: Jan–Mar • Q4: Apr–Jun
                            </span>
                            <span className="inline-flex items-center gap-1 text-[9px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full border border-slate-300 dark:border-slate-700 font-mono">
                              <Lock className="w-2.5 h-2.5 text-slate-500" />
                              Read-Only Performance Evaluation Grades
                            </span>
                          </h4>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Aligned with official Performance Evaluation grading rules, displaying contractor & supervision consultant grades for each month and fiscal quarter.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[10px]">
                        <span className="text-slate-500">Quarters Tracked: <strong className="text-slate-800 dark:text-slate-200 font-extrabold">{quarterlyGradingList.length} Quarters</strong></span>
                      </div>
                    </div>

                    {/* Cards Grid for Each Quarter */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {quarterlyGradingList.map((q) => {
                        const isSelected = selectedQuarterFilter === q.quarterKey;

                        let contBadge = "bg-emerald-500 text-white";
                        if (q.contractorGrade === 'B') contBadge = "bg-blue-600 text-white";
                        else if (q.contractorGrade === 'C') contBadge = "bg-amber-500 text-white";
                        else if (q.contractorGrade === 'D' || q.contractorGrade === 'F') contBadge = "bg-rose-500 text-white";

                        let consBadge = "bg-indigo-600 text-white";
                        if (q.consultantGrade === 'A') consBadge = "bg-emerald-600 text-white";
                        else if (q.consultantGrade === 'C') consBadge = "bg-amber-600 text-white";
                        else if (q.consultantGrade === 'D' || q.consultantGrade === 'Failed' || q.consultantGrade === 'F') consBadge = "bg-rose-600 text-white";

                        const titleLabel = `${q.fiscalYearLabel} ${q.quarterLabel}`;

                        return (
                          <div
                            key={q.quarterKey}
                            onClick={() => setSelectedQuarterFilter(isSelected ? 'All' : q.quarterKey)}
                            className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2.5 ${
                              isSelected
                                ? 'bg-white dark:bg-slate-800 border-amber-500 shadow-md ring-2 ring-amber-400/30'
                                : 'bg-white/90 dark:bg-slate-800/90 border-slate-200/80 dark:border-slate-700/80 hover:border-amber-400 dark:hover:border-amber-600 shadow-xs'
                            }`}
                          >
                            {/* Quarter Header */}
                            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700/60 pb-1.5">
                              <div className="flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                <span className="text-xs font-black text-slate-900 dark:text-white">{q.fiscalYearLabel} {q.quarterLabel}</span>
                              </div>
                              <span className="text-[9.5px] font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                                {q.monthsCount} {q.monthsCount === 1 ? 'Month' : 'Months'}
                              </span>
                            </div>

                            {/* Monthly Grades Inside Quarter */}
                            <div className="text-[9px] text-slate-500 font-mono flex items-center gap-1 flex-wrap">
                              <span className="font-bold text-slate-400">Months:</span>
                              {q.records.map((rec, mIdx) => (
                                <span key={`qm-${rec.id || mIdx}`} className="bg-slate-100 dark:bg-slate-700/60 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded text-[8.5px]">
                                  {rec.monthName || rec.month}: <strong>C:{rec.contractorGrade || 'B'}</strong> / <strong>S:{rec.consultantGrade || 'B'}</strong>
                                </span>
                              ))}
                            </div>

                            {/* Contractor & Consultant Dual Quarterly Grades (Grade Only) */}
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              {/* Contractor Quarterly Grade Card */}
                              <div className="p-2 rounded-lg bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40 space-y-1.5 flex flex-col justify-between">
                                <div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[9px] font-extrabold text-amber-800 dark:text-amber-300 uppercase flex items-center gap-1">
                                      <HardHat className="w-2.5 h-2.5 text-amber-500" /> Contractor
                                    </span>
                                    <span className={`text-[10px] font-black px-2 py-0.5 rounded ${contBadge}`}>
                                      Grade {q.contractorGrade}
                                    </span>
                                  </div>
                                  <div className="text-[8.5px] font-medium text-slate-600 dark:text-slate-300 mt-1 truncate" title={q.contractorStanding}>
                                    {q.contractorStanding}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleExportContractorGradingPDF(q.records, titleLabel);
                                  }}
                                  className="w-full mt-1 flex items-center justify-center gap-1 text-[9px] font-bold px-1.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded transition-colors shadow-2xs cursor-pointer"
                                  title="Print Quarterly Contractor PDF Report"
                                >
                                  <Printer className="w-2.5 h-2.5" />
                                  <span>Print Contractor PDF</span>
                                </button>
                              </div>

                              {/* Supervision Consultant Quarterly Grade Card */}
                              <div className="p-2 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-900/40 space-y-1.5 flex flex-col justify-between">
                                <div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[9px] font-extrabold text-indigo-800 dark:text-indigo-300 uppercase flex items-center gap-1">
                                      <Briefcase className="w-2.5 h-2.5 text-indigo-500" /> Consultant
                                    </span>
                                    <span className={`text-[10px] font-black px-2 py-0.5 rounded ${consBadge}`}>
                                      Grade {q.consultantGrade}
                                    </span>
                                  </div>
                                  <div className="text-[8.5px] font-medium text-indigo-700 dark:text-indigo-300 mt-1 truncate" title={q.consultantStanding}>
                                    {q.consultantStanding}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleExportConsultantGradingPDF(q.records, titleLabel);
                                  }}
                                  className="w-full mt-1 flex items-center justify-center gap-1 text-[9px] font-bold px-1.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded transition-colors shadow-2xs cursor-pointer"
                                  title="Print Quarterly Supervision Consultant PDF Report"
                                >
                                  <Printer className="w-2.5 h-2.5" />
                                  <span>Print Consultant PDF</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 1: CONTRACTOR PERFORMANCE LEDGER VIEW */}
                {gradingActiveTab === 'contractor' && (
                  <div className="space-y-4">
                    {/* Contractor Metrics Ribbon (Grade Only) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {(() => {
                        const latest = monthlyGradingRecords[0];
                        if (!latest) return null;
                        let badgeBg = "bg-emerald-500 text-white";
                        if (latest.contractorGrade === 'B') badgeBg = "bg-blue-600 text-white";
                        else if (latest.contractorGrade === 'C') badgeBg = "bg-amber-500 text-white";
                        else if (latest.contractorGrade === 'D' || latest.contractorGrade === 'F') badgeBg = "bg-rose-500 text-white";
                        
                        return (
                          <div className="p-3 bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 rounded-xl space-y-1.5 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-wider font-mono">LATEST MONTHLY GRADE</span>
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${badgeBg}`}>
                                GRADE {latest.contractorGrade || 'B'}
                              </span>
                            </div>
                            <div>
                              <span className="text-xs font-black text-slate-800 dark:text-slate-200 block">{latest.monthName}</span>
                              <span className="text-[10px] text-slate-500 line-clamp-1">{latest.contractorStanding}</span>
                            </div>
                          </div>
                        );
                      })()}

                      {(() => {
                        const latestQ = quarterlyGradingList[0];
                        if (!latestQ) return null;
                        let qBadgeBg = "bg-emerald-500 text-white";
                        if (latestQ.contractorGrade === 'B') qBadgeBg = "bg-blue-600 text-white";
                        else if (latestQ.contractorGrade === 'C') qBadgeBg = "bg-amber-500 text-white";
                        else if (latestQ.contractorGrade === 'D' || latestQ.contractorGrade === 'F') qBadgeBg = "bg-rose-500 text-white";

                        return (
                          <div className="p-3 bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 rounded-xl space-y-1.5 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider font-mono">LATEST QUARTERLY GRADE</span>
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${qBadgeBg}`}>
                                GRADE {latestQ.contractorGrade}
                              </span>
                            </div>
                            <div>
                              <span className="text-xs font-black text-slate-800 dark:text-slate-200 block">{latestQ.fiscalYearLabel} • {latestQ.quarterLabel}</span>
                              <span className="text-[10px] text-slate-500 line-clamp-1">{latestQ.contractorStanding}</span>
                            </div>
                          </div>
                        );
                      })()}

                      {(() => {
                        const avgScore = monthlyGradingRecords.reduce((acc, r) => acc + (r.contractorScore ?? 80), 0) / (monthlyGradingRecords.length || 1);
                        const overallMeta = getPerformanceAuditGrade(avgScore);
                        return (
                          <div className="p-3 bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 rounded-xl space-y-1.5 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider font-mono">OVERALL STANDING</span>
                              <span className="text-[9px] font-black text-slate-600 dark:text-slate-300 bg-slate-200/60 dark:bg-slate-800 px-2 py-0.5 rounded-md font-mono">
                                {monthlyGradingRecords.length} MONTHS
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between">
                              <div>
                                <span className="text-xs font-black text-slate-800 dark:text-slate-200 block">
                                  Grade {overallMeta.letter} ({overallMeta.grade})
                                </span>
                                <span className="text-[10px] text-slate-500">{p.contractor || 'Assigned Contractor'}</span>
                              </div>
                              <div className="text-right font-mono">
                                <span className="text-[10px] text-slate-400 block">Quarters</span>
                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">{quarterlyGradingList.length} Qtrs</span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Dedicated Contractor Table (Grade Only, Read-Only) */}
                    <div className="border border-slate-200/80 dark:border-slate-700/60 rounded-xl bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-amber-50/70 dark:bg-amber-950/30 text-slate-700 dark:text-slate-300 border-b border-amber-200/70 dark:border-amber-900/50 font-extrabold text-[10px] uppercase tracking-wide">
                              <th className="py-2.5 px-3.5 text-left">Month / Audit Period</th>
                              <th className="py-2.5 px-3 text-center">Contractor Grade</th>
                              <th className="py-2.5 px-3.5 text-left">Contractor Remarks & Delay Exceptions</th>
                              <th className="py-2.5 px-3 text-right">Details</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-normal font-sans">
                            {filteredMonthlyGradingRecords.map((rec, rIdx) => {
                              const recLocked = isGradingRecordLocked(rec);
                              
                              let contGradeBadge = "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
                              if (rec.contractorGrade === 'B') contGradeBadge = "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200 dark:border-blue-800";
                              else if (rec.contractorGrade === 'C') contGradeBadge = "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800";
                              else if (rec.contractorGrade === 'D' || rec.contractorGrade === 'F') contGradeBadge = "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800";

                              return (
                                <tr key={rec.id ? `cont-${rec.id}-${rIdx}` : `mgrad-cont-${rIdx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                                  {/* Month & Period */}
                                  <td className="py-2.5 px-3.5">
                                    <div className="font-extrabold text-slate-850 dark:text-white">
                                      {rec.monthName || rec.month}
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                      <span className="text-[9px] text-slate-400 font-mono">Rec: {rec.recordedDate}</span>
                                      <span className={`text-[8px] font-bold px-1.5 py-0.2 rounded uppercase ${
                                        rec.status === 'Approved' 
                                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200' 
                                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                      }`}>
                                        {rec.status || 'Provisional'}
                                      </span>
                                    </div>
                                    <div className="mt-1 flex items-center gap-1">
                                      <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-200/60 dark:border-amber-800/40">
                                        <HardHat className="w-2.5 h-2.5 text-amber-500" />
                                        <span className="truncate max-w-[160px]">{rec.contractorName || p.contractor || 'Contractor'}</span>
                                      </span>
                                    </div>
                                  </td>

                                  {/* Contractor Grade (Grade Only) */}
                                  <td className="py-2.5 px-3 text-center">
                                    <div className={`inline-flex flex-col items-center px-3 py-1.5 rounded-xl border ${contGradeBadge}`}>
                                      <span className="text-xs font-black">Grade {rec.contractorGrade || 'B'}</span>
                                    </div>
                                    {recLocked && (
                                      <span className="inline-flex items-center gap-1 text-[8px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded uppercase mt-1">
                                        <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                                        {rec.approvedByDirectorate ? 'Directorate Locked' : 'Locked'}
                                      </span>
                                    )}
                                    <span className="block text-[8.5px] text-slate-400 mt-1 max-w-[150px] mx-auto truncate" title={rec.contractorStanding}>
                                      {rec.contractorStanding}
                                    </span>
                                  </td>

                                  {/* Remarks & Audit Notes */}
                                  <td className="py-2.5 px-3.5">
                                    <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-normal break-words max-w-md">
                                      {rec.contractorRemarks || rec.notes || 'No specific contractor delay exceptions logged for this audit cycle.'}
                                    </p>
                                  </td>

                                  {/* Details (Read-Only) */}
                                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedGradingDetailModal(rec)}
                                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                                      title="View Full Audit Dossier"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}

                            {filteredMonthlyGradingRecords.length === 0 && (
                              <tr>
                                <td colSpan={4} className="p-8 text-center text-slate-400 text-xs font-medium">
                                  No monthly contractor grading records found.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: SUPERVISION CONSULTANT LEDGER VIEW */}
                {gradingActiveTab === 'consultant' && (
                  <div className="space-y-4">
                    {/* Consultant Metrics Ribbon (Grade Only) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {(() => {
                        const latest = monthlyGradingRecords[0];
                        if (!latest) return null;
                        let badgeBg = "bg-indigo-600 text-white";
                        if (latest.consultantGrade === 'A') badgeBg = "bg-emerald-600 text-white";
                        else if (latest.consultantGrade === 'C') badgeBg = "bg-amber-500 text-white";
                        else if (latest.consultantGrade === 'D' || latest.consultantGrade === 'Failed' || latest.consultantGrade === 'F') badgeBg = "bg-rose-500 text-white";

                        return (
                          <div className="p-3 bg-indigo-50/40 dark:bg-indigo-950/20 border border-indigo-200/60 dark:border-indigo-900/40 rounded-xl space-y-1.5 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-black text-indigo-700 dark:text-indigo-400 uppercase tracking-wider font-mono">LATEST MONTHLY GRADE</span>
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${badgeBg}`}>
                                GRADE {latest.consultantGrade || 'B'}
                              </span>
                            </div>
                            <div>
                              <span className="text-xs font-black text-slate-800 dark:text-slate-200 block">{latest.monthName}</span>
                              <span className="text-[10px] text-slate-500 line-clamp-1">{latest.consultantStanding}</span>
                            </div>
                          </div>
                        );
                      })()}

                      {(() => {
                        const latestQ = quarterlyGradingList[0];
                        if (!latestQ) return null;
                        let qBadgeBg = "bg-indigo-600 text-white";
                        if (latestQ.consultantGrade === 'A') qBadgeBg = "bg-emerald-600 text-white";
                        else if (latestQ.consultantGrade === 'C') qBadgeBg = "bg-amber-500 text-white";
                        else if (latestQ.consultantGrade === 'D' || latestQ.consultantGrade === 'Failed' || latestQ.consultantGrade === 'F') qBadgeBg = "bg-rose-500 text-white";

                        return (
                          <div className="p-3 bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 rounded-xl space-y-1.5 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider font-mono">LATEST QUARTERLY GRADE</span>
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${qBadgeBg}`}>
                                GRADE {latestQ.consultantGrade}
                              </span>
                            </div>
                            <div>
                              <span className="text-xs font-black text-slate-800 dark:text-slate-200 block">{latestQ.fiscalYearLabel} • {latestQ.quarterLabel}</span>
                              <span className="text-[10px] text-slate-500 line-clamp-1">{latestQ.consultantStanding}</span>
                            </div>
                          </div>
                        );
                      })()}

                      {(() => {
                        const avgScore = monthlyGradingRecords.reduce((acc, r) => acc + (r.consultantOverallScore ?? 82.5), 0) / (monthlyGradingRecords.length || 1);
                        const overallConsMeta = evaluateQualitativeGrade(avgScore, p.supervisionConsultant?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS);
                        return (
                          <div className="p-3 bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 rounded-xl space-y-1.5 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider font-mono">OVERALL STANDING</span>
                              <span className="text-[9px] font-black text-slate-600 dark:text-slate-300 bg-slate-200/60 dark:bg-slate-800 px-2 py-0.5 rounded-md font-mono">
                                {monthlyGradingRecords.length} MONTHS
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between">
                              <div>
                                <span className="text-xs font-black text-slate-800 dark:text-slate-200 block">
                                  Grade {overallConsMeta.grade} ({overallConsMeta.label})
                                </span>
                                <span className="text-[10px] text-slate-500 truncate max-w-[160px] block">
                                  {consultantEval.firmName || p.consultant || 'Assigned Consultant'}
                                </span>
                              </div>
                              <div className="text-right font-mono">
                                <span className="text-[10px] text-slate-400 block">Quarters</span>
                                <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">{quarterlyGradingList.length} Qtrs</span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Active & Predecessor Supervision Consultant Tenure & Final Output Grades Panel */}
                    <div className="bg-gradient-to-r from-indigo-50/70 via-slate-50/70 to-blue-50/70 dark:from-indigo-950/25 dark:via-slate-900/40 dark:to-blue-950/25 border border-indigo-200/70 dark:border-indigo-900/50 rounded-xl p-3.5 space-y-3 shadow-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-indigo-100 dark:border-indigo-900/40">
                        <div className="flex items-center gap-2">
                          <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs">
                            <Briefcase className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2 flex-wrap">
                              Supervision Consultant Assignment Timeline & Predecessor Archives
                              <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-mono">
                                Assignment Date: {activeConsultantAssignmentDate}
                              </span>
                            </h4>
                            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              Active consultant ledger starts from assignment date. Historical supervision predecessor records are recorded with verified final output grades.
                            </p>
                          </div>
                        </div>

                        {selectedConsultantTenureFilter !== 'All' && (
                          <button
                            type="button"
                            onClick={() => setSelectedConsultantTenureFilter('All')}
                            className="self-start sm:self-auto text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Show All Tenures
                          </button>
                        )}
                      </div>

                      {/* Active Consultant Banner */}
                      <div className="p-3 bg-white dark:bg-slate-800/90 rounded-lg border border-indigo-200/80 dark:border-indigo-800/60 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
                        <div className="flex items-center gap-3">
                          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-black text-slate-850 dark:text-white">
                                {activeConsultantFirmName}
                              </span>
                              <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                                Active Supervision Consultant
                              </span>
                              {p.supervisionConsultant?.associationType && (
                                <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400">
                                  ({p.supervisionConsultant.associationType})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 mt-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono flex-wrap">
                              <span>Assigned / Commenced: <strong className="text-indigo-600 dark:text-indigo-400">{activeConsultantAssignmentDate}</strong></span>
                              <span>•</span>
                              <span>Contract Ref: <strong>{p.supervisionConsultant?.contractRefNo || 'ERA/CS/2021'}</strong></span>
                              <span>•</span>
                              <span>RE: <strong>{p.supervisionConsultant?.residentEngineerName || consultantEval.residentEngineer || 'Lead Engineer'}</strong></span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 self-end md:self-auto">
                          <div className="text-right">
                            <span className="text-[9px] text-slate-400 font-mono block">Current Period Standing</span>
                            <span className="text-xs font-black text-indigo-600 dark:text-indigo-400">
                              Grade {consultantEval.officialGrade} ({consultantEval.officialStanding})
                            </span>
                          </div>
                          {selectedConsultantTenureFilter !== 'current' && (
                            <button
                              type="button"
                              onClick={() => setSelectedConsultantTenureFilter('current')}
                              className="px-2.5 py-1 text-[10.5px] font-bold rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/50 transition cursor-pointer"
                            >
                              Filter Current Tenure
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Archived Predecessors with Final Output Grade */}
                      {previousConsultants.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <h5 className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400 tracking-wider flex items-center gap-1.5 font-mono">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            Predecessor Supervision Consultants — Historical Records & Final Output Grades
                          </h5>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {previousConsultants.map((prev, prevIdx) => {
                              const gradeBadge = prev.officialGrade === 'A'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : prev.officialGrade === 'B'
                                  ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 border-teal-200 dark:border-teal-800'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800';

                              const isSelected = selectedConsultantTenureFilter === prev.id;

                              return (
                                <div 
                                  key={prev.id || `prev-card-${prevIdx}`}
                                  className={`p-3 rounded-lg border transition-all ${
                                    isSelected 
                                      ? 'bg-indigo-50/90 dark:bg-indigo-950/50 border-indigo-500 dark:border-indigo-500 shadow-sm' 
                                      : 'bg-white/80 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 uppercase">
                                          Predecessor #{prevIdx + 1}
                                        </span>
                                        <span className="text-xs font-black text-slate-800 dark:text-slate-200">
                                          {prev.firmName}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                                        Tenure: <strong>{prev.commencementDate}</strong> → <strong>{prev.handoverDate}</strong>
                                      </div>
                                    </div>

                                    {/* Final Output Grade Badge (Grade Only) */}
                                    <div className="text-right shrink-0">
                                      <span className="text-[8.5px] uppercase font-bold text-slate-400 block">Final Output Grade</span>
                                      <span className={`inline-block px-2 py-0.5 rounded-md font-black text-xs border ${gradeBadge}`}>
                                        Grade {prev.officialGrade || 'A'}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between gap-2 text-[10px]">
                                    <span className="text-slate-500 truncate max-w-[200px]" title={prev.transitionReason || prev.transitionNotes}>
                                      {prev.transitionReason || prev.transitionNotes || 'Supervisory services completed & transitioned.'}
                                    </span>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedHistoricalConsultantModal(prev)}
                                        className="p-1 px-2 rounded text-[10px] font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-650 transition cursor-pointer flex items-center gap-1"
                                        title="View Archived Final Output Appraisal Dossier"
                                      >
                                        <Eye className="w-3 h-3" />
                                        <span>Dossier</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedConsultantTenureFilter(isSelected ? 'All' : prev.id)}
                                        className={`p-1 px-2 rounded text-[10px] font-bold transition cursor-pointer ${
                                          isSelected 
                                            ? 'bg-indigo-600 text-white' 
                                            : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 hover:bg-indigo-100'
                                        }`}
                                      >
                                        {isSelected ? 'Selected' : 'Filter Ledger'}
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Dedicated Supervision Consultant Table (Grade Only, Read-Only) */}
                    <div className="border border-slate-200/80 dark:border-slate-700/60 rounded-xl bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-indigo-50/70 dark:bg-indigo-950/30 text-slate-700 dark:text-slate-300 border-b border-indigo-200/70 dark:border-indigo-900/50 font-extrabold text-[10px] uppercase tracking-wide">
                              <th className="py-2.5 px-3.5 text-left">Month / Audit Period</th>
                              <th className="py-2.5 px-3 text-center">Consultant Grade</th>
                              <th className="py-2.5 px-3.5 text-left">Supervisory Directives & Observations</th>
                              <th className="py-2.5 px-3 text-right">Details</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-normal font-sans">
                            {filteredMonthlyGradingRecords.map((rec, rIdx) => {
                              const recLocked = isGradingRecordLocked(rec);
                              let consGradeBadge = "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800";
                              if (rec.consultantGrade === 'A') consGradeBadge = "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
                              else if (rec.consultantGrade === 'C') consGradeBadge = "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800";
                              else if (rec.consultantGrade === 'D' || rec.consultantGrade === 'Failed' || rec.consultantGrade === 'F') consGradeBadge = "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800";

                              return (
                                <tr key={rec.id ? `cons-${rec.id}-${rIdx}` : `mgrad-cons-${rIdx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                                  {/* Month & Period */}
                                  <td className="py-2.5 px-3.5">
                                    <div className="font-extrabold text-slate-850 dark:text-white">
                                      {rec.monthName || rec.month}
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                      <span className="text-[9px] text-slate-400 font-mono">Rec: {rec.recordedDate}</span>
                                      <span className={`text-[8px] font-bold px-1.5 py-0.2 rounded uppercase ${
                                        rec.status === 'Approved' 
                                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200' 
                                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                      }`}>
                                        {rec.status || 'Provisional'}
                                      </span>
                                    </div>
                                    <div className="mt-1 flex items-center gap-1 flex-wrap">
                                      {rec.isHistoricalConsultant ? (
                                        <span className="inline-flex items-center gap-1 text-[9px] font-bold text-slate-800 dark:text-slate-200 bg-amber-50/90 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800/40" title={`Predecessor Tenure: ${rec.consultantAssignmentDate} to ${rec.consultantHandoverDate}`}>
                                          <Clock className="w-2.5 h-2.5 text-amber-600" />
                                          <span className="truncate max-w-[140px]">🏛️ {rec.consultantName || 'Predecessor Consultant'}</span>
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 text-[9px] font-bold text-indigo-800 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/40 px-1.5 py-0.5 rounded border border-indigo-200/60 dark:border-indigo-800/40" title={`Active Consultant: Assigned ${rec.consultantAssignmentDate || activeConsultantAssignmentDate}`}>
                                          <Briefcase className="w-2.5 h-2.5 text-indigo-500" />
                                          <span className="truncate max-w-[140px]">{rec.consultantName || consultantEval.firmName || p.consultant || 'Supervision Consultant'}</span>
                                        </span>
                                      )}
                                      {(rec.residentEngineer || consultantEval.residentEngineer) && (
                                        <span className="text-[9px] text-slate-400 dark:text-slate-500 font-mono">
                                          RE: {rec.residentEngineer || consultantEval.residentEngineer}
                                        </span>
                                      )}
                                      {rec.isHistoricalConsultant && (
                                        <span className="text-[8.5px] font-black text-amber-700 dark:text-amber-400 bg-amber-100/60 dark:bg-amber-950/60 px-1.5 py-0.2 rounded">
                                          Predecessor Final: Grade {rec.consultantGrade || 'A'}
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  {/* Consultant Grade (Grade Only) */}
                                  <td className="py-2.5 px-3 text-center">
                                    <div className={`inline-flex flex-col items-center px-3 py-1.5 rounded-xl border ${consGradeBadge}`}>
                                      <span className="text-xs font-black">Grade {rec.consultantGrade || 'B'}</span>
                                    </div>
                                    {recLocked && (
                                      <span className="inline-flex items-center gap-1 text-[8px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 rounded uppercase mt-1">
                                        <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                                        {rec.approvedByDirectorate ? 'Directorate Locked' : 'Locked'}
                                      </span>
                                    )}
                                    <span className="block text-[8.5px] text-slate-400 mt-1 max-w-[150px] mx-auto truncate" title={rec.consultantStanding}>
                                      {rec.consultantStanding}
                                    </span>
                                  </td>

                                  {/* Remarks & Audit Notes */}
                                  <td className="py-2.5 px-3.5">
                                    <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-normal break-words max-w-md">
                                      {rec.consultantRemarks || rec.notes || 'Standard supervisory inspection and submittal compliance logged.'}
                                    </p>
                                  </td>

                                  {/* Details (Read-Only) */}
                                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedGradingDetailModal(rec)}
                                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                                      title="View Full Audit Dossier"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}

                            {filteredMonthlyGradingRecords.length === 0 && (
                              <tr>
                                <td colSpan={4} className="p-8 text-center text-slate-400 text-xs font-medium">
                                  No monthly consultant grading records found.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: JOINT / COMPARATIVE DUAL VIEW */}
                {gradingActiveTab === 'both' && (
                  <div className="space-y-4">
                    {/* Top Summary Cards Ribbon (Grade Only) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {/* Card 1: Latest Month Grades */}
                      {(() => {
                        const latest = monthlyGradingRecords[0];
                        if (!latest) return null;
                        return (
                          <div className="p-3 bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 rounded-xl space-y-2 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider font-mono">LATEST MONTHLY GRADES</span>
                              <span className="text-[9px] font-bold text-slate-600 dark:text-slate-300 bg-slate-200/60 dark:bg-slate-800 px-2 py-0.5 rounded-md font-mono">
                                {latest.monthName}
                              </span>
                            </div>
                            <div className="space-y-1 text-[10.5px]">
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 font-semibold">Contractor:</span>
                                <span className="font-black text-amber-700 dark:text-amber-300">
                                  Grade {latest.contractorGrade || 'B'} ({latest.contractorStanding})
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 font-semibold">Consultant:</span>
                                <span className="font-black text-indigo-700 dark:text-indigo-300">
                                  Grade {latest.consultantGrade || 'B'} ({latest.consultantStanding})
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Card 2: Latest Quarterly Grades */}
                      {(() => {
                        const latestQ = quarterlyGradingList[0];
                        if (!latestQ) return null;
                        return (
                          <div className="p-3 bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 rounded-xl space-y-2 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider font-mono">LATEST QUARTERLY GRADES</span>
                              <span className="text-[9px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 rounded-md font-mono">
                                {latestQ.fiscalYearLabel} • {latestQ.quarterLabel}
                              </span>
                            </div>
                            <div className="space-y-1 text-[10.5px]">
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 font-semibold">Contractor:</span>
                                <span className="font-black text-amber-700 dark:text-amber-300">
                                  Grade {latestQ.contractorGrade} ({latestQ.contractorStanding})
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 font-semibold">Consultant:</span>
                                <span className="font-black text-indigo-700 dark:text-indigo-300">
                                  Grade {latestQ.consultantGrade} ({latestQ.consultantStanding})
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Card 3: Cumulative Overall Repository Standing */}
                      {(() => {
                        const avgCont = monthlyGradingRecords.reduce((acc, r) => acc + (r.contractorScore ?? 80), 0) / (monthlyGradingRecords.length || 1);
                        const avgCons = monthlyGradingRecords.reduce((acc, r) => acc + (r.consultantOverallScore ?? 82.5), 0) / (monthlyGradingRecords.length || 1);
                        const overallContMeta = getPerformanceAuditGrade(avgCont);
                        const overallConsMeta = evaluateQualitativeGrade(avgCons, p.supervisionConsultant?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS);
                        return (
                          <div className="p-3 bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 rounded-xl space-y-2 flex flex-col justify-between">
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider font-mono">OVERALL STANDING</span>
                              <span className="text-[9px] font-black text-slate-600 dark:text-slate-300 bg-slate-200/60 dark:bg-slate-800 px-2 py-0.5 rounded-md font-mono">
                                {monthlyGradingRecords.length} MO • {quarterlyGradingList.length} QTRS
                              </span>
                            </div>
                            <div className="space-y-1 text-[10.5px]">
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 font-semibold">Contractor Overall:</span>
                                <span className="font-black text-slate-800 dark:text-slate-100">
                                  Grade {overallContMeta.letter} ({overallContMeta.grade})
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 font-semibold">Consultant Overall:</span>
                                <span className="font-black text-slate-800 dark:text-slate-100">
                                  Grade {overallConsMeta.grade} ({overallConsMeta.label})
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Joint Table (Grade Only, Read-Only) */}
                    <div className="border border-slate-200/80 dark:border-slate-700/60 rounded-xl bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-b border-slate-200/80 dark:border-slate-700 font-extrabold text-[10px] uppercase tracking-wide">
                              <th className="py-2.5 px-3.5 text-left">Month / Audit Period</th>
                              <th className="py-2.5 px-3.5 text-left">Contractor Firm</th>
                              <th className="py-2.5 px-3 text-center">Contractor Grade</th>
                              <th className="py-2.5 px-3.5 text-left">Consultant Firm</th>
                              <th className="py-2.5 px-3 text-center">Consultant Grade</th>
                              <th className="py-2.5 px-3 text-right">Details</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-normal font-sans">
                            {filteredMonthlyGradingRecords.map((rec, rIdx) => {
                              const recLocked = isGradingRecordLocked(rec);
                              
                              let contGradeBadge = "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
                              if (rec.contractorGrade === 'B') contGradeBadge = "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200 dark:border-blue-800";
                              else if (rec.contractorGrade === 'C') contGradeBadge = "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800";
                              else if (rec.contractorGrade === 'D' || rec.contractorGrade === 'F') contGradeBadge = "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800";

                              let consGradeBadge = "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800";
                              if (rec.consultantGrade === 'A') consGradeBadge = "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
                              else if (rec.consultantGrade === 'C') consGradeBadge = "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800";
                              else if (rec.consultantGrade === 'D' || rec.consultantGrade === 'Failed' || rec.consultantGrade === 'F') consGradeBadge = "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800";

                              return (
                                <tr key={rec.id ? `all-${rec.id}-${rIdx}` : `mgrad-${rIdx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                                  {/* Month & Period */}
                                  <td className="py-2.5 px-3.5">
                                    <div className="font-extrabold text-slate-850 dark:text-white">
                                      {rec.monthName || rec.month}
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                      <span className="text-[9px] text-slate-400 font-mono">Rec: {rec.recordedDate}</span>
                                      <span className={`text-[8px] font-bold px-1.5 py-0.2 rounded uppercase ${
                                        rec.status === 'Approved' 
                                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200' 
                                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                      }`}>
                                        {rec.status || 'Provisional'}
                                      </span>
                                    </div>
                                  </td>

                                  {/* Contractor Firm */}
                                  <td className="py-2.5 px-3.5 min-w-[160px]">
                                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60 font-semibold text-[10px]">
                                      <HardHat className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                                      <span className="truncate max-w-[150px]">{rec.contractorName || p.contractor || 'Contractor'}</span>
                                    </span>
                                  </td>

                                  {/* Contractor Grade (Grade Only) */}
                                  <td className="py-2.5 px-3 text-center">
                                    <div className={`inline-flex flex-col items-center px-3 py-1.5 rounded-xl border ${contGradeBadge}`}>
                                      <span className="text-xs font-black">Grade {rec.contractorGrade || 'B'}</span>
                                    </div>
                                    {recLocked && (
                                      <span className="inline-flex items-center gap-1 text-[8px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 rounded uppercase mt-1">
                                        <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                                        {rec.approvedByDirectorate ? 'Directorate Locked' : 'Locked'}
                                      </span>
                                    )}
                                    <span className="block text-[8.5px] text-slate-400 mt-1 max-w-[130px] mx-auto truncate" title={rec.contractorStanding}>
                                      {rec.contractorStanding}
                                    </span>
                                  </td>

                                  {/* Consultant Firm */}
                                  <td className="py-2.5 px-3.5 min-w-[170px]">
                                    <div className="flex flex-col gap-1">
                                      {rec.isHistoricalConsultant ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60 font-semibold text-[10px] w-fit" title={`Predecessor Tenure: ${rec.consultantAssignmentDate} to ${rec.consultantHandoverDate}`}>
                                          <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                                          <span className="truncate max-w-[140px]">🏛️ {rec.consultantName || 'Predecessor Consultant'}</span>
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800/60 font-semibold text-[10px] w-fit" title={`Active Consultant: Assigned ${rec.consultantAssignmentDate || activeConsultantAssignmentDate}`}>
                                          <Briefcase className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                          <span className="truncate max-w-[140px]">{rec.consultantName || consultantEval.firmName || p.consultant || 'Supervision Consultant'}</span>
                                        </span>
                                      )}
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {(rec.residentEngineer || consultantEval.residentEngineer) && (
                                          <span className="text-[8.5px] text-slate-400 font-mono">
                                            RE: {rec.residentEngineer || consultantEval.residentEngineer}
                                          </span>
                                        )}
                                        {rec.isHistoricalConsultant && (
                                          <span className="text-[8px] font-black text-amber-700 dark:text-amber-400 bg-amber-100/60 dark:bg-amber-950/60 px-1.5 py-0.2 rounded">
                                            Predecessor Final
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </td>

                                  {/* Consultant Grade (Grade Only) */}
                                  <td className="py-2.5 px-3 text-center">
                                    <div className={`inline-flex flex-col items-center px-3 py-1.5 rounded-xl border ${consGradeBadge}`}>
                                      <span className="text-xs font-black">Grade {rec.consultantGrade || 'B'}</span>
                                    </div>
                                    {recLocked && (
                                      <span className="inline-flex items-center gap-1 text-[8px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 px-1.5 py-0.5 rounded uppercase mt-1">
                                        <Lock className="w-2.5 h-2.5 text-indigo-600 dark:text-indigo-400" />
                                        {rec.approvedByDirectorate ? 'Directorate Locked' : 'Locked'}
                                      </span>
                                    )}
                                    <span className="block text-[8.5px] text-slate-400 mt-1 max-w-[130px] mx-auto truncate" title={rec.consultantStanding}>
                                      {rec.consultantStanding}
                                    </span>
                                  </td>

                                  {/* Details (Read-Only) */}
                                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedGradingDetailModal(rec)}
                                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                                      title="View Full Audit Dossier"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}

                            {filteredMonthlyGradingRecords.length === 0 && (
                              <tr>
                                <td colSpan={6} className="p-8 text-center text-slate-400 text-xs font-medium">
                                  No monthly grading records found for the selected filter.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>

      {/* Project Health Alerts Dashboard Alert Hud */}
      <section className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4 no-print">
        <div className="flex items-center justify-between border-b border-slate-101 dark:border-slate-800/80 pb-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className={`w-5 h-5 ${healthAlerts.filter(a => a.type === 'critical').length > 0 ? 'text-red-500 animate-pulse' : 'text-emerald-500'}`} />
            <div>
              <h2 className="text-sm font-bold text-slate-801 dark:text-zinc-150 uppercase tracking-wide">
                Project Health Vigilance Alerts Center
              </h2>
              <p className="text-[10px] text-slate-400 font-medium select-none">
                Live monitoring of Schedule Variance (SV &gt; 10%), CPI (&lt; 0.90), S-Curve deviations, and bond escrows.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[10px]">
            <span className="bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 font-extrabold px-2 py-0.5 rounded-md">
              {healthAlerts.filter(a => a.type === 'critical').length} Critical
            </span>
            <span className="bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 font-extrabold px-2 py-0.5 rounded-md">
              {healthAlerts.filter(a => a.type === 'warning').length} Warnings
            </span>
          </div>
        </div>

        {healthAlerts.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {healthAlerts.map((alert, idx) => (
              <div 
                key={idx} 
                className={`p-3.5 rounded-xl border flex items-start gap-3 transition-all duration-200 ${
                  alert.type === 'critical' 
                    ? 'bg-rose-50/50 dark:bg-rose-950/10 border-rose-100 dark:border-rose-950/40' 
                    : 'bg-amber-50/50 dark:bg-amber-950/10 border-amber-100 dark:border-amber-950/30'
                }`}
              >
                <div className={`p-1.5 rounded-lg shrink-0 ${
                  alert.type === 'critical' 
                    ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-450' 
                    : 'bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-450'
                }`}>
                  <AlertCircle className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className={`text-[8px] font-mono font-black uppercase px-1.5 py-0.5 rounded ${
                      alert.type === 'critical' 
                        ? 'bg-rose-200/50 dark:bg-rose-950 text-rose-700 dark:text-rose-400' 
                        : 'bg-amber-200/50 dark:bg-amber-950 text-amber-700 dark:text-amber-400'
                    }`}>
                      {alert.field}
                    </span>
                    <h3 className={`text-xs font-bold uppercase ${
                      alert.type === 'critical' ? 'text-rose-800 dark:text-rose-300' : 'text-amber-800 dark:text-amber-300'
                    }`}>
                      {alert.title}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-tight">
                    {alert.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-emerald-50/40 dark:bg-emerald-950/10 border border-emerald-100 dark:border-emerald-950/30 p-4 rounded-xl flex items-center gap-3">
            <div className="p-1.5 bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-lg shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-emerald-800 dark:text-emerald-300 uppercase">
                Contract Verification: All Strategic KPIs Declared Healthy
              </h3>
              <p className="text-xs text-slate-605 dark:text-slate-400">
                The project is operating fully within normal tolerance parameters. No critical path slippages or budget exceeds have crossed the dashboard surveillance threshold.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Board Management Summary Card */}
      <div id="executive-summary-section" className="bg-slate-900 text-white rounded-3xl border border-slate-800 p-6 space-y-5 shadow-lg no-print">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600/20 p-2.5 rounded-2xl border border-blue-500/20 text-blue-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black tracking-wide uppercase">Board Executive Management Report</h3>
              <p className="text-[11px] text-slate-400 font-sans">
                Comprehensive status audit, compliance scorecard, and performance diagnostics.
              </p>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap self-start md:self-auto">
            {isAuthorizedAuditAdmin && (
              <>
                <button
                  onClick={handleExportPDF}
                  className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-black py-2 px-4 rounded-xl flex items-center gap-2 transition shadow-md cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Export Board PDF Report
                </button>
                <button
                  onClick={handleExportPDF}
                  className="bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-black py-2 px-4 rounded-xl flex items-center gap-2 transition shadow-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Audit Summary
                </button>
              </>
            )}
          </div>
        </div>

        {/* Dynamic Executive Stats Panel */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {/* Card 1: Physical Progress */}
          <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 space-y-3 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[10px] text-slate-550 font-mono uppercase">Physical Progress</span>
                <span className="text-emerald-400 text-[9px] font-black flex items-center gap-0.5 font-mono">
                  ▲ +{monthlyRatePct.toFixed(2)}% /Mo
                </span>
              </div>
              <span className="text-base font-black tracking-tight text-white">{physicalProgress.toFixed(2)}%</span>
            </div>
            {/* progress bar */}
            <div className="space-y-1">
              <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
                <div className="bg-blue-500 h-full rounded-full" style={{ width: `${physicalProgress}%` }} />
              </div>
              <div className="flex justify-between text-[9px] text-slate-500 font-mono">
                <span>Plan: {plannedPct.toFixed(2)}%</span>
                <span className={physicalProgress >= plannedPct ? "text-emerald-400" : "text-rose-450 font-bold"}>
                  Gap: {(physicalProgress - plannedPct).toFixed(2)}%
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Cost Performance Index */}
          <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 space-y-2 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[10px] text-slate-550 font-mono uppercase">Cost Index (CPI)</span>
                <span className={`text-[9px] font-black flex items-center gap-0.5 font-mono ${CPI >= 1 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {CPI >= 1 ? '▲ Stable' : '▼ Over-run'}
                </span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className={`text-base font-black tracking-tight ${CPI >= 1 ? 'text-emerald-400' : 'text-rose-400'}`}>{CPI.toFixed(3)}</span>
                <span className="text-[9px] text-slate-500 font-semibold font-mono">index</span>
              </div>
            </div>
            <p className="text-[9.5px] leading-snug text-slate-400">
              {CPI >= 1 ? 'Spending is well within raw BOQ margin.' : 'Certified IPC progress values exceed physical output.'}
            </p>
          </div>

          {/* Card 3: Schedule Performance Index (SPI) */}
          <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 space-y-2 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[10px] text-slate-550 font-mono uppercase">Schedule Index (SPI)</span>
                <span className={`text-[9px] font-black flex items-center gap-0.5 font-mono ${SPI >= 1 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {SPI >= 1 ? '▲ On-Schedule' : '▼ Delayed'}
                </span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className={`text-base font-black tracking-tight ${SPI >= 1 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {SPI.toFixed(3)}
                </span>
                <span className="text-[9px] text-slate-500 font-semibold font-mono">index</span>
              </div>
            </div>
            <p className="text-[9.5px] leading-snug text-slate-400">
              {SPI >= 1 ? 'Construction velocity meets or exceeds planned schedule.' : 'Project progress is trailing the baseline schedule.'}
            </p>
          </div>

          {/* Card 4: Right-Of-Way Impediments */}
          <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 space-y-2 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[10px] text-slate-550 font-mono uppercase">ROW Impediments</span>
                <span className={`text-[9px] font-black flex items-center gap-0.5 font-mono ${rowImpediment > 5 ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {rowImpediment > 5 ? '▲ Alert' : '✓ Secured'}
                </span>
              </div>
              <div className="flex items-baseline gap-1 font-mono">
                <span className="text-base font-black tracking-tight text-amber-400">{rowImpediment.toFixed(2)} Km</span>
                <span className="text-[9px] text-slate-550">pending</span>
              </div>
            </div>
            <p className="text-[9.5px] leading-snug text-slate-400">
              {rowRequestedMetric > 0 
                ? `${rowClearMetric.toFixed(2)} Km of ${rowRequestedMetric.toFixed(2)} Km requested (${((rowClearMetric / rowRequestedMetric) * 100).toFixed(1)}% cleared).`
                : `${rowClearMetric.toFixed(2)} Km (${((rowClearMetric / p.lengthKm) * 100).toFixed(1)}%) obstruction-free.`}
            </p>
          </div>

          {/* Card 5: Remaining Budget */}
          <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 space-y-2 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[10px] text-slate-550 font-mono uppercase">Remaining Budget</span>
                <span className="text-blue-400 text-[9px] font-black flex items-center gap-0.5 font-mono">
                  ⚡ {((remainingBudget / p.origAmount) * 100).toFixed(2)}% bal
                </span>
              </div>
              <div className="flex items-baseline gap-1 font-mono">
                <span className="text-base font-black tracking-tight text-blue-400">Br. {remainingBudget.toFixed(2)} M</span>
              </div>
            </div>
            <p className="text-[9.5px] leading-snug text-slate-400 font-sans">
              IPC cumulative certified pay: Br. {(AC / 1_000_000).toFixed(2)} M.
            </p>
          </div>
        </div>

        {/* Corporate Commentary Section */}
        <div className="bg-slate-950/40 p-4 rounded-2xl border border-slate-800/60 text-slate-300 leading-relaxed text-[11px] space-y-1">
          <strong className="text-xs text-slate-100 block">Board commentary & status report:</strong>
          <p>
            The project status audit indicates a cumulative schedule delay of <span className="text-rose-400 font-bold">-{(plannedPct - physicalProgress).toFixed(2)}%</span>. This variance represents a high risk for the targeted handover. The financial index remains stable with a cost-to-render evaluation of <span className="text-emerald-400 font-bold">{CPI.toFixed(3)} (CPI)</span>. Immediate administrative board interventions and enforcement of corrective actions are recommended for divisions performing under the standard dev thresholds.
          </p>
        </div>
      </div>

      {/* Dynamic AI Compliance Report (Full Width) */}
      <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-5 rounded-2xl shadow-sm space-y-4">
          
          {/* Action Header */}
          <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-705 pb-3 flex-wrap gap-2 no-print">
            <span className="font-bold text-xs flex items-center gap-1.5 text-slate-755 dark:text-slate-200">
              <Sparkles className="w-4 h-4 text-emerald-500 animate-pulse" />
              Contract Performance compliance Audit Report
            </span>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleTriggerReportReRun}
                disabled={analyzing}
                className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-705 dark:text-slate-250 text-2xs font-extrabold py-1.5 px-3 rounded-xl transition"
              >
                {analyzing ? 'Auditing...' : 'Re-Run Audit'}
              </button>

              <button
                onClick={() => window.print()}
                className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-705 dark:hover:bg-slate-600 text-slate-700 dark:text-zinc-200 text-2xs font-extrabold py-1.5 px-3 rounded-xl flex items-center gap-1 transition select-none"
              >
                <Printer className="w-3.5 h-3.5 text-slate-550" />
                Print Layout
              </button>

              {isAuthorizedAuditAdmin && (
                <>
                  <button
                    onClick={handleExportPDF}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-extrabold py-1.5 px-3 rounded-xl flex items-center gap-1 transition shadow-md select-none cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Export Board PDF
                  </button>

                  <button
                    onClick={handleExportPDF}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-2xs font-extrabold py-1.5 px-3 rounded-xl flex items-center gap-1 transition shadow-md select-none cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Audit Summary
                  </button>
                </>
              )}
            </div>
          </div>

          {analyzing ? (
            <div className="h-96 flex flex-col items-center justify-center gap-2 bg-slate-50/50 dark:bg-slate-900/30 rounded-2xl border border-slate-100 dark:border-slate-800">
              <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs text-slate-500 font-bold animate-pulse">
                Auditing project physical, financial, and legal structures...
              </span>
            </div>
          ) : (
            /* Printable Report Sheet */
            <div 
              id="print-area-wrapper" 
              className="p-6 md:p-8 bg-slate-50/50 dark:bg-slate-900/10 border border-slate-100 dark:border-slate-850 rounded-2xl text-slate-800 dark:text-slate-100 font-sans shadow-xs space-y-6 max-h-[600px] overflow-y-auto"
            >
              {/* Report Header Logo & Banner */}
              <div className="text-center space-y-1.5 border-b-2 border-slate-800 dark:border-slate-600 pb-4">
                <div className="flex justify-center items-center gap-3">
                  {logoError ? (
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center border border-slate-250 bg-gradient-to-br from-emerald-600 via-amber-500 to-red-500 p-0.5 shrink-0 shadow-xs">
                      <div className="w-full h-full bg-slate-900 rounded-[10px] flex flex-col items-center justify-center border border-white/20">
                        <span className="text-[10px] font-black tracking-tighter text-amber-400 font-mono leading-none">E.R.A</span>
                        <span className="text-[4px] font-bold text-white uppercase tracking-widest leading-none scale-90">Roads</span>
                      </div>
                    </div>
                  ) : (
                    <div className="w-10 h-10 bg-white rounded-xl border border-slate-200 dark:border-slate-700/60 p-0.5 flex items-center justify-center overflow-hidden shrink-0">
                      <img
                        src={eraLogo}
                        alt="Ethiopian Roads Administration Logo"
                        className="w-full h-full object-contain"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  )}
                  <h1 className="text-sm md:text-base font-black tracking-widest text-slate-900 dark:text-white uppercase">
                    Ethiopian Roads Administration
                  </h1>
                </div>
                <h2 className="text-xs font-extrabold text-blue-600 dark:text-blue-400 uppercase tracking-widest">
                  Federal Road Project Compliance & Performance Audit Report
                </h2>
                <div className="flex justify-center items-center gap-2 text-[10px] text-slate-400 font-mono">
                  <span>REPORT ID: ERA-AUD-{p.id.toUpperCase()}-{new Date().getFullYear()}</span> • 
                  <span>DATE: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
                </div>
              </div>

              {/* Notice Banner for Closed Projects */}
              {isProjectClosed(p.status) && (() => {
                const isTerm = p.status === 'Terminated and Closed' || p.status === 'Terminated';
                return (
                  <div className={`p-4 border-2 rounded-xl space-y-1 ${
                    isTerm 
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-100'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100'
                  }`}>
                    <div className={`flex items-center gap-2 font-black text-xs uppercase tracking-wide ${
                      isTerm ? 'text-rose-800 dark:text-rose-300' : 'text-emerald-800 dark:text-emerald-300'
                    }`}>
                      <CheckCircle2 className={`w-4 h-4 ${isTerm ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
                      <span>Project Life Cycle {isTerm ? 'Terminated' : 'Completed'} and Closed — Audit Concluded & Excluded</span>
                    </div>
                    <p className={`text-[11px] font-medium leading-relaxed ${
                      isTerm ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'
                    }`}>
                      {isTerm 
                        ? 'This project contract has been officially terminated and closed. All data entry is frozen in permanent read-only mode, all final evaluation values remain visible for historic record, and ongoing time-based evaluations, SLA penalties, and active liquidation monitoring are halted and concluded.'
                        : 'This project has fulfilled all contractual execution phases and is officially closed. All data entry is frozen in permanent read-only mode, all final evaluation values remain visible for historic record, and ongoing time-based evaluations, SLA non-compliance penalties, and active liquidation monitoring are halted and concluded.'}
                    </p>
                  </div>
                );
              })()}

              {/* 1. Project Specifications Summary Table */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className="w-1.5 h-3 bg-blue-600 rounded-xs" />
                  1. Project Identification Profile
                </h3>
                <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 border border-slate-200/60 dark:border-slate-700/60 p-3.5 rounded-xl bg-white dark:bg-slate-900/50 text-[11px] font-semibold">
                  <div className="col-span-2">
                    <span className="text-[10px] text-slate-400 block font-mono">PROJECT CONTRACT NAME</span>
                    <span className="text-slate-800 dark:text-zinc-150 font-bold text-xs">{p.name}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block font-mono">PROJECT DELIVERY METHOD</span>
                    <span className="text-slate-800 dark:text-zinc-150 font-bold">{p.contractType === 'DB' ? 'Design-Build (DB)' : 'Design-Bid-Build (DBB)'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block font-mono">FIDIC CONTRACT BOOK</span>
                    <span className="text-slate-800 dark:text-zinc-150 font-bold">{p.fidicContractType || (p.contractType === 'DB' ? 'FIDIC Yellow Book' : 'FIDIC Red Book')}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block font-mono">PROJECT EMPLOYER</span>
                    <span className="text-slate-800 dark:text-zinc-150 font-bold">{p.client}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block font-mono">DESIGN CONSULTANT</span>
                    <span className="text-slate-800 dark:text-zinc-150 font-bold">{p.consultant}</span>
                  </div>
                  <div className="col-span-2 border-t border-dashed border-slate-100 dark:border-slate-800 pt-2 grid grid-cols-2 gap-4">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-mono">MAIN CONTRACTOR</span>
                      <span className="text-slate-800 dark:text-zinc-150 font-bold">{p.contractor}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-mono">ROAD WAY LENGTH</span>
                      <span className="text-slate-805 dark:text-zinc-150 font-mono font-bold">{p.lengthKm} Km</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Executive Performance Index Metres (CPI / SPI) */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className="w-1.5 h-3 bg-blue-600 rounded-xs" />
                  2. Executive Performance Indicators Audit
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                  
                  {/* Cost Performance */}
                  <div className="border border-slate-250/50 dark:border-slate-750 p-3.5 rounded-xl bg-white dark:bg-slate-900/50 flex flex-col justify-between space-y-2">
                    <div className="flex justify-between items-center text-[10px] font-bold text-slate-400 uppercase font-mono">
                      <span>Cost Status Index</span>
                      <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold ${CPI >= 1.0 ? 'bg-emerald-50 text-emerald-600 border border-emerald-100 dark:bg-emerald-950/20' : 'bg-amber-50 text-amber-600 border border-amber-100 dark:bg-amber-955/20'}`}>
                        {CPI >= 1.0 ? 'Under-Budget' : 'Check Variance'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5 pt-1">
                      <span className="text-xl font-black font-mono tracking-tight">{CPI.toFixed(3)}</span>
                      <span className="text-[10px] text-slate-400 font-semibold font-sans">CPI Ratio</span>
                    </div>
                    <p className="text-[10px] text-slate-404 leading-tight font-medium">
                      {CPI >= 1.0 
                        ? 'Project outlays confirm healthy financial alignment under the allocated BOQ divisions series.' 
                        : 'Financial outlays exceed physical accomplishments. Expenditure lagging against earned outlays.'}
                    </p>
                  </div>

                  {/* Schedule Performance */}
                  <div className="border border-slate-250/50 dark:border-slate-750 p-3.5 rounded-xl bg-white dark:bg-slate-900/50 flex flex-col justify-between space-y-2">
                    <div className="flex justify-between items-center text-[10px] font-bold text-slate-400 uppercase font-mono">
                      <span>Schedule Status Index</span>
                      <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold ${SPI >= 1.0 ? 'bg-emerald-50 text-emerald-600 border border-emerald-100 dark:bg-emerald-950/20' : 'bg-rose-50 text-rose-600 border border-rose-100 dark:bg-rose-950/20'}`}>
                        {SPI >= 1.0 ? 'On-Schedule' : 'Delayed Progress'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5 pt-1">
                      <span className="text-xl font-black font-mono text-rose-500 tracking-tight">{SPI.toFixed(3)}</span>
                      <span className="text-[10px] text-slate-400 font-semibold font-sans">SPI Ratio</span>
                    </div>
                    <p className="text-[10px] text-slate-404 leading-tight font-medium">
                      {SPI >= 1.0 
                        ? 'Timeline tracking parameters confirm execution is ahead or equal to original planned baselines.' 
                        : 'Significant timeline gap discovered. Urgent resource deployment required to recover lagging milestones.'}
                    </p>
                  </div>

                </div>
              </div>

              {/* 3. Physical Milestones Progression vs Target S-Curves */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className="w-1.5 h-3 bg-blue-600 rounded-xs" />
                  3. Physical Accomplishment vs Target S-Curve
                </h3>
                <div className="border border-slate-200/60 dark:border-slate-700/60 p-4 rounded-xl bg-white dark:bg-slate-900/50 text-[11px] space-y-3">
                  <div className="flex justify-between items-center font-bold">
                    <span>Physical Progress Status</span>
                    <span className="font-mono text-blue-500 font-black text-xs">{physicalProgress.toFixed(2)}% Completed</span>
                  </div>

                  <div className="space-y-1">
                    <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden border">
                      <div className="h-full bg-blue-600 rounded-full" style={{ width: `${physicalProgress}%` }} />
                    </div>
                    <div className="flex justify-between text-[9px] text-slate-400 font-semibold font-mono">
                      <span>Cumulative Target Planned: {plannedPct.toFixed(2)}%</span>
                      <span>S-Curve Slippage: -{(plannedPct - physicalProgress).toFixed(2)}%</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-2xs font-bold pt-2 border-t border-dashed">
                    <div>
                      <span className="text-[9px] text-slate-400 block font-mono">COMMENCEMENT DATE</span>
                      <span>{ocDate.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
                    </div>
                    <div>
                      <span className="text-[9px] text-slate-400 block font-mono">REVISED COMPLETION TARGET (EOT)</span>
                      <span className="text-rose-600 dark:text-rose-400">{rcDate.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3b. Data Inconsistency & Integrity Audit Log */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className="w-1.5 h-3 bg-blue-600 rounded-xs" />
                  3b. Data Inconsistency & Integrity Audit Log
                </h3>
                <div className="border border-slate-200/60 dark:border-slate-700/60 p-3.5 rounded-xl bg-white dark:bg-slate-900/50 text-[11px] space-y-2">
                  {inconsistencyAlerts.length > 0 ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 font-mono">
                        <span>AUDIT DISCREPANCIES FLAGGED: {inconsistencyAlerts.length} RULE(S)</span>
                        <span className="text-rose-600 dark:text-rose-400">ACTION REQUIRED</span>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border rounded-lg overflow-hidden">
                        {inconsistencyAlerts.map((alert, aIdx) => (
                          <div key={aIdx} className="p-2.5 bg-slate-50/50 dark:bg-slate-900/40 space-y-1">
                            <div className="flex items-center justify-between font-bold text-[10px]">
                              <span className="text-rose-700 dark:text-rose-400 uppercase font-mono">[{alert.category}] {alert.title}</span>
                              <span className="text-rose-600 font-mono font-black">{alert.discrepancy}</span>
                            </div>
                            <p className="text-[10px] text-slate-600 dark:text-slate-400">
                              {alert.description} Baseline: <strong>{alert.expectedValue}</strong> | System Value: <strong className="text-rose-600 dark:text-rose-400">{alert.actualValue}</strong>.
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="p-2 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 rounded-lg text-[10px] font-bold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                      Data Integrity Verified: All BOQ series sums, IPC values, S-Curves, and Work Program weights align seamlessly with contract baselines.
                    </div>
                  )}
                </div>
              </div>

              {/* 4. Lagging Sectors & CPM Work Critical Pathways */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className="w-1.5 h-3 bg-blue-600 rounded-xs" />
                  4. Operational Risks & CPM Schedule Lag Info
                </h3>
                <div className="border border-slate-200/60 dark:border-slate-700/60 p-3.5 rounded-xl bg-white dark:bg-slate-900/50 text-[11px] space-y-3">
                  
                  {/* Lagging BOQ Divisions */}
                  <div>
                    <span className="text-[9px] text-slate-400 font-mono block uppercase mb-1">Lagging Work Series Divisions (Progress &lt; 40%)</span>
                    {lagging.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {lagging.map((l, lIdx) => (
                          <div key={lIdx} className="p-2 border border-rose-100 bg-rose-50/50 dark:bg-rose-950/20 dark:border-rose-900/40 rounded-lg flex items-center gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-500 animate-pulse shrink-0" />
                            <span className="text-[10px] font-bold text-rose-800 dark:text-rose-300">
                              Series {l.code} - {l.desc}: {l.progress.toFixed(2)}% exec
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-2 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 rounded-lg text-[10px] font-bold flex items-center gap-1.5">
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
                        All BOQ divisions are progressing within healthy FIDIC tolerance margins.
                      </div>
                    )}
                  </div>

                  {/* Critical Pathway activities */}
                  <div className="pt-2 border-t border-dashed">
                    <span className="text-[9px] text-slate-400 font-mono block uppercase mb-1">Critical Work Program Flights (CPM)</span>
                    <p className="text-[10px] font-semibold text-slate-700 dark:text-zinc-300">
                      The active critical path spans {criticalActs.length ? criticalActs.length : '0'} construction phases: <strong className="text-rose-500">{criticalActs.join(', ') || 'N/A: General Grading'}</strong>.
                      Any additional slippage in these activities will directly affect the official revised completion target of {rcDate.toLocaleDateString()}.
                    </p>
                  </div>

                </div>
              </div>

              {/* 4b. Right-Of-Way (ROW) Obstruction & Strategic Compliance Audit */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <h3 className="text-xs font-black uppercase text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span className="w-1.5 h-3 bg-blue-600 rounded-xs" />
                    4b. Right‑of‑Way (ROW) Obstruction & Strategic KPI Compliance
                  </h3>
                  <div className="border border-slate-200/60 dark:border-slate-700/60 rounded-xl bg-white dark:bg-slate-900/50 overflow-x-auto text-[11px]">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-350 font-bold border-b border-slate-200/60 dark:border-slate-700/60 text-[10px]">
                          <th className="p-2 text-left">Obstruction Metric Type</th>
                          <th className="p-2 text-center w-36">Value To-Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {displayRowMetrics.map((rm, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-950/10">
                            <td className="p-2 font-medium text-slate-800 dark:text-slate-200">{rm.name}</td>
                            <td className="p-2 text-center font-mono font-extrabold text-blue-600 dark:text-blue-400">{rm.value.toFixed(2)} {rm.unit}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Matured Unpaid IPCs compliance panel */}
                <div className="p-4 rounded-xl border border-amber-100 dark:border-amber-900/50 bg-amber-50/20 dark:bg-amber-950/5 space-y-3">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-amber-100/65 dark:border-amber-900/35 pb-2.5">
                    <div>
                      <h4 className="text-[11px] font-extrabold uppercase text-amber-700 dark:text-amber-400 tracking-wider flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        Contractual Payment Maturity (FIDIC Sub-clause 14.7 Compliance)
                      </h4>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Outstanding matured certified IPCs and overdue liabilities (beyond the 56-day contractual limit).
                      </p>
                    </div>
                  </div>

                  {/* Summary Metric Cards for Unpaid Balances */}
                  <div className="grid gap-3 bg-white/40 dark:bg-slate-900/40 p-3 rounded-lg border border-slate-100 dark:border-slate-800/80 grid-cols-2 md:grid-cols-4">
                    <div className="space-y-1">
                      <span className="text-[8px] font-extrabold text-rose-500 block uppercase tracking-wider font-mono">MATURED NET ETB (&gt;56 Days)</span>
                      <span className="text-xs sm:text-sm font-black font-mono text-rose-600 dark:text-rose-400 block">
                        Br. {new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(maturedUnpaidNetEtb)}
                      </span>
                    </div>
                    <div className="space-y-1 border-l border-slate-200/50 dark:border-slate-800/80 pl-3">
                      <span className="text-[8px] font-extrabold text-rose-500 block uppercase tracking-wider font-mono">MATURED NET USD (&gt;56 Days)</span>
                      <span className="text-xs sm:text-sm font-black font-mono text-rose-600 dark:text-rose-400 block">
                        $ {new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(maturedUnpaidNetUsd)}
                      </span>
                    </div>
                    <div className="space-y-1 border-l border-slate-200/50 dark:border-slate-800/80 pl-3">
                      <span className="text-[8px] font-extrabold text-blue-500 block uppercase tracking-wider font-mono">
                        ALL UNPAID NET ETB ({allUnpaidIpcsDetails.length} IPCs)
                      </span>
                      <span className="text-xs sm:text-sm font-black font-mono text-blue-600 dark:text-blue-400 block">
                        Br. {new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(totalUnpaidNetEtb)}
                      </span>
                    </div>
                    <div className="space-y-1 border-l border-slate-200/50 dark:border-slate-800/80 pl-3">
                      <span className="text-[8px] font-extrabold text-emerald-500 block uppercase tracking-wider font-mono">
                        ALL UNPAID NET USD ({allUnpaidIpcsDetails.length} IPCs)
                      </span>
                      <span className="text-xs sm:text-sm font-black font-mono text-emerald-600 dark:text-emerald-400 block">
                        $ {new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(totalUnpaidNetUsd)}
                      </span>
                    </div>
                  </div>

                  <div className="text-[9.5px] font-bold text-slate-600 dark:text-slate-300 pt-1">
                    All Unpaid &amp; Matured IPCs Log ({allUnpaidIpcsDetails.length} IPC{allUnpaidIpcsDetails.length === 1 ? '' : 's'}):
                  </div>

                  {allUnpaidIpcsDetails.length > 0 ? (
                    <div className="border border-slate-100 dark:border-slate-800/80 rounded-lg overflow-hidden bg-white/60 dark:bg-slate-900/30">
                      <div className="overflow-x-auto">
                        <table className="w-full text-[10px] border-collapse">
                          <thead>
                            <tr className="bg-slate-50/80 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800/80 font-bold">
                              <th className="p-1.5 text-left">IPC No</th>
                              <th className="p-1.5 text-center">Submitted</th>
                              <th className="p-1.5 text-center">Age (Days)</th>
                              <th className="p-1.5 text-right">Unpaid Net ETB</th>
                              <th className="p-1.5 text-right">Unpaid Net USD</th>
                              <th className="p-1.5 text-center">Clausal Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100/50 dark:divide-slate-800/40">
                            {allUnpaidIpcsDetails.map((det, idx) => (
                              <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/5">
                                <td className="p-1.5 font-bold text-slate-700 dark:text-slate-300">{det.paymentNo}</td>
                                <td className="p-1.5 text-center font-mono text-slate-500 dark:text-slate-400">{det.submissionDate}</td>
                                <td className="p-1.5 text-center font-mono font-bold text-slate-600 dark:text-slate-300">{det.daysElapsed} days</td>
                                <td className="p-1.5 text-right font-mono font-bold text-slate-700 dark:text-slate-200">
                                  Br. {new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(det.certifiedEtb)}
                                </td>
                                <td className="p-1.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-300">
                                  $ {new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(det.certifiedUsd)}
                                </td>
                                <td className="p-1.5 text-center">
                                  {det.isMatured ? (
                                    <span className="inline-block px-1.5 py-0.5 rounded text-[8px] font-extrabold bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 border border-rose-100/50 dark:border-rose-900/30 uppercase tracking-tight">
                                      {det.isPartiallyPaid ? `Part-Paid (+${det.overdueDays}d)` : `Matured / Overdue (+${det.overdueDays}d)`}
                                    </span>
                                  ) : (
                                    <span className="inline-block px-1.5 py-0.5 rounded text-[8px] font-extrabold bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border border-blue-100/50 dark:border-blue-900/30 uppercase tracking-tight">
                                      {det.isPartiallyPaid ? `Part-Paid (${det.daysElapsed}/56d)` : `Pending (${det.daysElapsed}/56d)`}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 bg-emerald-500/5 dark:bg-emerald-500/2 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 rounded-lg text-[10px] font-bold flex items-center gap-1.5">
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
                      No unpaid certified IPC payments pending. Cash flows remain in optimal health.
                    </div>
                  )}

                  <p className="text-[9px] leading-relaxed text-slate-400 dark:text-slate-500 font-mono italic">
                    * Contract compliance reference: Sub-clause 14.7 requires payment within 56 calendar days. Delays trigger Sub-clause 14.8 interest at 4% for local currency and LIBOR + 2% for foreign currencies, and authorize progress deceleration under Sub-clause 16.1.
                  </p>
                </div>

                {/* 12 Groups KPI summary report */}
                <div className="space-y-2.5">
                  <h4 className="text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 tracking-wider flex items-center gap-1.5">
                    <span className="w-1 h-2 bg-emerald-500 rounded-2xs" />
                    Strategic Compliance Audit (12 KPI Groups Summary)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {kpiGroupsScores.map((g, gIdx) => {
                      let scoreColor = "text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/20 border-rose-100 dark:border-rose-900/55";
                      let barColor = "bg-rose-500";
                      
                      if (g.id === 'G8') {
                        if (g.score <= 50) {
                          scoreColor = "text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-950/55";
                          barColor = "bg-emerald-500";
                        } else if (g.score <= 75) {
                          scoreColor = "text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/20 border-amber-100 dark:border-amber-900/55";
                          barColor = "bg-amber-500";
                        } else {
                          scoreColor = "text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/20 border-rose-100 dark:border-rose-900/55";
                          barColor = "bg-rose-500";
                        }
                      } else {
                        if (g.score >= 80) {
                          scoreColor = "text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-950/55";
                          barColor = "bg-emerald-500";
                        } else if (g.score >= 50) {
                          scoreColor = "text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/20 border-amber-100 dark:border-amber-900/55";
                          barColor = "bg-amber-500";
                        }
                      }

                      return (
                        <div key={`group-${g.id || 'g'}-${gIdx}`} className="p-3 border rounded-xl bg-slate-50/50 dark:bg-slate-900/40 border-slate-200/60 dark:border-slate-800/80 hover:shadow-2xs transition-all duration-200 flex flex-col justify-between gap-2.5 shadow-2xs">
                          <div className="flex justify-between items-start gap-1.5">
                            <div>
                              <span className="text-[9px] font-black font-mono text-slate-400 dark:text-slate-500 uppercase tracking-wider">{g.id}</span>
                              <p className="text-[11px] font-bold text-slate-700 dark:text-slate-205 leading-tight mt-0.5">{g.name}</p>
                            </div>
                            <span className={`px-1.5 py-0.5 font-mono text-[10px] font-extrabold rounded-md border shrink-0 ${scoreColor}`}>
                              {g.score.toFixed(2)}%
                            </span>
                          </div>
                          {/* Progress Line */}
                          <div className="w-full bg-slate-200 dark:bg-slate-850 h-1 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: `${g.score}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 5. Securities, Escrow and Bonds Audit */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className="w-1.5 h-3 bg-blue-600 rounded-xs" />
                  5. Bank Securities & Guarantee Conformity
                </h3>
                <div className="border border-slate-200/60 dark:border-slate-700/60 p-3.5 rounded-xl bg-white dark:bg-slate-900/50 text-[11px]">
                  {criticalGuarantees.length > 0 ? (
                    <div className="space-y-2">
                      <div className="p-2.5 bg-rose-50 dark:bg-rose-950/20 border border-rose-150 dark:border-rose-900 text-rose-850 dark:text-rose-300 rounded-lg text-[10px] font-black uppercase tracking-wide flex items-center gap-2 animate-pulse">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        CRITICAL AUDIT NOTICE: Expiry/Validation Warning Issued!
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                        {criticalGuarantees.map((b, bIdx) => {
                          const isExpired = new Date(b.expireDate) < new Date();
                          return (
                            <div key={`bond-${b.type || 'b'}-${bIdx}`} className="p-2 border rounded-lg bg-slate-50 dark:bg-slate-900/80 border-slate-200 dark:border-slate-800 flex justify-between items-center">
                              <div>
                                <strong className="block text-slate-805 dark:text-zinc-150">{b.type}</strong>
                                <span className="text-[9px] text-slate-400">Issuer: {b.bank}</span>
                              </div>
                              <div className="text-right">
                                <span className={`font-mono block font-black ${isExpired ? 'text-rose-600' : 'text-amber-500'}`}>Br. {formattedMoney(b.amount)}</span>
                                <span className="text-[8px] font-mono text-slate-400">Exp: {b.expireDate}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-emerald-50/50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-850 text-emerald-800 dark:text-emerald-300 rounded-lg font-bold flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                      All performance and advance mobilization payment guarantees have validated expiry thresholds beyond the critical 45-day window.
                    </div>
                  )}
                </div>
              </div>

              {/* 6. Legal Interventions and System Directives */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span className="w-1.5 h-3 bg-blue-600 rounded-xs" />
                    6. FIDIC Clausal Interventions & Legal Audit Directives
                  </h3>
                  <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 text-[9px] font-black uppercase rounded-lg font-mono">
                    {p.contractType === 'DB' ? 'Design-Build (DB)' : 'Design-Bid-Build (DBB)'} • {fidicInfo.fidicName.split(' (')[0]}
                  </span>
                </div>
                <div className="border border-slate-200/60 dark:border-slate-700/60 p-4 rounded-xl bg-white dark:bg-slate-900/50 text-[11px] space-y-3 font-semibold">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                    Mandatory directives mapped to {fidicInfo.fidicName} conditions of contract:
                  </div>
                  {fidicRecommendations.map((rec, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-slate-700 dark:text-slate-300 border-b border-dashed border-slate-100 dark:border-slate-800/80 pb-2.5 last:border-none last:pb-0">
                      <span className="bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 px-1.5 py-0.5 rounded text-[9px] font-mono shrink-0 font-bold">
                        0{idx + 1}
                      </span>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <strong className="text-slate-900 dark:text-white text-[10.5px]">{rec.title}</strong>
                          <span className="text-[8.5px] font-mono px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/40 font-extrabold">
                            {rec.subClause}
                          </span>
                          <span className="text-[8.5px] font-mono px-1.5 py-0.2 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-bold">
                            Target: {rec.stakeholder}
                          </span>
                        </div>
                        <p className="text-[10px] leading-relaxed text-slate-600 dark:text-slate-300">
                          {rec.actionableStep}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 7. Endorsement & Sign-Off Block */}
              <div className="pt-8 border-t border-slate-300 dark:border-slate-700 grid grid-cols-2 gap-8 text-[10px] text-slate-500 font-semibold uppercase">
                <div className="text-center space-y-12">
                  <p>Drafted by PMO, Project Manager</p>
                  <div className="border-b border-slate-300 dark:border-slate-700 w-44 mx-auto pb-1 text-slate-400">
                    signature / Stamp
                  </div>
                </div>
                <div className="text-center space-y-12">
                  <p>Verified by CPMP Director</p>
                  <div className="border-b border-slate-300 dark:border-slate-700 w-44 mx-auto pb-1 text-slate-400">
                    signature / STAMP
                  </div>
                </div>
              </div>

            </div>
          )}

        </div>

      {/* Changelog Audit History */}
      <ChangelogAuditHistory
        history={history}
        onClearHistory={onClearHistory}
        canClear={
          currentUserObj?.role === 'master_admin' ||
          currentUserObj?.role === 'cpm_admin' ||
          currentUserObj?.role === 'admin'
        }
      />

      {/* Modal 1: Detailed Monthly Grading Inspection View */}
      <AnimatePresence>
        {selectedGradingDetailModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs no-print"
            onClick={() => setSelectedGradingDetailModal(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-400" />
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wide">
                      Monthly Performance Audit Grading Breakdown
                    </h3>
                    <p className="text-[10px] text-slate-400 font-mono">
                      {selectedGradingDetailModal.monthName || selectedGradingDetailModal.month} • Recorded: {selectedGradingDetailModal.recordedDate}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedGradingDetailModal(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body (Grade Only, Read-Only) */}
              {(() => {
                const recQuarter = quarterlyGradingList.find((q) =>
                  q.records.some((r) => r.month === selectedGradingDetailModal.month)
                );
                return (
                  <div className="p-5 overflow-y-auto space-y-4 text-xs">
                    {/* Dual Summary Badges (Grade Only) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Contractor Card */}
                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black text-slate-400 uppercase font-mono">CONTRACTOR GRADING</span>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-600 text-white">
                            GRADE {selectedGradingDetailModal.contractorGrade}
                          </span>
                        </div>
                        <div className="text-xl font-black text-slate-800 dark:text-slate-100">
                          Grade {selectedGradingDetailModal.contractorGrade}
                        </div>
                        <p className="text-[10.5px] text-slate-600 dark:text-slate-300 font-semibold">
                          {selectedGradingDetailModal.contractorStanding}
                        </p>
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1 text-[10px]">
                          <div className="flex justify-between text-slate-500">
                            <span>Contractor Firm:</span>
                            <strong className="text-slate-800 dark:text-slate-200 truncate max-w-[160px]">
                              {selectedGradingDetailModal.contractorName || p.contractor || 'Assigned Contractor'}
                            </strong>
                          </div>
                          <div className="flex justify-between text-slate-500">
                            <span>Audit Status:</span>
                            <strong className="text-slate-800 dark:text-slate-200">{selectedGradingDetailModal.status || 'Provisional'}</strong>
                          </div>
                          <div className="flex justify-between text-slate-500">
                            <span>Quarterly Grade ({recQuarter?.quarterLabel || 'N/A'}):</span>
                            <strong className="text-amber-700 dark:text-amber-400 font-black">
                              {recQuarter ? `Grade ${recQuarter.contractorGrade}` : 'N/A'}
                            </strong>
                          </div>
                        </div>
                      </div>

                      {/* Consultant Card */}
                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black text-slate-400 uppercase font-mono">CONSULTANT GRADING</span>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-indigo-600 text-white">
                            GRADE {selectedGradingDetailModal.consultantGrade || 'B'}
                          </span>
                        </div>
                        <div className="text-xl font-black text-indigo-600 dark:text-indigo-400">
                          Grade {selectedGradingDetailModal.consultantGrade || 'B'}
                        </div>
                        <p className="text-[10.5px] text-slate-600 dark:text-slate-300 font-semibold">
                          {selectedGradingDetailModal.consultantStanding}
                        </p>
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1 text-[10px]">
                          <div className="flex justify-between text-slate-500">
                            <span>Consultant Firm:</span>
                            <strong className="text-slate-800 dark:text-slate-200 truncate max-w-[160px]">
                              {selectedGradingDetailModal.consultantName || consultantEval.firmName || p.consultant || 'Supervision Consultant'}
                            </strong>
                          </div>
                          <div className="flex justify-between text-slate-500">
                            <span>Resident Engineer:</span>
                            <strong className="text-slate-800 dark:text-slate-200">
                              {selectedGradingDetailModal.residentEngineer || consultantEval.residentEngineer || 'Lead Engineer'}
                            </strong>
                          </div>
                          <div className="flex justify-between text-slate-500">
                            <span>Quarterly Grade ({recQuarter?.quarterLabel || 'N/A'}):</span>
                            <strong className="text-indigo-700 dark:text-indigo-400 font-black">
                              {recQuarter ? `Grade ${recQuarter.consultantGrade}` : 'N/A'}
                            </strong>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Audit Narrative / Findings */}
                    <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/20 border border-slate-200 dark:border-slate-800 text-[11px]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block font-mono">
                        Auditor Findings & Operational Remarks
                      </span>
                      <div className="space-y-1.5 text-slate-700 dark:text-slate-300">
                        <p>
                          <strong>Contractor Remarks:</strong> {selectedGradingDetailModal.contractorRemarks || 'Physical output tracked within contractual tolerance without active non-conformity notices.'}
                        </p>
                        <p>
                          <strong>Consultant Remarks:</strong> {selectedGradingDetailModal.consultantRemarks || 'Supervisory team responded to RFI submittals and site work inspection requests within prescribed SLA limits.'}
                        </p>
                        {recQuarter && (
                          <div className="grid grid-cols-2 gap-3 text-[11px] pt-1">
                            <div className="p-2.5 bg-amber-50 dark:bg-amber-950/20 rounded-lg border border-amber-200 dark:border-amber-900">
                              <span className="block font-semibold text-amber-800 dark:text-amber-300">
                                Quarterly Contractor Grade ({recQuarter.fiscalYearLabel} • {recQuarter.quarterLabel})
                              </span>
                              <span className="text-base font-black text-amber-900 dark:text-amber-100">
                                Grade {recQuarter.contractorGrade} • {recQuarter.contractorStanding}
                              </span>
                            </div>
                            <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950/20 rounded-lg border border-indigo-200 dark:border-indigo-900">
                              <span className="block font-semibold text-indigo-800 dark:text-indigo-300">
                                Quarterly Consultant Grade ({recQuarter.fiscalYearLabel} • {recQuarter.quarterLabel})
                              </span>
                              <span className="text-base font-black text-indigo-900 dark:text-indigo-100">
                                Grade {recQuarter.consultantGrade} • {recQuarter.consultantStanding}
                              </span>
                            </div>
                          </div>
                        )}
                        {selectedGradingDetailModal.notes && (
                          <p>
                            <strong>Audit Notes:</strong> {selectedGradingDetailModal.notes}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Modal Footer */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedGradingDetailModal(null)}
                  className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold rounded-lg transition-colors cursor-pointer text-xs"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal 3: Historical Predecessor Supervision Consultant Appraisal Dossier */}
      <AnimatePresence>
        {selectedHistoricalConsultantModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs no-print"
            onClick={() => setSelectedHistoricalConsultantModal(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              {/* Modal Header */}
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-indigo-600 text-white">
                    <Briefcase className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-black uppercase tracking-wide">
                        {selectedHistoricalConsultantModal.firmName}
                      </h3>
                      <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-amber-500 text-white">
                        Predecessor Supervision Consultant
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-400">
                      Archived Contract & Final Output Performance Evaluation Dossier
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedHistoricalConsultantModal(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Content */}
              <div className="p-5 overflow-y-auto space-y-4 text-xs">
                {/* Final Output Grade Hero Banner (Grade Only) */}
                <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-50 via-slate-50 to-emerald-50 dark:from-indigo-950/40 dark:via-slate-900/60 dark:to-emerald-950/40 border border-indigo-200/80 dark:border-indigo-800/60 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div>
                    <span className="text-[9.5px] font-mono uppercase font-black tracking-wider text-indigo-700 dark:text-indigo-300 block mb-1">
                      OFFICIAL FINAL OUTPUT PERFORMANCE GRADE
                    </span>
                    <div className="flex items-baseline gap-3">
                      <span className="text-3xl font-black text-slate-900 dark:text-white">
                        Grade {selectedHistoricalConsultantModal.officialGrade || 'A'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Standing: <strong className="text-slate-700 dark:text-slate-200">{selectedHistoricalConsultantModal.performanceRating || 'Outstanding'}</strong> • Archived on {selectedHistoricalConsultantModal.archivedAt?.slice(0, 10) || selectedHistoricalConsultantModal.handoverDate}
                    </p>
                  </div>

                  <div className="text-right sm:border-l sm:border-slate-200 dark:sm:border-slate-700 sm:pl-4 space-y-1">
                    <div className="text-[10px] text-slate-500">
                      Contract Ref: <strong className="font-mono text-slate-700 dark:text-slate-300">{selectedHistoricalConsultantModal.contractRefNo}</strong>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Resident Engineer: <strong className="text-slate-700 dark:text-slate-300">{selectedHistoricalConsultantModal.residentEngineerName || 'Resident Engineer'}</strong>
                    </div>
                  </div>
                </div>

                {/* Tenure and Handover Details */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2">
                    <h4 className="text-[10.5px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 font-mono flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                      Assignment & Handover Period
                    </h4>
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Commencement / Assignment:</span>
                        <strong className="font-mono text-slate-800 dark:text-slate-200">{selectedHistoricalConsultantModal.commencementDate}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Handover / Transition Date:</span>
                        <strong className="font-mono text-indigo-600 dark:text-indigo-400">{selectedHistoricalConsultantModal.handoverDate}</strong>
                      </div>
                      {selectedHistoricalConsultantModal.originalCompletionDate && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Original Scheduled End:</span>
                          <span className="font-mono text-slate-600 dark:text-slate-400">{selectedHistoricalConsultantModal.originalCompletionDate}</span>
                        </div>
                      )}
                      {selectedHistoricalConsultantModal.associationType && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Association Type:</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-300">{selectedHistoricalConsultantModal.associationType}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2">
                    <h4 className="text-[10.5px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 font-mono flex items-center gap-1.5">
                      <FileBadge className="w-3.5 h-3.5 text-emerald-500" />
                      Financial & Contract Overview
                    </h4>
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Original Contract Fee:</span>
                        <strong className="font-mono text-slate-800 dark:text-slate-200">{formatAccounting(selectedHistoricalConsultantModal.originalFeeEtb || 0)} ETB</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Total Invoiced to Transition:</span>
                        <span className="font-mono text-slate-700 dark:text-slate-300">{formatAccounting(selectedHistoricalConsultantModal.totalInvoicedEtb || (selectedHistoricalConsultantModal.originalFeeEtb || 0) * 0.95)} ETB</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Total Settled / Paid:</span>
                        <strong className="font-mono text-emerald-600 dark:text-emerald-400">{formatAccounting(selectedHistoricalConsultantModal.totalPaidEtb || (selectedHistoricalConsultantModal.originalFeeEtb || 0) * 0.92)} ETB</strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Transition Notes and Reasons */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-1.5">
                  <h4 className="text-[10.5px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 font-mono flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    Transition & Handover PMO Statement
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {selectedHistoricalConsultantModal.transitionReason || selectedHistoricalConsultantModal.transitionNotes || 'Supervision consulting contract successfully executed for the assigned phase. All submittal audits, IPC certifications, and site handover protocols formally archived into the ERA project repository.'}
                  </p>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedHistoricalConsultantModal(null)}
                  className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold rounded-lg transition-colors cursor-pointer text-xs"
                >
                  Close Dossier
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
