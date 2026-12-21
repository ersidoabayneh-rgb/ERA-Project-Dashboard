import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { db } from '../lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { safeSyncScoringWeights, handleFsError, isSyncSuspended } from '../lib/apiSync';
import { safeSetSmallItem } from '../lib/storage';
import { getBondEvaluation, isBondRecoveredOrReturned, isBondValidOrRecovered } from '../lib/bondUtils';
import { 
  FileText, 
  Download, 
  X, 
  Search, 
  TrendingUp, 
  DollarSign, 
  Briefcase, 
  AlertTriangle,
  Building,
  Building2,
  Landmark,
  Layers,
  ChevronDown,
  ChevronUp,
  Table,
  Eye,
  EyeOff,
  CheckCircle2,
  FileSpreadsheet,
  UserCheck,
  Users,
  Award,
  Clock,
  Printer,
  ShieldCheck,
  CheckSquare,
  Sparkles,
  SlidersHorizontal,
  BookOpen,
  AlertCircle,
  Sliders,
  RotateCcw,
  Save,
  Archive,
  CheckCircle,
  Settings,
  Plus,
  Trash2,
  Edit3,
  Pencil,
  RefreshCcw,
  Scale,
  BarChart3,
  Calendar,
  CalendarRange,
  Copy,
  ArrowUpRight,
  ArrowDownRight,
  Check,
  Calculator,
  Link,
  ExternalLink,
  Info,
  History,
  ClipboardCheck,
  Truck
} from 'lucide-react';
import { GroupEquipmentSummaryReport } from './GroupEquipmentSummaryReport';
import { jsPDF } from 'jspdf';
import { drawEraLogo } from '../lib/pdfReportEngine';
import { 
  isProjectCommencedInEfy, 
  parseLocalDate, 
  getStoredEfyYear, 
  setStoredEfyYear, 
  subscribeEfyYearChange 
} from '../lib/dateUtils';
import { Project, User, formatAccounting, isProjectClosed, ContractorScoringWeights, DEFAULT_CONTRACTOR_SCORING_WEIGHTS, CONTRACTOR_AUDIT_GROUP_META, normalizeContractorScoringWeights, DEFAULT_CONTRACTOR_GROUP3_SUBWEIGHTS, normalizeContractorGroup3SubWeights, ConsultantScoringWeights, DEFAULT_CONSULTANT_SCORING_WEIGHTS, CONSULTANT_AUDIT_GROUP_META, normalizeConsultantScoringWeights, CustomScoringCriterion, SupervisionConsultantInfo, ProgressPlan, ProgressPlanHistoryItem, ConsultantInvoice } from '../types';
import { getProgressHealth, getHealthBadgeClass } from '../lib/healthUtils';
import { sortProgressPlanHistoryDescending } from './DashboardView';
import { getCanonicalProgressPlanMonthKey, parseProgressPlanMonthRank } from '../lib/monthlySync';
import {
  PortfolioMilestonePeriodSelector,
  isGenericMilestonePeriod,
  canonicalizeMilestoneMonth,
  canonicalizeMilestoneQuarter,
  canonicalizeMilestoneEfy,
} from './PortfolioMilestonePeriodSelector';
import { buildKpiHierarchy, getIntegratedKpiAllocated } from '../data/defaultProject';
import { QtyItem } from '../types';
import { calculateIpcMaturation } from '../lib/ipcCalculations';
import { calculateProjectEvm } from '../lib/evmCalculations';
import { printWorkloadReportDocument } from '../lib/workloadReportPrinter';
import { isRfiRecord, deduplicateSubmittals, isSubmittalApproved } from '../lib/submittalHelpers';
import { filterProjectsForGroupReports, isProjectExcludedFromReports } from '../lib/reportExclusionUtils';
import WorkloadReportModal from './WorkloadReportModal';
import FirmsManagementView from './FirmsManagementView';
import FinancialInstitutesAndGuarantiesModal from './FinancialInstitutesAndGuarantiesModal';
import IncompleteMonthlyEvaluationsView from './IncompleteMonthlyEvaluationsView';
import GroupIssueLogSummaryView from './GroupIssueLogSummaryView';
import { DEFAULT_SUBMITTAL_KPIS, DEFAULT_SLA_TARGETS } from './ConsultantPerformanceKpiWidget';
import { 
  getProjectConsultantEvaluation, 
  evaluateQualitativeGrade, 
  DEFAULT_GRADE_THRESHOLDS 
} from '../data/consultantEvaluationMatrix';
import { ColumnResizer } from './ColumnResizer';
import { ThemeSettings } from '../types';
import { evaluateContractorProjectAudit, computeCostOverrunScorePct, computeTimeOverrunScorePct, computeProgressVsElapsedScorePct } from '../lib/contractorEvaluationEngine';
import SpecialistContractorAuditPanel from './SpecialistContractorAuditPanel';

const getLengthClass = (text: string) => {
  const len = (text || '').length;
  if (len > 45) return 'text-len-xl text-[7px] sm:text-2xs leading-tight';
  if (len > 30) return 'text-len-lg text-[8px] sm:text-2xs leading-tight';
  if (len > 20) return 'text-len-md text-[9px] sm:text-2xs leading-tight';
  return 'text-len-sm text-2xs leading-tight';
};

const getExactConsultantName = (p: Partial<Project> | null | undefined): string => {
  if (!p) return 'Not Specified';
  if (p.supervisionConsultant?.firmName && p.supervisionConsultant.firmName.trim()) {
    return p.supervisionConsultant.firmName.trim();
  }
  if (p.consultant && p.consultant.trim()) {
    return p.consultant.trim();
  }
  if ((p as any).supervisingConsultant && (p as any).supervisingConsultant.trim()) {
    return (p as any).supervisingConsultant.trim();
  }
  if ((p as any).consultantFirm && (p as any).consultantFirm.trim()) {
    return (p as any).consultantFirm.trim();
  }
  if ((p as any).consultantName && (p as any).consultantName.trim()) {
    return (p as any).consultantName.trim();
  }
  return 'Not Specified';
};

interface CriticalQtyAnalysis {
  name: string;
  unit: string;
  designValue: number;
  plannedValue: number;
  actualValue: number;
  execRatio: number; // actual / design %
  planRatio: number; // plan / design %
  variance: number; // actual - plan
  criticalFinding: string;
}

function evaluateEngineeringQuantities(quantities: QtyItem[]): {
  items: CriticalQtyAnalysis[];
  summaryNarrative: string;
} {
  const analysisItems: CriticalQtyAnalysis[] = [];
  let totalsCount = 0;
  let behindCount = 0;
  let aheadCount = 0;
  let severeSlippageCount = 0;

  (quantities || []).forEach(q => {
    // Extract UoM (unit of measurement) from parentheses
    const match = q.name.match(/^(.*?)\s*\((.*?)\)$/);
    const displayName = match ? match[1].trim() : q.name;
    const unit = match ? match[2].trim() : 'Units';

    const design = q.design || 0;
    const plan = q.plan || 0;
    const actual = q.exec || 0;

    const execRatio = design > 0 ? (actual / design) * 100 : 0;
    const planRatio = design > 0 ? (plan / design) * 100 : 0;
    const variance = actual - plan;
    const varianceRatio = plan > 0 ? (variance / plan) * 100 : 0;

    let finding = '';
    if (plan === 0 && actual === 0) {
      finding = `No activity recorded for this ${unit}-measured scope.`;
    } else if (variance < 0) {
      behindCount++;
      if (varianceRatio < -20) {
        severeSlippageCount++;
        finding = `Severe deficit of ${Math.abs(variance).toFixed(2)} ${unit} (${Math.abs(varianceRatio).toFixed(2)}% slippage) vs work program plan. Urgent mobilization required.`;
      } else {
        finding = `Moderate lag of ${Math.abs(variance).toFixed(2)} ${unit} (${Math.abs(varianceRatio).toFixed(2)}% variance). Target for acceleration.`;
      }
    } else {
      aheadCount++;
      if (varianceRatio > 20) {
        finding = `Aggressive progress exceeding plan by ${variance.toFixed(2)} ${unit} (+${varianceRatio.toFixed(2)}%). Review quality control of quick output.`;
      } else {
        finding = `Healthy progress alignment. Executed ${actual.toFixed(2)} of ${plan.toFixed(2)} planned ${unit}.`;
      }
    }

    analysisItems.push({
      name: displayName,
      unit,
      designValue: design,
      plannedValue: plan,
      actualValue: actual,
      execRatio,
      planRatio,
      variance,
      criticalFinding: finding
    });
    totalsCount++;
  });

  // Synthesize a detailed diagnostic narrative
  let summaryNarrative = '';
  if (totalsCount === 0) {
    summaryNarrative = "No engineering quantities registry was found. Unit of measurement critical evaluation is inconclusive.";
  } else {
    summaryNarrative = `A comprehensive audit was performed across ${totalsCount} key physical deliverables. `;
    if (severeSlippageCount > 0) {
      summaryNarrative += `Critical concern: ${severeSlippageCount} scope items exhibit severe execution deficits exceeding 20% of their planned volumes. `;
    }
    summaryNarrative += `Analysis shows ${aheadCount} items are meeting or exceeding scheduled targets, while ${behindCount} items are lagging. `;
    
    // Check specific units
    const kmItems = analysisItems.filter(i => i.unit.toLowerCase() === 'km');
    const kmLagging = kmItems.filter(i => i.variance < 0);
    if (kmLagging.length > 0) {
      summaryNarrative += `Linear layer completion (measured in Km) shows a critical bottleneck. Out of ${kmItems.length} linear layers, ${kmLagging.length} are currently lagging behind plan, which indicates subgrade, basecourse, or asphalt paving speed constraints. `;
    }

    const m3Items = analysisItems.filter(i => i.unit.toLowerCase() === 'm3');
    const m3Lagging = m3Items.filter(i => i.variance < 0);
    if (m3Lagging.length > 0) {
      summaryNarrative += `Earthwork and bulk material processing (measured in M3) is lagging by a cumulative total of ${m3Lagging.reduce((sum, item) => sum + Math.abs(item.variance), 0).toFixed(0)} M3. This lag is indicative of equipment bottlenecks or suboptimal material extraction rates. `;
    } else if (m3Items.length > 0) {
      summaryNarrative += `Earthwork extraction and filling operations (measured in M3) show satisfactory volume execution rates. `;
    }
    
    summaryNarrative += `Auditorial recommendation: Re-align equipment rosters to mitigate the ${behindCount} lagging indicators and optimize site clearing (Ha) or structural culvert (No.) mobilization.`;
  }

  return {
    items: analysisItems,
    summaryNarrative
  };
}

interface GroupReportGeneratorProps {
  projects: Project[];
  currentUserObj: User;
  programDirectorates: string[];
  pmos: string[];
  onClose: () => void;
  onUpdateProject?: (project: Project, sectionName: string) => void;
  onSelectProject?: (projectId: string, autoOpenApprovals?: boolean, initialTab?: string) => void;
  themeSettings?: ThemeSettings;
  onUpdateThemeSettings?: (updated: ThemeSettings) => void;
}

export default function GroupReportGenerator({
  projects: allProjects,
  currentUserObj,
  programDirectorates,
  pmos,
  onClose,
  onUpdateProject,
  onSelectProject,
  themeSettings,
  onUpdateThemeSettings
}: GroupReportGeneratorProps) {
  // Automatically exclude archived / 'Completed and Closed' / excludeFromReports projects from all Group Report calculations
  const projects = useMemo(() => filterProjectsForGroupReports(allProjects), [allProjects]);
  const roleStr = String(currentUserObj?.role || '').toLowerCase();
  const usernameStr = String(currentUserObj?.username || '').toLowerCase();
  const isConsultantOrContractor = Boolean(
    roleStr.includes('consultant') ||
    roleStr.includes('contractor') ||
    usernameStr.includes('consultant') ||
    usernameStr.includes('contractor')
  );

  const isAdmin = 
    currentUserObj?.role === 'master_admin' || 
    currentUserObj?.role === 'directorate_admin' || 
    currentUserObj?.role === 'cpm_admin';

  const isAuthorizedAuditAdmin = 
    currentUserObj?.role === 'master_admin' || 
    currentUserObj?.role === 'admin' || 
    currentUserObj?.role === 'directorate_admin' || 
    currentUserObj?.role === 'cpm_admin';

  const isAuditAndGradingAuthorized = Boolean(
    currentUserObj?.role === 'master_admin' || 
    currentUserObj?.role === 'admin' || 
    currentUserObj?.role === 'directorate_admin' || 
    currentUserObj?.role === 'cpm_admin' ||
    currentUserObj?.username === 'proj_1781786415663' ||
    (currentUserObj?.username && currentUserObj.username.toLowerCase().includes('ersido'))
  );

  // Role checks for Group Report sub-pages:
  // 1. Progress Plan & Accomplishment Comparison + Supervision Personnel Workload & Staff Status:
  // Authorized credentials: ERA Approver, ERA editor, CPM admin, Directorate Admin, PMO admin and Master Admin only.
  const isMasterAdminUser = Boolean(
    currentUserObj?.role === 'master_admin' || 
    currentUserObj?.role === 'admin' ||
    roleStr === 'master admin' ||
    roleStr === 'master_admin' ||
    roleStr === 'admin' ||
    currentUserObj?.username === 'proj_1781786415663' ||
    usernameStr.includes('ersido')
  );

  const isCpmAdminUser = Boolean(
    currentUserObj?.role === 'cpm_admin' ||
    roleStr === 'cpm_admin' ||
    roleStr === 'cpm admin'
  );

  const isDirectorateAdminUser = Boolean(
    currentUserObj?.role === 'directorate_admin' ||
    roleStr === 'directorate_admin' ||
    roleStr === 'directorate admin'
  );

  const isPmoAdminUser = Boolean(
    currentUserObj?.role === 'pmo_admin' ||
    roleStr === 'pmo_admin' ||
    roleStr === 'pmo admin'
  );

  const isEraApproverUser = Boolean(
    currentUserObj?.role === 'era_approver' ||
    currentUserObj?.role === 'approver' ||
    roleStr === 'era_approver' ||
    roleStr === 'era approver' ||
    roleStr === 'approver'
  );

  const isEraEditorUser = Boolean(
    currentUserObj?.role === 'era_editor' ||
    roleStr === 'era_editor' ||
    roleStr === 'era editor'
  );

  const canAccessProgressAndWorkloadReports = Boolean(
    isEraApproverUser ||
    isEraEditorUser ||
    isCpmAdminUser ||
    isDirectorateAdminUser ||
    isPmoAdminUser ||
    isMasterAdminUser
  );

  // 2. Firm page:
  // Authorized credentials: CPM admin, Master admin and Directorate admin only.
  const canAccessFirmsReport = Boolean(
    isCpmAdminUser ||
    isMasterAdminUser ||
    isDirectorateAdminUser
  );

  const canAccessGroupReport = !isConsultantOrContractor;

  // Universal Signature / Sign-Off Block builder supporting dynamic credentials and orientations
  const drawUniversalSignatureBlock = (doc: any, startY: number, orientation: 'p' | 'l' = 'p') => {
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Check if drawing fits on the page
    const requiredHeight = 70;
    let y = startY;
    if (y + requiredHeight > pageHeight - 40) {
      doc.addPage();
      y = 60;
    }

    y += 15;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(1);
    doc.line(40, y, pageWidth - 40, y);

    y += 12;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text("EXECUTIVE REVIEW & SIGN-OFF", 40, y);

    y += 35;

    // Determine roles and signature texts dynamically based on user credentials
    let col1Text = "Printed By: Administrator";
    let col2Text = "Verified By: Program Director";
    let col3Text = "Approved By: CPM DDG";

    if (currentUserObj?.role === 'pmo_admin') {
      col1Text = "Printed By: PMO Admin";
      col2Text = "Verified By: Project Manager";
      col3Text = "Approved By: Program Director";
    } else if (currentUserObj?.role === 'directorate_admin') {
      col1Text = "Printed By: Directorate Admin";
      col2Text = "Verified By: Program Director";
      col3Text = "Approved By: CPM DDG";
    } else {
      const friendlyRole = currentUserObj?.role === 'master_admin' ? 'Master Admin' : (currentUserObj?.role ? String(currentUserObj.role).replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'System Admin');
      col1Text = `Printed By: ${friendlyRole}`;
      col2Text = "Verified By: Program Director";
      col3Text = "Approved By: CPM DDG";
    }

    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.75);

    if (orientation === 'l') {
      // 3 wide columns for landscape
      // Col 1: Printed By
      doc.line(40, y, 220, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(col1Text, 40, y + 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(148, 163, 184);
      doc.text("Signature / Timestamp", 40, y + 18);

      // Col 2: Verified By
      doc.line(330.94, y, 510.94, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(col2Text, 330.94, y + 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(148, 163, 184);
      doc.text("Signature / Timestamp", 330.94, y + 18);

      // Col 3: Approved By
      doc.line(621.89, y, 801.89, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(col3Text, 621.89, y + 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(148, 163, 184);
      doc.text("Signature / Signature seal", 621.89, y + 18);
    } else {
      // 3 slightly tighter columns for portrait
      doc.line(40, y, 180, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(51, 65, 85);
      doc.text(col1Text, 40, y + 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5);
      doc.setTextColor(148, 163, 184);
      doc.text("Signature / Timestamp", 40, y + 17);

      doc.line(227.64, y, 367.64, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(51, 65, 85);
      doc.text(col2Text, 227.64, y + 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5);
      doc.setTextColor(148, 163, 184);
      doc.text("Signature / Timestamp", 227.64, y + 17);

      doc.line(415.28, y, 555.28, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(51, 65, 85);
      doc.text(col3Text, 415.28, y + 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5);
      doc.setTextColor(148, 163, 184);
      doc.text("Signature / Signature seal", 415.28, y + 17);
    }
    
    return y + requiredHeight;
  };

  const [groupType, setGroupType] = useState<'directorate' | 'pmo' | 'contractor' | 'consultant'>('directorate');
  const [selectedGroup, setSelectedGroup] = useState<string>('All');
  const [reportSearchQuery, setReportSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'progress' | 'value'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [reportMode, setReportMode] = useState<'performance' | 'audit' | 'payments' | 'bonds' | 'firms' | 'supervisionStaff' | 'progressComparison' | 'monthlyEvaluations' | 'issues' | 'equipment'>('performance');
  const [selectedComparisonProjectId, setSelectedComparisonProjectId] = useState<string | null>(null);
  const [selectedComparisonMonthKey, setSelectedComparisonMonthKey] = useState<string | null>(null);
  const [comparisonUnitMode, setComparisonUnitMode] = useState<'both' | 'km' | 'pct'>('both');
  const [auditPerspective, setAuditPerspective] = useState<'contractor' | 'consultant'>('consultant');
  const [consultantCohortFilter, setConsultantCohortFilter] = useState<'all' | 'sole' | 'jv'>('all');
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);
  const [dossierConsultantMap, setDossierConsultantMap] = useState<Record<string, string>>({});
  const [maturedFilterOnly, setMaturedFilterOnly] = useState(false);
  const [isPrintWorkloadModalOpen, setIsPrintWorkloadModalOpen] = useState(false);
  const [isInstitutesModalOpen, setIsInstitutesModalOpen] = useState(false);
  const [institutesModalTab, setInstitutesModalTab] = useState<'institutes' | 'guaranties'>('guaranties');
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [isAuditPdfModalOpen, setIsAuditPdfModalOpen] = useState(false);
  const [auditPdfSections, setAuditPdfSections] = useState({
    kpiSummary: true,
    methodology: true,
    summaryMatrix: true,
    consultantDossier: true,
    dossierExecutiveSummary: true,
    dossierMonthlyPlan: true,
    dossierLinearLayers: true,
    dossierCriteriaBreakdown: true,
    dossierActionPlan: true,
    signatureBlock: true
  });

  useEffect(() => {
    if (!isAuthorizedAuditAdmin && auditPerspective !== 'contractor') {
      setAuditPerspective('contractor');
    }
  }, [isAuthorizedAuditAdmin, auditPerspective]);

  useEffect(() => {
    if (!isAuditAndGradingAuthorized && reportMode === 'audit') {
      setReportMode('performance');
    }
    if (!canAccessFirmsReport && reportMode === 'firms') {
      setReportMode('performance');
    }
    if (!canAccessProgressAndWorkloadReports && (reportMode === 'supervisionStaff' || reportMode === 'progressComparison')) {
      setReportMode('performance');
    }
  }, [isAuditAndGradingAuthorized, canAccessFirmsReport, canAccessProgressAndWorkloadReports, reportMode]);

  // EFY Month Definitions (12 Fiscal Months in Gregorian Calendar: Jul to Jun)
  const EFY_MONTH_DEFINITIONS = [
    { id: 1, idx: 0, name: 'M1 (July)', short: 'Jul', q: 'Q1' },
    { id: 2, idx: 1, name: 'M2 (August)', short: 'Aug', q: 'Q1' },
    { id: 3, idx: 2, name: 'M3 (September)', short: 'Sep', q: 'Q1' },
    { id: 4, idx: 3, name: 'M4 (October)', short: 'Oct', q: 'Q2' },
    { id: 5, idx: 4, name: 'M5 (November)', short: 'Nov', q: 'Q2' },
    { id: 6, idx: 5, name: 'M6 (December)', short: 'Dec', q: 'Q2' },
    { id: 7, idx: 6, name: 'M7 (January)', short: 'Jan', q: 'Q3' },
    { id: 8, idx: 7, name: 'M8 (February)', short: 'Feb', q: 'Q3' },
    { id: 9, idx: 8, name: 'M9 (March)', short: 'Mar', q: 'Q3' },
    { id: 10, idx: 9, name: 'M10 (April)', short: 'Apr', q: 'Q4' },
    { id: 11, idx: 10, name: 'M11 (May)', short: 'May', q: 'Q4' },
    { id: 12, idx: 11, name: 'M12 (June)', short: 'Jun', q: 'Q4' },
  ];

  const calculateQuarterlyAndEfyFromMonths = (months: number[]) => {
    const m = months && months.length === 12 ? months : Array(12).fill(0);
    const q1 = Number(((m[0] || 0) + (m[1] || 0) + (m[2] || 0)).toFixed(2));
    const q2 = Number(((m[3] || 0) + (m[4] || 0) + (m[5] || 0)).toFixed(2));
    const q3 = Number(((m[6] || 0) + (m[7] || 0) + (m[8] || 0)).toFixed(2));
    const q4 = Number(((m[9] || 0) + (m[10] || 0) + (m[11] || 0)).toFixed(2));
    const efy = Number((q1 + q2 + q3 + q4).toFixed(2));
    return { q1, q2, q3, q4, efy };
  };

  const distributeTotalTo12Months = (total: number, pattern: 'even' | 'dry_season' | 'scurve' = 'even'): number[] => {
    const weightsEven = Array(12).fill(1 / 12);
    const weightsDry = [0.04, 0.04, 0.06, 0.09, 0.11, 0.12, 0.13, 0.13, 0.12, 0.08, 0.05, 0.03];
    const weightsScurve = [0.03, 0.04, 0.06, 0.08, 0.10, 0.12, 0.14, 0.13, 0.11, 0.09, 0.06, 0.04];
    const weights = pattern === 'dry_season' ? weightsDry : pattern === 'scurve' ? weightsScurve : weightsEven;
    return weights.map(w => Number((total * w).toFixed(2)));
  };

  // EFY Annual Progress Baseline Planning states (Whole Fiscal Year Planning at Beginning of FY)
  interface EfyProjectDraft {
    contractorEfy: number;
    eraEfy: number;
    q1Contractor: number;
    q2Contractor: number;
    q3Contractor: number;
    q4Contractor: number;
    q1Era: number;
    q2Era: number;
    q3Era: number;
    q4Era: number;
    contractorMonths: number[]; // 12 numbers
    eraMonths: number[];        // 12 numbers
    efyLabel: string;
  }

  // List of available EFY baseline plan years in the system (supporting past and future fiscal years)
  const [availableEfyYears, setAvailableEfyYears] = useState<string[]>([
    '2022', '2021', '2020', '2019', '2018', '2017', '2016', '2015', '2014', '2013', '2012'
  ]);
  const [selectedPlanningEfy, setSelectedPlanningEfy] = useState<string>(() => getStoredEfyYear('2019'));
  const [isAddEfyModalOpen, setIsAddEfyModalOpen] = useState<boolean>(false);
  const [isDeleteEfyModalOpen, setIsDeleteEfyModalOpen] = useState<boolean>(false);
  const [customEfyInput, setCustomEfyInput] = useState<string>('');
  const [deleteEfyInput, setDeleteEfyInput] = useState<string>('');

  // Synchronized EFY Year Handler: Updates state, stores globally, and notifies Progress Comparisons page
  const handleSelectPlanningEfy = (targetYear: string, broadcast: boolean = true) => {
    const cleaned = (targetYear || '').trim().replace(/^EFY\s*/i, '');
    if (!cleaned) return;
    setSelectedPlanningEfy(cleaned);
    setComparisonEfyYear(cleaned);
    if (broadcast) {
      setStoredEfyYear(cleaned);
    }
  };

  const handleAddNewEfyYear = (newYear: string) => {
    const cleaned = newYear.trim().replace(/^EFY\s*/i, '');
    if (!cleaned) return;
    if (!availableEfyYears.includes(cleaned)) {
      const updatedList = Array.from(new Set([cleaned, ...availableEfyYears])).sort((a, b) => {
        const numA = parseInt(a, 10) || 0;
        const numB = parseInt(b, 10) || 0;
        return numB - numA;
      });
      setAvailableEfyYears(updatedList);
    }
    handleSelectPlanningEfy(cleaned, true);
    setIsAddEfyModalOpen(false);
    setCustomEfyInput('');
    showEfyToast(`Added EFY ${cleaned} baseline planning configuration!`);
  };

  const handleDeleteRecordedEfyPlan = (specificEfy?: string) => {
    const targetEfyStr = (specificEfy || deleteEfyInput || selectedPlanningEfy).trim();
    if (!targetEfyStr) {
      showEfyToast('Please specify a valid EFY year to delete.', 'info');
      return;
    }

    // Remove from availableEfyYears if present
    setAvailableEfyYears(prev => prev.filter(y => y !== targetEfyStr));

    // Switch to another year if we deleted the currently selected one
    if (selectedPlanningEfy === targetEfyStr) {
      const remaining = availableEfyYears.filter(y => y !== targetEfyStr);
      if (remaining.length > 0) {
        handleSelectPlanningEfy(remaining[0], true);
      }
    }

    setIsDeleteEfyModalOpen(false);
    setDeleteEfyInput('');
    showEfyToast(`🗑️ Deleted recorded EFY ${targetEfyStr} baseline plan configuration!`);
  };

  // Real-time synchronization: listen for EFY changes made on Progress Comparisons or other components
  useEffect(() => {
    const unsubscribe = subscribeEfyYearChange((newYear) => {
      if (newYear && newYear !== selectedPlanningEfy) {
        setSelectedPlanningEfy(newYear);
        setComparisonEfyYear(newYear);
        setAvailableEfyYears(prev => {
          if (!prev.includes(newYear)) {
            return Array.from(new Set([newYear, ...prev])).sort((a, b) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0));
          }
          return prev;
        });
      }
    });
    return unsubscribe;
  }, [selectedPlanningEfy]);

  // Exact 12 Month Headers matching Ethiopian Fiscal Year standard (Hamle to Sene / Jul to Jun)
  const efyMonthHeaders = useMemo(() => {
    const num = parseInt(selectedPlanningEfy, 10);
    const yr1 = !isNaN(num) ? num + 7 : 2026;
    const yr2 = !isNaN(num) ? num + 8 : 2027;
    const y1Short = String(yr1).slice(-2);
    const y2Short = String(yr2).slice(-2);

    return [
      `Jul-${y1Short}`,
      `Aug-${y1Short}`,
      `Sep-${y1Short}`,
      `Oct-${y1Short}`,
      `Nov-${y1Short}`,
      `Dec-${y1Short}`,
      `Jan-${y2Short}`,
      `Feb-${y2Short}`,
      `Mar-${y2Short}`,
      `Apr-${y2Short}`,
      `May-${y2Short}`,
      `Jun-${y2Short}`,
    ];
  }, [selectedPlanningEfy]);

  // Drafts keyed by EFY year and Project ID: { [efyYear]: { [projectId]: EfyProjectDraft } }
  const [efyDraftMapByYear, setEfyDraftMapByYear] = useState<Record<string, Record<string, EfyProjectDraft>>>({});
  const [isEfySectionExpanded, setIsEfySectionExpanded] = useState<boolean>(true);
  const [isQuarterlyPlanningExpanded, setIsQuarterlyPlanningExpanded] = useState<boolean>(false);
  const [expandedMonthlyRowProjectId, setExpandedMonthlyRowProjectId] = useState<string | null>(null);
  const [expandedQuarterView, setExpandedQuarterView] = useState<Record<string, 'all' | 'Q1' | 'Q2' | 'Q3' | 'Q4'>>({});
  const [baselineQuarterView, setBaselineQuarterView] = useState<'all' | 'Q1' | 'Q2' | 'Q3' | 'Q4'>('all');
  const [activeMonthlyModalProject, setActiveMonthlyModalProject] = useState<Project | null>(null);
  const [editingEfyProject, setEditingEfyProject] = useState<Project | null>(null);
  const [projectPendingDeletion, setProjectPendingDeletion] = useState<Project | null>(null);
  const [isDeleteYearModalOpen, setIsDeleteYearModalOpen] = useState<boolean>(false);
  const [isViewRecordedModalOpen, setIsViewRecordedModalOpen] = useState<boolean>(false);
  const [efySaveToast, setEfySaveToast] = useState<{ message: string; type: 'success' | 'info' } | null>(null);
  const [recordEfyOnArchive, setRecordEfyOnArchive] = useState<boolean>(true);

  // Live editable state for Progress Plan Mileage Comparisons (Km)
  const [comparisonMonthTrackingPeriod, setComparisonMonthTrackingPeriod] = useState<string>('Aug 2026');
  const [comparisonQuarterlyRange, setComparisonQuarterlyRange] = useState<string>('July 2026- September 2026');
  const [comparisonEfyYear, setComparisonEfyYear] = useState<string>('2018');
  const [customComparisonOverrides, setCustomComparisonOverrides] = useState<Record<string, {
    contractorMonth?: number;
    contractorQuarter?: number;
    contractorEfy?: number;
    contractorTodate?: number;
    eraMonth?: number;
    eraQuarter?: number;
    eraEfy?: number;
    eraTodate?: number;
    actualMonth?: number;
    actualQuarter?: number;
    actualEfy?: number;
    actualTodate?: number;
  }>>({});

  // Directorate and PMO Group Progress Comparison state (Default hidden as requested)
  const [avgSummaryGroupTab, setAvgSummaryGroupTab] = useState<'both' | 'directorate' | 'pmo'>('both');
  const [isAvgSummaryExpanded, setIsAvgSummaryExpanded] = useState<boolean>(false);
  const [isGroupPortfolioSummaryExpanded, setIsGroupPortfolioSummaryExpanded] = useState<boolean>(true);

  React.useEffect(() => {
    if (currentUserObj && (currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo)) {
      setAvgSummaryGroupTab('pmo');
    } else {
      setAvgSummaryGroupTab('both');
    }
  }, [currentUserObj]);

  const showEfyToast = (message: string, type: 'success' | 'info' = 'success') => {
    setEfySaveToast({ message, type });
    setTimeout(() => {
      setEfySaveToast(null);
    }, 4500);
  };

  const getEfyDraft = (p: Project, targetEfy: string = selectedPlanningEfy): EfyProjectDraft => {
    const cleanTarget = targetEfy.trim().replace(/^EFY\s*/i, '');

    const yearDrafts = efyDraftMapByYear[targetEfy] || efyDraftMapByYear[cleanTarget];
    if (yearDrafts && yearDrafts[p.id]) {
      return yearDrafts[p.id];
    }

    // 1. Check if project has an archived progressPlanHistory item matching this EFY
    const historyMatch = (p.progressPlanHistory || []).find(
      h => (h.efyLabel || '').trim().replace(/^EFY\s*/i, '').toLowerCase() === cleanTarget.toLowerCase() ||
           (h.efyLabel || '').includes(cleanTarget) ||
           (h.monthLabel || '').includes(`EFY ${cleanTarget}`) ||
           (cleanTarget === '2019' && ((h.monthLabel || '').includes('2019') || (h.id || '').includes('2019'))) ||
           (cleanTarget === '2018' && ((h.monthLabel || '').includes('2018') || (h.id || '').includes('2018')))
    );

    // 2. Check if project has an annual record matching this EFY
    const numericYear = parseInt(cleanTarget, 10);
    const annualMatch = !isNaN(numericYear) 
      ? (p.annual || []).find(a => a.year === numericYear)
      : undefined;

    let cMonths: number[] = [];
    let eMonths: number[] = [];
    let ctrEfy = 0;
    let eraEfy = 0;

    const projectEfy = (p.progressPlanLabels?.efyLabel || '').trim().replace(/^EFY\s*/i, '');
    const isProjectActiveEfy = projectEfy === cleanTarget || 
      (!projectEfy && (cleanTarget === '2019' || cleanTarget === '2018')) ||
      (cleanTarget === '2019' && (projectEfy === '2019' || projectEfy === '')) ||
      (cleanTarget === '2018' && (projectEfy === '2018' || projectEfy === ''));

    // Priority 1: Exact saved 12-month array inside historyMatch from progress comparisons page
    if (historyMatch && historyMatch.contractorMonths && historyMatch.contractorMonths.length >= 12 &&
        historyMatch.eraMonths && historyMatch.eraMonths.length >= 12) {
      cMonths = historyMatch.contractorMonths.map(v => Number(v) || 0);
      eMonths = historyMatch.eraMonths.map(v => Number(v) || 0);
      ctrEfy = Number(historyMatch.contractorEfy || 0);
      eraEfy = Number(historyMatch.eraEfy || 0);
    } 
    // Priority 2: Exact saved 12-month targets in project.monthly
    // On the Progress Comparisons page, project.monthly contains the exact 12-month baseline targets for the active EFY
    else if (p.monthly && p.monthly.length >= 12 && (isProjectActiveEfy || cleanTarget === '2019' || cleanTarget === '2018')) {
      cMonths = p.monthly.slice(0, 12).map(m => typeof m.revisedPlan === 'number' ? m.revisedPlan : (typeof m.originalPlan === 'number' ? m.originalPlan : 0));
      eMonths = p.monthly.slice(0, 12).map(m => typeof m.originalPlan === 'number' ? m.originalPlan : (typeof m.revisedPlan === 'number' ? m.revisedPlan : 0));
      ctrEfy = Number(p.progressPlan?.contractor?.efy || (historyMatch ? historyMatch.contractorEfy : 0));
      eraEfy = Number(p.progressPlan?.era?.efy || (historyMatch ? historyMatch.eraEfy : 0));
    }
    // Priority 3: History match with total only
    else if (historyMatch) {
      ctrEfy = Number(historyMatch.contractorEfy || 0);
      eraEfy = Number(historyMatch.eraEfy || 0);
      cMonths = distributeTotalTo12Months(ctrEfy, 'even');
      eMonths = distributeTotalTo12Months(eraEfy, 'even');
    }
    // Priority 4: Annual match
    else if (annualMatch) {
      eraEfy = Number(annualMatch.km || annualMatch.amount || 0);
      ctrEfy = Number((eraEfy * 1.1).toFixed(2));
      cMonths = distributeTotalTo12Months(ctrEfy, 'even');
      eMonths = distributeTotalTo12Months(eraEfy, 'even');
    }
    // Priority 5: Active progressPlan
    else if (p.progressPlan?.contractor?.efy || p.progressPlan?.era?.efy) {
      ctrEfy = Number(p.progressPlan?.contractor?.efy || 0);
      eraEfy = Number(p.progressPlan?.era?.efy || 0);
      cMonths = distributeTotalTo12Months(ctrEfy, 'even');
      eMonths = distributeTotalTo12Months(eraEfy, 'even');
    }
    // Fallback if project.monthly has any entries
    else if (p.monthly && p.monthly.length >= 12) {
      cMonths = p.monthly.slice(0, 12).map(m => typeof m.revisedPlan === 'number' ? m.revisedPlan : (typeof m.originalPlan === 'number' ? m.originalPlan : 0));
      eMonths = p.monthly.slice(0, 12).map(m => typeof m.originalPlan === 'number' ? m.originalPlan : (typeof m.revisedPlan === 'number' ? m.revisedPlan : 0));
    } else {
      cMonths = Array(12).fill(0);
      eMonths = Array(12).fill(0);
    }

    if (cMonths.every(v => v === 0) && (p.progressPlan?.contractor?.efy || p.progressPlan?.era?.efy)) {
      ctrEfy = Number(p.progressPlan?.contractor?.efy || 0);
      eraEfy = Number(p.progressPlan?.era?.efy || 0);
      cMonths = distributeTotalTo12Months(ctrEfy, 'even');
      eMonths = distributeTotalTo12Months(eraEfy, 'even');
    }

    const cSums = calculateQuarterlyAndEfyFromMonths(cMonths);
    const eSums = calculateQuarterlyAndEfyFromMonths(eMonths);

    return {
      contractorEfy: cSums.efy || ctrEfy,
      eraEfy: eSums.efy || eraEfy,
      q1Contractor: cSums.q1,
      q2Contractor: cSums.q2,
      q3Contractor: cSums.q3,
      q4Contractor: cSums.q4,
      q1Era: eSums.q1,
      q2Era: eSums.q2,
      q3Era: eSums.q3,
      q4Era: eSums.q4,
      contractorMonths: cMonths,
      eraMonths: eMonths,
      efyLabel: cleanTarget
    };
  };

  const updateEfyMonthValue = (projectId: string, tier: 'contractor' | 'era', monthIdx: number, val: number) => {
    setEfyDraftMapByYear(prevAll => {
      const currentYearDrafts = prevAll[selectedPlanningEfy] || {};
      const proj = processedProjects.find(p => p.id === projectId);
      const current = currentYearDrafts[projectId] || (proj ? getEfyDraft(proj, selectedPlanningEfy) : {
        contractorEfy: 0,
        eraEfy: 0,
        q1Contractor: 0,
        q2Contractor: 0,
        q3Contractor: 0,
        q4Contractor: 0,
        q1Era: 0,
        q2Era: 0,
        q3Era: 0,
        q4Era: 0,
        contractorMonths: Array(12).fill(0),
        eraMonths: Array(12).fill(0),
        efyLabel: selectedPlanningEfy
      });

      const newMonths = tier === 'contractor'
        ? [...(current.contractorMonths || Array(12).fill(0))]
        : [...(current.eraMonths || Array(12).fill(0))];

      newMonths[monthIdx] = Math.max(0, val);
      const { q1, q2, q3, q4, efy } = calculateQuarterlyAndEfyFromMonths(newMonths);

      const updatedDraft: EfyProjectDraft = tier === 'contractor'
        ? {
            ...current,
            contractorMonths: newMonths,
            q1Contractor: q1,
            q2Contractor: q2,
            q3Contractor: q3,
            q4Contractor: q4,
            contractorEfy: efy
          }
        : {
            ...current,
            eraMonths: newMonths,
            q1Era: q1,
            q2Era: q2,
            q3Era: q3,
            q4Era: q4,
            eraEfy: efy
          };

      return {
        ...prevAll,
        [selectedPlanningEfy]: {
          ...currentYearDrafts,
          [projectId]: updatedDraft
        }
      };
    });
  };

  const applyMonthlyPreset = (projectId: string, tier: 'all' | 'contractor' | 'era', preset: 'even' | 'dry_season' | 'scurve') => {
    const proj = processedProjects.find(p => p.id === projectId);
    if (!proj) return;
    const current = getEfyDraft(proj, selectedPlanningEfy);

    const cTotal = current.contractorEfy || 0;
    const eTotal = current.eraEfy || 0;

    const newCMonths = (tier === 'all' || tier === 'contractor') ? distributeTotalTo12Months(cTotal, preset) : current.contractorMonths;
    const newEMonths = (tier === 'all' || tier === 'era') ? distributeTotalTo12Months(eTotal, preset) : current.eraMonths;

    const cSums = calculateQuarterlyAndEfyFromMonths(newCMonths);
    const eSums = calculateQuarterlyAndEfyFromMonths(newEMonths);

    setEfyDraftMapByYear(prevAll => ({
      ...prevAll,
      [selectedPlanningEfy]: {
        ...(prevAll[selectedPlanningEfy] || {}),
        [projectId]: {
          ...current,
          contractorMonths: newCMonths,
          eraMonths: newEMonths,
          q1Contractor: cSums.q1,
          q2Contractor: cSums.q2,
          q3Contractor: cSums.q3,
          q4Contractor: cSums.q4,
          contractorEfy: cSums.efy,
          q1Era: eSums.q1,
          q2Era: eSums.q2,
          q3Era: eSums.q3,
          q4Era: eSums.q4,
          eraEfy: eSums.efy
        }
      }
    }));

    const presetLabel = preset === 'dry_season' ? '☀️ Dry Season Weighted' : preset === 'scurve' ? '📈 S-Curve Gradual' : '⚖️ Equal Monthly';
    showEfyToast(`Applied ${presetLabel} distribution across all 12 months for EFY ${selectedPlanningEfy} on ${proj.name}.`);
  };

  const copyContractorToEraForProject = (projectId: string) => {
    const proj = processedProjects.find(p => p.id === projectId);
    if (!proj) return;
    const current = getEfyDraft(proj, selectedPlanningEfy);
    const cMonths = [...(current.contractorMonths || Array(12).fill(0))];
    const cSums = calculateQuarterlyAndEfyFromMonths(cMonths);

    setEfyDraftMapByYear(prevAll => ({
      ...prevAll,
      [selectedPlanningEfy]: {
        ...(prevAll[selectedPlanningEfy] || {}),
        [projectId]: {
          ...current,
          eraMonths: cMonths,
          q1Era: cSums.q1,
          q2Era: cSums.q2,
          q3Era: cSums.q3,
          q4Era: cSums.q4,
          eraEfy: cSums.efy
        }
      }
    }));
    showEfyToast(`Copied Contractor schedule to ERA Approved Milestone Plan for EFY ${selectedPlanningEfy} on ${proj.name}.`);
  };

  const updateEfyDraft = (projectId: string, field: keyof EfyProjectDraft, value: any) => {
    setEfyDraftMapByYear(prevAll => {
      const currentYearDrafts = prevAll[selectedPlanningEfy] || {};
      const proj = processedProjects.find(p => p.id === projectId);
      const current = currentYearDrafts[projectId] || (proj ? getEfyDraft(proj, selectedPlanningEfy) : {
        contractorEfy: 0,
        eraEfy: 0,
        q1Contractor: 0,
        q2Contractor: 0,
        q3Contractor: 0,
        q4Contractor: 0,
        q1Era: 0,
        q2Era: 0,
        q3Era: 0,
        q4Era: 0,
        contractorMonths: Array(12).fill(0),
        eraMonths: Array(12).fill(0),
        efyLabel: selectedPlanningEfy
      });

      const updated: EfyProjectDraft = {
        ...current,
        [field]: value
      };

      if (field === 'contractorEfy' && typeof value === 'number') {
        const newCM = distributeTotalTo12Months(value, 'even');
        const cSums = calculateQuarterlyAndEfyFromMonths(newCM);
        updated.contractorMonths = newCM;
        updated.q1Contractor = cSums.q1;
        updated.q2Contractor = cSums.q2;
        updated.q3Contractor = cSums.q3;
        updated.q4Contractor = cSums.q4;
      } else if (field === 'eraEfy' && typeof value === 'number') {
        const newEM = distributeTotalTo12Months(value, 'even');
        const eSums = calculateQuarterlyAndEfyFromMonths(newEM);
        updated.eraMonths = newEM;
        updated.q1Era = eSums.q1;
        updated.q2Era = eSums.q2;
        updated.q3Era = eSums.q3;
        updated.q4Era = eSums.q4;
      }

      return {
        ...prevAll,
        [selectedPlanningEfy]: {
          ...currentYearDrafts,
          [projectId]: updated
        }
      };
    });
  };

  const handleAutoDistributeQuarters = (projectId: string) => {
    const proj = processedProjects.find(p => p.id === projectId);
    if (!proj) return;
    const current = getEfyDraft(proj, selectedPlanningEfy);
    const cEfy = current.contractorEfy;
    const eEfy = current.eraEfy;
    const cMonths = distributeTotalTo12Months(cEfy, 'even');
    const eMonths = distributeTotalTo12Months(eEfy, 'even');
    const cSums = calculateQuarterlyAndEfyFromMonths(cMonths);
    const eSums = calculateQuarterlyAndEfyFromMonths(eMonths);

    setEfyDraftMapByYear(prevAll => ({
      ...prevAll,
      [selectedPlanningEfy]: {
        ...(prevAll[selectedPlanningEfy] || {}),
        [projectId]: {
          ...current,
          contractorMonths: cMonths,
          eraMonths: eMonths,
          q1Contractor: cSums.q1,
          q2Contractor: cSums.q2,
          q3Contractor: cSums.q3,
          q4Contractor: cSums.q4,
          q1Era: eSums.q1,
          q2Era: eSums.q2,
          q3Era: eSums.q3,
          q4Era: eSums.q4
        }
      }
    }));
    showEfyToast(`Calculated 12-month and quarterly plan breakdown for EFY ${selectedPlanningEfy} on ${proj.name}`);
  };

  const handleSaveSingleEfyPlan = (project: Project) => {
    const draft = getEfyDraft(project, selectedPlanningEfy);
    const efyYearStr = draft.efyLabel || selectedPlanningEfy;
    const numericYear = parseInt(efyYearStr, 10);

    const isActiveEfy = (project.progressPlanLabels?.efyLabel || '').trim() === efyYearStr.trim();

    // 1. Prepare updated active plan (if this is the active EFY)
    const updatedPlan: ProgressPlan = {
      contractor: {
        ...(project.progressPlan?.contractor || { month: 0, quarter: 0, efy: 0, todate: 0 }),
        month: isActiveEfy ? (draft.contractorMonths[1] || draft.contractorMonths[0] || (project.progressPlan?.contractor?.month || 0)) : (project.progressPlan?.contractor?.month || 0),
        quarter: isActiveEfy ? (draft.q1Contractor !== undefined ? Number(draft.q1Contractor) : (project.progressPlan?.contractor?.quarter || 0)) : (project.progressPlan?.contractor?.quarter || 0),
        efy: isActiveEfy ? Number(draft.contractorEfy || 0) : (project.progressPlan?.contractor?.efy || 0),
      },
      era: {
        ...(project.progressPlan?.era || { month: 0, quarter: 0, efy: 0, todate: 0 }),
        month: isActiveEfy ? (draft.eraMonths[1] || draft.eraMonths[0] || (project.progressPlan?.era?.month || 0)) : (project.progressPlan?.era?.month || 0),
        quarter: isActiveEfy ? (draft.q1Era !== undefined ? Number(draft.q1Era) : (project.progressPlan?.era?.quarter || 0)) : (project.progressPlan?.era?.quarter || 0),
        efy: isActiveEfy ? Number(draft.eraEfy || 0) : (project.progressPlan?.era?.efy || 0),
      },
      actual: project.progressPlan?.actual || { month: 0, quarter: 0, efy: 0, todate: 0 }
    };

    const updatedLabels = {
      ...(project.progressPlanLabels || { monthLabel: 'Aug 2026', quarterLabel: 'Q1 (Jul-Sep 2026)', efyLabel: '2018' }),
      efyLabel: isActiveEfy ? efyYearStr : (project.progressPlanLabels?.efyLabel || '2018')
    };

    // 2. Also record in historical baseline archive (progressPlanHistory) if option enabled
    let updatedHistory = project.progressPlanHistory || [];
    if (recordEfyOnArchive) {
      const cSums = calculateQuarterlyAndEfyFromMonths(draft.contractorMonths || []);
      const eSums = calculateQuarterlyAndEfyFromMonths(draft.eraMonths || []);

      const historyItem: ProgressPlanHistoryItem = {
        id: `efy_${efyYearStr}_plan_${project.id}`,
        monthLabel: `EFY ${efyYearStr} Baseline Plan`,
        quarterLabel: `Q1-Q4 (EFY ${efyYearStr})`,
        efyLabel: efyYearStr,
        contractorMonth: draft.contractorMonths[0] || 0,
        contractorQuarter: cSums.q1 || 0,
        contractorEfy: cSums.efy || draft.contractorEfy || 0,
        eraMonth: draft.eraMonths[0] || 0,
        eraQuarter: eSums.q1 || 0,
        eraEfy: eSums.efy || draft.eraEfy || 0,
        contractorMonths: [...(draft.contractorMonths || [])],
        eraMonths: [...(draft.eraMonths || [])],
        actualMonth: 0,
        actualQuarter: 0,
        actualEfy: 0,
        actualTodate: 0,
        contractorTodate: 0,
        eraTodate: 0,
        physicalProgress: 0
      };

      const existingHistory = project.progressPlanHistory || [];
      const filteredHistory = existingHistory.filter(h => h.id !== historyItem.id && h.monthLabel !== historyItem.monthLabel);
      updatedHistory = sortProgressPlanHistoryDescending([historyItem, ...filteredHistory]);
    }

    // 3. Update project.annual list
    let updatedAnnual = [...(project.annual || [])];
    if (!isNaN(numericYear)) {
      const existsIdx = updatedAnnual.findIndex(a => a.year === numericYear);
      const annualEntry = {
        year: numericYear,
        amount: draft.eraEfy || draft.contractorEfy || 0,
        km: draft.eraEfy || draft.contractorEfy || 0,
        percent: project.lengthKm > 0 ? Number(((draft.eraEfy / project.lengthKm) * 100).toFixed(2)) : 0
      };
      if (existsIdx >= 0) {
        updatedAnnual[existsIdx] = { ...updatedAnnual[existsIdx], ...annualEntry };
      } else {
        updatedAnnual.push(annualEntry);
      }
      updatedAnnual.sort((a, b) => b.year - a.year);
    }

    // 4. Update project.monthly with exact monthly baseline targets (Jul to Jun)
    const monthNames = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
    const currentMonthly = project.monthly || [];
    const updatedMonthly = monthNames.map((name, idx) => {
      const existing = currentMonthly[idx] || { month: name };
      return {
        ...existing,
        month: existing.month || name,
        revisedPlan: draft.contractorMonths[idx] !== undefined ? Number(draft.contractorMonths[idx]) : (typeof existing.revisedPlan === 'number' ? existing.revisedPlan : 0),
        originalPlan: draft.eraMonths[idx] !== undefined ? Number(draft.eraMonths[idx]) : (typeof existing.originalPlan === 'number' ? existing.originalPlan : 0)
      };
    });

    const updatedProject: Project = {
      ...project,
      progressPlan: updatedPlan,
      progressPlanLabels: updatedLabels,
      progressPlanHistory: updatedHistory,
      annual: updatedAnnual,
      monthly: updatedMonthly
    };

    if (onUpdateProject) {
      onUpdateProject(updatedProject, `EFY ${efyYearStr} Annual Baseline Plan configured (Contractor: ${draft.contractorEfy} Km, ERA: ${draft.eraEfy} Km, synced to S-Curve)`);
    }

    showEfyToast(`✅ EFY ${efyYearStr} Baseline Plan saved & synced to cumulative S-Curve for "${project.name}" (Contractor: ${draft.contractorEfy} Km, ERA: ${draft.eraEfy} Km)`);
  };

  const handleDeleteSingleEfyPlan = (project: Project) => {
    const efyYearStr = selectedPlanningEfy;
    const numericYear = parseInt(efyYearStr, 10);
    const isActiveEfy = (project.progressPlanLabels?.efyLabel || '').trim() === efyYearStr.trim();

    // 1. Reset local draft in memory with explicit zeroed values and isDeleted flag
    setEfyDraftMapByYear(prevAll => {
      const currentYearDrafts = { ...(prevAll[selectedPlanningEfy] || {}) };
      currentYearDrafts[project.id] = {
        contractorEfy: 0,
        eraEfy: 0,
        contractorMonths: Array(12).fill(0),
        eraMonths: Array(12).fill(0),
        isDeleted: true
      };
      return {
        ...prevAll,
        [selectedPlanningEfy]: currentYearDrafts
      };
    });

    // 2. Filter out from progressPlanHistory
    const existingHistory = project.progressPlanHistory || [];
    const updatedHistory = existingHistory.filter(
      h => h.id !== `efy_${efyYearStr}_plan_${project.id}` &&
           (h.efyLabel || '').trim() !== efyYearStr.trim() &&
           h.monthLabel !== `EFY ${efyYearStr} Baseline Plan`
    );

    // 3. Filter out from project.annual
    const updatedAnnual = (project.annual || []).filter(a => a.year !== numericYear);

    // 4. If this was the active EFY, reset active EFY plan targets
    const updatedPlan: ProgressPlan = {
      contractor: {
        ...(project.progressPlan?.contractor || { month: 0, quarter: 0, efy: 0, todate: 0 }),
        efy: isActiveEfy ? 0 : (project.progressPlan?.contractor?.efy || 0)
      },
      era: {
        ...(project.progressPlan?.era || { month: 0, quarter: 0, efy: 0, todate: 0 }),
        efy: isActiveEfy ? 0 : (project.progressPlan?.era?.efy || 0)
      },
      actual: project.progressPlan?.actual || { month: 0, quarter: 0, efy: 0, todate: 0 }
    };

    const updatedProject: Project = {
      ...project,
      progressPlan: isActiveEfy ? updatedPlan : project.progressPlan,
      progressPlanHistory: updatedHistory,
      annual: updatedAnnual
    };

    if (onUpdateProject) {
      onUpdateProject(updatedProject, `Deleted EFY ${efyYearStr} Baseline Plan for "${project.name}"`);
    }

    setProjectPendingDeletion(null);
    showEfyToast(`🗑️ Deleted EFY ${efyYearStr} Baseline Plan for "${project.name}"`);
  };

  const handleDeleteEntireEfyYear = (efyYear: string) => {
    const numericYear = parseInt(efyYear, 10);

    // Remove from draft state
    setEfyDraftMapByYear(prevAll => {
      const next = { ...prevAll };
      delete next[efyYear];
      return next;
    });

    // Remove from available list if custom
    setAvailableEfyYears(prev => {
      const filtered = prev.filter(y => y !== efyYear);
      return filtered.length > 0 ? filtered : ['2018', '2017'];
    });

    if (selectedPlanningEfy === efyYear) {
      setSelectedPlanningEfy('2018');
    }

    let affectedCount = 0;
    processedProjects.forEach(p => {
      const isActiveEfy = (p.progressPlanLabels?.efyLabel || '').trim() === efyYear.trim();
      const updatedHistory = (p.progressPlanHistory || []).filter(
        h => h.id !== `efy_${efyYear}_plan_${p.id}` &&
             (h.efyLabel || '').trim() !== efyYear.trim() &&
             h.monthLabel !== `EFY ${efyYear} Baseline Plan`
      );
      const updatedAnnual = (p.annual || []).filter(a => a.year !== numericYear);

      const updatedPlan: ProgressPlan = {
        contractor: {
          ...(p.progressPlan?.contractor || { month: 0, quarter: 0, efy: 0, todate: 0 }),
          efy: isActiveEfy ? 0 : (p.progressPlan?.contractor?.efy || 0)
        },
        era: {
          ...(p.progressPlan?.era || { month: 0, quarter: 0, efy: 0, todate: 0 }),
          efy: isActiveEfy ? 0 : (p.progressPlan?.era?.efy || 0)
        },
        actual: p.progressPlan?.actual || { month: 0, quarter: 0, efy: 0, todate: 0 }
      };

      const updatedProject: Project = {
        ...p,
        progressPlan: isActiveEfy ? updatedPlan : p.progressPlan,
        progressPlanHistory: updatedHistory,
        annual: updatedAnnual
      };

      if (onUpdateProject) {
        onUpdateProject(updatedProject, `Cleared EFY ${efyYear} baseline plan records`);
        affectedCount++;
      }
    });

    setIsDeleteYearModalOpen(false);
    showEfyToast(`🗑️ Deleted EFY ${efyYear} baseline plans across ${affectedCount || processedProjects.length} projects`);
  };

  const handleSaveAllEfyPlans = () => {
    let savedCount = 0;
    const efyYearStr = selectedPlanningEfy;
    const numericYear = parseInt(efyYearStr, 10);

    efyTableProjects.forEach(p => {
      const draft = getEfyDraft(p, selectedPlanningEfy);
      const isActiveEfy = (p.progressPlanLabels?.efyLabel || '').trim() === efyYearStr.trim();

      const updatedPlan: ProgressPlan = {
        contractor: {
          ...(p.progressPlan?.contractor || { month: 0, quarter: 0, efy: 0, todate: 0 }),
          month: isActiveEfy ? (draft.contractorMonths[1] || draft.contractorMonths[0] || (p.progressPlan?.contractor?.month || 0)) : (p.progressPlan?.contractor?.month || 0),
          quarter: isActiveEfy ? (draft.q1Contractor !== undefined ? Number(draft.q1Contractor) : (p.progressPlan?.contractor?.quarter || 0)) : (p.progressPlan?.contractor?.quarter || 0),
          efy: isActiveEfy ? Number(draft.contractorEfy || 0) : (p.progressPlan?.contractor?.efy || 0),
        },
        era: {
          ...(p.progressPlan?.era || { month: 0, quarter: 0, efy: 0, todate: 0 }),
          month: isActiveEfy ? (draft.eraMonths[1] || draft.eraMonths[0] || (p.progressPlan?.era?.month || 0)) : (p.progressPlan?.era?.month || 0),
          quarter: isActiveEfy ? (draft.q1Era !== undefined ? Number(draft.q1Era) : (p.progressPlan?.era?.quarter || 0)) : (p.progressPlan?.era?.quarter || 0),
          efy: isActiveEfy ? Number(draft.eraEfy || 0) : (p.progressPlan?.era?.efy || 0),
        },
        actual: p.progressPlan?.actual || { month: 0, quarter: 0, efy: 0, todate: 0 }
      };

      const updatedLabels = {
        ...(p.progressPlanLabels || { monthLabel: 'Aug 2026', quarterLabel: 'Q1 (Jul-Sep 2026)', efyLabel: '2018' }),
        efyLabel: isActiveEfy ? efyYearStr : (p.progressPlanLabels?.efyLabel || '2018')
      };

      let updatedHistory = p.progressPlanHistory || [];
      if (recordEfyOnArchive) {
        const cSums = calculateQuarterlyAndEfyFromMonths(draft.contractorMonths || []);
        const eSums = calculateQuarterlyAndEfyFromMonths(draft.eraMonths || []);

        const historyItem: ProgressPlanHistoryItem = {
          id: `efy_${efyYearStr}_plan_${p.id}`,
          monthLabel: `EFY ${efyYearStr} Baseline Plan`,
          quarterLabel: `Q1-Q4 (EFY ${efyYearStr})`,
          efyLabel: efyYearStr,
          contractorMonth: draft.contractorMonths[0] || 0,
          contractorQuarter: cSums.q1 || 0,
          contractorEfy: cSums.efy || draft.contractorEfy || 0,
          eraMonth: draft.eraMonths[0] || 0,
          eraQuarter: eSums.q1 || 0,
          eraEfy: eSums.efy || draft.eraEfy || 0,
          contractorMonths: [...(draft.contractorMonths || [])],
          eraMonths: [...(draft.eraMonths || [])],
          actualMonth: 0,
          actualQuarter: 0,
          actualEfy: 0,
          actualTodate: 0,
          contractorTodate: 0,
          eraTodate: 0,
          physicalProgress: 0
        };

        const existingHistory = p.progressPlanHistory || [];
        const filteredHistory = existingHistory.filter(h => h.id !== historyItem.id && h.monthLabel !== historyItem.monthLabel);
        updatedHistory = sortProgressPlanHistoryDescending([historyItem, ...filteredHistory]);
      }

      let updatedAnnual = [...(p.annual || [])];
      if (!isNaN(numericYear)) {
        const existsIdx = updatedAnnual.findIndex(a => a.year === numericYear);
        const annualEntry = {
          year: numericYear,
          amount: draft.eraEfy || draft.contractorEfy || 0,
          km: draft.eraEfy || draft.contractorEfy || 0,
          percent: p.lengthKm > 0 ? Number(((draft.eraEfy / p.lengthKm) * 100).toFixed(2)) : 0
        };
        if (existsIdx >= 0) {
          updatedAnnual[existsIdx] = { ...updatedAnnual[existsIdx], ...annualEntry };
        } else {
          updatedAnnual.push(annualEntry);
        }
        updatedAnnual.sort((a, b) => b.year - a.year);
      }

      // 4. Update project.monthly with exact monthly baseline targets (Jul to Jun)
      const monthNames = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
      const currentMonthly = p.monthly || [];
      const updatedMonthly = monthNames.map((name, idx) => {
        const existing = currentMonthly[idx] || { month: name };
        return {
          ...existing,
          month: existing.month || name,
          revisedPlan: draft.contractorMonths[idx] !== undefined ? Number(draft.contractorMonths[idx]) : (typeof existing.revisedPlan === 'number' ? existing.revisedPlan : 0),
          originalPlan: draft.eraMonths[idx] !== undefined ? Number(draft.eraMonths[idx]) : (typeof existing.originalPlan === 'number' ? existing.originalPlan : 0)
        };
      });

      const updatedProject: Project = {
        ...p,
        progressPlan: isActiveEfy ? updatedPlan : p.progressPlan,
        progressPlanLabels: isActiveEfy ? updatedLabels : p.progressPlanLabels,
        progressPlanHistory: updatedHistory,
        annual: updatedAnnual,
        monthly: updatedMonthly
      };

      if (onUpdateProject) {
        onUpdateProject(updatedProject, `EFY ${efyYearStr} Annual Baseline Plan configured across portfolio (synced to S-Curve)`);
        savedCount++;
      }
    });

    showEfyToast(`🎉 Successfully saved & synced EFY ${efyYearStr} Annual Progress Baseline Plans across ${savedCount || processedProjects.length} projects to S-Curves!`);
  };

  // Master Admin verification check
  const isMasterAdmin = Boolean(
    currentUserObj?.role === 'master_admin' ||
    currentUserObj?.role === 'admin' ||
    currentUserObj?.username === 'proj_1781786415663' ||
    (currentUserObj?.username && currentUserObj.username.toLowerCase().includes('ersido'))
  );

  // Contractor scoring weights state (Master Admin editable)
  const [contractorWeights, setContractorWeights] = useState<ContractorScoringWeights>(() => {
    try {
      const saved = localStorage.getItem('era_contractor_scoring_weights');
      if (saved) {
        return normalizeContractorScoringWeights(JSON.parse(saved));
      }
    } catch (e) {
      console.warn('Failed to parse contractor weights', e);
    }
    return normalizeContractorScoringWeights();
  });

  // Consultant scoring weights state (Master Admin editable)
  const [consultantWeights, setConsultantWeights] = useState<ConsultantScoringWeights>(() => {
    try {
      const saved = localStorage.getItem('era_consultant_scoring_weights');
      if (saved) {
        return normalizeConsultantScoringWeights(JSON.parse(saved));
      }
    } catch (e) {
      console.warn('Failed to parse consultant weights', e);
    }
    return normalizeConsultantScoringWeights(DEFAULT_CONSULTANT_SCORING_WEIGHTS);
  });

  const [isEditingWeightsModalOpen, setIsEditingWeightsModalOpen] = useState(false);
  const [tempContractorWeights, setTempContractorWeights] = useState<ContractorScoringWeights>(contractorWeights);
  const [tempConsultantWeights, setTempConsultantWeights] = useState<ConsultantScoringWeights>(consultantWeights);
  const [weightsSaveToast, setWeightsSaveToast] = useState<string | null>(null);

  // Listen to Firestore scoring weights configuration database in real-time
  useEffect(() => {
    if (isSyncSuspended()) return undefined;
    let unsub: (() => void) | null = null;
    try {
      unsub = onSnapshot(doc(db, 'config', 'scoring_weights'), (docSnap) => {
        if (docSnap && docSnap.exists()) {
          const data = docSnap.data();
          if (data && data.contractorWeights) {
            const normalized = normalizeContractorScoringWeights(data.contractorWeights);
            setContractorWeights(normalized);
            safeSetSmallItem('era_contractor_scoring_weights', JSON.stringify(normalized));
          }
          if (data && data.consultantWeights) {
            const normalizedCons = normalizeConsultantScoringWeights(data.consultantWeights);
            setConsultantWeights(normalizedCons);
            safeSetSmallItem('era_consultant_scoring_weights', JSON.stringify(normalizedCons));
          }
        }
      }, (err) => {
        handleFsError(err);
        if (isSyncSuspended() && unsub) {
          try { unsub(); } catch {}
          unsub = null;
        }
      });
      return () => {
        if (unsub) {
          try { unsub(); } catch {}
        }
      };
    } catch (e) {
      handleFsError(e);
    }
    return undefined;
  }, []);

  const isDirAdmin = currentUserObj?.role === 'directorate_admin' && !isMasterAdmin;
  const isPmoAdmin = currentUserObj?.role === 'pmo_admin' && !isMasterAdmin;
  const isCpmAdmin = currentUserObj?.role === 'cpm_admin' && !isMasterAdmin;

  // Helper check for project access based on user role and assigned projects
  const isAccessible = (p: Project) => {
    // Exception: Supervision Personnel Workload & Staff Status is visible across all projects for all users
    if (reportMode === 'supervisionStaff') {
      return true;
    }
    if (isMasterAdmin || isCpmAdmin) return true;
    if (isDirAdmin) {
      if (currentUserObj.assignedDirectorate) {
        return (p.programDirectorate || 'Southern') === currentUserObj.assignedDirectorate;
      }
      return true;
    }
    if (isPmoAdmin) {
      if (currentUserObj.assignedPmo) {
        return (p.pmo || '') === currentUserObj.assignedPmo;
      }
      return true;
    }
    if (currentUserObj?.accessibleProjects && Array.isArray(currentUserObj.accessibleProjects) && currentUserObj.accessibleProjects.length > 0) {
      return currentUserObj.accessibleProjects.includes(p.id);
    }
    const allowed = currentUserObj?.accessibleProjects || [];
    if (allowed.length > 0) {
      return allowed.includes(p.id);
    }
    return false;
  };

  // Detailed Project Compliance & Performance Audit calculator
  const getAuditMetrics = (p: Project) => {
    const isClosed = isProjectClosed(p.status);
    const isTerminated = p.status === 'Terminated and Closed' || p.status === 'Terminated';
    const totalDays = (p.origDays || 0) + (p.eotDays || 0) + (p.interimEotDays || 0);

    // 1. Time & Schedule Audit
    let timeElapsedPct = 0;
    let elapsedDays = 0;
    const start = p.startDate ? new Date(p.startDate) : null;
    const today = new Date().getFullYear() < 2026 ? new Date('2026-06-26') : new Date();
    
    if (start && !isNaN(start.getTime()) && totalDays > 0) {
      if (isClosed) {
        elapsedDays = totalDays;
        timeElapsedPct = 100;
      } else {
        const diff = today.getTime() - start.getTime();
        elapsedDays = Math.max(0, diff / (1000 * 60 * 60 * 24));
        timeElapsedPct = Math.min(100, (elapsedDays / totalDays) * 100);
      }
    } else if (isClosed) {
      timeElapsedPct = 100;
      elapsedDays = totalDays;
    }
    
    // 1. Physical Progress & Plan Comparison
    const progressVal = Number(p.physicalProgress || 0);
    const evm = calculateProjectEvm(p);
    const { BAC, AC, EV, PV, plannedPct, CPI, SPI } = evm;
    const timeOverrunPct = p.origDays > 0 ? ((p.eotDays || 0) / p.origDays) * 100 : 0;

    const monthlyList = p.monthly || [];

    // Determine Original Baseline Plan %
    // Requirement: On compliance audit group report, Contractor performance evaluation 
    // the evaluation of progress performance should be compared with original plan with accomplishments
    let origPlanPct = 0;
    if (typeof evm.originalPlannedPct === 'number' && !isNaN(evm.originalPlannedPct) && evm.originalPlannedPct > 0) {
      origPlanPct = evm.originalPlannedPct;
    }

    if (origPlanPct <= 0 && monthlyList.length > 0) {
      // Find latest reporting month where actual progress was recorded
      const reportingMonths = monthlyList.filter(m => {
        const a = typeof m.actual === 'number' ? m.actual : parseFloat(String(m.actual || ''));
        return !isNaN(a) && a > 0;
      });
      if (reportingMonths.length > 0) {
        const targetMonth = reportingMonths[reportingMonths.length - 1];
        const rawOrig = typeof targetMonth.originalPlan === 'number' ? targetMonth.originalPlan : parseFloat(String(targetMonth.originalPlan || ''));
        if (!isNaN(rawOrig) && rawOrig > 0) {
          origPlanPct = rawOrig;
        }
      }
      if (origPlanPct <= 0) {
        const maxOrig = Math.max(...monthlyList.map(m => {
          const val = typeof m.originalPlan === 'number' ? m.originalPlan : parseFloat(String(m.originalPlan || ''));
          return isNaN(val) ? 0 : val;
        }));
        if (maxOrig > 0) origPlanPct = maxOrig;
      }
    }

    if (origPlanPct <= 0) {
      const eraBaseline = Number(p.progressPlan?.era?.todate || 0);
      const ctrBaseline = Number(p.progressPlan?.contractor?.todate || 0);
      if (eraBaseline > 0) {
        origPlanPct = eraBaseline;
      } else if (ctrBaseline > 0) {
        origPlanPct = ctrBaseline;
      }
    }

    // If original contract duration has elapsed, the original plan target is 100%
    if (p.origDays && p.origDays > 0 && elapsedDays >= p.origDays) {
      origPlanPct = 100;
    } else {
      const anyOrig100 = monthlyList.some(m => {
        const v = typeof m.originalPlan === 'number' ? m.originalPlan : parseFloat(String(m.originalPlan || ''));
        return !isNaN(v) && v >= 100;
      });
      if (anyOrig100 && (p.origDays ? elapsedDays >= p.origDays : true)) {
        origPlanPct = 100;
      }
    }

    if (origPlanPct <= 0) {
      origPlanPct = (plannedPct && plannedPct > 0) ? plannedPct : (progressVal > 0 ? progressVal : 100);
    }
    origPlanPct = Math.min(100, Math.max(0, Number(origPlanPct.toFixed(1))));

    // Set plannedProgressPct to original baseline plan % for contractor evaluation
    const plannedProgressPct = origPlanPct;
    const originalPlannedPct = origPlanPct;

    const progressVariancePct = Number((progressVal - plannedProgressPct).toFixed(2));
    const progressAccomplishmentRatio = plannedProgressPct > 0 
      ? Number(((progressVal / plannedProgressPct) * 100).toFixed(1))
      : (progressVal > 0 ? 100 : 0);

    let scheduleStatus: 'Compliant' | 'Warning' | 'Critical' = 'Compliant';
    let scheduleStatusText = isClosed ? (isTerminated ? 'Terminated / Closed' : 'Completed / Handover Closed') : 'On Track';
    
    if (!isClosed) {
      if (progressAccomplishmentRatio < 75 || timeOverrunPct > 15) {
        scheduleStatus = 'Critical';
        scheduleStatusText = 'Critical Lag Behind Original Plan';
      } else if (progressAccomplishmentRatio < 90 || progressVariancePct < -5) {
        scheduleStatus = 'Warning';
        scheduleStatusText = 'Minor Slippage from Original Plan';
      } else {
        scheduleStatus = 'Compliant';
        scheduleStatusText = progressVariancePct >= 0 ? 'Ahead of Original Plan' : 'Substantial Progress';
      }
    }

    // 2. Guarantees & Bonds Audit
    // Consider any bond or guarantee that is recovered, returned or fully amortized as a valid bond
    const bondsList = (p.bonds || []).filter(b => b.status !== 'N/A');
    const totalBonds = bondsList.length;
    const expiredBondsCount = bondsList.filter(b => {
      if (b.status && (b.status.toLowerCase().includes('recovered') || b.status.toLowerCase().includes('returned') || b.status.toLowerCase().includes('amortized'))) return false;
      if (b.status === 'Expired') return true;
      if (b.expireDate) {
        try {
          const exp = new Date(b.expireDate);
          return exp < today;
        } catch {
          return false;
        }
      }
      return false;
    }).length;

    let guaranteeStatus: 'Compliant' | 'Critical' = 'Compliant';
    if (expiredBondsCount > 0) {
      guaranteeStatus = 'Critical';
    }

    // 3. Risks & Mitigations Audit
    const risksList = p.risks || [];
    const activeRisks = risksList.filter(r => r.status === 'Active');
    const criticalRisksCount = activeRisks.filter(r => (r.impact * r.probability) >= 12).length;

    // 5. Linear layers based on Engineering Quantities & Construction Conformance Plan
    const activitiesList = p.workProgram || [];
    const findActByKeywords = (keywords: string[]) => {
      return activitiesList.find(a => 
        keywords.some(k => a.name.toLowerCase().includes(k) || a.id.toLowerCase() === k)
      );
    };
    const subgradeAct = findActByKeywords(['subgrade', 'site clearance', 'earthwork', 'excavation', 'b', 'c']);
    const cappingAct = findActByKeywords(['capping', 'embankment']);
    const subbaseAct = findActByKeywords(['subbase', 'sub-base', 'e']);
    const basecourseAct = findActByKeywords(['basecourse', 'base course', 'road base', 'f']);
    const dbmAct = findActByKeywords(['dbm', 'dense bituminous macadam', 'bituminous macadam', 'binder course']);
    const asphaltAct = findActByKeywords(['asphalt', 'paving', 'bituminous', 'surfacing', 'g']);

    const getActivityPlannedPct = (act?: any) => {
      if (!act) return null;
      const startStr = act.start;
      const finishStr = act.finish;
      if (!startStr || !finishStr) return null;
      try {
        const s = new Date(startStr);
        const f = new Date(finishStr);
        if (isNaN(s.getTime()) || isNaN(f.getTime())) return null;
        if (f <= s) return 100;
        
        const totalDuration = f.getTime() - s.getTime();
        const elapsed = today.getTime() - s.getTime();
        
        if (elapsed < 0) return 0;
        if (elapsed >= totalDuration) return 100;
        return (elapsed / totalDuration) * 100;
      } catch {
        return null;
      }
    };

    const origSubgradeTotal = ((p.linear?.subgrade || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0)) +
                              ((p.linearSpur?.subgrade || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0));
    const origCappingTotal = ((p.linear?.capping || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0)) +
                             ((p.linearSpur?.capping || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0));
    const origSubbaseTotal = ((p.linear?.subbase || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0)) +
                             ((p.linearSpur?.subbase || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0));
    const origBasecourseTotal = ((p.linear?.basecourse || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0)) +
                                ((p.linearSpur?.basecourse || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0));
    const origDbmTotal = ((p.linear?.dbm || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0)) +
                         ((p.linearSpur?.dbm || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0));
    const origAsphaltTotal = ((p.linear?.asphalt || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0)) +
                             ((p.linearSpur?.asphalt || []).reduce((sum: number, r: any) => sum + (r.exec || 0), 0));

    const fallbackSubgradePct = p.lengthKm > 0 ? Math.min(100, (origSubgradeTotal / p.lengthKm) * 100) : 0;
    const fallbackCappingPct = p.lengthKm > 0 ? Math.min(100, (origCappingTotal / p.lengthKm) * 100) : 0;
    const fallbackSubbasePct = p.lengthKm > 0 ? Math.min(100, (origSubbaseTotal / p.lengthKm) * 100) : 0;
    const fallbackBasecoursePct = p.lengthKm > 0 ? Math.min(100, (origBasecourseTotal / p.lengthKm) * 100) : 0;
    const fallbackDbmPct = p.lengthKm > 0 ? Math.min(100, (origDbmTotal / p.lengthKm) * 100) : 0;
    const fallbackAsphaltPct = p.lengthKm > 0 ? Math.min(100, (origAsphaltTotal / p.lengthKm) * 100) : 0;

    const subgradePlanRaw = getActivityPlannedPct(subgradeAct) ?? Math.min(100, plannedPct * 1.25);
    const cappingPlanRaw = getActivityPlannedPct(cappingAct) ?? Math.min(100, plannedPct * 1.12);
    const subbasePlanRaw = getActivityPlannedPct(subbaseAct) ?? plannedPct;
    const basecoursePlanRaw = getActivityPlannedPct(basecourseAct) ?? Math.max(0, plannedPct - 10);
    const dbmPlanRaw = getActivityPlannedPct(dbmAct) ?? Math.max(0, plannedPct - 16);
    const asphaltPlanRaw = getActivityPlannedPct(asphaltAct) ?? Math.max(0, plannedPct - 22);

    const getQtyLayerProgress = (keywords: string[], fallbackPct: number, fallbackPlan: number) => {
      const qList = p.quantities || [];
      const item = qList.find(q => keywords.some(k => q.name.toLowerCase().includes(k.toLowerCase())));
      if (item && item.design > 0) {
        return {
          pct: Math.min(100, (item.exec / item.design) * 100),
          plan: Math.min(100, (item.plan / item.design) * 100)
        };
      }
      return { pct: fallbackPct, plan: fallbackPlan };
    };

    const subgradeData = getQtyLayerProgress(['common excavation', 'site clearing', 'subgrade', 'earthwork'], fallbackSubgradePct, subgradePlanRaw);
    const cappingData = getQtyLayerProgress(['capping'], fallbackCappingPct, cappingPlanRaw);
    const subbaseData = getQtyLayerProgress(['sub base', 'subbase'], fallbackSubbasePct, subbasePlanRaw);
    const basecourseData = getQtyLayerProgress(['base course', 'basecourse'], fallbackBasecoursePct, basecoursePlanRaw);
    const dbmData = getQtyLayerProgress(['dbm', 'dense bituminous macadam', 'bituminous macadam'], fallbackDbmPct, dbmPlanRaw);
    const asphaltData = getQtyLayerProgress(['asphalt concrete', 'asphalt'], fallbackAsphaltPct, asphaltPlanRaw);

    const subgradePct = subgradeData.pct;
    const subgradePlan = subgradeData.plan;
    const cappingPct = cappingData.pct;
    const cappingPlan = cappingData.plan;
    const subbasePct = subbaseData.pct;
    const subbasePlan = subbaseData.plan;
    const basecoursePct = basecourseData.pct;
    const basecoursePlan = basecourseData.plan;
    const dbmPct = dbmData.pct;
    const dbmPlan = dbmData.plan;
    const asphaltPct = asphaltData.pct;
    const asphaltPlan = asphaltData.plan;

    // 6. Comprehensive Weightage-Based Score Calculation (6-Group Contractor Audit Model)
    const normalizedWeights = normalizeContractorScoringWeights(contractorWeights);
    const wFidic = Number(normalizedWeights.costTimeCompliance ?? 20);
    const wPm = Number(normalizedWeights.scheduleProgress ?? 20);
    const wEvm = Number(normalizedWeights.evmPerformance ?? 15);
    const wKpi = Number(normalizedWeights.kpisGovernance ?? 15);
    const wLinear = Number(normalizedWeights.scheduleProgress ?? 20);
    const wRfi = Number(normalizedWeights.qaQc ?? 15);
    const wResourceMobilization = Number(normalizedWeights.resourceRisk ?? 15);

    // Dimension 1: FIDIC Contract Compliance (Bonds, Securities & Risk Register Obligations)
    const validBondsCount = totalBonds > 0 ? Math.max(0, totalBonds - expiredBondsCount) : 0;
    const bondRatio = totalBonds > 0 ? validBondsCount / totalBonds : 1.0;
    const riskControlRatio = Math.max(0, 1 - (criticalRisksCount * 0.1));
    const fidicScorePct = Math.min(100, Math.max(0, Math.round((bondRatio * 70) + (riskControlRatio * 30))));
    const fidicEarned = Number(((fidicScorePct / 100) * wFidic).toFixed(2));
    const fidicRating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = expiredBondsCount > 0 ? 'Critical Breach' : (criticalRisksCount > 1 ? 'Minor Deficiency' : 'Compliant');
    const fidicPlanTarget = totalBonds > 0 ? `${totalBonds}/${totalBonds} (100%) Valid Securities, 0 Expired` : '100% Securities Maintained';
    const fidicAccomplishment = totalBonds > 0 ? `${validBondsCount}/${totalBonds} Valid (${expiredBondsCount} Expired), ${criticalRisksCount} Critical Risks` : 'Guarantees Maintained';
    const fidicVariance = expiredBondsCount > 0 ? `-${expiredBondsCount} Expired Bonds` : (criticalRisksCount > 0 ? `-${criticalRisksCount} Critical Risks` : '0 Breaches (Fully Compliant)');
    const fidicAccomplishmentRatio = fidicScorePct;
    const fidicDetails = `Plan: 100% valid guarantees maintained (0 expired), 0 critical risks | Accomplished: ${totalBonds > 0 ? `${validBondsCount}/${totalBonds}` : 'All'} valid securities (${expiredBondsCount > 0 ? `⚠️ ${expiredBondsCount} expired bonds` : '100% active securities'}), ${criticalRisksCount > 0 ? `${criticalRisksCount} critical risks recorded` : 'zero critical risks'}.`;
    const fidicScore = fidicEarned;

    // Dimension 2: Project Management & Progress Performance (Original Plan vs Accomplishment)
    const pmAccomplishmentRatio = plannedProgressPct > 0 
      ? Number(((progressVal / plannedProgressPct) * 100).toFixed(1)) 
      : (progressVal > 0 ? 100 : 0);
    
    // Evaluate contractor strictly by comparing physical accomplishment with original baseline plan
    let pmScorePct = 100;
    if (progressVal >= plannedProgressPct) {
      pmScorePct = 100;
    } else {
      pmScorePct = Math.min(100, Math.max(0, Math.round(pmAccomplishmentRatio)));
      if (timeOverrunPct > 10) {
        pmScorePct = Math.max(0, pmScorePct - Math.round((timeOverrunPct - 10) * 0.5));
      }
    }
    const pmEarned = Number(((pmScorePct / 100) * wPm).toFixed(2));
    const pmRating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 
      progressVariancePct >= 0 ? 'Compliant' : 
      (progressVariancePct >= -5 ? 'Minor Deficiency' : 'Critical Breach');
    const pmPlanTarget = `${plannedProgressPct.toFixed(1)}% Original Plan`;
    const pmAccomplishment = `${progressVal.toFixed(1)}% Actual Accomplished`;
    const pmVariance = `${progressVariancePct >= 0 ? '+' : ''}${progressVariancePct}% (${progressVariancePct >= 0 ? 'Ahead of Orig. Plan' : 'Behind Orig. Plan'})`;
    const pmDetails = `Original Plan vs. Accomplishment: Original Baseline Plan ${plannedProgressPct.toFixed(1)}% vs Actual Accomplished ${progressVal.toFixed(1)}% (${progressVariancePct >= 0 ? '+' : ''}${progressVariancePct}% variance, ${pmAccomplishmentRatio}% accomplishment of original plan). Time elapsed: ${timeElapsedPct.toFixed(1)}%, EOT overrun: ${timeOverrunPct.toFixed(1)}%.`;
    const pmScore = pmEarned;

    // Dimension 3: EVM Metrics (Earned Value Performance: PV vs EV)
    const spiScorePct = SPI >= 1.0 ? 100 : Math.max(0, Math.round(SPI * 100));
    const cpiScorePct = CPI >= 1.0 ? 100 : Math.max(0, Math.round(CPI * 100));
    const evmScorePct = Math.round((cpiScorePct + spiScorePct) / 2);
    const evmEarned = Number(((evmScorePct / 100) * wEvm).toFixed(2));
    const evmRating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = (CPI < 0.85 || SPI < 0.85) ? 'Critical Breach' : ((CPI < 0.95 || SPI < 0.95) ? 'Minor Deficiency' : 'Compliant');
    const evmPlanTarget = `PV: ${formatAccounting(PV, 'Br.')} M (Planned Value)`;
    const evmAccomplishment = `EV: ${formatAccounting(EV, 'Br.')} M (Earned Value Accomplished)`;
    const svValue = EV - PV;
    const evmVariance = `SV: ${svValue >= 0 ? '+' : ''}${formatAccounting(svValue, 'Br.')} M (${SPI.toFixed(3)} SPI)`;
    const evmAccomplishmentRatio = Math.round(SPI * 100);
    const evmDetails = `Plan (PV): ${formatAccounting(PV, 'Br.')} M scheduled value | Accomplished (EV): ${formatAccounting(EV, 'Br.')} M earned value (SPI: ${SPI.toFixed(3)} [${Math.round(SPI * 100)}% plan accomplishment], CPI: ${CPI.toFixed(3)} [${CPI >= 1.0 ? 'Cost Effective' : 'Cost Overrun'}]). Actual Cost (AC): ${formatAccounting(AC, 'Br.')} M. SV: ${svValue >= 0 ? '+' : ''}${formatAccounting(svValue, 'Br.')} M.`;
    const evmScore = evmEarned;
    const cpiScore = Number(((cpiScorePct / 100) * (wEvm / 2)).toFixed(2));
    const spiScore = Number(((spiScorePct / 100) * (wEvm / 2)).toFixed(2));

    // Dimension 4: Key Performance Indicators & Quality Milestones
    const kpiScores = getProjectKpiScores(p);
    let kpiScorePct = 85;
    let validKpiGoalsCount = 0;
    if (kpiScores && kpiScores.length > 0) {
      const validScores = kpiScores.filter(k => k.score >= 0);
      validKpiGoalsCount = validScores.length;
      if (validScores.length > 0) {
        kpiScorePct = Math.round(validScores.reduce((sum, k) => sum + k.score, 0) / validScores.length);
      }
    }
    if (expiredBondsCount > 0 || criticalRisksCount > 0) {
      kpiScorePct = Math.max(0, Math.round(kpiScorePct - (expiredBondsCount * 10 + criticalRisksCount * 5)));
    }
    const kpiEarned = Number(((kpiScorePct / 100) * wKpi).toFixed(2));
    const kpiRating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = kpiScorePct >= 80 ? 'Compliant' : (kpiScorePct >= 60 ? 'Minor Deficiency' : 'Critical Breach');
    const kpiPlanTarget = `100% Target Milestone Quality Rating`;
    const kpiAccomplishment = `${kpiScorePct}% Quality Milestone Score`;
    const kpiVariance = `${(kpiScorePct - 100).toFixed(1)}% Variance`;
    const kpiAccomplishmentRatio = kpiScorePct;
    const kpiDetails = `Plan: 100% ERA KPI milestone delivery | Accomplished: ${kpiScorePct}% across ${validKpiGoalsCount}/${kpiScores?.length || 0} ERA KPI Goals${expiredBondsCount > 0 || criticalRisksCount > 0 ? ` (adjusted for ${expiredBondsCount} expired bonds & ${criticalRisksCount} critical risks)` : ''}.`;
    const kpiScore = kpiEarned;

    // Dimension 5: Specific Pavement Layers Progress vs. Baseline Plan
    // Overall plan during contractor evaluation is strictly the sum of Main road and spur road
    const spurTargetKm = p.spurRoadLengthKm ?? (p.id === 'proj_default' ? 8.8 : 0);
    const mainTargetKm = Math.max(0, (p.lengthKm || 65) - spurTargetKm);

    const mainPlanSubgrade = p.linearPlan?.subgrade?.plannedKm ?? Number((mainTargetKm * (subgradePlan / 100)).toFixed(1));
    const spurPlanSubgrade = p.linearPlanSpur?.subgrade?.plannedKm ?? Number((spurTargetKm * (subgradePlan / 100)).toFixed(1));
    const planSubgradeKm = Number((mainPlanSubgrade + spurPlanSubgrade).toFixed(1));

    const mainPlanCapping = p.linearPlan?.capping?.plannedKm ?? Number((mainTargetKm * (cappingPlan / 100)).toFixed(1));
    const spurPlanCapping = p.linearPlanSpur?.capping?.plannedKm ?? Number((spurTargetKm * (cappingPlan / 100)).toFixed(1));
    const planCappingKm = Number((mainPlanCapping + spurPlanCapping).toFixed(1));

    const mainPlanSubbase = p.linearPlan?.subbase?.plannedKm ?? Number((mainTargetKm * (subbasePlan / 100)).toFixed(1));
    const spurPlanSubbase = p.linearPlanSpur?.subbase?.plannedKm ?? Number((spurTargetKm * (subbasePlan / 100)).toFixed(1));
    const planSubbaseKm = Number((mainPlanSubbase + spurPlanSubbase).toFixed(1));

    const mainPlanBasecourse = p.linearPlan?.basecourse?.plannedKm ?? Number((mainTargetKm * (basecoursePlan / 100)).toFixed(1));
    const spurPlanBasecourse = p.linearPlanSpur?.basecourse?.plannedKm ?? Number((spurTargetKm * (basecoursePlan / 100)).toFixed(1));
    const planBasecourseKm = Number((mainPlanBasecourse + spurPlanBasecourse).toFixed(1));

    const mainPlanDbm = p.linearPlan?.dbm?.plannedKm ?? Number((mainTargetKm * (dbmPlan / 100)).toFixed(1));
    const spurPlanDbm = p.linearPlanSpur?.dbm?.plannedKm ?? Number((spurTargetKm * (dbmPlan / 100)).toFixed(1));
    const planDbmKm = Number((mainPlanDbm + spurPlanDbm).toFixed(1));

    const mainPlanAsphalt = p.linearPlan?.asphalt?.plannedKm ?? Number((mainTargetKm * (asphaltPlan / 100)).toFixed(1));
    const spurPlanAsphalt = p.linearPlanSpur?.asphalt?.plannedKm ?? Number((spurTargetKm * (asphaltPlan / 100)).toFixed(1));
    const planAsphaltKm = Number((mainPlanAsphalt + spurPlanAsphalt).toFixed(1));

    const sgRatio = planSubgradeKm > 0 ? Number(((origSubgradeTotal / planSubgradeKm) * 100).toFixed(1)) : subgradePct;
    const capRatio = planCappingKm > 0 ? Number(((origCappingTotal / planCappingKm) * 100).toFixed(1)) : cappingPct;
    const sbRatio = planSubbaseKm > 0 ? Number(((origSubbaseTotal / planSubbaseKm) * 100).toFixed(1)) : subbasePct;
    const bcRatio = planBasecourseKm > 0 ? Number(((origBasecourseTotal / planBasecourseKm) * 100).toFixed(1)) : basecoursePct;
    const dbmRatio = planDbmKm > 0 ? Number(((origDbmTotal / planDbmKm) * 100).toFixed(1)) : dbmPct;
    const acRatio = planAsphaltKm > 0 ? Number(((origAsphaltTotal / planAsphaltKm) * 100).toFixed(1)) : asphaltPct;

    const sgVar = Number((origSubgradeTotal - planSubgradeKm).toFixed(1));
    const capVar = Number((origCappingTotal - planCappingKm).toFixed(1));
    const sbVar = Number((origSubbaseTotal - planSubbaseKm).toFixed(1));
    const bcVar = Number((origBasecourseTotal - planBasecourseKm).toFixed(1));
    const dbmVar = Number((origDbmTotal - planDbmKm).toFixed(1));
    const acVar = Number((origAsphaltTotal - planAsphaltKm).toFixed(1));

    const hasCappingLayer = p.hasCappingLayer !== false;
    const hasDbmLayer = Boolean(p.hasDbmLayer);
    const layerRatiosForMean = [
      sgRatio,
      ...(hasCappingLayer ? [capRatio] : []),
      sbRatio,
      bcRatio,
      ...(hasDbmLayer ? [dbmRatio] : []),
      acRatio
    ];
    const specificLayersRatio = Number((layerRatiosForMean.reduce((a, b) => a + b, 0) / layerRatiosForMean.length).toFixed(1));
    const linearScorePct = Math.min(100, Math.max(0, Math.round(specificLayersRatio)));
    const linearEarned = Number(((linearScorePct / 100) * wLinear).toFixed(2));
    const linearRating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = linearScorePct >= 80 ? 'Compliant' : (linearScorePct >= 65 ? 'Minor Deficiency' : 'Critical Breach');
    
    const linearPlanTarget = `Subgrade: ${planSubgradeKm.toFixed(2)} km${hasCappingLayer ? `, Capping: ${planCappingKm.toFixed(2)} km` : ''}, Subbase: ${planSubbaseKm.toFixed(2)} km, Base: ${planBasecourseKm.toFixed(2)} km${hasDbmLayer ? `, DBM: ${planDbmKm.toFixed(2)} km` : ''}, Asphalt: ${planAsphaltKm.toFixed(2)} km (Main + Spur)`;
    const linearAccomplishment = `Subgrade: ${origSubgradeTotal.toFixed(2)} km${hasCappingLayer ? `, Capping: ${origCappingTotal.toFixed(2)} km` : ''}, Subbase: ${origSubbaseTotal.toFixed(2)} km, Base: ${origBasecourseTotal.toFixed(2)} km${hasDbmLayer ? `, DBM: ${origDbmTotal.toFixed(2)} km` : ''}, Asphalt: ${origAsphaltTotal.toFixed(2)} km`;
    const linearVariance = `SG: ${sgVar >= 0 ? '+' : ''}${sgVar.toFixed(1)} km${hasCappingLayer ? `, Cap: ${capVar >= 0 ? '+' : ''}${capVar.toFixed(1)} km` : ''}, SB: ${sbVar >= 0 ? '+' : ''}${sbVar.toFixed(1)} km, BC: ${bcVar >= 0 ? '+' : ''}${bcVar.toFixed(1)} km${hasDbmLayer ? `, DBM: ${dbmVar >= 0 ? '+' : ''}${dbmVar.toFixed(1)} km` : ''}, AC: ${acVar >= 0 ? '+' : ''}${acVar.toFixed(1)} km`;
    const linearAccomplishmentRatio = Math.round(specificLayersRatio);
    const linearDetails = `Specific Pavement Layers Evaluation: Overall Baseline Plan is the sum of Main road and spur road (Subgrade: ${origSubgradeTotal.toFixed(2)}/${planSubgradeKm.toFixed(2)} km [Main: ${mainPlanSubgrade.toFixed(1)} km + Spur: ${spurPlanSubgrade.toFixed(1)} km] (${Math.round(sgRatio)}%), ${hasCappingLayer ? `Capping: ${origCappingTotal.toFixed(2)}/${planCappingKm.toFixed(2)} km [Main: ${mainPlanCapping.toFixed(1)} km + Spur: ${spurPlanCapping.toFixed(1)} km] (${Math.round(capRatio)}%), ` : 'Capping: N/A (Not in Contract Scope), '}Subbase: ${origSubbaseTotal.toFixed(2)}/${planSubbaseKm.toFixed(2)} km [Main: ${mainPlanSubbase.toFixed(1)} km + Spur: ${spurPlanSubbase.toFixed(1)} km] (${Math.round(sbRatio)}%), Basecourse: ${origBasecourseTotal.toFixed(2)}/${planBasecourseKm.toFixed(2)} km [Main: ${mainPlanBasecourse.toFixed(1)} km + Spur: ${spurPlanBasecourse.toFixed(1)} km] (${Math.round(bcRatio)}%), ${hasDbmLayer ? `DBM: ${origDbmTotal.toFixed(2)}/${planDbmKm.toFixed(2)} km [Main: ${mainPlanDbm.toFixed(1)} km + Spur: ${spurPlanDbm.toFixed(1)} km] (${Math.round(dbmRatio)}%), ` : ''}Asphalt: ${origAsphaltTotal.toFixed(2)}/${planAsphaltKm.toFixed(2)} km [Main: ${mainPlanAsphalt.toFixed(1)} km + Spur: ${spurPlanAsphalt.toFixed(1)} km] (${Math.round(acRatio)}%)). Mean Specific Layer Compliance: ${specificLayersRatio}%.`;
    const linearScore = linearEarned;

    const totalPlanKm = Number((planSubgradeKm + (hasCappingLayer ? planCappingKm : 0) + planSubbaseKm + planBasecourseKm + (hasDbmLayer ? planDbmKm : 0) + planAsphaltKm).toFixed(2));
    const totalExecKm = Number((origSubgradeTotal + (hasCappingLayer ? origCappingTotal : 0) + origSubbaseTotal + origBasecourseTotal + (hasDbmLayer ? origDbmTotal : 0) + origAsphaltTotal).toFixed(2));
    const varianceKm = Number((totalExecKm - totalPlanKm).toFixed(2));
    const linearRatio = specificLayersRatio;
    const layerPctsForAvg = [
      subgradePct,
      ...(hasCappingLayer ? [cappingPct] : []),
      subbasePct,
      basecoursePct,
      ...(hasDbmLayer ? [dbmPct] : []),
      asphaltPct
    ];
    const averageLayerPct = Math.round(layerPctsForAvg.reduce((a, b) => a + b, 0) / layerPctsForAvg.length);

    // Submittals List (shared & cleanly separated for Dimensions 6, 7, 8)
    const rawSubs = (p.supervisionConsultant?.submittalKpis && p.supervisionConsultant.submittalKpis.length > 0) 
      ? p.supervisionConsultant.submittalKpis 
      : DEFAULT_SUBMITTAL_KPIS;
    const dedupSubs = deduplicateSubmittals(rawSubs);

    // Dimension 6: Technical RFIs, Material Approvals & WIR Performance (Consolidated)
    const rfiList = dedupSubs.filter(isRfiRecord);
    const techSubs = dedupSubs.filter(s => !isRfiRecord(s));
    const materialList = techSubs.filter(s => String(s.type || '').toLowerCase().includes('material'));
    const wirList = techSubs.filter(s => {
      const t = String(s.type || '').toLowerCase();
      return t.includes('wir') || t.includes('work inspection');
    });

    const approvedRfiCount = rfiList.filter(s => isSubmittalApproved(s.status)).length;
    const approvedMatCount = materialList.filter(s => isSubmittalApproved(s.status)).length;
    const approvedWirCount = wirList.filter(s => isSubmittalApproved(s.status)).length;
    const materialScorePct = materialList.length > 0 ? Math.round((approvedMatCount / materialList.length) * 100) : 90;
    const wirScorePct = wirList.length > 0 ? Math.round((approvedWirCount / wirList.length) * 100) : 95;

    const totalSubmittalUnits = rfiList.length + materialList.length + wirList.length;
    const totalApprovedUnits = approvedRfiCount + approvedMatCount + approvedWirCount;
    const rfiScorePct = totalSubmittalUnits > 0
      ? Math.round((totalApprovedUnits / totalSubmittalUnits) * 100)
      : (rfiList.length > 0 ? Math.round((approvedRfiCount / rfiList.length) * 100) : 90);
    const rfiEarned = Number(((rfiScorePct / 100) * wRfi).toFixed(2));
    const rfiRating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = rfiScorePct >= 80 ? 'Compliant' : (rfiScorePct >= 60 ? 'Minor Deficiency' : 'Critical Breach');
    const rfiPlanTarget = `${totalSubmittalUnits}/${totalSubmittalUnits} (100%) Submittals Resolved`;
    const rfiAccomplishment = `${totalApprovedUnits}/${totalSubmittalUnits} Approved (RFIs: ${approvedRfiCount}/${rfiList.length}, Mats: ${approvedMatCount}/${materialList.length}, WIR: ${approvedWirCount}/${wirList.length})`;
    const pendingCount = totalSubmittalUnits - totalApprovedUnits;
    const rfiVariance = `${-pendingCount} Pending Submittals`;
    const rfiAccomplishmentRatio = rfiScorePct;
    const rfiDetails = `Plan: 100% (${totalSubmittalUnits}/${totalSubmittalUnits}) approved/closed across Technical RFIs (${approvedRfiCount}/${rfiList.length}), Material Approval Submittals (${approvedMatCount}/${materialList.length}), and WIR Work Inspections (${approvedWirCount}/${wirList.length}) | Accomplished: ${totalApprovedUnits}/${totalSubmittalUnits} (${rfiScorePct}% compliance rate, ${pendingCount} pending).`;
    const rfiScore = rfiEarned;

    // Dimension 9: Mobilization of Resources (Multi-month MonthlyResourceRecord avg, fallback to snapshot/personnel)
    const monthlyResRecords = [...(p.monthlyResourceRecords || [])].sort((a, b) =>
      (b.month || b.recordedDate || '').localeCompare(a.month || a.recordedDate || '')
    ).slice(0, 6);
    const hasResMob = p.resourceMobilization && p.resourceMobilization.length > 0;
    let resourceScorePct = 85;
    let totalResourcePlanUnits = 20;
    let totalResourceAvailUnits = 18;
    let resourceWindowNote = 'snapshot';
    if (monthlyResRecords.length > 0) {
      let planSum = 0;
      let availSum = 0;
      let prodPlan = 0;
      let prodAct = 0;
      monthlyResRecords.forEach(rec => {
        (rec.resourceMobilization || []).forEach(r => {
          planSum += r.revisedPlan || r.originalPlan || 0;
          availSum += r.available || 0;
        });
        (rec.materialProduction || []).forEach(m => {
          if ((m.monthlyTarget || 0) > 0) {
            prodPlan += m.monthlyTarget || 0;
            prodAct += m.thisMonth || 0;
          }
        });
      });
      totalResourcePlanUnits = Math.round(planSum / monthlyResRecords.length);
      totalResourceAvailUnits = Math.round(availSum / monthlyResRecords.length);
      const eqPct = planSum > 0 ? Math.min(100, (availSum / planSum) * 100) : 0;
      const matPct = prodPlan > 0 ? Math.min(100, (prodAct / prodPlan) * 100) : eqPct;
      resourceScorePct = planSum > 0
        ? Math.round(prodPlan > 0 ? (eqPct * 0.6 + matPct * 0.4) : eqPct)
        : 85;
      resourceWindowNote = `${monthlyResRecords.length}-mo avg`;
    } else if (hasResMob) {
      totalResourcePlanUnits = p.resourceMobilization!.reduce((s, r) => s + (r.revisedPlan || r.originalPlan || 0), 0);
      totalResourceAvailUnits = p.resourceMobilization!.reduce((s, r) => s + (r.available || 0), 0);
      resourceScorePct = totalResourcePlanUnits > 0 ? Math.min(100, Math.round((totalResourceAvailUnits / totalResourcePlanUnits) * 100)) : 85;
    } else {
      const allPersonnel = p.supervisionConsultant?.personnel || [];
      const keyPersonnelList = allPersonnel.filter(pers => pers.category === 'Key Personnel');
      totalResourcePlanUnits = keyPersonnelList.length || 15;
      totalResourceAvailUnits = keyPersonnelList.filter(pers => pers.status === 'Active').length || 13;
      resourceScorePct = totalResourcePlanUnits > 0 ? Math.round((totalResourceAvailUnits / totalResourcePlanUnits) * 100) : 85;
    }
    const resourceVarianceUnits = totalResourceAvailUnits - totalResourcePlanUnits;
    const resourceEarned = Number(((resourceScorePct / 100) * wResourceMobilization).toFixed(2));
    const resourceRating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = resourceScorePct >= 80 ? 'Compliant' : (resourceScorePct >= 60 ? 'Minor Deficiency' : 'Critical Breach');
    const resourcePlanTarget = `${totalResourcePlanUnits} Units Mobilization Plan`;
    const resourceAccomplishment = `${totalResourceAvailUnits} Units Mobilized on Site`;
    const resourceVariance = `${resourceVarianceUnits >= 0 ? '+' : ''}${resourceVarianceUnits} Units (${resourceScorePct}% of Plan)`;
    const resourceAccomplishmentRatio = resourceScorePct;
    const resourceDetails = `Plan (${resourceWindowNote}): ${totalResourcePlanUnits} plant/machinery & key staff units planned | Accomplished: ${totalResourceAvailUnits} units deployed on site (${resourceVarianceUnits >= 0 ? '+' : ''}${resourceVarianceUnits} units variance, ${resourceScorePct}% mobilization accomplishment).`;
    const resourceScore = resourceEarned;

    // Dimension 10: Custom Added Evaluation Criteria
    let customCriteriaEarned = 0;
    let customCriteriaTotalWeight = 0;
    const customDimensionItems: any[] = [];
    if (contractorWeights.customCriteria && Array.isArray(contractorWeights.customCriteria)) {
      contractorWeights.customCriteria.forEach((c: any, cIdx: number) => {
        const cWt = Number(c.weight) || 0;
        customCriteriaTotalWeight += cWt;
        customCriteriaEarned += cWt;
        customDimensionItems.push({
          key: c.id || `custom_${cIdx}`,
          label: c.label || `Custom Criterion ${cIdx + 1}`,
          desc: c.description || 'Custom Master Admin Evaluation Criterion',
          weight: cWt,
          scorePct: 100,
          earned: cWt,
          status: 'Compliant',
          details: 'Custom criteria parameters met and verified against planned deliverables.',
          planTarget: '100% Deliverable Plan',
          accomplishment: '100% Accomplished',
          variance: '0 Variance (Met)',
          accomplishmentRatio: 100
        });
      });
    }

    const specEval = evaluateContractorProjectAudit(p, undefined, 'monthly', normalizedWeights);
    const specialistAudit = specEval.specialistAudit;

    const totalWeightsSum = specialistAudit.finalScore.totalMaxWeight || 100;
    const totalEarnedPoints = specEval.totalPointsEarned;

    const complianceScore = Math.max(0, Math.min(100, Math.round(specEval.compositeScorePct)));

    const progressVsTimeScore = pmScore;
    const linearLayersScore = linearScore;
    const riskAndBondScore = fidicScore;

    // Active breaches tracking
    const breachPenalties = 0;
    const activeBreaches: string[] = [];
    
    if (CPI < 0.85) {
      activeBreaches.push("CPI < 0.85 (Cost Underperformance)");
    }
    if (SPI < 0.85) {
      activeBreaches.push("SPI < 0.85 (Schedule Slippage)");
    }
    if (expiredBondsCount > 0) {
      activeBreaches.push("Expired Performance/Mobilization Guarantees");
    }
    if (criticalRisksCount > 2) {
      activeBreaches.push("High density of unmitigated critical risks");
    }
    if (timeOverrunPct > 20) {
      activeBreaches.push("EOT Time Overrun exceeds 20%");
    }

    const ratingCode = specialistAudit.finalScore.letter;
    let ratingClass = `Grade ${ratingCode}: ${specialistAudit.finalScore.classification}`;
    let textColor = 'text-emerald-600 dark:text-emerald-400';
    let bgColor = 'bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/40';
    let hexColor = '#16a34a';

    if (complianceScore >= 90) {
      textColor = 'text-emerald-600 dark:text-emerald-400';
      bgColor = 'bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/40';
      hexColor = '#16a34a';
    } else if (complianceScore >= 75) {
      textColor = 'text-teal-600 dark:text-teal-400';
      bgColor = 'bg-teal-50 dark:bg-teal-950/20 border border-teal-100 dark:border-teal-900/40';
      hexColor = '#0d9488';
    } else if (complianceScore >= 60) {
      textColor = 'text-amber-600 dark:text-amber-400';
      bgColor = 'bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/40';
      hexColor = '#d97706';
    } else if (complianceScore >= 45) {
      textColor = 'text-orange-600 dark:text-orange-400';
      bgColor = 'bg-orange-50 dark:bg-orange-950/20 border border-orange-100 dark:border-orange-900/40';
      hexColor = '#ea580c';
    } else {
      textColor = 'text-red-600 dark:text-rose-400';
      bgColor = 'bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/40';
      hexColor = '#dc2626';
    }

    const dimensionBreakdown = specialistAudit.groups.map(g => ({
      key: g.id,
      label: `${g.groupNumber}. ${g.name}`,
      desc: g.objective,
      weight: g.maxWeight,
      scorePct: g.scorePct,
      earned: g.earnedPoints,
      status: (g.scorePct >= 75 ? 'Compliant' : g.scorePct >= 60 ? 'Minor Deficiency' : 'Critical Breach') as 'Compliant' | 'Minor Deficiency' | 'Critical Breach',
      details: g.summaryFinding,
      planTarget: `${g.maxWeight.toFixed(0)} pts (${g.maxWeight}% Weight)`,
      accomplishment: `${g.earnedPoints.toFixed(2)} pts (${g.scorePct.toFixed(1)}%)`,
      variance: `-${g.deductionPoints.toFixed(2)} pts deducted`,
      accomplishmentRatio: Math.round(g.scorePct)
    }));

    const clauses = dimensionBreakdown.map(d => ({
      id: d.key,
      title: `${d.label} (${d.weight}% Weight)`,
      weight: d.weight,
      score: d.scorePct,
      earned: d.earned,
      rating: d.status,
      details: d.details,
      planTarget: d.planTarget,
      accomplishment: d.accomplishment,
      variance: d.variance,
      accomplishmentRatio: d.accomplishmentRatio
    }));

    const officialRecommendation = specialistAudit.finalScore.standingNote;

    const contractorEvaluation = {
      role: 'Contractor',
      name: p.contractor || 'N/A',
      totalWeightedScore: complianceScore,
      totalWeightsSum,
      totalEarnedPoints,
      officialGrade: ratingCode,
      officialRatingTitle: ratingClass,
      officialRecommendation,
      dimensionBreakdown,
      clauses
    };

    return {
      timeElapsedPct,
      elapsedDays,
      totalDays,
      plannedProgressPct,
      originalPlannedPct,
      progressVal,
      progressVariancePct,
      progressAccomplishmentRatio: pmAccomplishmentRatio,
      scheduleStatus,
      scheduleStatusText,
      totalBonds,
      expiredBondsCount,
      guaranteeStatus,
      activeRisksCount: activeRisks.length,
      criticalRisksCount,
      complianceScore,
      ratingClass,
      ratingCode,
      textColor,
      bgColor,
      hexColor,
      CPI,
      SPI,
      timeOverrunPct,
      subgradePct,
      cappingPct,
      subbasePct,
      basecoursePct,
      dbmPct,
      asphaltPct,
      subgradePlan,
      cappingPlan,
      subbasePlan,
      basecoursePlan,
      dbmPlan,
      asphaltPlan,
      totalPlanKm,
      totalExecKm,
      varianceKm,
      plannedPct,
      planSubgradeKm,
      mainPlanSubgrade,
      spurPlanSubgrade,
      origSubgradeTotal,
      sgRatio,
      sgVar,
      planCappingKm,
      mainPlanCapping,
      spurPlanCapping,
      origCappingTotal,
      capRatio,
      capVar,
      planSubbaseKm,
      mainPlanSubbase,
      spurPlanSubbase,
      origSubbaseTotal,
      sbRatio,
      sbVar,
      planBasecourseKm,
      mainPlanBasecourse,
      spurPlanBasecourse,
      origBasecourseTotal,
      bcRatio,
      bcVar,
      planDbmKm,
      mainPlanDbm,
      spurPlanDbm,
      origDbmTotal,
      dbmRatio,
      dbmVar,
      planAsphaltKm,
      mainPlanAsphalt,
      spurPlanAsphalt,
      origAsphaltTotal,
      acRatio,
      acVar,
      specificLayersRatio,
      approvedRfiCount,
      totalRfiCount: rfiList.length,
      rfiScorePct,
      approvedMatCount,
      totalMatCount: materialList.length,
      materialScorePct,
      wirScorePct,
      resourceScorePct,
      kpiScorePct,
      progressVsTimeScore,
      spiScore,
      cpiScore,
      linearLayersScore,
      riskAndBondScore,
      breachPenalties,
      activeBreaches,
      averageLayerPct,
      dimensionBreakdown,
      clauses,
      officialRecommendation,
      contractorEvaluation,
      specialistAudit,
      hasCappingLayer,
      hasDbmLayer,
      contractorMonthlyComp: specialistAudit.monthlyPhysicalPlanComparison,
      totalWeightsSum,
      totalEarnedPoints
    };
  };

  const getProjectKpiScores = (p: Project) => {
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

  // Detailed Supervision Consultant Compliance & Performance Audit calculator (supports current or historical consultant)
  const getConsultantAuditMetrics = (p: Project, selectedHistId?: string) => {
    const isDB = p.contractType === 'DB';
    const isClosed = isProjectClosed(p.status);
    const mainSc = p.supervisionConsultant;
    const previousConsultants = mainSc?.previousConsultants || [];
    
    // Check if a historical consultant is specifically requested
    const selectedHist = selectedHistId 
      ? previousConsultants.find(h => h.id === selectedHistId)
      : null;
    const isHistorical = !!selectedHist;
    
    const sc = selectedHist || mainSc;
    const consultantFirm = sc?.firmName || p.consultant || 'N/A';
    const residentEngineer = sc?.residentEngineerName || (sc?.personnel?.find(x => x.position.toLowerCase().includes('resident'))?.name) || 'Field Assigned';
    const rePhone = sc?.residentEngineerPhone || 'N/A';
    const reEmail = sc?.residentEngineerEmail || 'N/A';
    const associationType = sc?.associationType || (p.consultant && (p.consultant.toLowerCase().includes('jv') || p.consultant.toLowerCase().includes('joint venture') || p.consultant.toLowerCase().includes('association')) ? 'Joint Venture (JV)' : 'Sole Consultant');
    const jvPartners = sc?.jvPartners || '';
    const isSole = associationType === 'Sole Consultant' || (!jvPartners && !consultantFirm.toLowerCase().includes('jv') && !consultantFirm.toLowerCase().includes('joint venture') && !consultantFirm.toLowerCase().includes('in association'));
    const isJv = !isSole;
    const commencementDate = sc?.commencementDate || '';
    const handoverDate = isHistorical ? (selectedHist?.handoverDate || 'Archived') : undefined;
    const transitionReason = isHistorical ? (selectedHist?.reasonForTransition || selectedHist?.transitionReason || 'Service tenure concluded') : undefined;

    const personnel = sc?.personnel || [];
    const totalStaff = personnel.length;
    const activeStaff = isHistorical ? totalStaff : personnel.filter(x => x.status === 'Active').length;
    const keyStaff = personnel.filter(x => x.category === 'Key Personnel' || x.position.toLowerCase().includes('engineer') || x.position.toLowerCase().includes('specialist'));
    const keyStaffCount = keyStaff.length || (totalStaff > 0 ? totalStaff : 1);
    const activeKeyStaffCount = isHistorical ? keyStaffCount : (keyStaff.filter(x => x.status === 'Active').length || (activeStaff > 0 ? activeStaff : (totalStaff > 0 ? 1 : 0)));
    
    const allocatedMM = personnel.reduce((sum, item) => sum + (item.manMonthsAllocated || 0), 0);
    const expendedMM = personnel.reduce((sum, item) => sum + (item.manMonthsInput || 0), 0);

    // 1. Staffing & Key Personnel Mobilization
    const workloadPct = allocatedMM > 0 ? Math.min(100, Math.round((expendedMM / allocatedMM) * 100)) : (totalStaff > 0 ? 75 : 0);

    const mobilizationRatePct = totalStaff > 0 
      ? Math.round((activeStaff / totalStaff) * 100)
      : (p.consultant ? 85 : 50);

    let staffingStatus: 'Fully Mobilized' | 'Key Roles Active' | 'Staffing Gaps' | 'Demobilized' | 'No Staff Assigned' = 'Key Roles Active';
    if (totalStaff === 0) {
      staffingStatus = p.consultant ? 'Key Roles Active' : 'No Staff Assigned';
    } else if (mobilizationRatePct >= 90) {
      staffingStatus = 'Fully Mobilized';
    } else if (mobilizationRatePct >= 70) {
      staffingStatus = 'Key Roles Active';
    } else if (mobilizationRatePct >= 40) {
      staffingStatus = 'Staffing Gaps';
    } else {
      staffingStatus = 'Demobilized';
    }

    // Staffing Score calculation (Max 20 pts)
    let staffingScore = 0;
    if (residentEngineer && residentEngineer !== 'N/A') staffingScore += 6;
    if (mobilizationRatePct >= 85) staffingScore += 8;
    else if (mobilizationRatePct >= 70) staffingScore += 6;
    else if (mobilizationRatePct >= 50) staffingScore += 4;
    else staffingScore += 2;

    if (workloadPct >= 20 && workloadPct <= 95) staffingScore += 6;
    else if (workloadPct > 95) staffingScore += 4; // Near budget exhaustion
    else staffingScore += 3;
    staffingScore = Math.min(20, Math.max(0, staffingScore));

    // 2. Submittal & RFI Response Turnaround SLA (Max 25 pts)
    const rawSubmittals = (sc?.submittalKpis && sc.submittalKpis.length > 0) 
      ? sc.submittalKpis 
      : (isHistorical ? [] : DEFAULT_SUBMITTAL_KPIS);
    const targetOverrides = sc?.targetOverrides || DEFAULT_SLA_TARGETS;

    const submittalsList = rawSubmittals.map(s => {
      const targetDays = targetOverrides[s.type] || s.targetDays || 7;
      const isResolved = s.actualDays !== undefined && s.actualDays !== null;
      const isOverdue = isResolved ? (s.actualDays ?? 0) > targetDays : s.status === 'Overdue';
      const isOnTime = isResolved ? (s.actualDays ?? 0) <= targetDays : (s.status === 'Approved / Closed' || s.status === 'Approved with Comments' || s.status === 'Under Review');
      return {
        ...s,
        targetDays,
        isOnTime,
        isOverdue
      };
    });

    const submittalsCount = submittalsList.length;
    const resolvedSubmittals = submittalsList.filter(s => s.actualDays !== undefined && s.actualDays !== null);
    const resolvedSubmittalsCount = resolvedSubmittals.length;
    const onTimeSubmittalsCount = resolvedSubmittals.filter(s => s.isOnTime).length;
    const overdueSubmittalsCount = submittalsList.filter(s => s.isOverdue || s.status === 'Overdue').length;

    const slaComplianceRatePct = resolvedSubmittalsCount > 0
      ? Math.round((onTimeSubmittalsCount / resolvedSubmittalsCount) * 100)
      : (isHistorical && selectedHist?.slaComplianceRatePct ? selectedHist.slaComplianceRatePct : 92);

    const avgTurnaroundDays = resolvedSubmittalsCount > 0
      ? Number((resolvedSubmittals.reduce((sum, s) => sum + (s.actualDays || 0), 0) / resolvedSubmittalsCount).toFixed(1))
      : (isHistorical && selectedHist?.evaluationSummary?.avgTurnaroundDays ? selectedHist.evaluationSummary.avgTurnaroundDays : 5.2);

    const rfiItems = resolvedSubmittals.filter(s => s.type === 'RFI');
    const avgRfiDays = rfiItems.length > 0 
      ? Number((rfiItems.reduce((sum, s) => sum + (s.actualDays || 0), 0) / rfiItems.length).toFixed(1))
      : 4.5;

    const matItems = resolvedSubmittals.filter(s => s.type === 'Material Approval');
    const avgMaterialDays = matItems.length > 0 
      ? Number((matItems.reduce((sum, s) => sum + (s.actualDays || 0), 0) / matItems.length).toFixed(1))
      : 8.2;

    const ipcReviewItems = resolvedSubmittals.filter(s => s.type === 'IPC Review');
    const avgIpcReviewDays = ipcReviewItems.length > 0
      ? Number((ipcReviewItems.reduce((sum, s) => sum + (s.actualDays || 0), 0) / ipcReviewItems.length).toFixed(1))
      : 6.0;

    const wirItems = resolvedSubmittals.filter(s => s.type === 'Work Inspection (WIR)');
    const avgWirDays = wirItems.length > 0
      ? Number((wirItems.reduce((sum, s) => sum + (s.actualDays || 0), 0) / wirItems.length).toFixed(1))
      : 1.8;

    let submittalStatus: 'Optimal' | 'Satisfactory' | 'Overdue Backlog' | 'Critical Delays' = 'Satisfactory';
    if (slaComplianceRatePct >= 90 && overdueSubmittalsCount === 0) {
      submittalStatus = 'Optimal';
    } else if (slaComplianceRatePct >= 75 && overdueSubmittalsCount <= 2) {
      submittalStatus = 'Satisfactory';
    } else if (overdueSubmittalsCount > 3 || slaComplianceRatePct < 60) {
      submittalStatus = 'Critical Delays';
    } else {
      submittalStatus = 'Overdue Backlog';
    }

    // Submittal type breakdowns for deep-dive
    const submittalTypes = ['RFI', 'Material Approval', 'IPC Review', 'Work Inspection (WIR)', 'Variation Order', 'Design Review'];
    const submittalBreakdown = submittalTypes.map(st => {
      const matched = submittalsList.filter(s => s.type === st);
      const res = matched.filter(s => s.actualDays !== undefined && s.actualDays !== null);
      const avgD = res.length > 0 ? res.reduce((sum, s) => sum + (s.actualDays || 0), 0) / res.length : (targetOverrides[st] || 7);
      const onT = res.length > 0 ? (res.filter(s => s.isOnTime).length / res.length) * 100 : 100;
      return {
        type: st,
        count: matched.length,
        avgDays: Number(avgD.toFixed(1)),
        targetDays: targetOverrides[st] || 7,
        onTimePct: Math.round(onT)
      };
    });

    // 3. IPC Certification & Payment Timeliness (Max 20 pts)
    const ipcTracker = p.ipcTracker || [];
    const commencementTime = commencementDate ? new Date(commencementDate).getTime() : null;
    const relevantIpcTracker = ipcTracker.filter(ipc => {
      if (!isHistorical && commencementTime && ipc.submissionDate) {
        const subTime = new Date(ipc.submissionDate).getTime();
        if (!isNaN(subTime) && subTime < commencementTime) {
          return false; // Submitted prior to active consultant commencement
        }
      }
      return true;
    });

    const ipcTrackedCount = relevantIpcTracker.length;
    const unpaidIpcCount = relevantIpcTracker.filter(i => (i.statusEtb || i.status) === 'Unpaid' || (i.statusUsd || i.status) === 'Unpaid').length;
    
    // Matured IPC check (>56 days)
    const today = new Date().getFullYear() < 2026 ? new Date('2026-06-26') : new Date();
    let maturedIpcCount = 0;
    if (!isClosed) {
      relevantIpcTracker.forEach(item => {
        const isEtbUnpaid = (item.statusEtb || item.status) === 'Unpaid';
        const isUsdUnpaid = (item.statusUsd || item.status) === 'Unpaid';
        if ((isEtbUnpaid || isUsdUnpaid) && item.submissionDate) {
          const subDate = new Date(item.submissionDate);
          if (!isNaN(subDate.getTime())) {
            const daysElapsed = Math.floor((today.getTime() - subDate.getTime()) / (1000 * 60 * 60 * 24));
            if (daysElapsed > 56) maturedIpcCount++;
          }
        }
      });
    }

    let ipcCertificationScore = 20;
    if (maturedIpcCount > 0) {
      ipcCertificationScore = Math.max(4, 20 - maturedIpcCount * 6);
    } else if (unpaidIpcCount > 2) {
      ipcCertificationScore = 14;
    } else if (unpaidIpcCount > 0) {
      ipcCertificationScore = 18;
    }
    const ipcScore = ipcCertificationScore;
    const ipcStatusText = maturedIpcCount > 0 
      ? `${maturedIpcCount} Matured Certification Delays (FIDIC Cl. 14.7/14.6 Breach)` 
      : unpaidIpcCount > 0 
        ? `${unpaidIpcCount} IPCs Under Verification Processing` 
        : 'All Certified IPCs Processed within Contract Window';

    // 4. Contract Administration, Claims & Determinations (Max 20 pts)
    const activeRisks = p.risks || [];
    const activeClaimsCount = activeRisks.filter(r => r.category?.toLowerCase().includes('claim') || r.category?.toLowerCase().includes('dispute') || (r.probability * r.impact >= 15)).length;
    const audit = getAuditMetrics(p);

    let contractAdminScoreVal = 20;
    if (activeClaimsCount > 3) contractAdminScoreVal -= 8;
    else if (activeClaimsCount > 1) contractAdminScoreVal -= 4;

    if (audit.scheduleStatus === 'Critical') contractAdminScoreVal -= 4;
    contractAdminScoreVal = Math.min(20, Math.max(5, contractAdminScoreVal));
    const contractAdminScore = contractAdminScoreVal;

    let eotAnalysisStatus: 'Compliant' | 'Pending Assessment' | 'Dispute / Claim Risk' = 'Compliant';
    if (activeClaimsCount > 2 || audit.scheduleStatus === 'Critical') {
      eotAnalysisStatus = 'Dispute / Claim Risk';
    } else if (activeClaimsCount > 0 || (p.eotDays || 0) > 0) {
      eotAnalysisStatus = 'Pending Assessment';
    }

    // 5. Quality Assurance & Site Inspection Hold Points (Max 15 pts)
    let qualityScoreVal = 15;
    if (avgWirDays > 3) qualityScoreVal -= 4;
    else if (avgWirDays > 2) qualityScoreVal -= 2;
    if (avgMaterialDays > 14) qualityScoreVal -= 4;
    qualityScoreVal = Math.min(15, Math.max(4, qualityScoreVal));
    const qualitySupervisionScore = qualityScoreVal;

    // Connect with 5-Dimension Performance Evaluation Matrix (105 FIDIC/ERA Criteria)
    const currentSc = isHistorical ? undefined : (sc as SupervisionConsultantInfo || undefined);
    const fiveDimEval = getProjectConsultantEvaluation(p, currentSc);

    // The Submittal Log SLA score is the evaluation score of the Submittal log & operational SLA turnaround (0-100%)
    const slaScore = fiveDimEval.slaTurnaroundScore;

    // Consultant FIDIC Clauses Evaluation
    const clauses: Array<{ id: string; title: string; score: number; rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach'; details: string }> = [
      {
        id: 'Cl_3_1',
        title: isDB ? 'FIDIC YB Cl. 3.1 / 3.2: Engineer’s Duties, Authority & Delegation' : 'FIDIC RB Cl. 3.1 / 3.2: Engineer’s Authority & Delegation',
        score: staffingScore >= 16 ? 95 : staffingScore >= 12 ? 75 : 45,
        rating: staffingScore >= 16 ? 'Compliant' : staffingScore >= 12 ? 'Minor Deficiency' : 'Critical Breach',
        details: `${residentEngineer ? `Resident Engineer (${residentEngineer}) actively delegated on site.` : 'Resident Engineer delegation missing or informal.'} Key expert mobilization rate: ${mobilizationRatePct}%.`
      },
      {
        id: 'Cl_3_7',
        title: isDB ? 'FIDIC YB Cl. 3.7: Agreement & Determinations (Claims & EOT)' : 'FIDIC RB Cl. 3.7 / 3.5: Consultations & Determinations',
        score: contractAdminScoreVal >= 16 ? 92 : contractAdminScoreVal >= 12 ? 70 : 40,
        rating: contractAdminScoreVal >= 16 ? 'Compliant' : contractAdminScoreVal >= 12 ? 'Minor Deficiency' : 'Critical Breach',
        details: `Assessment diligence on contractor claims & EOT notices. Active claim disputes: ${activeClaimsCount}. Status: ${eotAnalysisStatus}.`
      },
      {
        id: 'Cl_5_2',
        title: isDB ? 'FIDIC YB Cl. 5.1/5.2: Review of Contractor’s Documents & Design' : 'FIDIC RB Cl. 5.1: Review of Contractor Submittals & Shop Drawings',
        score: slaComplianceRatePct >= 85 ? 96 : slaComplianceRatePct >= 70 ? 75 : 50,
        rating: slaComplianceRatePct >= 85 ? 'Compliant' : slaComplianceRatePct >= 70 ? 'Minor Deficiency' : 'Critical Breach',
        details: `Submittal SLA turnaround rate: ${slaComplianceRatePct}% on-time. Avg RFI response: ${avgRfiDays} days (target: ${targetOverrides['RFI'] || 7}d). Overdue count: ${overdueSubmittalsCount}.`
      },
      {
        id: 'Cl_14_6',
        title: 'FIDIC Cl. 14.6: Interim Payment Certificate (IPC) Timeliness & Audit',
        score: ipcScore >= 18 ? 95 : ipcScore >= 12 ? 70 : 45,
        rating: ipcScore >= 18 ? 'Compliant' : ipcScore >= 12 ? 'Minor Deficiency' : 'Critical Breach',
        details: `IPC certification score: ${ipcScore}/20 pts. Matured claims (>56d): ${maturedIpcCount}. Verification status: ${ipcStatusText}.`
      },
      {
        id: 'Cl_7_3',
        title: 'FIDIC Cl. 7.3 / 7.4: Quality Assurance, Testing & Inspection Hold Points',
        score: qualityScoreVal >= 13 ? 94 : qualityScoreVal >= 10 ? 75 : 50,
        rating: qualityScoreVal >= 13 ? 'Compliant' : qualityScoreVal >= 10 ? 'Minor Deficiency' : 'Critical Breach',
        details: `Works Inspection Requests (WIR) turnaround: ${avgWirDays} days (target: 2d). Material approval turnaround: ${avgMaterialDays} days.`
      }
    ];

    // Explicit Overrun, Elapsed Time & FIDIC Compliance Parameters (aligned with Contractor model)
    const nwCons = normalizeConsultantScoringWeights(consultantWeights);
    const consEvm = calculateProjectEvm(p);
    const consOrigAmtEtb = Number(p.origAmount || 0) * 1_000_000;
    const consRevAmtEtb = Number(p.revisedContractAmountEtb || 0) > 0
      ? Number(p.revisedContractAmountEtb)
      : (consOrigAmtEtb > 0 ? consOrigAmtEtb : consEvm.BAC);
    const consActualPa = (p.ipcTracker || []).reduce(
      (sum, ipc) => sum + (Number((ipc as any).priceAdjustmentEtb || (ipc as any).priceAdjustment) || 0),
      0
    );
    const consNetBaseAc = Math.max(0, (consEvm.AC || 0) - consActualPa);
    const consCostOverrunVsEvPct = consEvm.EV > 0 && consNetBaseAc > consEvm.EV
      ? ((consNetBaseAc - consEvm.EV) / consEvm.EV) * 100
      : 0;
    const consCostExcessRevPct = consRevAmtEtb > 0 && consNetBaseAc > consRevAmtEtb
      ? ((consNetBaseAc - consRevAmtEtb) / consRevAmtEtb) * 100
      : 0;
    const costOverrunPct = Number(Math.max(0, consCostOverrunVsEvPct, consCostExcessRevPct).toFixed(2));
    const costOverrunScorePct = Number(computeCostOverrunScorePct(costOverrunPct).toFixed(1));

    const consElapsedDays = audit.elapsedDays || 0;
    const consTotalDays = audit.totalDays || 0;
    const consOrigDays = p.origDays || consTotalDays || 0;
    const elapsedTimePct = Number((audit.timeElapsedPct || 0).toFixed(1));
    const consProgressVal = audit.progressVal || 0;
    const consElapsedPastRevPct = consTotalDays > 0 && consElapsedDays > consTotalDays
      ? ((consElapsedDays - consTotalDays) / (consOrigDays || consTotalDays)) * 100
      : 0;
    const consExpectedPlanPct = consEvm.revisedPlannedPct || consEvm.originalPlannedPct || audit.plannedProgressPct || 0;
    const consPlanLagPct = consProgressVal >= 99.5
      ? 0
      : Math.max(0, consExpectedPlanPct - consProgressVal);
    const timeOverrunPct = Number(Math.max(consElapsedPastRevPct, consPlanLagPct).toFixed(2));
    const timeOverrunScorePct = Number(computeTimeOverrunScorePct(timeOverrunPct).toFixed(1));

    const elapsedPaceRatioPct = Number(
      computeProgressVsElapsedScorePct(consProgressVal, elapsedTimePct).toFixed(1)
    );

    const clausesAvgPct = clauses.length > 0
      ? clauses.reduce((sum, c) => sum + c.score, 0) / clauses.length
      : 100;
    const fidicComplianceScore = Number(
      Math.min(100, Math.max(0, (fiveDimEval.fiveDimScore * 0.60) + (clausesAvgPct * 0.40))).toFixed(1)
    );

    const slaScorePct = Math.min(100, Math.max(0, slaScore));
    const staffScorePct = Math.min(100, Math.max(0, (staffingScore / 20) * 100));
    const ipcScorePct = Math.min(100, Math.max(0, (ipcScore / 20) * 100));
    const claimsScorePct = Math.min(100, Math.max(0, (contractAdminScore / 20) * 100));
    const qualityScorePct = Math.min(100, Math.max(0, (qualitySupervisionScore / 15) * 100));

    const consCustomItems = (nwCons.customCriteria || []).filter(c => (Number(c.weight) || 0) > 0);
    const consCustomWt = consCustomItems.reduce((sum, c) => sum + (Number(c.weight) || 0), 0);
    const consTotalWt =
      nwCons.sla +
      nwCons.staff +
      nwCons.ipc +
      nwCons.claims +
      nwCons.quality +
      nwCons.costOverrun +
      nwCons.timeOverrun +
      nwCons.elapsedTime +
      nwCons.fidicCompliance +
      consCustomWt;

    const scRecord = sc as any;
    let totalWeightedScore = consTotalWt > 0
      ? Number((
          (
            (slaScorePct * nwCons.sla) +
            (staffScorePct * nwCons.staff) +
            (ipcScorePct * nwCons.ipc) +
            (claimsScorePct * nwCons.claims) +
            (qualityScorePct * nwCons.quality) +
            (costOverrunScorePct * nwCons.costOverrun) +
            (timeOverrunScorePct * nwCons.timeOverrun) +
            (elapsedPaceRatioPct * nwCons.elapsedTime) +
            (fidicComplianceScore * nwCons.fidicCompliance) +
            (100 * consCustomWt)
          ) / consTotalWt
        ).toFixed(1))
      : fiveDimEval.overallScore;

    if (isHistorical && selectedHist?.evaluationScore) {
      totalWeightedScore = selectedHist.evaluationScore;
    }

    const matchedThreshold = evaluateQualitativeGrade(totalWeightedScore, scRecord?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS);
    let gradeStr = (isHistorical && selectedHist?.officialGrade)
      ? selectedHist.officialGrade.replace('Grade ', '').trim()
      : matchedThreshold.grade.replace('Grade ', '').trim();
    if (gradeStr === 'F') gradeStr = 'Failed';
    const officialGrade: 'A' | 'B' | 'C' | 'D' | 'Failed' = (['A', 'B', 'C', 'D', 'Failed'].includes(gradeStr) ? gradeStr : 'Failed') as any;

    const officialRatingTitle = `Grade ${officialGrade}: ${matchedThreshold.label}`;
    const officialStanding = matchedThreshold.standing;
    let officialRecommendation = '';
    let badgeTextColor = 'text-emerald-700 dark:text-emerald-300';
    let badgeBgColor = 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800';
    let hexColor = '#16a34a';

    if (officialGrade === 'A') {
      officialRecommendation = 'Exemplary supervisory performance across all technical, administrative, and contractual domains. The Supervision Consultant maintains outstanding submittal turnaround SLA, full resident expert mobilization, and rigorous FIDIC quality oversight.';
      badgeTextColor = 'text-emerald-700 dark:text-emerald-300';
      badgeBgColor = 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800';
      hexColor = '#16a34a';
    } else if (officialGrade === 'B') {
      officialRecommendation = 'The Consultant maintains consistent site administration, satisfactory submittal turnaround, and diligent IPC certifications. Recommended for regular contract administration renewal with continued monitoring of key personnel timesheets.';
      badgeTextColor = 'text-teal-700 dark:text-teal-300';
      badgeBgColor = 'bg-teal-50 border-teal-200 dark:bg-teal-950/40 dark:border-teal-800';
      hexColor = '#0d9488';
    } else if (officialGrade === 'C') {
      officialRecommendation = 'Marginal supervisory performance identified in technical submittal response delays or key expert staffing gaps. The Directorate requires submission of a formal 60-day corrective action plan to clear backlogs and mobilize missing specialists.';
      badgeTextColor = 'text-amber-700 dark:text-amber-300';
      badgeBgColor = 'bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-800';
      hexColor = '#d97706';
    } else if (officialGrade === 'D') {
      officialRecommendation = 'Unsatisfactory supervision performance resulting in contractor claims, delayed IPC verifications, or severe RFI response bottlenecks. Directorate intervention and contract penalty review required under ERA consultant guidelines.';
      badgeTextColor = 'text-orange-700 dark:text-orange-300';
      badgeBgColor = 'bg-orange-50 border-orange-200 dark:bg-orange-950/40 dark:border-orange-800';
      hexColor = '#ea580c';
    } else {
      officialRecommendation = 'Critical supervisory failure and non-compliance with FIDIC / ERA conditions of contract. Immediate replacement of Resident Engineer / Key Experts and formal referral to the ERA Consultant Debarment & Sanctions Committee.';
      badgeTextColor = 'text-rose-700 dark:text-rose-300';
      badgeBgColor = 'bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:border-rose-800';
      hexColor = '#dc2626';
    }

    return {
      consultantFirm,
      residentEngineer,
      rePhone,
      reEmail,
      contractType: p.contractType || 'DBB',
      isDB,
      associationType,
      isHistorical,
      commencementDate,
      handoverDate,
      transitionReason,
      previousConsultants,
      // Staffing
      totalStaff,
      activeStaff,
      keyStaffCount,
      activeKeyStaffCount,
      mobilizationRatePct,
      allocatedMM,
      expendedMM,
      workloadPct,
      staffingStatus,
      // Submittals & SLA
      submittalsCount,
      resolvedSubmittalsCount,
      onTimeSubmittalsCount,
      overdueSubmittalsCount,
      slaComplianceRatePct,
      avgTurnaroundDays,
      avgRfiDays,
      avgMaterialDays,
      avgIpcReviewDays,
      avgWirDays,
      submittalStatus,
      // IPC & Payments
      ipcTrackedCount,
      unpaidIpcCount,
      maturedIpcCount,
      ipcCertificationScore,
      ipcStatusText,
      // Contract Admin
      activeClaimsCount,
      eotAnalysisStatus,
      contractAdminScore,
      // Quality
      qualitySupervisionScore,
      // Overrun, Elapsed Time & FIDIC Oversight
      costOverrunPct,
      costOverrunScorePct,
      timeOverrunPct,
      timeOverrunScorePct,
      elapsedTimePct,
      elapsedPaceRatioPct,
      fidicComplianceScore,
      // Weighted Scores
      slaScore,
      staffingScore,
      ipcScore,
      contractAdminScoreVal,
      qualityScoreVal,
      totalWeightedScore,
      // Official Rating
      officialGrade,
      officialRatingTitle,
      officialStanding,
      officialRecommendation,
      badgeTextColor,
      badgeBgColor,
      hexColor,
      clauses,
      submittalBreakdown,
      dimensionBreakdown: fiveDimEval.dimensionBreakdown,
      fiveDimEval,
      jvPartners,
      isSole,
      isJv
    };
  };

  const getFidicEvaluation = (p: Project, role: 'contractor' | 'consultant') => {
    const today = new Date().getFullYear() < 2026 ? new Date('2026-06-26') : new Date();
    const progressVal = p.physicalProgress || 0;
    const monthlyList = p.monthly || [];
    const plannedPct = monthlyList.length 
      ? Math.max(...monthlyList.map(m => Number(m.revisedPlan || m.originalPlan || 0) || 0), 100) 
      : 100;
    const audit = getAuditMetrics(p);
    const isDB = p.contractType === 'DB';

    if (role === 'contractor') {
      if (isDB) {
        // --- YELLOW BOOK 2017 DESIGN-BUILD CONTRACTOR EVALUATION ---
        // 1. Clause 4.1: General Obligations (Design & Execution)
        let clause4_1_Score = 100;
        let clause4_1_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause4_1_Details = 'Contractor is executing design and build obligations in alignment with Employer Requirements.';
        
        if (progressVal < plannedPct * 0.7) {
          clause4_1_Score = 45;
          clause4_1_Rating = 'Critical Breach';
          clause4_1_Details = `Severe design-build execution lag (Actual: ${progressVal.toFixed(2)}% vs Plan: ${plannedPct.toFixed(2)}%). Breach of general diligence.`;
        } else if (progressVal < plannedPct * 0.9) {
          clause4_1_Score = 75;
          clause4_1_Rating = 'Minor Deficiency';
          clause4_1_Details = `Moderate progress/design delay (Actual: ${progressVal.toFixed(2)}% vs Plan: ${plannedPct.toFixed(2)}%). Requires updated integration.`;
        }

        // 2. Clause 4.2: Performance Security (Performance Bonds Validation)
        let clause4_2_Score = 100;
        let clause4_2_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause4_2_Details = 'Valid Performance Security is maintained in full force and effect.';
        
        const perfBonds = (p.bonds || []).filter(b => b.type.toLowerCase().includes('performance'));
        const expiredPerfBonds = perfBonds.filter(b => {
          if (b.status && (b.status.toLowerCase().includes('recovered') || b.status.toLowerCase().includes('returned') || b.status.toLowerCase().includes('amortized') || b.status === 'N/A')) return false;
          if (b.status === 'Expired') return true;
          if (b.expireDate) {
            try { return new Date(b.expireDate) < today; } catch { return false; }
          }
          return false;
        });

        if (perfBonds.length === 0) {
          clause4_2_Score = 50;
          clause4_2_Rating = 'Minor Deficiency';
          clause4_2_Details = 'No recorded Performance Bond. Immediate submission and clarification required.';
        } else if (expiredPerfBonds.length > 0) {
          clause4_2_Score = 20;
          clause4_2_Rating = 'Critical Breach';
          clause4_2_Details = 'Performance Security has expired or lapsed! Immediate contract suspension risk under Sub-Clause 4.2.1.';
        }

        // 3. Clause 5.1 & 5.2: Design Obligations & Documents (Yellow Book Exclusive)
        let clause5_1_Score = 100;
        let clause5_1_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause5_1_Details = 'Design submissions, technical specs, and Contractor\'s Documents conform to standards.';

        const desGoal = getProjectKpiScores(p).find(g => g.id === 'G6')?.score ?? 85;
        clause5_1_Score = Math.round(desGoal);
        if (desGoal < 60) {
          clause5_1_Rating = 'Critical Breach';
          clause5_1_Details = `Critical design deficiencies or submission delays. Technical Specs are non-conforming (Score: ${desGoal.toFixed(2)}%).`;
        } else if (desGoal < 80) {
          clause5_1_Rating = 'Minor Deficiency';
          clause5_1_Details = `Minor design submission gaps or backlog in design approval requests (Score: ${desGoal.toFixed(2)}%).`;
        } else {
          clause5_1_Details = `Contractor's design documents and technical proposals are fully compliant (Score: ${desGoal.toFixed(2)}%).`;
        }

        // 4. Clause 8.3: Programme Adherence (Design & Build)
        let clause8_3_Score = 100;
        let clause8_3_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause8_3_Details = 'Programme submissions are up to date and integrate design phases.';

        if (audit.SPI < 0.75) {
          clause8_3_Score = 40;
          clause8_3_Rating = 'Critical Breach';
          clause8_3_Details = `Critical schedule deviation (SPI: ${audit.SPI.toFixed(3)}). Overdue submission of revised Clause 8.3 Design-Build Programme.`;
        } else if (audit.SPI < 0.90) {
          clause8_3_Score = 75;
          clause8_3_Rating = 'Minor Deficiency';
          clause8_3_Details = `Slight schedule slippage (SPI: ${audit.SPI.toFixed(3)}). Design-Build coordination requires acceleration.`;
        }

        // 5. Clause 4.21: Progress Reports (Reporting Frequency)
        let clause4_21_Score = 100;
        let clause4_21_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause4_21_Details = 'Monthly Progress Reports (incorporating design reviews) are regularly prepared.';

        if (p.monthly.length < 3) {
          clause4_21_Score = 50;
          clause4_21_Rating = 'Minor Deficiency';
          clause4_21_Details = 'Sparse monthly progress data. Design progress reporting is under-performing.';
        }

        // 6. Clause 14.2: Advance Payment Guarantee (Mobilization Bonds Validation)
        let clause14_2_Score = 100;
        let clause14_2_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause14_2_Details = 'Advance Payment Guarantees are valid or systematically recovered via IPC amortizations.';

        const advBonds = (p.bonds || []).filter(b => b.type.toLowerCase().includes('advance') || b.type.toLowerCase().includes('mobil'));
        const expiredAdvBonds = advBonds.filter(b => {
          if (b.status && (b.status.toLowerCase().includes('recovered') || b.status.toLowerCase().includes('returned') || b.status.toLowerCase().includes('amortized') || b.status === 'N/A')) return false;
          if (b.status === 'Expired') return true;
          if (b.expireDate) {
            try { return new Date(b.expireDate) < today; } catch { return false; }
          }
          return false;
        });

        if (expiredAdvBonds.length > 0) {
          clause14_2_Score = 30;
          clause14_2_Rating = 'Critical Breach';
          clause14_2_Details = 'Advance Payment Guarantee has expired prior to full recovery. Breach of Clause 14.2.';
        } else if (advBonds.length === 0 && p.provisionalSum > 0) {
          clause14_2_Score = 80;
          clause14_2_Rating = 'Minor Deficiency';
          clause14_2_Details = 'No advance guarantee logged for amortization checking.';
        }

        const clauses = [
          { id: '4.1', title: "Clause 4.1: General Obligations (Design & Build)", score: clause4_1_Score, rating: clause4_1_Rating, details: clause4_1_Details },
          { id: '4.2', title: "Clause 4.2: Performance Security", score: clause4_2_Score, rating: clause4_2_Rating, details: clause4_2_Details },
          { id: '5.1', title: "Clause 5.1 & 5.2: Design Obligations", score: clause5_1_Score, rating: clause5_1_Rating, details: clause5_1_Details },
          { id: '8.3', title: "Clause 8.3: Programme Adherence", score: clause8_3_Score, rating: clause8_3_Rating, details: clause8_3_Details },
          { id: '4.21', title: "Clause 4.21: Progress Reports", score: clause4_21_Score, rating: clause4_21_Rating, details: clause4_21_Details },
          { id: '14.2', title: "Clause 14.2: Advance Guarantee", score: clause14_2_Score, rating: clause14_2_Rating, details: clause14_2_Details },
        ];

        const averageScore = audit.complianceScore;
        return {
          role: 'Contractor',
          name: p.contractor || 'N/A',
          clauses,
          averageScore,
          dimensionBreakdown: audit.dimensionBreakdown,
          contractorEvaluation: audit.contractorEvaluation
        };
      } else {
        // --- RED BOOK 2017 DESIGN-BID-BUILD CONTRACTOR EVALUATION ---
        // 1. Clause 4.1: General Obligations (Physical Execution Quality vs Schedule Plan)
        let clause4_1_Score = 100;
        let clause4_1_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause4_1_Details = 'Contractor is actively executing physical works in accordance with design specs.';
        
        if (progressVal < plannedPct * 0.7) {
          clause4_1_Score = 45;
          clause4_1_Rating = 'Critical Breach';
          clause4_1_Details = `Severe progress lag (Actual: ${progressVal.toFixed(2)}% vs Plan: ${plannedPct.toFixed(2)}%). Breach of general execution diligence.`;
        } else if (progressVal < plannedPct * 0.9) {
          clause4_1_Score = 75;
          clause4_1_Rating = 'Minor Deficiency';
          clause4_1_Details = `Moderate progress delay (Actual: ${progressVal.toFixed(2)}% vs Plan: ${plannedPct.toFixed(2)}%). Requires minor recovery actions.`;
        }

        // 2. Clause 4.2: Performance Security (Performance Bonds Validation)
        let clause4_2_Score = 100;
        let clause4_2_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause4_2_Details = 'Valid Performance Security is maintained in full force and effect.';
        
        const perfBonds = (p.bonds || []).filter(b => b.type.toLowerCase().includes('performance'));
        const expiredPerfBonds = perfBonds.filter(b => {
          if (b.status && (b.status.toLowerCase().includes('recovered') || b.status.toLowerCase().includes('returned') || b.status.toLowerCase().includes('amortized') || b.status === 'N/A')) return false;
          if (b.status === 'Expired') return true;
          if (b.expireDate) {
            try { return new Date(b.expireDate) < today; } catch { return false; }
          }
          return false;
        });

        if (perfBonds.length === 0) {
          clause4_2_Score = 50;
          clause4_2_Rating = 'Minor Deficiency';
          clause4_2_Details = 'No recorded Performance Bond. Immediate submission and clarification required.';
        } else if (expiredPerfBonds.length > 0) {
          clause4_2_Score = 20;
          clause4_2_Rating = 'Critical Breach';
          clause4_2_Details = 'Performance Security has expired or lapsed! Immediate contract suspension risk under Sub-Clause 4.2.1.';
        }

        // 3. Clause 8.3: Programme (Schedule Compliance & Submissions)
        let clause8_3_Score = 100;
        let clause8_3_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause8_3_Details = 'Programme submissions are up to date with acceptable schedule indices (SPI >= 1.0).';

        if (audit.SPI < 0.75) {
          clause8_3_Score = 40;
          clause8_3_Rating = 'Critical Breach';
          clause8_3_Details = `Critical schedule deviation (SPI: ${audit.SPI.toFixed(3)}). Revised Clause 8.3 programme submission is overdue.`;
        } else if (audit.SPI < 0.90) {
          clause8_3_Score = 75;
          clause8_3_Rating = 'Minor Deficiency';
          clause8_3_Details = `Slight schedule slippage (SPI: ${audit.SPI.toFixed(3)}). Requires updated acceleration methodology.`;
        }

        // 4. Clause 4.21: Progress Reports (Reporting Frequency)
        let clause4_21_Score = 100;
        let clause4_21_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause4_21_Details = 'Monthly Progress Reports are regularly prepared and submitted in full alignment.';

        if (p.monthly.length < 3) {
          clause4_21_Score = 50;
          clause4_21_Rating = 'Minor Deficiency';
          clause4_21_Details = 'Sparse monthly data records. Contract reporting compliance is under-performing.';
        }

        // 5. Clause 14.2: Advance Payment Guarantee (Mobilization Bonds Validation)
        let clause14_2_Score = 100;
        let clause14_2_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause14_2_Details = 'Advance Payment Guarantees are valid or systematically recovered via IPC amortizations.';

        const advBonds = (p.bonds || []).filter(b => b.type.toLowerCase().includes('advance') || b.type.toLowerCase().includes('mobil'));
        const expiredAdvBonds = advBonds.filter(b => {
          if (b.status && (b.status.toLowerCase().includes('recovered') || b.status.toLowerCase().includes('returned') || b.status.toLowerCase().includes('amortized') || b.status === 'N/A')) return false;
          if (b.status === 'Expired') return true;
          if (b.expireDate) {
            try { return new Date(b.expireDate) < today; } catch { return false; }
          }
          return false;
        });

        if (expiredAdvBonds.length > 0) {
          clause14_2_Score = 30;
          clause14_2_Rating = 'Critical Breach';
          clause14_2_Details = 'Advance Payment Guarantee has expired prior to full recovery. Breach of Clause 14.2.';
        } else if (advBonds.length === 0 && p.provisionalSum > 0) {
          clause14_2_Score = 80;
          clause14_2_Rating = 'Minor Deficiency';
          clause14_2_Details = 'No advance guarantee logged for amortization checking.';
        }

        const clauses = [
          { id: '4.1', title: "Clause 4.1: General Obligations", score: clause4_1_Score, rating: clause4_1_Rating, details: clause4_1_Details },
          { id: '4.2', title: "Clause 4.2: Performance Security", score: clause4_2_Score, rating: clause4_2_Rating, details: clause4_2_Details },
          { id: '8.3', title: "Clause 8.3: Programme Adherence", score: clause8_3_Score, rating: clause8_3_Rating, details: clause8_3_Details },
          { id: '4.21', title: "Clause 4.21: Progress Reports", score: clause4_21_Score, rating: clause4_21_Rating, details: clause4_21_Details },
          { id: '14.2', title: "Clause 14.2: Advance Guarantee", score: clause14_2_Score, rating: clause14_2_Rating, details: clause14_2_Details },
        ];

        const averageScore = audit.complianceScore;
        return {
          role: 'Contractor',
          name: p.contractor || 'N/A',
          clauses,
          averageScore,
          dimensionBreakdown: audit.dimensionBreakdown,
          contractorEvaluation: audit.contractorEvaluation
        };
      }
    } else {
      // Consultant / Engineer (FIDIC 2017)
      if (isDB) {
        // --- YELLOW BOOK 2017 DESIGN-BUILD ENGINEER EVALUATION ---
        // 1. Clause 3.1 & 3.5: Engineer's Authority & Instructions (Design Oversight)
        let clause3_1_Score = 100;
        let clause3_1_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause3_1_Details = "Engineer exercises professional supervisory control and administers design review.";

        if (audit.criticalRisksCount > 3) {
          clause3_1_Score = 60;
          clause3_1_Rating = 'Minor Deficiency';
          clause3_1_Details = "High volume of unmitigated risks. Design-build supervision control warrants improvement.";
        }

        // 2. Clause 3.7: Agreement or Determination (Claims Resolution)
        let clause3_7_Score = 100;
        let clause3_7_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause3_7_Details = "Fair determinations and prompt claim evaluations under Sub-Clause 3.7 are up to date.";

        const activeClaims = p.risks?.filter(r => r.description.toLowerCase().includes('claim') || r.description.toLowerCase().includes('dispute')) || [];
        if (activeClaims.length > 2) {
          clause3_7_Score = 50;
          clause3_7_Rating = 'Minor Deficiency';
          clause3_7_Details = "Multiple outstanding contractor design-build claims. Delays in Clause 3.7 processing.";
        }

        // 3. Clause 5.2: Review of Contractor's Documents (Design Review workflow)
        let clause5_2_Score = 100;
        let clause5_2_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause5_2_Details = "Engineer is reviewing and consenting to design submissions within contractual time limits.";

        const desGoal = getProjectKpiScores(p).find(g => g.id === 'G6')?.score ?? 85;
        clause5_2_Score = Math.round(desGoal);
        if (desGoal < 60) {
          clause5_2_Rating = 'Critical Breach';
          clause5_2_Details = `Backlog or delays in Engineer's design approvals and drawing consents (Score: ${desGoal.toFixed(2)}%).`;
        } else if (desGoal < 80) {
          clause5_2_Rating = 'Minor Deficiency';
          clause5_2_Details = `Moderate bottleneck in design document reviews (Score: ${desGoal.toFixed(2)}%).`;
        } else {
          clause5_2_Details = `Outstanding design documents are being reviewed and cleared efficiently (Score: ${desGoal.toFixed(2)}%).`;
        }

        // 4. Clause 14.6: Interim Payment Certificates (Timely IPC Certification)
        let clause14_6_Score = 100;
        let clause14_6_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause14_6_Details = "Timely and compliant evaluation and certification of Interim Payment Certificates.";

        const ipcTracker = p.ipcTracker || [];
        const unpaidIpcs = ipcTracker.filter(i => i.status === 'Unpaid');
        if (unpaidIpcs.length > 3) {
          clause14_6_Score = 40;
          clause14_6_Rating = 'Critical Breach';
          clause14_6_Details = `Multiple IPC certifications pending/overdue (${unpaidIpcs.length} unpaid items). Hinders cash flow.`;
        } else if (unpaidIpcs.length > 0) {
          clause14_6_Score = 80;
          clause14_6_Rating = 'Minor Deficiency';
          clause14_6_Details = `${unpaidIpcs.length} certified IPC awaiting payment processing. Tracking required.`;
        }

        // 5. Clause 8.4/8.5: Extension of Time evaluation
        let clause8_4_Score = 100;
        let clause8_4_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause8_4_Details = "Extensions of Time (EOT) and delay events are professionally analyzed and formalized.";

        if (audit.scheduleStatus === 'Critical' && (!p.eotDays || p.eotDays === 0)) {
          clause8_4_Score = 50;
          clause8_4_Rating = 'Minor Deficiency';
          clause8_4_Details = "Critical delay detected without corresponding EOT design-build impact assessment.";
        }

        const clauses = [
          { id: '3.1', title: "Clause 3.1 & 3.5: Duties & Authority", score: clause3_1_Score, rating: clause3_1_Rating, details: clause3_1_Details },
          { id: '3.7', title: "Clause 3.7: Determinations", score: clause3_7_Score, rating: clause3_7_Rating, details: clause3_7_Details },
          { id: '5.2', title: "Clause 5.2: Design Documents Review", score: clause5_2_Score, rating: clause5_2_Rating, details: clause5_2_Details },
          { id: '14.6', title: "Clause 14.6: IPC Certification", score: clause14_6_Score, rating: clause14_6_Rating, details: clause14_6_Details },
          { id: '8.4', title: "Clause 8.4/8.5: EOT Evaluation", score: clause8_4_Score, rating: clause8_4_Rating, details: clause8_4_Details },
        ];

        const averageScore = Math.round(clauses.reduce((sum, c) => sum + c.score, 0) / clauses.length);
        return {
          role: 'Consultant',
          name: p.consultant || 'N/A',
          clauses,
          averageScore
        };
      } else {
        // --- RED BOOK 2017 DESIGN-BID-BUILD ENGINEER EVALUATION ---
        // 1. Clause 3.1: Duties & Authority (Professional Control)
        let clause3_1_Score = 100;
        let clause3_1_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause3_1_Details = "Consultant exercises standard professional skill and contract management authority.";

        if (audit.criticalRisksCount > 3) {
          clause3_1_Score = 60;
          clause3_1_Rating = 'Minor Deficiency';
          clause3_1_Details = "High volume of unmitigated critical risks. Supervision control warrants improvement.";
        }

        // 2. Clause 3.7: Agreement or Determination (Timely Dispute/Claim assessment)
        let clause3_7_Score = 100;
        let clause3_7_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause3_7_Details = "Fair determinations and prompt evaluations under Sub-Clause 3.7 are up to date.";

        const activeClaims = p.risks?.filter(r => r.description.toLowerCase().includes('claim') || r.description.toLowerCase().includes('dispute')) || [];
        if (activeClaims.length > 2) {
          clause3_7_Score = 50;
          clause3_7_Rating = 'Minor Deficiency';
          clause3_7_Details = "Multiple outstanding claims requiring formal determinations. Delays in Clause 3.7 processing.";
        }

        // 3. Clause 14.6: Interim Payment Certificates (Timely IPC Certification)
        let clause14_6_Score = 100;
        let clause14_6_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause14_6_Details = "Timely and compliant evaluation and certification of Interim Payment Certificates.";

        const ipcTracker = p.ipcTracker || [];
        const unpaidIpcs = ipcTracker.filter(i => i.status === 'Unpaid');
        if (unpaidIpcs.length > 3) {
          clause14_6_Score = 40;
          clause14_6_Rating = 'Critical Breach';
          clause14_6_Details = `Multiple IPC certifications pending/overdue (${unpaidIpcs.length} unpaid items). Hinders contractor's cash flow.`;
        } else if (unpaidIpcs.length > 0) {
          clause14_6_Score = 80;
          clause14_6_Rating = 'Minor Deficiency';
          clause14_6_Details = `${unpaidIpcs.length} certified IPC awaiting payment processing. Tracking required.`;
        }

        // 4. Clause 8.4/8.5: Extension of Time evaluation
        let clause8_4_Score = 100;
        let clause8_4_Rating: 'Compliant' | 'Minor Deficiency' | 'Critical Breach' = 'Compliant';
        let clause8_4_Details = "Extensions of Time (EOT) and delay events are professionally analyzed and formalized.";

        if (audit.scheduleStatus === 'Critical' && (!p.eotDays || p.eotDays === 0)) {
          clause8_4_Score = 50;
          clause8_4_Rating = 'Minor Deficiency';
          clause8_4_Details = "Critical project delay detected without corresponding EOT assessment or delay determinations.";
        }

        const clauses = [
          { id: '3.1', title: "Clause 3.1: Duties & Authority", score: clause3_1_Score, rating: clause3_1_Rating, details: clause3_1_Details },
          { id: '3.7', title: "Clause 3.7: determinations", score: clause3_7_Score, rating: clause3_7_Rating, details: clause3_7_Details },
          { id: '14.6', title: "Clause 14.6: IPC Certification", score: clause14_6_Score, rating: clause14_6_Rating, details: clause14_6_Details },
          { id: '8.4', title: "Clause 8.4/8.5: EOT Evaluation", score: clause8_4_Score, rating: clause8_4_Rating, details: clause8_4_Details },
        ];

        const averageScore = Math.round(clauses.reduce((sum, c) => sum + c.score, 0) / clauses.length);
        return {
          role: 'Consultant',
          name: p.consultant || 'N/A',
          clauses,
          averageScore
        };
      }
    }
  };

  const contractors = useMemo(() => {
    const names = new Set<string>();
    projects.forEach(p => {
      if (isAccessible(p) && p.contractor) {
        names.add(p.contractor);
      }
    });
    return Array.from(names).sort();
  }, [projects, currentUserObj]);

  const consultants = useMemo(() => {
    const names = new Set<string>();
    projects.forEach(p => {
      if (isAccessible(p) && p.consultant) {
        names.add(p.consultant);
      }
    });
    return Array.from(names).sort();
  }, [projects, currentUserObj]);

  // Filter projects by group and search query
  const rawGroupProjects = useMemo(() => {
    const today = new Date();
    return projects.filter(p => {
      if (isProjectExcludedFromReports(p)) return false;
      if (!isAccessible(p)) return false;

      let isMatch = false;
      if (groupType === 'directorate') {
        isMatch = selectedGroup === 'All' || (p.programDirectorate || 'Southern') === selectedGroup;
      } else if (groupType === 'pmo') {
        isMatch = selectedGroup === 'All' || (p.pmo || 'PMO 1') === selectedGroup;
      } else if (groupType === 'contractor') {
        isMatch = selectedGroup === 'All' || p.contractor === selectedGroup;
      } else {
        isMatch = selectedGroup === 'All' || p.consultant === selectedGroup;
      }
      
      if (!isMatch) return false;
      
      // When in Matured Payment Status & Amount mode, automatically exclude completed & closed projects
      if (reportMode === 'payments' && isProjectClosed(p.status)) {
        return false;
      }

      if (maturedFilterOnly) {
        if (isProjectClosed(p.status)) return false;
        const tracker = p.ipcTracker || [];
        const hasMatured = tracker.some(item => {
          const isEtbUnpaid = (item.statusEtb || item.status) === 'Unpaid';
          const isUsdUnpaid = (item.statusUsd || item.status) === 'Unpaid';
          if ((isEtbUnpaid || isUsdUnpaid) && item.submissionDate) {
            const subDate = new Date(item.submissionDate);
            if (!isNaN(subDate.getTime())) {
              const daysElapsed = Math.floor((today.getTime() - subDate.getTime()) / (1000 * 60 * 60 * 24));
              if (daysElapsed > 56) return true;
            }
          }
          return false;
        });
        if (!hasMatured) return false;
      }
      
      return true;
    });
  }, [projects, groupType, selectedGroup, maturedFilterOnly, reportMode, currentUserObj]);

  // Group-wide audit metrics
  const auditStats = useMemo(() => {
    const totalCount = rawGroupProjects.length;
    if (totalCount === 0) {
      return {
        avgScore: 0,
        behindScheduleCount: 0,
        behindSchedulePct: 0,
        totalExpiredBonds: 0,
        totalCriticalRisks: 0,
        compliantCount: 0,
        nonCompliantCount: 0,
      };
    }

    let sumScore = 0;
    let behindScheduleCount = 0;
    let totalExpiredBonds = 0;
    let totalCriticalRisks = 0;
    let compliantCount = 0;
    let nonCompliantCount = 0;

    rawGroupProjects.forEach(p => {
      const metrics = getAuditMetrics(p);
      sumScore += metrics.complianceScore;
      if (metrics.scheduleStatus !== 'Compliant') {
        behindScheduleCount++;
      }
      totalExpiredBonds += metrics.expiredBondsCount;
      totalCriticalRisks += metrics.criticalRisksCount;
      
      if (metrics.complianceScore >= 70) {
        compliantCount++;
      } else {
        nonCompliantCount++;
      }
    });

    return {
      avgScore: sumScore / totalCount,
      behindScheduleCount,
      behindSchedulePct: (behindScheduleCount / totalCount) * 100,
      totalExpiredBonds,
      totalCriticalRisks,
      compliantCount,
      nonCompliantCount
    };
  }, [rawGroupProjects, contractorWeights]);

  // Separate counts and statistics for Sole vs Joint Venture consultant cohorts
  const consultantCohortStats = useMemo(() => {
    let soleCount = 0;
    let jvCount = 0;
    rawGroupProjects.forEach(p => {
      const c = getConsultantAuditMetrics(p);
      if (c.isSole) soleCount++;
      else jvCount++;
    });
    return {
      total: rawGroupProjects.length,
      soleCount,
      jvCount
    };
  }, [rawGroupProjects]);

  // Derived Supervision Consultant Compliance & Performance Audit statistics (evaluates separate cohorts)
  const consultantAuditStats = useMemo(() => {
    let targetProjects = rawGroupProjects;
    if (reportMode === 'audit' && (groupType === 'consultant' || auditPerspective === 'consultant')) {
      if (consultantCohortFilter === 'sole') {
        targetProjects = rawGroupProjects.filter(p => getConsultantAuditMetrics(p).isSole);
      } else if (consultantCohortFilter === 'jv') {
        targetProjects = rawGroupProjects.filter(p => !getConsultantAuditMetrics(p).isSole);
      }
    }
    const totalCount = targetProjects.length;
    if (totalCount === 0) {
      return {
        avgScore: 0,
        avgFiveDimScore: 0,
        groupGradeThreshold: DEFAULT_GRADE_THRESHOLDS[0],
        gradeACount: 0,
        gradeBCount: 0,
        gradeCCount: 0,
        gradeDCount: 0,
        gradeFCount: 0,
        avgSlaRate: 0,
        avgTurnaroundDays: 0,
        totalOverdueSubmittals: 0,
        totalKeyStaff: 0,
        activeKeyStaff: 0,
        mobilizationRatePct: 0,
        maturedIpcCount: 0,
        totalActiveClaims: 0,
        satisfactoryConsultantCount: 0,
        cohort: consultantCohortFilter,
        cohortCount: 0
      };
    }

    let sumScore = 0;
    let sumFiveDimScore = 0;
    let gradeACount = 0;
    let gradeBCount = 0;
    let gradeCCount = 0;
    let gradeDCount = 0;
    let gradeFCount = 0;
    let sumSlaRate = 0;
    let sumTurnaround = 0;
    let totalOverdueSubmittals = 0;
    let totalKeyStaff = 0;
    let activeKeyStaff = 0;
    let maturedIpcCount = 0;
    let totalActiveClaims = 0;
    let satisfactoryConsultantCount = 0;

    targetProjects.forEach(p => {
      const c = getConsultantAuditMetrics(p);
      sumScore += c.totalWeightedScore;
      sumFiveDimScore += (c.fiveDimEval?.fiveDimScore !== undefined ? c.fiveDimEval.fiveDimScore : c.totalWeightedScore);
      sumSlaRate += c.slaComplianceRatePct;
      sumTurnaround += c.avgTurnaroundDays;
      totalOverdueSubmittals += c.overdueSubmittalsCount;
      totalKeyStaff += c.keyStaffCount;
      activeKeyStaff += c.activeKeyStaffCount;
      maturedIpcCount += c.maturedIpcCount;
      totalActiveClaims += c.activeClaimsCount;

      if (c.officialGrade === 'A') gradeACount++;
      else if (c.officialGrade === 'B') gradeBCount++;
      else if (c.officialGrade === 'C') gradeCCount++;
      else if (c.officialGrade === 'D') gradeDCount++;
      else gradeFCount++;

      if (c.totalWeightedScore >= 75) {
        satisfactoryConsultantCount++;
      }
    });

    const mobilizationRatePct = totalKeyStaff > 0 ? Math.round((activeKeyStaff / totalKeyStaff) * 100) : 85;
    const avgScore = Math.round((sumScore / totalCount) * 10) / 10;
    const avgFiveDimScore = Math.round((sumFiveDimScore / totalCount) * 10) / 10;
    const groupGradeThreshold = evaluateQualitativeGrade(avgScore);

    return {
      avgScore,
      avgFiveDimScore,
      groupGradeThreshold,
      gradeACount,
      gradeBCount,
      gradeCCount,
      gradeDCount,
      gradeFCount,
      avgSlaRate: Math.round((sumSlaRate / totalCount) * 10) / 10,
      avgTurnaroundDays: Math.round((sumTurnaround / totalCount) * 10) / 10,
      totalOverdueSubmittals,
      totalKeyStaff,
      activeKeyStaff,
      mobilizationRatePct,
      maturedIpcCount,
      totalActiveClaims,
      satisfactoryConsultantCount,
      cohort: consultantCohortFilter,
      cohortCount: totalCount
    };
  }, [rawGroupProjects, consultantCohortFilter, reportMode, groupType, auditPerspective, consultantWeights, contractorWeights]);

  // Search filter and sorting
  const processedProjects = useMemo(() => {
    const queried = rawGroupProjects.filter(p => {
      if (reportMode === 'audit' && (groupType === 'consultant' || auditPerspective === 'consultant')) {
        const c = getConsultantAuditMetrics(p);
        if (consultantCohortFilter === 'sole' && !c.isSole) return false;
        if (consultantCohortFilter === 'jv' && c.isSole) return false;
      }
      const q = reportSearchQuery.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.client.toLowerCase().includes(q) ||
        p.contractor.toLowerCase().includes(q) ||
        (p.consultant && p.consultant.toLowerCase().includes(q))
      );
    });

    return [...queried].sort((a, b) => {
      let comparison = 0;
      if (sortBy === 'name') {
        comparison = a.name.localeCompare(b.name);
      } else if (sortBy === 'progress') {
        comparison = (a.physicalProgress || 0) - (b.physicalProgress || 0);
      } else if (sortBy === 'value') {
        const valA = (a.origAmount * 1_000_000) + ((a.variation || 0) > 10000 ? (a.variation || 0) : ((a.variation || 0) * 1_000_000));
        const valB = (b.origAmount * 1_000_000) + ((b.variation || 0) > 10000 ? (b.variation || 0) : ((b.variation || 0) * 1_000_000));
        comparison = valA - valB;
      }
      return sortOrder === 'asc' ? comparison : -comparison;
    });
  }, [rawGroupProjects, reportSearchQuery, sortBy, sortOrder]);

  // EFY Baseline Plan table projects list based on user credentials and project commitment/commencement date
  // If a project has not commenced on or before that specific fiscal year, it is omitted from the table & report
  const efyTableProjects = useMemo(() => {
    let baseList = processedProjects;
    if (currentUserObj?.accessibleProjects && Array.isArray(currentUserObj.accessibleProjects) && currentUserObj.accessibleProjects.length > 0) {
      baseList = projects.filter(p => currentUserObj.accessibleProjects.includes(p.id));
    }
    return baseList.filter(p => isProjectCommencedInEfy(p, selectedPlanningEfy));
  }, [projects, currentUserObj, processedProjects, selectedPlanningEfy]);

  // Count of portfolio projects that have not commenced yet as of the selected EFY
  const omittedNonCommencedCount = useMemo(() => {
    let baseList = processedProjects;
    if (currentUserObj?.accessibleProjects && Array.isArray(currentUserObj.accessibleProjects) && currentUserObj.accessibleProjects.length > 0) {
      baseList = projects.filter(p => currentUserObj.accessibleProjects.includes(p.id));
    }
    return baseList.filter(p => !isProjectCommencedInEfy(p, selectedPlanningEfy)).length;
  }, [projects, currentUserObj, processedProjects, selectedPlanningEfy]);

  // Derived statistics for the selected group
  const stats = useMemo(() => {
    const totalCount = rawGroupProjects.length;
    if (totalCount === 0) {
      return {
        count: 0,
        avgProgress: 0,
        totalValue: 0,
        warningCount: 0,
        provisionalTotal: 0,
        completedCount: 0,
        onTrackCount: 0
      };
    }

    const totalValue = rawGroupProjects.reduce((sum, p) => sum + (p.origAmount || 0) * 1_000_000, 0);
    const avgProgress = rawGroupProjects.reduce((sum, p) => sum + (p.physicalProgress || 0), 0) / totalCount;
    const provisionalTotal = rawGroupProjects.reduce((sum, p) => sum + (p.provisionalSum || 0), 0);

    // Active Bond Warnings count across the group
    const warningCount = rawGroupProjects.reduce((sum, p) => {
      const activeBondsCount = (p.bonds || []).filter(b => {
        if (b.status && (b.status.toLowerCase().includes('recovered') || b.status.toLowerCase().includes('returned') || b.status.toLowerCase().includes('amortized') || b.status === 'N/A')) return false;
        if (b.status === 'Expired') return true;
        // Count as warning if expireDate is in past
        if (b.expireDate) {
          try {
            const exp = new Date(b.expireDate);
            return exp < new Date();
          } catch {
            return false;
          }
        }
        return false;
      }).length;
      return sum + activeBondsCount;
    }, 0);

    const completedCount = rawGroupProjects.filter(p => (p.physicalProgress || 0) >= 95).length;
    const onTrackCount = rawGroupProjects.filter(p => (p.physicalProgress || 0) >= 50).length;

    return {
      count: totalCount,
      avgProgress,
      totalValue,
      warningCount,
      provisionalTotal,
      completedCount,
      onTrackCount
    };
  }, [rawGroupProjects]);

  // Derived payment and matured outstanding claims statistics
  // Helper to calculate project supervision consultant payment & invoice metrics
  const getProjectConsultantPaymentMetrics = (p: Project) => {
    const consultantFirm = getExactConsultantName(p) || p.consultant || 'N/A';
    const sc = p.supervisionConsultant;
    const invoices: ConsultantInvoice[] = sc?.invoices || [];
    const rate = p.usdExchangeRate || 28.0;

    // Determine whether USD payments are active on this contract (strictly matching SupervisionConsultantView)
    const hasUsdPayments = (() => {
      if (sc?.enableUsdPayments === false || p.enableUsdPayments === false) {
        return false;
      }
      if (sc?.enableUsdPayments === true || p.enableUsdPayments === true) {
        const hasUsdBudget = (sc?.revisedFeeUsd || sc?.originalFeeUsd || 0) > 0;
        const hasUsdInvoices = invoices.some(inv => (inv.foreignCurrencyAmount || 0) > 0);
        return hasUsdBudget || hasUsdInvoices;
      }
      return Boolean(invoices.some(inv => (inv.foreignCurrencyAmount || 0) > 0));
    })();

    const totalInvoicesCount = invoices.length;
    const paidInvoices = invoices.filter(inv => inv.status === 'Paid');
    const unpaidInvoices = invoices.filter(inv => inv.status !== 'Paid' && inv.status !== 'Rejected');
    const submittedInvoices = unpaidInvoices.filter(inv => inv.status === 'Submitted' || inv.status === 'Pending');
    const certifiedInvoices = unpaidInvoices.filter(inv => inv.status === 'Certified');
    const rejectedInvoices = invoices.filter(inv => inv.status === 'Rejected');

    const unpaidCount = unpaidInvoices.length;
    const unpaidGrossEtb = unpaidInvoices.reduce((acc, inv) => acc + (inv.grossAmountEtb || 0), 0);
    const unpaidNetEtb = unpaidInvoices.reduce((acc, inv) => acc + (inv.netAmountEtb || 0), 0);
    const unpaidUsd = hasUsdPayments ? unpaidInvoices.reduce((acc, inv) => acc + (inv.foreignCurrencyAmount || 0), 0) : 0;
    const combinedUnpaidEtb = unpaidNetEtb + (unpaidUsd * rate);

    const certifiedUnpaidEtb = certifiedInvoices.reduce((acc, inv) => acc + (inv.netAmountEtb || 0), 0);
    const certifiedUnpaidUsd = hasUsdPayments ? certifiedInvoices.reduce((acc, inv) => acc + (inv.foreignCurrencyAmount || 0), 0) : 0;
    const submittedUnpaidEtb = submittedInvoices.reduce((acc, inv) => acc + (inv.netAmountEtb || 0), 0);
    const submittedUnpaidUsd = hasUsdPayments ? submittedInvoices.reduce((acc, inv) => acc + (inv.foreignCurrencyAmount || 0), 0) : 0;

    const totalGrossInvoiced = invoices.reduce((acc, inv) => acc + (inv.grossAmountEtb || 0), 0);
    const totalNetInvoiced = invoices.reduce((acc, inv) => acc + (inv.netAmountEtb || 0), 0);
    const totalPaidNetEtb = paidInvoices.reduce((acc, inv) => acc + (inv.netAmountEtb || 0), 0);
    const totalPaidUsd = hasUsdPayments ? paidInvoices.reduce((acc, inv) => acc + (inv.foreignCurrencyAmount || 0), 0) : 0;

    // Matured Overdue (>56 days) Fee Invoices for Supervision Consultant (matching SupervisionConsultantView)
    const today = new Date();
    const maturedInvoices = unpaidInvoices.filter(inv => {
      const refDateStr = inv.submissionDate || inv.certificationDate;
      if (refDateStr) {
        const d = new Date(refDateStr);
        if (!isNaN(d.getTime())) {
          const days = Math.floor((today.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
          return days > 56;
        }
      }
      return false;
    });
    const maturedCount = maturedInvoices.length;
    const maturedNetEtb = maturedInvoices.reduce((acc, inv) => acc + (inv.netAmountEtb || 0), 0);
    const maturedUsd = hasUsdPayments ? maturedInvoices.reduce((acc, inv) => acc + (inv.foreignCurrencyAmount || 0), 0) : 0;
    const combinedMaturedEtb = maturedNetEtb + (maturedUsd * rate);

    const unpaidInvoiceNos = unpaidInvoices.map(inv => inv.invoiceNo || 'INV').join(', ');
    const latestUnpaid = unpaidInvoices.length > 0 ? unpaidInvoices[unpaidInvoices.length - 1] : null;

    return {
      consultantFirm,
      hasUsdPayments,
      invoices,
      totalInvoicesCount,
      paidInvoices,
      unpaidInvoices,
      submittedInvoices,
      certifiedInvoices,
      rejectedInvoices,
      unpaidCount,
      unpaidGrossEtb,
      unpaidNetEtb,
      unpaidUsd,
      combinedUnpaidEtb,
      certifiedUnpaidEtb,
      certifiedUnpaidUsd,
      submittedUnpaidEtb,
      submittedUnpaidUsd,
      maturedInvoices,
      maturedCount,
      maturedNetEtb,
      maturedUsd,
      combinedMaturedEtb,
      totalGrossInvoiced,
      totalNetInvoiced,
      totalPaidNetEtb,
      totalPaidUsd,
      unpaidInvoiceNos,
      latestUnpaid
    };
  };

  // Derived financial & matured payment statistics across the group (Contractor IPCs & Supervision Consultant Invoices)
  const paymentStats = useMemo(() => {
    // Exclude completed & closed projects from matured payment status & amounts
    const activeProjects = rawGroupProjects.filter(p => !isProjectClosed(p.status));
    const totalCount = activeProjects.length;
    if (totalCount === 0) {
      return {
        totalCertifiedEtb: 0,
        totalCertifiedUsd: 0,
        totalPaidEtb: 0,
        totalPaidUsd: 0,
        totalUnpaidEtb: 0,
        totalUnpaidUsd: 0,
        totalMaturedEtb: 0,
        totalMaturedUsd: 0,
        totalAccruedInterestEtb: 0,
        totalAccruedInterestUsd: 0,
        combinedCertifiedEtb: 0,
        combinedPaidEtb: 0,
        combinedUnpaidEtb: 0,
        combinedMaturedEtb: 0,
        combinedAccruedInterestEtb: 0,
        combinedClaimableEtb: 0,
        maturedIpcCount: 0,
        totalIpcCount: 0,
        unpaidIpcCount: 0,
        totalConsultantInvoicesCount: 0,
        totalConsultantUnpaidCount: 0,
        totalConsultantUnpaidNetEtb: 0,
        totalConsultantUnpaidGrossEtb: 0,
        totalConsultantUnpaidUsd: 0,
        combinedConsultantUnpaidEtb: 0,
        totalConsultantMaturedCount: 0,
        totalConsultantMaturedEtb: 0,
        totalConsultantMaturedUsd: 0,
        combinedConsultantMaturedEtb: 0,
        totalAllMaturedCount: 0,
        totalAllMaturedEtb: 0,
        totalAllMaturedUsd: 0,
        combinedAllMaturedEtb: 0,
        projectsWithUnpaidConsultantCount: 0,
      };
    }

    let totalCertifiedEtb = 0;
    let totalCertifiedUsd = 0;
    let totalPaidEtb = 0;
    let totalPaidUsd = 0;
    let totalUnpaidEtb = 0;
    let totalUnpaidUsd = 0;
    let totalMaturedEtb = 0;
    let totalMaturedUsd = 0;
    let totalAccruedInterestEtb = 0;
    let totalAccruedInterestUsd = 0;
    let combinedCertifiedEtb = 0;
    let combinedPaidEtb = 0;
    let combinedUnpaidEtb = 0;
    let combinedMaturedEtb = 0;
    let combinedAccruedInterestEtb = 0;
    let combinedClaimableEtb = 0;
    let maturedIpcCount = 0;
    let totalIpcCount = 0;
    let unpaidIpcCount = 0;

    let totalConsultantInvoicesCount = 0;
    let totalConsultantUnpaidCount = 0;
    let totalConsultantUnpaidNetEtb = 0;
    let totalConsultantUnpaidGrossEtb = 0;
    let totalConsultantUnpaidUsd = 0;
    let combinedConsultantUnpaidEtb = 0;
    let totalConsultantMaturedCount = 0;
    let totalConsultantMaturedEtb = 0;
    let totalConsultantMaturedUsd = 0;
    let combinedConsultantMaturedEtb = 0;
    let projectsWithUnpaidConsultantCount = 0;

    const today = new Date();

    activeProjects.forEach(p => {
      const tracker = p.ipcTracker || [];
      const rate = p.usdExchangeRate || 28.0;
      const annualRate = p.annualInterestRate !== undefined ? p.annualInterestRate : 16.50;

      // Contractor IPCs
      tracker.forEach(item => {
        totalIpcCount++;
        const maturation = calculateIpcMaturation(item, annualRate, rate, today);

        const certEtb = item.certifiedEtb || 0;
        const certUsd = item.certifiedUsd || 0;

        totalCertifiedEtb += certEtb;
        totalCertifiedUsd += certUsd;
        combinedCertifiedEtb += certEtb + (certUsd * rate);

        totalPaidEtb += maturation.paidCertifiedEtb;
        totalPaidUsd += maturation.paidCertifiedUsd;
        combinedPaidEtb += maturation.paidCertifiedEtb + (maturation.paidCertifiedUsd * rate);

        totalUnpaidEtb += maturation.unpaidCertifiedEtb;
        totalUnpaidUsd += maturation.unpaidCertifiedUsd;
        combinedUnpaidEtb += maturation.unpaidCertifiedEtb + (maturation.unpaidCertifiedUsd * rate);

        if (!maturation.isFullyPaid) {
          unpaidIpcCount++;
        }

        // Check matured overdue (> 56 days) or interest accrued
        if (maturation.isOverdue) {
          maturedIpcCount++;
          totalMaturedEtb += maturation.unpaidCertifiedEtb;
          totalMaturedUsd += maturation.unpaidCertifiedUsd;
          combinedMaturedEtb += maturation.unpaidCertifiedEtb + (maturation.unpaidCertifiedUsd * rate);
        }
        if (maturation.accruedInterestEqvEtb > 0) {
          totalAccruedInterestEtb += maturation.accruedInterestEtb;
          totalAccruedInterestUsd += maturation.accruedInterestUsd;
          combinedAccruedInterestEtb += maturation.accruedInterestEqvEtb;
        }
      });

      // Supervision Consultant Invoices
      const cM = getProjectConsultantPaymentMetrics(p);
      totalConsultantInvoicesCount += cM.totalInvoicesCount;
      totalConsultantUnpaidCount += cM.unpaidCount;
      totalConsultantUnpaidNetEtb += cM.unpaidNetEtb;
      totalConsultantUnpaidGrossEtb += cM.unpaidGrossEtb;
      totalConsultantUnpaidUsd += cM.unpaidUsd;
      combinedConsultantUnpaidEtb += cM.combinedUnpaidEtb;

      totalConsultantMaturedCount += cM.maturedCount;
      totalConsultantMaturedEtb += cM.maturedNetEtb;
      totalConsultantMaturedUsd += cM.maturedUsd;
      combinedConsultantMaturedEtb += cM.combinedMaturedEtb;

      if (cM.unpaidCount > 0) {
        projectsWithUnpaidConsultantCount++;
      }
    });

    combinedClaimableEtb = combinedUnpaidEtb + combinedAccruedInterestEtb;

    return {
      totalCertifiedEtb,
      totalCertifiedUsd,
      totalPaidEtb,
      totalPaidUsd,
      totalUnpaidEtb,
      totalUnpaidUsd,
      totalMaturedEtb,
      totalMaturedUsd,
      totalAccruedInterestEtb,
      totalAccruedInterestUsd,
      combinedCertifiedEtb,
      combinedPaidEtb,
      combinedUnpaidEtb,
      combinedMaturedEtb,
      combinedAccruedInterestEtb,
      combinedClaimableEtb,
      maturedIpcCount,
      totalIpcCount,
      unpaidIpcCount,
      totalConsultantInvoicesCount,
      totalConsultantUnpaidCount,
      totalConsultantUnpaidNetEtb,
      totalConsultantUnpaidGrossEtb,
      totalConsultantUnpaidUsd,
      combinedConsultantUnpaidEtb,
      totalConsultantMaturedCount,
      totalConsultantMaturedEtb,
      totalConsultantMaturedUsd,
      combinedConsultantMaturedEtb,
      projectsWithUnpaidConsultantCount,
    };
  }, [rawGroupProjects]);

  // Derived bond guarantee statistics
  const bondStats = useMemo(() => {
    let totalBondsCount = 0;
    let totalBondsValue = 0;
    let validBondsCount = 0;
    let validBondsValue = 0;
    let expiredBondsCount = 0;
    let expiredBondsValue = 0;

    rawGroupProjects.forEach(p => {
      const bonds = p.bonds || [];
      bonds.forEach(b => {
        totalBondsCount++;
        const amt = b.amount || 0;
        totalBondsValue += amt;
        
        if (b.status === 'Valid' || (b.status && (b.status.toLowerCase().includes('recovered') || b.status.toLowerCase().includes('returned') || b.status.toLowerCase().includes('amortized')))) {
          validBondsCount++;
          validBondsValue += amt;
        } else if (b.status === 'Expired') {
          expiredBondsCount++;
          expiredBondsValue += amt;
        }
      });
    });

    return {
      totalBondsCount,
      totalBondsValue,
      validBondsCount,
      validBondsValue,
      expiredBondsCount,
      expiredBondsValue
    };
  }, [rawGroupProjects]);

  // Helper to calculate project payment metrics
  const getProjectPaymentMetrics = (p: Project) => {
    const isClosed = isProjectClosed(p.status);
    const tracker = p.ipcTracker || [];
    const rate = p.usdExchangeRate || 28.0;
    const today = new Date();

    let totalIpcs = tracker.length;
    let paidIpcs = 0;
    let unpaidIpcs = 0;
    let maturedIpcsCount = 0;

    let certEtb = 0;
    let certUsd = 0;
    let paidEtb = 0;
    let paidUsd = 0;
    let unpaidEtb = 0;
    let unpaidUsd = 0;
    let maturedEtb = 0;
    let maturedUsd = 0;
    let accruedInterestEtb = 0;
    let accruedInterestUsd = 0;
    let accruedInterestEqv = 0;

    const annualRate = p.annualInterestRate !== undefined ? p.annualInterestRate : 16.50;

    tracker.forEach(item => {
      const maturation = calculateIpcMaturation(item, annualRate, rate, today);

      certEtb += item.certifiedEtb || 0;
      certUsd += item.certifiedUsd || 0;

      paidEtb += maturation.paidCertifiedEtb;
      paidUsd += maturation.paidCertifiedUsd;

      unpaidEtb += maturation.unpaidCertifiedEtb;
      unpaidUsd += maturation.unpaidCertifiedUsd;

      if (maturation.isFullyPaid || isClosed) {
        paidIpcs++;
      } else {
        unpaidIpcs++;
        if (maturation.isOverdue && !isClosed) {
          maturedIpcsCount++;
          maturedEtb += maturation.unpaidCertifiedEtb;
          maturedUsd += maturation.unpaidCertifiedUsd;
        }
        if (maturation.accruedInterestEqvEtb > 0 && !isClosed) {
          accruedInterestEtb += maturation.accruedInterestEtb;
          accruedInterestUsd += maturation.accruedInterestUsd;
          accruedInterestEqv += maturation.accruedInterestEqvEtb;
        }
      }
    });

    if (isClosed) {
      maturedIpcsCount = 0;
      maturedEtb = 0;
      maturedUsd = 0;
      accruedInterestEtb = 0;
      accruedInterestUsd = 0;
      accruedInterestEqv = 0;
    }

    const combinedCertified = certEtb + (certUsd * rate);
    const combinedPaid = paidEtb + (paidUsd * rate);
    const combinedUnpaid = unpaidEtb + (unpaidUsd * rate);
    const combinedMatured = maturedEtb + (maturedUsd * rate);
    const combinedClaimable = combinedUnpaid + accruedInterestEqv;

    let statusLabel: 'Paid' | 'Pending' | 'Overdue' = 'Paid';
    let statusColor = 'bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-950/20 dark:text-emerald-400';
    if (!isClosed && maturedIpcsCount > 0) {
      statusLabel = 'Overdue';
      statusColor = 'bg-red-50 text-red-600 border-red-150 dark:bg-red-950/20 dark:text-red-400 animate-pulse';
    } else if (!isClosed && unpaidIpcs > 0) {
      statusLabel = 'Pending';
      statusColor = 'bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-950/20 dark:text-amber-400';
    }

    return {
      totalIpcs,
      paidIpcs,
      unpaidIpcs,
      maturedIpcsCount,
      certEtb,
      certUsd,
      paidEtb,
      paidUsd,
      unpaidEtb,
      unpaidUsd,
      maturedEtb,
      maturedUsd,
      accruedInterestEtb,
      accruedInterestUsd,
      accruedInterestEqv,
      combinedCertified,
      combinedPaid,
      combinedUnpaid,
      combinedMatured,
      combinedClaimable,
      statusLabel,
      statusColor
    };
  };

  // Derived supervision consultant personnel workload & status statistics across the group
  const supervisionStaffStats = useMemo(() => {
    let totalProjectsWithConsultant = 0;
    let totalPersonnelCount = 0;
    let activePersonnelCount = 0;
    let demobilizedPersonnelCount = 0;
    let onLeavePersonnelCount = 0;
    let keyPersonnelCount = 0;
    let activeKeyPersonnelCount = 0;
    let nonKeyPersonnelCount = 0;
    let subProfPersonnelCount = 0;
    let totalAllocatedMM = 0;
    let totalExpendedMM = 0;
    let totalInvoicedFeeEtb = 0;
    let totalPaidFeeEtb = 0;
    let residentEngineersCount = 0;

    rawGroupProjects.forEach(p => {
      const sc = p.supervisionConsultant;
      if (sc) {
        totalProjectsWithConsultant++;
        if (sc.residentEngineerName && sc.residentEngineerName.trim().length > 0) {
          residentEngineersCount++;
        }
        const personnel = sc.personnel || [];
        personnel.forEach(person => {
          totalPersonnelCount++;
          const status = person.status || 'Active';
          if (status === 'Active') {
            activePersonnelCount++;
          } else if (status === 'Demobilized') {
            demobilizedPersonnelCount++;
          } else {
            onLeavePersonnelCount++;
          }

          if (person.category === 'Key Personnel') {
            keyPersonnelCount++;
            if (status === 'Active') activeKeyPersonnelCount++;
          } else if (person.category === 'Non-Key Professional') {
            nonKeyPersonnelCount++;
          } else {
            subProfPersonnelCount++;
          }

          totalAllocatedMM += (person.manMonthsAllocated || 0);
          totalExpendedMM += (person.manMonthsExpended || 0);
        });

        const invoices = sc.invoices || [];
        invoices.forEach(inv => {
          totalInvoicedFeeEtb += (inv.grossAmountEtb || 0);
          if (inv.status === 'Paid') {
            totalPaidFeeEtb += (inv.grossAmountEtb || 0);
          }
        });
      }
    });

    const overallWorkloadPct = totalAllocatedMM > 0 ? (totalExpendedMM / totalAllocatedMM) * 100 : 0;
    const activeStaffPct = totalPersonnelCount > 0 ? (activePersonnelCount / totalPersonnelCount) * 100 : 0;

    return {
      totalProjectsWithConsultant,
      totalPersonnelCount,
      activePersonnelCount,
      demobilizedPersonnelCount,
      onLeavePersonnelCount,
      keyPersonnelCount,
      activeKeyPersonnelCount,
      nonKeyPersonnelCount,
      subProfPersonnelCount,
      totalAllocatedMM,
      totalExpendedMM,
      overallWorkloadPct,
      activeStaffPct,
      totalInvoicedFeeEtb,
      totalPaidFeeEtb,
      residentEngineersCount
    };
  }, [rawGroupProjects]);

  // Helper to calculate supervision staff metrics for an individual project
  const getProjectSupervisionStaffMetrics = (p: Project) => {
    const sc = p.supervisionConsultant;
    const firmName = sc?.firmName || p.consultant || 'Supervision Consultant JV';
    const reName = sc?.residentEngineerName || '';
    const personnel = sc?.personnel || [];
    const invoices = sc?.invoices || [];

    const totalStaff = personnel.length;
    const activeStaff = personnel.filter(x => (x.status || 'Active') === 'Active').length;
    const demobilizedStaff = personnel.filter(x => x.status === 'Demobilized').length;
    const onLeaveStaff = personnel.filter(x => x.status === 'On Leave' || x.status === 'Replaced').length;

    const keyStaff = personnel.filter(x => x.category === 'Key Personnel');
    const activeKeyStaff = keyStaff.filter(x => (x.status || 'Active') === 'Active').length;

    const allocatedMM = personnel.reduce((sum, x) => sum + (x.manMonthsAllocated || 0), 0);
    const expendedMM = personnel.reduce((sum, x) => sum + (x.manMonthsInput || (x as any).manMonthsExpended || 0), 0);
    const remainingMM = Math.max(0, allocatedMM - expendedMM);
    const workloadPct = allocatedMM > 0 ? Math.min(100, (expendedMM / allocatedMM) * 100) : 0;

    const totalInvoicedEtb = invoices.reduce((sum, inv) => sum + (inv.grossAmountEtb || 0), 0);
    const totalPaidEtb = invoices.filter(inv => inv.status === 'Paid').reduce((sum, inv) => sum + (inv.grossAmountEtb || 0), 0);

    let statusLabel: 'Fully Mobilized' | 'Key Roles Active' | 'Staffing Gaps' | 'Demobilized' | 'No Staff Assigned' = 'Fully Mobilized';
    let statusBadgeColor = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800';

    if (totalStaff === 0) {
      statusLabel = 'No Staff Assigned';
      statusBadgeColor = 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700';
    } else if (activeStaff === 0) {
      statusLabel = 'Demobilized';
      statusBadgeColor = 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    } else if (activeKeyStaff < keyStaff.length && keyStaff.length > 0) {
      statusLabel = 'Staffing Gaps';
      statusBadgeColor = 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800';
    } else if (activeStaff < totalStaff) {
      statusLabel = 'Key Roles Active';
      statusBadgeColor = 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-800';
    }

    return {
      firmName,
      reName,
      rePhone: sc?.residentEngineerPhone || '',
      reEmail: sc?.residentEngineerEmail || '',
      contractRef: sc?.contractRefNo || `ERA/SC/${p.id.substring(0, 8)}`,
      associationType: sc?.associationType || 'Joint Venture (JV)',
      personnel,
      invoices,
      totalStaff,
      activeStaff,
      demobilizedStaff,
      onLeaveStaff,
      keyStaffCount: keyStaff.length,
      activeKeyStaffCount: activeKeyStaff,
      allocatedMM,
      expendedMM,
      remainingMM,
      workloadPct,
      totalInvoicedEtb,
      totalPaidEtb,
      statusLabel,
      statusBadgeColor
    };
  };

  // Export to landscape-oriented PDF with beautiful grid formatting
  const handleExportPDF = () => {
    const doc = new jsPDF('l', 'pt', 'a4'); // Landscape A4 (841.89 pt x 595.28 pt)
    
    // Redirect helvetica to times for Times New Roman font support
    const originalSetFont = doc.setFont;
    (doc as any).setFont = function (this: any, fontName: string, fontStyle?: string, ...args: any[]) {
      const targetFont = fontName === 'helvetica' ? 'times' : fontName;
      return originalSetFont.call(this, targetFont, fontStyle, ...args);
    };

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    
    let curY = 115;
    let pageCount = 1;

    const drawHeaderFooter = () => {
      // Clean page border
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

      // Elegant gold / bronze colored accent header line
      doc.setDrawColor(194, 120, 3); // Gold primary accent
      doc.setLineWidth(3);
      doc.line(40, 25, pageWidth - 40, 25);

      // Official ERA Logo
      drawEraLogo(doc, 40, 28, 26, {
        withContainer: true,
        containerBg: [255, 255, 255],
        containerBorder: [226, 232, 240],
        borderRadius: 3
      });

      // Official Date Stamp Container (Top-Right, aligned with ERA Logo)
      const dsW = 130;
      const dsX = pageWidth - 40 - dsW;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(dsX, 28, dsW, 26, 3, 3, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(0, 0, 0);
      doc.text("OFFICIAL DATE STAMP", dsX + 6, 35);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(0, 0, 0);
      doc.text(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), dsX + 6, 43);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(0, 0, 0);
      doc.text(`TIME: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • OFFICIAL`, dsX + 6, 50);

      // Title & Metadata Block
      const maxTitleW = dsX - 72 - 12;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(0, 0, 0); // Black
      doc.text("ETHIOPIAN ROADS ADMINISTRATION (ERA)", 72, 40);
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(0, 0, 0); // Black
      const headerMetaStr = `CMS - CONTRACT MONITORING & EXECUTIVE REPORTING SYSTEM • GENERATOR: ${currentUserObj.username.toUpperCase()}`;
      const wrappedHeaderMeta = doc.splitTextToSize(headerMetaStr, maxTitleW);
      doc.text(wrappedHeaderMeta[0] || headerMetaStr, 72, 51);

      // Footer line
      doc.setLineWidth(0.75);
      doc.setDrawColor(200, 200, 200);
      doc.line(40, pageHeight - 40, pageWidth - 40, pageHeight - 40);

      // Header bottom divider line
      doc.line(40, 58, pageWidth - 40, 58);

      doc.setFontSize(7.5);
      doc.setTextColor(0, 0, 0);
      doc.text(`CONFIDENTIALITY CLAUSE: FOR OFFICIAL USE ONLY • INTERNAL ERA MANAGEMENT PERFORMANCE BRIEFING`, 40, pageHeight - 24);
      doc.text(`Page ${pageCount}`, pageWidth - 60, pageHeight - 24);
    };

    drawHeaderFooter();

    // Document Subject Headline
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(0, 0, 0); // Black
    const groupNameStr = selectedGroup === 'All' ? 'ALL GROUPINGS (COMBINED STATS)' : selectedGroup.toUpperCase();
    const groupLabelStr = 
      groupType === 'directorate' ? 'PROGRAM DIRECTORATE' : 
      groupType === 'pmo' ? 'PMO GROUP' :
      groupType === 'contractor' ? 'CONTRACTOR' : 'CONSULTANT';
    const headlineStr = `EXECUTIVE PERFORMANCE DOSSIER: ${groupLabelStr} • ${groupNameStr}`;
    const wrappedHeadline = doc.splitTextToSize(headlineStr, pageWidth - 80);
    doc.text(wrappedHeadline, 40, 85);

    // Decorative thin separator
    doc.setDrawColor(200, 200, 200);
    doc.setLineWidth(1);
    doc.line(40, 95, pageWidth - 40, 95);

    // Top Performance KPI Summary Blocks
    const cardWidth = (pageWidth - 80 - 30) / 4; 
    const cardY = 110;
    const cardHeight = 52;

    // KPI Card 1: Total Contracts
    doc.setFillColor(248, 250, 252);
    doc.rect(40, cardY, cardWidth, cardHeight, 'F');
    doc.setDrawColor(200, 200, 200);
    doc.rect(40, cardY, cardWidth, cardHeight, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(0, 0, 0);
    doc.text("TOTAL ACTIVE CONTRACTS", 48, cardY + 18);
    doc.setFontSize(14);
    doc.setTextColor(0, 0, 0);
    doc.text(`${stats.count}`, 48, cardY + 38);

    // KPI Card 2: Average Physical Progress
    doc.setFillColor(248, 250, 252);
    doc.rect(40 + cardWidth + 10, cardY, cardWidth, cardHeight, 'F');
    doc.rect(40 + cardWidth + 10, cardY, cardWidth, cardHeight, 'S');
    doc.setFontSize(7.5);
    doc.setTextColor(0, 0, 0);
    doc.text("AVG PHYSICAL PROGRESS", 40 + cardWidth + 18, cardY + 18);
    doc.setFontSize(14);
    doc.setTextColor(0, 0, 0);
    doc.text(`${stats.avgProgress.toFixed(2)}%`, 40 + cardWidth + 18, cardY + 38);

    // KPI Card 3: Aggregate Value
    doc.setFillColor(248, 250, 252);
    doc.rect(40 + (cardWidth + 10) * 2, cardY, cardWidth, cardHeight, 'F');
    doc.rect(40 + (cardWidth + 10) * 2, cardY, cardWidth, cardHeight, 'S');
    doc.setFontSize(7.5);
    doc.setTextColor(0, 0, 0);
    doc.text("AGGREGATE CONTRACT VALUE", 40 + (cardWidth + 10) * 2 + 8, cardY + 18);
    doc.setFontSize(10.5);
    doc.setTextColor(0, 0, 0);
    doc.text(`${stats.totalValue.toLocaleString(undefined, { maximumFractionDigits: 2 })} ETB`, 40 + (cardWidth + 10) * 2 + 8, cardY + 38);

    // KPI Card 4: Risks & Warnings
    doc.setFillColor(248, 250, 252);
    doc.rect(40 + (cardWidth + 10) * 3, cardY, cardWidth, cardHeight, 'F');
    doc.rect(40 + (cardWidth + 10) * 3, cardY, cardWidth, cardHeight, 'S');
    doc.setFontSize(7.5);
    doc.setTextColor(0, 0, 0);
    doc.text("EXPIRED/CRITICAL GUARANTEES", 40 + (cardWidth + 10) * 3 + 8, cardY + 18);
    doc.setFontSize(14);
    doc.setTextColor(0, 0, 0);
    doc.text(`${stats.warningCount} Alerts`, 40 + (cardWidth + 10) * 3 + 8, cardY + 38);

    curY = cardY + cardHeight + 25;

    // Detailed Projects Grid title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    doc.text("DETAILED CONTRACT PERFORMANCES", 40, curY);
    curY += 12;

    // Landscape Columns widths (Total A4 width: 841.89 pt, printable width: 761.89 pt)
    const colWidths = {
      name: 100,
      contractor: 95,
      consultant: 95,
      signDate: 55,
      startDate: 58,
      origComp: 60,
      revComp: 60,
      origAmount: 88,
      devisedAmount: 92,
      progress: 58.89
    };

    const colX = {
      name: 40,
      contractor: 40 + colWidths.name,
      consultant: 40 + colWidths.name + colWidths.contractor,
      signDate: 40 + colWidths.name + colWidths.contractor + colWidths.consultant,
      startDate: 40 + colWidths.name + colWidths.contractor + colWidths.consultant + colWidths.signDate,
      origComp: 40 + colWidths.name + colWidths.contractor + colWidths.consultant + colWidths.signDate + colWidths.startDate,
      revComp: 40 + colWidths.name + colWidths.contractor + colWidths.consultant + colWidths.signDate + colWidths.startDate + colWidths.origComp,
      origAmount: 40 + colWidths.name + colWidths.contractor + colWidths.consultant + colWidths.signDate + colWidths.startDate + colWidths.origComp + colWidths.revComp,
      devisedAmount: 40 + colWidths.name + colWidths.contractor + colWidths.consultant + colWidths.signDate + colWidths.startDate + colWidths.origComp + colWidths.revComp + colWidths.origAmount,
      progress: 40 + colWidths.name + colWidths.contractor + colWidths.consultant + colWidths.signDate + colWidths.startDate + colWidths.origComp + colWidths.revComp + colWidths.origAmount + colWidths.devisedAmount
    };

    const formatDateForPdf = (dateStr?: string) => {
      if (!dateStr) return 'N/A';
      try {
        const parts = dateStr.trim().split('-');
        if (parts.length === 3) {
          const y = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10) - 1;
          const d = parseInt(parts[2], 10);
          if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
            const dt = new Date(y, m, d);
            return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
          }
        }
        const dt = new Date(dateStr);
        if (isNaN(dt.getTime())) return dateStr;
        return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      } catch {
        return dateStr;
      }
    };

    const addDaysToDateForPdf = (startDateStr: string | undefined, daysToAdd: number): string => {
      if (!startDateStr) return 'N/A';
      try {
        let baseDate: Date;
        const parts = startDateStr.trim().split('-');
        if (parts.length === 3) {
          const y = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10) - 1;
          const d = parseInt(parts[2], 10);
          baseDate = new Date(y, m, d);
        } else {
          baseDate = new Date(startDateStr);
        }
        if (isNaN(baseDate.getTime())) return 'N/A';
        const targetDate = new Date(baseDate);
        targetDate.setDate(targetDate.getDate() + daysToAdd);
        return targetDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      } catch {
        return 'N/A';
      }
    };

    const safeSplitPdfText = (text: string, maxWidth: number, fontSize: number, fontStyle: 'normal' | 'bold' = 'normal'): string[] => {
      const raw = (text ?? '').toString().trim();
      if (!raw) return ['N/A'];
      doc.setFont('times', fontStyle);
      doc.setFontSize(fontSize);
      const limit = Math.max(12, maxWidth);
      const words = raw.split(/\s+/);
      const safeTokens: string[] = [];
      for (const word of words) {
        if (doc.getTextWidth(word) <= limit) {
          safeTokens.push(word);
        } else {
          let chunk = '';
          for (let i = 0; i < word.length; i++) {
            const candidate = chunk + word[i];
            if (doc.getTextWidth(candidate) > limit && chunk.length > 0) {
              safeTokens.push(chunk);
              chunk = word[i];
            } else {
              chunk = candidate;
            }
          }
          if (chunk) safeTokens.push(chunk);
        }
      }
      const splitLines: string[] = doc.splitTextToSize(safeTokens.join(' '), limit);
      const verifiedLines: string[] = [];
      for (const line of splitLines) {
        if (doc.getTextWidth(line) <= limit) {
          verifiedLines.push(line);
        } else {
          let chunk = '';
          for (let i = 0; i < line.length; i++) {
            const candidate = chunk + line[i];
            if (doc.getTextWidth(candidate) > limit && chunk.length > 0) {
              verifiedLines.push(chunk);
              chunk = line[i];
            } else {
              chunk = candidate;
            }
          }
          if (chunk) verifiedLines.push(chunk);
        }
      }
      return verifiedLines.length > 0 ? verifiedLines : ['N/A'];
    };

    const drawTableHeader = (y: number) => {
      const headerNameLines = safeSplitPdfText("PROJECT NAME", colWidths.name - 6, 7.5, 'bold');
      const headerContractorLines = safeSplitPdfText("CONTRACTOR", colWidths.contractor - 6, 7.5, 'bold');
      const headerConsultantLines = safeSplitPdfText("CONSULTANT", colWidths.consultant - 6, 7.5, 'bold');
      const headerSignLines = safeSplitPdfText("SIGNING DATE", colWidths.signDate - 6, 7.5, 'bold');
      const headerStartLines = safeSplitPdfText("COMMENCEMENT DATE", colWidths.startDate - 6, 7.5, 'bold');
      const headerOrigCompLines = safeSplitPdfText("ORIGINAL COMPLETION", colWidths.origComp - 6, 7.5, 'bold');
      const headerRevCompLines = safeSplitPdfText("REVISED COMPLETION", colWidths.revComp - 6, 7.5, 'bold');
      const headerOrigAmtLines = safeSplitPdfText("ORIGINAL CONTRACT AMOUNT (ETB)", colWidths.origAmount - 6, 7.5, 'bold');
      const headerDevisedAmtLines = safeSplitPdfText("DEVISED CONTRACT AMOUNT (ETB)", colWidths.devisedAmount - 6, 7.5, 'bold');
      const headerProgressLines = safeSplitPdfText("PROGRESS (%)", colWidths.progress - 6, 7.5, 'bold');

      const maxHeaderLines = Math.max(
        headerNameLines.length,
        headerContractorLines.length,
        headerConsultantLines.length,
        headerSignLines.length,
        headerStartLines.length,
        headerOrigCompLines.length,
        headerRevCompLines.length,
        headerOrigAmtLines.length,
        headerDevisedAmtLines.length,
        headerProgressLines.length
      );
      const headerHeight = maxHeaderLines * 9.5 + 10;

      doc.setFillColor(15, 23, 42); // slate-900 (professional navy dark)
      doc.rect(40, y, pageWidth - 80, headerHeight, 'F');

      doc.setFont('times', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);

      const drawCellLines = (lines: string[], x: number) => {
        const startY = y + (headerHeight - (lines.length * 9.5)) / 2 + 7;
        lines.forEach((line, idx) => {
          doc.text(line, x + 3, startY + idx * 9.5);
        });
      };

      drawCellLines(headerNameLines, colX.name);
      drawCellLines(headerContractorLines, colX.contractor);
      drawCellLines(headerConsultantLines, colX.consultant);
      drawCellLines(headerSignLines, colX.signDate);
      drawCellLines(headerStartLines, colX.startDate);
      drawCellLines(headerOrigCompLines, colX.origComp);
      drawCellLines(headerRevCompLines, colX.revComp);
      drawCellLines(headerOrigAmtLines, colX.origAmount);
      drawCellLines(headerDevisedAmtLines, colX.devisedAmount);
      drawCellLines(headerProgressLines, colX.progress);

      // Header border line
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(1);
      doc.line(40, y, pageWidth - 40, y);
      doc.line(40, y + headerHeight, pageWidth - 40, y + headerHeight);
      doc.line(40, y, 40, y + headerHeight);
      doc.line(pageWidth - 40, y, pageWidth - 40, y + headerHeight);

      doc.line(colX.contractor, y, colX.contractor, y + headerHeight);
      doc.line(colX.consultant, y, colX.consultant, y + headerHeight);
      doc.line(colX.signDate, y, colX.signDate, y + headerHeight);
      doc.line(colX.startDate, y, colX.startDate, y + headerHeight);
      doc.line(colX.origComp, y, colX.origComp, y + headerHeight);
      doc.line(colX.revComp, y, colX.revComp, y + headerHeight);
      doc.line(colX.origAmount, y, colX.origAmount, y + headerHeight);
      doc.line(colX.devisedAmount, y, colX.devisedAmount, y + headerHeight);
      doc.line(colX.progress, y, colX.progress, y + headerHeight);

      return headerHeight;
    };

    const initialHeaderHeight = drawTableHeader(curY);
    curY += initialHeaderHeight;

    processedProjects.forEach((p, idx) => {
      const nameText = p.name || 'Untitled Project';
      const contractorText = p.contractor || 'N/A';
      const consultantText = p.consultant || 'N/A';

      const nameLines = safeSplitPdfText(nameText, colWidths.name - 6, 8.5, 'bold');
      const contractorLines = safeSplitPdfText(contractorText, colWidths.contractor - 6, 8, 'normal');
      const consultantLines = safeSplitPdfText(consultantText, colWidths.consultant - 6, 8, 'normal');

      const signDateText = formatDateForPdf(p.signDate);
      const startDateText = formatDateForPdf(p.startDate);

      const origOffsetDays = (p.origDays || 0) > 0 ? (p.origDays || 0) - 1 : 0;
      const revOffsetDays = origOffsetDays + (p.eotDays || 0) + (p.interimEotDays || 0);
      const origCompDateText = p.startDate ? addDaysToDateForPdf(p.startDate, origOffsetDays) : 'N/A';
      const revCompDateText = p.startDate ? addDaysToDateForPdf(p.startDate, revOffsetDays) : 'N/A';

      const signLines = safeSplitPdfText(signDateText, colWidths.signDate - 6, 8, 'normal');
      const startLines = safeSplitPdfText(startDateText, colWidths.startDate - 6, 8, 'normal');
      const origCompLines = safeSplitPdfText(origCompDateText, colWidths.origComp - 6, 8, 'normal');
      const revCompLines = safeSplitPdfText(revCompDateText, colWidths.revComp - 6, 8, 'bold');

      const origValNum = p.origAmount ? Math.round(p.origAmount * 1_000_000) : 0;
      const varVal = (p.variation || 0) > 10000 ? (p.variation || 0) : ((p.variation || 0) * 1_000_000);
      const devisedValNum = p.origAmount ? Math.round((p.origAmount * 1_000_000) + varVal) : 0;

      const origAmountText = origValNum ? `${origValNum.toLocaleString()} ETB` : 'N/A';
      const devisedAmountText = devisedValNum ? `${devisedValNum.toLocaleString()} ETB` : 'N/A';

      const origAmountLines = safeSplitPdfText(origAmountText, colWidths.origAmount - 6, 8, 'normal');
      const devisedAmountLines = safeSplitPdfText(devisedAmountText, colWidths.devisedAmount - 6, 8, 'bold');

      const progVal = p.physicalProgress || 0;
      const progText = `${progVal.toFixed(2)}%`;
      const progLines = safeSplitPdfText(progText, colWidths.progress - 6, 8.5, 'bold');

      // Pre-calculate cells heights with line spacing
      const nameHeight = nameLines.length * 9.5 + 10;
      const contractorHeight = contractorLines.length * 9.5 + 10;
      const consultantHeight = consultantLines.length * 9.5 + 10;
      const signHeight = signLines.length * 9.5 + 10;
      const startHeight = startLines.length * 9.5 + 10;
      const origCompHeight = origCompLines.length * 9.5 + 10;
      const revCompHeight = revCompLines.length * 9.5 + 10;
      const origAmtHeight = origAmountLines.length * 9.5 + 10;
      const devisedAmtHeight = devisedAmountLines.length * 9.5 + 10;
      const progressHeight = progLines.length * 9.5 + 10;

      const rowHeight = Math.max(
        nameHeight, contractorHeight, consultantHeight, signHeight,
        startHeight, origCompHeight, revCompHeight, origAmtHeight,
        devisedAmtHeight, progressHeight, 32
      );

      // Prevent overflow, add new page with header
      if (curY + rowHeight > pageHeight - 55) {
        doc.addPage();
        pageCount++;
        curY = 60;
        drawHeaderFooter();
        const headerH = drawTableHeader(curY);
        curY += headerH;
      }

      // Zebra striping background
      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 252);
      } else {
        doc.setFillColor(255, 255, 255);
      }
      doc.rect(40, curY, pageWidth - 80, rowHeight, 'F');
      
      // Draw cells background borders
      doc.setDrawColor(203, 213, 225); // slate-300
      doc.setLineWidth(1);
      doc.rect(40, curY, pageWidth - 80, rowHeight, 'S');

      // Draw columns vertical grid lines
      doc.line(colX.contractor, curY, colX.contractor, curY + rowHeight);
      doc.line(colX.consultant, curY, colX.consultant, curY + rowHeight);
      doc.line(colX.signDate, curY, colX.signDate, curY + rowHeight);
      doc.line(colX.startDate, curY, colX.startDate, curY + rowHeight);
      doc.line(colX.origComp, curY, colX.origComp, curY + rowHeight);
      doc.line(colX.revComp, curY, colX.revComp, curY + rowHeight);
      doc.line(colX.origAmount, curY, colX.origAmount, curY + rowHeight);
      doc.line(colX.devisedAmount, curY, colX.devisedAmount, curY + rowHeight);
      doc.line(colX.progress, curY, colX.progress, curY + rowHeight);

      // 1. Render Project Name
      doc.setFont('times', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      let yOffsetN = curY + 12;
      nameLines.forEach((line: string) => {
        doc.text(line, colX.name + 3, yOffsetN);
        yOffsetN += 9.5;
      });

      // 2. Render Contractor Name
      doc.setFont('times', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      let yOffsetContr = curY + 12;
      contractorLines.forEach((line: string) => {
        doc.text(line, colX.contractor + 3, yOffsetContr);
        yOffsetContr += 9.5;
      });

      // 3. Render Consultant Name
      let yOffsetConsult = curY + 12;
      consultantLines.forEach((line: string) => {
        doc.text(line, colX.consultant + 3, yOffsetConsult);
        yOffsetConsult += 9.5;
      });

      // 4. Render Signing Date
      let yOffsetSign = curY + 12;
      signLines.forEach((line: string) => {
        doc.text(line, colX.signDate + 3, yOffsetSign);
        yOffsetSign += 9.5;
      });

      // 5. Render Commencement Date
      let yOffsetStart = curY + 12;
      startLines.forEach((line: string) => {
        doc.text(line, colX.startDate + 3, yOffsetStart);
        yOffsetStart += 9.5;
      });

      // 6. Render Original Completion Date
      let yOffsetOrigComp = curY + 12;
      origCompLines.forEach((line: string) => {
        doc.text(line, colX.origComp + 3, yOffsetOrigComp);
        yOffsetOrigComp += 9.5;
      });

      // 7. Render Revised Completion Date
      doc.setFont('times', 'bold');
      doc.setTextColor(30, 41, 59);
      let yOffsetRevComp = curY + 12;
      revCompLines.forEach((line: string) => {
        doc.text(line, colX.revComp + 3, yOffsetRevComp);
        yOffsetRevComp += 9.5;
      });

      // 8. Render Original Contract Amount
      doc.setFont('times', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      let yOffsetOrigAmt = curY + 12;
      origAmountLines.forEach((line: string) => {
        doc.text(line, colX.origAmount + 3, yOffsetOrigAmt);
        yOffsetOrigAmt += 9.5;
      });

      // 9. Render Devised Contract Amount
      doc.setFont('times', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      let yOffsetDevisedAmt = curY + 12;
      devisedAmountLines.forEach((line: string) => {
        doc.text(line, colX.devisedAmount + 3, yOffsetDevisedAmt);
        yOffsetDevisedAmt += 9.5;
      });

      // 10. Render Physical Progress in % (Text only, NO graph / NO bar)
      doc.setFont('times', 'bold');
      doc.setFontSize(8.5);
      if (progVal < 15) {
        doc.setTextColor(220, 38, 38);
      } else if (progVal < 45) {
        doc.setTextColor(217, 119, 6);
      } else {
        doc.setTextColor(22, 163, 74);
      }
      
      let yOffsetP = curY + 12;
      progLines.forEach((line: string) => {
        doc.text(line, colX.progress + 3, yOffsetP);
        yOffsetP += 9.5;
      });

      curY += rowHeight;
    });

    // Final Page Sign-off section
    if (curY + 90 > pageHeight - 55) {
      doc.addPage();
      pageCount++;
      curY = 60;
      drawHeaderFooter();
    }

    curY = drawUniversalSignatureBlock(doc, curY, 'p');

    // Ensure page counts are correct in footer for all pages
    for (let j = 1; j <= pageCount; j++) {
      doc.setPage(j);
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`Page ${j} of ${pageCount}`, pageWidth - 60, pageHeight - 24);
    }

    doc.save(`ERA_Performance_Dossier_${groupType}_${selectedGroup.replace(/\s+/g, '_')}.pdf`);
  };

  // Export beautifully formatted CSV file
  const handleExportCSV = () => {
    const csvHeaders = [
      'Project Name',
      'Client',
      'Consultant Engineer',
      'Contractor',
      'Contract Signing Date',
      'Commencement Date',
      'Program Directorate',
      'PMO Grouping',
      'Road Classification',
      'Contract Type (DB/DBB)',
      'Project Length (KM)',
      'Physical Progress (%)',
      'Original Completion Date',
      'Revised Completion Date',
      'Original Contract Value (ETB)',
      'Revised Contract Value (ETB)',
      'Extension of Time (EOT Days)',
      'Expired Guarantees Count'
    ];

    const formatDateForCSV = (dateStr: string) => {
      if (!dateStr) return '';
      try {
        const parts = dateStr.split('-');
        if (parts.length === 3) {
          const y = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10);
          const d = parseInt(parts[2], 10);
          if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
            return `${m}/${d}/${y}`;
          }
        }
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return dateStr;
        return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
      } catch {
        return dateStr;
      }
    };

    const addDaysToStartDate = (startDateStr: string, daysToAdd: number): string => {
      if (!startDateStr) return '';
      try {
        const parts = startDateStr.split('T')[0].split('-');
        if (parts.length === 3) {
          const y = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10) - 1;
          const d = parseInt(parts[2], 10);
          const targetDate = new Date(y, m, d + daysToAdd);
          return `${targetDate.getMonth() + 1}/${targetDate.getDate()}/${targetDate.getFullYear()}`;
        } else {
          const targetDate = new Date(startDateStr);
          targetDate.setDate(targetDate.getDate() + daysToAdd);
          return `${targetDate.getMonth() + 1}/${targetDate.getDate()}/${targetDate.getFullYear()}`;
        }
      } catch {
        return '';
      }
    };

    const rows = processedProjects.map(p => {
      const expiredBondsCount = (p.bonds || []).filter(b => {
        if (b.status && (b.status.toLowerCase().includes('recovered') || b.status.toLowerCase().includes('returned') || b.status.toLowerCase().includes('amortized') || b.status === 'N/A')) return false;
        if (b.status === 'Expired') return true;
        if (b.expireDate) {
          try { return new Date(b.expireDate) < new Date(); } catch { return false; }
        }
        return false;
      }).length;
      const origOffsetDays = (p.origDays || 0) > 0 ? (p.origDays || 0) - 1 : 0;
      const revOffsetDays = origOffsetDays + (p.eotDays || 0) + (p.interimEotDays || 0);

      // Date calculations
      let origCompletionDate = '';
      let revisedCompletionDate = '';
      if (p.startDate) {
        origCompletionDate = addDaysToStartDate(p.startDate, origOffsetDays);
        revisedCompletionDate = addDaysToStartDate(p.startDate, revOffsetDays);
      }

      const origVal = p.origAmount ? Math.round(p.origAmount * 1_000_000) : 0;
      const varVal = (p.variation || 0) > 10000 ? (p.variation || 0) : ((p.variation || 0) * 1_000_000);
      const revisedVal = p.origAmount ? Math.round((p.origAmount * 1_000_000) + varVal) : 0;

      return [
        p.name || 'Untitled Project',
        p.client || 'N/A',
        p.consultant || 'N/A',
        p.contractor || 'N/A',
        formatDateForCSV(p.signDate),
        formatDateForCSV(p.startDate),
        p.programDirectorate || 'Southern',
        p.pmo || 'PMO 1',
        p.classification || 'DS-4',
        p.contractType || 'DBB',
        p.lengthKm !== undefined && p.lengthKm !== null && p.lengthKm > 0 ? p.lengthKm : '',
        p.physicalProgress !== undefined ? p.physicalProgress : 0,
        origCompletionDate,
        revisedCompletionDate,
        origVal,
        revisedVal,
        p.eotDays || 0,
        expiredBondsCount
      ];
    });

    const csvContent = [
      csvHeaders.join(','),
      ...rows.map(row => row.map(v => {
        const cellString = String(v === null || v === undefined ? '' : v).replace(/"/g, '""');
        return cellString.includes(',') || cellString.includes('\n') || cellString.includes('"') 
          ? `"${cellString}"` 
          : cellString;
      }).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `ERA_Performance_Data_${groupType}_${selectedGroup.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export beautiful Project Compliance & Performance Audit Report (PDF)
  const handleExportAuditPDF = (sectionsOverride?: typeof auditPdfSections) => {
    const pdfSections = sectionsOverride || auditPdfSections;
    const doc = new jsPDF('l', 'pt', 'a4'); // Landscape A4 (841.89 pt x 595.28 pt)
    
    // Redirect helvetica to times for Times New Roman font support
    const originalSetFont = doc.setFont;
    (doc as any).setFont = function (this: any, fontName: string, fontStyle?: string, ...args: any[]) {
      const targetFont = fontName === 'helvetica' ? 'times' : fontName;
      return originalSetFont.call(this, targetFont, fontStyle, ...args);
    };

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const isConsultantAudit = groupType === 'consultant' || auditPerspective === 'consultant';
    const hasPartIContent = Boolean(pdfSections.kpiSummary || pdfSections.methodology || pdfSections.summaryMatrix);
    
    let curY = 110;
    let pageCount = 1;

    const drawHeaderFooter = () => {
      // Clean page border
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

      // Elegant Crimson / Indigo Audit Accent line
      doc.setDrawColor(isConsultantAudit ? 99 : 220, isConsultantAudit ? 102 : 38, isConsultantAudit ? 241 : 38); // Indigo/Red compliance accent
      doc.setLineWidth(3);
      doc.line(40, 25, pageWidth - 40, 25);

      // Official ERA Logo
      drawEraLogo(doc, 40, 28, 26, {
        withContainer: true,
        containerBg: [255, 255, 255],
        containerBorder: [226, 232, 240],
        borderRadius: 3
      });

      // Official Date Stamp Container (Top-Right, aligned with ERA Logo)
      const dsW2 = 130;
      const dsX2 = pageWidth - 40 - dsW2;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(dsX2, 28, dsW2, 26, 3, 3, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text("OFFICIAL DATE STAMP", dsX2 + 6, 35);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), dsX2 + 6, 43);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`TIME: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • OFFICIAL`, dsX2 + 6, 50);

      // Title & Metadata Block
      const maxTitleW2 = dsX2 - 72 - 12;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text("ETHIOPIAN ROADS ADMINISTRATION (ERA) • AUDITING OFFICE", 72, 40);
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139); // slate-500
      const auditMetaStr = `CMS - ${isConsultantAudit ? 'SUPERVISION CONSULTANT PERFORMANCE & QUALITY OVERSIGHT' : 'CONTRACT COMPLIANCE & PERFORMANCE AUDIT'} BOARD • AUDITOR: ${currentUserObj.username.toUpperCase()}`;
      const wrappedAuditMeta = doc.splitTextToSize(auditMetaStr, maxTitleW2);
      doc.text(wrappedAuditMeta[0] || auditMetaStr, 72, 51);

      // Footer line
      doc.setLineWidth(0.75);
      doc.setDrawColor(203, 213, 225); // slate-300
      doc.line(40, pageHeight - 40, pageWidth - 40, pageHeight - 40);

      // Header bottom divider line
      doc.line(40, 58, pageWidth - 40, 58);

      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184); // slate-400
      doc.text(`CONFIDENTIALITY CLAUSE: RESTRICTED TO GOVERNANCE & PROJECT MANAGEMENT AUDIT TEAMS ONLY`, 40, pageHeight - 24);
      doc.text(`Page ${pageCount}`, pageWidth - 60, pageHeight - 24);
    };

    drawHeaderFooter();

    // Document Subject Headline
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(isConsultantAudit ? 67 : 185, isConsultantAudit ? 56 : 28, isConsultantAudit ? 202 : 28); // Indigo/Red
    const groupNameStr = selectedGroup === 'All' ? 'ALL GROUPINGS (COMBINED STATS)' : selectedGroup.toUpperCase();
    const groupLabelStr = 
      groupType === 'directorate' ? 'PROGRAM DIRECTORATE' : 
      groupType === 'pmo' ? 'PMO GROUP' :
      groupType === 'contractor' ? 'CONTRACTOR' : 'CONSULTANT';
    const cohortTitle = isConsultantAudit && consultantCohortFilter === 'sole' 
      ? ' [SOLE CONSULTANTS]' 
      : isConsultantAudit && consultantCohortFilter === 'jv' 
        ? ' [JOINT VENTURE (JV) CONSORTIA]' 
        : '';
    const headlineStr = isConsultantAudit 
      ? `SUPERVISION CONSULTANT COMPLIANCE & PERFORMANCE AUDIT REPORT${cohortTitle}: ${groupLabelStr} • ${groupNameStr}`
      : `PROJECT COMPLIANCE & PERFORMANCE AUDIT REPORT: ${groupLabelStr} • ${groupNameStr}`;
    const wrappedHeadline = doc.splitTextToSize(headlineStr, pageWidth - 80);
    doc.text(wrappedHeadline, 40, 85);

    // Decorative thin separator
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(1);
    doc.line(40, 95, pageWidth - 40, 95);

    // Top Compliance KPI Summary Blocks
    const cardWidth = (pageWidth - 80 - 30) / 4; 
    const cardY = curY;
    const cardHeight = 52;

    if (pdfSections.kpiSummary) {
    if (isConsultantAudit) {
      // Consultant KPI Card 1: Audited Projects Count
      doc.setFillColor(238, 242, 255); // soft indigo
      doc.rect(40, cardY, cardWidth, cardHeight, 'F');
      doc.setDrawColor(199, 210, 254);
      doc.rect(40, cardY, cardWidth, cardHeight, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(67, 56, 202);
      const card1Title = consultantCohortFilter === 'sole' 
        ? "SOLE CONSULTANTS" 
        : consultantCohortFilter === 'jv' 
          ? "JV CONSORTIA" 
          : "SUPERVISED CONTRACTS";
      doc.text(card1Title, 48, cardY + 18);
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(`${processedProjects.length} Active`, 48, cardY + 38);

      // Consultant KPI Card 2: Avg Consultant Score & Rating
      doc.setFillColor(248, 250, 252);
      doc.rect(40 + cardWidth + 10, cardY, cardWidth, cardHeight, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.rect(40 + cardWidth + 10, cardY, cardWidth, cardHeight, 'S');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text("AVG CONSULTANT PERFORMANCE", 40 + cardWidth + 18, cardY + 18);
      doc.setFontSize(13);
      if (consultantAuditStats.avgScore >= 90) {
        doc.setTextColor(22, 163, 74); // green
      } else if (consultantAuditStats.avgScore >= 75) {
        doc.setTextColor(37, 99, 235); // blue
      } else if (consultantAuditStats.avgScore >= 60) {
        doc.setTextColor(217, 119, 6); // amber
      } else if (consultantAuditStats.avgScore >= 50) {
        doc.setTextColor(234, 88, 12); // orange
      } else {
        doc.setTextColor(220, 38, 38); // red
      }
      const pdfGradeStr = consultantAuditStats.groupGradeThreshold.grade.replace('Grade ', '').trim();
      doc.text(`${consultantAuditStats.avgScore.toFixed(1)}% (Grade ${pdfGradeStr})`, 40 + cardWidth + 18, cardY + 38);

      // Consultant KPI Card 3: Submittal SLA Compliance
      doc.setFillColor(248, 250, 252);
      doc.rect(40 + (cardWidth + 10) * 2, cardY, cardWidth, cardHeight, 'F');
      doc.rect(40 + (cardWidth + 10) * 2, cardY, cardWidth, cardHeight, 'S');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text("SUBMITTAL SLA ON-TIME RATE", 40 + (cardWidth + 10) * 2 + 8, cardY + 18);
      doc.setFontSize(13);
      if (consultantAuditStats.avgSlaRate >= 80) {
        doc.setTextColor(22, 163, 74);
      } else if (consultantAuditStats.avgSlaRate >= 60) {
        doc.setTextColor(217, 119, 6);
      } else {
        doc.setTextColor(220, 38, 38);
      }
      doc.text(`${consultantAuditStats.avgSlaRate.toFixed(1)}% (${consultantAuditStats.avgTurnaroundDays}d avg)`, 40 + (cardWidth + 10) * 2 + 8, cardY + 38);

      // Consultant KPI Card 4: Key Personnel Mobilization
      doc.setFillColor(248, 250, 252);
      doc.rect(40 + (cardWidth + 10) * 3, cardY, cardWidth, cardHeight, 'F');
      doc.rect(40 + (cardWidth + 10) * 3, cardY, cardWidth, cardHeight, 'S');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text("STAFF MOBILIZATION RATE", 40 + (cardWidth + 10) * 3 + 8, cardY + 18);
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text(`${consultantAuditStats.mobilizationRatePct}% (${consultantAuditStats.activeKeyStaff} Experts)`, 40 + (cardWidth + 10) * 3 + 8, cardY + 38);
    } else {
      // KPI Card 1: Audited Projects Count
      doc.setFillColor(254, 242, 242); // very soft red
      doc.rect(40, cardY, cardWidth, cardHeight, 'F');
      doc.setDrawColor(252, 165, 165);
      doc.rect(40, cardY, cardWidth, cardHeight, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(185, 28, 28);
      doc.text("TOTAL AUDITED PROJECTS", 48, cardY + 18);
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(`${processedProjects.length} Active`, 48, cardY + 38);

      // KPI Card 2: Group Avg Compliance Score
      doc.setFillColor(248, 250, 252);
      doc.rect(40 + cardWidth + 10, cardY, cardWidth, cardHeight, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.rect(40 + cardWidth + 10, cardY, cardWidth, cardHeight, 'S');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text("AVG COMPLIANCE SCORE", 40 + cardWidth + 18, cardY + 18);
      doc.setFontSize(14);
      if (auditStats.avgScore >= 75) {
        doc.setTextColor(22, 163, 74); // green
      } else if (auditStats.avgScore >= 60) {
        doc.setTextColor(217, 119, 6); // amber
      } else {
        doc.setTextColor(220, 38, 38); // red
      }
      doc.text(`${auditStats.avgScore.toFixed(2)}%`, 40 + cardWidth + 18, cardY + 38);

      // KPI Card 3: Behind Schedule Rate
      doc.setFillColor(248, 250, 252);
      doc.rect(40 + (cardWidth + 10) * 2, cardY, cardWidth, cardHeight, 'F');
      doc.rect(40 + (cardWidth + 10) * 2, cardY, cardWidth, cardHeight, 'S');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text("SCHEDULE SLIPPAGE RATE", 40 + (cardWidth + 10) * 2 + 8, cardY + 18);
      doc.setFontSize(14);
      if (auditStats.behindSchedulePct > 35) {
        doc.setTextColor(220, 38, 38);
      } else {
        doc.setTextColor(15, 23, 42);
      }
      doc.text(`${auditStats.behindSchedulePct.toFixed(2)}% Delay`, 40 + (cardWidth + 10) * 2 + 8, cardY + 38);

      // KPI Card 4: Risks & Warnings
      doc.setFillColor(248, 250, 252);
      doc.rect(40 + (cardWidth + 10) * 3, cardY, cardWidth, cardHeight, 'F');
      doc.rect(40 + (cardWidth + 10) * 3, cardY, cardWidth, cardHeight, 'S');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text("GUARANTEE & RISK TRIGGERS", 40 + (cardWidth + 10) * 3 + 8, cardY + 18);
      doc.setFontSize(13);
      doc.setTextColor(220, 38, 38); // red
      doc.text(`${auditStats.totalExpiredBonds} Exp. / ${auditStats.totalCriticalRisks} Crit.`, 40 + (cardWidth + 10) * 3 + 8, cardY + 38);
    }

    curY = cardY + cardHeight + 20;
    }

    // Render Compliance Rating Weightage Explanation Box
    if (pdfSections.methodology) {
    const methBoxH = isConsultantAudit ? 32 : 36;
    doc.setFillColor(248, 250, 252);
    doc.rect(40, curY, pageWidth - 80, methBoxH, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(40, curY, pageWidth - 80, methBoxH, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text(
      isConsultantAudit 
        ? "SUPERVISION CONSULTANT COMPLIANCE & PERFORMANCE AUDIT SCORING WEIGHTS & PENALTY METHODOLOGY"
        : "COMPLIANCE RATING WEIGHT DISTRIBUTION & BREACH PENALTY METHODOLOGY", 
      48, 
      curY + 10
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(71, 85, 105);
    if (isConsultantAudit) {
      const nc = normalizeConsultantScoringWeights(consultantWeights);
      doc.text(
        `• SLA (${nc.sla}%) • Staff (${nc.staff}%) • IPC (${nc.ipc}%) • Claims (${nc.claims}%) • Quality/WIR (${nc.quality}%) • Cost Overrun (${nc.costOverrun}%) • Time Overrun (${nc.timeOverrun}%) • Elapsed Time (${nc.elapsedTime}%) • FIDIC (${nc.fidicCompliance}%)`, 48, curY + 18
      );
      doc.text(
        "• Cost: <5%=100%, 5-10%=75%, 10-15%=50%, >15%=0% | Time: <=10%=100%, 10-20%=50%, >20%=0% | Prog/Elapsed: 0%→0%, 100%→100% linear | Scale: A(90-100%) B(75-89%) C(60-74%) D(50-59%) Failed(<50%)", 48, curY + 25.5
      );
    } else {
      const nw = normalizeContractorScoringWeights(contractorWeights);
      const g3s = normalizeContractorGroup3SubWeights(nw.group3SubWeights);
      doc.text(
        `• G1 Linear Progress (${nw.scheduleProgress}%) • G2 EVM: CPI/SPI (${nw.evmPerformance}%) • G3 Resource Mob. (${nw.resourceRisk}%) • G4 QA/QC KPI (${nw.qaQc}%) • G5 Perf. Overrun (${nw.costTimeCompliance}%: Time ${g3s.timeOverrun}% / Cost ${g3s.costOverrun}% / Elapsed ${g3s.elapsedTime}%) • G6 KPIs (${nw.kpisGovernance}%)`, 48, curY + 17.5
      );
      doc.text(
        "• Scoring Rules: EVM >=1.00=100% (<1.00 proportional down to 0% at <=0.00) | Cost Overrun: <5%=100%, 5-10%=75%, 10-15%=50%, >15%=0% | Time Overrun: <=10%=100%, 10-20%=50%, >20%=0% | Prog/Elapsed: 0%→0% to 100%→100% linear", 48, curY + 24.5
      );
      doc.text(
        "• Breaches (expired bonds/insurance, critical/overdue NCRs, idle fleet, overrun breaches) are explicitly deducted per criterion.   • Grade Scale: A(>=90%) | B(75-89%) | C(60-74%) | D(45-59%) | F(<45%)", 48, curY + 31.5
      );
    }

    curY += methBoxH + 10;
    }

    // Detailed Projects Grid title
    if (pdfSections.summaryMatrix) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    doc.text(isConsultantAudit ? "SUPERVISION CONSULTANT PERFORMANCE & COMPLIANCE MATRIX" : "COMPLIANCE AUDIT MATRIX BY PROJECT", 40, curY);
    curY += 12;

    // Landscape Columns widths (Total A4 width: 841.89 pt, printable width: 761.89 pt)
    const colWidths = isConsultantAudit ? {
      name: 125,
      consultant_re: 145,
      staffing: 115,
      sla_turnaround: 125,
      ipc_claims: 125,
      score_rating: 126.89
    } : {
      name: 115,
      contract_details: 130,
      schedule: 125,
      evm: 92,
      linear: 115,
      bonds_risks: 96,
      score_rating: 88.89
    };

    const colX = isConsultantAudit ? {
      name: 40,
      consultant_re: 40 + (colWidths as any).name,
      staffing: 40 + (colWidths as any).name + (colWidths as any).consultant_re,
      sla_turnaround: 40 + (colWidths as any).name + (colWidths as any).consultant_re + (colWidths as any).staffing,
      ipc_claims: 40 + (colWidths as any).name + (colWidths as any).consultant_re + (colWidths as any).staffing + (colWidths as any).sla_turnaround,
      score_rating: 40 + (colWidths as any).name + (colWidths as any).consultant_re + (colWidths as any).staffing + (colWidths as any).sla_turnaround + (colWidths as any).ipc_claims
    } : {
      name: 40,
      contract_details: 40 + (colWidths as any).name,
      schedule: 40 + (colWidths as any).name + (colWidths as any).contract_details,
      evm: 40 + (colWidths as any).name + (colWidths as any).contract_details + (colWidths as any).schedule,
      linear: 40 + (colWidths as any).name + (colWidths as any).contract_details + (colWidths as any).schedule + (colWidths as any).evm,
      bonds_risks: 40 + (colWidths as any).name + (colWidths as any).contract_details + (colWidths as any).schedule + (colWidths as any).evm + (colWidths as any).linear,
      score_rating: 40 + (colWidths as any).name + (colWidths as any).contract_details + (colWidths as any).schedule + (colWidths as any).evm + (colWidths as any).linear + (colWidths as any).bonds_risks
    };

    const drawTableHeader = (y: number) => {
      doc.setFont('times', 'bold');
      doc.setFontSize(8.5);

      if (isConsultantAudit) {
        const headerNameLines = doc.splitTextToSize("PROJECT IDENTIFIER / TITLE", (colWidths as any).name - 12);
        const headerConsultantLines = doc.splitTextToSize("SUPERVISION CONSULTANT & RE", (colWidths as any).consultant_re - 12);
        const headerStaffingLines = doc.splitTextToSize("KEY STAFF MOBILIZATION", (colWidths as any).staffing - 12);
        const headerSlaLines = doc.splitTextToSize("SUBMITTAL SLA & RFI TURNAROUND", (colWidths as any).sla_turnaround - 12);
        const headerIpcLines = doc.splitTextToSize("IPC TIMELINESS & CLAIMS", (colWidths as any).ipc_claims - 12);
        const headerScoreLines = doc.splitTextToSize("AUDIT SCORE & OFFICIAL GRADE", (colWidths as any).score_rating - 12);

        const maxHeaderLines = Math.max(
          headerNameLines.length,
          headerConsultantLines.length,
          headerStaffingLines.length,
          headerSlaLines.length,
          headerIpcLines.length,
          headerScoreLines.length
        );
        const headerHeight = maxHeaderLines * 11 + 10;

        doc.setFillColor(30, 41, 59); // slate-800
        doc.rect(40, y, pageWidth - 80, headerHeight, 'F');

        doc.setFont('times', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);

        const drawCellLines = (lines: string[], x: number) => {
          let lineY = y + 12;
          lines.forEach(line => {
            doc.text(line, x + 6, lineY);
            lineY += 10;
          });
        };

        drawCellLines(headerNameLines, (colX as any).name);
        drawCellLines(headerConsultantLines, (colX as any).consultant_re);
        drawCellLines(headerStaffingLines, (colX as any).staffing);
        drawCellLines(headerSlaLines, (colX as any).sla_turnaround);
        drawCellLines(headerIpcLines, (colX as any).ipc_claims);
        drawCellLines(headerScoreLines, (colX as any).score_rating);

        return headerHeight;
      } else {
        const headerNameLines = doc.splitTextToSize("PROJECT IDENTIFIER / TITLE", (colWidths as any).name - 12);
        const headerContractDetailsLines = doc.splitTextToSize("CONTRACT DETAILS", (colWidths as any).contract_details - 12);
        const headerScheduleLines = doc.splitTextToSize("PLAN VS ACC. & CTR MONTHLY", (colWidths as any).schedule - 12);
        const headerEvmLines = doc.splitTextToSize("EVM INDICES (CPI / SPI)", (colWidths as any).evm - 12);
        const headerLinearLines = doc.splitTextToSize("SPECIFIC PAVEMENT LAYERS (%)", (colWidths as any).linear - 12);
        const headerBondsRisksLines = doc.splitTextToSize("GUARANTEES, QA & RFIS", (colWidths as any).bonds_risks - 12);
        const headerScoreRatingLines = doc.splitTextToSize("WEIGHTED SCORE & GRADE", (colWidths as any).score_rating - 12);

        const maxHeaderLines = Math.max(
          headerNameLines.length,
          headerContractDetailsLines.length,
          headerScheduleLines.length,
          headerEvmLines.length,
          headerLinearLines.length,
          headerBondsRisksLines.length,
          headerScoreRatingLines.length
        );
        const headerHeight = maxHeaderLines * 11 + 10;

        doc.setFillColor(30, 41, 59); // slate-800 professional navy header
        doc.rect(40, y, pageWidth - 80, headerHeight, 'F');

        doc.setFont('times', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);

        const drawCellLines = (lines: string[], x: number) => {
          let lineY = y + 12;
          lines.forEach(line => {
            doc.text(line, x + 6, lineY);
            lineY += 10;
          });
        };

        drawCellLines(headerNameLines, (colX as any).name);
        drawCellLines(headerContractDetailsLines, (colX as any).contract_details);
        drawCellLines(headerScheduleLines, (colX as any).schedule);
        drawCellLines(headerEvmLines, (colX as any).evm);
        drawCellLines(headerLinearLines, (colX as any).linear);
        drawCellLines(headerBondsRisksLines, (colX as any).bonds_risks);
        drawCellLines(headerScoreRatingLines, (colX as any).score_rating);

        return headerHeight;
      }
    };

    const initialHeaderHeight = drawTableHeader(curY);
    curY += initialHeaderHeight;

    processedProjects.forEach((p, idx) => {
      const audit = getAuditMetrics(p);

      const combinedTitle = p.name || 'Untitled Project';
      doc.setFont('times', 'bold');
      doc.setFontSize(12);
      const titleLines = doc.splitTextToSize(combinedTitle, colWidths.name - 12);

      if (isConsultantAudit) {
        const cAudit = getConsultantAuditMetrics(p);
        const typeBadge = cAudit.isSole ? '[Sole Consultant]' : `[JV Consortium]`;
        const firmLines = doc.splitTextToSize(`${typeBadge} ${cAudit.consultantFirm}`, (colWidths as any).consultant_re - 12);
        const reLines = doc.splitTextToSize(`RE: ${cAudit.residentEngineer}`, (colWidths as any).consultant_re - 12);
        const partnerLines = (cAudit.isJv && cAudit.jvPartners) 
          ? doc.splitTextToSize(`Partners: ${cAudit.jvPartners}`, (colWidths as any).consultant_re - 12) 
          : [];
        const cReLines = [...firmLines, ...reLines, ...partnerLines];

        const staffLines1 = doc.splitTextToSize(`Active: ${cAudit.activeStaff} / ${cAudit.totalStaff} (${cAudit.mobilizationRatePct}%)`, (colWidths as any).staffing - 12);
        const staffLines2 = doc.splitTextToSize(`Key Experts: ${cAudit.activeKeyStaffCount}/${cAudit.keyStaffCount}`, (colWidths as any).staffing - 12);
        const staffingLines = [...staffLines1, ...staffLines2];

        const slaLines1 = doc.splitTextToSize(`SLA Rate: ${cAudit.slaComplianceRatePct}%`, (colWidths as any).sla_turnaround - 12);
        const slaLines2 = doc.splitTextToSize(`Turnaround: ${cAudit.avgTurnaroundDays} days avg`, (colWidths as any).sla_turnaround - 12);
        const slaLines3 = doc.splitTextToSize(`Overdue RFIs: ${cAudit.overdueSubmittalsCount}`, (colWidths as any).sla_turnaround - 12);
        const slaLines = [...slaLines1, ...slaLines2, ...slaLines3];

        const ipcLines1 = doc.splitTextToSize(`IPC Score: ${cAudit.ipcScore}/20 pts`, (colWidths as any).ipc_claims - 12);
        const ipcLines2 = doc.splitTextToSize(`Status: ${cAudit.ipcStatusText}`, (colWidths as any).ipc_claims - 12);
        const ipcLines3 = doc.splitTextToSize(`Claims: ${cAudit.activeClaimsCount} active`, (colWidths as any).ipc_claims - 12);
        const ipcLines = [...ipcLines1, ...ipcLines2, ...ipcLines3];

        const scoreLines1 = doc.splitTextToSize(`Score: ${cAudit.totalWeightedScore}%`, (colWidths as any).score_rating - 12);
        const scoreLines2 = doc.splitTextToSize(`Grade ${cAudit.officialGrade}`, (colWidths as any).score_rating - 12);
        const scoreLines3 = doc.splitTextToSize(cAudit.officialRatingTitle, (colWidths as any).score_rating - 12);
        const scoreLines = [...scoreLines1, ...scoreLines2, ...scoreLines3];

        const nameH = titleLines.length * 15 + 12;
        const cReH = cReLines.length * 15 + 12;
        const staffingH = staffingLines.length * 15 + 12;
        const slaH = slaLines.length * 15 + 12;
        const ipcH = ipcLines.length * 15 + 12;
        const scoreH = scoreLines.length * 15 + 12;

        const rowHeight = Math.max(nameH, cReH, staffingH, slaH, ipcH, scoreH, 68);

        if (curY + rowHeight > pageHeight - 55) {
          doc.addPage();
          pageCount++;
          curY = 60;
          drawHeaderFooter();
          const headerH = drawTableHeader(curY);
          curY += headerH;
        }

        if (idx % 2 === 0) {
          doc.setFillColor(248, 250, 252);
        } else {
          doc.setFillColor(255, 255, 255);
        }
        doc.rect(40, curY, pageWidth - 80, rowHeight, 'F');
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(1);
        doc.rect(40, curY, pageWidth - 80, rowHeight, 'S');

        doc.line((colX as any).consultant_re, curY, (colX as any).consultant_re, curY + rowHeight);
        doc.line((colX as any).staffing, curY, (colX as any).staffing, curY + rowHeight);
        doc.line((colX as any).sla_turnaround, curY, (colX as any).sla_turnaround, curY + rowHeight);
        doc.line((colX as any).ipc_claims, curY, (colX as any).ipc_claims, curY + rowHeight);
        doc.line((colX as any).score_rating, curY, (colX as any).score_rating, curY + rowHeight);

        // Render text
        doc.setFont('times', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(15, 23, 42);
        let yOffsetN = curY + 18;
        titleLines.forEach((line: string) => {
          doc.text(line, (colX as any).name + 6, yOffsetN);
          yOffsetN += 15;
        });

        doc.setFont('times', 'normal');
        doc.setFontSize(12);
        doc.setTextColor(71, 85, 105);
        let yOffsetCR = curY + 18;
        cReLines.forEach((line: string) => {
          doc.text(line, (colX as any).consultant_re + 6, yOffsetCR);
          yOffsetCR += 15;
        });

        let yOffsetSt = curY + 18;
        staffingLines.forEach((line: string) => {
          doc.text(line, (colX as any).staffing + 6, yOffsetSt);
          yOffsetSt += 15;
        });

        let yOffsetSla = curY + 18;
        slaLines.forEach((line: string) => {
          doc.text(line, (colX as any).sla_turnaround + 6, yOffsetSla);
          yOffsetSla += 15;
        });

        let yOffsetIpc = curY + 18;
        ipcLines.forEach((line: string) => {
          doc.text(line, (colX as any).ipc_claims + 6, yOffsetIpc);
          yOffsetIpc += 15;
        });

        let yOffsetSc = curY + 18;
        scoreLines.forEach((line: string) => {
          doc.text(line, (colX as any).score_rating + 6, yOffsetSc);
          yOffsetSc += 15;
        });

        curY += rowHeight;
        return;
      }

      // 1.5 Contract Details Lines
      doc.setFont('times', 'normal');
      doc.setFontSize(10.5);
      const contractDetailsW = (colWidths.contract_details ?? 120) - 12;
      const contractorLines = doc.splitTextToSize(`Contractor: ${p.contractor || 'N/A'}`, contractDetailsW);
      const commencedLines = doc.splitTextToSize(`Commenced: ${p.startDate || 'N/A'}`, contractDetailsW);
      const origCostLines = doc.splitTextToSize(`Orig. Cost: ${formatAccounting(p.origAmount || 0, 'Br.')} M`, contractDetailsW);
      const cDetailsLines = [
        ...contractorLines,
        ...commencedLines,
        ...origCostLines
      ];

      // 2. Schedule (Original Plan vs Accomplished + Contractor Monthly Plan Score) Lines
      const ctrMo = audit.contractorMonthlyComp;
      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      const scheduleW = (colWidths.schedule ?? 120) - 10;
      const sLine1 = doc.splitTextToSize(`Orig. Plan: ${audit.plannedProgressPct.toFixed(1)}%`, scheduleW);
      const sLine2 = doc.splitTextToSize(`Cum. Acc: ${(p.physicalProgress || 0).toFixed(1)}%`, scheduleW);
      const sLine3 = doc.splitTextToSize(`Cum. Var: ${audit.progressVariancePct >= 0 ? '+' : ''}${audit.progressVariancePct.toFixed(1)}%`, scheduleW);
      const sLine4 = doc.splitTextToSize(
        ctrMo
          ? `Ctr Mo (${ctrMo.monthLabel}): ${ctrMo.actualAccomplishment.toFixed(2)} / ${ctrMo.contractorPlan.toFixed(2)} ${ctrMo.unit}`
          : `Ctr Mo: N/A`,
        scheduleW
      );
      const sLine5 = doc.splitTextToSize(
        ctrMo
          ? `Ctr Mo Score: ${ctrMo.contractorScorePct.toFixed(1)}% (${ctrMo.weightedPointsEarned.toFixed(2)}/${ctrMo.weightedPointsMax.toFixed(2)} pts)`
          : `Ctr Mo Score: N/A`,
        scheduleW
      );
      const sLine6 = doc.splitTextToSize(`Status: ${audit.scheduleStatusText}`, scheduleW);

      // 3. EVM Lines
      doc.setFont('times', 'normal');
      doc.setFontSize(10.5);
      const evmW = (colWidths.evm ?? 88) - 10;
      const evmLine1 = doc.splitTextToSize(`CPI Index: ${audit.CPI.toFixed(3)}`, evmW);
      const evmLine2 = doc.splitTextToSize(`SPI Index: ${audit.SPI.toFixed(3)}`, evmW);
      const evmLine3 = doc.splitTextToSize(audit.CPI >= 1.0 ? 'Under Budget' : 'Overspending', evmW);
      const evmLine4 = doc.splitTextToSize(audit.SPI >= 1.0 ? 'Ahead Sched.' : 'Behind Sched.', evmW);

      // 4. Specific Pavement Layers Lines (Completion % only on Part I summary matrix)
      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      const linearW = (colWidths.linear ?? 115) - 10;
      const linLine1 = doc.splitTextToSize(`Subgrade: ${Math.round(audit.sgRatio)}%`, linearW);
      const linLine2 = doc.splitTextToSize(
        audit.hasCappingLayer
          ? `Capping: ${Math.round(audit.capRatio)}%`
          : `Capping: N/A`,
        linearW
      );
      const linLine3 = doc.splitTextToSize(`Subbase: ${Math.round(audit.sbRatio)}%`, linearW);
      const linLine4 = doc.splitTextToSize(`Basecourse: ${Math.round(audit.bcRatio)}%`, linearW);
      const linLineDbm = audit.hasDbmLayer
        ? doc.splitTextToSize(`DBM: ${Math.round(audit.dbmRatio)}%`, linearW)
        : [];
      const linLine5 = doc.splitTextToSize(`Asphalt: ${Math.round(audit.acRatio)}%`, linearW);

      // 5. Guarantees, QA, RFIs & Mobilization Lines
      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      const bondsRisksW = (colWidths.bonds_risks ?? 90) - 10;
      const grLine1 = doc.splitTextToSize(`Guarantees: ${audit.totalBonds - audit.expiredBondsCount}/${audit.totalBonds} Valid`, bondsRisksW);
      const grLine2 = doc.splitTextToSize(`Risks: ${audit.activeRisksCount} (${audit.criticalRisksCount} Crit.)`, bondsRisksW);
      const grLine3 = doc.splitTextToSize(`RFIs: ${audit.approvedRfiCount}/${audit.totalRfiCount} (${audit.rfiScorePct}%)`, bondsRisksW);
      const grLine4 = doc.splitTextToSize(`Materials: ${audit.approvedMatCount}/${audit.totalMatCount} (${audit.materialScorePct}%)`, bondsRisksW);
      const grLine5 = doc.splitTextToSize(`Quality/WIR: ${audit.wirScorePct}% Pass`, bondsRisksW);
      const grLine6 = doc.splitTextToSize(`Mobil.: ${audit.resourceScorePct}% Site`, bondsRisksW);

      // 6. Compliance Score, Weightage Points & Grade Lines
      doc.setFont('times', 'bold');
      doc.setFontSize(11);
      const scoreLine = doc.splitTextToSize(`Score: ${audit.complianceScore}%`, colWidths.score_rating - 10);
      const wtPointsLine = doc.splitTextToSize(`Wt: ${audit.totalEarnedPoints.toFixed(2)}/${audit.totalWeightsSum.toFixed(0)} pts`, colWidths.score_rating - 10);
      const gradeLine = doc.splitTextToSize(`Grade ${audit.ratingCode}`, colWidths.score_rating - 10);
      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      const classLine = doc.splitTextToSize(audit.ratingClass, colWidths.score_rating - 10);

      // Pre-calculate heights matching exact rendering font sizes
      const nameHeight = titleLines.length * 15 + 14;
      const cDetailsHeight = cDetailsLines.length * 13.5 + 14;
      const scheduleHeight = (sLine1.length + sLine2.length + sLine3.length + sLine4.length + sLine5.length + sLine6.length) * 12.5 + 14;
      const evmHeight = (evmLine1.length + evmLine2.length + evmLine3.length + evmLine4.length) * 13.5 + 14;
      const linearHeight = (linLine1.length + linLine2.length + linLine3.length + linLine4.length + linLineDbm.length + linLine5.length) * 12.5 + 14;
      const bondsHeight = (grLine1.length + grLine2.length + grLine3.length + grLine4.length + grLine5.length + grLine6.length) * 12.5 + 14;
      const scoreHeight = (scoreLine.length + wtPointsLine.length + gradeLine.length + classLine.length) * 13.5 + 14;

      const rowHeight = Math.max(nameHeight, cDetailsHeight, scheduleHeight, evmHeight, linearHeight, bondsHeight, scoreHeight, 76);

      // Prevent overflow, add new page with header
      if (curY + rowHeight > pageHeight - 55) {
        doc.addPage();
        pageCount++;
        curY = 60;
        drawHeaderFooter();
        const headerH = drawTableHeader(curY);
        curY += headerH;
      }

      // Zebra striping background
      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 252);
      } else {
        doc.setFillColor(255, 255, 255);
      }
      doc.rect(40, curY, pageWidth - 80, rowHeight, 'F');
      
      // Cells outer border
      doc.setDrawColor(203, 213, 225); // slate-300
      doc.setLineWidth(1);
      doc.rect(40, curY, pageWidth - 80, rowHeight, 'S');

      // Grid vertical separators
      doc.line(colX.contract_details, curY, colX.contract_details, curY + rowHeight);
      doc.line(colX.schedule, curY, colX.schedule, curY + rowHeight);
      doc.line(colX.evm, curY, colX.evm, curY + rowHeight);
      doc.line(colX.linear, curY, colX.linear, curY + rowHeight);
      doc.line(colX.bonds_risks, curY, colX.bonds_risks, curY + rowHeight);
      doc.line(colX.score_rating, curY, colX.score_rating, curY + rowHeight);

      // 1. Render Project Identifier & Title
      doc.setFont('times', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
      let yOffsetN = curY + 17;
      titleLines.forEach((line: string) => {
        doc.text(line, colX.name + 5, yOffsetN);
        yOffsetN += 15;
      });

      // 1.5 Render Contract Details
      doc.setFont('times', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(71, 85, 105);
      let yOffsetC = curY + 16;
      cDetailsLines.forEach((line: string) => {
        doc.text(line, colX.contract_details + 5, yOffsetC);
        yOffsetC += 13.5;
      });

      // 2. Render Schedule Audit & Contractor Monthly Plan Score
      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      let yOffsetS = curY + 15;

      sLine1.forEach((line: string) => { doc.text(line, colX.schedule + 5, yOffsetS); yOffsetS += 12.5; });
      sLine2.forEach((line: string) => { doc.text(line, colX.schedule + 5, yOffsetS); yOffsetS += 12.5; });
      
      if (audit.scheduleStatus === 'Critical') {
        doc.setFont('times', 'bold');
        doc.setTextColor(220, 38, 38);
      } else if (audit.scheduleStatus === 'Warning') {
        doc.setFont('times', 'bold');
        doc.setTextColor(217, 119, 6);
      } else {
        doc.setFont('times', 'bold');
        doc.setTextColor(22, 163, 74);
      }
      sLine3.forEach((line: string) => { doc.text(line, colX.schedule + 5, yOffsetS); yOffsetS += 12.5; });

      doc.setFont('times', 'normal');
      doc.setTextColor(30, 58, 138);
      sLine4.forEach((line: string) => { doc.text(line, colX.schedule + 5, yOffsetS); yOffsetS += 12.5; });

      doc.setFont('times', 'bold');
      if (ctrMo && ctrMo.contractorScorePct >= 85) doc.setTextColor(22, 163, 74);
      else if (ctrMo && ctrMo.contractorScorePct >= 65) doc.setTextColor(217, 119, 6);
      else doc.setTextColor(220, 38, 38);
      sLine5.forEach((line: string) => { doc.text(line, colX.schedule + 5, yOffsetS); yOffsetS += 12.5; });

      doc.setFont('times', 'normal');
      doc.setTextColor(71, 85, 105);
      sLine6.forEach((line: string) => { doc.text(line, colX.schedule + 5, yOffsetS); yOffsetS += 12.5; });

      // 3. Render EVM Indices
      let yOffsetE = curY + 16;
      doc.setFont('times', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      evmLine1.forEach((line: string) => { doc.text(line, colX.evm + 5, yOffsetE); yOffsetE += 13.5; });
      evmLine2.forEach((line: string) => { doc.text(line, colX.evm + 5, yOffsetE); yOffsetE += 13.5; });

      doc.setFont('times', 'normal');
      doc.setTextColor(audit.CPI >= 1.0 ? 22 : 220, audit.CPI >= 1.0 ? 163 : 38, audit.CPI >= 1.0 ? 74 : 38);
      evmLine3.forEach((line: string) => { doc.text(line, colX.evm + 5, yOffsetE); yOffsetE += 13.5; });

      doc.setTextColor(audit.SPI >= 1.0 ? 22 : 220, audit.SPI >= 1.0 ? 163 : 38, audit.SPI >= 1.0 ? 74 : 38);
      evmLine4.forEach((line: string) => { doc.text(line, colX.evm + 5, yOffsetE); yOffsetE += 13.5; });

      // 4. Render Linear Progress (completion % only)
      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(51, 65, 85);
      let yOffsetL = curY + 15;
      linLine1.forEach((line: string) => { doc.text(line, colX.linear + 5, yOffsetL); yOffsetL += 12.5; });
      linLine2.forEach((line: string) => { doc.text(line, colX.linear + 5, yOffsetL); yOffsetL += 12.5; });
      linLine3.forEach((line: string) => { doc.text(line, colX.linear + 5, yOffsetL); yOffsetL += 12.5; });
      linLine4.forEach((line: string) => { doc.text(line, colX.linear + 5, yOffsetL); yOffsetL += 12.5; });
      linLineDbm.forEach((line: string) => { doc.text(line, colX.linear + 5, yOffsetL); yOffsetL += 12.5; });
      linLine5.forEach((line: string) => { doc.text(line, colX.linear + 5, yOffsetL); yOffsetL += 12.5; });

      // 5. Render Guarantees, QA, RFIs & Mobilization
      let yOffsetB = curY + 15;
      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      grLine1.forEach((line: string) => { doc.text(line, colX.bonds_risks + 5, yOffsetB); yOffsetB += 12.5; });

      if (audit.expiredBondsCount > 0) {
        doc.setFont('times', 'bold');
        doc.setTextColor(220, 38, 38);
      } else {
        doc.setFont('times', 'normal');
        doc.setTextColor(22, 163, 74);
      }
      grLine2.forEach((line: string) => { doc.text(line, colX.bonds_risks + 5, yOffsetB); yOffsetB += 12.5; });

      doc.setFont('times', 'normal');
      doc.setTextColor(71, 85, 105);
      grLine3.forEach((line: string) => { doc.text(line, colX.bonds_risks + 5, yOffsetB); yOffsetB += 12.5; });
      grLine4.forEach((line: string) => { doc.text(line, colX.bonds_risks + 5, yOffsetB); yOffsetB += 12.5; });
      grLine5.forEach((line: string) => { doc.text(line, colX.bonds_risks + 5, yOffsetB); yOffsetB += 12.5; });
      grLine6.forEach((line: string) => { doc.text(line, colX.bonds_risks + 5, yOffsetB); yOffsetB += 12.5; });

      // 6. Render Compliance Score, Weightage Points & Grade
      let yOffsetSc = curY + 16;
      doc.setFont('times', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      scoreLine.forEach((line: string) => { doc.text(line, colX.score_rating + 5, yOffsetSc); yOffsetSc += 13.5; });

      doc.setTextColor(30, 58, 138);
      wtPointsLine.forEach((line: string) => { doc.text(line, colX.score_rating + 5, yOffsetSc); yOffsetSc += 13.5; });

      if (audit.complianceScore >= 85) {
        doc.setTextColor(22, 163, 74);
      } else if (audit.complianceScore >= 70) {
        doc.setTextColor(13, 148, 136);
      } else if (audit.complianceScore >= 50) {
        doc.setTextColor(217, 119, 6);
      } else {
        doc.setTextColor(220, 38, 38);
      }
      gradeLine.forEach((line: string) => { doc.text(line, colX.score_rating + 5, yOffsetSc); yOffsetSc += 13.5; });

      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);
      classLine.forEach((line: string) => { doc.text(line, colX.score_rating + 5, yOffsetSc); yOffsetSc += 13.5; });

      curY += rowHeight;

      // Exact 6-Group Criteria Score & Breach Deduction Strip directly beneath each Contractor project row
      if (audit.specialistAudit) {
        const sp = audit.specialistAudit;
        const g1 = sp.groups[0];
        const g2 = sp.groups[1];
        const g3 = sp.groups[2];
        const g4 = sp.groups[3];
        const g5 = sp.groups[4];
        const g6 = sp.groups[5];
        const g5SubSummary = (g5?.subCriteria || [])
          .map((sc) => `${sc.id === 'G5-1' ? 'Time' : sc.id === 'G5-2' ? 'Cost' : 'Prog/Elap'} ${sc.earnedPoints.toFixed(1)}/${sc.maxPoints.toFixed(1)} (${sc.scorePct.toFixed(0)}%)`)
          .join(' • ');
        const g6SubSummary = (g6?.subCriteria || [])
          .map((sc) => {
            const shortName =
              sc.id === 'G6-1' ? 'Adv.Rec' :
              sc.id === 'G6-2' ? 'Design' :
              sc.id === 'G6-3' ? 'Subcon' :
              sc.id === 'G6-4' ? 'Bonds/Ins' :
              sc.id === 'G6-5' ? 'Eng.Fac' : 'EOHS';
            return `${shortName} ${sc.scorePct.toFixed(0)}%`;
          })
          .join(' • ');
        const lineA = `CRITERIA SCORES:  G1 Linear ${g1?.earnedPoints.toFixed(1) ?? 0}/${g1?.maxWeight.toFixed(0) ?? 0} (${g1?.scorePct.toFixed(0) ?? 0}%)  |  G2 EVM ${g2?.earnedPoints.toFixed(1) ?? 0}/${g2?.maxWeight.toFixed(0) ?? 0} (${g2?.scorePct.toFixed(0) ?? 0}%)  |  G3 Resource ${g3?.earnedPoints.toFixed(1) ?? 0}/${g3?.maxWeight.toFixed(0) ?? 0} (${g3?.scorePct.toFixed(0) ?? 0}%)  |  G4 QA/QC ${g4?.earnedPoints.toFixed(1) ?? 0}/${g4?.maxWeight.toFixed(0) ?? 0} (${g4?.scorePct.toFixed(0) ?? 0}%)  |  G5 Overruns ${g5?.earnedPoints.toFixed(1) ?? 0}/${g5?.maxWeight.toFixed(0) ?? 0} (${g5?.scorePct.toFixed(0) ?? 0}%)  |  G6 KPIs ${g6?.earnedPoints.toFixed(1) ?? 0}/${g6?.maxWeight.toFixed(0) ?? 0} (${g6?.scorePct.toFixed(0) ?? 0}%)`;
        const lineB = `G5 Overruns [${g5SubSummary}]   |   G6 KPIs [${g6SubSummary}]   |   TOTAL BREACH/DEFICIT DEDUCTIONS: -${sp.finalScore.totalDeductions.toFixed(2)} pts`;
        const stripLinesA = doc.splitTextToSize(lineA, pageWidth - 92);
        const stripLinesB = doc.splitTextToSize(lineB, pageWidth - 92);
        const stripH = (stripLinesA.length + stripLinesB.length) * 8.5 + 8;

        if (curY + stripH > pageHeight - 55) {
          doc.addPage();
          pageCount++;
          curY = 60;
          drawHeaderFooter();
          const headerH = drawTableHeader(curY);
          curY += headerH;
        }

        const hasCriticalBreach = audit.expiredBondsCount > 0 || (sp.groups || []).some(gr => gr.subCriteria.some(sc => sc.scorePct === 0 || sc.deductionJustification.startsWith('BREACH')));
        doc.setFillColor(hasCriticalBreach ? 254 : 238, hasCriticalBreach ? 242 : 242, hasCriticalBreach ? 242 : 255);
        doc.rect(40, curY, pageWidth - 80, stripH, 'F');
        doc.setDrawColor(hasCriticalBreach ? 252 : 199, hasCriticalBreach ? 165 : 210, hasCriticalBreach ? 165 : 254);
        doc.rect(40, curY, pageWidth - 80, stripH, 'S');

        let sy = curY + 9.5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(15, 23, 42);
        stripLinesA.forEach((l: string) => { doc.text(l, 46, sy); sy += 8.5; });
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(hasCriticalBreach ? 153 : 51, hasCriticalBreach ? 27 : 65, hasCriticalBreach ? 27 : 85);
        stripLinesB.forEach((l: string) => { doc.text(l, 46, sy); sy += 8.5; });

        curY += stripH;
      }
    });
    }

    // =========================================================================
    // PART II: SUPERVISION CONSULTANT COMPREHENSIVE EVALUATION CRITERIA AUDIT MATRIX
    // =========================================================================
    if (isConsultantAudit) {
      if (pdfSections.consultantDossier) {
      if (hasPartIContent) {
        doc.addPage();
        pageCount++;
        curY = 60;
        drawHeaderFooter();
      }

      // Section 2 Title Banner
      doc.setFillColor(30, 23, 42); // slate-900 / navy
      doc.rect(40, curY, pageWidth - 80, 24, 'F');
      doc.setFont('times', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(255, 255, 255);
      doc.text(
        "PART II: SUPERVISION CONSULTANT COMPREHENSIVE EVALUATION CRITERIA AUDIT MATRIX",
        48,
        curY + 15
      );

    curY += 32;

    // Detailed Criteria Table Column Widths (Sum: 135 + 42 + 105 + 105 + 85 + 65 + 65 + 159.89 = 761.89 pt)
    const critColW = {
      criterion: 135,
      weight: 42,
      plan: 105,
      acc: 105,
      variance: 85,
      score: 65,
      status: 65,
      details: 159.89
    };

    const critColX = {
      criterion: 40,
      weight: 40 + critColW.criterion,
      plan: 40 + critColW.criterion + critColW.weight,
      acc: 40 + critColW.criterion + critColW.weight + critColW.plan,
      variance: 40 + critColW.criterion + critColW.weight + critColW.plan + critColW.acc,
      score: 40 + critColW.criterion + critColW.weight + critColW.plan + critColW.acc + critColW.variance,
      status: 40 + critColW.criterion + critColW.weight + critColW.plan + critColW.acc + critColW.variance + critColW.score,
      details: 40 + critColW.criterion + critColW.weight + critColW.plan + critColW.acc + critColW.variance + critColW.score + critColW.status
    };

    const drawCritTableHeader = (yPos: number) => {
      doc.setFillColor(51, 65, 85); // slate-700
      doc.rect(40, yPos, pageWidth - 80, 16, 'F');
      doc.setFont('times', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(255, 255, 255);

      doc.text("EVALUATION CRITERION", critColX.criterion + 4, yPos + 11);
      doc.text("WEIGHT", critColX.weight + 3, yPos + 11);
      doc.text("PLAN TARGET", critColX.plan + 4, yPos + 11);
      doc.text("ACTUAL ACCOMPLISHED", critColX.acc + 4, yPos + 11);
      doc.text("VARIANCE & %", critColX.variance + 4, yPos + 11);
      doc.text("SCORE / PTS", critColX.score + 4, yPos + 11);
      doc.text("RATING", critColX.status + 4, yPos + 11);
      doc.text("AUDIT REMARKS & FINDINGS", critColX.details + 4, yPos + 11);

      return 16;
    };

    processedProjects.forEach((p, pIdx) => {
        const cAudit = getConsultantAuditMetrics(p);
        const pAudit = getAuditMetrics(p);
        const timeElapsedPct = pAudit.timeElapsedPct;
        const consultantCriteriaList = [
          {
            label: "Dimension A: Quality Control Supervision",
            desc: "Material approvals, WIR inspection hold points & laboratory testing compliance",
            weight: 35,
            planTarget: "100% QA Inspection & Material Approval Oversight",
            accomplishment: `WIR Avg: ${cAudit.avgWirDays}d, Mat Avg: ${cAudit.avgMaterialDays}d`,
            variance: cAudit.overdueSubmittalsCount > 0 ? `${cAudit.overdueSubmittalsCount} Overdue Submittals` : "Zero Overdue (Compliant)",
            scorePct: cAudit.dimensionBreakdown?.A?.percentage || Math.round(cAudit.qualityScoreVal * 5),
            earned: cAudit.dimensionBreakdown?.A?.earned || Number((cAudit.qualityScoreVal * 1.75).toFixed(1)),
            status: (cAudit.dimensionBreakdown?.A?.percentage || 80) >= 80 ? 'Compliant' : ((cAudit.dimensionBreakdown?.A?.percentage || 80) >= 60 ? 'Minor Deficiency' : 'Critical Breach'),
            details: `Works inspection requests turnaround: ${cAudit.avgWirDays} days (target: 2d). Material samples turnaround: ${cAudit.avgMaterialDays} days. Quality hold points enforced.`
          },
          {
            label: "Dimension B: Progress Monitoring & Workmanship",
            desc: "Clause 8.3 revised program reviews, monthly progress audits & workmanship verification",
            weight: 20,
            planTarget: "100% Scheduled Program Validation & Site Auditing",
            accomplishment: `Physical Progress: ${(p.physicalProgress || 0).toFixed(1)}% vs Time: ${timeElapsedPct.toFixed(1)}%`,
            variance: `${(Number(p.physicalProgress || 0) - timeElapsedPct).toFixed(1)}% Progress Variance`,
            scorePct: cAudit.dimensionBreakdown?.B?.percentage || 85,
            earned: cAudit.dimensionBreakdown?.B?.earned || 17.0,
            status: (cAudit.dimensionBreakdown?.B?.percentage || 85) >= 80 ? 'Compliant' : 'Minor Deficiency',
            details: `Continuous site verification of physical progress and contractor execution diaries. Early warnings and Clause 8.3 revision notices monitored.`
          },
          {
            label: "Dimension C: Contract Administration & Claims",
            desc: "FIDIC Cl. 3.7 determinations, dispute adjudication & contractor EOT claims reviews",
            weight: 20,
            planTarget: "Zero Backlog on Contractual Determinations & Claims",
            accomplishment: `${cAudit.activeClaimsCount} Active Disputes, EOT Status: ${cAudit.eotAnalysisStatus}`,
            variance: cAudit.activeClaimsCount > 0 ? `${cAudit.activeClaimsCount} Unresolved Claims` : "Fully Resolved (0 Claims)",
            scorePct: cAudit.dimensionBreakdown?.C?.percentage || Math.round(cAudit.contractAdminScoreVal * 5),
            earned: cAudit.dimensionBreakdown?.C?.earned || Number((cAudit.contractAdminScoreVal).toFixed(1)),
            status: cAudit.activeClaimsCount > 2 ? 'Minor Deficiency' : 'Compliant',
            details: `Assessment diligence on contractor claims & EOT notices. Professional determinations issued in accordance with FIDIC 2017 conditions.`
          },
          {
            label: "Dimension D: Key Personnel Staffing",
            desc: "Key personnel mobilization on site, CV qualifications & man-month utilization",
            weight: 15,
            planTarget: `${cAudit.keyStaffCount} Approved Key Personnel (100% Mobilized)`,
            accomplishment: `${cAudit.activeKeyStaffCount}/${cAudit.keyStaffCount} Active Experts (${cAudit.mobilizationRatePct}%)`,
            variance: `${cAudit.activeKeyStaffCount - cAudit.keyStaffCount} Expert Personnel Variance`,
            scorePct: cAudit.dimensionBreakdown?.D?.percentage || cAudit.mobilizationRatePct,
            earned: cAudit.dimensionBreakdown?.D?.earned || Number(((cAudit.mobilizationRatePct / 100) * 15).toFixed(1)),
            status: cAudit.mobilizationRatePct >= 80 ? 'Compliant' : (cAudit.mobilizationRatePct >= 60 ? 'Minor Deficiency' : 'Critical Breach'),
            details: `Resident Engineer: ${cAudit.residentEngineer || 'Delegated'}. Total field staff: ${cAudit.activeStaff}/${cAudit.totalStaff} active. Site presence factor: ${cAudit.workloadPct}%.`
          },
          {
            label: "Dimension E: Financial Control & IPC Reporting",
            desc: "IPC certification timeliness (<56 days), measurement accuracy & variation auditing",
            weight: 10,
            planTarget: "IPC Verification & Certification SLA < 56 Days",
            accomplishment: `IPC Score: ${cAudit.ipcScore}/20 pts, Matured Claims: ${cAudit.maturedIpcCount}`,
            variance: cAudit.maturedIpcCount > 0 ? `${cAudit.maturedIpcCount} Matured Unpaid Certificates` : "Timely Processing (0 Overdue)",
            scorePct: cAudit.dimensionBreakdown?.E?.percentage || Math.round((cAudit.ipcScore / 20) * 100),
            earned: cAudit.dimensionBreakdown?.E?.earned || Number(((cAudit.ipcScore / 20) * 10).toFixed(1)),
            status: cAudit.ipcScore >= 16 ? 'Compliant' : (cAudit.ipcScore >= 12 ? 'Minor Deficiency' : 'Critical Breach'),
            details: `IPC certification timeliness and audit verification. Verification status: ${cAudit.ipcStatusText}. Measurements checked against as-built records.`
          },
          ...cAudit.clauses.map(cl => ({
            label: cl.title,
            desc: `FIDIC 2017 Conditions of Contract Obligation (${cl.id})`,
            weight: 0,
            planTarget: "100% Contractual Conformance Target",
            accomplishment: `${cl.score}% Conformance Verified`,
            variance: cl.score >= 80 ? "Compliant (0 Gap)" : `${cl.score - 100}% Conformance Gap`,
            scorePct: cl.score,
            earned: 0,
            status: cl.rating,
            details: cl.details
          }))
        ];

        // Check page break for project header
        if (curY + 70 > pageHeight - 55) {
          doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
        }

        // Project Header Box
        doc.setFillColor(241, 245, 249);
        doc.rect(40, curY, pageWidth - 80, 32, 'F');
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(1);
        doc.rect(40, curY, pageWidth - 80, 32, 'S');
        doc.setFillColor(79, 70, 229);
        doc.rect(40, curY, 4, 32, 'F');

        doc.setFont('times', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`${pIdx + 1}. ${p.name || 'Untitled Project'} — Supervision Consultant Oversight`, 50, curY + 13);

        doc.setFont('times', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(`Consultant Firm: ${cAudit.consultantFirm}  •  RE: ${cAudit.residentEngineer}  •  Scope: ${p.lengthKm} km  •  Type: ${cAudit.isSole ? 'Sole Consultant' : 'JV Consortium'}`, 50, curY + 25);

        const badgeW = 170;
        const badgeX = pageWidth - 40 - badgeW;
        doc.setFont('times', 'bold');
        doc.setFontSize(9);
        if (cAudit.totalWeightedScore >= 80) doc.setTextColor(22, 163, 74);
        else if (cAudit.totalWeightedScore >= 65) doc.setTextColor(217, 119, 6);
        else doc.setTextColor(220, 38, 38);
        doc.text(`Score: ${cAudit.totalWeightedScore}%  |  Grade ${cAudit.officialGrade}`, badgeX, curY + 13);

        doc.setFont('times', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(`Rating: ${cAudit.officialRatingTitle}`, badgeX, curY + 25);

        curY += 36;
        const critH = drawCritTableHeader(curY);
        curY += critH;

        consultantCriteriaList.forEach((dim: any, dIdx: number) => {
          doc.setFont('times', 'bold');
          doc.setFontSize(7.5);
          const nameLines = doc.splitTextToSize(dim.label, critColW.criterion - 8);
          doc.setFont('times', 'normal');
          doc.setFontSize(6.5);
          const descLines = doc.splitTextToSize(dim.desc || '', critColW.criterion - 8);
          const critLines = [...nameLines, ...descLines];

          const weightLines = dim.weight > 0 ? [`${dim.weight}%`] : ['Clause'];

          doc.setFont('times', 'normal');
          doc.setFontSize(7);
          const planLines = doc.splitTextToSize(dim.planTarget || 'N/A', critColW.plan - 8);
          const accLines = doc.splitTextToSize(dim.accomplishment || 'N/A', critColW.acc - 8);
          const varLines = doc.splitTextToSize(dim.variance || '0', critColW.variance - 8);

          const scoreLines = dim.weight > 0 
            ? [`${dim.scorePct}%`, `${dim.earned.toFixed(1)} / ${dim.weight} pts`]
            : [`${dim.scorePct}%`];
          const statusLines = [dim.status || 'Compliant'];

          const detailLines = doc.splitTextToSize(dim.details || '', critColW.details - 8);

          const maxL = Math.max(
            critLines.length,
            weightLines.length,
            planLines.length,
            accLines.length,
            varLines.length,
            scoreLines.length,
            statusLines.length,
            detailLines.length
          );
          const rowH = Math.max(22, maxL * 8.5 + 8);

          if (curY + rowH > pageHeight - 55) {
            doc.addPage(); pageCount++; curY = 60; drawHeaderFooter(); drawCritTableHeader(curY); curY += 16;
          }

          if (dIdx % 2 === 0) doc.setFillColor(248, 250, 252);
          else doc.setFillColor(255, 255, 255);
          doc.rect(40, curY, pageWidth - 80, rowH, 'F');

          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.5);
          doc.rect(40, curY, pageWidth - 80, rowH, 'S');

          doc.line(critColX.weight, curY, critColX.weight, curY + rowH);
          doc.line(critColX.plan, curY, critColX.plan, curY + rowH);
          doc.line(critColX.acc, curY, critColX.acc, curY + rowH);
          doc.line(critColX.variance, curY, critColX.variance, curY + rowH);
          doc.line(critColX.score, curY, critColX.score, curY + rowH);
          doc.line(critColX.status, curY, critColX.status, curY + rowH);
          doc.line(critColX.details, curY, critColX.details, curY + rowH);

          let yText = curY + 9;
          doc.setFont('times', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(15, 23, 42);
          nameLines.forEach((l: string) => { doc.text(l, critColX.criterion + 4, yText); yText += 8.5; });
          doc.setFont('times', 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(100, 116, 139);
          descLines.forEach((l: string) => { doc.text(l, critColX.criterion + 4, yText); yText += 8; });

          doc.setFont('times', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(79, 70, 229);
          doc.text(dim.weight > 0 ? `${dim.weight}%` : "SLA", critColX.weight + 4, curY + 11);

          yText = curY + 9;
          doc.setFont('times', 'normal');
          doc.setFontSize(7);
          doc.setTextColor(51, 65, 85);
          planLines.forEach((l: string) => { doc.text(l, critColX.plan + 4, yText); yText += 8.5; });

          yText = curY + 9;
          doc.setFont('times', 'bold');
          doc.setFontSize(7);
          doc.setTextColor(15, 23, 42);
          accLines.forEach((l: string) => { doc.text(l, critColX.acc + 4, yText); yText += 8.5; });

          yText = curY + 9;
          doc.setFont('times', 'normal');
          doc.setFontSize(7);
          if (dim.status === 'Critical Breach') doc.setTextColor(220, 38, 38);
          else if (dim.status === 'Minor Deficiency') doc.setTextColor(217, 119, 6);
          else doc.setTextColor(22, 163, 74);
          varLines.forEach((l: string) => { doc.text(l, critColX.variance + 4, yText); yText += 8.5; });

          yText = curY + 9;
          doc.setFont('times', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(15, 23, 42);
          scoreLines.forEach((l: string, sIdx: number) => {
            if (sIdx === 0) { doc.text(l, critColX.score + 4, yText); }
            else { doc.setFont('times', 'normal'); doc.setFontSize(6.5); doc.setTextColor(100, 116, 139); doc.text(l, critColX.score + 4, yText); }
            yText += 8.5;
          });

          doc.setFont('times', 'bold');
          doc.setFontSize(7);
          if (dim.status === 'Compliant') doc.setTextColor(22, 163, 74);
          else if (dim.status === 'Minor Deficiency') doc.setTextColor(217, 119, 6);
          else doc.setTextColor(220, 38, 38);
          doc.text(dim.status, critColX.status + 4, curY + 11);

          yText = curY + 9;
          doc.setFont('times', 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(71, 85, 105);
          detailLines.forEach((l: string) => { doc.text(l, critColX.details + 4, yText); yText += 7.5; });

          curY += rowH;
        });

        // Recommendation Box for Consultant
        doc.setFont('times', 'normal');
        doc.setFontSize(7);
        const recLines = doc.splitTextToSize(`SUPERVISION CONSULTANT DIRECTIVE: ${cAudit.officialRecommendation}`, pageWidth - 96);
        const recH = recLines.length * 8 + 8;
        if (curY + recH > pageHeight - 55) {
          doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
        }
        doc.setFillColor(248, 250, 252);
        doc.rect(40, curY, pageWidth - 80, recH, 'F');
        doc.setDrawColor(203, 213, 225);
        doc.rect(40, curY, pageWidth - 80, recH, 'S');

        doc.setFont('times', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(15, 23, 42);
        let recY = curY + 8;
        recLines.forEach((l: string, rIdx: number) => {
          if (rIdx === 0) doc.text(l, 48, recY);
          else { doc.setFont('times', 'normal'); doc.setTextColor(71, 85, 105); doc.text(l, 48, recY); }
          recY += 8;
        });
        curY += recH + 12;
      });
      }
    } else {
      // =========================================================================
      // PART II: PROJECT CONTROLS & CONTRACT ADMINISTRATION SPECIALIST DOSSIER
      // =========================================================================
      const includeAnyContractorDossier =
        pdfSections.dossierExecutiveSummary ||
        pdfSections.dossierMonthlyPlan ||
        pdfSections.dossierLinearLayers ||
        pdfSections.dossierCriteriaBreakdown ||
        pdfSections.dossierActionPlan;

      if (includeAnyContractorDossier) {
      let wrotePartIIPage = false;
      processedProjects.forEach((p) => {
        const audit = getAuditMetrics(p);
        const spec = audit.specialistAudit;
        if (!spec) return;

        if (hasPartIContent || wrotePartIIPage) {
          doc.addPage();
          pageCount++;
          curY = 60;
          drawHeaderFooter();
        }
        wrotePartIIPage = true;

        // Project Banner
        doc.setFillColor(30, 23, 42);
        doc.rect(40, curY, pageWidth - 80, 24, 'F');
        doc.setFont('times', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(255, 255, 255);
        doc.text(
          `CONTRACTOR EVALUATION DOSSIER (${spec.groups.length}-GROUP SPECIALIST AUDIT) — ${p.name.toUpperCase()} (${spec.selectedMonth})`,
          48,
          curY + 15
        );
        curY += 30;

        // 1. Executive Summary Box
        if (pdfSections.dossierExecutiveSummary) {
        const execText = `Executive Summary (${spec.executiveSummary.overallMonthlyRating}): ${spec.executiveSummary.narrative} Highlights: ${spec.executiveSummary.highlights.slice(0, 2).join('; ')} | Red Flags: ${spec.executiveSummary.redFlags.slice(0, 2).join('; ')}`;
        doc.setFont('times', 'normal');
        doc.setFontSize(8);
        const execLines = doc.splitTextToSize(execText, pageWidth - 96);
        const execH = execLines.length * 10 + 10;
        doc.setFillColor(248, 250, 252);
        doc.rect(40, curY, pageWidth - 80, execH, 'F');
        doc.setDrawColor(203, 213, 225);
        doc.rect(40, curY, pageWidth - 80, execH, 'S');
        doc.setTextColor(30, 41, 59);
        let ey = curY + 11;
        execLines.forEach((l: string) => { doc.text(l, 48, ey); ey += 10; });
        curY += execH + 8;
        }

        // 1B. Contractor Monthly Physical Accomplishment vs. Contractor Plan Score Box
        if (pdfSections.dossierMonthlyPlan) {
        const ctrComp = spec.monthlyPhysicalPlanComparison;
        if (ctrComp) {
          const boxH = 34;
          if (curY + boxH > pageHeight - 55) {
            doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
          }
          doc.setFillColor(239, 246, 255); // soft blue
          doc.rect(40, curY, pageWidth - 80, boxH, 'F');
          doc.setDrawColor(147, 197, 253);
          doc.rect(40, curY, pageWidth - 80, boxH, 'S');
          doc.setFillColor(37, 99, 235);
          doc.rect(40, curY, 4, boxH, 'F');

          doc.setFont('times', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(30, 58, 138);
          doc.text(
            `CONTRACTOR MONTHLY PHYSICAL ACCOMPLISHMENT VS. CONTRACTOR PLAN (${ctrComp.monthLabel})`,
            49,
            curY + 12
          );

          doc.setFont('times', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(30, 41, 59);
          const varSign = ctrComp.contractorVariance >= 0 ? '+' : '';
          doc.text(
            `Contractor Plan: ${ctrComp.contractorPlan.toFixed(2)} ${ctrComp.unit}   |   Actual Accomplishment: ${ctrComp.actualAccomplishment.toFixed(2)} ${ctrComp.unit}   |   Variance: ${varSign}${ctrComp.contractorVariance.toFixed(2)} ${ctrComp.unit} (${ctrComp.contractorRatioPct.toFixed(1)}% of Plan)   |   ERA Plan: ${ctrComp.eraPlan.toFixed(2)} ${ctrComp.unit} (${ctrComp.eraRatioPct.toFixed(1)}%)`,
            49,
            curY + 25
          );

          doc.setFont('times', 'bold');
          doc.setFontSize(8.5);
          if (ctrComp.contractorScorePct >= 85) doc.setTextColor(22, 163, 74);
          else if (ctrComp.contractorScorePct >= 65) doc.setTextColor(217, 119, 6);
          else doc.setTextColor(220, 38, 38);
          doc.text(
            `SCORE GIVEN: ${ctrComp.contractorScorePct.toFixed(1)}% (${ctrComp.weightedPointsEarned.toFixed(2)} / ${ctrComp.weightedPointsMax.toFixed(2)} wt pts)`,
            pageWidth - 260,
            curY + 12
          );

          curY += boxH + 8;
        }
        }

        // 1C. Specific Pavement Layers Linear Progress (km Description) Table
        if (pdfSections.dossierLinearLayers) {
        const layerRows = [
          {
            name: 'Subgrade',
            applicable: true,
            mainPlan: audit.mainPlanSubgrade,
            spurPlan: audit.spurPlanSubgrade,
            totalPlan: audit.planSubgradeKm,
            exec: audit.origSubgradeTotal,
            variance: audit.sgVar,
            ratio: audit.sgRatio,
            desc: `${audit.origSubgradeTotal.toFixed(2)} km executed out of ${audit.planSubgradeKm.toFixed(2)} km planned (Main: ${audit.mainPlanSubgrade.toFixed(1)} km + Spur: ${audit.spurPlanSubgrade.toFixed(1)} km)`
          },
          {
            name: 'Capping Layer',
            applicable: audit.hasCappingLayer,
            mainPlan: audit.mainPlanCapping,
            spurPlan: audit.spurPlanCapping,
            totalPlan: audit.planCappingKm,
            exec: audit.origCappingTotal,
            variance: audit.capVar,
            ratio: audit.capRatio,
            desc: audit.hasCappingLayer
              ? `${audit.origCappingTotal.toFixed(2)} km executed out of ${audit.planCappingKm.toFixed(2)} km planned (Main: ${audit.mainPlanCapping.toFixed(1)} km + Spur: ${audit.spurPlanCapping.toFixed(1)} km)`
              : 'Not Applicable in Contract Scope (No Capping Layer)'
          },
          {
            name: 'Subbase',
            applicable: true,
            mainPlan: audit.mainPlanSubbase,
            spurPlan: audit.spurPlanSubbase,
            totalPlan: audit.planSubbaseKm,
            exec: audit.origSubbaseTotal,
            variance: audit.sbVar,
            ratio: audit.sbRatio,
            desc: `${audit.origSubbaseTotal.toFixed(2)} km executed out of ${audit.planSubbaseKm.toFixed(2)} km planned (Main: ${audit.mainPlanSubbase.toFixed(1)} km + Spur: ${audit.spurPlanSubbase.toFixed(1)} km)`
          },
          {
            name: 'Basecourse',
            applicable: true,
            mainPlan: audit.mainPlanBasecourse,
            spurPlan: audit.spurPlanBasecourse,
            totalPlan: audit.planBasecourseKm,
            exec: audit.origBasecourseTotal,
            variance: audit.bcVar,
            ratio: audit.bcRatio,
            desc: `${audit.origBasecourseTotal.toFixed(2)} km executed out of ${audit.planBasecourseKm.toFixed(2)} km planned (Main: ${audit.mainPlanBasecourse.toFixed(1)} km + Spur: ${audit.spurPlanBasecourse.toFixed(1)} km)`
          },
          ...(audit.hasDbmLayer ? [{
            name: 'DBM (Dense Bituminous Macadam)',
            applicable: true,
            mainPlan: audit.mainPlanDbm,
            spurPlan: audit.spurPlanDbm,
            totalPlan: audit.planDbmKm,
            exec: audit.origDbmTotal,
            variance: audit.dbmVar,
            ratio: audit.dbmRatio,
            desc: `${audit.origDbmTotal.toFixed(2)} km executed out of ${audit.planDbmKm.toFixed(2)} km planned (Main: ${audit.mainPlanDbm.toFixed(1)} km + Spur: ${audit.spurPlanDbm.toFixed(1)} km)`
          }] : []),
          {
            name: 'Asphalt Concrete',
            applicable: true,
            mainPlan: audit.mainPlanAsphalt,
            spurPlan: audit.spurPlanAsphalt,
            totalPlan: audit.planAsphaltKm,
            exec: audit.origAsphaltTotal,
            variance: audit.acVar,
            ratio: audit.acRatio,
            desc: `${audit.origAsphaltTotal.toFixed(2)} km executed out of ${audit.planAsphaltKm.toFixed(2)} km planned (Main: ${audit.mainPlanAsphalt.toFixed(1)} km + Spur: ${audit.spurPlanAsphalt.toFixed(1)} km)`
          }
        ];

        const lColW = { layer: 95, mainP: 66, spurP: 66, totP: 70, exec: 70, varKm: 70, pct: 50, desc: 274.89 };
        const lColX = {
          layer: 40,
          mainP: 40 + lColW.layer,
          spurP: 40 + lColW.layer + lColW.mainP,
          totP: 40 + lColW.layer + lColW.mainP + lColW.spurP,
          exec: 40 + lColW.layer + lColW.mainP + lColW.spurP + lColW.totP,
          varKm: 40 + lColW.layer + lColW.mainP + lColW.spurP + lColW.totP + lColW.exec,
          pct: 40 + lColW.layer + lColW.mainP + lColW.spurP + lColW.totP + lColW.exec + lColW.varKm,
          desc: 40 + lColW.layer + lColW.mainP + lColW.spurP + lColW.totP + lColW.exec + lColW.varKm + lColW.pct
        };

        const drawLayerHdr = (y: number) => {
          doc.setFillColor(51, 65, 85);
          doc.rect(40, y, pageWidth - 80, 16, 'F');
          doc.setFont('times', 'bold');
          doc.setFontSize(7.2);
          doc.setTextColor(255, 255, 255);
          doc.text('PAVEMENT LAYER', lColX.layer + 4, y + 11);
          doc.text('MAIN (KM)', lColX.mainP + 4, y + 11);
          doc.text('SPUR (KM)', lColX.spurP + 4, y + 11);
          doc.text('PLAN (KM)', lColX.totP + 4, y + 11);
          doc.text('EXEC (KM)', lColX.exec + 4, y + 11);
          doc.text('VAR (KM)', lColX.varKm + 4, y + 11);
          doc.text('ACHV %', lColX.pct + 4, y + 11);
          doc.text('LAYER KM DESCRIPTION', lColX.desc + 4, y + 11);
          return 16;
        };

        if (curY + 40 > pageHeight - 55) {
          doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
        }
        curY += drawLayerHdr(curY);

        layerRows.forEach((lr, lIdx) => {
          doc.setFont('times', 'normal');
          doc.setFontSize(7.5);
          const descLines = doc.splitTextToSize(lr.desc, lColW.desc - 8);
          const lRowH = Math.max(16, descLines.length * 9 + 6);
          if (curY + lRowH > pageHeight - 55) {
            doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
            curY += drawLayerHdr(curY);
          }

          doc.setFillColor(lIdx % 2 === 0 ? 248 : 255, lIdx % 2 === 0 ? 250 : 255, lIdx % 2 === 0 ? 252 : 255);
          doc.rect(40, curY, pageWidth - 80, lRowH, 'F');
          doc.setDrawColor(203, 213, 225);
          doc.rect(40, curY, pageWidth - 80, lRowH, 'S');
          doc.line(lColX.mainP, curY, lColX.mainP, curY + lRowH);
          doc.line(lColX.spurP, curY, lColX.spurP, curY + lRowH);
          doc.line(lColX.totP, curY, lColX.totP, curY + lRowH);
          doc.line(lColX.exec, curY, lColX.exec, curY + lRowH);
          doc.line(lColX.varKm, curY, lColX.varKm, curY + lRowH);
          doc.line(lColX.pct, curY, lColX.pct, curY + lRowH);
          doc.line(lColX.desc, curY, lColX.desc, curY + lRowH);

          doc.setFont('times', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(15, 23, 42);
          doc.text(lr.name, lColX.layer + 4, curY + 11);

          doc.setFont('times', 'normal');
          doc.setTextColor(51, 65, 85);
          if (lr.applicable) {
            doc.text(`${lr.mainPlan.toFixed(2)} km`, lColX.mainP + 4, curY + 11);
            doc.text(`${lr.spurPlan.toFixed(2)} km`, lColX.spurP + 4, curY + 11);
            doc.text(`${lr.totalPlan.toFixed(2)} km`, lColX.totP + 4, curY + 11);
            doc.setFont('times', 'bold');
            doc.setTextColor(15, 23, 42);
            doc.text(`${lr.exec.toFixed(2)} km`, lColX.exec + 4, curY + 11);
            doc.setTextColor(lr.variance >= 0 ? 22 : 185, lr.variance >= 0 ? 163 : 28, lr.variance >= 0 ? 74 : 28);
            doc.text(`${lr.variance >= 0 ? '+' : ''}${lr.variance.toFixed(2)} km`, lColX.varKm + 4, curY + 11);
            doc.setTextColor(lr.ratio >= 80 ? 22 : lr.ratio >= 60 ? 217 : 185, lr.ratio >= 80 ? 163 : lr.ratio >= 60 ? 119 : 28, lr.ratio >= 80 ? 74 : lr.ratio >= 60 ? 6 : 28);
            doc.text(`${lr.ratio.toFixed(1)}%`, lColX.pct + 4, curY + 11);
          } else {
            doc.text('N/A', lColX.mainP + 4, curY + 11);
            doc.text('N/A', lColX.spurP + 4, curY + 11);
            doc.text('N/A', lColX.totP + 4, curY + 11);
            doc.text('N/A', lColX.exec + 4, curY + 11);
            doc.text('N/A', lColX.varKm + 4, curY + 11);
            doc.text('N/A', lColX.pct + 4, curY + 11);
          }

          doc.setFont('times', 'normal');
          doc.setTextColor(71, 85, 105);
          let ly = curY + 10;
          descLines.forEach((l: string) => { doc.text(l, lColX.desc + 4, ly); ly += 9; });
          curY += lRowH;
        });

        // Total / Mean Layer km Summary Row
        const totLayerH = 16;
        if (curY + totLayerH > pageHeight - 55) {
          doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
        }
        doc.setFillColor(241, 245, 249);
        doc.rect(40, curY, pageWidth - 80, totLayerH, 'F');
        doc.setDrawColor(148, 163, 184);
        doc.rect(40, curY, pageWidth - 80, totLayerH, 'S');
        doc.setFont('times', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(15, 23, 42);
        doc.text('ALL LAYERS SUM', lColX.layer + 4, curY + 11);
        doc.text(`${audit.totalPlanKm.toFixed(2)} km`, lColX.totP + 4, curY + 11);
        doc.text(`${audit.totalExecKm.toFixed(2)} km`, lColX.exec + 4, curY + 11);
        doc.text(`${audit.varianceKm >= 0 ? '+' : ''}${audit.varianceKm.toFixed(2)} km`, lColX.varKm + 4, curY + 11);
        doc.text(`${audit.specificLayersRatio.toFixed(1)}%`, lColX.pct + 4, curY + 11);
        doc.setFont('times', 'normal');
        doc.text(
          `Cumulative across ${4 + (audit.hasCappingLayer ? 1 : 0) + (audit.hasDbmLayer ? 1 : 0)} active layers: ${audit.totalExecKm.toFixed(2)} km executed vs ${audit.totalPlanKm.toFixed(2)} km planned`,
          lColX.desc + 4,
          curY + 11
        );
        curY += totLayerH + 10;
        }

        // 2. Group Breakdown & Specific Criteria Weightage Score Table
        if (pdfSections.dossierCriteriaBreakdown) {
        const gColW = { group: 175, maxW: 56, earned: 66, deduct: 52, pct: 46, justification: 366.89 };
        const gColX = {
          group: 40,
          maxW: 40 + gColW.group,
          earned: 40 + gColW.group + gColW.maxW,
          deduct: 40 + gColW.group + gColW.maxW + gColW.earned,
          pct: 40 + gColW.group + gColW.maxW + gColW.earned + gColW.deduct,
          justification: 40 + gColW.group + gColW.maxW + gColW.earned + gColW.deduct + gColW.pct
        };

        const drawSpecHdr = (y: number) => {
          doc.setFillColor(30, 41, 59);
          doc.rect(40, y, pageWidth - 80, 18, 'F');
          doc.setFont('times', 'bold');
          doc.setFontSize(7.2);
          doc.setTextColor(255, 255, 255);
          doc.text('GROUP & SPECIFIC CRITERION', gColX.group + 4, y + 12);
          doc.text('WEIGHT / MAX', gColX.maxW + 3, y + 12);
          doc.text('WT SCORE GIVEN', gColX.earned + 3, y + 12);
          doc.text('DEDUCTED', gColX.deduct + 4, y + 12);
          doc.text('SCORE %', gColX.pct + 4, y + 12);
          doc.text('ITEMIZED DEDUCTIONS & SUPPORTING EVIDENCE / METRICS', gColX.justification + 4, y + 12);
          return 18;
        };

        if (curY + 46 > pageHeight - 55) {
          doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
        }
        curY += drawSpecHdr(curY);

        const totalPossibleWeight = spec.finalScore.totalMaxWeight || 100;

        spec.groups.forEach((grp) => {
          // 2A. Group Subtotal / Header Row
          doc.setFont('times', 'bold');
          doc.setFontSize(8);
          const grpTitleLines = doc.splitTextToSize(`GROUP ${grp.groupNumber}: ${grp.name.toUpperCase()}`, gColW.group - 8);
          doc.setFont('times', 'normal');
          doc.setFontSize(7.5);
          const grpJustLines = doc.splitTextToSize(`Group Summary: ${grp.summaryFinding}`, gColW.justification - 8);
          const grpRowH = Math.max(grpTitleLines.length * 9.5 + 8, grpJustLines.length * 9 + 8, 20);

          if (curY + grpRowH > pageHeight - 55) {
            doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
            curY += drawSpecHdr(curY);
          }

          doc.setFillColor(226, 232, 240); // slate-200 group subtotal strip
          doc.rect(40, curY, pageWidth - 80, grpRowH, 'F');
          doc.setDrawColor(148, 163, 184);
          doc.rect(40, curY, pageWidth - 80, grpRowH, 'S');
          doc.line(gColX.maxW, curY, gColX.maxW, curY + grpRowH);
          doc.line(gColX.earned, curY, gColX.earned, curY + grpRowH);
          doc.line(gColX.deduct, curY, gColX.deduct, curY + grpRowH);
          doc.line(gColX.pct, curY, gColX.pct, curY + grpRowH);
          doc.line(gColX.justification, curY, gColX.justification, curY + grpRowH);

          doc.setFont('times', 'bold');
          doc.setFontSize(7.8);
          doc.setTextColor(15, 23, 42);
          let gy = curY + 10;
          grpTitleLines.forEach((l: string) => { doc.text(l, gColX.group + 4, gy); gy += 9.5; });

          doc.text(`${grp.maxWeight.toFixed(1)}% (${grp.maxWeight.toFixed(1)}p)`, gColX.maxW + 3, curY + 11);
          doc.setTextColor(30, 58, 138);
          doc.text(`${grp.earnedPoints.toFixed(2)} / ${grp.maxWeight.toFixed(2)}`, gColX.earned + 3, curY + 11);
          doc.setTextColor(185, 28, 28);
          doc.text(`-${grp.deductionPoints.toFixed(2)}`, gColX.deduct + 4, curY + 11);
          doc.setTextColor(15, 23, 42);
          doc.text(`${grp.scorePct.toFixed(1)}%`, gColX.pct + 4, curY + 11);

          doc.setFont('times', 'bold');
          doc.setFontSize(7.3);
          doc.setTextColor(30, 41, 59);
          let gjy = curY + 10;
          grpJustLines.forEach((l: string) => { doc.text(l, gColX.justification + 4, gjy); gjy += 9; });

          curY += grpRowH;

          // 2B. Specific Sub-Criterion Rows with Explicit Weightage Score, Rule & Breach Highlight
          grp.subCriteria.forEach((sc, scIdx) => {
            const isBreach = sc.scorePct === 0 || sc.deductionJustification.includes('BREACH') || (sc.id === 'G6-4' && sc.deductionPoints > 0 && audit.expiredBondsCount > 0);
            doc.setFont('times', 'bold');
            doc.setFontSize(7.5);
            const scTitleLines = doc.splitTextToSize(`${sc.id}: ${sc.name}${isBreach ? ' [BREACH]' : ''}`, gColW.group - 12);
            const evidenceStr = (sc.evidenceMetrics || [])
              .slice(0, 4)
              .map(em => `${em.label}: ${em.value}`)
              .join(' | ');
            const ruleLine = sc.ruleApplied ? `Rule: ${sc.ruleApplied} — ` : '';
            const scDescText = evidenceStr
              ? `${ruleLine}${sc.deductionJustification} [Metrics: ${evidenceStr}]`
              : `${ruleLine}${sc.deductionJustification}`;
            doc.setFont('times', 'normal');
            doc.setFontSize(7.0);
            const scJustLines = doc.splitTextToSize(scDescText, gColW.justification - 8);
            const scRowH = Math.max(scTitleLines.length * 9 + 8, scJustLines.length * 8.2 + 8, 22);

            if (curY + scRowH > pageHeight - 55) {
              doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
              curY += drawSpecHdr(curY);
            }

            if (isBreach) {
              doc.setFillColor(254, 242, 242);
            } else {
              doc.setFillColor(scIdx % 2 === 0 ? 255 : 248, scIdx % 2 === 0 ? 255 : 250, scIdx % 2 === 0 ? 255 : 252);
            }
            doc.rect(40, curY, pageWidth - 80, scRowH, 'F');
            doc.setDrawColor(isBreach ? 252 : 203, isBreach ? 165 : 213, isBreach ? 165 : 225);
            doc.rect(40, curY, pageWidth - 80, scRowH, 'S');
            doc.line(gColX.maxW, curY, gColX.maxW, curY + scRowH);
            doc.line(gColX.earned, curY, gColX.earned, curY + scRowH);
            doc.line(gColX.deduct, curY, gColX.deduct, curY + scRowH);
            doc.line(gColX.pct, curY, gColX.pct, curY + scRowH);
            doc.line(gColX.justification, curY, gColX.justification, curY + scRowH);

            doc.setFont('times', isBreach ? 'bold' : 'normal');
            doc.setFontSize(7.3);
            doc.setTextColor(isBreach ? 153 : 30, isBreach ? 27 : 41, isBreach ? 27 : 59);
            let sy = curY + 10;
            scTitleLines.forEach((l: string) => { doc.text(l, gColX.group + 8, sy); sy += 9; });

            const scWeightPct = totalPossibleWeight > 0 ? (sc.maxPoints / totalPossibleWeight) * 100 : 0;
            doc.setFont('times', 'normal');
            doc.setFontSize(7.3);
            doc.setTextColor(71, 85, 105);
            doc.text(`${scWeightPct.toFixed(1)}% (${sc.maxPoints.toFixed(2)})`, gColX.maxW + 3, curY + 10);

            doc.setFont('times', 'bold');
            doc.setTextColor(15, 23, 42);
            doc.text(`${sc.earnedPoints.toFixed(2)} / ${sc.maxPoints.toFixed(2)}`, gColX.earned + 3, curY + 10);

            doc.setFont('times', 'normal');
            doc.setTextColor(sc.deductionPoints > 0 ? 185 : 22, sc.deductionPoints > 0 ? 28 : 163, sc.deductionPoints > 0 ? 28 : 74);
            doc.text(`-${sc.deductionPoints.toFixed(2)}`, gColX.deduct + 4, curY + 10);

            doc.setFont('times', 'bold');
            if (sc.scorePct >= 85) doc.setTextColor(22, 163, 74);
            else if (sc.scorePct >= 65) doc.setTextColor(217, 119, 6);
            else doc.setTextColor(185, 28, 28);
            doc.text(`${sc.scorePct.toFixed(1)}%`, gColX.pct + 4, curY + 10);

            doc.setFont('times', 'normal');
            doc.setFontSize(6.9);
            doc.setTextColor(51, 65, 85);
            let sjy = curY + 9.5;
            scJustLines.forEach((l: string) => { doc.text(l, gColX.justification + 4, sjy); sjy += 8.2; });

            curY += scRowH;
          });
        });

        // Grand Total Row on Criteria Table
        const grandRowH = 20;
        if (curY + grandRowH > pageHeight - 55) {
          doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
        }
        doc.setFillColor(30, 41, 59);
        doc.rect(40, curY, pageWidth - 80, grandRowH, 'F');
        doc.setFont('times', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(255, 255, 255);
        doc.text(`TOTAL WEIGHTED COMPLIANCE (${spec.groups.length} GROUPS)`, gColX.group + 4, curY + 13);
        doc.text(`100% (${spec.finalScore.totalMaxWeight.toFixed(0)})`, gColX.maxW + 3, curY + 13);
        doc.text(`${spec.finalScore.totalEarnedPoints.toFixed(2)} / ${spec.finalScore.totalMaxWeight.toFixed(0)}`, gColX.earned + 3, curY + 13);
        doc.text(`-${spec.finalScore.totalDeductions.toFixed(2)}`, gColX.deduct + 4, curY + 13);
        doc.text(`${spec.finalScore.compositeScorePct.toFixed(1)}%`, gColX.pct + 4, curY + 13);
        doc.text(
          `${spec.finalScore.classification}  |  Scale ${spec.finalScore.scaleValue.toFixed(2)} / 5.00`,
          gColX.justification + 4,
          curY + 13
        );
        curY += grandRowH + 4;
        }

        // 3. Action Plan & 4. Final Weighted Score Footer Box
        if (pdfSections.dossierActionPlan) {
        const actSummary = spec.actionPlan.slice(0, 4).map(a => `[${a.priority} • Due ${a.deadline}] ${a.area}: ${a.requiredAction}`).join(' | ');
        const finalText = `FINAL WEIGHTED SCORE: ${spec.finalScore.totalEarnedPoints.toFixed(2)} / ${spec.finalScore.totalMaxWeight.toFixed(0)} pts (${spec.finalScore.compositeScorePct.toFixed(1)}%) — ${spec.finalScore.classification} (Scale ${spec.finalScore.scaleValue.toFixed(2)}/5.00, Deductions: -${spec.finalScore.totalDeductions.toFixed(2)} pts) | ACTION PLAN: ${actSummary}`;
        doc.setFont('times', 'bold');
        doc.setFontSize(7.5);
        const finalLines = doc.splitTextToSize(finalText, pageWidth - 96);
        const finalH = finalLines.length * 9.5 + 10;
        if (curY + finalH > pageHeight - 55) {
          doc.addPage(); pageCount++; curY = 60; drawHeaderFooter();
        }
        doc.setFillColor(238, 242, 255);
        doc.rect(40, curY + 4, pageWidth - 80, finalH, 'F');
        doc.setDrawColor(165, 180, 252);
        doc.rect(40, curY + 4, pageWidth - 80, finalH, 'S');
        doc.setTextColor(30, 27, 75);
        let fy = curY + 15;
        finalLines.forEach((l: string) => { doc.text(l, 48, fy); fy += 9.5; });
        curY += finalH + 14;
        }
      });
      }
    }


    // Final Page Sign-off section
    if (pdfSections.signatureBlock) {
      if (curY + 90 > pageHeight - 55) {
        doc.addPage();
        pageCount++;
        curY = 75;
        drawHeaderFooter();
      }

      curY = drawUniversalSignatureBlock(doc, curY, 'p');
    }

    // Ensure page counts are correct in footer for all pages
    for (let j = 1; j <= pageCount; j++) {
      doc.setPage(j);
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`Page ${j} of ${pageCount}`, pageWidth - 60, pageHeight - 24);
    }

    doc.save(`ERA_Compliance_Audit_Report_${groupType}_${selectedGroup.replace(/\s+/g, '_')}.pdf`);
  };

  // Export Project Compliance & Performance Audit Report (CSV)
  const handleExportAuditCSV = () => {
    const isConsultantAuditCsv = groupType === 'consultant' || auditPerspective === 'consultant';
    const csvHeaders = [
      'Project Name',
      'Program Directorate',
      'PMO Grouping',
      'Client',
      isConsultantAuditCsv ? 'Consultant Engineer' : 'Contractor',
      'Classification',
      'Contract Type (DB/DBB)',
      'Total Section Length',
      'Signing Date',
      'Commencement Date',
      'Original Contract Completion Date',
      'Extension of Time (EOT Days)',
      'Revised Completion Date',
      'Physical Progress (%)',
      'Time Elapsed (%)',
      'Cost Performance Index',
      'Schedule Performance Index',
      'Expired Guarantees Count',
      'Original Contract Value (ETB)',
      'Revised Contract Value (ETB)',
      'Total Todate Bill Summary',
      'Price Adjustment',
      'Total Todate Certified IPC',
      'Earned Value',
      'Actual Cost',
      'Cost Variance',
      'Schedule Variance',
      'Estimate At Completion',
      'Provisional Sum (ETB)',
      'Advance Payment',
      'Advance Repayment'
    ];

    const formatDateForCSV = (dateStr: string) => {
      if (!dateStr) return '';
      try {
        const parts = dateStr.split('-');
        if (parts.length === 3) {
          const y = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10);
          const d = parseInt(parts[2], 10);
          if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
            return `${m}/${d}/${y}`;
          }
        }
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return dateStr;
        return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
      } catch {
        return dateStr;
      }
    };

    const addDaysToStartDate = (startDateStr: string, daysToAdd: number): string => {
      if (!startDateStr) return '';
      try {
        const parts = startDateStr.split('T')[0].split('-');
        if (parts.length === 3) {
          const y = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10) - 1;
          const d = parseInt(parts[2], 10);
          const targetDate = new Date(y, m, d + daysToAdd);
          return `${targetDate.getMonth() + 1}/${targetDate.getDate()}/${targetDate.getFullYear()}`;
        } else {
          const targetDate = new Date(startDateStr);
          targetDate.setDate(targetDate.getDate() + daysToAdd);
          return `${targetDate.getMonth() + 1}/${targetDate.getDate()}/${targetDate.getFullYear()}`;
        }
      } catch {
        return '';
      }
    };

    const formatFinancialForCSV = (val: number | string | undefined | null) => {
      if (val === undefined || val === null || val === '') return '';
      const num = typeof val === 'string' ? parseFloat(val) : val;
      if (isNaN(num)) return '';
      const rawValue = (Math.abs(num) > 0 && Math.abs(num) < 10000) ? num * 1000000 : num;
      if (rawValue % 1 === 0) {
        return rawValue.toFixed(0);
      }
      const strVal = rawValue.toString();
      const dotIndex = strVal.indexOf('.');
      if (dotIndex !== -1 && strVal.length - dotIndex - 1 === 1) {
        return rawValue.toFixed(2);
      }
      return rawValue.toFixed(2);
    };

    const rows = processedProjects.map(p => {
      const audit = getAuditMetrics(p);
      const totalDays = (p.origDays || 0) + (p.eotDays || 0) + (p.interimEotDays || 0);
      const origOffsetDays = (p.origDays || 0) > 0 ? (p.origDays || 0) - 1 : 0;
      const revOffsetDays = origOffsetDays + (p.eotDays || 0) + (p.interimEotDays || 0);

      // Date calculations
      let origCompletionDate = '';
      let revisedCompletionDate = '';
      if (p.startDate) {
        origCompletionDate = addDaysToStartDate(p.startDate, origOffsetDays);
        revisedCompletionDate = addDaysToStartDate(p.startDate, revOffsetDays);
      }

      // Time Elapsed calculation
      let timeElapsedPctCell = '0.00%';
      if (p.startDate) {
        if (totalDays <= 0) {
          timeElapsedPctCell = '0.00%';
        } else {
          const parseDate = (str: string) => {
            const pts = str.split('-');
            if (pts.length === 3) {
              return new Date(parseInt(pts[0], 10), parseInt(pts[1], 10) - 1, parseInt(pts[2], 10));
            }
            return new Date(str);
          };
          const comm = parseDate(p.startDate);
          comm.setHours(0, 0, 0, 0);

          const today = new Date();
          today.setHours(0, 0, 0, 0);

          let daysElapsed = 0;
          if (today.getTime() >= comm.getTime()) {
            const diffTime = today.getTime() - comm.getTime();
            daysElapsed = Math.floor(diffTime / (1000 * 60 * 60 * 24));
          }

          const pct = Math.min(100, (daysElapsed / totalDays) * 100);
          timeElapsedPctCell = `${pct.toFixed(2)}%`;
        }
      }

      // Physical Progress formatted
      const physicalProgressPctCell = p.physicalProgress !== undefined && p.physicalProgress !== null
        ? `${p.physicalProgress.toFixed(2)}%`
        : '0.00%';

      // Payment values extraction
      const getPaymentVal = (itemName: string) => {
        if (!p.payment) return undefined;
        const match = p.payment.find(item => item.item.trim().toLowerCase() === itemName.toLowerCase());
        return match ? match.amount : undefined;
      };

      const advPayment = formatFinancialForCSV(getPaymentVal('Advance Payment'));
      const advRepay = formatFinancialForCSV(getPaymentVal('Advance Repayment'));
      const billSummary = formatFinancialForCSV(getPaymentVal('Total Todate Bill Summary'));
      const priceAdj = formatFinancialForCSV(getPaymentVal('Price Adjustment'));
      const certifiedIpc = formatFinancialForCSV(getPaymentVal('Total Todate Certified IPC'));

      // Calculate EVM metrics dynamically for the CSV via unified engine
      const evm = calculateProjectEvm(p);
      const { BAC, AC, EV, PV, CPI, SPI, CV, SV, EAC } = evm;

      const cpiStr = CPI !== null && !isNaN(CPI) ? CPI.toFixed(3) : '';
      const spiStr = SPI !== null && !isNaN(SPI) ? SPI.toFixed(3) : '';
      const evStr = EV > 0 ? formatFinancialForCSV(EV) : '';
      const acStr = AC > 0 ? formatFinancialForCSV(AC) : '';
      const cvStr = formatFinancialForCSV(CV);
      const svStr = formatFinancialForCSV(SV);
      const eacStr = EAC > 0 ? formatFinancialForCSV(EAC) : '';

      return [
        p.name || 'Untitled Project',
        p.programDirectorate || 'Southern',
        p.pmo || 'PMO 1',
        p.client || 'N/A',
        isConsultantAuditCsv ? (p.consultant || 'N/A') : (p.contractor || 'N/A'),
        p.classification || 'N/A',
        p.contractType || 'DBB',
        p.lengthKm !== undefined && p.lengthKm !== null ? p.lengthKm : '',
        formatDateForCSV(p.signDate),
        formatDateForCSV(p.startDate),
        origCompletionDate,
        p.eotDays || 0,
        revisedCompletionDate,
        physicalProgressPctCell,
        timeElapsedPctCell,
        cpiStr,
        spiStr,
        audit.expiredBondsCount || 0,
        formatFinancialForCSV(p.origAmount),
        formatFinancialForCSV(p.origAmount + ((p.variation || 0) > 10000 ? (p.variation || 0) / 1_000_000 : (p.variation || 0))),
        billSummary,
        priceAdj,
        certifiedIpc,
        evStr,
        acStr,
        cvStr,
        svStr,
        eacStr,
        formatFinancialForCSV(p.provisionalSum),
        advPayment,
        advRepay
      ];
    });

    const csvContent = [
      csvHeaders.join(','),
      ...rows.map(row => row.map(v => {
        const cellString = String(v === null || v === undefined ? '' : v).replace(/"/g, '""');
        return cellString.includes(',') || cellString.includes('\n') || cellString.includes('"') 
          ? `"${cellString}"` 
          : cellString;
      }).join(','))
    ].join('\n');

    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `ERA_Compliance_Audit_Data_${groupType}_${selectedGroup.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export beautiful Matured Payments & Outstanding Claims report (CSV)
  const handleExportPaymentsCSV = () => {
    const csvHeaders = [
      'Project Name',
      'Client',
      'Consultant Engineer',
      'Contractor',
      'Program Directorate',
      'PMO Grouping',
      'USD Exchange Rate',
      'Total Certified IPCs',
      'Paid IPCs',
      'Outstanding Unpaid IPCs',
      'Matured Overdue IPCs (>56 Days)',
      'Total Certified Amount (ETB)',
      'Total Certified Amount (USD)',
      'Total Paid Amount (ETB)',
      'Total Paid Amount (USD)',
      'Total Outstanding Amount (ETB)',
      'Total Outstanding Amount (USD)',
      'Matured Overdue Amount (ETB)',
      'Matured Overdue Amount (USD)',
      'Combined Certified Amount (ETB equivalent)',
      'Combined Outstanding Amount (ETB equivalent)',
      'Combined Matured Amount (ETB equivalent)',
      'Payment Compliance Status',
      'Supervision Consultant Firm',
      'Consultant Total Invoices Count',
      'Consultant Unpaid Invoices Count',
      'Consultant Unpaid Net Amount (ETB)',
      'Consultant Unpaid Amount (USD)',
      'Consultant Combined Unpaid (ETB equivalent)',
      'Consultant Unpaid Invoice Numbers'
    ];

    const rows = processedProjects.map(p => {
      const m = getProjectPaymentMetrics(p);
      const cM = getProjectConsultantPaymentMetrics(p);
      return [
        p.name || 'Untitled Project',
        p.client || 'N/A',
        p.consultant || 'N/A',
        p.contractor || 'N/A',
        p.programDirectorate || 'Southern',
        p.pmo || 'PMO 1',
        p.usdExchangeRate || 28.0,
        m.totalIpcs,
        m.paidIpcs,
        m.unpaidIpcs,
        m.maturedIpcsCount,
        m.certEtb,
        m.certUsd,
        m.paidEtb,
        m.paidUsd,
        m.unpaidEtb,
        m.unpaidUsd,
        m.maturedEtb,
        m.maturedUsd,
        m.combinedCertified,
        m.combinedPaid,
        m.combinedUnpaid,
        m.combinedMatured,
        m.statusLabel,
        cM.consultantFirm,
        cM.totalInvoicesCount,
        cM.unpaidCount,
        cM.unpaidNetEtb,
        cM.unpaidUsd,
        cM.combinedUnpaidEtb,
        cM.unpaidInvoiceNos || 'None'
      ];
    });

    const csvContent = [
      csvHeaders.join(','),
      ...rows.map(row => row.map(v => {
        const cellString = String(v === null || v === undefined ? '' : v).replace(/"/g, '""');
        return cellString.includes(',') || cellString.includes('\n') || cellString.includes('"') 
          ? `"${cellString}"` 
          : cellString;
      }).join(','))
    ].join('\n');

    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `ERA_Matured_Payments_Data_${groupType}_${selectedGroup.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export beautiful Bond Guarantees report (CSV)
  const handleExportBondsCSV = () => {
    const csvHeaders = [
      'Project Name',
      'Client',
      'Consultant Engineer',
      'Contractor',
      'Program Directorate',
      'PMO Grouping',
      'Total Logged Bonds',
      'Valid & Active Bonds',
      'Expired Bonds',
      'Total Bonds Value (ETB)'
    ];

    const rows = processedProjects.map(p => {
      const bonds = p.bonds || [];
      const totalCount = bonds.length;
      const validCount = bonds.filter(b => b.status === 'Valid' || (b.status && (b.status.toLowerCase().includes('recovered') || b.status.toLowerCase().includes('returned') || b.status.toLowerCase().includes('amortized')))).length;
      const expiredCount = bonds.filter(b => {
        if (b.status && (b.status.toLowerCase().includes('recovered') || b.status.toLowerCase().includes('returned') || b.status.toLowerCase().includes('amortized') || b.status === 'N/A')) return false;
        if (b.status === 'Expired') return true;
        if (b.expireDate) {
          try { return new Date(b.expireDate) < new Date(); } catch { return false; }
        }
        return false;
      }).length;
      const totalVal = bonds.reduce((sum, b) => sum + (b.amount || 0), 0);

      return [
        p.name || 'Untitled Project',
        p.client || 'N/A',
        p.consultant || 'N/A',
        p.contractor || 'N/A',
        p.programDirectorate || 'Southern',
        p.pmo || 'PMO 1',
        totalCount,
        validCount,
        expiredCount,
        totalVal
      ];
    });

    const csvContent = [
      csvHeaders.join(','),
      ...rows.map(row => row.map(v => {
        const cellString = String(v === null || v === undefined ? '' : v).replace(/"/g, '""');
        return cellString.includes(',') || cellString.includes('\n') || cellString.includes('"') 
          ? `"${cellString}"` 
          : cellString;
      }).join(','))
    ].join('\n');

    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `ERA_Bond_Guarantees_Data_${groupType}_${selectedGroup.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export beautiful Bond Guarantees status report (PDF)
  const handleExportBondsPDF = () => {
    const doc = new jsPDF('l', 'pt', 'a4'); // Landscape A4 (841.89 pt x 595.28 pt)
    
    // Redirect helvetica to times for Times New Roman font support
    const originalSetFont = doc.setFont;
    (doc as any).setFont = function (this: any, fontName: string, fontStyle?: string, ...args: any[]) {
      const targetFont = fontName === 'helvetica' ? 'times' : fontName;
      return originalSetFont.call(this, targetFont, fontStyle, ...args);
    };

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    
    let curY = 115;
    let pageCount = 1;

    const drawHeaderFooter = () => {
      // Clean page border
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

      // Elegant blue compliance accent line
      doc.setDrawColor(37, 99, 235); // Blue bond accent
      doc.setLineWidth(3);
      doc.line(40, 25, pageWidth - 40, 25);

      // Official ERA Logo
      drawEraLogo(doc, 40, 28, 26, {
        withContainer: true,
        containerBg: [255, 255, 255],
        containerBorder: [226, 232, 240],
        borderRadius: 3
      });

      // Official Date Stamp Container (Top-Right, aligned with ERA Logo)
      const dsW3 = 130;
      const dsX3 = pageWidth - 40 - dsW3;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(dsX3, 28, dsW3, 26, 3, 3, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text("OFFICIAL DATE STAMP", dsX3 + 6, 35);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), dsX3 + 6, 43);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`TIME: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • OFFICIAL`, dsX3 + 6, 50);

      // Title & Metadata Block
      const maxTitleW3 = dsX3 - 72 - 12;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text("ETHIOPIAN ROADS ADMINISTRATION (ERA) • FINANCIAL & LEGAL COMPLIANCE", 72, 40);
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139); // slate-500
      const bondMetaStr = `CMS - SECURITIES & BANK GUARANTEES AUDIT REPORT • AUDITOR: ${currentUserObj.username.toUpperCase()}`;
      const wrappedBondMeta = doc.splitTextToSize(bondMetaStr, maxTitleW3);
      doc.text(wrappedBondMeta[0] || bondMetaStr, 72, 51);

      // Page numbers
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(`PAGE ${pageCount}`, pageWidth - 50, pageHeight - 30);
      
      doc.setFont('helvetica', 'normal');
      doc.text("CONFIDENTIAL - ERA ERP COMPLIANCE OFFICE", 40, pageHeight - 30);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.line(40, pageHeight - 45, pageWidth - 40, pageHeight - 45);
    };

    drawHeaderFooter();

    // Render Stats Cards Block at top of page 1
    const cardWidth = 175;
    const cardHeight = 50;
    const cardY = 70;

    // Card 1: Total Guarantees
    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(40, cardY, cardWidth, cardHeight, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("TOTAL LOGGED GUARANTEES", 48, cardY + 16);
    doc.setFontSize(12);
    doc.setTextColor(30, 41, 59);
    doc.text(`${bondStats.totalBondsCount} Guarantees`, 48, cardY + 32);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`Valued at ETB ${bondStats.totalBondsValue.toLocaleString()}`, 48, cardY + 44);

    // Card 2: Valid Guarantees
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40 + cardWidth + 10, cardY, cardWidth, cardHeight, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("VALID & ACTIVE GUARANTEES", 40 + cardWidth + 18, cardY + 16);
    doc.setFontSize(12);
    doc.setTextColor(16, 185, 129); // emerald-500
    doc.text(`${bondStats.validBondsCount} Valid`, 40 + cardWidth + 18, cardY + 32);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`ETB ${bondStats.validBondsValue.toLocaleString()}`, 40 + cardWidth + 18, cardY + 44);

    // Card 3: Expired Guarantees
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40 + (cardWidth + 10) * 2, cardY, cardWidth, cardHeight, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("CRITICAL EXPIRED GUARANTEES", 40 + (cardWidth + 10) * 2 + 8, cardY + 16);
    doc.setFontSize(12);
    doc.setTextColor(220, 38, 38); // red-600
    doc.text(`${bondStats.expiredBondsCount} Expired`, 40 + (cardWidth + 10) * 2 + 8, cardY + 32);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`ETB ${bondStats.expiredBondsValue.toLocaleString()}`, 40 + (cardWidth + 10) * 2 + 8, cardY + 44);

    // Card 4: Group Filter
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40 + (cardWidth + 10) * 3, cardY, cardWidth, cardHeight, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("GROUP CLASSIFICATION FOCUS", 40 + (cardWidth + 10) * 3 + 8, cardY + 16);
    doc.setFontSize(10);
    doc.setTextColor(79, 70, 229); // indigo-600
    const wrappedGroupText = doc.splitTextToSize(selectedGroup.toUpperCase(), cardWidth - 16);
    doc.text(wrappedGroupText[0] || '', 40 + (cardWidth + 10) * 3 + 8, cardY + 30);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`Query dimension: ${groupType.toUpperCase()}`, 40 + (cardWidth + 10) * 3 + 8, cardY + 44);

    curY = 145;

    // Headers
    const colX = {
      name: 40,
      bonds: 280,
      valid: 550,
      expired: 675
    };

    const drawTableHeader = (y: number) => {
      doc.setFillColor(30, 41, 59); // dark slate bg
      doc.rect(40, y, pageWidth - 80, 24, 'F');
      
      doc.setFont('times', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      
      doc.text("PROJECT ID & TITLE", colX.name + 6, y + 16);
      doc.text("TOTAL LOGGED GUARANTEES & BREAKDOWN", colX.bonds + 6, y + 16);
      doc.text("VALID & ACTIVE", colX.valid + 6, y + 16);
      doc.text("EXPIRED (CRITICAL)", colX.expired + 6, y + 16);
    };

    drawTableHeader(curY);
    curY += 24;

    processedProjects.forEach((p, idx) => {
      const bonds = p.bonds || [];
      const totalCount = bonds.length;
      const totalVal = bonds.reduce((sum, b) => sum + (b.amount || 0), 0);
      const validCount = bonds.filter(b => isBondValidOrRecovered(b.status)).length;
      const validVal = bonds.filter(b => isBondValidOrRecovered(b.status)).reduce((sum, b) => sum + (b.amount || 0), 0);
      const expiredCount = bonds.filter(b => getBondEvaluation(b).isExpired).length;
      const expiredVal = bonds.filter(b => getBondEvaluation(b).isExpired).reduce((sum, b) => sum + (b.amount || 0), 0);

      // Pre-calculate wrapped texts with strict boundary limits
      // Col 1: Name & Contractor (boundary: 228pt)
      doc.setFont('times', 'bold');
      doc.setFontSize(12);
      const cleanName = p.name.replace(/[^\x00-\x7F]/g, "");
      const wrappedName = doc.splitTextToSize(cleanName, 228);

      doc.setFont('times', 'normal');
      doc.setFontSize(12);
      const contractorText = `ID: ${p.id.toUpperCase().substring(0, 16)}  |  Contractor: ${p.contractor || 'N/A'}`;
      const wrappedContractor = doc.splitTextToSize(contractorText, 228);

      // Col 2: Total Logged & Bonds breakdown (boundary: 258pt)
      doc.setFont('times', 'bold');
      doc.setFontSize(12);
      const bondsSummaryText = `${totalCount} Guarantees (ETB ${totalVal.toLocaleString()})`;
      const wrappedBondsSummary = doc.splitTextToSize(bondsSummaryText, 258);

      doc.setFont('times', 'normal');
      doc.setFontSize(12);
      let bondLinesTotal = 0;
      const wrappedBonds = bonds.map((b) => {
         const bStatus = b.status || 'Unknown';
         const bAmountStr = (b.amount || 0) > 0 ? ` - ETB ${(b.amount || 0).toLocaleString()}` : '';
         const bText = `• ${b.type || 'Guarantee'}: ${bStatus} (${b.bank || 'Unknown Bank'}${bAmountStr})`;
         const splitBText = doc.splitTextToSize(bText, 258);
         bondLinesTotal += splitBText.length;
         return { split: splitBText, status: bStatus };
      });

      // Col 3: Valid (boundary: 113pt)
      doc.setFont('times', 'bold');
      doc.setFontSize(12);
      const validCountText = `${validCount} Valid`;
      const wrappedValidCount = doc.splitTextToSize(validCountText, 113);

      doc.setFont('times', 'normal');
      doc.setFontSize(12);
      const validValText = `ETB ${validVal.toLocaleString()}`;
      const wrappedValidVal = doc.splitTextToSize(validValText, 113);

      // Col 4: Expired (boundary: 115pt)
      let wrappedExpiredCount: string[] = [];
      let wrappedExpiredVal: string[] = [];
      if (expiredCount > 0) {
        doc.setFont('times', 'bold');
        doc.setFontSize(12);
        wrappedExpiredCount = doc.splitTextToSize(`${expiredCount} EXPIRED`, 115);
        wrappedExpiredVal = doc.splitTextToSize(`ETB ${expiredVal.toLocaleString()}`, 115);
      } else {
        doc.setFont('times', 'normal');
        doc.setFontSize(12);
        wrappedExpiredCount = doc.splitTextToSize("0 Expired", 115);
        wrappedExpiredVal = doc.splitTextToSize("No alert status", 115);
      }

      // Height calculations based on 12pt Times New Roman (15pt line spacing)
      const col1Height = (wrappedName.length * 15) + (wrappedContractor.length * 15) + 12;
      const col2Height = (wrappedBondsSummary.length * 15) + (bondLinesTotal * 15) + 12;
      const col3Height = (wrappedValidCount.length * 15) + (wrappedValidVal.length * 15) + 12;
      const col4Height = (wrappedExpiredCount.length * 15) + (wrappedExpiredVal.length * 15) + 12;
      const rowHeight = Math.max(52, col1Height, col2Height, col3Height, col4Height) + 12;

      if (curY + rowHeight > pageHeight - 55) {
        doc.addPage();
        pageCount++;
        curY = 55;
        drawHeaderFooter();
        drawTableHeader(curY);
        curY += 24;
      }

      // Zebra striping
      if (idx % 2 === 1) {
        doc.setFillColor(250, 251, 252);
        doc.rect(40, curY, pageWidth - 80, rowHeight, 'F');
      }

      // Border bottom
      doc.setDrawColor(241, 245, 249);
      doc.setLineWidth(0.5);
      doc.line(40, curY + rowHeight, pageWidth - 40, curY + rowHeight);

      // Col 1: Project Name & Contractor
      doc.setFont('times', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
      doc.text(wrappedName, colX.name + 6, curY + 18);
      
      doc.setFont('times', 'normal');
      doc.setFontSize(12);
      doc.setTextColor(100, 116, 139);
      doc.text(wrappedContractor, colX.name + 6, curY + 18 + (wrappedName.length * 15));

      // Col 2: Total Logged & Bonds Breakdown
      doc.setFont('times', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(51, 65, 85);
      doc.text(wrappedBondsSummary, colX.bonds + 6, curY + 18);
      
      doc.setFont('times', 'normal');
      doc.setFontSize(12);
      let currentBondsY = curY + 18 + (wrappedBondsSummary.length * 15) + 3;
      wrappedBonds.forEach((wb) => {
        if (isBondValidOrRecovered(wb.status)) {
            doc.setTextColor(16, 185, 129); // green
        } else if (wb.status === 'Expired') {
            doc.setTextColor(220, 38, 38); // red
        } else {
            doc.setTextColor(217, 119, 6); // amber
        }
        doc.text(wb.split, colX.bonds + 6, currentBondsY);
        currentBondsY += (wb.split.length * 15);
      });

      // Col 3: Valid
      doc.setFont('times', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(16, 185, 129);
      doc.text(wrappedValidCount, colX.valid + 6, curY + 18);
      doc.setFont('times', 'normal');
      doc.setFontSize(12);
      doc.setTextColor(100, 116, 139);
      doc.text(wrappedValidVal, colX.valid + 6, curY + 18 + (wrappedValidCount.length * 15));

      // Col 4: Expired
      if (expiredCount > 0) {
        doc.setFont('times', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(220, 38, 38);
        doc.text(wrappedExpiredCount, colX.expired + 6, curY + 18);
        doc.text(wrappedExpiredVal, colX.expired + 6, curY + 18 + (wrappedExpiredCount.length * 15));
      } else {
        doc.setFont('times', 'normal');
        doc.setFontSize(12);
        doc.setTextColor(100, 116, 139);
        doc.text(wrappedExpiredCount, colX.expired + 6, curY + 18);
        doc.setTextColor(148, 163, 184);
        doc.text(wrappedExpiredVal, colX.expired + 6, curY + 18 + (wrappedExpiredCount.length * 15));
      }

      curY += rowHeight;
    });

    // Final Page Sign-off section for Bonds & Guarantees
    if (curY + 75 > pageHeight - 55) {
      doc.addPage();
      pageCount++;
      curY = 75;
      drawHeaderFooter();
    }

    curY = drawUniversalSignatureBlock(doc, curY, 'p');

    // Ensure page counts are correct in footer for all pages
    for (let j = 1; j <= pageCount; j++) {
      doc.setPage(j);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`PAGE ${j} OF ${pageCount}`, pageWidth - 80, pageHeight - 30);
    }

    // Save PDF
    const gName = selectedGroup.replace(/\s+/g, '_');
    doc.save(`ERA_Bonds_Guarantee_Report_${groupType}_${gName}.pdf`);
  };

  // Export beautiful Matured Payments & Outstanding Claims report (PDF)
  const handleExportPaymentsPDF = () => {
    const doc = new jsPDF('l', 'pt', 'a4'); // Landscape A4 (841.89 pt x 595.28 pt)
    
    // Redirect helvetica to times for Times New Roman font support
    const originalSetFont = doc.setFont;
    (doc as any).setFont = function (this: any, fontName: string, fontStyle?: string, ...args: any[]) {
      const targetFont = fontName === 'helvetica' ? 'times' : fontName;
      return originalSetFont.call(this, targetFont, fontStyle, ...args);
    };

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    
    let curY = 115;
    let pageCount = 1;

    const drawHeaderFooter = () => {
      // Clean page border
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

      // Elegant Emerald compliance accent line
      doc.setDrawColor(16, 185, 129); // Emerald payment accent
      doc.setLineWidth(3);
      doc.line(40, 25, pageWidth - 40, 25);

      // Official ERA Logo
      drawEraLogo(doc, 40, 28, 26, {
        withContainer: true,
        containerBg: [255, 255, 255],
        containerBorder: [226, 232, 240],
        borderRadius: 3
      });

      // Official Date Stamp Container (Top-Right, aligned with ERA Logo)
      const dsW4 = 130;
      const dsX4 = pageWidth - 40 - dsW4;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(dsX4, 28, dsW4, 26, 3, 3, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text("OFFICIAL DATE STAMP", dsX4 + 6, 35);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), dsX4 + 6, 43);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`TIME: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • OFFICIAL`, dsX4 + 6, 50);

      // Title & Metadata Block
      const maxTitleW4 = dsX4 - 72 - 12;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text("ETHIOPIAN ROADS ADMINISTRATION (ERA) • FINANCIAL MONITORING", 72, 40);
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139); // slate-500
      const subTitleStr = `CMS - CONTRACT MONITORING & OUTSTANDING IPC CLAIMS AUDIT • AUDITOR: ${currentUserObj.username.toUpperCase()}`;
      const wrappedSubTitle = doc.splitTextToSize(subTitleStr, maxTitleW4);
      doc.text(wrappedSubTitle[0] || subTitleStr, 72, 51);

      // Footer line
      doc.setLineWidth(0.75);
      doc.setDrawColor(203, 213, 225); // slate-300
      doc.line(40, pageHeight - 38, pageWidth - 40, pageHeight - 38);

      // Header bottom divider line
      doc.line(40, 58, pageWidth - 40, 58);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184); // slate-400
      doc.text(`CONFIDENTIALITY CLAUSE: RESTRICTED TO GOVERNANCE & FINANCE RECONCILIATION TEAMS ONLY`, 40, pageHeight - 24);
      doc.text(`Page ${pageCount}`, pageWidth - 60, pageHeight - 24);
    };

    drawHeaderFooter();

    // Document Subject Headline
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(16, 185, 129); // emerald-600
    const groupNameStr = selectedGroup === 'All' ? 'ALL GROUPINGS (COMBINED STATS)' : selectedGroup.toUpperCase();
    const groupLabelStr = 
      groupType === 'directorate' ? 'PROGRAM DIRECTORATE' : 
      groupType === 'pmo' ? 'PMO GROUP' :
      groupType === 'contractor' ? 'CONTRACTOR' : 'CONSULTANT';
    const headlineText = `MATURED PAYMENT STATUS & OUTSTANDING CLAIMS DOSSIER: ${groupLabelStr} • ${groupNameStr}`;
    const headlineLines = doc.splitTextToSize(headlineText, pageWidth - 80);
    headlineLines.forEach((hLine: string, hIdx: number) => {
      doc.text(hLine, 40, 75 + hIdx * 11);
    });

    // Decorative thin separator
    const separatorY = 75 + (headlineLines.length * 11) + 4;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(1);
    doc.line(40, separatorY, pageWidth - 40, separatorY);

    // Top Compliance KPI Summary Blocks (with exact currency breakdowns and boundary wrapping)
    const cardGap = 10;
    const cardWidth = (pageWidth - 80 - (cardGap * 3)) / 4; 
    const cardY = separatorY + 8;
    const cardHeight = 62;
    const cardInnerPad = 8;
    const cardTextWidth = cardWidth - (cardInnerPad * 2);

    // KPI Card 1: Total Audited Contracts
    doc.setFillColor(236, 253, 245); // soft green
    doc.rect(40, cardY, cardWidth, cardHeight, 'F');
    doc.setDrawColor(167, 243, 208);
    doc.rect(40, cardY, cardWidth, cardHeight, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(16, 185, 129);
    const c1Title = doc.splitTextToSize("TOTAL ACTIVE PROJECTS", cardTextWidth);
    doc.text(c1Title[0] || "TOTAL ACTIVE PROJECTS", 40 + cardInnerPad, cardY + 14);
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    const c1Val = doc.splitTextToSize(`${processedProjects.length} Contracts`, cardTextWidth);
    doc.text(c1Val[0] || `${processedProjects.length} Contracts`, 40 + cardInnerPad, cardY + 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    const c1Sub1 = doc.splitTextToSize(`Total IPCs: ${paymentStats.totalIpcCount}`, cardTextWidth);
    doc.text(c1Sub1[0] || '', 40 + cardInnerPad, cardY + 41);
    const c1Sub2 = doc.splitTextToSize(`Paid: ${paymentStats.totalIpcCount - paymentStats.unpaidIpcCount} • Unpaid: ${paymentStats.unpaidIpcCount}`, cardTextWidth);
    doc.text(c1Sub2[0] || '', 40 + cardInnerPad, cardY + 52);

    // KPI Card 2: Total Certified Value (Exact ETB + USD)
    const card2X = 40 + cardWidth + cardGap;
    doc.setFillColor(248, 250, 252);
    doc.rect(card2X, cardY, cardWidth, cardHeight, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.rect(card2X, cardY, cardWidth, cardHeight, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    const c2Title = doc.splitTextToSize("TOTAL CERTIFIED CLAIMS", cardTextWidth);
    doc.text(c2Title[0] || "TOTAL CERTIFIED CLAIMS", card2X + cardInnerPad, cardY + 14);
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    const c2Etb = doc.splitTextToSize(`ETB: ${formatAccounting(paymentStats.totalCertifiedEtb, '')}`, cardTextWidth);
    doc.text(c2Etb[0] || '', card2X + cardInnerPad, cardY + 27);
    if (paymentStats.totalCertifiedUsd > 0) {
      const c2Usd = doc.splitTextToSize(`USD: $${formatAccounting(paymentStats.totalCertifiedUsd, '')}`, cardTextWidth);
      doc.text(c2Usd[0] || '', card2X + cardInnerPad, cardY + 39);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    const c2Eqv = doc.splitTextToSize(`Eqv: ETB ${paymentStats.combinedCertifiedEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, cardTextWidth);
    doc.text(c2Eqv[0] || '', card2X + cardInnerPad, cardY + 52);

    // KPI Card 3: Total Outstanding Unpaid (Exact ETB + USD)
    const card3X = 40 + (cardWidth + cardGap) * 2;
    doc.setFillColor(255, 251, 235); // soft amber
    doc.rect(card3X, cardY, cardWidth, cardHeight, 'F');
    doc.setDrawColor(253, 230, 138);
    doc.rect(card3X, cardY, cardWidth, cardHeight, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(180, 83, 9); // amber-700
    const c3Title = doc.splitTextToSize("TOTAL OUTSTANDING (UNPAID)", cardTextWidth);
    doc.text(c3Title[0] || "TOTAL OUTSTANDING (UNPAID)", card3X + cardInnerPad, cardY + 14);
    doc.setFontSize(7.5);
    doc.setTextColor(180, 83, 9);
    const c3Etb = doc.splitTextToSize(`ETB: ${formatAccounting(paymentStats.totalUnpaidEtb, '')}`, cardTextWidth);
    doc.text(c3Etb[0] || '', card3X + cardInnerPad, cardY + 27);
    if (paymentStats.totalUnpaidUsd > 0) {
      const c3Usd = doc.splitTextToSize(`USD: $${formatAccounting(paymentStats.totalUnpaidUsd, '')}`, cardTextWidth);
      doc.text(c3Usd[0] || '', card3X + cardInnerPad, cardY + 39);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(146, 64, 14);
    const c3Eqv = doc.splitTextToSize(`Eqv: ETB ${paymentStats.combinedUnpaidEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })} (${paymentStats.unpaidIpcCount} IPCs)`, cardTextWidth);
    doc.text(c3Eqv[0] || '', card3X + cardInnerPad, cardY + 52);

    // KPI Card 4: Critical Matured Overdue (Exact ETB + USD)
    const card4X = 40 + (cardWidth + cardGap) * 3;
    doc.setFillColor(254, 242, 242); // soft red
    doc.rect(card4X, cardY, cardWidth, cardHeight, 'F');
    doc.setDrawColor(252, 165, 165);
    doc.rect(card4X, cardY, cardWidth, cardHeight, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(185, 28, 28); // red-700
    const c4Title = doc.splitTextToSize("MATURED OVERDUE (>56 DAYS)", cardTextWidth);
    doc.text(c4Title[0] || "MATURED OVERDUE (>56 DAYS)", card4X + cardInnerPad, cardY + 14);
    doc.setFontSize(7.5);
    doc.setTextColor(185, 28, 28);
    const c4Etb = doc.splitTextToSize(`ETB: ${formatAccounting(paymentStats.totalMaturedEtb, '')}`, cardTextWidth);
    doc.text(c4Etb[0] || '', card4X + cardInnerPad, cardY + 27);
    if (paymentStats.totalMaturedUsd > 0) {
      const c4Usd = doc.splitTextToSize(`USD: $${formatAccounting(paymentStats.totalMaturedUsd, '')}`, cardTextWidth);
      doc.text(c4Usd[0] || '', card4X + cardInnerPad, cardY + 39);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(153, 27, 27);
    const c4Eqv = doc.splitTextToSize(`Eqv: ETB ${paymentStats.combinedMaturedEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })} (${paymentStats.maturedIpcCount} Overdue IPCs)`, cardTextWidth);
    doc.text(c4Eqv[0] || '', card4X + cardInnerPad, cardY + 52);

    const colWidths = {
      name: 170,
      ipcCount: 80,
      certified: 120,
      outstanding: 120,
      consultantUnpaid: 145,
      matured: 126.89
    };

    const colX = {
      name: 40,
      ipcCount: 40 + colWidths.name,
      certified: 40 + colWidths.name + colWidths.ipcCount,
      outstanding: 40 + colWidths.name + colWidths.ipcCount + colWidths.certified,
      consultantUnpaid: 40 + colWidths.name + colWidths.ipcCount + colWidths.certified + colWidths.outstanding,
      matured: 40 + colWidths.name + colWidths.ipcCount + colWidths.certified + colWidths.outstanding + colWidths.consultantUnpaid
    };

    const drawTableHeader = (y: number) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      const headerNameLines = doc.splitTextToSize("CONTRACT TITLE & CONTRACTOR", colWidths.name - 14);
      const headerIpcLines = doc.splitTextToSize("IPC COUNT & STATUS", colWidths.ipcCount - 14);
      const headerCertifiedLines = doc.splitTextToSize("CONTRACTOR CERTIFIED", colWidths.certified - 14);
      const headerOutstandingLines = doc.splitTextToSize("CONTRACTOR UNPAID", colWidths.outstanding - 14);
      const headerConsultantLines = doc.splitTextToSize("CONSULTANT UNPAID INVS", colWidths.consultantUnpaid - 14);
      const headerMaturedLines = doc.splitTextToSize("MATURED OVERDUE (>56d)", colWidths.matured - 14);

      const maxHeaderLines = Math.max(
        headerNameLines.length,
        headerIpcLines.length,
        headerCertifiedLines.length,
        headerOutstandingLines.length,
        headerConsultantLines.length,
        headerMaturedLines.length
      );
      const headerHeight = maxHeaderLines * 9.5 + 10;

      doc.setFillColor(15, 23, 42); // slate-900 (professional navy dark)
      doc.rect(40, y, pageWidth - 80, headerHeight, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);

      const drawHeaderCellLines = (lines: string[], x: number) => {
        const startY = y + (headerHeight - (lines.length * 9.5)) / 2 + 7.5;
        lines.forEach((line, idx) => {
          doc.text(line, x + 7, startY + idx * 9.5);
        });
      };

      drawHeaderCellLines(headerNameLines, colX.name);
      drawHeaderCellLines(headerIpcLines, colX.ipcCount);
      drawHeaderCellLines(headerCertifiedLines, colX.certified);
      drawHeaderCellLines(headerOutstandingLines, colX.outstanding);
      drawHeaderCellLines(headerConsultantLines, colX.consultantUnpaid);
      drawHeaderCellLines(headerMaturedLines, colX.matured);

      // Header border line
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(1);
      doc.line(40, y, pageWidth - 40, y);
      doc.line(40, y + headerHeight, pageWidth - 40, y + headerHeight);
      doc.line(40, y, 40, y + headerHeight);
      doc.line(pageWidth - 40, y, pageWidth - 40, y + headerHeight);

      // Vertical separators
      doc.line(colX.ipcCount, y, colX.ipcCount, y + headerHeight);
      doc.line(colX.certified, y, colX.certified, y + headerHeight);
      doc.line(colX.outstanding, y, colX.outstanding, y + headerHeight);
      doc.line(colX.consultantUnpaid, y, colX.consultantUnpaid, y + headerHeight);
      doc.line(colX.matured, y, colX.matured, y + headerHeight);

      return headerHeight;
    };

    curY = cardY + cardHeight + 12;
    const initialHeaderHeight = drawTableHeader(curY);
    curY += initialHeaderHeight;

    processedProjects.forEach((p, idx) => {
      const m = getProjectPaymentMetrics(p);
      const cM = getProjectConsultantPaymentMetrics(p);

      // Pre-calculate wrapped lines for Column 1
      const combinedTitle = p.name || 'Untitled Project';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      const titleLines = doc.splitTextToSize(combinedTitle, colWidths.name - 14);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      const subTextStr = `Contractor: ${p.contractor || 'N/A'}`;
      const subTextLines = doc.splitTextToSize(subTextStr, colWidths.name - 14);

      doc.setFontSize(6);
      const metaTextStr = `Dir: ${p.programDirectorate || 'N/A'} • PMO: ${p.pmo || 'N/A'} (1 USD = ${p.usdExchangeRate || 28.0} ETB)`;
      const metaTextLines = doc.splitTextToSize(metaTextStr, colWidths.name - 14);

      // Pre-calculate wrapped lines for Column 2
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      const ipcLines = doc.splitTextToSize(`${m.totalIpcs} Total IPCs`, colWidths.ipcCount - 14);
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      const ipcSubLines = doc.splitTextToSize(`${m.paidIpcs} Paid • ${m.unpaidIpcs} Unpaid`, colWidths.ipcCount - 14);

      const ipcStatusBadge = m.maturedIpcsCount > 0 
        ? `[!] ${m.maturedIpcsCount} Overdue (>56d)` 
        : m.unpaidIpcs > 0 
        ? `[*] ${m.unpaidIpcs} Pending` 
        : `[v] Fully Paid`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      const ipcBadgeLines = doc.splitTextToSize(ipcStatusBadge, colWidths.ipcCount - 14);

      // Pre-calculate wrapped lines for Column 3 (Certified)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      const certEtbLines = doc.splitTextToSize(`ETB: ${formatAccounting(m.certEtb, '')}`, colWidths.certified - 14);
      const certUsdLines = m.certUsd > 0 ? doc.splitTextToSize(`USD: $${formatAccounting(m.certUsd, '')}`, colWidths.certified - 14) : [];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      const certEqvLines = doc.splitTextToSize(`Eqv: ETB ${m.combinedCertified.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, colWidths.certified - 14);

      // Pre-calculate wrapped lines for Column 4 (Outstanding Contractor)
      const isOutstanding = m.combinedUnpaid > 0 || m.unpaidEtb > 0 || m.unpaidUsd > 0;
      doc.setFont('helvetica', isOutstanding ? 'bold' : 'normal');
      doc.setFontSize(isOutstanding ? 7.5 : 6.5);
      const outEtbLines = doc.splitTextToSize(isOutstanding ? `ETB: ${formatAccounting(m.unpaidEtb, '')}` : `ETB: 0.00`, colWidths.outstanding - 14);
      const outUsdLines = m.unpaidUsd > 0 ? doc.splitTextToSize(`USD: $${formatAccounting(m.unpaidUsd, '')}`, colWidths.outstanding - 14) : [];
      doc.setFont('helvetica', isOutstanding ? 'normal' : 'bold');
      doc.setFontSize(6.5);
      const outEqvLines = doc.splitTextToSize(
        isOutstanding 
          ? `Eqv: ETB ${m.combinedUnpaid.toLocaleString(undefined, { maximumFractionDigits: 0 })} (${m.unpaidIpcs} Pending)` 
          : `Fully Paid (0 Pending)`, 
        colWidths.outstanding - 14
      );

      // Pre-calculate wrapped lines for Column 5 (Supervision Consultant Unpaid Invoices)
      const isConsultantUnpaid = cM.unpaidCount > 0;
      doc.setFont('helvetica', isConsultantUnpaid ? 'bold' : 'normal');
      doc.setFontSize(isConsultantUnpaid ? 7.5 : 6.5);
      const consEtbLines = doc.splitTextToSize(isConsultantUnpaid ? `ETB: ${formatAccounting(cM.unpaidNetEtb, '')}` : `ETB: 0.00`, colWidths.consultantUnpaid - 14);
      const consUsdLines = (cM.hasUsdPayments && cM.unpaidUsd > 0) ? doc.splitTextToSize(`USD: $${formatAccounting(cM.unpaidUsd, '')}`, colWidths.consultantUnpaid - 14) : [];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      const consFirmLines = doc.splitTextToSize(`Cons: ${cM.consultantFirm}`, colWidths.consultantUnpaid - 14);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      const consBadgeText = isConsultantUnpaid 
        ? `! ${cM.unpaidCount} Unpaid (${cM.certifiedInvoices.length} Cert, ${cM.submittedInvoices.length} Sub)` 
        : cM.totalInvoicesCount > 0 ? `Fully Paid (${cM.totalInvoicesCount} Invs)` : `0 Invoices Logged`;
      const consBadgeLines = doc.splitTextToSize(
        consBadgeText,
        colWidths.consultantUnpaid - 14
      );

      // Pre-calculate wrapped lines for Column 6 (Contractor Matured Overdue IPCs >56d)
      const isMatured = m.combinedMatured > 0 || m.maturedEtb > 0 || m.maturedUsd > 0 || m.maturedIpcsCount > 0;

      doc.setFont('helvetica', isMatured ? 'bold' : 'normal');
      doc.setFontSize(isMatured ? 7.5 : 6.5);
      const matEtbLines = doc.splitTextToSize(isMatured ? `ETB: ${formatAccounting(m.maturedEtb, '')}` : `ETB: 0.00`, colWidths.matured - 14);
      const matUsdLines = m.maturedUsd > 0 ? doc.splitTextToSize(`USD: $${formatAccounting(m.maturedUsd, '')}`, colWidths.matured - 14) : [];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      const matEqvLines = doc.splitTextToSize(
        isMatured 
          ? `Eqv: ETB ${m.combinedMatured.toLocaleString(undefined, { maximumFractionDigits: 0 })}` 
          : `No Overdue Claims`, 
        colWidths.matured - 14
      );
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      const matBadgeLines = isMatured ? doc.splitTextToSize(`! ${m.maturedIpcsCount} Overdue IPCs (>56d)`, colWidths.matured - 14) : [];

      // Calculate total required heights per column
      const col1Height = (titleLines.length * 8.5) + (subTextLines.length * 7.5) + (metaTextLines.length * 7) + 12;
      const col2Height = (ipcLines.length * 8.5) + (ipcSubLines.length * 7.5) + (ipcBadgeLines.length * 7.5) + 12;
      const col3Height = (certEtbLines.length * 8.5) + (certUsdLines.length * 8.5) + (certEqvLines.length * 7.5) + 12;
      const col4Height = (outEtbLines.length * 8) + (outUsdLines.length * 8) + (outEqvLines.length * 7.5) + 12;
      const col5Height = (consEtbLines.length * 8) + (consUsdLines.length * 8) + (consFirmLines.length * 7) + (consBadgeLines.length * 7.5) + 12;
      const col6Height = (matEtbLines.length * 8) + (matUsdLines.length * 8) + (matEqvLines.length * 7.5) + (matBadgeLines.length * 7.5) + 12;

      const rowHeight = Math.max(col1Height, col2Height, col3Height, col4Height, col5Height, col6Height, 42);

      // Page break check with exact dynamic row height
      if (curY + rowHeight > pageHeight - 50) {
        doc.addPage();
        pageCount++;
        drawHeaderFooter();
        
        curY = 75;
        const headerHeight = drawTableHeader(curY);
        curY += headerHeight;
      }

      // Alternating background
      if (idx % 2 === 0) {
        doc.setFillColor(255, 255, 255);
      } else {
        doc.setFillColor(248, 250, 252); // slate-50
      }
      doc.rect(40, curY, pageWidth - 80, rowHeight, 'F');
      
      // Draw outer borders for each row
      doc.setDrawColor(203, 213, 225); // slate-300
      doc.setLineWidth(0.75);
      doc.rect(40, curY, pageWidth - 80, rowHeight, 'S');

      // Draw vertical separators for columns
      doc.line(colX.ipcCount, curY, colX.ipcCount, curY + rowHeight);
      doc.line(colX.certified, curY, colX.certified, curY + rowHeight);
      doc.line(colX.outstanding, curY, colX.outstanding, curY + rowHeight);
      doc.line(colX.consultantUnpaid, curY, colX.consultantUnpaid, curY + rowHeight);
      doc.line(colX.matured, curY, colX.matured, curY + rowHeight);

      // Render Column 1 (Title, Contractor, Directorate/PMO)
      let col1Y = curY + 9;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      titleLines.forEach((line: string) => {
        doc.text(line, colX.name + 7, col1Y);
        col1Y += 8.5;
      });
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      subTextLines.forEach((line: string) => {
        doc.text(line, colX.name + 7, col1Y);
        col1Y += 7.5;
      });

      doc.setFontSize(6);
      doc.setTextColor(148, 163, 184);
      metaTextLines.forEach((line: string) => {
        doc.text(line, colX.name + 7, col1Y);
        col1Y += 7;
      });

      // Render Column 2 (IPC Count & Status)
      let col2Y = curY + 9;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      ipcLines.forEach((line: string) => {
        doc.text(line, colX.ipcCount + 7, col2Y);
        col2Y += 8.5;
      });
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      ipcSubLines.forEach((line: string) => {
        doc.text(line, colX.ipcCount + 7, col2Y);
        col2Y += 7.5;
      });

      if (m.maturedIpcsCount > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(220, 38, 38); // red-600
      } else if (m.unpaidIpcs > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(217, 119, 6); // amber-600
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(16, 185, 129); // emerald-600
      }
      doc.setFontSize(6.5);
      ipcBadgeLines.forEach((line: string) => {
        doc.text(line, colX.ipcCount + 7, col2Y);
        col2Y += 7.5;
      });

      // Render Column 3 (Total Certified Value: ETB, USD, Eqv)
      let col3Y = curY + 9;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      certEtbLines.forEach((line: string) => {
        doc.text(line, colX.certified + 7, col3Y);
        col3Y += 8.5;
      });
      certUsdLines.forEach((line: string) => {
        doc.text(line, colX.certified + 7, col3Y);
        col3Y += 8.5;
      });
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      certEqvLines.forEach((line: string) => {
        doc.text(line, colX.certified + 7, col3Y);
        col3Y += 7.5;
      });

      // Render Column 4 (Outstanding Claims: exact ETB & USD)
      let col4Y = curY + 9;
      if (isOutstanding) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(180, 83, 9); // amber-700
        outEtbLines.forEach((line: string) => {
          doc.text(line, colX.outstanding + 7, col4Y);
          col4Y += 8;
        });
        outUsdLines.forEach((line: string) => {
          doc.text(line, colX.outstanding + 7, col4Y);
          col4Y += 8;
        });
        
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(146, 64, 14);
        outEqvLines.forEach((line: string) => {
          doc.text(line, colX.outstanding + 7, col4Y);
          col4Y += 7.5;
        });
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        outEtbLines.forEach((line: string) => {
          doc.text(line, colX.outstanding + 7, col4Y);
          col4Y += 7.5;
        });
        outUsdLines.forEach((line: string) => {
          doc.text(line, colX.outstanding + 7, col4Y);
          col4Y += 7.5;
        });
        
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(16, 185, 129); // emerald-600
        outEqvLines.forEach((line: string) => {
          doc.text(line, colX.outstanding + 7, col4Y);
          col4Y += 7.5;
        });
      }

      // Render Column 5 (Supervision Consultant Unpaid Invoices)
      let col5Y = curY + 9;
      if (isConsultantUnpaid) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(126, 34, 206); // purple-700
        consEtbLines.forEach((line: string) => {
          doc.text(line, colX.consultantUnpaid + 7, col5Y);
          col5Y += 8;
        });
        consUsdLines.forEach((line: string) => {
          doc.text(line, colX.consultantUnpaid + 7, col5Y);
          col5Y += 8;
        });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(100, 116, 139);
        consFirmLines.forEach((line: string) => {
          doc.text(line, colX.consultantUnpaid + 7, col5Y);
          col5Y += 7;
        });
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(107, 33, 168); // purple-800
        consBadgeLines.forEach((line: string) => {
          doc.text(line, colX.consultantUnpaid + 7, col5Y);
          col5Y += 7.5;
        });
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        consEtbLines.forEach((line: string) => {
          doc.text(line, colX.consultantUnpaid + 7, col5Y);
          col5Y += 7.5;
        });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(148, 163, 184);
        consFirmLines.forEach((line: string) => {
          doc.text(line, colX.consultantUnpaid + 7, col5Y);
          col5Y += 7;
        });
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(16, 185, 129); // emerald-600
        consBadgeLines.forEach((line: string) => {
          doc.text(line, colX.consultantUnpaid + 7, col5Y);
          col5Y += 7.5;
        });
      }

      // Render Column 6 (Matured Overdue: exact ETB & USD)
      let col6Y = curY + 9;
      if (isMatured) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(185, 28, 28); // red-700
        matEtbLines.forEach((line: string) => {
          doc.text(line, colX.matured + 7, col6Y);
          col6Y += 8;
        });
        matUsdLines.forEach((line: string) => {
          doc.text(line, colX.matured + 7, col6Y);
          col6Y += 8;
        });
        
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(153, 27, 27);
        matEqvLines.forEach((line: string) => {
          doc.text(line, colX.matured + 7, col6Y);
          col6Y += 7.5;
        });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(220, 38, 38);
        matBadgeLines.forEach((line: string) => {
          doc.text(line, colX.matured + 7, col6Y);
          col6Y += 7.5;
        });
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        matEtbLines.forEach((line: string) => {
          doc.text(line, colX.matured + 7, col6Y);
          col6Y += 7.5;
        });
        matUsdLines.forEach((line: string) => {
          doc.text(line, colX.matured + 7, col6Y);
          col6Y += 7.5;
        });
        matEqvLines.forEach((line: string) => {
          doc.text(line, colX.matured + 7, col6Y);
          col6Y += 7.5;
        });
      }

      curY += rowHeight;
    });

    // Render Grand Total Summary Row with boundary checks
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const sTitleLines = doc.splitTextToSize(`PORTFOLIO TOTALS (${processedProjects.length} Projects)`, colWidths.name - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const sSubLines = doc.splitTextToSize(`Consolidated payment audit figures for all audited contracts`, colWidths.name - 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const sIpcLines = doc.splitTextToSize(`${paymentStats.totalIpcCount} Total IPCs`, colWidths.ipcCount - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const sIpcSubLines = doc.splitTextToSize(`${paymentStats.totalIpcCount - paymentStats.unpaidIpcCount} Paid • ${paymentStats.unpaidIpcCount} Unpaid`, colWidths.ipcCount - 14);
    const sOverdueLines = paymentStats.maturedIpcCount > 0 ? doc.splitTextToSize(`! ${paymentStats.maturedIpcCount} Overdue IPCs`, colWidths.ipcCount - 14) : [];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const sCertEtbLines = doc.splitTextToSize(`ETB: ${formatAccounting(paymentStats.totalCertifiedEtb, '')}`, colWidths.certified - 14);
    const sCertUsdLines = paymentStats.totalCertifiedUsd > 0 ? doc.splitTextToSize(`USD: $${formatAccounting(paymentStats.totalCertifiedUsd, '')}`, colWidths.certified - 14) : [];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const sCertEqvLines = doc.splitTextToSize(`Eqv: ETB ${paymentStats.combinedCertifiedEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, colWidths.certified - 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const sOutEtbLines = doc.splitTextToSize(`ETB: ${formatAccounting(paymentStats.totalUnpaidEtb, '')}`, colWidths.outstanding - 14);
    const sOutUsdLines = paymentStats.totalUnpaidUsd > 0 ? doc.splitTextToSize(`USD: $${formatAccounting(paymentStats.totalUnpaidUsd, '')}`, colWidths.outstanding - 14) : [];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const sOutEqvLines = doc.splitTextToSize(`Eqv: ETB ${paymentStats.combinedUnpaidEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, colWidths.outstanding - 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const sConsEtbLines = doc.splitTextToSize(`ETB: ${formatAccounting(paymentStats.totalConsultantUnpaidNetEtb, '')}`, colWidths.consultantUnpaid - 14);
    const sConsUsdLines = paymentStats.totalConsultantUnpaidUsd > 0 ? doc.splitTextToSize(`USD: $${formatAccounting(paymentStats.totalConsultantUnpaidUsd, '')}`, colWidths.consultantUnpaid - 14) : [];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const sConsEqvLines = doc.splitTextToSize(`Eqv: ETB ${paymentStats.combinedConsultantUnpaidEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, colWidths.consultantUnpaid - 14);
    const sConsBadgeLines = doc.splitTextToSize(`! ${paymentStats.totalConsultantUnpaidCount} Total Unpaid Invs`, colWidths.consultantUnpaid - 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const sMatEtbLines = doc.splitTextToSize(`ETB: ${formatAccounting(paymentStats.totalMaturedEtb, '')}`, colWidths.matured - 14);
    const sMatUsdLines = paymentStats.totalMaturedUsd > 0 ? doc.splitTextToSize(`USD: $${formatAccounting(paymentStats.totalMaturedUsd, '')}`, colWidths.matured - 14) : [];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const sMatEqvLines = doc.splitTextToSize(`Eqv: ETB ${paymentStats.combinedMaturedEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, colWidths.matured - 14);
    const sMatBadgeLines = paymentStats.maturedIpcCount > 0 ? doc.splitTextToSize(`${paymentStats.maturedIpcCount} Overdue IPC Claims`, colWidths.matured - 14) : [];

    const sCol1H = (sTitleLines.length * 9) + (sSubLines.length * 8) + 14;
    const sCol2H = (sIpcLines.length * 8.5) + (sIpcSubLines.length * 7.5) + (sOverdueLines.length * 7.5) + 14;
    const sCol3H = (sCertEtbLines.length * 8.5) + (sCertUsdLines.length * 8.5) + (sCertEqvLines.length * 7.5) + 14;
    const sCol4H = (sOutEtbLines.length * 8.5) + (sOutUsdLines.length * 8.5) + (sOutEqvLines.length * 7.5) + 14;
    const sCol5H = (sConsEtbLines.length * 8.5) + (sConsUsdLines.length * 8.5) + (sConsEqvLines.length * 7.5) + (sConsBadgeLines.length * 7.5) + 14;
    const sCol6H = (sMatEtbLines.length * 8.5) + (sMatUsdLines.length * 8.5) + (sMatEqvLines.length * 7.5) + (sMatBadgeLines.length * 7.5) + 14;
    const summaryRowHeight = Math.max(sCol1H, sCol2H, sCol3H, sCol4H, sCol5H, sCol6H, 48);

    if (curY + summaryRowHeight > pageHeight - 50) {
      doc.addPage();
      pageCount++;
      drawHeaderFooter();
      curY = 75;
      const headerHeight = drawTableHeader(curY);
      curY += headerHeight;
    }

    doc.setFillColor(15, 23, 42); // slate-900 dark background
    doc.rect(40, curY, pageWidth - 80, summaryRowHeight, 'F');
    doc.setDrawColor(15, 23, 42);
    doc.rect(40, curY, pageWidth - 80, summaryRowHeight, 'S');

    // Vertical dividers in total row
    doc.setDrawColor(51, 65, 85);
    doc.line(colX.ipcCount, curY, colX.ipcCount, curY + summaryRowHeight);
    doc.line(colX.certified, curY, colX.certified, curY + summaryRowHeight);
    doc.line(colX.outstanding, curY, colX.outstanding, curY + summaryRowHeight);
    doc.line(colX.consultantUnpaid, curY, colX.consultantUnpaid, curY + summaryRowHeight);
    doc.line(colX.matured, curY, colX.matured, curY + summaryRowHeight);

    // Summary Col 1
    let sCol1Y = curY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    sTitleLines.forEach((line: string) => {
      doc.text(line, colX.name + 7, sCol1Y);
      sCol1Y += 9;
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    sSubLines.forEach((line: string) => {
      doc.text(line, colX.name + 7, sCol1Y);
      sCol1Y += 8;
    });

    // Summary Col 2
    let sCol2Y = curY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    sIpcLines.forEach((line: string) => {
      doc.text(line, colX.ipcCount + 7, sCol2Y);
      sCol2Y += 8.5;
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    sIpcSubLines.forEach((line: string) => {
      doc.text(line, colX.ipcCount + 7, sCol2Y);
      sCol2Y += 7.5;
    });
    if (paymentStats.maturedIpcCount > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(248, 113, 113); // red-400
      sOverdueLines.forEach((line: string) => {
        doc.text(line, colX.ipcCount + 7, sCol2Y);
        sCol2Y += 7.5;
      });
    }

    // Summary Col 3
    let sCol3Y = curY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    sCertEtbLines.forEach((line: string) => {
      doc.text(line, colX.certified + 7, sCol3Y);
      sCol3Y += 8.5;
    });
    sCertUsdLines.forEach((line: string) => {
      doc.text(line, colX.certified + 7, sCol3Y);
      sCol3Y += 8.5;
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    sCertEqvLines.forEach((line: string) => {
      doc.text(line, colX.certified + 7, sCol3Y);
      sCol3Y += 7.5;
    });

    // Summary Col 4
    let sCol4Y = curY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(251, 191, 36); // amber-400
    sOutEtbLines.forEach((line: string) => {
      doc.text(line, colX.outstanding + 7, sCol4Y);
      sCol4Y += 8.5;
    });
    sOutUsdLines.forEach((line: string) => {
      doc.text(line, colX.outstanding + 7, sCol4Y);
      sCol4Y += 8.5;
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(253, 230, 138);
    sOutEqvLines.forEach((line: string) => {
      doc.text(line, colX.outstanding + 7, sCol4Y);
      sCol4Y += 7.5;
    });

    // Summary Col 5 (Consultant Unpaid)
    let sCol5Y = curY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(216, 180, 254); // purple-300
    sConsEtbLines.forEach((line: string) => {
      doc.text(line, colX.consultantUnpaid + 7, sCol5Y);
      sCol5Y += 8.5;
    });
    sConsUsdLines.forEach((line: string) => {
      doc.text(line, colX.consultantUnpaid + 7, sCol5Y);
      sCol5Y += 8.5;
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(233, 213, 255);
    sConsEqvLines.forEach((line: string) => {
      doc.text(line, colX.consultantUnpaid + 7, sCol5Y);
      sCol5Y += 7.5;
    });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(243, 232, 255);
    sConsBadgeLines.forEach((line: string) => {
      doc.text(line, colX.consultantUnpaid + 7, sCol5Y);
      sCol5Y += 7.5;
    });

    // Summary Col 6 (Matured Overdue)
    let sCol6Y = curY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(248, 113, 113); // red-400
    sMatEtbLines.forEach((line: string) => {
      doc.text(line, colX.matured + 7, sCol6Y);
      sCol6Y += 8.5;
    });
    sMatUsdLines.forEach((line: string) => {
      doc.text(line, colX.matured + 7, sCol6Y);
      sCol6Y += 8.5;
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(254, 202, 202);
    sMatEqvLines.forEach((line: string) => {
      doc.text(line, colX.matured + 7, sCol6Y);
      sCol6Y += 7.5;
    });
    if (paymentStats.maturedIpcCount > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(254, 226, 226);
      sMatBadgeLines.forEach((line: string) => {
        doc.text(line, colX.matured + 7, sCol6Y);
        sCol6Y += 7.5;
      });
    }

    curY += summaryRowHeight;

    // Final Page Sign-off section for Matured Payments
    if (curY + 75 > pageHeight - 55) {
      doc.addPage();
      pageCount++;
      curY = 75;
      drawHeaderFooter();
    }

    curY = drawUniversalSignatureBlock(doc, curY, 'l');

    // Ensure page counts are correct in footer for all pages
    for (let j = 1; j <= pageCount; j++) {
      doc.setPage(j);
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`Page ${j} of ${pageCount}`, pageWidth - 60, pageHeight - 24);
    }

    // Save PDF
    const gName = selectedGroup.replace(/\s+/g, '_');
    doc.save(`ERA_Matured_Payments_Report_${groupType}_${gName}.pdf`);
  };

  // Export Supervision Personnel Workload & Staff Status Report (CSV)
  const handleExportSupervisionStaffCSV = () => {
    const csvHeaders = [
      'Project ID',
      'Project Name',
      'Program Directorate',
      'PMO Grouping',
      'Contractor',
      'Supervision Consultant Firm',
      'Resident Engineer',
      'Staff Member ID',
      'Staff Member Name',
      'Position / Role',
      'Staff Category',
      'Date of Assignment',
      'Demobilization Date',
      'Employment / Site Status',
      'Man-Months Allocated',
      'Man-Months Expended',
      'Remaining Man-Months',
      'Workload Utilization %',
      'Qualifications',
      'Site Station / Office',
      'Consultant Fee Invoiced (ETB)',
      'Consultant Fee Paid (ETB)'
    ];

    const rows: (string | number)[][] = [];

    processedProjects.forEach(p => {
      const m = getProjectSupervisionStaffMetrics(p);
      const personnel = m.personnel;

      if (personnel.length === 0) {
        // Output row with project level summary even if no itemized staff
        rows.push([
          p.id || 'N/A',
          p.name || 'Untitled Project',
          p.programDirectorate || 'Southern',
          p.pmo || 'PMO 1',
          p.contractor || 'N/A',
          m.firmName,
          m.reName || 'N/A',
          'N/A',
          'No Staff Registered',
          'N/A',
          'N/A',
          'N/A',
          'N/A',
          m.statusLabel,
          0,
          0,
          0,
          '0.0%',
          'N/A',
          'N/A',
          m.totalInvoicedEtb,
          m.totalPaidEtb
        ]);
      } else {
        personnel.forEach(person => {
          const expendedInput = person.manMonthsInput ?? (person as any).manMonthsExpended ?? 0;
          const rem = Math.max(0, (person.manMonthsAllocated || 0) - expendedInput);
          const utilPct = (person.manMonthsAllocated || 0) > 0 
            ? ((expendedInput / (person.manMonthsAllocated || 1)) * 100).toFixed(1) + '%'
            : '0.0%';

          rows.push([
            p.id || 'N/A',
            p.name || 'Untitled Project',
            p.programDirectorate || 'Southern',
            p.pmo || 'PMO 1',
            p.contractor || 'N/A',
            m.firmName,
            m.reName || 'N/A',
            person.id || 'N/A',
            person.name || 'Unnamed',
            person.position || 'Specialist',
            person.category || 'Key Personnel',
            person.assignmentDate || 'N/A',
            person.demobilizationDate || 'Ongoing',
            person.status || 'Active',
            person.manMonthsAllocated || 0,
            expendedInput,
            rem,
            utilPct,
            person.qualification || 'N/A',
            person.siteStation || 'Main Site Camp',
            m.totalInvoicedEtb,
            m.totalPaidEtb
          ]);
        });
      }
    });

    const csvContent = [
      csvHeaders.join(','),
      ...rows.map(row => row.map(v => {
        const cellString = String(v === null || v === undefined ? '' : v).replace(/"/g, '""');
        return cellString.includes(',') || cellString.includes('\n') || cellString.includes('"') 
          ? `"${cellString}"` 
          : cellString;
      }).join(','))
    ].join('\n');

    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `ERA_Supervision_Staff_Workload_${groupType}_${selectedGroup.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export beautiful Supervision Personnel Workload & Staff Status Report (PDF)
  const handleExportSupervisionStaffPDF = () => {
    const doc = new jsPDF('l', 'pt', 'a4'); // Landscape A4 (841.89 pt x 595.28 pt)
    
    // Redirect helvetica to times for Times New Roman font support
    const originalSetFont = doc.setFont;
    (doc as any).setFont = function (this: any, fontName: string, fontStyle?: string, ...args: any[]) {
      const targetFont = fontName === 'helvetica' ? 'times' : fontName;
      return originalSetFont.call(this, targetFont, fontStyle, ...args);
    };

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    
    let curY = 115;
    let pageCount = 1;

    const drawHeaderFooter = () => {
      // Clean page border
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

      // Purple / Indigo supervision accent line
      doc.setDrawColor(99, 102, 241); // indigo-500
      doc.setLineWidth(3);
      doc.line(40, 25, pageWidth - 40, 25);

      // Official ERA Logo
      drawEraLogo(doc, 40, 28, 26, {
        withContainer: true,
        containerBg: [255, 255, 255],
        containerBorder: [226, 232, 240],
        borderRadius: 3
      });

      // Official Date Stamp Container (Top-Right, aligned with ERA Logo)
      const dsW5 = 130;
      const dsX5 = pageWidth - 40 - dsW5;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(dsX5, 28, dsW5, 26, 3, 3, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text("OFFICIAL DATE STAMP", dsX5 + 6, 35);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), dsX5 + 6, 43);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`TIME: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • OFFICIAL`, dsX5 + 6, 50);

      // Title & Metadata Block
      const maxTitleW5 = dsX5 - 72 - 12;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text("ETHIOPIAN ROADS ADMINISTRATION (ERA) • ENGINEERING CONSULTANCY AUDIT", 72, 40);
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139); // slate-500
      const supMetaStr = `CMS - SUPERVISION PERSONNEL WORKLOAD & STAFFING STATUS • AUDITOR: ${currentUserObj.username.toUpperCase()}`;
      const wrappedSupMeta = doc.splitTextToSize(supMetaStr, maxTitleW5);
      doc.text(wrappedSupMeta[0] || supMetaStr, 72, 51);

      // Page numbers
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(`PAGE ${pageCount}`, pageWidth - 50, pageHeight - 30);
      
      doc.setFont('helvetica', 'normal');
      doc.text("CONFIDENTIAL - ERA SUPERVISION CONSULTANT MONITORING OFFICE", 40, pageHeight - 30);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.line(40, pageHeight - 45, pageWidth - 40, pageHeight - 45);
    };

    drawHeaderFooter();

    // Render Stats Cards Block at top of page 1
    const cardWidth = 175;
    const cardHeight = 50;
    const cardY = 70;

    // Card 1: Total Mobilized Staff
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(40, cardY, cardWidth, cardHeight, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("TOTAL MOBILIZED PERSONNEL", 48, cardY + 16);
    doc.setFontSize(12);
    doc.setTextColor(30, 41, 59);
    doc.text(`${supervisionStaffStats.activePersonnelCount} Active / ${supervisionStaffStats.totalPersonnelCount} Staff`, 48, cardY + 32);
    doc.setFontSize(7);
    doc.setTextColor(16, 185, 129); // emerald green
    doc.text(`${supervisionStaffStats.activeStaffPct.toFixed(0)}% Mobilization Rate (${supervisionStaffStats.demobilizedPersonnelCount} Demobilized)`, 48, cardY + 44);

    // Card 2: Key Personnel & REs
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40 + cardWidth + 10, cardY, cardWidth, cardHeight, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("KEY EXPERTS & RESIDENT ENGINEERS", 40 + cardWidth + 18, cardY + 16);
    doc.setFontSize(12);
    doc.setTextColor(79, 70, 229); // indigo-600
    doc.text(`${supervisionStaffStats.activeKeyPersonnelCount} Active Key Experts`, 40 + cardWidth + 18, cardY + 32);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`${supervisionStaffStats.residentEngineersCount} Resident Engineers across ${supervisionStaffStats.totalProjectsWithConsultant} Projects`, 40 + cardWidth + 18, cardY + 44);

    // Card 3: Workload Input MM
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40 + (cardWidth + 10) * 2, cardY, cardWidth, cardHeight, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("WORKLOAD MAN-MONTHS (MM)", 40 + (cardWidth + 10) * 2 + 8, cardY + 16);
    doc.setFontSize(12);
    doc.setTextColor(14, 116, 144); // cyan-700
    doc.text(`${supervisionStaffStats.totalExpendedMM.toFixed(1)} / ${supervisionStaffStats.totalAllocatedMM.toFixed(1)} MM`, 40 + (cardWidth + 10) * 2 + 8, cardY + 32);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`${supervisionStaffStats.overallWorkloadPct.toFixed(0)}% Workload Input Utilized`, 40 + (cardWidth + 10) * 2 + 8, cardY + 44);

    // Card 4: Group Focus
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40 + (cardWidth + 10) * 3, cardY, cardWidth, cardHeight, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("AUDIT GROUP CLASSIFICATION", 40 + (cardWidth + 10) * 3 + 8, cardY + 16);
    doc.setFontSize(10);
    doc.setTextColor(79, 70, 229);
    const wrappedGroupText = doc.splitTextToSize(selectedGroup.toUpperCase(), cardWidth - 16);
    doc.text(wrappedGroupText[0] || '', 40 + (cardWidth + 10) * 3 + 8, cardY + 30);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`Query dimension: ${groupType.toUpperCase()}`, 40 + (cardWidth + 10) * 3 + 8, cardY + 44);

    curY = 145;

    // Headers geometry
    const colX = {
      name: 40,
      consultant: 260,
      staffing: 480,
      workload: 620,
      status: 730
    };

    const drawTableHeader = (y: number) => {
      doc.setFillColor(30, 41, 59); // dark slate bg
      doc.rect(40, y, pageWidth - 80, 24, 'F');
      
      doc.setFont('times', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      
      doc.text("PROJECT ID & TITLE", colX.name + 6, y + 16);
      doc.text("SUPERVISION CONSULTANT FIRM & RE", colX.consultant + 6, y + 16);
      doc.text("STAFF MOBILIZATION", colX.staffing + 6, y + 16);
      doc.text("WORKLOAD (MM)", colX.workload + 6, y + 16);
      doc.text("STATUS", colX.status + 6, y + 16);
    };

    drawTableHeader(curY);
    curY += 24;

    processedProjects.forEach((p, idx) => {
      const m = getProjectSupervisionStaffMetrics(p);

      // Pre-calculate wrapped texts
      doc.setFont('times', 'bold');
      doc.setFontSize(10.5);
      const cleanName = p.name.replace(/[^\x00-\x7F]/g, "");
      const wrappedName = doc.splitTextToSize(cleanName, 210);

      doc.setFont('times', 'normal');
      doc.setFontSize(8.5);
      const subText = `ID: ${p.id.toUpperCase().substring(0, 12)} | Dir: ${p.programDirectorate || 'Southern'} | PMO: ${p.pmo || 'PMO 1'}`;
      const wrappedSub = doc.splitTextToSize(subText, 210);

      doc.setFont('times', 'bold');
      doc.setFontSize(9.5);
      const firmText = m.firmName;
      const wrappedFirm = doc.splitTextToSize(firmText, 210);

      doc.setFont('times', 'normal');
      doc.setFontSize(8.5);
      const reText = `RE: ${m.reName || 'Assigned in Field'} ${m.rePhone ? `(${m.rePhone})` : ''}`;
      const wrappedRE = doc.splitTextToSize(reText, 210);

      // Highlight Key staff members
      const keyStaffHighlights = m.personnel.filter(x => x.category === 'Key Personnel').slice(0, 3).map(
        x => `• ${x.position}: ${x.name} (${x.status || 'Active'})`
      );

      // Calculate row height
      const col1Height = (wrappedName.length * 12) + (wrappedSub.length * 10) + 12;
      const col2Height = (wrappedFirm.length * 12) + (wrappedRE.length * 10) + (keyStaffHighlights.length * 9) + 12;
      const rowHeight = Math.max(54, col1Height, col2Height);

      // Page break check
      if (curY + rowHeight > pageHeight - 50) {
        doc.addPage();
        pageCount++;
        drawHeaderFooter();
        curY = 60;
        drawTableHeader(curY);
        curY += 24;
      }

      // Zebra background
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(40, curY, pageWidth - 80, rowHeight, 'F');
      }

      // Bottom border
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.line(40, curY + rowHeight, pageWidth - 40, curY + rowHeight);

      // Col 1: Project Name & Directorate
      doc.setFont('times', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(30, 41, 59);
      doc.text(wrappedName, colX.name + 6, curY + 15);

      doc.setFont('times', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(wrappedSub, colX.name + 6, curY + 15 + (wrappedName.length * 12));

      // Col 2: Supervision Consultant & RE
      doc.setFont('times', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(79, 70, 229); // indigo
      doc.text(wrappedFirm, colX.consultant + 6, curY + 15);

      doc.setFont('times', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(wrappedRE, colX.consultant + 6, curY + 15 + (wrappedFirm.length * 12));

      if (keyStaffHighlights.length > 0) {
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        keyStaffHighlights.forEach((line, kIdx) => {
          doc.text(line, colX.consultant + 6, curY + 15 + (wrappedFirm.length * 12) + (wrappedRE.length * 10) + (kIdx * 9));
        });
      }

      // Col 3: Staff Mobilization
      doc.setFont('times', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(30, 41, 59);
      doc.text(`${m.activeStaff} Active / ${m.totalStaff} Total`, colX.staffing + 6, curY + 16);

      doc.setFont('times', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(16, 185, 129); // emerald
      doc.text(`${m.activeKeyStaffCount} Key Experts on site`, colX.staffing + 6, curY + 28);
      if (m.demobilizedStaff > 0) {
        doc.setTextColor(148, 163, 184);
        doc.text(`${m.demobilizedStaff} Demobilized`, colX.staffing + 6, curY + 39);
      }

      // Col 4: Workload MM
      doc.setFont('times', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(14, 116, 144); // cyan-700
      doc.text(`${m.expendedMM.toFixed(1)} / ${m.allocatedMM.toFixed(1)} MM`, colX.workload + 6, curY + 16);

      doc.setFont('times', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`${m.workloadPct.toFixed(0)}% Utilized (${m.remainingMM.toFixed(1)} MM rem)`, colX.workload + 6, curY + 28);

      // Col 5: Status
      doc.setFont('times', 'bold');
      doc.setFontSize(8.5);
      if (m.statusLabel === 'Fully Mobilized') {
        doc.setTextColor(16, 185, 129); // emerald
      } else if (m.statusLabel === 'Staffing Gaps') {
        doc.setTextColor(217, 119, 6); // amber
      } else if (m.statusLabel === 'Demobilized') {
        doc.setTextColor(100, 116, 139); // slate
      } else {
        doc.setTextColor(79, 70, 229); // indigo
      }
      doc.text(m.statusLabel, colX.status + 6, curY + 16);

      curY += rowHeight;
    });

    curY = drawUniversalSignatureBlock(doc, curY, 'l');

    // Save PDF
    const gName = selectedGroup.replace(/\s+/g, '_');
    doc.save(`ERA_Supervision_Staff_Workload_Report_${groupType}_${gName}.pdf`);
  };

  const handlePrintWorkloadReport = () => {
    printWorkloadReportDocument({
      projects: processedProjects,
      reportTitle: 'SUPERVISION CONSULTANT PERSONNEL WORKLOAD & PROJECT COMMITMENTS REPORT',
      subtitle: `${groupType.toUpperCase()}: ${selectedGroup.toUpperCase()} (${processedProjects.length} PROJECTS SUMMARY)`,
      auditorName: currentUserObj?.username || 'ERA AUDITOR'
    });
  };

  // --- PROGRESS COMPARISON LOGIC & RESOLUTION ---
  const activeComparisonProject = useMemo(() => {
    if (selectedComparisonProjectId) {
      const found = processedProjects.find(p => p.id === selectedComparisonProjectId);
      if (found) return found;
    }
    return processedProjects[0] || null;
  }, [processedProjects, selectedComparisonProjectId]);

  interface MilestonePeriodOption {
    key: string;
    monthLabel: string;
    quarterLabel: string;
    efyLabel: string;
    isLive?: boolean;
    contractor: { month: number; quarter: number; efy: number; todate: number };
    era: { month: number; quarter: number; efy: number; todate: number };
    actual: { month: number; quarter: number; efy: number; todate: number };
    physicalProgress?: number;
  }

  const isGenericPeriod = isGenericMilestonePeriod;
  const canonicalizeMonthLabel = canonicalizeMilestoneMonth;
  const canonicalizeEfyLabel = canonicalizeMilestoneEfy;
  const canonicalizeQuarterLabel = canonicalizeMilestoneQuarter;

  // Helper to resolve the exact month name (e.g. "September 2026")
  const resolveExactMonth = (proj?: Project | null, rawMonth?: string): string => {
    const candidate =
      (rawMonth && !isGenericPeriod(rawMonth) && rawMonth) ||
      (proj?.progressPlanLabels?.monthLabel && !isGenericPeriod(proj.progressPlanLabels.monthLabel) && proj.progressPlanLabels.monthLabel) ||
      (proj?.progressPlanHistory?.find(h => h.monthLabel && !isGenericPeriod(h.monthLabel))?.monthLabel) ||
      (projects?.find(p => p.progressPlanLabels?.monthLabel && !isGenericPeriod(p.progressPlanLabels.monthLabel))?.progressPlanLabels?.monthLabel) ||
      "September 2024";
    return canonicalizeMonthLabel(candidate, proj?.progressPlanLabels?.efyLabel) || "September 2024";
  };

  // Helper to resolve the exact 3-month July-June EFY quarter name (e.g. 'July 2026-September 2026')
  const resolveExactQuarter = (proj?: Project | null, rawQuarter?: string, exactMonth?: string): string => {
    const candidate =
      (rawQuarter && !isGenericPeriod(rawQuarter) && rawQuarter) ||
      (proj?.progressPlanLabels?.quarterLabel && !isGenericPeriod(proj.progressPlanLabels.quarterLabel) && proj.progressPlanLabels.quarterLabel) ||
      (proj?.progressPlanHistory?.find(h => h.quarterLabel && !isGenericPeriod(h.quarterLabel))?.quarterLabel) ||
      '';
    return canonicalizeQuarterLabel(candidate, exactMonth, proj?.progressPlanLabels?.efyLabel);
  };

  // Helper to resolve the exact EFY (e.g. '2017' or '2018')
  const resolveExactEfy = (proj?: Project | null, rawEfy?: string, exactMonth?: string): string => {
    const candidate =
      (rawEfy && !isGenericPeriod(rawEfy) && rawEfy) ||
      (proj?.progressPlanLabels?.efyLabel && !isGenericPeriod(proj.progressPlanLabels.efyLabel) && proj.progressPlanLabels.efyLabel) ||
      (proj?.progressPlanHistory?.find(h => h.efyLabel && !isGenericPeriod(h.efyLabel))?.efyLabel) ||
      (projects?.find(p => p.progressPlanLabels?.efyLabel && !isGenericPeriod(p.progressPlanLabels.efyLabel))?.progressPlanLabels?.efyLabel) ||
      '';
    return canonicalizeEfyLabel(candidate, exactMonth);
  };

  const availableMilestones = useMemo<MilestonePeriodOption[]>(() => {
    if (!activeComparisonProject) return [];
    const list: MilestonePeriodOption[] = [];
    const seenMonthKeys = new Set<string>();

    const pushUniqueMilestone = (item: MilestonePeriodOption) => {
      const cMonth = canonicalizeMonthLabel(item.monthLabel, item.efyLabel) || item.monthLabel.trim();
      const cEfy = canonicalizeEfyLabel(item.efyLabel, cMonth);
      const cQuarter = canonicalizeQuarterLabel(item.quarterLabel, cMonth, cEfy);
      const canonicalKey = getCanonicalProgressPlanMonthKey(cMonth, cEfy, item.key);

      if (seenMonthKeys.has(canonicalKey)) return;
      seenMonthKeys.add(canonicalKey);

      list.push({
        ...item,
        monthLabel: cMonth,
        quarterLabel: cQuarter,
        efyLabel: cEfy
      });
    };

    // 1. Live Workspace Milestone (Directly reflects active progressPlan & progressPlanLabels from Progress Comparisons page)
    const liveMonthLabel = resolveExactMonth(activeComparisonProject, activeComparisonProject.progressPlanLabels?.monthLabel);
    const liveEfyLabel = resolveExactEfy(activeComparisonProject, activeComparisonProject.progressPlanLabels?.efyLabel, liveMonthLabel);
    const liveQuarterLabel = resolveExactQuarter(activeComparisonProject, activeComparisonProject.progressPlanLabels?.quarterLabel, liveMonthLabel);

    const livePlan = activeComparisonProject.progressPlan || {
      contractor: { month: 1.20, quarter: 3.70, efy: 7.87, todate: 85.12 },
      era: { month: 0.85, quarter: 1.42, efy: 3.80, todate: 73.11 },
      actual: { month: 2.28, quarter: 3.73, efy: 4.80, todate: 27.29 }
    };

    pushUniqueMilestone({
      key: 'LIVE_CURRENT',
      monthLabel: liveMonthLabel,
      quarterLabel: liveQuarterLabel,
      efyLabel: liveEfyLabel,
      isLive: true,
      contractor: {
        month: Number(livePlan.contractor?.month ?? 1.20),
        quarter: Number(livePlan.contractor?.quarter ?? 3.70),
        efy: Number(livePlan.contractor?.efy ?? 7.87),
        todate: Number(livePlan.contractor?.todate ?? 85.12)
      },
      era: {
        month: Number(livePlan.era?.month ?? 0.85),
        quarter: Number(livePlan.era?.quarter ?? 1.42),
        efy: Number(livePlan.era?.efy ?? 3.80),
        todate: Number(livePlan.era?.todate ?? 73.11)
      },
      actual: {
        month: Number(livePlan.actual?.month ?? 2.28),
        quarter: Number(livePlan.actual?.quarter ?? 3.73),
        efy: Number(livePlan.actual?.efy ?? 4.80),
        todate: Number(livePlan.actual?.todate ?? 27.29)
      },
      physicalProgress: activeComparisonProject.lengthKm 
        ? Number(((Number(livePlan.actual?.todate ?? 27.29) / activeComparisonProject.lengthKm) * 100).toFixed(2))
        : activeComparisonProject.physicalProgress
    });

    // 2. Archived progressPlanHistory from active project (deduplicated by canonical month)
    if (activeComparisonProject.progressPlanHistory && activeComparisonProject.progressPlanHistory.length > 0) {
      const sortedHistory = sortProgressPlanHistoryDescending(activeComparisonProject.progressPlanHistory);
      sortedHistory.forEach(h => {
        if (!h.monthLabel || isGenericPeriod(h.monthLabel)) return;
        const key = h.id || `hist_${(h.monthLabel || '').replace(/\s+/g, '_')}`;
        const hMonth = canonicalizeMonthLabel(h.monthLabel, h.efyLabel) || h.monthLabel;
        const hEfy = canonicalizeEfyLabel(h.efyLabel || liveEfyLabel, hMonth);
        const hQuarter = canonicalizeQuarterLabel(h.quarterLabel, hMonth, hEfy);
        pushUniqueMilestone({
          key,
          monthLabel: hMonth,
          quarterLabel: hQuarter,
          efyLabel: hEfy,
          isLive: false,
          contractor: {
            month: typeof h.contractorMonth === 'number' ? h.contractorMonth : 0,
            quarter: typeof h.contractorQuarter === 'number' ? h.contractorQuarter : 0,
            efy: typeof h.contractorEfy === 'number' ? h.contractorEfy : 0,
            todate: typeof h.contractorTodate === 'number' ? h.contractorTodate : 0
          },
          era: {
            month: typeof h.eraMonth === 'number' ? h.eraMonth : 0,
            quarter: typeof h.eraQuarter === 'number' ? h.eraQuarter : 0,
            efy: typeof h.eraEfy === 'number' ? h.eraEfy : 0,
            todate: typeof h.eraTodate === 'number' ? h.eraTodate : 0
          },
          actual: {
            month: typeof h.actualMonth === 'number' ? h.actualMonth : 0,
            quarter: typeof h.actualQuarter === 'number' ? h.actualQuarter : 0,
            efy: typeof h.actualEfy === 'number' ? h.actualEfy : 0,
            todate: typeof h.actualTodate === 'number' ? h.actualTodate : 0
          },
          physicalProgress: h.physicalProgress !== undefined 
            ? h.physicalProgress 
            : (activeComparisonProject.lengthKm ? Number((((h.actualTodate || 0) / activeComparisonProject.lengthKm) * 100).toFixed(2)) : undefined)
        });
      });
    }

    // 3. Include any additional recorded history milestones from other projects (deduplicated by canonical month)
    (projects || []).forEach(p => {
      const pLiveM = p.progressPlanLabels?.monthLabel;
      if (pLiveM && !isGenericPeriod(pLiveM) && p.progressPlan) {
        const cM = canonicalizeMonthLabel(pLiveM, p.progressPlanLabels?.efyLabel) || pLiveM;
        const cE = canonicalizeEfyLabel(p.progressPlanLabels?.efyLabel, cM);
        const cQ = canonicalizeQuarterLabel(p.progressPlanLabels?.quarterLabel, cM, cE);
        pushUniqueMilestone({
          key: `proj_${p.id}_${cM.replace(/\s+/g, '_')}`,
          monthLabel: cM,
          quarterLabel: cQ,
          efyLabel: cE,
          isLive: false,
          contractor: {
            month: Number(p.progressPlan.contractor?.month ?? 0),
            quarter: Number(p.progressPlan.contractor?.quarter ?? 0),
            efy: Number(p.progressPlan.contractor?.efy ?? 0),
            todate: Number(p.progressPlan.contractor?.todate ?? 0)
          },
          era: {
            month: Number(p.progressPlan.era?.month ?? 0),
            quarter: Number(p.progressPlan.era?.quarter ?? 0),
            efy: Number(p.progressPlan.era?.efy ?? 0),
            todate: Number(p.progressPlan.era?.todate ?? 0)
          },
          actual: {
            month: Number(p.progressPlan.actual?.month ?? 0),
            quarter: Number(p.progressPlan.actual?.quarter ?? 0),
            efy: Number(p.progressPlan.actual?.efy ?? 0),
            todate: Number(p.progressPlan.actual?.todate ?? 0)
          },
          physicalProgress: p.physicalProgress
        });
      }

      (p.progressPlanHistory || []).forEach(h => {
        if (!h.monthLabel || isGenericPeriod(h.monthLabel)) return;
        const cM = canonicalizeMonthLabel(h.monthLabel, h.efyLabel) || h.monthLabel;
        const cE = canonicalizeEfyLabel(h.efyLabel || p.progressPlanLabels?.efyLabel, cM);
        const cQ = canonicalizeQuarterLabel(h.quarterLabel, cM, cE);
        pushUniqueMilestone({
          key: h.id || `hist_${cM.replace(/\s+/g, '_')}`,
          monthLabel: cM,
          quarterLabel: cQ,
          efyLabel: cE,
          isLive: false,
          contractor: {
            month: typeof h.contractorMonth === 'number' ? h.contractorMonth : 0,
            quarter: typeof h.contractorQuarter === 'number' ? h.contractorQuarter : 0,
            efy: typeof h.contractorEfy === 'number' ? h.contractorEfy : 0,
            todate: typeof h.contractorTodate === 'number' ? h.contractorTodate : 0
          },
          era: {
            month: typeof h.eraMonth === 'number' ? h.eraMonth : 0,
            quarter: typeof h.eraQuarter === 'number' ? h.eraQuarter : 0,
            efy: typeof h.eraEfy === 'number' ? h.eraEfy : 0,
            todate: typeof h.eraTodate === 'number' ? h.eraTodate : 0
          },
          actual: {
            month: typeof h.actualMonth === 'number' ? h.actualMonth : 0,
            quarter: typeof h.actualQuarter === 'number' ? h.actualQuarter : 0,
            efy: typeof h.actualEfy === 'number' ? h.actualEfy : 0,
            todate: typeof h.actualTodate === 'number' ? h.actualTodate : 0
          },
          physicalProgress: h.physicalProgress
        });
      });
    });

    // Sort descending chronologically while keeping LIVE_CURRENT first if tied
    list.sort((a, b) => {
      const rankA = parseProgressPlanMonthRank(a.monthLabel, a.efyLabel);
      const rankB = parseProgressPlanMonthRank(b.monthLabel, b.efyLabel);
      if (rankA !== rankB) return rankB - rankA;
      if (a.isLive && !b.isLive) return -1;
      if (!a.isLive && b.isLive) return 1;
      return 0;
    });

    return list;
  }, [activeComparisonProject, projects]);

  const activeMilestone = useMemo<MilestonePeriodOption | null>(() => {
    if (!availableMilestones || availableMilestones.length === 0) return null;
    let selected = availableMilestones[0];
    if (selectedComparisonMonthKey) {
      const found = availableMilestones.find(m => m.key === selectedComparisonMonthKey || m.monthLabel === selectedComparisonMonthKey);
      if (found) selected = found;
    }
    
    // Safety guarantee: exact month, 3-month EFY quarter, and EFY always match dropdown options
    const exactM = canonicalizeMonthLabel(selected.monthLabel, selected.efyLabel) || resolveExactMonth(activeComparisonProject, selected.monthLabel);
    const exactE = canonicalizeEfyLabel(selected.efyLabel, exactM);
    const exactQ = canonicalizeQuarterLabel(selected.quarterLabel, exactM, exactE);

    return {
      ...selected,
      monthLabel: exactM,
      quarterLabel: exactQ,
      efyLabel: exactE
    };
  }, [availableMilestones, selectedComparisonMonthKey, activeComparisonProject, projects]);

  const uniqueMonths = useMemo(() => {
    if (!availableMilestones) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const m of availableMilestones) {
      const cKey = getCanonicalProgressPlanMonthKey(m.monthLabel, m.efyLabel);
      if (!seen.has(cKey)) {
        seen.add(cKey);
        out.push(m.monthLabel);
      }
    }
    return out;
  }, [availableMilestones]);

  const uniqueQuarters = useMemo(() => {
    if (!availableMilestones) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const m of availableMilestones) {
      const normalizedQuarter = canonicalizeQuarterLabel(m.quarterLabel, m.monthLabel, m.efyLabel);
      const dedupeKey = normalizedQuarter.toLowerCase();
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        out.push(normalizedQuarter);
      }
    }
    return out;
  }, [availableMilestones]);

  const uniqueEfys = useMemo(() => {
    if (!availableMilestones) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const m of availableMilestones) {
      const clean = m.efyLabel.replace(/^efy\s*/i, '').trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    return out;
  }, [availableMilestones]);

  // Helper to resolve month index from tracking period
  const getTrackingMonthIndex = (period: string): number => {
    const p = (period || '').toLowerCase();
    if (p.includes('jul')) return 0;
    if (p.includes('aug')) return 1;
    if (p.includes('sep')) return 2;
    if (p.includes('oct')) return 3;
    if (p.includes('nov')) return 4;
    if (p.includes('dec')) return 5;
    if (p.includes('jan')) return 6;
    if (p.includes('feb')) return 7;
    if (p.includes('mar')) return 8;
    if (p.includes('apr')) return 9;
    if (p.includes('may')) return 10;
    if (p.includes('jun')) return 11;
    return 1;
  };

  const getQuarterRangeFromMonthIdx = (idx: number, efyYr: string = '2018'): string => {
    const numEfy = parseInt(efyYr, 10);
    const yr1 = !isNaN(numEfy) ? numEfy + 7 : 2025;
    const yr2 = yr1 + 1;
    if (idx <= 2) return `July ${yr1}- September ${yr1}`;
    if (idx <= 5) return `October ${yr1}- December ${yr1}`;
    if (idx <= 8) return `January ${yr2}- March ${yr2}`;
    return `April ${yr2}- June ${yr2}`;
  };

  const comparisonTableData = useMemo(() => {
    if (!activeMilestone && !activeComparisonProject) return null;
    const lengthKm = activeComparisonProject?.lengthKm || 65.0;

    const currentEfyYear = comparisonEfyYear || selectedPlanningEfy || activeMilestone?.efyLabel || '2018';
    const draft = activeComparisonProject ? getEfyDraft(activeComparisonProject, currentEfyYear) : null;
    const mIdx = getTrackingMonthIndex(comparisonMonthTrackingPeriod || activeMilestone?.monthLabel || 'Aug 2026');
    const qIdx = Math.floor(mIdx / 3);

    const pOverrides = (activeComparisonProject ? customComparisonOverrides[activeComparisonProject.id] : undefined) || {};

    const draftContractorQuarter = qIdx === 0 ? draft?.q1Contractor : qIdx === 1 ? draft?.q2Contractor : qIdx === 2 ? draft?.q3Contractor : draft?.q4Contractor;
    const draftEraQuarter = qIdx === 0 ? draft?.q1Era : qIdx === 1 ? draft?.q2Era : qIdx === 2 ? draft?.q3Era : draft?.q4Era;

    const contractor = {
      month: pOverrides.contractorMonth !== undefined 
        ? pOverrides.contractorMonth 
        : (draft?.contractorMonths && draft.contractorMonths[mIdx] !== undefined ? draft.contractorMonths[mIdx] : 1.19),
      quarter: pOverrides.contractorQuarter !== undefined
        ? pOverrides.contractorQuarter
        : (draftContractorQuarter !== undefined ? draftContractorQuarter : 3.06),
      efy: pOverrides.contractorEfy !== undefined
        ? pOverrides.contractorEfy
        : (draft?.contractorEfy !== undefined ? draft.contractorEfy : 18.62),
      todate: pOverrides.contractorTodate !== undefined
        ? pOverrides.contractorTodate
        : (activeComparisonProject?.progressPlan?.contractor?.todate || 65.0)
    };

    const era = {
      month: pOverrides.eraMonth !== undefined 
        ? pOverrides.eraMonth 
        : (draft?.eraMonths && draft.eraMonths[mIdx] !== undefined ? draft.eraMonths[mIdx] : 0.40),
      quarter: pOverrides.eraQuarter !== undefined
        ? pOverrides.eraQuarter
        : (draftEraQuarter !== undefined ? draftEraQuarter : 1.20),
      efy: pOverrides.eraEfy !== undefined
        ? pOverrides.eraEfy
        : (draft?.eraEfy !== undefined ? draft.eraEfy : 9.50),
      todate: pOverrides.eraTodate !== undefined
        ? pOverrides.eraTodate
        : (activeComparisonProject?.progressPlan?.era?.todate || 51.31)
    };

    const actual = {
      month: pOverrides.actualMonth !== undefined ? pOverrides.actualMonth : 0.16,
      quarter: pOverrides.actualQuarter !== undefined ? pOverrides.actualQuarter : 0.30,
      efy: pOverrides.actualEfy !== undefined ? pOverrides.actualEfy : 0.30,
      todate: pOverrides.actualTodate !== undefined ? pOverrides.actualTodate : 0.30
    };

    const varVsContractor = {
      month: Number((actual.month - contractor.month).toFixed(2)),
      quarter: Number((actual.quarter - contractor.quarter).toFixed(2)),
      efy: Number((actual.efy - contractor.efy).toFixed(2)),
      todate: Number((actual.todate - contractor.todate).toFixed(2))
    };

    const varVsEra = {
      month: Number((actual.month - era.month).toFixed(2)),
      quarter: Number((actual.quarter - era.quarter).toFixed(2)),
      efy: Number((actual.efy - era.efy).toFixed(2)),
      todate: Number((actual.todate - era.todate).toFixed(2))
    };

    const ratioVsContractor = {
      month: contractor.month > 0 ? (actual.month / contractor.month) * 100 : (actual.month > 0 ? 100 : 0),
      quarter: contractor.quarter > 0 ? (actual.quarter / contractor.quarter) * 100 : 0,
      efy: contractor.efy > 0 ? (actual.efy / contractor.efy) * 100 : 0,
      todate: contractor.todate > 0 ? (actual.todate / contractor.todate) * 100 : 0
    };

    const ratioVsEra = {
      month: era.month > 0 ? (actual.month / era.month) * 100 : (actual.month > 0 ? 100 : 0),
      quarter: era.quarter > 0 ? (actual.quarter / era.quarter) * 100 : 0,
      efy: era.efy > 0 ? (actual.efy / era.efy) * 100 : 0,
      todate: era.todate > 0 ? (actual.todate / era.todate) * 100 : 0
    };

    return {
      lengthKm,
      contractor,
      era,
      actual,
      varVsContractor,
      varVsEra,
      ratioVsContractor,
      ratioVsEra,
      monthIndex: mIdx,
      quarterIndex: qIdx
    };
  }, [activeMilestone, activeComparisonProject, comparisonMonthTrackingPeriod, comparisonQuarterlyRange, comparisonEfyYear, selectedPlanningEfy, efyDraftMapByYear, customComparisonOverrides]);

  const handleUpdateComparisonField = (
    tier: 'contractor' | 'era' | 'actual',
    field: 'month' | 'quarter' | 'efy' | 'todate',
    val: number
  ) => {
    if (!activeComparisonProject) return;
    const pId = activeComparisonProject.id;
    const mIdx = getTrackingMonthIndex(comparisonMonthTrackingPeriod);

    setCustomComparisonOverrides(prev => {
      const current = prev[pId] || {};
      const key = `${tier}${field.charAt(0).toUpperCase() + field.slice(1)}` as keyof typeof current;
      return {
        ...prev,
        [pId]: {
          ...current,
          [key]: val
        }
      };
    });

    // If month is edited for contractor or era, also update underlying EFY 12-month baseline draft
    if ((tier === 'contractor' || tier === 'era') && field === 'month') {
      updateEfyMonthValue(pId, tier, mIdx, val);
    }
  };

  const formatProgressVal = (kmVal: number, lengthKm: number, mode: 'both' | 'km' | 'pct' = comparisonUnitMode): string => {
    const kmStr = `${kmVal.toFixed(2)} Km`;
    const pctStr = lengthKm > 0 ? `${((kmVal / lengthKm) * 100).toFixed(2)}%` : '0.00%';
    if (mode === 'km') return kmStr;
    if (mode === 'pct') return pctStr;
    return `${kmStr} (${pctStr})`;
  };

  const formatVarianceVal = (kmVal: number, lengthKm: number, mode: 'both' | 'km' | 'pct' = comparisonUnitMode): { text: string; isPositive: boolean; isZero: boolean } => {
    const isPositive = kmVal > 0.001;
    const isZero = Math.abs(kmVal) <= 0.001;
    const sign = isPositive ? '+' : '';
    const kmStr = `${sign}${kmVal.toFixed(2)} Km`;
    const pctVal = lengthKm > 0 ? (kmVal / lengthKm) * 100 : 0;
    const pctStr = `${sign}${pctVal.toFixed(2)}%`;
    let text = '';
    if (mode === 'km') text = kmStr;
    else if (mode === 'pct') text = pctStr;
    else text = `${kmStr} (${pctStr})`;
    return { text, isPositive, isZero };
  };

  const groupComparisonMatrix = useMemo(() => {
    if (!activeMilestone) return [];
    const targetMonth = activeMilestone.monthLabel;
    const targetClean = (targetMonth || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const targetCanonicalKey = getCanonicalProgressPlanMonthKey(activeMilestone.monthLabel, activeMilestone.efyLabel);

    const commencedProjects = processedProjects.filter(p => {
      if (activeMilestone.efyLabel) {
        return isProjectCommencedInEfy(p, activeMilestone.efyLabel);
      }
      return true;
    });

    return commencedProjects.map(p => {
      const hist = (p.progressPlanHistory || []).find(h => {
        if (!h.monthLabel) return false;
        if (getCanonicalProgressPlanMonthKey(h.monthLabel, h.efyLabel, h.id) === targetCanonicalKey) return true;
        if (h.monthLabel === targetMonth) return true;
        const hClean = h.monthLabel.toLowerCase().replace(/[^a-z0-9]/g, '');
        return Boolean(targetClean && hClean && (hClean === targetClean || hClean.includes(targetClean) || targetClean.includes(hClean)));
      });
      const pLen = p.lengthKm || 65.0;

      let ctrMonth = 0;
      let ctrQuarter = 0;
      let ctrEfy = 0;
      let ctrTodate = 0;

      let eraMonth = 0;
      let eraQuarter = 0;
      let eraEfy = 0;
      let eraTodate = 0;

      let actMonth = 0;
      let actQuarter = 0;
      let actEfy = 0;
      let actTodate = 0;

      if (hist) {
        ctrMonth = hist.contractorMonth ?? 0;
        ctrQuarter = hist.contractorQuarter ?? 0;
        ctrEfy = hist.contractorEfy ?? 0;
        ctrTodate = hist.contractorTodate ?? 0;

        eraMonth = hist.eraMonth ?? 0;
        eraQuarter = hist.eraQuarter ?? 0;
        eraEfy = hist.eraEfy ?? 0;
        eraTodate = hist.eraTodate ?? 0;

        actMonth = hist.actualMonth ?? 0;
        actQuarter = hist.actualQuarter ?? 0;
        actEfy = hist.actualEfy ?? 0;
        actTodate = hist.actualTodate ?? 0;
      } else {
        const plan = p.progressPlan || {
          contractor: { month: 1.20, quarter: 3.70, efy: 7.87, todate: 85.12 },
          era: { month: 0.85, quarter: 1.42, efy: 3.80, todate: 73.11 },
          actual: { month: 2.28, quarter: 3.73, efy: 4.80, todate: 27.29 }
        };
        ctrMonth = Number(plan.contractor?.month ?? 1.20);
        ctrQuarter = Number(plan.contractor?.quarter ?? 3.70);
        ctrEfy = Number(plan.contractor?.efy ?? 7.87);
        ctrTodate = Number(plan.contractor?.todate ?? 85.12);

        eraMonth = Number(plan.era?.month ?? 0.85);
        eraQuarter = Number(plan.era?.quarter ?? 1.42);
        eraEfy = Number(plan.era?.efy ?? 3.80);
        eraTodate = Number(plan.era?.todate ?? 73.11);

        actMonth = Number(plan.actual?.month ?? 2.28);
        actQuarter = Number(plan.actual?.quarter ?? 3.73);
        actEfy = Number(plan.actual?.efy ?? 4.80);
        actTodate = Number(plan.actual?.todate ?? 27.29);
      }

      const monthVariance = actMonth - eraMonth;
      const quarterVariance = actQuarter - eraQuarter;
      const efyVariance = actEfy - eraEfy;
      const todateVariance = actTodate - eraTodate;

      // Always calculate fulfillment percentage by dividing actual by ERA plan: (Actual / ERA Plan) * 100
      const monthRatio = eraMonth > 0 ? (actMonth / eraMonth) * 100 : (actMonth > 0 ? 100 : 0);
      const quarterRatio = eraQuarter > 0 ? (actQuarter / eraQuarter) * 100 : (actQuarter > 0 ? 100 : 0);
      const efyRatio = eraEfy > 0 ? (actEfy / eraEfy) * 100 : (actEfy > 0 ? 100 : 0);
      const todateRatio = eraTodate > 0 ? (actTodate / eraTodate) * 100 : (actTodate > 0 ? 100 : 0);
      const todatePct = todateRatio; // Consistent (Actual / ERA Plan) * 100

      const healthStatus = getProgressHealth(efyRatio).label;

      return {
        project: p,
        isMatchingHistoricalMilestone: Boolean(hist),
        lengthKm: pLen,
        contractor: { month: ctrMonth, quarter: ctrQuarter, efy: ctrEfy, todate: ctrTodate },
        era: { month: eraMonth, quarter: eraQuarter, efy: eraEfy, todate: eraTodate },
        actual: { month: actMonth, quarter: actQuarter, efy: actEfy, todate: actTodate },
        monthVariance,
        quarterVariance,
        efyVariance,
        todateVariance,
        monthRatio,
        quarterRatio,
        efyRatio,
        todateRatio,
        todatePct,
        healthStatus
      };
    });
  }, [processedProjects, activeMilestone]);

  // Aggregate Directorate & PMO Group Performance Metrics (Monthly, Quarterly, EFY Planned vs Accomplished)
  interface GroupProgressAggregate {
    name: string;
    type: 'directorate' | 'pmo';
    projectCount: number;
    totalLengthKm: number;
    avgLengthKm: number;
    // Month
    totalEraMonth: number;
    avgEraMonth: number;
    totalActMonth: number;
    avgActMonth: number;
    avgMonthVar: number;
    totalMonthVar: number;
    monthRatio: number;
    // Quarter
    totalEraQuarter: number;
    avgEraQuarter: number;
    totalActQuarter: number;
    avgActQuarter: number;
    avgQuarterVar: number;
    totalQuarterVar: number;
    quarterRatio: number;
    // EFY
    totalEraEfy: number;
    avgEraEfy: number;
    totalActEfy: number;
    avgActEfy: number;
    avgEfyVar: number;
    totalEfyVar: number;
    efyRatio: number;
    // Cumulative
    totalEraTodate: number;
    avgEraTodate: number;
    totalActTodate: number;
    avgActTodate: number;
    avgTodateVar: number;
    totalTodateVar: number;
    todateRatio: number;
    avgTodatePct: number;
    healthStatus: 'Ahead' | 'On Track' | 'Lagging' | 'Critical';
  }

  const directorateComparisonSummary = useMemo<GroupProgressAggregate[]>(() => {
    if (groupComparisonMatrix.length === 0) return [];
    const dirMap = new Map<string, typeof groupComparisonMatrix>();
    groupComparisonMatrix.forEach(item => {
      const dir = item.project.programDirectorate || 'Southern';
      if (!dirMap.has(dir)) dirMap.set(dir, []);
      dirMap.get(dir)!.push(item);
    });

    return Array.from(dirMap.entries()).map(([name, items]) => {
      const count = items.length;
      const totalLen = items.reduce((s, i) => s + (i.lengthKm || 0), 0);
      const avgLen = count > 0 ? totalLen / count : 0;

      const tEraMonth = items.reduce((s, i) => s + (i.era.month || 0), 0);
      const tActMonth = items.reduce((s, i) => s + (i.actual.month || 0), 0);
      const aEraMonth = count > 0 ? tEraMonth / count : 0;
      const aActMonth = count > 0 ? tActMonth / count : 0;

      const tEraQtr = items.reduce((s, i) => s + (i.era.quarter || 0), 0);
      const tActQtr = items.reduce((s, i) => s + (i.actual.quarter || 0), 0);
      const aEraQtr = count > 0 ? tEraQtr / count : 0;
      const aActQtr = count > 0 ? tActQtr / count : 0;

      const tEraEfy = items.reduce((s, i) => s + (i.era.efy || 0), 0);
      const tActEfy = items.reduce((s, i) => s + (i.actual.efy || 0), 0);
      const aEraEfy = count > 0 ? tEraEfy / count : 0;
      const aActEfy = count > 0 ? tActEfy / count : 0;

      const tEraTd = items.reduce((s, i) => s + (i.era.todate || 0), 0);
      const tActTd = items.reduce((s, i) => s + (i.actual.todate || 0), 0);
      const aEraTd = count > 0 ? tEraTd / count : 0;
      const aActTd = count > 0 ? tActTd / count : 0;

      const avgMonthVar = aActMonth - aEraMonth;
      const monthRatio = aEraMonth > 0 ? (aActMonth / aEraMonth) * 100 : (aActMonth > 0 ? 100 : 0);
      const quarterRatio = aEraQtr > 0 ? (aActQtr / aEraQtr) * 100 : (aActQtr > 0 ? 100 : 0);
      const efyRatio = aEraEfy > 0 ? (aActEfy / aEraEfy) * 100 : (aActEfy > 0 ? 100 : 0);
      const todateRatio = aEraTd > 0 ? (aActTd / aEraTd) * 100 : (aActTd > 0 ? 100 : 0);
      const avgTodatePct = todateRatio;

      const healthStatus = getProgressHealth(efyRatio).label;

      return {
        name,
        type: 'directorate',
        projectCount: count,
        totalLengthKm: totalLen,
        avgLengthKm: avgLen,
        totalEraMonth: tEraMonth,
        avgEraMonth: aEraMonth,
        totalActMonth: tActMonth,
        avgActMonth: aActMonth,
        avgMonthVar,
        totalMonthVar: tActMonth - tEraMonth,
        monthRatio,
        totalEraQuarter: tEraQtr,
        avgEraQuarter: aEraQtr,
        totalActQuarter: tActQtr,
        avgActQuarter: aActQtr,
        avgQuarterVar: aActQtr - aEraQtr,
        totalQuarterVar: tActQtr - tEraQtr,
        quarterRatio,
        totalEraEfy: tEraEfy,
        avgEraEfy: aEraEfy,
        totalActEfy: tActEfy,
        avgActEfy: aActEfy,
        avgEfyVar: aActEfy - aEraEfy,
        totalEfyVar: tActEfy - tEraEfy,
        efyRatio,
        totalEraTodate: tEraTd,
        avgEraTodate: aEraTd,
        totalActTodate: tActTd,
        avgActTodate: aActTd,
        avgTodateVar: aActTd - aEraTd,
        totalTodateVar: tActTd - tEraTd,
        todateRatio,
        avgTodatePct,
        healthStatus
      };
    }).sort((a, b) => b.monthRatio - a.monthRatio);
  }, [groupComparisonMatrix]);

  const pmoComparisonSummary = useMemo<GroupProgressAggregate[]>(() => {
    if (groupComparisonMatrix.length === 0) return [];
    const pmoMap = new Map<string, typeof groupComparisonMatrix>();
    groupComparisonMatrix.forEach(item => {
      const pmo = item.project.pmo || 'PMO 1';
      if (!pmoMap.has(pmo)) pmoMap.set(pmo, []);
      pmoMap.get(pmo)!.push(item);
    });

    return Array.from(pmoMap.entries()).map(([name, items]) => {
      const count = items.length;
      const totalLen = items.reduce((s, i) => s + (i.lengthKm || 0), 0);
      const avgLen = count > 0 ? totalLen / count : 0;

      const tEraMonth = items.reduce((s, i) => s + (i.era.month || 0), 0);
      const tActMonth = items.reduce((s, i) => s + (i.actual.month || 0), 0);
      const aEraMonth = count > 0 ? tEraMonth / count : 0;
      const aActMonth = count > 0 ? tActMonth / count : 0;

      const tEraQtr = items.reduce((s, i) => s + (i.era.quarter || 0), 0);
      const tActQtr = items.reduce((s, i) => s + (i.actual.quarter || 0), 0);
      const aEraQtr = count > 0 ? tEraQtr / count : 0;
      const aActQtr = count > 0 ? tActQtr / count : 0;

      const tEraEfy = items.reduce((s, i) => s + (i.era.efy || 0), 0);
      const tActEfy = items.reduce((s, i) => s + (i.actual.efy || 0), 0);
      const aEraEfy = count > 0 ? tEraEfy / count : 0;
      const aActEfy = count > 0 ? tActEfy / count : 0;

      const tEraTd = items.reduce((s, i) => s + (i.era.todate || 0), 0);
      const tActTd = items.reduce((s, i) => s + (i.actual.todate || 0), 0);
      const aEraTd = count > 0 ? tEraTd / count : 0;
      const aActTd = count > 0 ? tActTd / count : 0;

      const avgMonthVar = aActMonth - aEraMonth;
      const monthRatio = aEraMonth > 0 ? (aActMonth / aEraMonth) * 100 : (aActMonth > 0 ? 100 : 0);
      const quarterRatio = aEraQtr > 0 ? (aActQtr / aEraQtr) * 100 : (aActQtr > 0 ? 100 : 0);
      const efyRatio = aEraEfy > 0 ? (aActEfy / aEraEfy) * 100 : (aActEfy > 0 ? 100 : 0);
      const todateRatio = aEraTd > 0 ? (aActTd / aEraTd) * 100 : (aActTd > 0 ? 100 : 0);
      const avgTodatePct = todateRatio;

      const healthStatus = getProgressHealth(efyRatio).label;

      return {
        name,
        type: 'pmo',
        projectCount: count,
        totalLengthKm: totalLen,
        avgLengthKm: avgLen,
        totalEraMonth: tEraMonth,
        avgEraMonth: aEraMonth,
        totalActMonth: tActMonth,
        avgActMonth: aActMonth,
        avgMonthVar,
        totalMonthVar: tActMonth - tEraMonth,
        monthRatio,
        totalEraQuarter: tEraQtr,
        avgEraQuarter: aEraQtr,
        totalActQuarter: tActQtr,
        avgActQuarter: aActQtr,
        avgQuarterVar: aActQtr - aEraQtr,
        totalQuarterVar: tActQtr - tEraQtr,
        quarterRatio,
        totalEraEfy: tEraEfy,
        avgEraEfy: aEraEfy,
        totalActEfy: tActEfy,
        avgActEfy: aActEfy,
        avgEfyVar: aActEfy - aEraEfy,
        totalEfyVar: tActEfy - tEraEfy,
        efyRatio,
        totalEraTodate: tEraTd,
        avgEraTodate: aEraTd,
        totalActTodate: tActTd,
        avgActTodate: aActTd,
        avgTodateVar: aActTd - aEraTd,
        totalTodateVar: tActTd - tEraTd,
        todateRatio,
        avgTodatePct,
        healthStatus
      };
    }).sort((a, b) => b.monthRatio - a.monthRatio);
  }, [groupComparisonMatrix]);

  const overallPortfolioAverages = useMemo(() => {
    if (groupComparisonMatrix.length === 0) return null;
    const count = groupComparisonMatrix.length;
    const totalLen = groupComparisonMatrix.reduce((s, i) => s + (i.lengthKm || 0), 0);
    const avgLen = totalLen / count;

    const tEraMonth = groupComparisonMatrix.reduce((s, i) => s + (i.era.month || 0), 0);
    const tActMonth = groupComparisonMatrix.reduce((s, i) => s + (i.actual.month || 0), 0);
    const aEraMonth = tEraMonth / count;
    const aActMonth = tActMonth / count;

    const tEraQtr = groupComparisonMatrix.reduce((s, i) => s + (i.era.quarter || 0), 0);
    const tActQtr = groupComparisonMatrix.reduce((s, i) => s + (i.actual.quarter || 0), 0);
    const aEraQtr = tEraQtr / count;
    const aActQtr = tActQtr / count;

    const tEraEfy = groupComparisonMatrix.reduce((s, i) => s + (i.era.efy || 0), 0);
    const tActEfy = groupComparisonMatrix.reduce((s, i) => s + (i.actual.efy || 0), 0);
    const aEraEfy = tEraEfy / count;
    const aActEfy = tActEfy / count;

    const tEraTd = groupComparisonMatrix.reduce((s, i) => s + (i.era.todate || 0), 0);
    const tActTd = groupComparisonMatrix.reduce((s, i) => s + (i.actual.todate || 0), 0);
    const aEraTd = tEraTd / count;
    const aActTd = tActTd / count;

    const todateRatio = aEraTd > 0 ? (aActTd / aEraTd) * 100 : 0;

    return {
      projectCount: count,
      totalLengthKm: totalLen,
      avgLengthKm: avgLen,
      totalEraMonth: tEraMonth,
      avgEraMonth: aEraMonth,
      totalActMonth: tActMonth,
      avgActMonth: aActMonth,
      avgMonthVar: aActMonth - aEraMonth,
      totalMonthVar: tActMonth - tEraMonth,
      monthRatio: aEraMonth > 0 ? (aActMonth / aEraMonth) * 100 : 0,
      totalEraQuarter: tEraQtr,
      avgEraQuarter: aEraQtr,
      totalActQuarter: tActQtr,
      avgActQuarter: aActQtr,
      avgQuarterVar: aActQtr - aEraQtr,
      totalQuarterVar: tActQtr - tEraQtr,
      quarterRatio: aEraQtr > 0 ? (aActQtr / aEraQtr) * 100 : 0,
      totalEraEfy: tEraEfy,
      avgEraEfy: aEraEfy,
      totalActEfy: tActEfy,
      avgActEfy: aActEfy,
      avgEfyVar: aActEfy - aEraEfy,
      totalEfyVar: tActEfy - tEraEfy,
      efyRatio: aEraEfy > 0 ? (aActEfy / aEraEfy) * 100 : 0,
      totalEraTodate: tEraTd,
      avgEraTodate: aEraTd,
      totalActTodate: tActTd,
      avgActTodate: aActTd,
      avgTodateVar: aActTd - aEraTd,
      totalTodateVar: tActTd - tEraTd,
      todateRatio,
      avgTodatePct: todateRatio,
    };
  }, [groupComparisonMatrix]);

  const handleExportProgressComparisonPDF = () => {
    if (!activeMilestone || groupComparisonMatrix.length === 0) return;

    const doc = new jsPDF('l', 'pt', 'a4'); // Landscape A4 (841.89 pt x 595.28 pt)
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const totalGroupKm = groupComparisonMatrix.reduce((sum, item) => sum + (item.lengthKm || 0), 0);
    const aheadCount = groupComparisonMatrix.filter(item => item.healthStatus === 'Ahead').length;
    const onTrackCount = groupComparisonMatrix.filter(item => item.healthStatus === 'On Track').length;
    const laggingCount = groupComparisonMatrix.filter(item => item.healthStatus === 'Lagging').length;
    const criticalCount = groupComparisonMatrix.filter(item => item.healthStatus === 'Critical').length;

    // Landscape Columns widths (Total A4 width: 841.89 pt, printable width: 761.89 pt with 40 pt margin)
    const colW = {
      name: 136,
      contractor: 96,
      consultant: 96,
      month: 93,
      quarter: 93,
      efy: 93,
      todate: 95,
      status: 59.89
    };

    const colX = {
      name: 40,
      contractor: 40 + colW.name,
      consultant: 40 + colW.name + colW.contractor,
      month: 40 + colW.name + colW.contractor + colW.consultant,
      quarter: 40 + colW.name + colW.contractor + colW.consultant + colW.month,
      efy: 40 + colW.name + colW.contractor + colW.consultant + colW.month + colW.quarter,
      todate: 40 + colW.name + colW.contractor + colW.consultant + colW.month + colW.quarter + colW.efy,
      status: 40 + colW.name + colW.contractor + colW.consultant + colW.month + colW.quarter + colW.efy + colW.todate
    };

    let pageNumber = 1;

    // Safe text wrapping helper: breaks long unbroken tokens and verifies every line strictly fits maxWidth
    const safeWrapText = (text: string, maxWidth: number, fontSize: number, isBold: boolean = false): string[] => {
      const raw = (text ?? '').toString().trim();
      if (!raw) return ['N/A'];
      doc.setFont('helvetica', isBold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      const limit = Math.max(12, maxWidth);

      const words = raw.split(/\s+/);
      const safeWords: string[] = [];

      for (const w of words) {
        if (doc.getTextWidth(w) <= limit) {
          safeWords.push(w);
        } else {
          let chunk = '';
          for (let i = 0; i < w.length; i++) {
            const test = chunk + w[i];
            if (doc.getTextWidth(test) > limit && chunk.length > 0) {
              safeWords.push(chunk);
              chunk = w[i];
            } else {
              chunk = test;
            }
          }
          if (chunk) safeWords.push(chunk);
        }
      }

      const splitLines: string[] = doc.splitTextToSize(safeWords.join(' '), limit);
      const verifiedLines: string[] = [];
      for (const line of splitLines) {
        if (doc.getTextWidth(line) <= limit) {
          verifiedLines.push(line);
        } else {
          let chunk = '';
          for (let i = 0; i < line.length; i++) {
            const test = chunk + line[i];
            if (doc.getTextWidth(test) > limit && chunk.length > 0) {
              verifiedLines.push(chunk);
              chunk = line[i];
            } else {
              chunk = test;
            }
          }
          if (chunk) verifiedLines.push(chunk);
        }
      }
      return verifiedLines.length > 0 ? verifiedLines : ['N/A'];
    };

    const fitHeaderLine = (
      text: string,
      maxWidth: number,
      fontSize: number,
      isBold: boolean = false
    ): string => {
      doc.setFont('helvetica', isBold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      const limit = Math.max(10, maxWidth);
      let str = (text ?? '').toString();
      if (doc.getTextWidth(str) <= limit) return str;
      while (doc.getTextWidth(str + '..') > limit && str.length > 2) {
        str = str.slice(0, -1);
      }
      return str + '..';
    };

    const drawPageHeader = (pNum: number) => {
      // Clean page border
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

      // Gold accent top bar
      doc.setDrawColor(194, 120, 3);
      doc.setLineWidth(3);
      doc.line(40, 24, pageWidth - 40, 24);

      if (pNum === 1) {
        // Official ERA Logo
        drawEraLogo(doc, 40, 28, 26, {
          withContainer: true,
          containerBg: [255, 255, 255],
          containerBorder: [226, 232, 240],
          borderRadius: 3
        });

        // Audit Stamp Box
        const dsW = 165;
        const dsX = pageWidth - 40 - dsW;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.75);
        doc.roundedRect(dsX, 28, dsW, 28, 3, 3, 'DF');

        doc.setTextColor(0, 0, 0);
        doc.text(fitHeaderLine("OFFICIAL PORTFOLIO AUDIT REPORT", dsW - 12, 6, true), dsX + 6, 36);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), dsX + 6, 44);

        let auditorStampText = `AUDITOR: ${currentUserObj.username.toUpperCase()} • ERA CMS`;
        if (currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo) {
          const pmoName = (currentUserObj.assignedPmo || 'PMO 1').toUpperCase();
          auditorStampText = `AUDITOR: ${currentUserObj.username.toUpperCase()} • PMO: ${pmoName}`;
        } else if (currentUserObj.role === 'directorate_admin' || currentUserObj.assignedDirectorate) {
          const dirName = (currentUserObj.assignedDirectorate || 'Southern').toUpperCase();
          auditorStampText = `AUDITOR: ${currentUserObj.username.toUpperCase()} • DIR: ${dirName}`;
        } else if (currentUserObj.role === 'cpm_admin') {
          auditorStampText = `AUDITOR: ${currentUserObj.username.toUpperCase()} • ERA CMS`;
        }
        doc.text(fitHeaderLine(auditorStampText, dsW - 12, 5.5, false), dsX + 6, 51);

        // Header Title
        const maxTitleW = dsX - 72 - 10;
        doc.setTextColor(0, 0, 0);
        doc.text(fitHeaderLine("ETHIOPIAN ROADS ADMINISTRATION (ERA)", maxTitleW, 10.5, true), 72, 38);

        let reportTitleText = `GROUP PORTFOLIO COMPARISON SUMMARY FOR ${activeMilestone.monthLabel.toUpperCase()} (${(selectedGroup || 'Southern').toUpperCase()} ${groupType.toUpperCase()})`;
        if (currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo) {
          const pmoName = (currentUserObj.assignedPmo || 'PMO 1').toUpperCase();
          reportTitleText = `GROUP PORTFOLIO COMPARISON SUMMARY FOR ${activeMilestone.monthLabel.toUpperCase()} • PMO: ${pmoName}`;
        } else if (currentUserObj.role === 'directorate_admin' || currentUserObj.assignedDirectorate) {
          const dirName = (currentUserObj.assignedDirectorate || 'Southern').toUpperCase();
          reportTitleText = `GROUP PORTFOLIO COMPARISON SUMMARY FOR ${activeMilestone.monthLabel.toUpperCase()} • DIRECTORATE: ${dirName}`;
        } else if (currentUserObj.role === 'cpm_admin') {
          reportTitleText = `GROUP PORTFOLIO COMPARISON SUMMARY FOR ${activeMilestone.monthLabel.toUpperCase()} (${(selectedGroup || 'Southern').toUpperCase()} ${groupType.toUpperCase()})`;
        }
        doc.text(fitHeaderLine(reportTitleText, maxTitleW, 8.5, true), 72, 48);

        doc.text(
          fitHeaderLine(
            `Side-by-side contractor plan vs ERA plan vs actual execution across all ${groupComparisonMatrix.length} group projects`,
            maxTitleW,
            7,
            false
          ),
          72,
          57
        );

        // Metadata ribbon
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.75);
        doc.roundedRect(40, 62, pageWidth - 80, 18, 3, 3, 'DF');

        doc.setTextColor(0, 0, 0);

        let portfolioScopeText = `PORTFOLIO: ${(selectedGroup || 'Southern').toUpperCase()} ${groupType.toUpperCase()} (${groupComparisonMatrix.length} Projects • ${totalGroupKm.toFixed(1)} Km Total)`;
        if (currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo) {
          const pmoName = (currentUserObj.assignedPmo || 'PMO 1').toUpperCase();
          portfolioScopeText = `PMO SCOPE: ${pmoName} (${groupComparisonMatrix.length} Projects • ${totalGroupKm.toFixed(1)} Km Total)`;
        } else if (currentUserObj.role === 'directorate_admin' || currentUserObj.assignedDirectorate) {
          const dirName = (currentUserObj.assignedDirectorate || 'Southern').toUpperCase();
          portfolioScopeText = `DIR SCOPE: ${dirName} (${groupComparisonMatrix.length} Projects • ${totalGroupKm.toFixed(1)} Km Total)`;
        } else if (currentUserObj.role === 'cpm_admin') {
          portfolioScopeText = `PORTFOLIO: ${(selectedGroup || 'Southern').toUpperCase()} ${groupType.toUpperCase()} (${groupComparisonMatrix.length} Projects • ${totalGroupKm.toFixed(1)} Km Total)`;
        }
        doc.text(fitHeaderLine(portfolioScopeText, 255, 6.5, true), 48, 73);

        const milestoneLabel = `TARGET MILESTONE: ${activeMilestone.monthLabel.toUpperCase()} (${activeMilestone.quarterLabel} • EFY ${activeMilestone.efyLabel})`;
        doc.text(fitHeaderLine(milestoneLabel, 235, 6.5, false), 312, 73);

        const statusLabel = `STATUS: ${aheadCount} Ahead | ${onTrackCount} On Track | ${laggingCount} Lagging | ${criticalCount} Critical`;
        doc.text(fitHeaderLine(statusLabel, 195, 6.5, false), pageWidth - 48, 73, { align: 'right' });
      } else {
        // Compact header for subsequent pages
        doc.setTextColor(0, 0, 0);
        doc.text(
          fitHeaderLine("ETHIOPIAN ROADS ADMINISTRATION (ERA) • GROUP PORTFOLIO COMPARISON SUMMARY (CONTINUED)", pageWidth - 80, 8, true),
          40,
          36
        );

        let subPageLabel = `Period: ${activeMilestone.monthLabel} (${selectedGroup} ${groupType.toUpperCase()}) • Page ${pNum}`;
        if (currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo) {
          const pmoName = (currentUserObj.assignedPmo || 'PMO 1').toUpperCase();
          subPageLabel = `Period: ${activeMilestone.monthLabel} • PMO: ${pmoName} • Page ${pNum}`;
        } else if (currentUserObj.role === 'directorate_admin' || currentUserObj.assignedDirectorate) {
          const dirName = (currentUserObj.assignedDirectorate || 'Southern').toUpperCase();
          subPageLabel = `Period: ${activeMilestone.monthLabel} • Directorate: ${dirName} • Page ${pNum}`;
        } else if (currentUserObj.role === 'cpm_admin') {
          subPageLabel = `Period: ${activeMilestone.monthLabel} (${selectedGroup} ${groupType.toUpperCase()}) • Page ${pNum}`;
        }
        doc.text(fitHeaderLine(subPageLabel, pageWidth - 80, 6.5, false), 40, 45);
      }
    };

    const drawTableHeader = (y: number) => {
      const headerCols: Array<{
        x: number;
        w: number;
        titleLines: string[];
        subLines: string[];
        centered?: boolean;
      }> = [
        {
          x: colX.name,
          w: colW.name,
          titleLines: safeWrapText("PROJECT ID & TITLE", colW.name - 10, 6.5, true),
          subLines: safeWrapText("Name, Code & Length", colW.name - 10, 5, false)
        },
        {
          x: colX.contractor,
          w: colW.contractor,
          titleLines: safeWrapText("CONTRACTOR", colW.contractor - 10, 6.5, true),
          subLines: safeWrapText("Executing Firm", colW.contractor - 10, 5, false)
        },
        {
          x: colX.consultant,
          w: colW.consultant,
          titleLines: safeWrapText("CONSULTANT", colW.consultant - 10, 6.5, true),
          subLines: safeWrapText("Supervising Firm", colW.consultant - 10, 5, false)
        },
        {
          x: colX.month,
          w: colW.month,
          titleLines: safeWrapText("MONTH EXECUTION", colW.month - 10, 6, true),
          subLines: safeWrapText(`(${activeMilestone.monthLabel.toUpperCase()})`, colW.month - 10, 5, false)
        },
        {
          x: colX.quarter,
          w: colW.quarter,
          titleLines: safeWrapText("QUARTER PLAN", colW.quarter - 10, 6, true),
          subLines: safeWrapText(`(${activeMilestone.quarterLabel.toUpperCase()})`, colW.quarter - 10, 5, false)
        },
        {
          x: colX.efy,
          w: colW.efy,
          titleLines: safeWrapText("EFY TARGET", colW.efy - 10, 6, true),
          subLines: safeWrapText(`(EFY ${activeMilestone.efyLabel})`, colW.efy - 10, 5, false)
        },
        {
          x: colX.todate,
          w: colW.todate,
          titleLines: safeWrapText("CUMULATIVE TO-DATE", colW.todate - 10, 6, true),
          subLines: safeWrapText("Plan vs Act vs %", colW.todate - 10, 5, false)
        },
        {
          x: colX.status,
          w: colW.status,
          titleLines: safeWrapText("STATUS", colW.status - 8, 6.5, true),
          subLines: safeWrapText("Health", colW.status - 8, 5, false),
          centered: true
        }
      ];

      const maxBlockH = Math.max(
        ...headerCols.map(c => c.titleLines.length * 8 + 1 + c.subLines.length * 6.5)
      );
      const headerH = Math.max(26, maxBlockH + 10);

      doc.setFillColor(15, 23, 42); // slate-900
      doc.rect(40, y, pageWidth - 80, headerH, 'F');

      // Outer border & grid dividers in header
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.5);
      doc.rect(40, y, pageWidth - 80, headerH, 'S');
      doc.line(colX.contractor, y, colX.contractor, y + headerH);
      doc.line(colX.consultant, y, colX.consultant, y + headerH);
      doc.line(colX.month, y, colX.month, y + headerH);
      doc.line(colX.quarter, y, colX.quarter, y + headerH);
      doc.line(colX.efy, y, colX.efy, y + headerH);
      doc.line(colX.todate, y, colX.todate, y + headerH);
      doc.line(colX.status, y, colX.status, y + headerH);

      headerCols.forEach(c => {
        const blockH = c.titleLines.length * 8 + 1 + c.subLines.length * 6.5;
        let lineY = y + (headerH - blockH) / 2 + 6;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(c.w === colW.name || c.w === colW.contractor || c.w === colW.consultant || c.w === colW.status ? 6.5 : 6);
        doc.setTextColor(255, 255, 255);
        c.titleLines.forEach(line => {
          if (c.centered) {
            doc.text(line, c.x + c.w / 2, lineY, { align: 'center' });
          } else {
            doc.text(line, c.x + 5, lineY);
          }
          lineY += 8;
        });

        lineY += 1;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5);
        doc.setTextColor(230, 230, 230);
        c.subLines.forEach(line => {
          if (c.centered) {
            doc.text(line, c.x + c.w / 2, lineY, { align: 'center' });
          } else {
            doc.text(line, c.x + 5, lineY);
          }
          lineY += 6.5;
        });
      });

      return headerH;
    };

    drawPageHeader(1);
    let curY = 88;
    curY += drawTableHeader(curY);

    const drawMetricStack = (
      linesList: Array<{ lines: string[]; fontSize: number; isBold: boolean }>,
      x: number,
      startY: number
    ) => {
      let yCursor = startY;
      linesList.forEach(item => {
        doc.setFont('helvetica', item.isBold ? 'bold' : 'normal');
        doc.setFontSize(item.fontSize);
        doc.setTextColor(0, 0, 0);
        item.lines.forEach(line => {
          doc.text(line, x, yCursor);
          yCursor += 8;
        });
      });
    };

    groupComparisonMatrix.forEach((item, idx) => {
      // 1. Text wrapping with safe bounds for multiline text
      const titleLines = safeWrapText(item.project.name || 'Unnamed Project', colW.name - 10, 6.5, true);
      const idStr = `ID: ${item.project.id.substring(0, 10).toUpperCase()} • ${item.lengthKm.toFixed(1)} Km`;
      const idLines = safeWrapText(idStr, colW.name - 10, 5, false);

      const contrLines = safeWrapText(item.project.contractor || 'Not Specified', colW.contractor - 10, 6, true);
      const consLines = safeWrapText(getExactConsultantName(item.project), colW.consultant - 10, 5.5, false);

      const mVsCtr = item.contractor.month > 0 ? (item.actual.month / item.contractor.month) * 100 : 0;
      const qVsCtr = item.contractor.quarter > 0 ? (item.actual.quarter / item.contractor.quarter) * 100 : 0;
      const eVsCtr = item.contractor.efy > 0 ? (item.actual.efy / item.contractor.efy) * 100 : 0;
      const tdVsCtr = item.contractor.todate > 0 ? (item.actual.todate / item.contractor.todate) * 100 : 0;

      const buildMetricLines = (
        ctr: number,
        era: number,
        act: number,
        eraRatio: number,
        ctrRatio: number,
        colWidth: number
      ) => [
        { lines: safeWrapText(`Ctr: ${ctr.toFixed(2)} Km`, colWidth - 10, 5.5, false), fontSize: 5.5, isBold: false },
        { lines: safeWrapText(`ERA: ${era.toFixed(2)} Km`, colWidth - 10, 5.5, false), fontSize: 5.5, isBold: false },
        { lines: safeWrapText(`Act: ${act.toFixed(2)} Km`, colWidth - 10, 5.5, true), fontSize: 5.5, isBold: true },
        { lines: safeWrapText(`Act/ERA: ${eraRatio.toFixed(1)}%`, colWidth - 10, 5.5, true), fontSize: 5.5, isBold: true },
        { lines: safeWrapText(`Act/Ctr: ${ctrRatio.toFixed(1)}%`, colWidth - 10, 5.2, false), fontSize: 5.2, isBold: false }
      ];

      const monthStack = buildMetricLines(item.contractor.month, item.era.month, item.actual.month, item.monthRatio, mVsCtr, colW.month);
      const quarterStack = buildMetricLines(item.contractor.quarter, item.era.quarter, item.actual.quarter, item.quarterRatio, qVsCtr, colW.quarter);
      const efyStack = buildMetricLines(item.contractor.efy, item.era.efy, item.actual.efy, item.efyRatio, eVsCtr, colW.efy);
      const todateStack = buildMetricLines(item.contractor.todate, item.era.todate, item.actual.todate, item.todateRatio, tdVsCtr, colW.todate);

      const statusW = colW.status - 8;
      const healthLines = safeWrapText((item.healthStatus || 'N/A').toUpperCase(), statusW - 6, 5.5, true);

      // Compute required height per column to prevent ANY overlapping
      const col1H = 8 + titleLines.length * 8.5 + 3 + idLines.length * 7 + 6;
      const col2H = 8 + contrLines.length * 8 + 8;
      const col3H = 8 + consLines.length * 7.5 + 8;
      const metricHeight = (stack: typeof monthStack) =>
        8 + stack.reduce((acc, s) => acc + s.lines.length * 8, 0) + 6;
      const badgeH = Math.max(15, healthLines.length * 7 + 6);

      const rowHeight = Math.max(
        col1H,
        col2H,
        col3H,
        metricHeight(monthStack),
        metricHeight(quarterStack),
        metricHeight(efyStack),
        metricHeight(todateStack),
        badgeH + 10,
        50
      );

      // Check page break
      if (curY + rowHeight > pageHeight - 55) {
        doc.addPage();
        pageNumber++;
        drawPageHeader(pageNumber);
        curY = 56;
        curY += drawTableHeader(curY);
      }

      // Zebra striping
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
      doc.rect(40, curY, pageWidth - 80, rowHeight, 'F');

      // Grid borders (including outer border)
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.5);
      doc.rect(40, curY, pageWidth - 80, rowHeight, 'S');
      doc.line(colX.contractor, curY, colX.contractor, curY + rowHeight);
      doc.line(colX.consultant, curY, colX.consultant, curY + rowHeight);
      doc.line(colX.month, curY, colX.month, curY + rowHeight);
      doc.line(colX.quarter, curY, colX.quarter, curY + rowHeight);
      doc.line(colX.efy, curY, colX.efy, curY + rowHeight);
      doc.line(colX.todate, curY, colX.todate, curY + rowHeight);
      doc.line(colX.status, curY, colX.status, curY + rowHeight);

      // 1. Project ID & Title
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(0, 0, 0);
      titleLines.forEach((tLine: string, tIdx: number) => {
        doc.text(tLine, colX.name + 5, curY + 10 + tIdx * 8.5);
      });
      const idStartY = curY + 10 + titleLines.length * 8.5 + 3;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5);
      doc.setTextColor(71, 85, 105);
      idLines.forEach((idL: string, idIdx: number) => {
        doc.text(idL, colX.name + 5, idStartY + idIdx * 7);
      });

      // 2. Contractor
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      doc.setTextColor(0, 0, 0);
      contrLines.forEach((cLine: string, cIdx: number) => {
        doc.text(cLine, colX.contractor + 5, curY + 10 + cIdx * 8);
      });

      // 3. Supervision Consultant
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(0, 0, 0);
      consLines.forEach((csLine: string, csIdx: number) => {
        doc.text(csLine, colX.consultant + 5, curY + 10 + csIdx * 7.5);
      });

      // 4-7. Month, Quarter, EFY, Cumulative To-Date
      drawMetricStack(monthStack, colX.month + 5, curY + 9);
      drawMetricStack(quarterStack, colX.quarter + 5, curY + 9);
      drawMetricStack(efyStack, colX.efy + 5, curY + 9);
      drawMetricStack(todateStack, colX.todate + 5, curY + 9);

      // 8. Status Badge (Black text on light grey background)
      const statusX = colX.status + 4;
      const statusY = curY + (rowHeight - badgeH) / 2;
      doc.setFillColor(242, 242, 242);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.5);
      doc.roundedRect(statusX, statusY, statusW, badgeH, 2, 2, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(0, 0, 0);
      const badgeTextY = statusY + (badgeH - healthLines.length * 7) / 2 + 5.5;
      healthLines.forEach((hLine, hIdx) => {
        doc.text(hLine, statusX + statusW / 2, badgeTextY + hIdx * 7, { align: 'center' });
      });

      curY += rowHeight;
    });

    if (curY + 80 > pageHeight - 40) {
      doc.addPage();
      pageNumber++;
      drawPageHeader(pageNumber);
      curY = 56;
    }
    curY = drawUniversalSignatureBlock(doc, curY, 'l');

    // Footer page count on all pages
    const totalPages = pageNumber;
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Page ${p} of ${totalPages} • Ethiopian Roads Administration CMS • Confidential Official Audit Report`,
        pageWidth / 2,
        pageHeight - 20,
        { align: 'center' }
      );
    }

    const fileName = `ERA_Group_Portfolio_Comparison_${(selectedGroup || 'Southern').replace(/[^a-zA-Z0-9]/g, '_')}_${activeMilestone.monthLabel.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
    doc.save(fileName);
  };

  // Print/Export EFY Baseline Plan Table to Landscape PDF
  const handleExportEfyBaselinePlanPDF = () => {
    return; // Feature removed
    if (efyTableProjects.length === 0) return;

    const doc = new jsPDF('l', 'pt', 'a4'); // Landscape A4 (841.89 pt x 595.28 pt)
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Columns structure
    const staticW = {
      no: 20,
      name: 145,
      actor: 55
    };

    let dynamicCols: { label: string; width: number; isSum?: boolean; isHighlight?: boolean; key: string }[] = [];

    if (baselineQuarterView === 'all') {
      // 12 months + 4 quarters + EFY + Length % + Reflection Status
      const months = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
      months.forEach((m, idx) => {
        dynamicCols.push({ label: m, width: 26, key: `m_${idx}` });
        if (idx === 2) dynamicCols.push({ label: 'Q1 Sum', width: 31, isSum: true, key: 'q1' });
        if (idx === 5) dynamicCols.push({ label: 'Q2 Sum', width: 31, isSum: true, key: 'q2' });
        if (idx === 8) dynamicCols.push({ label: 'Q3 Sum', width: 31, isSum: true, key: 'q3' });
        if (idx === 11) dynamicCols.push({ label: 'Q4 Sum', width: 31, isSum: true, key: 'q4' });
      });
      dynamicCols.push({ label: `EFY ${selectedPlanningEfy}`, width: 38, isHighlight: true, key: 'efy' });
      dynamicCols.push({ label: 'Length %', width: 40, key: 'pct' });
      dynamicCols.push({ label: 'Reflection Status', width: 45, key: 'status' });
    } else {
      // 1 Specific Quarter layout
      let startIdx = 0;
      let qKey = 'q1';
      let qTitle = 'Q1 Sum';
      if (baselineQuarterView === 'Q1') { startIdx = 0; qKey = 'q1'; qTitle = 'Q1 Sum'; }
      else if (baselineQuarterView === 'Q2') { startIdx = 3; qKey = 'q2'; qTitle = 'Q2 Sum'; }
      else if (baselineQuarterView === 'Q3') { startIdx = 6; qKey = 'q3'; qTitle = 'Q3 Sum'; }
      else { startIdx = 9; qKey = 'q4'; qTitle = 'Q4 Sum'; }

      const months = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
      for (let i = 0; i < 3; i++) {
        dynamicCols.push({ label: months[startIdx + i], width: 80, key: `m_${startIdx + i}` });
      }
      dynamicCols.push({ label: qTitle, width: 85, isSum: true, key: qKey });
      dynamicCols.push({ label: `EFY ${selectedPlanningEfy}`, width: 80, isHighlight: true, key: 'efy' });
      dynamicCols.push({ label: 'Length %', width: 75, key: 'pct' });
      dynamicCols.push({ label: 'Reflection Status', width: 80, key: 'status' });
    }

    let pageNumber = 1;

    const drawPageHeader = (pNum: number) => {
      // Clean page border
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

      // Gold accent top bar
      doc.setDrawColor(194, 120, 3);
      doc.setLineWidth(3);
      doc.line(40, 24, pageWidth - 40, 24);

      if (pNum === 1) {
        // Official ERA Logo
        drawEraLogo(doc, 40, 28, 26, {
          withContainer: true,
          containerBg: [255, 255, 255],
          containerBorder: [226, 232, 240],
          borderRadius: 3
        });

        // Audit Stamp Box
        const dsW = 190;
        const dsX = pageWidth - 40 - dsW;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.75);
        doc.roundedRect(dsX, 28, dsW, 28, 3, 3, 'DF');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(0, 0, 0);
        doc.text("OFFICIAL PORTFOLIO PLAN REPORT", dsX + 6, 36);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5);
        doc.setTextColor(100, 116, 139);
        doc.text(`Generated: ${new Date().toLocaleString()}`, dsX + 6, 44);
        doc.text(`Authenticated Target Year: EFY ${selectedPlanningEfy}`, dsX + 6, 50);

        // Header titles
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text("ETHIOPIAN ROADS ADMINISTRATION", 80, 38);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(67, 56, 202);
        doc.text(`PORTFOLIO ANNUAL PROGRESS BASELINE PLAN - EFY ${selectedPlanningEfy}`, 80, 50);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(71, 85, 105);
        doc.text(`Group Level: ${groupType.toUpperCase()} - ${selectedGroup.toUpperCase()} • All figures in Kilometers (Km)`, 80, 59);
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(67, 56, 202);
        doc.text(`PORTFOLIO ANNUAL PROGRESS BASELINE PLAN (Cont.) - EFY ${selectedPlanningEfy}`, 40, 38);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(100, 116, 139);
        doc.text(`Group Level: ${groupType.toUpperCase()} - ${selectedGroup.toUpperCase()}`, 40, 47);
      }
    };

    drawPageHeader(1);

    // Table Header Row helper
    const drawTableHeader = (startY: number) => {
      doc.setFillColor(30, 41, 59);
      doc.rect(40, startY, pageWidth - 80, 22, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      doc.setTextColor(255, 255, 255);

      let currX = 40;
      doc.text("No.", currX + 3, startY + 14);
      currX += staticW.no;

      doc.text("Project Name & Scope", currX + 5, startY + 14);
      currX += staticW.name;

      doc.text("Actor", currX + 5, startY + 14);
      currX += staticW.actor;

      dynamicCols.forEach(col => {
        const textW = doc.getTextWidth(col.label);
        const padding = (col.width - textW) / 2;
        if (col.isSum || col.isHighlight) {
          doc.setFont('helvetica', 'bold');
        } else {
          doc.setFont('helvetica', 'normal');
        }
        doc.text(col.label, currX + padding, startY + 14);
        currX += col.width;
      });
    };

    let y = 72;
    drawTableHeader(y);
    y += 22;

    const rowHeight = 15; // 15 pt per actor row, 30 pt per project row (Contractor + ERA Approved)

    efyTableProjects.forEach((p, idx) => {
      // Check for page overflow
      if (y + 30 > pageHeight - 40) {
        // Footer page numbering
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.5);
        doc.setTextColor(148, 163, 184);
        doc.text(
          `Page ${pageNumber} • Ethiopian Roads Administration CMS`,
          pageWidth / 2,
          pageHeight - 20,
          { align: 'center' }
        );

        doc.addPage();
        pageNumber++;
        drawPageHeader(pageNumber);
        y = 60;
        drawTableHeader(y);
        y += 22;
      }

      const draft = getEfyDraft(p, selectedPlanningEfy);
      const totalKm = p.lengthKm || 65.0;

      // Draw horizontal line at start of project
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.5);
      doc.line(40, y, pageWidth - 40, y);

      // Project Name cell wrap
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(15, 23, 42);
      
      const wrappedName = doc.splitTextToSize(p.name, staticW.name - 10);
      const cellText = wrappedName.slice(0, 3); // max 3 lines
      
      // Draw No & Name
      doc.text(`${idx + 1}`, 40 + 3, y + 12);
      
      let textY = y + 10;
      cellText.forEach((line) => {
        doc.text(line, 40 + staticW.no + 4, textY);
        textY += 7.5;
      });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`${p.id.toUpperCase()} • Scope: ${totalKm.toFixed(2)} Km`, 40 + staticW.no + 4, y + 26);

      // --- ROW 1: Contractor Program Plan ---
      doc.setFillColor(248, 250, 252);
      doc.rect(40 + staticW.no + staticW.name, y, pageWidth - 80 - staticW.no - staticW.name, rowHeight, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5);
      doc.setTextColor(29, 78, 216); // Blue for Contractor
      doc.text("Contractor Plan", 40 + staticW.no + staticW.name + 4, y + 9.5);

      let currX = 40 + staticW.no + staticW.name + staticW.actor;

      dynamicCols.forEach(col => {
        let valStr = '0.00';
        if (col.key.startsWith('m_')) {
          const mIdx = parseInt(col.key.split('_')[1], 10);
          valStr = (draft.contractorMonths?.[mIdx] ?? 0).toFixed(2);
        } else if (col.key === 'q1') {
          valStr = calculateQuarterlyAndEfyFromMonths(draft.contractorMonths || []).q1.toFixed(2);
        } else if (col.key === 'q2') {
          valStr = calculateQuarterlyAndEfyFromMonths(draft.contractorMonths || []).q2.toFixed(2);
        } else if (col.key === 'q3') {
          valStr = calculateQuarterlyAndEfyFromMonths(draft.contractorMonths || []).q3.toFixed(2);
        } else if (col.key === 'q4') {
          valStr = calculateQuarterlyAndEfyFromMonths(draft.contractorMonths || []).q4.toFixed(2);
        } else if (col.key === 'efy') {
          valStr = (draft.contractorEfy || 0).toFixed(2);
        } else if (col.key === 'pct') {
          valStr = totalKm > 0 ? `${((draft.contractorEfy / totalKm) * 100).toFixed(1)}%` : '0.0%';
        } else if (col.key === 'status') {
          const slippage = (draft.contractorEfy || 0) - (draft.eraEfy || 0);
          valStr = slippage >= 0 ? `Aligned (+${slippage.toFixed(1)})` : `Gap (${slippage.toFixed(1)})`;
        }

        doc.setFont('helvetica', col.isSum || col.isHighlight ? 'bold' : 'normal');
        doc.setFontSize(col.key === 'status' ? 4.5 : 5.5);
        doc.setTextColor(col.isSum || col.isHighlight ? 15 : 71);
        const textW = doc.getTextWidth(valStr);
        doc.text(valStr, currX + col.width - textW - 4, y + 9.5);
        currX += col.width;
      });

      y += rowHeight;

      // --- ROW 2: ERA Approved Milestone Plan ---
      doc.setFillColor(254, 244, 255); // soft purple
      doc.rect(40 + staticW.no + staticW.name, y, pageWidth - 80 - staticW.no - staticW.name, rowHeight, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5);
      doc.setTextColor(109, 40, 217); // Purple for ERA
      doc.text("Approved ERA Plan", 40 + staticW.no + staticW.name + 4, y + 9.5);

      currX = 40 + staticW.no + staticW.name + staticW.actor;

      dynamicCols.forEach(col => {
        let valStr = '0.00';
        if (col.key.startsWith('m_')) {
          const mIdx = parseInt(col.key.split('_')[1], 10);
          valStr = (draft.eraMonths?.[mIdx] ?? 0).toFixed(2);
        } else if (col.key === 'q1') {
          valStr = calculateQuarterlyAndEfyFromMonths(draft.eraMonths || []).q1.toFixed(2);
        } else if (col.key === 'q2') {
          valStr = calculateQuarterlyAndEfyFromMonths(draft.eraMonths || []).q2.toFixed(2);
        } else if (col.key === 'q3') {
          valStr = calculateQuarterlyAndEfyFromMonths(draft.eraMonths || []).q3.toFixed(2);
        } else if (col.key === 'q4') {
          valStr = calculateQuarterlyAndEfyFromMonths(draft.eraMonths || []).q4.toFixed(2);
        } else if (col.key === 'efy') {
          valStr = (draft.eraEfy || 0).toFixed(2);
        } else if (col.key === 'pct') {
          valStr = totalKm > 0 ? `${((draft.eraEfy / totalKm) * 100).toFixed(1)}%` : '0.0%';
        } else if (col.key === 'status') {
          valStr = 'Approval Target';
        }

        doc.setFont('helvetica', col.isSum || col.isHighlight ? 'bold' : 'normal');
        doc.setFontSize(col.key === 'status' ? 4.5 : 5.5);
        doc.setTextColor(col.isSum || col.isHighlight ? 15 : 71);
        const textW = doc.getTextWidth(valStr);
        doc.text(valStr, currX + col.width - textW - 4, y + 9.5);
        currX += col.width;
      });

      y += rowHeight;
    });

    // Draw final table bottom line
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(1);
    doc.line(40, y, pageWidth - 40, y);

    // --- PORTFOLIO TOTAL FOOTER ROWS ---
    if (y + 35 < pageHeight - 40) {
      // Contractor Portfolio Total
      doc.setFillColor(239, 246, 255);
      doc.rect(40, y, pageWidth - 80, 12, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(30, 58, 138);
      doc.text("Portfolio Total (Contractor Plan)", 40 + staticW.no + 4, y + 8.5);
      doc.text(`${efyTableProjects.length} Projects`, 40 + staticW.no + staticW.name + 4, y + 8.5);

      let currX = 40 + staticW.no + staticW.name + staticW.actor;

      dynamicCols.forEach(col => {
        let valSum = 0;
        efyTableProjects.forEach(p => {
          const d = getEfyDraft(p, selectedPlanningEfy);
          if (col.key.startsWith('m_')) {
            const mIdx = parseInt(col.key.split('_')[1], 10);
            valSum += Number(d.contractorMonths?.[mIdx] || 0);
          } else if (col.key === 'q1') {
            valSum += calculateQuarterlyAndEfyFromMonths(d.contractorMonths || []).q1;
          } else if (col.key === 'q2') {
            valSum += calculateQuarterlyAndEfyFromMonths(d.contractorMonths || []).q2;
          } else if (col.key === 'q3') {
            valSum += calculateQuarterlyAndEfyFromMonths(d.contractorMonths || []).q3;
          } else if (col.key === 'q4') {
            valSum += calculateQuarterlyAndEfyFromMonths(d.contractorMonths || []).q4;
          } else if (col.key === 'efy') {
            valSum += Number(d.contractorEfy || 0);
          }
        });

        let valStr = valSum.toFixed(2);
        if (col.key === 'pct') {
          const totalScope = efyTableProjects.reduce((acc, proj) => acc + (proj.lengthKm || 65.0), 0);
          const totalCtr = efyTableProjects.reduce((acc, proj) => acc + calculateQuarterlyAndEfyFromMonths(getEfyDraft(proj, selectedPlanningEfy).contractorMonths || []).efy, 0);
          valStr = totalScope > 0 ? `${((totalCtr / totalScope) * 100).toFixed(1)}%` : '—';
        } else if (col.key === 'status') {
          valStr = 'Contractor Aggregate';
        }

        const textW = doc.getTextWidth(valStr);
        doc.text(valStr, currX + col.width - textW - 4, y + 8.5);
        currX += col.width;
      });

      y += 12;

      // ERA Portfolio Total
      doc.setFillColor(253, 242, 253);
      doc.rect(40, y, pageWidth - 80, 12, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(88, 28, 135);
      doc.text("Portfolio Total (Approved ERA Plan)", 40 + staticW.no + 4, y + 8.5);
      doc.text(`${efyTableProjects.length} Projects`, 40 + staticW.no + staticW.name + 4, y + 8.5);

      currX = 40 + staticW.no + staticW.name + staticW.actor;

      dynamicCols.forEach(col => {
        let valSum = 0;
        efyTableProjects.forEach(p => {
          const d = getEfyDraft(p, selectedPlanningEfy);
          if (col.key.startsWith('m_')) {
            const mIdx = parseInt(col.key.split('_')[1], 10);
            valSum += Number(d.eraMonths?.[mIdx] || 0);
          } else if (col.key === 'q1') {
            valSum += calculateQuarterlyAndEfyFromMonths(d.eraMonths || []).q1;
          } else if (col.key === 'q2') {
            valSum += calculateQuarterlyAndEfyFromMonths(d.eraMonths || []).q2;
          } else if (col.key === 'q3') {
            valSum += calculateQuarterlyAndEfyFromMonths(d.eraMonths || []).q3;
          } else if (col.key === 'q4') {
            valSum += calculateQuarterlyAndEfyFromMonths(d.eraMonths || []).q4;
          } else if (col.key === 'efy') {
            valSum += Number(d.eraEfy || 0);
          }
        });

        let valStr = valSum.toFixed(2);
        if (col.key === 'pct') {
          const totalScope = efyTableProjects.reduce((acc, proj) => acc + (proj.lengthKm || 65.0), 0);
          const totalEra = efyTableProjects.reduce((acc, proj) => acc + calculateQuarterlyAndEfyFromMonths(getEfyDraft(proj, selectedPlanningEfy).eraMonths || []).efy, 0);
          valStr = totalScope > 0 ? `${((totalEra / totalScope) * 100).toFixed(1)}%` : '—';
        } else if (col.key === 'status') {
          valStr = 'ERA Aggregate';
        }

        const textW = doc.getTextWidth(valStr);
        doc.text(valStr, currX + col.width - textW - 4, y + 8.5);
        currX += col.width;
      });

      y += 12;
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(1);
      doc.line(40, y, pageWidth - 40, y);
    }

    // --- EXECUTIVE REVIEW & SIGN-OFF SIGNATURE BLOCKS ---
    // The GroupReportGenerator's drawUniversalSignatureBlock only takes (doc, startY, orientation)
    // and uses the state's currentUserObj implicitly.
    y = drawUniversalSignatureBlock(doc, y, 'l');

    // Write page numbers on all pages
    for (let p = 1; p <= pageNumber; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Page ${p} of ${pageNumber} • Ethiopian Roads Administration CMS • Annual Progress Baseline Plan`,
        pageWidth / 2,
        pageHeight - 20,
        { align: 'center' }
      );
    }

    const fileName = `ERA_Annual_Baseline_Plan_${(selectedGroup || 'Southern').replace(/[^a-zA-Z0-9]/g, '_')}_EFY_${selectedPlanningEfy}.pdf`;
    doc.save(fileName);
  };

  // Export Directorate & PMO Group Performance Summary PDF separately
  const handleExportDirectoratePmoSummaryPDF = () => {
    if (!activeMilestone) return;

    // Show all Directorates and PMOs on the summary report
    const filteredDirectorates = [...directorateComparisonSummary];
    const filteredPmos = [...pmoComparisonSummary];

    const doc = new jsPDF('l', 'pt', 'a4'); // Landscape A4 (841.89 pt x 595.28 pt)
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    let pageNumber = 1;

    const safeWrapSummaryText = (
      text: string,
      maxWidth: number,
      fontSize: number,
      isBold: boolean = false
    ): string[] => {
      const raw = (text ?? '').toString().trim();
      if (!raw) return ['N/A'];
      doc.setFont('helvetica', isBold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      const limit = Math.max(12, maxWidth);

      const words = raw.split(/\s+/);
      const safeWords: string[] = [];
      for (const word of words) {
        if (doc.getTextWidth(word) <= limit) {
          safeWords.push(word);
        } else {
          let chunk = '';
          for (let i = 0; i < word.length; i++) {
            const candidate = chunk + word[i];
            if (doc.getTextWidth(candidate) > limit && chunk.length > 0) {
              safeWords.push(chunk);
              chunk = word[i];
            } else {
              chunk = candidate;
            }
          }
          if (chunk) safeWords.push(chunk);
        }
      }

      const splitLines: string[] = doc.splitTextToSize(safeWords.join(' '), limit);
      const verifiedLines: string[] = [];
      for (const line of splitLines) {
        if (doc.getTextWidth(line) <= limit) {
          verifiedLines.push(line);
        } else {
          let chunk = '';
          for (let i = 0; i < line.length; i++) {
            const candidate = chunk + line[i];
            if (doc.getTextWidth(candidate) > limit && chunk.length > 0) {
              verifiedLines.push(chunk);
              chunk = line[i];
            } else {
              chunk = candidate;
            }
          }
          if (chunk) verifiedLines.push(chunk);
        }
      }
      return verifiedLines.length > 0 ? verifiedLines : ['N/A'];
    };

    const fitSummaryLine = (
      text: string,
      maxWidth: number,
      fontSize: number,
      isBold: boolean = false
    ): string => {
      doc.setFont('helvetica', isBold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      const limit = Math.max(10, maxWidth);
      let str = (text ?? '').toString();
      if (doc.getTextWidth(str) <= limit) return str;
      while (doc.getTextWidth(str + '..') > limit && str.length > 2) {
        str = str.slice(0, -1);
      }
      return str + '..';
    };

    const drawPageHeader = (pNum: number) => {
      // Clean page border
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.75);
      doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

      // Top accent bar
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(2);
      doc.line(40, 24, pageWidth - 40, 24);

      if (pNum === 1) {
        // Official ERA Logo
        drawEraLogo(doc, 40, 28, 26, {
          withContainer: true,
          containerBg: [255, 255, 255],
          containerBorder: [200, 200, 200],
          borderRadius: 3
        });

        // Audit Stamp Box
        const dsW = 170;
        const dsX = pageWidth - 40 - dsW;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.75);
        doc.roundedRect(dsX, 28, dsW, 28, 3, 3, 'DF');

        doc.setTextColor(0, 0, 0);
        doc.text(fitSummaryLine("DIRECTORATE & PMO SUMMARY REPORT", dsW - 12, 6, true), dsX + 6, 36);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), dsX + 6, 44);

        let genByText = `GENERATED BY: ${currentUserObj.username.toUpperCase()} • ERA CMS`;
        if (currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo) {
          const pmoName = (currentUserObj.assignedPmo || 'PMO 1').toUpperCase();
          genByText = `GENERATED BY: ${currentUserObj.username.toUpperCase()} • PMO: ${pmoName}`;
        } else if (currentUserObj.role === 'directorate_admin' || currentUserObj.assignedDirectorate) {
          const dirName = (currentUserObj.assignedDirectorate || 'Southern').toUpperCase();
          genByText = `GENERATED BY: ${currentUserObj.username.toUpperCase()} • DIR: ${dirName}`;
        } else if (currentUserObj.role === 'cpm_admin') {
          genByText = `GENERATED BY: ${currentUserObj.username.toUpperCase()} • ERA CMS`;
        }
        doc.text(fitSummaryLine(genByText, dsW - 12, 5.5, false), dsX + 6, 51);

        // Header Title
        const maxHeaderTitleW = dsX - 72 - 10;
        doc.setTextColor(0, 0, 0);
        doc.text(fitSummaryLine("ETHIOPIAN ROADS ADMINISTRATION (ERA)", maxHeaderTitleW, 10.5, true), 72, 38);

        let summaryReportTitle = "PROGRAM DIRECTORATE & PMO GROUP PERFORMANCE SUMMARY REPORT";
        if (currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo) {
          const pmoName = (currentUserObj.assignedPmo || 'PMO 1').toUpperCase();
          summaryReportTitle = `DIRECTORATE & PMO PERFORMANCE SUMMARY • PMO: ${pmoName}`;
        } else if (currentUserObj.role === 'directorate_admin' || currentUserObj.assignedDirectorate) {
          const dirName = (currentUserObj.assignedDirectorate || 'Southern').toUpperCase();
          summaryReportTitle = `DIRECTORATE & PMO PERFORMANCE SUMMARY • DIRECTORATE: ${dirName}`;
        } else if (currentUserObj.role === 'cpm_admin') {
          summaryReportTitle = "PROGRAM DIRECTORATE & PMO GROUP PERFORMANCE SUMMARY REPORT";
        }
        doc.text(fitSummaryLine(summaryReportTitle, maxHeaderTitleW, 8.5, true), 72, 48);

        doc.text(
          fitSummaryLine("Aggregated ERA Baseline Plan vs Actual Accomplishment (Group Total Sum)", maxHeaderTitleW, 7, false),
          72,
          57
        );

        // Metadata ribbon
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.75);
        doc.roundedRect(40, 62, pageWidth - 80, 18, 3, 3, 'DF');

        doc.setTextColor(0, 0, 0);
        const groupsText = `GROUPS: ${filteredDirectorates.length} Directorates • ${filteredPmos.length} PMOs (All Entities)`;
        doc.text(fitSummaryLine(groupsText, 235, 6.5, true), 48, 73);

        const milestoneText = `TARGET MILESTONE: ${activeMilestone.monthLabel.toUpperCase()} (${activeMilestone.quarterLabel} • EFY ${activeMilestone.efyLabel})`;
        doc.text(fitSummaryLine(milestoneText, 300, 6.5, false), 295, 73);

        const metricText = `METRIC BASIS: GROUP TOTAL SUM (KM)`;
        const fittedMetric = fitSummaryLine(metricText, 185, 6.5, false);
        doc.text(fittedMetric, pageWidth - 48, 73, { align: 'right' });
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(0, 0, 0);
        doc.text(
          fitSummaryLine("ETHIOPIAN ROADS ADMINISTRATION (ERA) • DIRECTORATE & PMO PERFORMANCE SUMMARY (CONTINUED)", pageWidth - 80, 8, true),
          40,
          36
        );

        doc.setTextColor(0, 0, 0);
        const dirSubPageLabel = `Period: ${activeMilestone.monthLabel} • Page ${pNum}`;
        doc.text(fitSummaryLine(dirSubPageLabel, pageWidth - 80, 6.5, false), 40, 45);
      }
    };

    // Total printable width = 841.89 - 80 = 761.89 pt
    const colW = {
      name: 165,
      scope: 100,
      month: 140,
      quarter: 140,
      efy: 140,
      status: 76.89
    };

    const colX = {
      name: 40,
      scope: 40 + colW.name,
      month: 40 + colW.name + colW.scope,
      quarter: 40 + colW.name + colW.scope + colW.month,
      efy: 40 + colW.name + colW.scope + colW.month + colW.quarter,
      status: 40 + colW.name + colW.scope + colW.month + colW.quarter + colW.efy
    };

    const drawTableHeader = (y: number) => {
      const headerFontSize = 7;
      const lineStep = 9;
      const hNameLines = safeWrapSummaryText("GROUP ENTITY (DIRECTORATE / PMO)", colW.name - 12, headerFontSize, true);
      const hScopeLines = safeWrapSummaryText("PROJECTS & SCOPE", colW.scope - 12, headerFontSize, true);
      const hMonthLines = safeWrapSummaryText(`MONTH: ${activeMilestone.monthLabel.toUpperCase()} (PLAN vs ACT)`, colW.month - 12, headerFontSize, true);
      const hQuarterLines = safeWrapSummaryText(`QUARTER: ${activeMilestone.quarterLabel.toUpperCase()} (PLAN vs ACT)`, colW.quarter - 12, headerFontSize, true);
      const hEfyLines = safeWrapSummaryText(`EFY ${activeMilestone.efyLabel} (PLAN vs ACT)`, colW.efy - 12, headerFontSize, true);
      const hStatusLines = safeWrapSummaryText("HEALTH", colW.status - 10, headerFontSize, true);

      const maxLines = Math.max(
        hNameLines.length,
        hScopeLines.length,
        hMonthLines.length,
        hQuarterLines.length,
        hEfyLines.length,
        hStatusLines.length
      );
      const headerH = Math.max(24, maxLines * lineStep + 10);

      doc.setFillColor(15, 23, 42); // dark header
      doc.rect(40, y, pageWidth - 80, headerH, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(headerFontSize);
      doc.setTextColor(255, 255, 255);

      const drawHeaderCell = (lines: string[], x: number, width: number, centered: boolean = false) => {
        const blockH = lines.length * lineStep;
        const startY = y + (headerH - blockH) / 2 + 6.5;
        lines.forEach((line, i) => {
          if (centered) {
            doc.text(line, x + width / 2, startY + i * lineStep, { align: 'center' });
          } else {
            doc.text(line, x + 6, startY + i * lineStep);
          }
        });
      };

      drawHeaderCell(hNameLines, colX.name, colW.name);
      drawHeaderCell(hScopeLines, colX.scope, colW.scope);
      drawHeaderCell(hMonthLines, colX.month, colW.month);
      drawHeaderCell(hQuarterLines, colX.quarter, colW.quarter);
      drawHeaderCell(hEfyLines, colX.efy, colW.efy);
      drawHeaderCell(hStatusLines, colX.status, colW.status, true);

      // Dividers & outer border
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.5);
      doc.rect(40, y, pageWidth - 80, headerH, 'S');
      doc.line(colX.scope, y, colX.scope, y + headerH);
      doc.line(colX.month, y, colX.month, y + headerH);
      doc.line(colX.quarter, y, colX.quarter, y + headerH);
      doc.line(colX.efy, y, colX.efy, y + headerH);
      doc.line(colX.status, y, colX.status, y + headerH);

      return headerH;
    };

    drawPageHeader(1);

    // 4 Executive KPI Highlight Cards at top of Page 1
    const cardY = 84;
    const cardH = 28;
    const numCards = 4;
    const cardSpacing = 8;
    const totalCardW = pageWidth - 80;
    const singleCardW = (totalCardW - (cardSpacing * (numCards - 1))) / numCards;

    const cardsData = [
      {
        title: `PMO GROUPINGS (${filteredPmos.length})`,
        value: `${overallPortfolioAverages ? overallPortfolioAverages.totalLengthKm.toFixed(1) : 0} Km`,
        sub: `${overallPortfolioAverages ? overallPortfolioAverages.projectCount : 0} Projects • ${filteredDirectorates.length} Dir`,
        bg: [248, 250, 252],
        border: [203, 213, 225],
        textColor: [15, 23, 42]
      },
      {
        title: "PORTFOLIO MONTHLY FULFILLMENT",
        value: `${overallPortfolioAverages ? overallPortfolioAverages.monthRatio.toFixed(1) : '0.0'}%`,
        sub: `ERA: ${overallPortfolioAverages ? overallPortfolioAverages.totalEraMonth.toFixed(2) : 0} Km | Act: ${overallPortfolioAverages ? overallPortfolioAverages.totalActMonth.toFixed(2) : 0} Km`,
        bg: [239, 246, 255],
        border: [191, 219, 254],
        textColor: [29, 78, 216]
      },
      {
        title: "PORTFOLIO EFY FULFILLMENT",
        value: `${overallPortfolioAverages ? overallPortfolioAverages.efyRatio.toFixed(1) : '0.0'}%`,
        sub: `ERA: ${overallPortfolioAverages ? overallPortfolioAverages.totalEraEfy.toFixed(2) : 0} Km | Act: ${overallPortfolioAverages ? overallPortfolioAverages.totalActEfy.toFixed(2) : 0} Km`,
        bg: [245, 243, 255],
        border: [221, 214, 254],
        textColor: [109, 40, 217]
      },
      {
        title: "MILESTONE PERIOD",
        value: `Month: ${activeMilestone.monthLabel.toUpperCase()}`,
        sub: `Quarter: ${activeMilestone.quarterLabel} • EFY: ${activeMilestone.efyLabel}`,
        bg: [240, 253, 244],
        border: [187, 247, 208],
        textColor: [21, 128, 61]
      }
    ];

    cardsData.forEach((c, cIdx) => {
      const cX = 40 + cIdx * (singleCardW + cardSpacing);
      doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
      doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
      doc.setLineWidth(0.75);
      doc.roundedRect(cX, cardY, singleCardW, cardH, 3, 3, 'FD');

      doc.setTextColor(100, 116, 139);
      doc.text(fitSummaryLine(c.title, singleCardW - 12, 5.5, true), cX + 6, cardY + 8);

      doc.setTextColor(c.textColor[0], c.textColor[1], c.textColor[2]);
      doc.text(fitSummaryLine(c.value, singleCardW - 12, 8, true), cX + 6, cardY + 18);

      doc.setTextColor(71, 85, 105);
      doc.text(fitSummaryLine(c.sub, singleCardW - 12, 5, false), cX + 6, cardY + 25);
    });

    let curY = cardY + cardH + 10;
    curY += drawTableHeader(curY);

    const drawLinesStack = (
      items: Array<{ lines: string[]; fontSize: number; isBold: boolean; color: [number, number, number]; step: number; gapAfter?: number }>,
      x: number,
      startY: number
    ) => {
      let yCursor = startY;
      items.forEach((item) => {
        doc.setFont('helvetica', item.isBold ? 'bold' : 'normal');
        doc.setFontSize(item.fontSize);
        doc.setTextColor(item.color[0], item.color[1], item.color[2]);
        item.lines.forEach((line) => {
          doc.text(line, x, yCursor);
          yCursor += item.step;
        });
        if (item.gapAfter) yCursor += item.gapAfter;
      });
    };

    const renderGroupRows = (groups: typeof directorateComparisonSummary, groupTitle: string) => {
      if (groups.length === 0) return;

      const titleLines = safeWrapSummaryText(groupTitle.toUpperCase(), pageWidth - 92, 7, true);
      const bannerH = Math.max(16, titleLines.length * 9 + 7);

      if (curY + bannerH + 36 > pageHeight - 55) {
        doc.addPage();
        pageNumber++;
        drawPageHeader(pageNumber);
        curY = 56;
        curY += drawTableHeader(curY);
      }

      doc.setFillColor(230, 235, 240);
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.5);
      doc.rect(40, curY, pageWidth - 80, bannerH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(0, 0, 0);
      titleLines.forEach((tLine, tIdx) => {
        doc.text(tLine, 46, curY + 11 + tIdx * 9);
      });
      curY += bannerH;

      groups.forEach((grp, idx) => {
        const eraM = grp.totalEraMonth;
        const actM = grp.totalActMonth;
        const eraQ = grp.totalEraQuarter;
        const actQ = grp.totalActQuarter;
        const eraE = grp.totalEraEfy;
        const actE = grp.totalActEfy;

        const nameLines = safeWrapSummaryText(grp.name || 'Unnamed Group', colW.name - 12, 7.5, true);
        const subStr = `${grp.type === 'directorate' ? 'Program Directorate' : 'Project Management Office'} • ${grp.projectCount} Proj`;
        const subLines = safeWrapSummaryText(subStr, colW.name - 12, 6, false);

        const scopeKmLines = safeWrapSummaryText(`${grp.totalLengthKm.toFixed(1)} Km`, colW.scope - 12, 7, true);
        const scopeProjLines = safeWrapSummaryText(`${grp.projectCount} proj • ${grp.totalLengthKm.toFixed(0)} Km tot`, colW.scope - 12, 6, false);

        const mEraLines = safeWrapSummaryText(`ERA Plan: ${eraM.toFixed(2)} Km`, colW.month - 12, 6, false);
        const mActLines = safeWrapSummaryText(`Actual: ${actM.toFixed(2)} Km`, colW.month - 12, 6, false);
        const mPctLines = safeWrapSummaryText(`% vs ERA: ${grp.monthRatio.toFixed(1)}%`, colW.month - 12, 6, true);

        const qEraLines = safeWrapSummaryText(`ERA Plan: ${eraQ.toFixed(2)} Km`, colW.quarter - 12, 6, false);
        const qActLines = safeWrapSummaryText(`Actual: ${actQ.toFixed(2)} Km`, colW.quarter - 12, 6, false);
        const qPctLines = safeWrapSummaryText(`% vs ERA: ${grp.quarterRatio.toFixed(1)}%`, colW.quarter - 12, 6, true);

        const eEraLines = safeWrapSummaryText(`ERA Plan: ${eraE.toFixed(2)} Km`, colW.efy - 12, 6, false);
        const eActLines = safeWrapSummaryText(`Actual: ${actE.toFixed(2)} Km`, colW.efy - 12, 6, false);
        const ePctLines = safeWrapSummaryText(`% vs ERA: ${grp.efyRatio.toFixed(1)}%`, colW.efy - 12, 6, true);

        const statusW = colW.status - 10;
        const healthLines = safeWrapSummaryText((grp.healthStatus || 'N/A').toUpperCase(), statusW - 6, 5.5, true);

        const col1H = 10 + nameLines.length * 9 + 2 + subLines.length * 7.5 + 4;
        const col2H = 10 + scopeKmLines.length * 9 + 2 + scopeProjLines.length * 7.5 + 4;
        const col3H = 8 + (mEraLines.length + mActLines.length + mPctLines.length) * 8.5 + 4;
        const col4H = 8 + (qEraLines.length + qActLines.length + qPctLines.length) * 8.5 + 4;
        const col5H = 8 + (eEraLines.length + eActLines.length + ePctLines.length) * 8.5 + 4;
        const badgeH = Math.max(14, healthLines.length * 7 + 6);

        const rowHeight = Math.max(36, col1H, col2H, col3H, col4H, col5H, badgeH + 10);

        if (curY + rowHeight > pageHeight - 55) {
          doc.addPage();
          pageNumber++;
          drawPageHeader(pageNumber);
          curY = 56;
          curY += drawTableHeader(curY);
        }

        doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
        doc.rect(40, curY, pageWidth - 80, rowHeight, 'F');

        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.5);
        doc.rect(40, curY, pageWidth - 80, rowHeight, 'S');

        doc.line(colX.scope, curY, colX.scope, curY + rowHeight);
        doc.line(colX.month, curY, colX.month, curY + rowHeight);
        doc.line(colX.quarter, curY, colX.quarter, curY + rowHeight);
        doc.line(colX.efy, curY, colX.efy, curY + rowHeight);
        doc.line(colX.status, curY, colX.status, curY + rowHeight);

        // 1. Group Entity Name
        drawLinesStack(
          [
            { lines: nameLines, fontSize: 7.5, isBold: true, color: [0, 0, 0], step: 9, gapAfter: 2 },
            { lines: subLines, fontSize: 6, isBold: false, color: [51, 65, 85], step: 7.5 }
          ],
          colX.name + 6,
          curY + 12
        );

        // 2. Scope
        drawLinesStack(
          [
            { lines: scopeKmLines, fontSize: 7, isBold: true, color: [0, 0, 0], step: 9, gapAfter: 2 },
            { lines: scopeProjLines, fontSize: 6, isBold: false, color: [51, 65, 85], step: 7.5 }
          ],
          colX.scope + 6,
          curY + 12
        );

        // 3. Monthly
        drawLinesStack(
          [
            { lines: mEraLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
            { lines: mActLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
            { lines: mPctLines, fontSize: 6, isBold: true, color: [0, 0, 0], step: 8.5 }
          ],
          colX.month + 6,
          curY + 11
        );

        // 4. Quarterly
        drawLinesStack(
          [
            { lines: qEraLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
            { lines: qActLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
            { lines: qPctLines, fontSize: 6, isBold: true, color: [0, 0, 0], step: 8.5 }
          ],
          colX.quarter + 6,
          curY + 11
        );

        // 5. EFY
        drawLinesStack(
          [
            { lines: eEraLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
            { lines: eActLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
            { lines: ePctLines, fontSize: 6, isBold: true, color: [0, 0, 0], step: 8.5 }
          ],
          colX.efy + 6,
          curY + 11
        );

        // 6. Health Badge
        const statusX = colX.status + 5;
        const statusY = curY + (rowHeight - badgeH) / 2;
        doc.setFillColor(242, 242, 242);
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.5);
        doc.roundedRect(statusX, statusY, statusW, badgeH, 2, 2, 'DF');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(0, 0, 0);
        const badgeTextStartY = statusY + (badgeH - healthLines.length * 7) / 2 + 5.5;
        healthLines.forEach((hLine, hIdx) => {
          doc.text(hLine, statusX + statusW / 2, badgeTextStartY + hIdx * 7, { align: 'center' });
        });

        curY += rowHeight;
      });
    };

    renderGroupRows(filteredDirectorates, `PROGRAM DIRECTORATE GROUPINGS (${filteredDirectorates.length} DIRECTORATES)`);
    curY += 8;
    renderGroupRows(filteredPmos, `PMO GROUPINGS (${filteredPmos.length} PMO OFFICES)`);

    // PORTFOLIO OVERALL TOTAL row
    if (overallPortfolioAverages) {
      curY += 6;
      const totNameLines = safeWrapSummaryText("PORTFOLIO OVERALL TOTAL", colW.name - 12, 7.5, true);
      const totSubLines = safeWrapSummaryText(`All ${overallPortfolioAverages.projectCount} Projects Combined`, colW.name - 12, 6, false);

      const totScopeKmLines = safeWrapSummaryText(`${overallPortfolioAverages.totalLengthKm.toFixed(1)} Km`, colW.scope - 12, 7, true);
      const totScopeSubLines = safeWrapSummaryText(`${overallPortfolioAverages.projectCount} Projects`, colW.scope - 12, 6, false);

      const totMEraLines = safeWrapSummaryText(`ERA Plan: ${overallPortfolioAverages.totalEraMonth.toFixed(2)} Km`, colW.month - 12, 6, false);
      const totMActLines = safeWrapSummaryText(`Actual: ${overallPortfolioAverages.totalActMonth.toFixed(2)} Km`, colW.month - 12, 6, false);
      const totMPctLines = safeWrapSummaryText(`% vs ERA: ${overallPortfolioAverages.monthRatio.toFixed(1)}%`, colW.month - 12, 6, true);

      const totQEraLines = safeWrapSummaryText(`ERA Plan: ${overallPortfolioAverages.totalEraQuarter.toFixed(2)} Km`, colW.quarter - 12, 6, false);
      const totQActLines = safeWrapSummaryText(`Actual: ${overallPortfolioAverages.totalActQuarter.toFixed(2)} Km`, colW.quarter - 12, 6, false);
      const totQPctLines = safeWrapSummaryText(`% vs ERA: ${overallPortfolioAverages.quarterRatio.toFixed(1)}%`, colW.quarter - 12, 6, true);

      const totEEraLines = safeWrapSummaryText(`ERA Plan: ${overallPortfolioAverages.totalEraEfy.toFixed(2)} Km`, colW.efy - 12, 6, false);
      const totEActLines = safeWrapSummaryText(`Actual: ${overallPortfolioAverages.totalActEfy.toFixed(2)} Km`, colW.efy - 12, 6, false);
      const totEPctLines = safeWrapSummaryText(`% vs ERA: ${overallPortfolioAverages.efyRatio.toFixed(1)}%`, colW.efy - 12, 6, true);

      const statusW = colW.status - 10;
      const totStatusLines = safeWrapSummaryText("PORTFOLIO", statusW - 6, 6, true);

      const col1H = 10 + totNameLines.length * 9 + 2 + totSubLines.length * 7.5 + 4;
      const col2H = 10 + totScopeKmLines.length * 9 + 2 + totScopeSubLines.length * 7.5 + 4;
      const col3H = 8 + (totMEraLines.length + totMActLines.length + totMPctLines.length) * 8.5 + 4;
      const col4H = 8 + (totQEraLines.length + totQActLines.length + totQPctLines.length) * 8.5 + 4;
      const col5H = 8 + (totEEraLines.length + totEActLines.length + totEPctLines.length) * 8.5 + 4;
      const badgeH = Math.max(15, totStatusLines.length * 7.5 + 6);

      const rowHeight = Math.max(36, col1H, col2H, col3H, col4H, col5H, badgeH + 10);

      if (curY + rowHeight > pageHeight - 55) {
        doc.addPage();
        pageNumber++;
        drawPageHeader(pageNumber);
        curY = 56;
        curY += drawTableHeader(curY);
      }

      doc.setFillColor(241, 245, 249);
      doc.rect(40, curY, pageWidth - 80, rowHeight, 'F');

      doc.setDrawColor(99, 102, 241);
      doc.setLineWidth(1);
      doc.rect(40, curY, pageWidth - 80, rowHeight, 'S');

      doc.line(colX.scope, curY, colX.scope, curY + rowHeight);
      doc.line(colX.month, curY, colX.month, curY + rowHeight);
      doc.line(colX.quarter, curY, colX.quarter, curY + rowHeight);
      doc.line(colX.efy, curY, colX.efy, curY + rowHeight);
      doc.line(colX.status, curY, colX.status, curY + rowHeight);

      drawLinesStack(
        [
          { lines: totNameLines, fontSize: 7.5, isBold: true, color: [30, 27, 75], step: 9, gapAfter: 2 },
          { lines: totSubLines, fontSize: 6, isBold: false, color: [71, 85, 105], step: 7.5 }
        ],
        colX.name + 6,
        curY + 12
      );

      drawLinesStack(
        [
          { lines: totScopeKmLines, fontSize: 7, isBold: true, color: [0, 0, 0], step: 9, gapAfter: 2 },
          { lines: totScopeSubLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 7.5 }
        ],
        colX.scope + 6,
        curY + 12
      );

      drawLinesStack(
        [
          { lines: totMEraLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
          { lines: totMActLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
          { lines: totMPctLines, fontSize: 6, isBold: true, color: [30, 58, 138], step: 8.5 }
        ],
        colX.month + 6,
        curY + 11
      );

      drawLinesStack(
        [
          { lines: totQEraLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
          { lines: totQActLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
          { lines: totQPctLines, fontSize: 6, isBold: true, color: [67, 56, 202], step: 8.5 }
        ],
        colX.quarter + 6,
        curY + 11
      );

      drawLinesStack(
        [
          { lines: totEEraLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
          { lines: totEActLines, fontSize: 6, isBold: false, color: [0, 0, 0], step: 8.5 },
          { lines: totEPctLines, fontSize: 6, isBold: true, color: [107, 33, 168], step: 8.5 }
        ],
        colX.efy + 6,
        curY + 11
      );

      const statusX = colX.status + 5;
      const statusY = curY + (rowHeight - badgeH) / 2;
      doc.setFillColor(79, 70, 229);
      doc.setDrawColor(67, 56, 202);
      doc.setTextColor(255, 255, 255);
      doc.roundedRect(statusX, statusY, statusW, badgeH, 3, 3, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      const totBadgeStartY = statusY + (badgeH - totStatusLines.length * 7.5) / 2 + 5.8;
      totStatusLines.forEach((sLine, sIdx) => {
        doc.text(sLine, statusX + statusW / 2, totBadgeStartY + sIdx * 7.5, { align: 'center' });
      });

      curY += rowHeight;
    }

    // Sign-off block with clean pagination check
    if (curY + 80 > pageHeight - 40) {
      doc.addPage();
      pageNumber++;
      drawPageHeader(pageNumber);
      curY = 56;
    }
    curY = drawUniversalSignatureBlock(doc, curY, 'l');

    for (let j = 1; j <= pageNumber; j++) {
      doc.setPage(j);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(0, 0, 0);
      doc.text(`ETHIOPIAN ROADS ADMINISTRATION • PROGRAM DIRECTORATE & PMO PERFORMANCE BRIEFING • Page ${j} of ${pageNumber}`, 40, pageHeight - 20);
    }

    doc.save(`ERA_Directorate_PMO_Group_Performance_Summary_${activeMilestone.monthLabel.replace(/\s+/g, '_')}.pdf`);
  };

  const handleExportSingleProjectPDF = () => {
    if (!activeComparisonProject || !activeMilestone || !comparisonTableData) return;

    const doc = new jsPDF('l', 'pt', 'a4'); // Landscape A4 (841.89 pt x 595.28 pt)
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Clean page border
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.75);
    doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

    // Gold accent top bar
    doc.setDrawColor(194, 120, 3);
    doc.setLineWidth(3);
    doc.line(40, 25, pageWidth - 40, 25);

    // Official ERA Logo
    drawEraLogo(doc, 40, 28, 26, {
      withContainer: true,
      containerBg: [255, 255, 255],
      containerBorder: [226, 232, 240],
      borderRadius: 3
    });

    // Date Stamp
    const dsW = 140;
    const dsX = pageWidth - 40 - dsW;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.75);
    doc.roundedRect(dsX, 28, dsW, 26, 3, 3, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text("OFFICIAL REPORT AUDIT STAMP", dsX + 6, 36);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), dsX + 6, 44);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(71, 85, 105);

    let singleAuditorStamp = `AUDITOR: ${currentUserObj.username.toUpperCase()} • ERA CMS`;
    if (currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo) {
      const pmoName = (currentUserObj.assignedPmo || activeComparisonProject.pmo || 'PMO 1').toUpperCase();
      singleAuditorStamp = `AUDITOR: ${currentUserObj.username.toUpperCase()} • PMO: ${pmoName}`;
    } else if (currentUserObj.role === 'directorate_admin' || currentUserObj.assignedDirectorate) {
      const dirName = (currentUserObj.assignedDirectorate || activeComparisonProject.programDirectorate || 'Southern').toUpperCase();
      singleAuditorStamp = `AUDITOR: ${currentUserObj.username.toUpperCase()} • DIRECTORATE: ${dirName}`;
    } else if (currentUserObj.role === 'cpm_admin') {
      singleAuditorStamp = `AUDITOR: ${currentUserObj.username.toUpperCase()} • ERA CMS`;
    }
    doc.text(singleAuditorStamp, dsX + 6, 50);

    // Header Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("ETHIOPIAN ROADS ADMINISTRATION (ERA)", 72, 40);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);

    let singleSubTitle = "PROJECT PROGRESS PLAN & ACCOMPLISHMENT COMPARISON REPORT";
    if (currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo) {
      const pmoName = (currentUserObj.assignedPmo || activeComparisonProject.pmo || 'PMO 1').toUpperCase();
      singleSubTitle = `PROJECT PROGRESS PLAN & ACCOMPLISHMENT COMPARISON REPORT • PMO: ${pmoName}`;
    } else if (currentUserObj.role === 'directorate_admin' || currentUserObj.assignedDirectorate) {
      const dirName = (currentUserObj.assignedDirectorate || activeComparisonProject.programDirectorate || 'Southern').toUpperCase();
      singleSubTitle = `PROJECT PROGRESS PLAN & ACCOMPLISHMENT COMPARISON REPORT • DIRECTORATE: ${dirName}`;
    } else if (currentUserObj.role === 'cpm_admin') {
      singleSubTitle = "PROJECT PROGRESS PLAN & ACCOMPLISHMENT COMPARISON REPORT";
    }
    doc.text(singleSubTitle, 72, 50);

    let curY = 62;

    // Project Metadata Box
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.75);
    doc.roundedRect(40, curY, pageWidth - 80, 52, 4, 4, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`PROJECT: ${activeComparisonProject.name.toUpperCase()}`, 50, curY + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(`CONTRACTOR: ${activeComparisonProject.contractor || 'Not Specified'}`, 50, curY + 26);
    doc.text(`SUPERVISION CONSULTANT: ${activeComparisonProject.consultant || 'Not Specified'}`, 50, curY + 36);
    doc.text(`DIRECTORATE: ${activeComparisonProject.programDirectorate || 'Southern'} | PMO: ${activeComparisonProject.pmo || 'PMO 1'}`, 50, curY + 46);

    const rightMetaX = pageWidth - 260;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text(`TARGET MILESTONE: ${activeMilestone.monthLabel.toUpperCase()} (${activeMilestone.quarterLabel})`, rightMetaX, curY + 14);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`FISCAL YEAR: EFY ${activeMilestone.efyLabel}`, rightMetaX, curY + 26);
    doc.text(`PROJECT LENGTH: ${comparisonTableData.lengthKm.toFixed(2)} Km`, rightMetaX, curY + 36);
    doc.text(`REVISED CONTRACT VALUE: ETB ${formatAccounting(activeComparisonProject.revisedContractAmountEtb || (activeComparisonProject.origAmount * 1_000_000))}`, rightMetaX, curY + 46);

    curY += 60;

    // Section Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(79, 70, 229);
    doc.text(`1. MILESTONE PROGRESS COMPARISON MATRIX — AS REACHED AT ${activeMilestone.monthLabel.toUpperCase()}`, 40, curY);

    curY += 8;

    // Comparison Table
    const tableX = 40;
    const tableW = pageWidth - 80;
    const colWidths = {
      tier: 201.89,
      month: 140,
      quarter: 140,
      efy: 140,
      todate: 140
    };

    // Table Header
    doc.setFillColor(30, 41, 59);
    doc.rect(tableX, curY, tableW, 22, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);

    let hX = tableX;
    doc.text("PROGRESS PLAN / ACTUAL TIER CATEGORY", hX + 8, curY + 14);
    hX += colWidths.tier;
    doc.text(`MONTH: ${activeMilestone.monthLabel.toUpperCase()}`, hX + 8, curY + 14);
    hX += colWidths.month;
    doc.text(`QUARTER: ${activeMilestone.quarterLabel.toUpperCase()}`, hX + 8, curY + 14);
    hX += colWidths.quarter;
    doc.text(`FISCAL YEAR: EFY ${activeMilestone.efyLabel}`, hX + 8, curY + 14);
    hX += colWidths.efy;
    doc.text(`CUMULATIVE TO-DATE AT THIS MONTH`, hX + 8, curY + 14);

    curY += 22;

    const rows = [
      {
        tier: "Contractor Work Program Plan",
        subtier: "Contractor Baseline Schedule",
        bg: [239, 246, 255],
        textColor: [30, 58, 138],
        m: comparisonTableData.contractor.month,
        q: comparisonTableData.contractor.quarter,
        e: comparisonTableData.contractor.efy,
        td: comparisonTableData.contractor.todate,
        isRatio: false
      },
      {
        tier: "ERA Approved Program Plan",
        subtier: "Employer Approved Target",
        bg: [245, 243, 255],
        textColor: [76, 29, 149],
        m: comparisonTableData.era.month,
        q: comparisonTableData.era.quarter,
        e: comparisonTableData.era.efy,
        td: comparisonTableData.era.todate,
        isRatio: false
      },
      {
        tier: "Actual Execution Accomplishment",
        subtier: "Supervision Verified Accomplishment",
        bg: [236, 253, 245],
        textColor: [6, 95, 70],
        m: comparisonTableData.actual.month,
        q: comparisonTableData.actual.quarter,
        e: comparisonTableData.actual.efy,
        td: comparisonTableData.actual.todate,
        isRatio: false
      },
      {
        tier: "% Accomplishment vs Contractor Plan",
        subtier: "% Accomplished / Contractor Plan Target",
        bg: [255, 255, 255],
        textColor: [30, 58, 138],
        m: comparisonTableData.ratioVsContractor.month,
        q: comparisonTableData.ratioVsContractor.quarter,
        e: comparisonTableData.ratioVsContractor.efy,
        td: comparisonTableData.ratioVsContractor.todate,
        isRatio: true
      },
      {
        tier: "% Accomplishment vs ERA Approved Plan",
        subtier: "% Accomplished / ERA Approved Target",
        bg: [248, 250, 252],
        textColor: [76, 29, 149],
        m: comparisonTableData.ratioVsEra.month,
        q: comparisonTableData.ratioVsEra.quarter,
        e: comparisonTableData.ratioVsEra.efy,
        td: comparisonTableData.ratioVsEra.todate,
        isRatio: true
      }
    ];

    rows.forEach((r) => {
      doc.setFillColor(r.bg[0], r.bg[1], r.bg[2]);
      doc.rect(tableX, curY, tableW, 22, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.line(tableX, curY + 22, tableX + tableW, curY + 22);

      let rX = tableX;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(r.textColor[0], r.textColor[1], r.textColor[2]);
      const tierLines = doc.splitTextToSize(r.tier, colWidths.tier - 12);
      doc.text(tierLines[0] || r.tier, rX + 8, curY + 11);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(148, 163, 184);
      const subtierLines = doc.splitTextToSize(r.subtier, colWidths.tier - 12);
      doc.text(subtierLines[0] || r.subtier, rX + 8, curY + 18);

      const renderVal = (val: number, isRatio: boolean, curValX: number) => {
        if (isRatio) {
          const pctStr = `${val.toFixed(2)}%`;
          const statusStr = val >= 100 ? 'Ahead / Met' : val >= 75 ? 'Satisfactory' : 'Critical Lag';
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7);
          if (val >= 100) {
            doc.setTextColor(5, 150, 105);
          } else if (val >= 75) {
            doc.setTextColor(217, 119, 6);
          } else {
            doc.setTextColor(225, 29, 72);
          }
          doc.text(pctStr, curValX + 8, curY + 11);
          doc.setFontSize(5.5);
          doc.text(statusStr, curValX + 8, curY + 18);
        } else {
          const kmStr = `${val.toFixed(2)} Km`;
          const pctStr = `${((val / comparisonTableData.lengthKm) * 100).toFixed(2)}% of length`;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7);
          doc.setTextColor(r.textColor[0], r.textColor[1], r.textColor[2]);
          doc.text(kmStr, curValX + 8, curY + 11);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.5);
          doc.setTextColor(100, 116, 139);
          doc.text(pctStr, curValX + 8, curY + 18);
        }
      };

      rX += colWidths.tier;
      renderVal(r.m, !!r.isRatio, rX);
      rX += colWidths.month;
      renderVal(r.q, !!r.isRatio, rX);
      rX += colWidths.quarter;
      renderVal(r.e, !!r.isRatio, rX);
      rX += colWidths.efy;
      renderVal(r.td, !!r.isRatio, rX);

      curY += 22;
    });

    curY += 12;

    // Narrative Box
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(40, curY, pageWidth - 80, 42, 3, 3, 'DF');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text("EXECUTIVE AUDIT FINDINGS & SPI PERFORMANCE INDEX", 50, curY + 12);

    const spiMonth = comparisonTableData.era.month > 0 ? (comparisonTableData.actual.month / comparisonTableData.era.month).toFixed(2) : '1.00';
    const spiTodate = comparisonTableData.era.todate > 0 ? (comparisonTableData.actual.todate / comparisonTableData.era.todate).toFixed(2) : '1.00';

    const narrative = `During ${activeMilestone.monthLabel}, the actual execution reached ${comparisonTableData.actual.month.toFixed(2)} Km vs the ERA approved plan of ${comparisonTableData.era.month.toFixed(2)} Km (${comparisonTableData.ratioVsEra.month.toFixed(1)}% accomplishment rate vs ERA plan, Monthly SPI: ${spiMonth}). As of this milestone month, cumulative to-date physical accomplishment reached ${comparisonTableData.actual.todate.toFixed(2)} Km (${((comparisonTableData.actual.todate / comparisonTableData.lengthKm) * 100).toFixed(2)}% of total scope) against the planned ${comparisonTableData.era.todate.toFixed(2)} Km (${comparisonTableData.ratioVsEra.todate.toFixed(1)}% cumulative accomplishment rate vs ERA plan, Cumulative SPI: ${spiTodate}).`;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    const wrappedNarrative = doc.splitTextToSize(narrative, pageWidth - 100);
    doc.text(wrappedNarrative, 50, curY + 22);

    // Sign-Off Block at bottom of page
    curY = drawUniversalSignatureBlock(doc, pageHeight - 110, 'l');

    const fileName = `ERA_Progress_Comparison_${activeComparisonProject.name.replace(/[^a-zA-Z0-9]/g, '_')}_${activeMilestone.monthLabel.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
    doc.save(fileName);
  };

  const handleExportProgressComparisonCSV = () => {
    if (!activeMilestone || groupComparisonMatrix.length === 0) return;

    const m = activeMilestone;

    let csv = `ETHIOPIAN ROADS ADMINISTRATION (ERA) - GROUP PORTFOLIO COMPARISON SUMMARY REPORT\n`;
    csv += `Group / Directorate,${selectedGroup || 'Southern'} ${groupType.toUpperCase()}\n`;
    csv += `Target Month,${m.monthLabel}\n`;
    csv += `Corresponding Quarter,${m.quarterLabel}\n`;
    csv += `Fiscal Year,EFY ${m.efyLabel}\n`;
    csv += `Total Projects,${groupComparisonMatrix.length}\n`;
    csv += `Generated Date,${new Date().toLocaleDateString()}\n`;
    csv += `Auditor,${currentUserObj.username} (ERA CMS)\n\n`;

    // 1. Program Directorate Group Performance Summary
    csv += `SECTION 1: PROGRAM DIRECTORATES GROUP AVERAGE PERFORMANCE SUMMARY (SELECTED MONTH, QUARTER & EFY)\n`;
    csv += `Directorate Name,Projects Count,Total Scope (Km),Avg Scope (Km),Avg Month (${m.monthLabel}) ERA Plan (Km),Avg Month (${m.monthLabel}) Actual (Km),Month Fulfillment Rate vs ERA (%),Avg Month Variance (Km),Avg Quarter (${m.quarterLabel}) ERA Plan (Km),Avg Quarter (${m.quarterLabel}) Actual (Km),Quarter Fulfillment Rate vs ERA (%),Avg Quarter Variance (Km),Avg EFY (${m.efyLabel}) ERA Plan (Km),Avg EFY (${m.efyLabel}) Actual (Km),EFY Fulfillment Rate vs ERA (%),Avg EFY Variance (Km),Health Status\n`;

    directorateComparisonSummary.forEach(d => {
      csv += `"${d.name} Directorate",${d.projectCount},${d.totalLengthKm.toFixed(2)},${d.avgLengthKm.toFixed(2)},${d.avgEraMonth.toFixed(2)},${d.avgActMonth.toFixed(2)},${d.monthRatio.toFixed(1)}%,${d.avgMonthVar.toFixed(2)},${d.avgEraQuarter.toFixed(2)},${d.avgActQuarter.toFixed(2)},${d.quarterRatio.toFixed(1)}%,${d.avgQuarterVar.toFixed(2)},${d.avgEraEfy.toFixed(2)},${d.avgActEfy.toFixed(2)},${d.efyRatio.toFixed(1)}%,${d.avgEfyVar.toFixed(2)},"${d.healthStatus}"\n`;
    });
    csv += `\n`;

    // 2. PMO Groupings Performance Summary
    csv += `SECTION 2: PMO GROUPINGS AVERAGE PERFORMANCE SUMMARY (SELECTED MONTH, QUARTER & EFY)\n`;
    csv += `PMO Name,Projects Count,Total Scope (Km),Avg Scope (Km),Avg Month (${m.monthLabel}) ERA Plan (Km),Avg Month (${m.monthLabel}) Actual (Km),Month Fulfillment Rate vs ERA (%),Avg Month Variance (Km),Avg Quarter (${m.quarterLabel}) ERA Plan (Km),Avg Quarter (${m.quarterLabel}) Actual (Km),Quarter Fulfillment Rate vs ERA (%),Avg Quarter Variance (Km),Avg EFY (${m.efyLabel}) ERA Plan (Km),Avg EFY (${m.efyLabel}) Actual (Km),EFY Fulfillment Rate vs ERA (%),Avg EFY Variance (Km),Health Status\n`;

    pmoComparisonSummary.forEach(p => {
      csv += `"${p.name}",${p.projectCount},${p.totalLengthKm.toFixed(2)},${p.avgLengthKm.toFixed(2)},${p.avgEraMonth.toFixed(2)},${p.avgActMonth.toFixed(2)},${p.monthRatio.toFixed(1)}%,${p.avgMonthVar.toFixed(2)},${p.avgEraQuarter.toFixed(2)},${p.avgActQuarter.toFixed(2)},${p.quarterRatio.toFixed(1)}%,${p.avgQuarterVar.toFixed(2)},${p.avgEraEfy.toFixed(2)},${p.avgActEfy.toFixed(2)},${p.efyRatio.toFixed(1)}%,${p.avgEfyVar.toFixed(2)},"${p.healthStatus}"\n`;
    });
    csv += `\n`;

    // 3. Overall Portfolio Aggregate
    if (overallPortfolioAverages) {
      const o = overallPortfolioAverages;
      csv += `SECTION 3: OVERALL PORTFOLIO AVERAGE & TOTAL SUMMARY (SELECTED MONTH, QUARTER & EFY)\n`;
      csv += `Metric Level,Projects Count,Total Scope (Km),Avg Scope (Km),Avg Month ERA Plan (Km),Avg Month Actual (Km),Month Fulfillment Rate vs ERA (%),Avg Quarter ERA Plan (Km),Avg Quarter Actual (Km),Quarter Fulfillment Rate vs ERA (%),Avg EFY ERA Plan (Km),Avg EFY Actual (Km),EFY Fulfillment Rate vs ERA (%)\n`;
      csv += `"PORTFOLIO OVERALL AVERAGE",${o.projectCount},${o.totalLengthKm.toFixed(2)},${o.avgLengthKm.toFixed(2)},${o.avgEraMonth.toFixed(2)},${o.avgActMonth.toFixed(2)},${o.monthRatio.toFixed(1)}%,${o.avgEraQuarter.toFixed(2)},${o.avgActQuarter.toFixed(2)},${o.quarterRatio.toFixed(1)}%,${o.avgEraEfy.toFixed(2)},${o.avgActEfy.toFixed(2)},${o.efyRatio.toFixed(1)}%\n\n`;
    }

    // 4. Detailed Individual Projects Matrix
    csv += `SECTION 4: INDIVIDUAL PROJECT PROGRESS COMPARISONS (ALL ${groupComparisonMatrix.length} PROJECTS)\n`;
    csv += `Project ID,Project Title,Directorate,PMO,Contractor,Supervision Consultant,Project Length (Km),Month (${m.monthLabel}) Ctr Plan (Km),Month (${m.monthLabel}) ERA Plan (Km),Month (${m.monthLabel}) Actual (Km),Month Execution Rate vs ERA (%),Month Variance vs ERA (Km),Quarter (${m.quarterLabel}) Ctr Plan (Km),Quarter (${m.quarterLabel}) ERA Plan (Km),Quarter (${m.quarterLabel}) Actual (Km),Quarter Execution Rate vs ERA (%),Quarter Variance vs ERA (Km),EFY (${m.efyLabel}) Ctr Plan (Km),EFY (${m.efyLabel}) ERA Plan (Km),EFY (${m.efyLabel}) Actual (Km),EFY Execution Rate vs ERA (%),EFY Variance vs ERA (Km),Cumulative Ctr Plan (Km),Cumulative ERA Plan (Km),Cumulative Actual (Km),Cumulative Execution Rate vs ERA Target (%),Cumulative Slippage vs ERA (Km),Status\n`;

    groupComparisonMatrix.forEach(row => {
      const exactCons = getExactConsultantName(row.project);
      csv += `"${row.project.id}","${row.project.name.replace(/"/g, '""')}","${(row.project.programDirectorate || 'Southern').replace(/"/g, '""')}","${(row.project.pmo || 'PMO 1').replace(/"/g, '""')}","${(row.project.contractor || 'Not Specified').replace(/"/g, '""')}","${exactCons.replace(/"/g, '""')}",${row.lengthKm},${row.contractor.month.toFixed(2)},${row.era.month.toFixed(2)},${row.actual.month.toFixed(2)},${row.monthRatio.toFixed(1)}%,${row.monthVariance.toFixed(2)},${row.contractor.quarter.toFixed(2)},${row.era.quarter.toFixed(2)},${row.actual.quarter.toFixed(2)},${row.quarterRatio.toFixed(1)}%,${row.quarterVariance.toFixed(2)},${row.contractor.efy.toFixed(2)},${row.era.efy.toFixed(2)},${row.actual.efy.toFixed(2)},${row.efyRatio.toFixed(1)}%,${row.efyVariance.toFixed(2)},${row.contractor.todate.toFixed(2)},${row.era.todate.toFixed(2)},${row.actual.todate.toFixed(2)},${row.todateRatio.toFixed(1)}%,${row.todateVariance.toFixed(2)},"${row.healthStatus}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `ERA_Group_Portfolio_Comparison_${(selectedGroup || 'Southern').replace(/[^a-zA-Z0-9]/g, '_')}_${m.monthLabel.replace(/[^a-zA-Z0-9]/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!canAccessGroupReport) {
    return null;
  }

  return (
    <motion.div 
      initial={{ opacity: 0, y: -15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.25 }}
      className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-2.5 sm:p-3 rounded-xl shadow-md space-y-2 sm:space-y-2.5 overflow-hidden"
    >
      {/* Top Title Bar */}
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-1.5">
        <div className="space-y-0.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-indigo-500" /> Executive Group Report Workspace
          </h3>
          <p className="text-2xs text-slate-400 dark:text-slate-500 font-medium">
            Generate detailed status dossiers, physical progress benchmarks, and budget statements.
          </p>
        </div>
        <button 
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 transition cursor-pointer"
          title="Close Workspace"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Report Mode Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-slate-100 dark:border-slate-700/60 pb-1.5 pt-0.5">
        <button
          onClick={() => setReportMode('performance')}
          id="btn-report-perf"
          className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
            reportMode === 'performance'
              ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-300 shadow-2xs font-extrabold'
              : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" /> Executive Performance Summary
        </button>
        {isAuditAndGradingAuthorized && (
          <button
            onClick={() => setReportMode('audit')}
            id="btn-report-audit"
            className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              reportMode === 'audit'
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-300 shadow-2xs font-extrabold'
                : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Compliance & Performance Audit
          </button>
        )}
        <button
          onClick={() => setReportMode('payments')}
          id="btn-report-payments"
          className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
            reportMode === 'payments'
              ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-300 shadow-2xs font-extrabold'
              : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <DollarSign className="w-3.5 h-3.5 text-emerald-500" /> Matured Payment Status & Amount
        </button>
        <button
          onClick={() => setReportMode('bonds')}
          id="btn-report-bonds"
          className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
            reportMode === 'bonds'
              ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-300 shadow-2xs font-extrabold'
              : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-blue-500" /> Bond Guarantee Status
        </button>
        {canAccessFirmsReport && (
          <button
            onClick={() => setReportMode('firms')}
            id="btn-report-firms"
            className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              reportMode === 'firms'
                ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300 shadow-2xs font-extrabold'
                : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 text-amber-500" /> Firms
          </button>
        )}
        {canAccessProgressAndWorkloadReports && (
          <button
            onClick={() => setReportMode('supervisionStaff')}
            id="btn-report-supervision-staff"
            className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              reportMode === 'supervisionStaff'
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-300 shadow-2xs font-extrabold'
                : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-purple-500" /> Supervision Personnel Workload & Staff Status
          </button>
        )}
        {canAccessProgressAndWorkloadReports && (
          <button
            onClick={() => setReportMode('progressComparison')}
            id="btn-report-progress-comparison"
            className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              reportMode === 'progressComparison'
                ? 'bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-300 shadow-2xs font-extrabold'
                : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-blue-500" /> Progress Plan & Accomplishment Comparison
          </button>
        )}
        <button
          onClick={() => setReportMode('monthlyEvaluations')}
          id="btn-report-monthly-evaluations"
          className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
            reportMode === 'monthlyEvaluations'
              ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300 shadow-2xs font-extrabold'
              : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5 text-amber-500" /> Incomplete Monthly Evaluations
        </button>
        <button
          onClick={() => setReportMode('issues')}
          id="btn-report-issues"
          className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
            reportMode === 'issues'
              ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300 shadow-2xs font-extrabold'
              : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <AlertCircle className="w-3.5 h-3.5 text-rose-500" /> Issue Log Summary
        </button>
        <button
          onClick={() => setReportMode('equipment')}
          id="btn-report-equipment-summary"
          className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
            reportMode === 'equipment'
              ? 'bg-sky-50 border-sky-200 text-sky-800 dark:bg-sky-950/40 dark:border-sky-800 dark:text-sky-300 shadow-2xs font-extrabold'
              : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Truck className="w-3.5 h-3.5 text-sky-500" /> Equipment Summary (No.)
        </button>
      </div>

      {reportMode === 'firms' && canAccessFirmsReport ? (
        <FirmsManagementView
          projects={projects}
          currentUserObj={currentUserObj}
          onUpdateProject={onUpdateProject}
          onSelectProject={onSelectProject}
          onClose={onClose}
          themeSettings={themeSettings}
          onUpdateThemeSettings={onUpdateThemeSettings}
        />
      ) : reportMode === 'equipment' ? (
        <GroupEquipmentSummaryReport
          projects={projects}
          currentUserObj={currentUserObj}
        />
      ) : reportMode === 'issues' ? (
        <div className="w-full space-y-2.5">
          {/* Compact Group Scope Controls */}
          <div className="p-2.5 bg-slate-50/90 dark:bg-slate-900/50 rounded-xl border border-slate-200/80 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-2 items-end">
            <div className="lg:col-span-6 space-y-1">
              <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
                1. GROUPING DIMENSION
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setGroupType('directorate');
                    setSelectedGroup('All');
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                    groupType === 'directorate'
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-900/50 dark:text-indigo-400 font-extrabold'
                      : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Building className="w-3 h-3" /> Directorate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupType('pmo');
                    setSelectedGroup('All');
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                    groupType === 'pmo'
                      ? 'bg-purple-50 border-purple-200 text-purple-700 dark:bg-purple-950/40 dark:border-purple-900/50 dark:text-purple-400 font-extrabold'
                      : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Layers className="w-3 h-3" /> PMO Group
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupType('contractor');
                    setSelectedGroup('All');
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                    groupType === 'contractor'
                      ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-900/50 dark:text-amber-400 font-extrabold'
                      : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Briefcase className="w-3 h-3" /> Contractor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupType('consultant');
                    setSelectedGroup('All');
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                    groupType === 'consultant'
                      ? 'bg-teal-50 border-teal-200 text-teal-700 dark:bg-teal-950/40 dark:border-teal-900/50 dark:text-teal-400 font-extrabold'
                      : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                  }`}
                >
                  <UserCheck className="w-3 h-3" /> Consultant
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-1">
              <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
                2. SELECT TARGET VALUE
              </label>
              <select
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold outline-none text-slate-700 dark:text-zinc-200 focus:border-indigo-500 transition cursor-pointer"
              >
                <option value="All">All Groups (Portfolio-Wide)</option>
                {groupType === 'directorate' && programDirectorates.map((pd, idx) => (
                  <option key={`iss_pd_${pd}_${idx}`} value={pd}>Directorate: {pd}</option>
                ))}
                {groupType === 'pmo' && pmos.map((p, idx) => (
                  <option key={`iss_pmo_${p}_${idx}`} value={p}>PMO Group: {p}</option>
                ))}
                {groupType === 'contractor' && contractors.map((c, idx) => (
                  <option key={`iss_ctr_${c}_${idx}`} value={c}>Contractor: {c}</option>
                ))}
                {groupType === 'consultant' && consultants.map((c, idx) => (
                  <option key={`iss_cns_${c}_${idx}`} value={c}>Consultant: {c}</option>
                ))}
              </select>
            </div>
          </div>

          <GroupIssueLogSummaryView
            projects={rawGroupProjects}
            currentUserObj={currentUserObj}
            groupType={groupType}
            selectedGroup={selectedGroup}
            onSelectProject={onSelectProject}
            drawUniversalSignatureBlock={drawUniversalSignatureBlock}
          />
        </div>
      ) : reportMode === 'monthlyEvaluations' ? (
        <div className="w-full space-y-2.5">
          {/* Compact Group Scope Controls */}
          <div className="p-2.5 bg-slate-50/90 dark:bg-slate-900/50 rounded-xl border border-slate-200/80 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-2 items-end">
            <div className="lg:col-span-6 space-y-1">
              <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
                1. GROUPING DIMENSION
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setGroupType('directorate');
                    setSelectedGroup('All');
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                    groupType === 'directorate'
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-900/50 dark:text-indigo-400 font-extrabold'
                      : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Building className="w-3 h-3" /> Directorate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupType('pmo');
                    setSelectedGroup('All');
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                    groupType === 'pmo'
                      ? 'bg-purple-50 border-purple-200 text-purple-700 dark:bg-purple-950/40 dark:border-purple-900/50 dark:text-purple-400 font-extrabold'
                      : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Layers className="w-3 h-3" /> PMO Group
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupType('contractor');
                    setSelectedGroup('All');
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                    groupType === 'contractor'
                      ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-900/50 dark:text-amber-400 font-extrabold'
                      : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Briefcase className="w-3 h-3" /> Contractor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupType('consultant');
                    setSelectedGroup('All');
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                    groupType === 'consultant'
                      ? 'bg-teal-50 border-teal-200 text-teal-700 dark:bg-teal-950/40 dark:border-teal-900/50 dark:text-teal-400 font-extrabold'
                      : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                  }`}
                >
                  <UserCheck className="w-3 h-3" /> Consultant
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-1">
              <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
                2. SELECT TARGET VALUE
              </label>
              <select
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold outline-none text-slate-700 dark:text-zinc-200 focus:border-amber-500 transition cursor-pointer"
              >
                <option value="All">All Groups (Portfolio-Wide)</option>
                {groupType === 'directorate' && programDirectorates.map((pd, idx) => (
                  <option key={`me_pd_${pd}_${idx}`} value={pd}>Directorate: {pd}</option>
                ))}
                {groupType === 'pmo' && pmos.map((p, idx) => (
                  <option key={`me_pmo_${p}_${idx}`} value={p}>PMO Group: {p}</option>
                ))}
                {groupType === 'contractor' && contractors.map((c, idx) => (
                  <option key={`me_ctr_${c}_${idx}`} value={c}>Contractor: {c}</option>
                ))}
                {groupType === 'consultant' && consultants.map((c, idx) => (
                  <option key={`me_cns_${c}_${idx}`} value={c}>Consultant: {c}</option>
                ))}
              </select>
            </div>
          </div>

          <IncompleteMonthlyEvaluationsView
            projects={rawGroupProjects}
            currentUserObj={currentUserObj}
            groupType={groupType}
            selectedGroup={selectedGroup}
            onSelectProject={onSelectProject}
            drawUniversalSignatureBlock={drawUniversalSignatureBlock}
          />
        </div>
      ) : (
        /* Grid Layout Container (Full width for progressComparison landscape view, 12-column grid for others) */
        <div className={reportMode === 'progressComparison' ? "w-full space-y-2.5" : "grid grid-cols-1 lg:grid-cols-12 gap-2.5"}>
        
        {/* Left Control Panel Column (Only displayed for non-progressComparison reports) */}
        {reportMode !== 'progressComparison' && (
          <div className="lg:col-span-4 space-y-2 border-r border-slate-100 dark:border-slate-700/50 pr-0 lg:pr-2.5">
          
          {/* Dimension Selector */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
              1. GROUPING DIMENSION
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => {
                  setGroupType('directorate');
                  setSelectedGroup('All');
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                  groupType === 'directorate'
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-900/50 dark:text-indigo-400'
                    : 'bg-slate-50/50 border-slate-200 text-slate-600 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-400'
                }`}
              >
                <Building className="w-3.5 h-3.5" />
                Directorate
              </button>
              <button
                onClick={() => {
                  setGroupType('pmo');
                  setSelectedGroup('All');
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                  groupType === 'pmo'
                    ? 'bg-purple-50 border-purple-200 text-purple-700 dark:bg-purple-950/40 dark:border-purple-900/50 dark:text-purple-400'
                    : 'bg-slate-50/50 border-slate-200 text-slate-600 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-400'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                PMO Group
              </button>
              <button
                onClick={() => {
                  setGroupType('contractor');
                  setSelectedGroup('All');
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                  groupType === 'contractor'
                    ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-900/50 dark:text-amber-400'
                    : 'bg-slate-50/50 border-slate-200 text-slate-600 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-400'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" />
                Contractor
              </button>
              <button
                onClick={() => {
                  setGroupType('consultant');
                  setSelectedGroup('All');
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                  groupType === 'consultant'
                    ? 'bg-teal-50 border-teal-200 text-teal-700 dark:bg-teal-950/40 dark:border-teal-900/50 dark:text-teal-400'
                    : 'bg-slate-50/50 border-slate-200 text-slate-600 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-400'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                Consultant
              </button>
            </div>
          </div>

          {/* Group Value Filter Selector */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
              2. SELECT TARGET VALUE
            </label>
            <select
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold outline-none text-slate-700 dark:text-zinc-200 focus:border-indigo-500 transition cursor-pointer"
            >
              <option value="All">🌐 All Groups (Aggregated View)</option>
              {groupType === 'directorate' && programDirectorates.map((pd, idx) => (
                <option key={`pd_${pd}_${idx}`} value={pd}>🏢 Directorate: {pd}</option>
              ))}
              {groupType === 'pmo' && pmos.map((p, idx) => (
                <option key={`pmo_${p}_${idx}`} value={p}>📦 PMO Group: {p}</option>
              ))}
              {groupType === 'contractor' && contractors.map((c, idx) => (
                <option key={`ctr_${c}_${idx}`} value={c}>🏗️ Contractor: {c}</option>
              ))}
              {groupType === 'consultant' && consultants.map((c, idx) => (
                <option key={`cns_${c}_${idx}`} value={c}>🎓 Consultant: {c}</option>
              ))}
            </select>
          </div>

          {/* Matured Payments Option Filter */}
          <div className="space-y-1.5 p-2.5 bg-slate-50 dark:bg-slate-900/30 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-xs font-bold text-slate-750 dark:text-zinc-200 block">
                  Only Overdue Matured Claims
                </label>
                <span className="text-[10px] text-slate-400 dark:text-slate-500 block leading-tight">
                  Filter group report for FIDIC Cl. 14.7 payment breaches (&gt; 56 days).
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input 
                  type="checkbox" 
                  className="sr-only peer" 
                  checked={maturedFilterOnly}
                  onChange={(e) => setMaturedFilterOnly(e.target.checked)}
                />
                <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-slate-600 peer-checked:bg-indigo-600"></div>
              </label>
            </div>
          </div>

          {/* Sorting Controller */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
              3. SORTING CRITERIA
            </label>
            <div className="flex gap-1.5">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold outline-none text-slate-700 dark:text-zinc-200 focus:border-indigo-500 transition cursor-pointer"
              >
                <option value="name">🔤 Project Name</option>
                <option value="progress">📊 Physical Progress</option>
                <option value="value">💰 Contract Value</option>
              </select>
              <button
                onClick={() => setSortOrder(o => o === 'asc' ? 'desc' : 'asc')}
                className="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-black text-indigo-600 dark:text-indigo-400 transition cursor-pointer"
                title="Toggle Order"
              >
                {sortOrder === 'asc' ? '▲' : '▼'}
              </button>
            </div>
          </div>

          {/* Action Export Buttons */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-700/50 space-y-1.5">
            <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block mb-0.5">
              4. GENERATE DOCUMENTS
            </label>
            {reportMode === 'performance' ? (
              <>
                <button
                  onClick={handleExportPDF}
                  id="btn-export-perf-pdf"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white py-2 rounded-lg text-xs font-extrabold shadow-2xs transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export Executive PDF
                </button>
                <button
                  onClick={handleExportCSV}
                  id="btn-export-perf-csv"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-650 disabled:opacity-50 text-slate-700 dark:text-slate-200 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer border border-slate-200 dark:border-slate-600"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Export CSV Sheet
                </button>
              </>
            ) : reportMode === 'audit' ? (
              <>
                {isAuthorizedAuditAdmin && (
                  <button
                    onClick={() => setIsAuditPdfModalOpen(true)}
                    id="btn-export-audit-pdf"
                    disabled={processedProjects.length === 0}
                    className="w-full flex items-center justify-center gap-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white py-2 rounded-lg text-xs font-extrabold shadow-2xs transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Export Audit PDF
                  </button>
                )}
                <button
                  onClick={handleExportAuditCSV}
                  id="btn-export-audit-csv"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-650 disabled:opacity-50 text-slate-700 dark:text-slate-200 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer border border-slate-200 dark:border-slate-600"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-red-600 dark:text-rose-450" /> Export Audit CSV Sheet
                </button>
              </>
            ) : reportMode === 'payments' ? (
              <>
                <button
                  onClick={handleExportPaymentsPDF}
                  id="btn-export-payments-pdf"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-2 rounded-lg text-xs font-extrabold shadow-2xs transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export Payments PDF
                </button>
                <button
                  onClick={handleExportPaymentsCSV}
                  id="btn-export-payments-csv"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-650 disabled:opacity-50 text-slate-700 dark:text-slate-200 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer border border-slate-200 dark:border-slate-600"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Export Payments CSV
                </button>
              </>
            ) : reportMode === 'bonds' ? (
              <>
                <button
                  onClick={() => {
                    setInstitutesModalTab('guaranties');
                    setIsInstitutesModalOpen(true);
                  }}
                  id="btn-open-financial-institutes-modal"
                  className="w-full flex items-center justify-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-white py-2 rounded-lg text-xs font-extrabold shadow-2xs transition cursor-pointer"
                  title="Register Banks, Insurances, and Guarantee Policy Categories (CAR, Advance, Retention...)"
                >
                  <Landmark className="w-3.5 h-3.5" /> Register Banks & Policies
                </button>
                <button
                  onClick={handleExportBondsPDF}
                  id="btn-export-bonds-pdf"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-2 rounded-lg text-xs font-extrabold shadow-2xs transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export Bonds PDF
                </button>
                <button
                  onClick={handleExportBondsCSV}
                  id="btn-export-bonds-csv"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-650 disabled:opacity-50 text-slate-700 dark:text-slate-200 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer border border-slate-200 dark:border-slate-600"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> Export Bonds CSV
                </button>
              </>
            ) : reportMode === 'progressComparison' ? (
              <>
                <button
                  onClick={handleExportProgressComparisonPDF}
                  id="btn-export-comparison-pdf"
                  disabled={groupComparisonMatrix.length === 0 || !activeMilestone}
                  className="w-full flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white py-2 rounded-lg text-xs font-extrabold shadow-2xs transition cursor-pointer"
                  title="Export Group Portfolio Comparison Summary PDF for all multiple projects"
                >
                  <Printer className="w-3.5 h-3.5" /> Export Portfolio PDF
                </button>
                <button
                  onClick={handleExportDirectoratePmoSummaryPDF}
                  id="btn-export-directorate-pmo-summary-sidebar"
                  disabled={!activeMilestone}
                  className="w-full flex items-center justify-center gap-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-1.5 rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
                  title="Export aggregated Directorate & PMO Group Performance Summary PDF"
                >
                  <Building2 className="w-3.5 h-3.5" /> Export Directorate & PMO PDF
                </button>
                <button
                  onClick={handleExportProgressComparisonCSV}
                  id="btn-export-comparison-csv"
                  disabled={groupComparisonMatrix.length === 0 || !activeMilestone}
                  className="w-full flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-650 disabled:opacity-50 text-slate-700 dark:text-slate-200 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer border border-slate-200 dark:border-slate-600"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Export Comparison CSV
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={handlePrintWorkloadReport}
                  id="btn-print-workload-report"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white py-2 rounded-lg text-xs font-extrabold shadow-2xs transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Workload Report
                </button>
                <button
                  onClick={() => setIsPrintWorkloadModalOpen(true)}
                  id="btn-preview-workload-table"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 dark:hover:bg-purple-900/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 disabled:opacity-50 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview Workload Ledger
                </button>
                <button
                  onClick={handleExportSupervisionStaffPDF}
                  id="btn-export-supervision-staff-pdf"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-2 rounded-lg text-xs font-extrabold shadow-2xs transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export Staff PDF
                </button>
                <button
                  onClick={handleExportSupervisionStaffCSV}
                  id="btn-export-supervision-staff-csv"
                  disabled={processedProjects.length === 0}
                  className="w-full flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-650 disabled:opacity-50 text-slate-700 dark:text-slate-200 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer border border-slate-200 dark:border-slate-600"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" /> Export Staff Roster CSV
                </button>
              </>
            )}
          </div>
        </div>
        )}

        {/* Main Display Area (Full width in progressComparison, lg:col-span-8 in others) */}
        <div className={reportMode === 'progressComparison' ? "w-full space-y-2.5 sm:space-y-3" : "lg:col-span-8 space-y-2.5 sm:space-y-3"}>

          {/* Supervision Consultant Performance Evaluation Cohort Switcher: Sole vs JV Separately */}
          {(reportMode === 'audit' && isAuthorizedAuditAdmin && (groupType === 'consultant' || auditPerspective === 'consultant')) && (
            <div className="p-2.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-900/60 space-y-1.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shadow-xs shrink-0">
                    <Scale className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-zinc-100">
                        Consultant Evaluation Framework
                      </h4>
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                        Separate Cohort Evaluation
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Evaluate Sole Consultants and Joint Venture (JV) Consortia separately under their respective contractual frameworks.
                    </p>
                  </div>
                </div>

                {/* Cohort Toggle Buttons */}
                <div className="flex items-center gap-1 p-0.5 bg-white dark:bg-slate-900 rounded-lg border border-indigo-200/80 dark:border-indigo-800 shadow-2xs self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => setConsultantCohortFilter('all')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                      consultantCohortFilter === 'all'
                        ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900 shadow-xs font-black'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Users className="w-3 h-3" />
                    <span>All ({consultantCohortStats.total})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConsultantCohortFilter('sole')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                      consultantCohortFilter === 'sole'
                        ? 'bg-blue-600 text-white shadow-xs font-black'
                        : 'text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                    }`}
                  >
                    <span>🏢 Sole ({consultantCohortStats.soleCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConsultantCohortFilter('jv')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                      consultantCohortFilter === 'jv'
                        ? 'bg-purple-600 text-white shadow-xs font-black'
                        : 'text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/50'
                    }`}
                  >
                    <span>🤝 JV ({consultantCohortStats.jvCount})</span>
                  </button>
                </div>
              </div>

              {/* Informational Context Banner */}
              {consultantCohortFilter === 'sole' ? (
                <div className="p-2 rounded-lg bg-blue-50/80 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900/60 text-2xs text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                  <span className="text-xs">🏢</span>
                  <div>
                    <strong>Sole Consultant Performance Active:</strong> Evaluating single independent consulting firms under direct 100% contractual accountability.
                  </div>
                </div>
              ) : consultantCohortFilter === 'jv' ? (
                <div className="p-2 rounded-lg bg-purple-50/80 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-900/60 text-2xs text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                  <span className="text-xs">🤝</span>
                  <div>
                    <strong>Joint Venture (JV) Performance Active:</strong> Evaluating multi-firm consortia with Lead and Associate Partner weighting.
                  </div>
                </div>
              ) : null}
            </div>
          )}
          
          {/* KPI Dashboard */}
          <div className={`grid grid-cols-1 gap-2 sm:gap-2.5 ${
            reportMode === 'payments' ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
          }`}>
            {reportMode === 'performance' ? (
              <>
                {/* KPI Block 1 */}
                <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                  <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                    ACTIVE CONTRACTS
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-base font-black text-slate-800 dark:text-zinc-100">
                      {stats.count}
                    </span>
                    <span className="text-2xs text-slate-400 font-bold">contracts</span>
                  </div>
                  <div className="text-[9px] text-slate-400 flex items-center gap-1">
                    <CheckCircle2 className="w-2.5 h-2.5 text-emerald-500" /> {stats.completedCount} completed (&gt;=95%)
                  </div>
                </div>

                {/* KPI Block 2 */}
                <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                  <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                    AVG PHYSICAL PROGRESS
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-base font-black text-teal-600 dark:text-teal-400">
                      {stats.avgProgress.toFixed(2)}%
                    </span>
                    <span className="text-2xs text-slate-400 font-bold">completed</span>
                  </div>
                  <div className="text-[9px] text-slate-400">
                    Across all matching group contracts
                  </div>
                </div>

                {/* KPI Block 3 */}
                <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                  <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                    TOTAL GROUP COMMITMENT
                  </span>
                  <div className="flex items-baseline gap-1 truncate">
                    <span className="text-xs font-black text-slate-800 dark:text-zinc-100 truncate">
                      ETB {stats.totalValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </span>
                  </div>
                  <div className="text-[9px] text-red-500 dark:text-rose-400 font-bold flex items-center gap-1">
                    <AlertTriangle className="w-2.5 h-2.5" /> {stats.warningCount} guarantee alert triggers
                  </div>
                </div>
              </>
            ) : reportMode === 'audit' ? (
              groupType === 'consultant' || auditPerspective === 'consultant' ? (
                <>
                  {/* Consultant Audit KPI Block 1: Average Score & Official Grade */}
                  <div className="bg-indigo-50/30 dark:bg-indigo-950/10 p-2.5 rounded-xl border border-indigo-150 dark:border-indigo-900/30 space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-extrabold text-indigo-600 dark:text-indigo-400 block uppercase tracking-wider">
                        {consultantCohortFilter === 'sole' 
                          ? 'SOLE CONSULTANT PERFORMANCE AUDIT' 
                          : consultantCohortFilter === 'jv' 
                            ? 'JOINT VENTURE (JV) PERFORMANCE AUDIT' 
                            : 'CONSULTANT PERFORMANCE AUDIT'}
                      </span>
                      <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded-full ${consultantAuditStats.groupGradeThreshold.badgeStyle}`}>
                        Grade {consultantAuditStats.groupGradeThreshold.grade.replace('Grade ', '')} — {consultantAuditStats.groupGradeThreshold.label}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-base font-black text-indigo-700 dark:text-indigo-300">
                        {consultantAuditStats.avgScore.toFixed(1)}%
                      </span>
                      <span className="text-2xs text-slate-400 font-bold">
                        {consultantCohortFilter === 'sole' 
                          ? 'sole firms composite' 
                          : consultantCohortFilter === 'jv' 
                            ? 'JV consortia composite' 
                            : 'composite score'}
                      </span>
                    </div>
                    <div className="text-[8.5px] text-slate-500 dark:text-slate-400 font-mono">
                      {(() => {
                        const nc = normalizeConsultantScoringWeights(consultantWeights);
                        return `[ Weighted: SLA ${nc.sla}% • Staff ${nc.staff}% • IPC ${nc.ipc}% • Claims ${nc.claims}% • QA ${nc.quality}% • Cost ${nc.costOverrun}% • Time ${nc.timeOverrun}% • Elapsed ${nc.elapsedTime}% • FIDIC ${nc.fidicCompliance}% ]`;
                      })()}
                    </div>
                  </div>

                  {/* Consultant Audit KPI Block 2: Submittal SLA & RFI Turnaround */}
                  <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                    <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                      SUBMITTAL SLA & TURNAROUND
                    </span>
                    <div className="flex items-baseline gap-1.5">
                      <span className={`text-base font-black ${
                        consultantAuditStats.avgSlaRate >= 80 ? 'text-emerald-600 dark:text-emerald-400' :
                        consultantAuditStats.avgSlaRate >= 60 ? 'text-amber-500' : 'text-red-500'
                      }`}>
                        {consultantAuditStats.avgSlaRate.toFixed(1)}%
                      </span>
                      <span className="text-2xs text-slate-400 font-bold">on-time ({consultantAuditStats.avgTurnaroundDays}d avg)</span>
                    </div>
                    <div className="text-[9px] text-slate-450 dark:text-slate-400">
                      Target 14 days • {consultantAuditStats.totalPendingRfis} pending RFIs across group
                    </div>
                  </div>

                  {/* Consultant Audit KPI Block 3: Key Personnel Mobilization */}
                  <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                    <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                      KEY STAFF MOBILIZATION
                    </span>
                    <div className="flex items-baseline gap-1.5">
                      <span className={`text-base font-black ${
                        consultantAuditStats.mobilizationRatePct >= 85 ? 'text-emerald-600 dark:text-emerald-400' :
                        consultantAuditStats.mobilizationRatePct >= 70 ? 'text-amber-500' : 'text-red-500'
                      }`}>
                        {consultantAuditStats.mobilizationRatePct}%
                      </span>
                      <span className="text-2xs text-slate-400 font-bold">deployed</span>
                    </div>
                    <div className="text-[9px] text-slate-450 dark:text-slate-400 flex items-center gap-1">
                      <Users className="w-2.5 h-2.5 text-indigo-500" /> {consultantAuditStats.activeKeyStaff} of {consultantAuditStats.totalKeyStaff} key experts active in field
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Audit KPI Block 1 */}
                  <div className="bg-rose-50/30 dark:bg-rose-950/5 p-2.5 rounded-xl border border-rose-150 dark:border-rose-900/30 space-y-0.5">
                    <span className="text-[9px] font-extrabold text-rose-500 dark:text-rose-400 block uppercase tracking-wider">
                      AVG COMPLIANCE SCORE
                    </span>
                    <div className="flex items-baseline gap-1.5">
                      <span className={`text-base font-black ${
                        auditStats.avgScore >= 80 ? 'text-emerald-600 dark:text-emerald-400' :
                        auditStats.avgScore >= 65 ? 'text-amber-500' : 'text-red-500 dark:text-rose-400'
                      }`}>
                        {auditStats.avgScore.toFixed(2)}%
                      </span>
                      <span className="text-2xs text-slate-400 font-bold">rating</span>
                    </div>
                    <div className="text-[9px] text-slate-450 dark:text-slate-400">
                      {auditStats.compliantCount} / {processedProjects.length} projects compliant (&gt;=70%)
                    </div>
                  </div>

                  {/* Audit KPI Block 2 */}
                  <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                    <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                      SCHEDULE SLIPPAGE RATE
                    </span>
                    <div className="flex items-baseline gap-1.5">
                      <span className={`text-base font-black ${auditStats.behindSchedulePct > 35 ? 'text-red-500' : 'text-slate-800 dark:text-zinc-100'}`}>
                        {auditStats.behindSchedulePct.toFixed(2)}%
                      </span>
                      <span className="text-2xs text-slate-400 font-bold">slipping</span>
                    </div>
                    <div className="text-[9px] text-slate-450 dark:text-slate-400">
                      {auditStats.behindScheduleCount} of {processedProjects.length} behind schedule
                    </div>
                  </div>

                  {/* Audit KPI Block 3 */}
                  <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                    <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                      COMPLIANCE BREACH TRIGGERS
                    </span>
                    <div className="flex items-baseline gap-1.5">
                      <span className={`text-base font-black ${auditStats.totalExpiredBonds > 0 ? 'text-red-500' : 'text-emerald-600'}`}>
                        {auditStats.totalExpiredBonds + auditStats.totalCriticalRisks}
                      </span>
                      <span className="text-2xs text-slate-400 font-bold">alerts</span>
                    </div>
                    <div className="text-[9px] text-red-500 dark:text-rose-450 font-bold flex items-center gap-1">
                      <AlertTriangle className="w-2.5 h-2.5" /> {auditStats.totalExpiredBonds} expired guarantees, {auditStats.totalCriticalRisks} high risks
                    </div>
                  </div>
                </>
              )
            ) : reportMode === 'payments' ? (
              <>
                {/* Payments KPI Block 1 */}
                <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                  <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                    TOTAL CERTIFIED CLAIMS
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <div className="text-2xs font-black text-slate-800 dark:text-zinc-100 flex items-center justify-between">
                      <span>ETB:</span>
                      <span className="font-mono">{formatAccounting(paymentStats.totalCertifiedEtb, '')}</span>
                    </div>
                    {paymentStats.totalCertifiedUsd > 0 && (
                      <div className="text-2xs font-black text-slate-800 dark:text-zinc-100 flex items-center justify-between">
                        <span>USD:</span>
                        <span className="font-mono">${formatAccounting(paymentStats.totalCertifiedUsd, '')}</span>
                      </div>
                    )}
                    <div className="text-[9px] text-slate-450 dark:text-slate-400 font-bold border-t border-slate-200/50 dark:border-slate-700/50 pt-0.5 mt-0.5">
                      Eqv: ETB {paymentStats.combinedCertifiedEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })} • {paymentStats.totalIpcCount} IPCs
                    </div>
                  </div>
                </div>

                {/* Payments KPI Block 2: Contractor Outstanding */}
                <div className="bg-amber-50/40 dark:bg-amber-950/10 p-2.5 rounded-xl border border-amber-200/60 dark:border-amber-900/30 space-y-0.5">
                  <span className="text-[9px] font-extrabold text-amber-600 dark:text-amber-500 block uppercase tracking-wider">
                    CONTRACTOR UNPAID CLAIMS
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <div className="text-2xs font-black text-amber-700 dark:text-amber-400 flex items-center justify-between">
                      <span>ETB:</span>
                      <span className="font-mono">{formatAccounting(paymentStats.totalUnpaidEtb, '')}</span>
                    </div>
                    {paymentStats.totalUnpaidUsd > 0 && (
                      <div className="text-2xs font-black text-amber-700 dark:text-amber-400 flex items-center justify-between">
                        <span>USD:</span>
                        <span className="font-mono">${formatAccounting(paymentStats.totalUnpaidUsd, '')}</span>
                      </div>
                    )}
                    <div className="text-[9px] text-amber-800/80 dark:text-amber-300 font-bold border-t border-amber-200/50 dark:border-amber-800/50 pt-0.5 mt-0.5">
                      Eqv: ETB {paymentStats.combinedUnpaidEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })} • {paymentStats.unpaidIpcCount} Pending IPCs
                    </div>
                  </div>
                </div>

                {/* Payments KPI Block 3: Supervision Consultant Unpaid Invoices */}
                <div className={`p-2.5 rounded-xl border space-y-0.5 ${
                  paymentStats.totalConsultantUnpaidCount > 0
                    ? 'bg-purple-50/50 dark:bg-purple-950/20 border-purple-200 dark:border-purple-900/40'
                    : 'bg-slate-50/60 dark:bg-slate-900/20 border-slate-150 dark:border-slate-700/40'
                }`}>
                  <span className={`text-[9px] font-extrabold block uppercase tracking-wider ${
                    paymentStats.totalConsultantUnpaidCount > 0 ? 'text-purple-700 dark:text-purple-400' : 'text-slate-400 dark:text-slate-500'
                  }`}>
                    CONSULTANT UNPAID INVOICES
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <div className={`text-2xs font-black flex items-center justify-between ${paymentStats.totalConsultantUnpaidCount > 0 ? 'text-purple-800 dark:text-purple-300' : 'text-slate-700 dark:text-zinc-300'}`}>
                      <span>ETB:</span>
                      <span className="font-mono">{formatAccounting(paymentStats.totalConsultantUnpaidNetEtb, '')}</span>
                    </div>
                    {paymentStats.totalConsultantUnpaidUsd > 0 && (
                      <div className={`text-2xs font-black flex items-center justify-between ${paymentStats.totalConsultantUnpaidCount > 0 ? 'text-purple-800 dark:text-purple-300' : 'text-slate-700 dark:text-zinc-300'}`}>
                        <span>USD:</span>
                        <span className="font-mono">${formatAccounting(paymentStats.totalConsultantUnpaidUsd, '')}</span>
                      </div>
                    )}
                    <div className={`text-[9px] font-bold border-t pt-0.5 mt-0.5 ${
                      paymentStats.totalConsultantUnpaidCount > 0
                        ? 'text-purple-700 dark:text-purple-300 border-purple-200/60 dark:border-purple-800/60'
                        : 'text-slate-400 border-slate-200/50 dark:border-slate-700/50'
                    }`}>
                      Eqv: ETB {paymentStats.combinedConsultantUnpaidEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })} • {paymentStats.totalConsultantUnpaidCount} Unpaid Invs
                    </div>
                  </div>
                </div>

                {/* Payments KPI Block 4: Critical Matured Overdue */}
                <div className={`p-2.5 rounded-xl border space-y-0.5 ${
                  paymentStats.maturedIpcCount > 0 
                    ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/40' 
                    : 'bg-slate-50/60 dark:bg-slate-900/20 border-slate-150 dark:border-slate-700/40'
                }`}>
                  <span className={`text-[9px] font-extrabold block uppercase tracking-wider ${
                    paymentStats.maturedIpcCount > 0 ? 'text-red-600 dark:text-rose-400' : 'text-slate-400 dark:text-slate-500'
                  }`}>
                    CRITICAL MATURED OVERDUE (&gt;56 DAYS)
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <div className={`text-2xs font-black flex items-center justify-between ${paymentStats.maturedIpcCount > 0 ? 'text-red-600 dark:text-rose-400' : 'text-slate-700 dark:text-zinc-300'}`}>
                      <span>ETB:</span>
                      <span className="font-mono">{formatAccounting(paymentStats.totalMaturedEtb, '')}</span>
                    </div>
                    {paymentStats.totalMaturedUsd > 0 && (
                      <div className={`text-2xs font-black flex items-center justify-between ${paymentStats.maturedIpcCount > 0 ? 'text-red-600 dark:text-rose-400' : 'text-slate-700 dark:text-zinc-300'}`}>
                        <span>USD:</span>
                        <span className="font-mono">${formatAccounting(paymentStats.totalMaturedUsd, '')}</span>
                      </div>
                    )}
                    <div className={`text-[9px] font-bold border-t pt-0.5 mt-0.5 ${
                      paymentStats.maturedIpcCount > 0 
                        ? 'text-red-600 dark:text-rose-300 border-rose-200/60 dark:border-rose-800/60' 
                        : 'text-slate-400 border-slate-200/50 dark:border-slate-700/50'
                    }`}>
                      Eqv: ETB {paymentStats.combinedMaturedEtb.toLocaleString(undefined, { maximumFractionDigits: 0 })} • {paymentStats.maturedIpcCount} Overdue IPCs (&gt;56d)
                    </div>
                  </div>
                </div>
              </>
            ) : reportMode === 'bonds' ? (
              <>
                {/* Bonds KPI Block 1 */}
                <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                  <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                    TOTAL REGISTERED SECURITIES
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-base font-black text-slate-800 dark:text-zinc-100">
                      {bondStats.totalBondsCount} Guarantees
                    </span>
                  </div>
                  <div className="text-[9px] text-slate-400 font-bold truncate">
                    Valued at ETB {bondStats.totalBondsValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </div>
                </div>

                {/* Bonds KPI Block 2 */}
                <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                  <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                    VALID & ACTIVE GUARANTEES
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                      {bondStats.validBondsCount} Valid
                    </span>
                  </div>
                  <div className="text-[9px] text-slate-400 truncate">
                    Active protection of ETB {bondStats.validBondsValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </div>
                </div>

                {/* Bonds KPI Block 3 */}
                <div className={`p-2.5 rounded-xl border space-y-0.5 ${
                  bondStats.expiredBondsCount > 0 
                    ? 'bg-rose-50/30 dark:bg-rose-950/5 border-rose-150 dark:border-rose-900/30' 
                    : 'bg-slate-50/60 dark:bg-slate-900/20 border-slate-150 dark:border-slate-700/40'
                }`}>
                  <span className={`text-[9px] font-extrabold block uppercase tracking-wider ${
                    bondStats.expiredBondsCount > 0 ? 'text-red-500 dark:text-rose-400' : 'text-slate-400 dark:text-slate-500'
                  }`}>
                    CRITICAL EXPIRED GUARANTEES
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span className={`text-base font-black ${
                      bondStats.expiredBondsCount > 0 ? 'text-red-500 dark:text-rose-450' : 'text-slate-850 dark:text-zinc-200'
                    }`}>
                      {bondStats.expiredBondsCount} Expired
                    </span>
                  </div>
                  <div className={`text-[9px] font-bold ${
                    bondStats.expiredBondsCount > 0 ? 'text-red-500' : 'text-slate-400'
                  }`}>
                    Unprotected risk of ETB {bondStats.expiredBondsValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </div>
                </div>
              </>
            ) : reportMode === 'progressComparison' ? null : (
              <>
                {/* Supervision Staff KPI Block 1 */}
                <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                  <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                    MOBILIZED SUPERVISION STAFF
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-base font-black text-slate-800 dark:text-zinc-100">
                      {supervisionStaffStats.activePersonnelCount}
                    </span>
                    <span className="text-2xs text-slate-400 font-bold">/ {supervisionStaffStats.totalPersonnelCount} assigned</span>
                  </div>
                  <div className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-2.5 h-2.5" /> {supervisionStaffStats.activeStaffPct.toFixed(0)}% mobilization ({supervisionStaffStats.demobilizedPersonnelCount} demob)
                  </div>
                </div>

                {/* Supervision Staff KPI Block 2 */}
                <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                  <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                    KEY EXPERTS & RESIDENT ENGINEERS
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-base font-black text-purple-600 dark:text-purple-400">
                      {supervisionStaffStats.activeKeyPersonnelCount}
                    </span>
                    <span className="text-2xs text-slate-400 font-bold">active key roles</span>
                  </div>
                  <div className="text-[9px] text-slate-400 truncate">
                    {supervisionStaffStats.residentEngineersCount} REs deployed across {supervisionStaffStats.totalProjectsWithConsultant} projects
                  </div>
                </div>

                {/* Supervision Staff KPI Block 3 */}
                <div className="bg-slate-50/60 dark:bg-slate-900/20 p-2.5 rounded-xl border border-slate-150 dark:border-slate-700/40 space-y-0.5">
                  <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-500 block uppercase tracking-wider">
                    MAN-MONTH (MM) WORKLOAD INPUT
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-base font-black text-cyan-600 dark:text-cyan-400">
                      {supervisionStaffStats.totalExpendedMM.toFixed(1)}
                    </span>
                    <span className="text-2xs text-slate-400 font-bold">/ {supervisionStaffStats.totalAllocatedMM.toFixed(1)} MM</span>
                  </div>
                  <div className="text-[9px] text-slate-400 flex items-center gap-1">
                    <Clock className="w-2.5 h-2.5 text-cyan-500" /> {supervisionStaffStats.overallWorkloadPct.toFixed(1)}% workload input utilized
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Live Table Panel */}
          <div className="space-y-2">
            {reportMode === 'audit' && (
              <div className="space-y-2">
                {/* Grading Domain Selector */}
                {isAuthorizedAuditAdmin && (
                  <div className="bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/60 p-2.5 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-2 shadow-xs">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shadow-xs">
                        ⚖️
                      </div>
                      <div>
                        <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wide">
                          Select Grading & Audit Focus Domain
                        </h4>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          Switch between project contractor performance grading and supervision consultant SLA grading
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
                      <button
                        onClick={() => setAuditPerspective('contractor')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                          auditPerspective === 'contractor'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <span>🏗️ Project / Contractor</span>
                      </button>
                      <button
                        onClick={() => setAuditPerspective('consultant')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                          auditPerspective === 'consultant'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <span>👥 Supervision Consultant</span>
                      </button>
                    </div>
                  </div>
                )}

                {auditPerspective === 'contractor' && (() => {
                  const nw = normalizeContractorScoringWeights(contractorWeights);
                  const customList = (nw.customCriteria || []).filter(c => (Number(c.weight) || 0) > 0);
                  const totalGroupsCount = CONTRACTOR_AUDIT_GROUP_META.length + (customList.length > 0 ? 1 : 0);
                  return (
                  <div className="bg-slate-50 dark:bg-slate-900/30 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-2xs space-y-1.5 text-slate-600 dark:text-slate-400">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 font-black uppercase text-slate-700 dark:text-zinc-200 tracking-wider text-[10px]">
                        <span>📋 PROJECT CONTROLS &amp; CONTRACT ADMINISTRATION SPECIALIST — {totalGroupsCount} WEIGHTED EVALUATION GROUPS</span>
                      </div>
                      {isMasterAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setTempContractorWeights(normalizeContractorScoringWeights(contractorWeights));
                            setTempConsultantWeights(consultantWeights);
                            setIsEditingWeightsModalOpen(true);
                          }}
                          className="px-2 py-0.5 text-[9.5px] font-extrabold text-amber-800 dark:text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-md transition-all flex items-center gap-1 cursor-pointer shadow-2xs group"
                          title="Master Admin Permission: View or configure scoring weightages"
                        >
                          <Sliders className="w-3 h-3 text-amber-600 dark:text-amber-400 group-hover:rotate-45 transition-transform" />
                          <span>⚙️ Edit Weightages</span>
                        </button>
                      )}
                    </div>
                    <div className={`grid grid-cols-1 sm:grid-cols-3 ${customList.length > 0 ? 'lg:grid-cols-7' : 'lg:grid-cols-6'} gap-1.5 text-center text-[10px]`}>
                      {CONTRACTOR_AUDIT_GROUP_META.map((item) => {
                        const wt = Number(nw[item.key] ?? item.defaultWeight);
                        const lbl = nw.labels?.[item.key] ?? item.defaultLabel;
                        const desc = nw.descriptions?.[item.key] ?? item.defaultDesc;
                        const isEvm = item.key === 'evmPerformance';
                        return (
                          <div
                            key={item.key}
                            title={desc}
                            className={`bg-white dark:bg-slate-900/50 p-1.5 rounded-lg border shadow-2xs ${
                              isEvm
                                ? 'border-indigo-300/80 dark:border-indigo-700/60'
                                : 'border-slate-200/80 dark:border-slate-800'
                            }`}
                          >
                            <span className="font-extrabold text-indigo-600 dark:text-indigo-400 block mb-0.5 text-[11px]">{wt}% WEIGHT ({wt} pts)</span>
                            <span className="text-[9px] font-semibold text-slate-700 dark:text-slate-300 block">{lbl}</span>
                          </div>
                        );
                      })}
                      {customList.length > 0 && (() => {
                        const customWt = customList.reduce((s, c) => s + (Number(c.weight) || 0), 0);
                        return (
                          <div className="bg-indigo-50/60 dark:bg-indigo-950/30 p-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 shadow-2xs">
                            <span className="font-extrabold text-indigo-600 dark:text-indigo-400 block mb-0.5 text-[11px]">{customWt}% WEIGHT ({customWt} pts)</span>
                            <span className="text-[9px] font-semibold text-slate-700 dark:text-slate-300 block">7. Custom Criteria ({customList.length})</span>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                  );
                })()}

                {auditPerspective === 'consultant' && (() => {
                  const nc = normalizeConsultantScoringWeights(consultantWeights);
                  const customConsList = (nc.customCriteria || []).filter(c => (Number(c.weight) || 0) > 0);
                  return (
                    <div className="bg-slate-50 dark:bg-slate-900/30 border border-slate-200 dark:border-slate-800 p-2.5 rounded-xl text-2xs space-y-1.5 text-slate-600 dark:text-slate-400">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 font-black uppercase text-slate-700 dark:text-zinc-200 tracking-wider text-[10px]">
                          <span>👥 SUPERVISION CONSULTANT SCORING MODEL — {CONSULTANT_AUDIT_GROUP_META.length + (customConsList.length > 0 ? 1 : 0)} WEIGHTED PARAMETERS</span>
                        </div>
                        {isMasterAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setTempContractorWeights(normalizeContractorScoringWeights(contractorWeights));
                              setTempConsultantWeights(normalizeConsultantScoringWeights(consultantWeights));
                              setIsEditingWeightsModalOpen(true);
                            }}
                            className="px-2 py-0.5 text-[9.5px] font-extrabold text-amber-800 dark:text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-md transition-all flex items-center gap-1 cursor-pointer shadow-2xs group"
                            title="Master Admin Permission: View or configure scoring weightages"
                          >
                            <Sliders className="w-3 h-3 text-amber-600 dark:text-amber-400 group-hover:rotate-45 transition-transform" />
                            <span>⚙️ Edit Weightages</span>
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 text-center text-[10px]">
                        {CONSULTANT_AUDIT_GROUP_META.map((item) => {
                          const wt = Number(nc[item.key] ?? item.defaultWeight);
                          const lbl = nc.labels?.[item.key] ?? item.defaultLabel;
                          const desc = nc.descriptions?.[item.key] ?? item.defaultDesc;
                          return (
                            <div
                              key={item.key}
                              title={desc}
                              className={`bg-white dark:bg-slate-900/50 p-1.5 rounded-lg border shadow-2xs ${
                                item.highlight
                                  ? 'border-indigo-300/80 dark:border-indigo-700/60'
                                  : 'border-slate-200/80 dark:border-slate-800'
                              }`}
                            >
                              <span className="font-extrabold text-indigo-600 dark:text-indigo-400 block mb-0.5 text-[11px]">{wt}% WEIGHT</span>
                              <span className="text-[9px] font-semibold text-slate-700 dark:text-slate-300 block">{lbl}</span>
                            </div>
                          );
                        })}
                        {customConsList.length > 0 && (() => {
                          const customWt = customConsList.reduce((s, c) => s + (Number(c.weight) || 0), 0);
                          return (
                            <div className="bg-indigo-50/60 dark:bg-indigo-950/30 p-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 shadow-2xs">
                              <span className="font-extrabold text-indigo-600 dark:text-indigo-400 block mb-0.5 text-[11px]">{customWt}% WEIGHT</span>
                              <span className="text-[9px] font-semibold text-slate-700 dark:text-slate-300 block">Custom Criteria ({customConsList.length})</span>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Progress Comparison Dedicated Controls Header Panel (Above Live Dataset Preview) */}
            {reportMode === 'progressComparison' && (
              <div className="p-2.5 sm:p-3 bg-slate-50/90 dark:bg-slate-900/60 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2">
                {/* Row 1: 1. GROUPING DIMENSION & 2. SELECT TARGET VALUE */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-end">
                  {/* 1. GROUPING DIMENSION */}
                  <div className="lg:col-span-5 space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
                      1. GROUPING DIMENSION
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setGroupType('directorate');
                          setSelectedGroup('All');
                        }}
                        className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                          groupType === 'directorate'
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-900/50 dark:text-indigo-400 font-extrabold'
                            : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                        }`}
                      >
                        <Building className="w-3 h-3" />
                        <span>Directorate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGroupType('pmo');
                          setSelectedGroup('All');
                        }}
                        className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                          groupType === 'pmo'
                            ? 'bg-purple-50 border-purple-200 text-purple-700 dark:bg-purple-950/40 dark:border-purple-900/50 dark:text-purple-400 font-extrabold'
                            : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                        }`}
                      >
                        <Layers className="w-3 h-3" />
                        <span>PMO</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGroupType('contractor');
                          setSelectedGroup('All');
                        }}
                        className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                          groupType === 'contractor'
                            ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-indigo-900/50 dark:text-amber-400 font-extrabold'
                            : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                        }`}
                      >
                        <Briefcase className="w-3 h-3" />
                        <span>Contractor</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGroupType('consultant');
                          setSelectedGroup('All');
                        }}
                        className={`px-2 py-1 rounded-md text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                          groupType === 'consultant'
                            ? 'bg-teal-50 border-teal-200 text-teal-700 dark:bg-teal-950/40 dark:border-teal-900/50 dark:text-teal-400 font-extrabold'
                            : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                        }`}
                      >
                        <UserCheck className="w-3 h-3" />
                        <span>Consultant</span>
                      </button>
                    </div>
                  </div>

                  {/* 2. SELECT TARGET VALUE - Main Group Select */}
                  <div className="lg:col-span-7 space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
                      2. SELECT TARGET VALUE
                    </label>
                    <select
                      value={selectedGroup}
                      onChange={(e) => setSelectedGroup(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold outline-none text-slate-700 dark:text-zinc-200 focus:border-indigo-500 transition cursor-pointer"
                    >
                      <option value="All">🌐 All Groups (Aggregated View)</option>
                      {groupType === 'directorate' && programDirectorates.map((pd, idx) => (
                        <option key={`pd_top_${pd}_${idx}`} value={pd}>🏢 Directorate: {pd}</option>
                      ))}
                      {groupType === 'pmo' && pmos.map((p, idx) => (
                        <option key={`pmo_top_${p}_${idx}`} value={p}>📦 PMO Group: {p}</option>
                      ))}
                      {groupType === 'contractor' && contractors.map((c, idx) => (
                        <option key={`ctr_top_${c}_${idx}`} value={c}>🏗️ Contractor: {c}</option>
                      ))}
                      {groupType === 'consultant' && consultants.map((c, idx) => (
                        <option key={`cns_top_${c}_${idx}`} value={c}>🎓 Consultant: {c}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Row 3: 3. SORTING CRITERIA and 4. GENERATE DOCUMENTS */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 pt-1.5 border-t border-slate-200/80 dark:border-slate-800 items-end">
                  {/* 3. SORTING CRITERIA */}
                  <div className="lg:col-span-4 space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
                      3. SORTING CRITERIA
                    </label>
                    <div className="flex gap-1">
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold outline-none text-slate-700 dark:text-zinc-200 focus:border-indigo-500 transition cursor-pointer"
                      >
                        <option value="name">🔤 Project Name</option>
                        <option value="progress">📊 Physical Progress</option>
                        <option value="value">💰 Contract Value</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setSortOrder(o => o === 'asc' ? 'desc' : 'asc')}
                        className="px-2 py-1 bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-black text-indigo-600 dark:text-indigo-400 transition cursor-pointer"
                        title="Toggle Order"
                      >
                        {sortOrder === 'asc' ? '▲' : '▼'}
                      </button>
                    </div>
                  </div>

                  {/* 4. GENERATE DOCUMENTS */}
                  <div className="lg:col-span-8 space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest block">
                      4. GENERATE DOCUMENTS
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={handleExportProgressComparisonPDF}
                        id="btn-export-comparison-pdf-top"
                        disabled={groupComparisonMatrix.length === 0 || !activeMilestone}
                        className="w-full flex items-center justify-center gap-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white py-1 rounded-lg text-xs font-extrabold shadow-2xs transition cursor-pointer"
                        title="Export Group Portfolio Comparison Summary PDF for all multiple projects"
                      >
                        <Printer className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Export PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportDirectoratePmoSummaryPDF}
                        id="btn-export-directorate-pmo-summary-top"
                        disabled={!activeMilestone}
                        className="w-full flex items-center justify-center gap-1 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-1 rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
                        title="Export aggregated Directorate & PMO Group Performance Summary PDF"
                      >
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Directorate PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportProgressComparisonCSV}
                        id="btn-export-comparison-csv-top"
                        disabled={groupComparisonMatrix.length === 0 || !activeMilestone}
                        className="w-full flex items-center justify-center gap-1 bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 py-1 rounded-lg text-xs font-bold transition cursor-pointer border border-slate-200 dark:border-slate-700 shadow-2xs"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="truncate">Comparison CSV</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-wider">
                  Live Dataset Preview ({processedProjects.length} rows)
                </span>
                {reportMode === 'progressComparison' && (
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                    Landscape View Mode
                  </span>
                )}
              </div>
              
              {/* Quick Filter Box */}
              <div className="relative">
                <Search className="absolute left-2.5 top-2 w-3 h-3 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter table..."
                  value={reportSearchQuery}
                  onChange={(e) => setReportSearchQuery(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-900 text-2xs px-7 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:border-indigo-500 max-w-xs text-slate-800 dark:text-zinc-100"
                />
                {reportSearchQuery && (
                  <button 
                    onClick={() => setReportSearchQuery('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 text-3xs font-extrabold"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>

            {/* Structured Table Container */}
            {reportMode === 'progressComparison' ? (
              <div id="progressComparisonContainer" className="space-y-3 sm:space-y-3.5">
                {/* 5. Directorate & PMO Group Average Performance Report (ERA Plan vs Accomplished - Collapsible/Default Hidden) */}
                <div className="border-2 border-indigo-200 dark:border-indigo-800/80 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-md space-y-0">
                  {/* Header */}
                  <div className="p-3.5 sm:p-4 bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="p-2 bg-indigo-600/80 rounded-xl border border-indigo-400/40 shadow-inner">
                        <Landmark className="w-5 h-5 text-indigo-200" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-black tracking-tight flex items-center gap-1.5">
                            Directorate & PMO Group Performance Summary
                          </h4>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                            ERA Plan vs Accomplished
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap self-start md:self-auto">
                      {/* Real-Time Print Preview Button */}
                      <button
                        type="button"
                        onClick={() => setIsPrintPreviewOpen(true)}
                        disabled={!activeMilestone}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/40 shadow-sm cursor-pointer disabled:opacity-50"
                        title="Real-time simulated A4 page print preview to verify table fit and margins before printing"
                        id="btn-open-print-preview-modal"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>A4 Print Preview</span>
                      </button>

                      {/* Export Summary PDF Button */}
                      <button
                        type="button"
                        onClick={handleExportDirectoratePmoSummaryPDF}
                        disabled={!activeMilestone}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-400/40 shadow-sm cursor-pointer disabled:opacity-50"
                        title="Print / Export Directorate & PMO Group Performance Summary in PDF"
                        id="btn-export-directorate-pmo-summary-pdf"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Export Summary PDF</span>
                      </button>

                      {/* Show / Hide Toggle Button */}
                      <button
                        type="button"
                        onClick={() => setIsAvgSummaryExpanded(!isAvgSummaryExpanded)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border cursor-pointer ${
                          isAvgSummaryExpanded
                            ? 'bg-slate-800 text-indigo-200 border-indigo-400/40 hover:bg-slate-700'
                            : 'bg-indigo-600 text-white border-indigo-400 shadow-sm hover:bg-indigo-500'
                        }`}
                        title={isAvgSummaryExpanded ? 'Hide Directorate & PMO Group Summary' : 'Show Directorate & PMO Group Summary'}
                      >
                        {isAvgSummaryExpanded ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{isAvgSummaryExpanded ? 'Hide Group Summary' : 'Show Group Summary'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Collapsed Placeholder Bar */}
                  {!isAvgSummaryExpanded && (
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border-t border-indigo-100 dark:border-indigo-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                      <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-2xs">
                        <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                        <span>Directorate & PMO performance summary is currently hidden. Click "Show Group Summary" to display aggregated month, quarter, and EFY averages.</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsAvgSummaryExpanded(true)}
                        className="px-3 py-1 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 rounded-lg text-2xs font-bold transition cursor-pointer flex items-center gap-1.5 self-start sm:self-auto shrink-0"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Show Group Summary</span>
                      </button>
                    </div>
                  )}

                  {isAvgSummaryExpanded && (
                    <div className="p-4 space-y-3.5">
                      {/* Sub-Tabs & Quick KPI Badges */}
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        {/* Group Selection Tabs */}
                        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-fit text-xs font-bold">
                          {/* Combined Overview button is hidden for PMO Admins */}
                          {!(currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo) && (
                            <button
                              type="button"
                              onClick={() => setAvgSummaryGroupTab('both')}
                              className={`px-3 py-1 rounded-lg transition ${avgSummaryGroupTab === 'both' ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 font-black shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
                            >
                              Combined Overview ({directorateComparisonSummary.length + pmoComparisonSummary.length} Groups)
                            </button>
                          )}

                          {/* Program Directorates button is hidden for PMO Admins, but shown for Directorate Admins and CPM/Super Admins */}
                          {!(currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo) && (
                            <button
                              type="button"
                              onClick={() => setAvgSummaryGroupTab('directorate')}
                              className={`px-3 py-1 rounded-lg transition flex items-center gap-1.5 ${avgSummaryGroupTab === 'directorate' ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 font-black shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
                            >
                              <Building2 className="w-3.5 h-3.5" />
                              Program Directorates ({directorateComparisonSummary.length})
                            </button>
                          )}

                          {/* PMO Groupings button shown for everyone */}
                          <button
                            type="button"
                            onClick={() => setAvgSummaryGroupTab('pmo')}
                            className={`px-3 py-1 rounded-lg transition flex items-center gap-1.5 ${avgSummaryGroupTab === 'pmo' ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 font-black shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
                          >
                            <Landmark className="w-3.5 h-3.5" />
                            PMO Groupings ({pmoComparisonSummary.length})
                          </button>
                        </div>

                        {/* Top Performance Badges */}
                        {overallPortfolioAverages && (
                          <div className="flex items-center gap-2 flex-wrap text-2xs">
                            <div className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-bold flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              <span>Portfolio Monthly Fulfillment:</span>
                              <span className="font-mono font-black">{overallPortfolioAverages.monthRatio.toFixed(1)}%</span>
                            </div>
                            <div className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-300 font-bold flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                              <span>Portfolio EFY Fulfillment:</span>
                              <span className="font-mono font-black">{overallPortfolioAverages.efyRatio.toFixed(1)}%</span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Active Milestone Display with Month/Quarter/EFY select options */}
                      <PortfolioMilestonePeriodSelector
                        title="Select Performance Milestone Period:"
                        variant="performance"
                        activeMonthLabel={activeMilestone?.monthLabel || ''}
                        activeQuarterLabel={activeMilestone?.quarterLabel || ''}
                        activeEfyLabel={activeMilestone?.efyLabel || ''}
                        monthOptions={uniqueMonths}
                        quarterOptions={uniqueQuarters}
                        efyOptions={uniqueEfys}
                        onSelectMonth={(mLabel) => {
                          const match = availableMilestones.find(m => m.monthLabel === mLabel);
                          if (match) setSelectedComparisonMonthKey(match.key);
                        }}
                        onSelectQuarter={(qLabel) => {
                          const match = availableMilestones.find(m => m.quarterLabel === qLabel);
                          if (match) setSelectedComparisonMonthKey(match.key);
                        }}
                        onSelectEfy={(efyLabel) => {
                          const match = availableMilestones.find(m => m.efyLabel === efyLabel);
                          if (match) setSelectedComparisonMonthKey(match.key);
                        }}
                      />

                      {/* Directorate and PMO Summary Table */}
                      <div className="overflow-auto max-h-[500px] rounded-xl border border-slate-200 dark:border-slate-700/80 shadow-xs">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100 dark:bg-slate-800 text-[9.5px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 sticky top-0 z-20 shadow-2xs">
                              <th className="px-3.5 py-3 min-w-[180px]">Group Entity (Directorate / PMO)</th>
                              <th className="px-3 py-3 text-center min-w-[90px]">Projects & Scope</th>
                              <th className="px-3 py-3 text-center min-w-[155px] bg-blue-50/50 dark:bg-blue-950/20 text-blue-900 dark:text-blue-200">
                                Month: {activeMilestone?.monthLabel} (ERA vs Act)
                              </th>
                              <th className="px-3 py-3 text-center min-w-[150px] bg-indigo-50/50 dark:bg-indigo-950/20 text-indigo-900 dark:text-indigo-200">
                                Quarter: {activeMilestone?.quarterLabel} (ERA vs Act)
                              </th>
                              <th className="px-3 py-3 text-center min-w-[150px] bg-purple-50/50 dark:bg-purple-950/20 text-purple-900 dark:text-purple-200">
                                EFY {activeMilestone?.efyLabel} (ERA vs Act)
                              </th>
                              <th className="px-3 py-3 text-center min-w-[90px]">Health</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {/* Render Directorates if selected */}
                            {(avgSummaryGroupTab === 'both' || avgSummaryGroupTab === 'directorate') && (
                              <>
                                {avgSummaryGroupTab === 'both' && (
                                  <tr className="bg-slate-100/60 dark:bg-slate-800/40 text-[10px] font-black text-indigo-700 dark:text-indigo-300 uppercase">
                                    <td colSpan={6} className="px-3.5 py-1.5 flex items-center gap-1.5">
                                      <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                                      Program Directorates Averages & Totals ({directorateComparisonSummary.length} Directorates)
                                    </td>
                                  </tr>
                                )}
                                {directorateComparisonSummary.map((grp) => {
                                  const eraM = grp.totalEraMonth;
                                  const actM = grp.totalActMonth;

                                  const eraQ = grp.totalEraQuarter;
                                  const actQ = grp.totalActQuarter;

                                  const eraE = grp.totalEraEfy;
                                  const actE = grp.totalActEfy;

                                  return (
                                    <tr key={`dir_sum_${grp.name}`} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                                      {/* Entity Info */}
                                      <td className="px-3.5 py-2.5">
                                        <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                                          <Building2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                          <span>{grp.name} Directorate</span>
                                        </div>
                                        <div className="text-[10px] text-slate-400 font-mono pl-5">
                                          Directorate Group • {grp.projectCount} Projects
                                        </div>
                                      </td>

                                      {/* Scope */}
                                      <td className="px-3 py-2.5 text-center font-mono">
                                        <div className="font-bold text-slate-800 dark:text-slate-200">
                                          {grp.totalLengthKm.toFixed(1)} Km
                                        </div>
                                        <div className="text-[10px] text-slate-400">
                                          {grp.projectCount} proj • {grp.totalLengthKm.toFixed(0)} Km tot
                                        </div>
                                      </td>

                                      {/* Monthly */}
                                      <td className="px-3 py-2.5 text-center font-mono bg-blue-50/20 dark:bg-blue-950/10">
                                        <div className="bg-white dark:bg-slate-900 p-1.5 rounded-lg border border-blue-150 dark:border-blue-900/40 space-y-0.5 text-2xs">
                                          <div className="flex justify-between gap-1 text-slate-500 dark:text-slate-400">
                                            <span>ERA Plan:</span>
                                            <span className="font-bold text-purple-600 dark:text-purple-400">{eraM.toFixed(2)} Km</span>
                                          </div>
                                          <div className="flex justify-between gap-1 text-slate-800 dark:text-white font-bold">
                                            <span>Actual:</span>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-black">{actM.toFixed(2)} Km</span>
                                          </div>
                                          <div className="pt-0.5 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-1 text-[9px]">
                                            <span className="font-bold text-blue-600 dark:text-blue-400">% vs ERA:</span>
                                            <span className={`font-black ${grp.monthRatio >= 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400'}`}>
                                              {grp.monthRatio.toFixed(1)}%
                                            </span>
                                          </div>
                                        </div>
                                      </td>

                                      {/* Quarterly */}
                                      <td className="px-3 py-2.5 text-center font-mono bg-indigo-50/20 dark:bg-indigo-950/10">
                                        <div className="bg-white dark:bg-slate-900 p-1.5 rounded-lg border border-indigo-150 dark:border-indigo-900/40 space-y-0.5 text-2xs">
                                          <div className="flex justify-between gap-1 text-slate-500 dark:text-slate-400">
                                            <span>ERA Plan:</span>
                                            <span className="font-bold text-purple-600 dark:text-purple-400">{eraQ.toFixed(2)} Km</span>
                                          </div>
                                          <div className="flex justify-between gap-1 text-slate-800 dark:text-white font-bold">
                                            <span>Actual:</span>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-black">{actQ.toFixed(2)} Km</span>
                                          </div>
                                          <div className="pt-0.5 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-1 text-[9px]">
                                            <span className="font-bold text-indigo-600 dark:text-indigo-400">% vs ERA:</span>
                                            <span className={`font-black ${grp.quarterRatio >= 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-indigo-600 dark:text-indigo-400'}`}>
                                              {grp.quarterRatio.toFixed(1)}%
                                            </span>
                                          </div>
                                        </div>
                                      </td>

                                      {/* EFY */}
                                      <td className="px-3 py-2.5 text-center font-mono bg-purple-50/20 dark:bg-purple-950/10">
                                        <div className="bg-white dark:bg-slate-900 p-1.5 rounded-lg border border-purple-150 dark:border-purple-900/40 space-y-0.5 text-2xs">
                                          <div className="flex justify-between gap-1 text-slate-500 dark:text-slate-400">
                                            <span>ERA Plan:</span>
                                            <span className="font-bold text-purple-600 dark:text-purple-400">{eraE.toFixed(2)} Km</span>
                                          </div>
                                          <div className="flex justify-between gap-1 text-slate-800 dark:text-white font-bold">
                                            <span>Actual:</span>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-black">{actE.toFixed(2)} Km</span>
                                          </div>
                                          <div className="pt-0.5 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-1 text-[9px]">
                                            <span className="font-bold text-purple-600 dark:text-purple-400">% vs ERA:</span>
                                            <span className={`font-black ${grp.efyRatio >= 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-purple-600 dark:text-purple-400'}`}>
                                              {grp.efyRatio.toFixed(1)}%
                                            </span>
                                          </div>
                                        </div>
                                      </td>

                                      {/* Health */}
                                      <td className="px-3 py-2.5 text-center">
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold inline-block border ${
                                          grp.healthStatus === 'Ahead'
                                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                            : grp.healthStatus === 'On Track'
                                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                                            : grp.healthStatus === 'Lagging'
                                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                                        }`}>
                                          {grp.healthStatus}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </>
                            )}

                            {/* Render PMOs if selected */}
                            {(avgSummaryGroupTab === 'both' || avgSummaryGroupTab === 'pmo') && (
                              <>
                                {avgSummaryGroupTab === 'both' && (
                                  <tr className="bg-slate-100/60 dark:bg-slate-800/40 text-[10px] font-black text-indigo-700 dark:text-indigo-300 uppercase">
                                    <td colSpan={6} className="px-3.5 py-1.5 flex items-center gap-1.5">
                                      <Landmark className="w-3.5 h-3.5 text-indigo-500" />
                                      PMO Groupings Averages & Totals ({pmoComparisonSummary.length} PMOs)
                                    </td>
                                  </tr>
                                )}
                                {pmoComparisonSummary.map((grp) => {
                                  const eraM = grp.totalEraMonth;
                                  const actM = grp.totalActMonth;

                                  const eraQ = grp.totalEraQuarter;
                                  const actQ = grp.totalActQuarter;

                                  const eraE = grp.totalEraEfy;
                                  const actE = grp.totalActEfy;

                                  return (
                                    <tr key={`pmo_sum_${grp.name}`} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                                      {/* Entity Info */}
                                      <td className="px-3.5 py-2.5">
                                        <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                                          <Landmark className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                          <span>{grp.name}</span>
                                        </div>
                                        <div className="text-[10px] text-slate-400 font-mono pl-5">
                                          Project Management Office • {grp.projectCount} Projects
                                        </div>
                                      </td>

                                      {/* Scope */}
                                      <td className="px-3 py-2.5 text-center font-mono">
                                        <div className="font-bold text-slate-800 dark:text-slate-200">
                                          {grp.totalLengthKm.toFixed(1)} Km
                                        </div>
                                        <div className="text-[10px] text-slate-400">
                                          {grp.projectCount} proj • {grp.totalLengthKm.toFixed(0)} Km tot
                                        </div>
                                      </td>

                                      {/* Monthly */}
                                      <td className="px-3 py-2.5 text-center font-mono bg-blue-50/20 dark:bg-blue-950/10">
                                        <div className="bg-white dark:bg-slate-900 p-1.5 rounded-lg border border-blue-150 dark:border-blue-900/40 space-y-0.5 text-2xs">
                                          <div className="flex justify-between gap-1 text-slate-500 dark:text-slate-400">
                                            <span>ERA Plan:</span>
                                            <span className="font-bold text-purple-600 dark:text-purple-400">{eraM.toFixed(2)} Km</span>
                                          </div>
                                          <div className="flex justify-between gap-1 text-slate-800 dark:text-white font-bold">
                                            <span>Actual:</span>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-black">{actM.toFixed(2)} Km</span>
                                          </div>
                                          <div className="pt-0.5 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-1 text-[9px]">
                                            <span className="font-bold text-blue-600 dark:text-blue-400">% vs ERA:</span>
                                            <span className={`font-black ${grp.monthRatio >= 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400'}`}>
                                              {grp.monthRatio.toFixed(1)}%
                                            </span>
                                          </div>
                                        </div>
                                      </td>

                                      {/* Quarterly */}
                                      <td className="px-3 py-2.5 text-center font-mono bg-indigo-50/20 dark:bg-indigo-950/10">
                                        <div className="bg-white dark:bg-slate-900 p-1.5 rounded-lg border border-indigo-150 dark:border-indigo-900/40 space-y-0.5 text-2xs">
                                          <div className="flex justify-between gap-1 text-slate-500 dark:text-slate-400">
                                            <span>ERA Plan:</span>
                                            <span className="font-bold text-purple-600 dark:text-purple-400">{eraQ.toFixed(2)} Km</span>
                                          </div>
                                          <div className="flex justify-between gap-1 text-slate-800 dark:text-white font-bold">
                                            <span>Actual:</span>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-black">{actQ.toFixed(2)} Km</span>
                                          </div>
                                          <div className="pt-0.5 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-1 text-[9px]">
                                            <span className="font-bold text-indigo-600 dark:text-indigo-400">% vs ERA:</span>
                                            <span className={`font-black ${grp.quarterRatio >= 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-indigo-600 dark:text-indigo-400'}`}>
                                              {grp.quarterRatio.toFixed(1)}%
                                            </span>
                                          </div>
                                        </div>
                                      </td>

                                      {/* EFY */}
                                      <td className="px-3 py-2.5 text-center font-mono bg-purple-50/20 dark:bg-purple-950/10">
                                        <div className="bg-white dark:bg-slate-900 p-1.5 rounded-lg border border-purple-150 dark:border-purple-900/40 space-y-0.5 text-2xs">
                                          <div className="flex justify-between gap-1 text-slate-500 dark:text-slate-400">
                                            <span>ERA Plan:</span>
                                            <span className="font-bold text-purple-600 dark:text-purple-400">{eraE.toFixed(2)} Km</span>
                                          </div>
                                          <div className="flex justify-between gap-1 text-slate-800 dark:text-white font-bold">
                                            <span>Actual:</span>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-black">{actE.toFixed(2)} Km</span>
                                          </div>
                                          <div className="pt-0.5 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-1 text-[9px]">
                                            <span className="font-bold text-purple-600 dark:text-purple-400">% vs ERA:</span>
                                            <span className={`font-black ${grp.efyRatio >= 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-purple-600 dark:text-purple-400'}`}>
                                              {grp.efyRatio.toFixed(1)}%
                                            </span>
                                          </div>
                                        </div>
                                      </td>

                                      {/* Health */}
                                      <td className="px-3 py-2.5 text-center">
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold inline-block border ${
                                          grp.healthStatus === 'Ahead'
                                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                            : grp.healthStatus === 'On Track'
                                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                                            : grp.healthStatus === 'Lagging'
                                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                                        }`}>
                                          {grp.healthStatus}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </>
                            )}

                            {/* Overall Portfolio Aggregate Summary Row */}
                            {overallPortfolioAverages && (
                              <tr className="bg-slate-100 dark:bg-slate-800/90 font-black text-slate-900 dark:text-white border-t-2 border-indigo-300 dark:border-indigo-700">
                                <td className="px-3.5 py-3">
                                  <div className="flex items-center gap-1.5">
                                    <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                    <span>PORTFOLIO OVERALL TOTAL</span>
                                  </div>
                                  <div className="text-[10px] text-slate-500 font-mono font-normal pl-5">
                                    All {overallPortfolioAverages.projectCount} Projects Combined
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-center font-mono">
                                  <div>
                                    {overallPortfolioAverages.totalLengthKm.toFixed(1)} Km
                                  </div>
                                  <div className="text-[10px] text-slate-500 font-normal">
                                    {overallPortfolioAverages.projectCount} Projects
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-center font-mono bg-blue-100/50 dark:bg-blue-900/30">
                                  <div className="text-2xs space-y-0.5">
                                    <div className="flex justify-between gap-1 text-slate-600 dark:text-slate-300">
                                      <span>ERA:</span>
                                      <span>{overallPortfolioAverages.totalEraMonth.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1 text-emerald-700 dark:text-emerald-300 font-black">
                                      <span>Act:</span>
                                      <span>{overallPortfolioAverages.totalActMonth.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1 text-[9px] text-blue-700 dark:text-blue-300 pt-0.5 border-t border-blue-200 dark:border-blue-800">
                                      <span>% vs ERA:</span>
                                      <span className="font-bold">
                                        {overallPortfolioAverages.monthRatio.toFixed(1)}%
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-center font-mono bg-indigo-100/50 dark:bg-indigo-900/30">
                                  <div className="text-2xs space-y-0.5">
                                    <div className="flex justify-between gap-1 text-slate-600 dark:text-slate-300">
                                      <span>ERA:</span>
                                      <span>{overallPortfolioAverages.totalEraQuarter.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1 text-emerald-700 dark:text-emerald-300 font-black">
                                      <span>Act:</span>
                                      <span>{overallPortfolioAverages.totalActQuarter.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1 text-[9px] text-indigo-700 dark:text-indigo-300 pt-0.5 border-t border-indigo-200 dark:border-indigo-800">
                                      <span>% vs ERA:</span>
                                      <span className="font-bold">
                                        {overallPortfolioAverages.quarterRatio.toFixed(1)}%
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-center font-mono bg-purple-100/50 dark:bg-purple-900/30">
                                  <div className="text-2xs space-y-0.5">
                                    <div className="flex justify-between gap-1 text-slate-600 dark:text-slate-300">
                                      <span>ERA:</span>
                                      <span>{overallPortfolioAverages.totalEraEfy.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1 text-emerald-700 dark:text-emerald-300 font-black">
                                      <span>Act:</span>
                                      <span>{overallPortfolioAverages.totalActEfy.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1 text-[9px] text-purple-700 dark:text-purple-300 pt-0.5 border-t border-purple-200 dark:border-purple-800">
                                      <span>% vs ERA:</span>
                                      <span className="font-bold">
                                        {overallPortfolioAverages.efyRatio.toFixed(1)}%
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-center">
                                  <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-indigo-600 text-white">
                                    Portfolio
                                  </span>
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>

                {/* 6. Group Projects Comparison Matrix Table */}
                <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden bg-white dark:bg-slate-900/40 shadow-sm space-y-0">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700/80 flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h4 className="text-xs font-black uppercase text-slate-800 dark:text-white tracking-wider flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                        Group Portfolio Comparison Summary for {activeMilestone?.monthLabel} ({selectedGroup} {groupType.toUpperCase()})
                      </h4>
                      <p className="text-[10px] text-slate-400">
                        Side-by-side contractor plan vs ERA plan vs actual execution across all {groupComparisonMatrix.length} group projects
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700">
                        {groupComparisonMatrix.length} Projects
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsGroupPortfolioSummaryExpanded(!isGroupPortfolioSummaryExpanded)}
                        id="btn-toggle-portfolio-summary-table"
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border border-slate-200 dark:border-slate-700 shadow-2xs"
                        title={isGroupPortfolioSummaryExpanded ? 'Hide Portfolio Comparison Table' : 'Show Portfolio Comparison Table'}
                      >
                        {isGroupPortfolioSummaryExpanded ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                            <span>Hide Table</span>
                            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5 text-indigo-500" />
                            <span>Show Table</span>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleExportProgressComparisonPDF}
                        id="btn-print-portfolio-summary-table"
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                        title="Print / Export Group Portfolio Comparison Summary Table as PDF"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print Portfolio PDF</span>
                      </button>
                    </div>
                  </div>

                  {isGroupPortfolioSummaryExpanded && (
                    <div className="space-y-3 p-3 bg-slate-50/50 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800">
                      {/* Active Milestone Display with Month/Quarter/EFY select options */}
                      <PortfolioMilestonePeriodSelector
                        title="Select Portfolio Milestone Period:"
                        variant="portfolio"
                        activeMonthLabel={activeMilestone?.monthLabel || ''}
                        activeQuarterLabel={activeMilestone?.quarterLabel || ''}
                        activeEfyLabel={activeMilestone?.efyLabel || ''}
                        monthOptions={uniqueMonths}
                        quarterOptions={uniqueQuarters}
                        efyOptions={uniqueEfys}
                        onSelectMonth={(mLabel) => {
                          const match = availableMilestones.find(m => m.monthLabel === mLabel);
                          if (match) setSelectedComparisonMonthKey(match.key);
                        }}
                        onSelectQuarter={(qLabel) => {
                          const match = availableMilestones.find(m => m.quarterLabel === qLabel);
                          if (match) setSelectedComparisonMonthKey(match.key);
                        }}
                        onSelectEfy={(efyLabel) => {
                          const match = availableMilestones.find(m => m.efyLabel === efyLabel);
                          if (match) setSelectedComparisonMonthKey(match.key);
                        }}
                      />
                    </div>
                  )}

                  {isGroupPortfolioSummaryExpanded && (
                    <div className="overflow-auto max-h-[500px]">
                      <table className="w-full text-left border-collapse text-xs table-fixed-report">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-800 text-[9px] font-black uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700 sticky top-0 z-20 shadow-2xs">
                            <th className="px-3 py-2.5 min-w-[170px]">Project ID & Title</th>
                            <th className="px-3 py-2.5 min-w-[130px] col-contractor">
                              Contractor
                              {onUpdateThemeSettings && themeSettings && (
                                <ColumnResizer
                                  columnId="colContractorWidth"
                                  currentWidth={themeSettings.colContractorWidth || 32}
                                  onWidthChange={(newWidth) => {
                                    onUpdateThemeSettings({
                                      ...themeSettings,
                                      colContractorWidth: newWidth
                                    });
                                  }}
                                />
                              )}
                            </th>
                            <th className="px-3 py-2.5 min-w-[140px] col-engineer">
                              Supervision Consultant
                              {onUpdateThemeSettings && themeSettings && (
                                <ColumnResizer
                                  columnId="colEngineerWidth"
                                  currentWidth={themeSettings.colEngineerWidth || 32}
                                  onWidthChange={(newWidth) => {
                                    onUpdateThemeSettings({
                                      ...themeSettings,
                                      colEngineerWidth: newWidth
                                    });
                                  }}
                                />
                              )}
                            </th>
                            <th className="px-3 py-2.5 text-center min-w-[145px]">Month ({activeMilestone?.monthLabel})</th>
                            <th className="px-3 py-2.5 text-center min-w-[130px]">Quarter ({activeMilestone?.quarterLabel})</th>
                            <th className="px-3 py-2.5 text-center min-w-[130px]">EFY {activeMilestone?.efyLabel}</th>
                            <th className="px-3 py-2.5 text-center min-w-[155px]">Cumulative To-Date</th>
                            <th className="px-3 py-2.5 text-center min-w-[85px]">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {groupComparisonMatrix.map((item, pIdx) => {
                            return (
                              <tr 
                                key={`grp_row_${item.project.id || pIdx}`}
                                className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition"
                              >
                                <td className="px-3 py-2.5">
                                  <div className="font-extrabold text-slate-800 dark:text-zinc-200 truncate max-w-[190px]" title={item.project.name}>
                                    {item.project.name}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    ID: {item.project.id.substring(0, 10).toUpperCase()} • {item.lengthKm} Km
                                  </div>
                                </td>
                                <td className={`px-3 py-2.5 text-slate-800 dark:text-zinc-200 font-bold col-contractor ${getLengthClass(item.project.contractor)}`} data-col="contractor" title={item.project.contractor || 'Not Specified'}>
                                  {item.project.contractor || 'Not Specified'}
                                </td>
                                <td className={`px-3 py-2.5 text-slate-700 dark:text-slate-200 col-engineer ${getLengthClass(getExactConsultantName(item.project))}`} data-col="engineer" title={getExactConsultantName(item.project)}>
                                  <div className="font-extrabold text-slate-800 dark:text-zinc-100 leading-snug">
                                    {getExactConsultantName(item.project)}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-center font-mono">
                                  <div className="bg-slate-50 dark:bg-slate-800/60 p-1.5 rounded-lg border border-slate-150 dark:border-slate-700/60 space-y-0.5 text-2xs">
                                    <div className="flex justify-between gap-1.5 text-slate-500 dark:text-slate-400">
                                      <span>Ctr Plan:</span>
                                      <span className="font-bold text-blue-600 dark:text-blue-400">{item.contractor.month.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1.5 text-slate-500 dark:text-slate-400">
                                      <span>ERA Plan:</span>
                                      <span className="font-bold text-purple-600 dark:text-purple-400">{item.era.month.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1.5 text-slate-800 dark:text-zinc-200 font-bold">
                                      <span>Actual:</span>
                                      <span className="text-emerald-600 dark:text-emerald-400 font-black">{item.actual.month.toFixed(2)} Km ({item.monthRatio.toFixed(1)}%)</span>
                                    </div>
                                    <div className="pt-0.5 border-t border-slate-200 dark:border-slate-700 flex justify-between gap-1 text-[9px]">
                                      <span className="text-slate-400 font-sans">% vs Ctr:</span>
                                      <span className="font-bold text-blue-600 dark:text-blue-400">
                                        {(item.contractor.month > 0 ? (item.actual.month / item.contractor.month) * 100 : 0).toFixed(1)}%
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-center font-mono">
                                  <div className="bg-slate-50 dark:bg-slate-800/60 p-1.5 rounded-lg border border-slate-150 dark:border-slate-700/60 space-y-0.5 text-2xs">
                                    <div className="flex justify-between gap-1.5 text-slate-500 dark:text-slate-400">
                                      <span>Ctr:</span>
                                      <span className="font-bold text-blue-600 dark:text-blue-400">{item.contractor.quarter.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1.5 text-slate-500 dark:text-slate-400">
                                      <span>ERA:</span>
                                      <span className="font-bold text-purple-600 dark:text-purple-400">{item.era.quarter.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1.5 text-slate-800 dark:text-zinc-200 font-bold">
                                      <span>Act:</span>
                                      <span className="text-emerald-600 dark:text-emerald-400 font-black">{item.actual.quarter.toFixed(2)} Km ({item.quarterRatio.toFixed(1)}%)</span>
                                    </div>
                                    <div className="pt-0.5 border-t border-slate-200 dark:border-slate-700 flex justify-between gap-1 text-[9px]">
                                      <span className="text-slate-400 font-sans">% vs Ctr:</span>
                                      <span className="font-bold text-blue-600 dark:text-blue-400">
                                        {(item.contractor.quarter > 0 ? (item.actual.quarter / item.contractor.quarter) * 100 : 0).toFixed(1)}%
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-center font-mono">
                                  <div className="bg-slate-50 dark:bg-slate-800/60 p-1.5 rounded-lg border border-slate-150 dark:border-slate-700/60 space-y-0.5 text-2xs">
                                    <div className="flex justify-between gap-1.5 text-slate-500 dark:text-slate-400">
                                      <span>Ctr:</span>
                                      <span className="font-bold text-blue-600 dark:text-blue-400">{item.contractor.efy.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1.5 text-slate-500 dark:text-slate-400">
                                      <span>ERA:</span>
                                      <span className="font-bold text-purple-600 dark:text-purple-400">{item.era.efy.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1.5 text-slate-800 dark:text-zinc-200 font-bold">
                                      <span>Act:</span>
                                      <span className="text-emerald-600 dark:text-emerald-400 font-black">{item.actual.efy.toFixed(2)} Km ({item.efyRatio.toFixed(1)}%)</span>
                                    </div>
                                    <div className="pt-0.5 border-t border-slate-200 dark:border-slate-700 flex justify-between gap-1 text-[9px]">
                                      <span className="text-slate-400 font-sans">% vs Ctr:</span>
                                      <span className="font-bold text-blue-600 dark:text-blue-400">
                                        {(item.contractor.efy > 0 ? (item.actual.efy / item.contractor.efy) * 100 : 0).toFixed(1)}%
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-center font-mono">
                                  <div className="bg-indigo-50/40 dark:bg-indigo-950/20 p-1.5 rounded-lg border border-indigo-150 dark:border-indigo-900/40 space-y-0.5 text-2xs">
                                    <div className="flex justify-between gap-1.5 text-slate-500 dark:text-slate-400">
                                      <span>Ctr:</span>
                                      <span className="font-bold text-blue-600 dark:text-blue-400">{item.contractor.todate.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1.5 text-slate-500 dark:text-slate-400">
                                      <span>ERA:</span>
                                      <span className="font-bold text-purple-600 dark:text-purple-400">{item.era.todate.toFixed(2)} Km</span>
                                    </div>
                                    <div className="flex justify-between gap-1.5 text-indigo-950 dark:text-indigo-200 font-bold">
                                      <span>Act:</span>
                                      <span className="text-indigo-700 dark:text-indigo-300 font-black">{item.actual.todate.toFixed(2)} Km ({item.todateRatio.toFixed(1)}%)</span>
                                    </div>
                                    <div className="pt-0.5 border-t border-indigo-200/60 dark:border-indigo-800/60 flex justify-between gap-1 text-[9px]">
                                      <span className="text-slate-400 font-sans">% vs Ctr:</span>
                                      <span className="font-bold text-blue-600 dark:text-blue-400">
                                        {(item.contractor.todate > 0 ? (item.actual.todate / item.contractor.todate) * 100 : 0).toFixed(1)}%
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-center">
                                  <span className={`inline-block px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${
                                    item.healthStatus === 'Ahead'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                      : item.healthStatus === 'On Track'
                                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                        : item.healthStatus === 'Lagging'
                                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                                  }`}>
                                    {item.healthStatus}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* Structured Table Container */
              <div className="border border-slate-150 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-900/10">
              <div className="max-h-60 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    {reportMode === 'performance' ? (
                      <tr className="bg-slate-50 dark:bg-slate-800/60 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase border-b border-slate-150 dark:border-slate-700/50">
                        <th className="px-3 py-2">ID & Contract Title</th>
                        <th className="px-3 py-2">Group Dimensions</th>
                        <th className="px-3 py-2 text-right">Physical Progress</th>
                        <th className="px-3 py-2 text-right">Revised Contract Value (ETB)</th>
                      </tr>
                    ) : reportMode === 'audit' ? (
                      groupType === 'consultant' || auditPerspective === 'consultant' ? (
                        <tr className="bg-indigo-50/50 dark:bg-indigo-950/20 text-[9px] font-extrabold text-indigo-700 dark:text-indigo-400 uppercase border-b border-indigo-150 dark:border-indigo-900/40">
                          <th className="px-3 py-2">Project ID & Contract Title</th>
                          <th className="px-3 py-2">Supervision Consultant & RE</th>
                          <th className="px-3 py-2 text-center">Submittal SLA & Turnaround</th>
                          <th className="px-3 py-2 text-right">Audit Score & Official Grade</th>
                        </tr>
                      ) : (
                        <tr className="bg-slate-50 dark:bg-slate-800/60 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase border-b border-slate-150 dark:border-slate-700/50">
                          <th className="px-3 py-2">Project ID & Title</th>
                          <th className="px-3 py-2">Audit Risk & Bond Status</th>
                          <th className="px-3 py-2 text-center">Progress vs. Time Elapsed</th>
                          <th className="px-3 py-2 text-right">Audit Score / Grade</th>
                        </tr>
                      )
                    ) : reportMode === 'payments' ? (
                      <tr className="bg-slate-50 dark:bg-slate-800/60 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase border-b border-slate-150 dark:border-slate-700/50">
                        <th className="px-3 py-2">Project ID & Title</th>
                        <th className="px-3 py-2">Contractor Certified IPCs</th>
                        <th className="px-3 py-2 text-right">Contractor Unpaid</th>
                        <th className="px-3 py-2 text-right">Consultant Unpaid Invoices</th>
                        <th className="px-3 py-2 text-right">Matured Overdue (&gt;56d)</th>
                      </tr>
                    ) : reportMode === 'bonds' ? (
                      <tr className="bg-slate-50 dark:bg-slate-800/60 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase border-b border-slate-150 dark:border-slate-700/50">
                        <th className="px-3 py-2">Project ID & Title</th>
                        <th className="px-3 py-2">Total Logged Securities</th>
                        <th className="px-3 py-2 text-right">Valid & Active</th>
                        <th className="px-3 py-2 text-right">Expired & Critical</th>
                      </tr>
                    ) : (
                      <tr className="bg-slate-50 dark:bg-slate-800/60 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase border-b border-slate-150 dark:border-slate-700/50">
                        <th className="px-3 py-2">Project ID & Title</th>
                        <th className="px-3 py-2">Supervision Consultant & RE</th>
                        <th className="px-3 py-2 text-right">Staff Mobilization</th>
                        <th className="px-3 py-2 text-right">Workload Input (MM)</th>
                      </tr>
                    )}
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-750 text-xs">
                    {processedProjects.length === 0 ? (
                      <tr>
                        <td colSpan={reportMode === 'payments' ? 5 : 4} className="px-3 py-8 text-center text-slate-400 dark:text-slate-500 font-medium">
                          No active contracts match your filters.
                        </td>
                      </tr>
                    ) : reportMode === 'performance' ? (
                      processedProjects.map((p, pIdx) => {
                        const expiredCount = (p.bonds || []).filter(b => getBondEvaluation(b).isExpired).length;
                        return (
                          <tr key={p.id ? `${p.id}_${pIdx}` : `proj_${pIdx}`} className="hover:bg-slate-50/40 dark:hover:bg-slate-800/25 transition">
                            <td className="px-3 py-2.5">
                              <div className="font-extrabold text-slate-700 dark:text-zinc-200 truncate max-w-[200px]">{p.name}</div>
                              <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">ID: {p.id.substring(0, 10).toUpperCase()}</div>
                            </td>
                            <td className="px-3 py-2.5 space-y-0.5">
                              <div className="text-[10px] font-extrabold text-indigo-600 dark:text-indigo-400 uppercase">
                                🏢 {p.programDirectorate || 'Southern'}
                              </div>
                              <div className="text-[9px] font-bold text-purple-600 dark:text-purple-400 uppercase">
                                📦 {p.pmo || 'PMO 1'}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-black text-slate-700 dark:text-zinc-200">
                              <div className="flex flex-col items-end gap-1">
                                <span className={
                                  (p.physicalProgress || 0) < 15 ? 'text-red-500' :
                                  (p.physicalProgress || 0) < 45 ? 'text-amber-500' : 'text-emerald-500'
                                }>
                                  {(p.physicalProgress || 0).toFixed(2)}%
                                </span>
                                <div className="w-16 bg-slate-100 dark:bg-slate-800 h-1 rounded overflow-hidden">
                                  <div 
                                    className={`h-full ${
                                      (p.physicalProgress || 0) < 15 ? 'bg-red-500' :
                                      (p.physicalProgress || 0) < 45 ? 'bg-amber-500' : 'bg-emerald-500'
                                    }`} 
                                    style={{ width: `${Math.min(100, Math.max(0, p.physicalProgress || 0))}%` }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold text-slate-600 dark:text-zinc-300 font-mono">
                              <div>{(((p.origAmount || 0) * 1_000_000) + ((p.variation || 0) > 10000 ? (p.variation || 0) : ((p.variation || 0) * 1_000_000))).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                              {expiredCount > 0 && (
                                <span className="text-[8px] bg-red-50 text-red-600 dark:bg-rose-950/20 dark:text-rose-400 border border-red-100 dark:border-rose-900/30 px-1 py-0.5 rounded font-black block mt-0.5 max-w-max ml-auto">
                                  ⚠️ {expiredCount} Expired Guarantees
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    ) : reportMode === 'audit' ? (
                      groupType === 'consultant' || auditPerspective === 'consultant' ? (
                        processedProjects.map((p, pIdx) => {
                          const selectedHistId = dossierConsultantMap[p.id];
                          const cAudit = getConsultantAuditMetrics(p, selectedHistId);
                          const prevConsultants = p.supervisionConsultant?.previousConsultants || [];
                          const isExpanded = expandedProjectId === p.id;
                          return (
                            <React.Fragment key={p.id ? `${p.id}_${pIdx}` : `proj_${pIdx}`}>
                              <tr 
                                onClick={() => setExpandedProjectId(isExpanded ? null : p.id)}
                                className="hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20 transition cursor-pointer border-b border-slate-100 dark:border-slate-850"
                              >
                                <td className="px-3 py-2.5">
                                  <div className="font-extrabold text-slate-700 dark:text-zinc-200 truncate max-w-[200px]">{p.name}</div>
                                  <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono flex items-center gap-1">
                                    <span>ID: {p.id.substring(0, 10).toUpperCase()}</span>
                                    <span className="text-indigo-600 dark:text-indigo-400 text-[9px] font-bold">(Click for Consultant Audit Dossier)</span>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 space-y-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <div className="font-bold text-slate-700 dark:text-zinc-200 text-xs truncate max-w-[220px]">
                                      {cAudit.consultantFirm}
                                    </div>
                                    {cAudit.isSole ? (
                                      <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex items-center gap-0.5">
                                        🏢 Sole Consultant
                                      </span>
                                    ) : (
                                      <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800 flex items-center gap-0.5">
                                        🤝 Joint Venture (JV)
                                      </span>
                                    )}
                                    {cAudit.isHistorical ? (
                                      <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                        📜 Predecessor Term
                                      </span>
                                    ) : prevConsultants.length > 0 ? (
                                      <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300">
                                        🟢 Active ({prevConsultants.length} past)
                                      </span>
                                    ) : null}
                                  </div>
                                  {cAudit.isJv && cAudit.jvPartners && (
                                    <div className="text-[8.5px] text-purple-700 dark:text-purple-300 font-semibold truncate max-w-[240px]">
                                      Partners: {cAudit.jvPartners}
                                    </div>
                                  )}
                                  <div className="flex flex-wrap items-center gap-1 text-[9px]">
                                    <span className="text-slate-500 dark:text-slate-400 font-medium">
                                      RE: <strong className="text-slate-700 dark:text-zinc-300">{cAudit.residentEngineer}</strong>
                                    </span>
                                    <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded ${
                                      cAudit.staffingScore >= 15 
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300' 
                                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300'
                                    }`}>
                                      👥 {cAudit.activeKeyStaffCount}/{cAudit.keyStaffCount} Key Staff ({cAudit.mobilizationRatePct}%)
                                    </span>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5">
                                  <div className="flex flex-col items-center gap-1 max-w-[170px] mx-auto">
                                    <div className="flex items-center justify-between w-full text-[9px] font-bold">
                                      <span className="text-slate-400">SLA Response Rate:</span>
                                      <span className={cAudit.slaComplianceRatePct >= 80 ? 'text-emerald-600 font-black' : cAudit.slaComplianceRatePct >= 60 ? 'text-amber-600 font-black' : 'text-rose-600 font-black'}>
                                        {cAudit.slaComplianceRatePct}% ({cAudit.avgTurnaroundDays}d avg)
                                      </span>
                                    </div>
                                    <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                                      <div 
                                        className={`h-full ${cAudit.slaComplianceRatePct >= 80 ? 'bg-emerald-500' : cAudit.slaComplianceRatePct >= 60 ? 'bg-amber-500' : 'bg-rose-500'}`} 
                                        style={{ width: `${Math.min(100, Math.max(0, cAudit.slaComplianceRatePct))}%` }} 
                                      />
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[8.5px] font-bold">
                                      <span className="text-slate-500">{cAudit.submittalsCount} Submittals</span>
                                      {cAudit.overdueSubmittalsCount > 0 && (
                                        <span className="text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 px-1 py-0.2 rounded font-black">
                                          ⚠️ {cAudit.overdueSubmittalsCount} Overdue
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${cAudit.badgeBgColor} ${cAudit.badgeTextColor}`}>
                                      Grade {cAudit.officialGrade}
                                    </span>
                                    <span className="text-sm font-black text-slate-800 dark:text-zinc-100">
                                      {cAudit.totalWeightedScore}%
                                    </span>
                                  </div>
                                  <div className="text-[8.5px] text-slate-400 dark:text-slate-500 font-sans font-bold">{cAudit.officialRatingTitle}</div>
                                </td>
                              </tr>
                              {isExpanded && (
                                <tr className="bg-indigo-50/20 dark:bg-indigo-950/30">
                                  <td colSpan={4} className="p-4 border-t border-b border-indigo-200/60 dark:border-indigo-900/50">
                                    <div className="space-y-4">
                                      {/* Header of Consultant Audit Dossier */}
                                      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 border-b border-indigo-200/60 dark:border-indigo-900/50 pb-2.5">
                                        <div>
                                          <div className="flex items-center gap-2">
                                            <h4 className="text-xs font-black uppercase text-indigo-700 dark:text-indigo-400 flex items-center gap-1.5">
                                              <Award className="w-3.5 h-3.5" /> SUPERVISION CONSULTANT COMPLIANCE & PERFORMANCE AUDIT DOSSIER
                                            </h4>
                                            <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${cAudit.badgeBgColor} ${cAudit.badgeTextColor}`}>
                                              Official Rating: Grade {cAudit.officialGrade} ({cAudit.totalWeightedScore}%)
                                            </span>
                                            {cAudit.isSole ? (
                                              <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex items-center gap-1">
                                                🏢 Sole Consultant Performance Framework
                                              </span>
                                            ) : (
                                              <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800 flex items-center gap-1">
                                                🤝 Joint Venture (JV) Consortium Framework
                                              </span>
                                            )}
                                          </div>
                                          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase mt-0.5">
                                            Supervision Firm: <strong className="text-slate-800 dark:text-zinc-200">{cAudit.consultantFirm}</strong>
                                            {cAudit.isJv && cAudit.jvPartners && (
                                              <span> • Partners: <strong className="text-purple-700 dark:text-purple-300">{cAudit.jvPartners}</strong></span>
                                            )}
                                            <span> • RE: <strong className="text-slate-800 dark:text-zinc-200">{cAudit.residentEngineer}</strong></span>
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                          <span className="text-[9px] bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-bold px-2 py-1 rounded shadow-2xs">
                                            Official Standing: {cAudit.officialStanding}
                                          </span>
                                        </div>
                                      </div>

                                      {/* Consultant Tenure Switcher & Succession Selector Bar */}
                                      {prevConsultants.length > 0 && (
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-150 dark:border-indigo-900/60">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-[10.5px] font-black uppercase text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                                              <Users className="w-3.5 h-3.5" /> Evaluated Firm:
                                            </span>
                                            <span className="text-xs font-black text-slate-800 dark:text-zinc-100">
                                              {cAudit.consultantFirm}
                                            </span>
                                            <span className="text-[9px] px-2 py-0.5 rounded-full font-bold bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                                              {cAudit.isHistorical
                                                ? `Archived Term: ${cAudit.commencementDate || 'Start'} to ${cAudit.handoverDate || 'Archived'}`
                                                : `Active Term: Since ${cAudit.commencementDate || 'Assignment'}`}
                                            </span>
                                          </div>

                                          <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                                              <History className="w-3.5 h-3.5" /> Term:
                                            </span>
                                            <select
                                              value={selectedHistId || 'current'}
                                              onChange={(e) => {
                                                const val = e.target.value;
                                                setDossierConsultantMap(prev => ({
                                                  ...prev,
                                                  [p.id]: val === 'current' ? '' : val
                                                }));
                                              }}
                                              aria-label="Select Evaluated Consultant Term"
                                              className="px-2 py-1 text-xs font-bold rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-zinc-100 shadow-2xs focus:ring-2 focus:ring-indigo-500"
                                            >
                                              <option value="current">
                                                🟢 Active: {p.supervisionConsultant?.firmName || p.consultant} (Since {p.supervisionConsultant?.commencementDate || 'Assignment'})
                                              </option>
                                              {prevConsultants.map((hist) => (
                                                <option key={hist.id} value={hist.id}>
                                                  📜 Predecessor: {hist.firmName} ({hist.commencementDate || 'Start'} — {hist.handoverDate || 'Archived'})
                                                </option>
                                              ))}
                                            </select>
                                          </div>
                                        </div>
                                      )}

                                      {/* Historical Banner Alert when viewing Predecessor */}
                                      {cAudit.isHistorical && (
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs">
                                          <div className="flex items-center gap-2">
                                            <History className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                                            <span className="text-amber-900 dark:text-amber-200 font-medium">
                                              Displaying archived evaluation for predecessor <strong>{cAudit.consultantFirm}</strong> (Tenure: {cAudit.commencementDate || 'Start'} to {cAudit.handoverDate || 'Archived'}). Reason: <em>{cAudit.transitionReason || 'Tenure concluded'}</em>
                                            </span>
                                          </div>
                                          <button
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setDossierConsultantMap(prev => ({ ...prev, [p.id]: '' }));
                                            }}
                                            className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-amber-200/80 hover:bg-amber-300 dark:bg-amber-900 dark:hover:bg-amber-800 text-amber-900 dark:text-amber-100 transition shrink-0 self-start sm:self-auto cursor-pointer"
                                          >
                                            Switch to Active Consultant
                                          </button>
                                        </div>
                                      )}

                                      {/* 5-Dimension Performance Audit Scorecard */}
                                      <div className="space-y-2">
                                        {/* Primary Composite Pillars */}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                          <div className="bg-indigo-50/70 dark:bg-indigo-950/40 p-2.5 rounded-xl border border-indigo-200/80 dark:border-indigo-800/60 flex items-center justify-between">
                                            <div>
                                              <span className="text-[9px] font-black text-indigo-700 dark:text-indigo-300 uppercase block tracking-wider">Submittal SLA Turnaround (50% Pillar)</span>
                                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Submittal log & operational SLA turnaround</span>
                                            </div>
                                            <div className="text-right">
                                              <span className={`text-base font-black ${cAudit.slaScore >= 80 ? 'text-emerald-600' : cAudit.slaScore >= 65 ? 'text-amber-600' : 'text-rose-600'}`}>{cAudit.slaScore.toFixed(1)}%</span>
                                              <span className="text-[9px] text-slate-400 font-bold block">{cAudit.avgTurnaroundDays}d avg turnaround</span>
                                            </div>
                                          </div>

                                          <div className="bg-emerald-50/70 dark:bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-between">
                                            <div>
                                              <span className="text-[9px] font-black text-emerald-700 dark:text-emerald-300 uppercase block tracking-wider">5-Dimension Matrix Score (50% Pillar)</span>
                                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Reflects all 5 supervision criteria dimensions</span>
                                            </div>
                                            <div className="text-right">
                                              <span className={`text-base font-black ${cAudit.fiveDimEval.fiveDimScore >= 80 ? 'text-emerald-600' : cAudit.fiveDimEval.fiveDimScore >= 65 ? 'text-amber-600' : 'text-rose-600'}`}>{cAudit.fiveDimEval.fiveDimScore.toFixed(1)}%</span>
                                              <span className="text-[9px] text-slate-400 font-bold block">105 Criteria Audit</span>
                                            </div>
                                          </div>
                                        </div>

                                        {/* All 5 Dimensions Breakdown */}
                                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-1">
                                            <span className="text-[8px] font-bold text-slate-400 block uppercase truncate" title="Dimension A: Quality Control Supervision">Dim A: Quality Control</span>
                                            <div className="flex items-baseline justify-between">
                                              <span className="text-xs font-black text-slate-800 dark:text-zinc-200">{cAudit.dimensionBreakdown?.A?.percentage || 0}%</span>
                                              <span className="text-[8px] text-slate-400 font-bold">{cAudit.dimensionBreakdown?.A?.earned || 0}/35</span>
                                            </div>
                                            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1 rounded overflow-hidden">
                                              <div className="bg-emerald-500 h-full" style={{ width: `${cAudit.dimensionBreakdown?.A?.percentage || 0}%` }} />
                                            </div>
                                          </div>

                                          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-1">
                                            <span className="text-[8px] font-bold text-slate-400 block uppercase truncate" title="Dimension B: Progress Monitoring & Workmanship">Dim B: Progress & Work</span>
                                            <div className="flex items-baseline justify-between">
                                              <span className="text-xs font-black text-slate-800 dark:text-zinc-200">{cAudit.dimensionBreakdown?.B?.percentage || 0}%</span>
                                              <span className="text-[8px] text-slate-400 font-bold">{cAudit.dimensionBreakdown?.B?.earned || 0}/20</span>
                                            </div>
                                            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1 rounded overflow-hidden">
                                              <div className="bg-indigo-500 h-full" style={{ width: `${cAudit.dimensionBreakdown?.B?.percentage || 0}%` }} />
                                            </div>
                                          </div>

                                          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-1">
                                            <span className="text-[8px] font-bold text-slate-400 block uppercase truncate" title="Dimension C: Contract Admin & Claims">Dim C: Contract Admin</span>
                                            <div className="flex items-baseline justify-between">
                                              <span className="text-xs font-black text-slate-800 dark:text-zinc-200">{cAudit.dimensionBreakdown?.C?.percentage || 0}%</span>
                                              <span className="text-[8px] text-slate-400 font-bold">{cAudit.dimensionBreakdown?.C?.earned || 0}/20</span>
                                            </div>
                                            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1 rounded overflow-hidden">
                                              <div className="bg-purple-500 h-full" style={{ width: `${cAudit.dimensionBreakdown?.C?.percentage || 0}%` }} />
                                            </div>
                                          </div>

                                          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-1">
                                            <span className="text-[8px] font-bold text-slate-400 block uppercase truncate" title="Dimension D: Key Personnel Staffing">Dim D: Key Staffing</span>
                                            <div className="flex items-baseline justify-between">
                                              <span className="text-xs font-black text-slate-800 dark:text-zinc-200">{cAudit.dimensionBreakdown?.D?.percentage || 0}%</span>
                                              <span className="text-[8px] text-slate-400 font-bold">{cAudit.dimensionBreakdown?.D?.earned || 0}/15</span>
                                            </div>
                                            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1 rounded overflow-hidden">
                                              <div className="bg-teal-500 h-full" style={{ width: `${cAudit.dimensionBreakdown?.D?.percentage || 0}%` }} />
                                            </div>
                                          </div>

                                          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-1">
                                            <span className="text-[8px] font-bold text-slate-400 block uppercase truncate" title="Dimension E: Financial Control & IPC Reporting">Dim E: Financial & IPC</span>
                                            <div className="flex items-baseline justify-between">
                                              <span className="text-xs font-black text-slate-800 dark:text-zinc-200">{cAudit.dimensionBreakdown?.E?.percentage || 0}%</span>
                                              <span className="text-[8px] text-slate-400 font-bold">{cAudit.dimensionBreakdown?.E?.earned || 0}/10</span>
                                            </div>
                                            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1 rounded overflow-hidden">
                                              <div className="bg-blue-500 h-full" style={{ width: `${cAudit.dimensionBreakdown?.E?.percentage || 0}%` }} />
                                            </div>
                                          </div>
                                          </div>
                                        </div>

                                        {/* Overrun, Elapsed Time & FIDIC Oversight Strip */}
                                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                                          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 space-y-0.5">
                                            <span className="text-[8px] font-bold text-slate-400 uppercase block">Cost Overrun Oversight</span>
                                            <div className="flex items-baseline justify-between font-mono">
                                              <span className="text-xs font-black text-slate-800 dark:text-zinc-100">+{cAudit.costOverrunPct.toFixed(1)}%</span>
                                              <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400">{cAudit.costOverrunScorePct}% score</span>
                                            </div>
                                            <div className="text-[8px] text-slate-400">Ex-VAT, PA &amp; approved VOs</div>
                                          </div>
                                          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 space-y-0.5">
                                            <span className="text-[8px] font-bold text-slate-400 uppercase block">Time Overrun Control</span>
                                            <div className="flex items-baseline justify-between font-mono">
                                              <span className="text-xs font-black text-slate-800 dark:text-zinc-100">+{cAudit.timeOverrunPct.toFixed(1)}%</span>
                                              <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400">{cAudit.timeOverrunScorePct}% score</span>
                                            </div>
                                            <div className="text-[8px] text-slate-400">Approved EOT excluded</div>
                                          </div>
                                          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 space-y-0.5">
                                            <span className="text-[8px] font-bold text-slate-400 uppercase block">Elapsed Time vs Progress</span>
                                            <div className="flex items-baseline justify-between font-mono">
                                              <span className="text-xs font-black text-slate-800 dark:text-zinc-100">{cAudit.elapsedTimePct.toFixed(1)}%</span>
                                              <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400">{cAudit.elapsedPaceRatioPct}% pace</span>
                                            </div>
                                            <div className="text-[8px] text-slate-400">Progress / elapsed rev. dur.</div>
                                          </div>
                                          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 space-y-0.5">
                                            <span className="text-[8px] font-bold text-slate-400 uppercase block">FIDIC Compliance Index</span>
                                            <div className="flex items-baseline justify-between font-mono">
                                              <span className="text-xs font-black text-slate-800 dark:text-zinc-100">{cAudit.fidicComplianceScore.toFixed(1)}%</span>
                                              <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400">60% 5-Dim / 40% Cl.</span>
                                            </div>
                                            <div className="text-[8px] text-slate-400">Cl. 3, 5.2, 7.3, 14.6 &amp; 20.1</div>
                                          </div>
                                        </div>

                                        {/* Detailed Cards: FIDIC Obligations & Submittal Performance Breakdown */}
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {/* FIDIC Consultant Obligations Matrix */}
                                        <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 shadow-2xs space-y-2.5">
                                          <div className="flex justify-between items-center pb-1 border-b border-slate-100 dark:border-slate-800">
                                            <span className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider flex items-center gap-1">
                                              📜 FIDIC 2017 Consultant Statutory Obligations Matrix
                                            </span>
                                            <span className="text-[9px] font-mono font-bold text-slate-500">
                                              Score: {cAudit.totalWeightedScore}%
                                            </span>
                                          </div>

                                          <div className="space-y-2">
                                            {cAudit.clauses.map((o, oIdx) => (
                                              <div key={o.id ? `${o.id}_${oIdx}` : `o_${oIdx}`} className="space-y-0.5 bg-slate-50/50 dark:bg-slate-850/40 p-2 rounded-lg border border-slate-150/60 dark:border-slate-800/60">
                                                <div className="flex justify-between items-center text-[9.5px] font-bold">
                                                  <span className="text-slate-800 dark:text-zinc-200">
                                                    {o.title}
                                                  </span>
                                                  <span className={`text-[8.5px] font-black uppercase px-1.5 py-0.2 rounded ${
                                                    o.rating === 'Compliant' 
                                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400' 
                                                      : o.rating === 'Minor Deficiency'
                                                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400'
                                                      : 'bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400'
                                                  }`}>
                                                    {o.rating} ({o.score}%)
                                                  </span>
                                                </div>
                                                <p className="text-[9px] text-slate-500 dark:text-slate-400 leading-relaxed font-sans">
                                                  {o.details}
                                                </p>
                                              </div>
                                            ))}
                                          </div>
                                        </div>

                                        {/* Submittal SLA Performance & Auditor Recommendations */}
                                        <div className="space-y-3">
                                          {/* Submittal Category Turnaround Breakdown */}
                                          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 shadow-2xs space-y-2">
                                            <div className="flex justify-between items-center pb-1 border-b border-slate-100 dark:border-slate-800">
                                              <span className="text-[10px] font-black text-teal-600 dark:text-teal-400 uppercase tracking-wider flex items-center gap-1">
                                                ⏱️ RFI & Submittal Processing Turnaround vs Targets
                                              </span>
                                              <span className="text-[9px] font-bold text-slate-500">
                                                Overall: {cAudit.slaComplianceRatePct}% on-time
                                              </span>
                                            </div>

                                            <div className="grid grid-cols-2 gap-2 text-[9.5px]">
                                              {cAudit.submittalBreakdown.map((sb, sbIdx) => (
                                                <div key={sb.type ? `${sb.type}_${sbIdx}` : `sb_${sbIdx}`} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-850 border border-slate-150/60 dark:border-slate-800">
                                                  <div className="font-bold text-slate-700 dark:text-zinc-300 truncate">{sb.type}</div>
                                                  <div className="text-[11px] font-extrabold text-indigo-600 dark:text-indigo-400 mt-0.5">
                                                    {sb.avgDays}d avg <span className="text-[9px] text-slate-400 font-normal">({sb.onTimePct}% on-time)</span>
                                                  </div>
                                                </div>
                                              ))}
                                            </div>
                                          </div>

                                          {/* Formal Auditor Recommendation Callout */}
                                          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-indigo-150 dark:border-indigo-900/40 shadow-2xs space-y-1.5">
                                            <div className="flex items-center gap-1.5 text-[10px] font-black text-indigo-700 dark:text-indigo-400 uppercase tracking-wider">
                                              <ShieldCheck className="w-3 h-3 text-indigo-600" /> Official Auditor Recommendation & Standing
                                            </div>
                                            <p className="text-[9.5px] text-slate-600 dark:text-zinc-300 leading-relaxed font-sans">
                                              {cAudit.officialRecommendation}
                                            </p>
                                          </div>
                                        </div>
                                      </div>

                                      {/* Consultant Succession & Historical Evaluation Track Record Table */}
                                      {prevConsultants.length > 0 && (
                                        <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 shadow-2xs space-y-2.5">
                                          <div className="flex justify-between items-center pb-1.5 border-b border-indigo-100 dark:border-indigo-900/40">
                                            <span className="text-[10.5px] font-black text-indigo-700 dark:text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                                              📜 Consultant Succession & Historical Evaluation Track Record ({prevConsultants.length + 1} Total Tenures)
                                            </span>
                                            <span className="text-[9px] font-bold text-slate-500">
                                              Preserved tenure evaluations and historical audit metrics
                                            </span>
                                          </div>

                                          <div className="overflow-x-auto">
                                            <table className="w-full text-[9.5px] text-left">
                                              <thead>
                                                <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200/60 dark:border-slate-800">
                                                  <th className="p-2">Tenure Status</th>
                                                  <th className="p-2">Supervision Firm & RE</th>
                                                  <th className="p-2">Service Period</th>
                                                  <th className="p-2">Evaluation Grade & Score</th>
                                                  <th className="p-2">SLA On-Time %</th>
                                                  <th className="p-2">Transition Reason / Notes</th>
                                                  <th className="p-2 text-right">Dossier Action</th>
                                                </tr>
                                              </thead>
                                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                                {/* Active Consultant Row */}
                                                <tr className={`${!cAudit.isHistorical ? 'bg-indigo-50/40 dark:bg-indigo-950/40 font-bold' : 'hover:bg-slate-50 dark:hover:bg-slate-850'}`}>
                                                  <td className="p-2">
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[8.5px] font-black bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                                      🟢 Active Tenure
                                                    </span>
                                                  </td>
                                                  <td className="p-2">
                                                    <div className="font-extrabold text-slate-800 dark:text-zinc-100">{p.supervisionConsultant?.firmName || p.consultant}</div>
                                                    <div className="text-[8.5px] text-slate-400">RE: {p.supervisionConsultant?.residentEngineerName || 'Field Assigned'}</div>
                                                  </td>
                                                  <td className="p-2 font-mono text-slate-600 dark:text-slate-300">
                                                    Since {p.supervisionConsultant?.commencementDate || 'Assignment'}
                                                  </td>
                                                  <td className="p-2">
                                                    <span className="font-extrabold text-indigo-600 dark:text-indigo-400">
                                                      Grade {getConsultantAuditMetrics(p).officialGrade} ({getConsultantAuditMetrics(p).totalWeightedScore}%)
                                                    </span>
                                                  </td>
                                                  <td className="p-2 font-mono text-slate-700 dark:text-slate-300">
                                                    {getConsultantAuditMetrics(p).slaComplianceRatePct}%
                                                  </td>
                                                  <td className="p-2 text-slate-500 dark:text-slate-400 italic">
                                                    Currently incumbent supervision consultant.
                                                  </td>
                                                  <td className="p-2 text-right">
                                                    <button
                                                      onClick={(e) => {
                                                        e.stopPropagation();
                                                        setDossierConsultantMap(prev => ({ ...prev, [p.id]: '' }));
                                                      }}
                                                      className={`px-2 py-1 rounded text-[9px] font-bold transition cursor-pointer ${
                                                        !cAudit.isHistorical 
                                                          ? 'bg-indigo-600 text-white shadow-2xs' 
                                                          : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                                                      }`}
                                                    >
                                                      {!cAudit.isHistorical ? 'Active in View' : 'View Audit'}
                                                    </button>
                                                  </td>
                                                </tr>

                                                {/* Predecessors Rows */}
                                                {prevConsultants.map((hist, hIdx) => {
                                                  const isHistSelected = selectedHistId === hist.id;
                                                  const histAudit = getConsultantAuditMetrics(p, hist.id);
                                                  return (
                                                    <tr key={hist.id || `hist_${hIdx}`} className={`${isHistSelected ? 'bg-amber-50/50 dark:bg-amber-950/40 font-bold' : 'hover:bg-slate-50 dark:hover:bg-slate-850'}`}>
                                                      <td className="p-2">
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[8.5px] font-black bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                                          📜 Term #{prevConsultants.length - hIdx}
                                                        </span>
                                                      </td>
                                                      <td className="p-2">
                                                        <div className="font-extrabold text-slate-800 dark:text-zinc-100">{hist.firmName}</div>
                                                        <div className="text-[8.5px] text-slate-400">RE: {hist.residentEngineerName || 'Field Assigned'}</div>
                                                      </td>
                                                      <td className="p-2 font-mono text-slate-600 dark:text-slate-300">
                                                        {hist.commencementDate || 'Start'} → {hist.handoverDate || 'Archived'}
                                                      </td>
                                                      <td className="p-2">
                                                        <span className="font-extrabold text-amber-700 dark:text-amber-400">
                                                          Grade {histAudit.officialGrade} ({histAudit.totalWeightedScore}%)
                                                        </span>
                                                      </td>
                                                      <td className="p-2 font-mono text-slate-700 dark:text-slate-300">
                                                        {histAudit.slaComplianceRatePct}%
                                                      </td>
                                                      <td className="p-2 text-slate-500 dark:text-slate-400 text-[8.5px]">
                                                        {hist.reasonForTransition || hist.transitionReason || 'Contract completed / handed over.'}
                                                      </td>
                                                      <td className="p-2 text-right">
                                                        <button
                                                          onClick={(e) => {
                                                            e.stopPropagation();
                                                            setDossierConsultantMap(prev => ({ ...prev, [p.id]: hist.id }));
                                                          }}
                                                          className={`px-2 py-1 rounded text-[9px] font-bold transition cursor-pointer ${
                                                            isHistSelected 
                                                              ? 'bg-amber-600 text-white shadow-2xs' 
                                                              : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                                                          }`}
                                                        >
                                                          {isHistSelected ? 'Active in View' : 'View Audit'}
                                                        </button>
                                                      </td>
                                                    </tr>
                                                  );
                                                })}
                                              </tbody>
                                            </table>
                                          </div>
                                        </div>
                                      )}

                                      {/* Key Personnel Staffing Roster for Evaluated Consultant */}
                                      <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 shadow-2xs space-y-2">
                                        <div className="flex justify-between items-center pb-1 border-b border-slate-100 dark:border-slate-800">
                                          <span className="text-[10px] font-black text-slate-700 dark:text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                                            👥 Supervision Consultant Field Deployment Team ({cAudit.consultantFirm})
                                          </span>
                                          <span className="text-[9px] font-bold text-slate-500">
                                            {cAudit.activeStaff} Active / {cAudit.totalStaff} Assigned Staff
                                          </span>
                                        </div>
                                        {cAudit.totalStaff > 0 ? (
                                          <div className="flex flex-wrap gap-1.5 pt-1">
                                            {((cAudit.isHistorical 
                                              ? prevConsultants.find(h => h.id === selectedHistId)?.personnel 
                                              : p.supervisionConsultant?.personnel) || []).map((person, pIdx) => (
                                              <span key={`${p.id}_cpers_${person.id || pIdx}_${pIdx}`} className="inline-flex items-center gap-1.5 text-[8.5px] px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium border border-slate-200/50 dark:border-slate-700/50">
                                                <span className={`w-1.5 h-1.5 rounded-full ${person.status === 'Active' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                                                <strong className="font-bold text-slate-900 dark:text-zinc-100">{person.position}:</strong> {person.name} ({person.assignmentDate || 'Assigned'})
                                              </span>
                                            ))}
                                          </div>
                                        ) : (
                                          <div className="text-[9px] text-slate-400 italic">No key personnel deployment records logged for this tenure.</div>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })
                      ) : (
                        processedProjects.map((p, pIdx) => {
                          const audit = getAuditMetrics(p);
                          const isExpanded = expandedProjectId === p.id;
                          return (
                            <React.Fragment key={p.id ? `${p.id}_${pIdx}` : `proj_${pIdx}`}>
                              <tr 
                                onClick={() => setExpandedProjectId(isExpanded ? null : p.id)}
                                className="hover:bg-slate-50/40 dark:hover:bg-slate-800/25 transition cursor-pointer border-b border-slate-100 dark:border-slate-850"
                              >
                                <td className="px-3 py-2.5">
                                  <div className="font-extrabold text-slate-700 dark:text-zinc-200 truncate max-w-[200px]">{p.name}</div>
                                  <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono flex items-center gap-1">
                                    <span>ID: {p.id.substring(0, 10).toUpperCase()}</span>
                                    <span className="text-indigo-500 text-[9px] font-bold">(Click for FIDIC Audit)</span>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 space-y-1">
                                  <div className="flex flex-wrap gap-1">
                                    {audit.expiredBondsCount > 0 ? (
                                      <span className="text-[8px] font-black uppercase bg-red-50 text-red-600 dark:bg-red-950/20 dark:text-red-400 px-1.5 py-0.5 rounded border border-red-100 dark:border-red-900/30">
                                        ⚠️ {audit.expiredBondsCount} Expired Bonds
                                      </span>
                                    ) : (
                                      <span className="text-[8px] font-bold uppercase bg-emerald-50 text-emerald-600 dark:bg-emerald-950/20 dark:text-emerald-400 px-1.5 py-0.5 rounded">
                                        ✓ Guarantees Valid
                                      </span>
                                    )}
                                    
                                    {audit.scheduleStatus === 'Critical' && (
                                      <span className="text-[8px] font-black uppercase bg-red-50 text-red-600 dark:bg-red-950/20 dark:text-red-400 px-1.5 py-0.5 rounded border border-red-100 dark:border-red-900/30">
                                        ⏳ Critical Delay
                                      </span>
                                    )}
                                    {audit.scheduleStatus === 'Warning' && (
                                      <span className="text-[8px] font-black uppercase bg-amber-50 text-amber-600 dark:bg-amber-950/20 dark:text-amber-400 px-1.5 py-0.5 rounded border border-amber-100 dark:border-amber-900/30">
                                        ⏳ Slip Warning
                                      </span>
                                    )}
                                    {audit.scheduleStatus === 'Compliant' && (
                                      <span className="text-[8px] font-bold uppercase bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-400 px-1.5 py-0.5 rounded">
                                        ✓ On Track
                                      </span>
                                    )}
    
                                    {audit.activeRisksCount > 0 && (
                                      <span className="text-[8px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 px-1.5 py-0.5 rounded">
                                        🔥 {audit.activeRisksCount} Active Risks
                                      </span>
                                    )}
    
                                    {audit.timeOverrunPct > 0 && (
                                      <span className="text-[8px] font-black uppercase bg-rose-50 text-rose-600 dark:bg-rose-950/20 dark:text-rose-400 px-1.5 py-0.5 rounded border border-rose-100 dark:border-rose-900/30">
                                        ⏱️ {audit.timeOverrunPct.toFixed(2)}% EOT Overrun
                                      </span>
                                    )}
                                    <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded border ${
                                      audit.CPI >= 1.0 
                                        ? 'bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-950/20 dark:text-emerald-400' 
                                        : 'bg-rose-50 text-rose-600 border-rose-100 dark:bg-rose-950/20 dark:text-rose-400'
                                    }`}>
                                      CPI: {audit.CPI.toFixed(3)}
                                    </span>
                                    <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded border ${
                                      audit.SPI >= 1.0 
                                        ? 'bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-950/20 dark:text-emerald-400' 
                                        : 'bg-rose-50 text-rose-600 border-rose-100 dark:bg-rose-950/20 dark:text-rose-400'
                                    }`}>
                                      SPI: {audit.SPI.toFixed(3)}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5">
                                  <div className="flex flex-col gap-1 max-w-[150px] mx-auto">
                                    <div className="flex items-center justify-between text-[9px] font-bold">
                                      <span className="text-slate-400">Progress:</span>
                                      <span className="text-slate-700 dark:text-zinc-300">{(p.physicalProgress || 0).toFixed(2)}%</span>
                                    </div>
                                    <div className="w-full bg-slate-100 dark:bg-slate-800 h-1 rounded overflow-hidden">
                                      <div className="bg-emerald-500 h-full" style={{ width: `${Math.min(100, Math.max(0, p.physicalProgress || 0))}%` }} />
                                    </div>
    
                                    <div className="flex items-center justify-between text-[9px] font-bold">
                                      <span className="text-slate-400">Time Elapsed:</span>
                                      <span className="text-slate-700 dark:text-zinc-300">{audit.timeElapsedPct.toFixed(2)}%</span>
                                    </div>
                                    <div className="w-full bg-slate-100 dark:bg-slate-800 h-1 rounded overflow-hidden">
                                      <div className="bg-indigo-500 h-full" style={{ width: `${Math.min(100, Math.max(0, audit.timeElapsedPct))}%` }} />
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${audit.bgColor} ${audit.textColor}`}>
                                      Grade {audit.ratingCode}
                                    </span>
                                    <span className="text-sm font-black text-slate-800 dark:text-zinc-100">
                                      {audit.complianceScore}%
                                    </span>
                                  </div>
                                  <div className="text-[8.5px] text-slate-400 dark:text-slate-500 font-sans font-bold">{audit.ratingClass}</div>
                                </td>
                              </tr>
                              {isExpanded && (
                                <tr className="bg-slate-50/70 dark:bg-slate-900/60">
                                  <td colSpan={4} className="p-4 border-t border-b border-slate-200 dark:border-slate-800">
                                    <div className="space-y-4">
                                      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 border-b border-slate-250 dark:border-slate-800 pb-2">
                                        <div>
                                          <div className="flex items-center gap-2">
                                            <h4 className="text-xs font-black uppercase text-indigo-600 dark:text-indigo-400">
                                              PROJECT CONTRACTOR COMPLIANCE & PERFORMANCE AUDIT
                                            </h4>
                                            <span className={`text-[9.5px] font-black px-2 py-0.5 rounded-full ${audit.bgColor} ${audit.textColor}`}>
                                              Grade {audit.ratingCode} ({audit.complianceScore}%)
                                            </span>
                                          </div>
                                          <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase mt-0.5">
                                            Contractor: {p.contractor || 'N/A'} • Scope: {p.lengthKm} km • Contract: FIDIC 2017 {p.contractType === 'DB' ? 'Yellow Book (Design-Build)' : 'Red Book (Design-Bid-Build)'}
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="text-[9px] bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-150 dark:border-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-bold px-2 py-0.5 rounded">
                                            {audit.totalWeightsSum}% Total Criteria Weight
                                          </span>
                                          <span className={`text-[9px] font-bold px-2 py-0.5 rounded ${
                                            audit.complianceScore >= 75 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800/40' :
                                            audit.complianceScore >= 60 ? 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800/40' :
                                            'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-800/40'
                                          }`}>
                                            {audit.ratingClass}
                                          </span>
                                        </div>
                                      </div>

                                      {/* Full 6-Group Specialist Contractor Evaluation Output */}
                                      {audit.specialistAudit && (
                                        <SpecialistContractorAuditPanel
                                          audit={audit.specialistAudit}
                                          theme="light"
                                        />
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })
                      )
                    ) : reportMode === 'payments' ? (
                      processedProjects.map((p, pIdx) => {
                        const m = getProjectPaymentMetrics(p);
                        const cM = getProjectConsultantPaymentMetrics(p);
                        const isExpanded = expandedProjectId === p.id;
                        const today = new Date();
                        return (
                          <React.Fragment key={p.id ? `${p.id}_${pIdx}` : `proj_${pIdx}`}>
                            <tr 
                              onClick={() => setExpandedProjectId(isExpanded ? null : p.id)}
                              className="hover:bg-slate-50/40 dark:hover:bg-slate-800/25 transition cursor-pointer border-b border-slate-100 dark:border-slate-850"
                            >
                              <td className="px-3 py-2.5">
                                <div className="font-extrabold text-slate-700 dark:text-zinc-200 truncate max-w-[200px]">{p.name}</div>
                                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono flex items-center gap-1">
                                  <span>ID: {p.id.substring(0, 10).toUpperCase()}</span>
                                  <span className="text-indigo-500 text-[9px] font-bold">(Click for IPC & Consultant Invoices)</span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 space-y-1">
                                <div className="flex flex-col gap-0.5">
                                  <div className="text-[10px] font-bold text-slate-600 dark:text-zinc-300">
                                    ETB: <span className="font-mono font-extrabold">{formatAccounting(m.certEtb, '')}</span>
                                  </div>
                                  {m.certUsd > 0 && (
                                    <div className="text-[10px] font-bold text-slate-600 dark:text-zinc-300">
                                      USD: <span className="font-mono font-extrabold">${formatAccounting(m.certUsd, '')}</span>
                                    </div>
                                  )}
                                  <div className="text-[8.5px] text-slate-450 dark:text-slate-400 font-medium font-sans">
                                    Combined: ETB {m.combinedCertified.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono">
                                {m.combinedUnpaid > 0 ? (
                                  <div className="flex flex-col items-end gap-0.5">
                                    <div className="text-[10px] font-extrabold text-amber-600 dark:text-amber-400">
                                      ETB {formatAccounting(m.unpaidEtb, '')}
                                    </div>
                                    {m.unpaidUsd > 0 && (
                                      <div className="text-[10px] font-extrabold text-amber-600 dark:text-amber-400">
                                        USD ${formatAccounting(m.unpaidUsd, '')}
                                      </div>
                                    )}
                                    <span className="text-[8px] bg-amber-50 text-amber-750 dark:bg-amber-950/20 dark:text-amber-400 border border-amber-100 dark:border-amber-900/30 px-1 py-0.5 rounded font-black mt-0.5">
                                      ⏳ {m.unpaidIpcs} Pending IPCs
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 px-2 py-0.5 rounded">
                                    Fully Paid
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono">
                                {cM.unpaidCount > 0 ? (
                                  <div className="flex flex-col items-end gap-0.5">
                                    <div className="text-[10px] font-extrabold text-purple-700 dark:text-purple-400">
                                      ETB {formatAccounting(cM.unpaidNetEtb, '')}
                                    </div>
                                    {cM.hasUsdPayments && cM.unpaidUsd > 0 && (
                                      <div className="text-[10px] font-extrabold text-purple-700 dark:text-purple-400">
                                        USD ${formatAccounting(cM.unpaidUsd, '')}
                                      </div>
                                    )}
                                    <span className="text-[8px] bg-purple-50 text-purple-750 dark:bg-purple-950/30 dark:text-purple-300 border border-purple-200 dark:border-purple-800/40 px-1.5 py-0.5 rounded font-black mt-0.5">
                                      ⏳ {cM.unpaidCount} Unpaid Inv{cM.unpaidCount > 1 ? 's' : ''}
                                    </span>
                                    <div className="text-[8px] text-slate-500 dark:text-slate-400 font-medium font-sans truncate max-w-[150px]" title={cM.consultantFirm}>
                                      {cM.consultantFirm}
                                    </div>
                                  </div>
                                ) : cM.totalInvoicesCount > 0 ? (
                                  <div className="flex flex-col items-end gap-0.5">
                                    <span className="text-[9.5px] font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 px-2 py-0.5 rounded">
                                      Fully Paid ({cM.totalInvoicesCount} Invs)
                                    </span>
                                    <div className="text-[8px] text-slate-400 font-sans truncate max-w-[150px]">
                                      {cM.consultantFirm}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-end gap-0.5">
                                    <span className="text-[9.5px] font-bold text-slate-400">
                                      0 Invoices
                                    </span>
                                    <div className="text-[8px] text-slate-400 font-sans truncate max-w-[150px]">
                                      {cM.consultantFirm}
                                    </div>
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono">
                                {(() => {
                                  const isMatured = m.combinedMatured > 0 || m.maturedEtb > 0 || m.maturedUsd > 0 || m.maturedIpcsCount > 0;

                                  if (isMatured) {
                                    return (
                                      <div className="flex flex-col items-end gap-0.5">
                                        <div className="text-[10px] font-extrabold text-red-600 dark:text-rose-400">
                                          ETB {formatAccounting(m.maturedEtb, '')}
                                        </div>
                                        {m.maturedUsd > 0 && (
                                          <div className="text-[10px] font-extrabold text-red-600 dark:text-rose-400">
                                            USD ${formatAccounting(m.maturedUsd, '')}
                                          </div>
                                        )}
                                        <span className="text-[8px] bg-red-50 text-red-600 dark:bg-rose-950/20 dark:text-rose-400 border border-red-100 dark:border-red-900/30 px-1 py-0.5 rounded font-black mt-0.5">
                                          ⚠️ {m.maturedIpcsCount} Overdue (&gt;56d)
                                        </span>
                                      </div>
                                    );
                                  }
                                  return (
                                    <span className="text-[10px] font-bold text-slate-400">
                                      ETB 0.00
                                    </span>
                                  );
                                })()}
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr className="bg-slate-50/70 dark:bg-slate-900/60">
                                <td colSpan={5} className="p-4 border-t border-b border-slate-200 dark:border-slate-800">
                                  <div className="space-y-5">
                                    {/* SECTION 1: Contractor IPC Tracker Ledger */}
                                    <div className="space-y-3">
                                      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 border-b border-slate-250 dark:border-slate-800 pb-2">
                                        <div>
                                          <h4 className="text-xs font-black uppercase text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                                            <DollarSign className="w-3.5 h-3.5" /> Contractor Interim Payment Certificate (IPC) Tracker Ledger
                                          </h4>
                                          <p className="text-[10px] text-slate-450 dark:text-slate-500 font-bold uppercase mt-0.5">
                                            Contractor: {p.contractor || 'N/A'} • Exchange Rate: 1 USD = {p.usdExchangeRate || 28.0} ETB
                                          </p>
                                        </div>
                                        <span className="text-[9px] bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold px-2 py-1 rounded">
                                          Total IPCs: {m.totalIpcs} ({m.paidIpcs} Paid, {m.unpaidIpcs} Outstanding)
                                        </span>
                                      </div>

                                      {/* Detailed IPC List */}
                                      {(p.ipcTracker || []).length === 0 ? (
                                        <div className="text-center py-4 text-slate-400 dark:text-slate-500 text-2xs font-medium">
                                          No Interim Payment Certificates have been submitted or tracked for this project.
                                        </div>
                                      ) : (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                          {(p.ipcTracker || []).map((ipc, ipcIdx) => {
                                            const isEtbUnpaid = (ipc.statusEtb || ipc.status) === 'Unpaid';
                                            const isUsdUnpaid = (ipc.statusUsd || ipc.status) === 'Unpaid';
                                            const isUnpaid = isEtbUnpaid || isUsdUnpaid;
                                            
                                            let ageDays = 0;
                                            let isMaturedOverdue = false;
                                            if (ipc.submissionDate) {
                                              const subDate = new Date(ipc.submissionDate);
                                              if (!isNaN(subDate.getTime())) {
                                                ageDays = Math.floor((today.getTime() - subDate.getTime()) / (1000 * 60 * 60 * 24));
                                                if (ageDays > 56 && isUnpaid) {
                                                  isMaturedOverdue = true;
                                                }
                                              }
                                            }

                                            return (
                                              <div 
                                                key={`${p.id}_ipc_${ipc.id || ipcIdx}_${ipcIdx}`} 
                                                className={`p-3 rounded-xl border flex flex-col justify-between gap-2 transition-all ${
                                                  isMaturedOverdue 
                                                    ? 'bg-rose-50/20 dark:bg-rose-950/10 border-rose-150 dark:border-rose-900/30' 
                                                    : isUnpaid
                                                    ? 'bg-amber-50/10 dark:bg-amber-950/5 border-amber-150 dark:border-amber-900/20'
                                                    : 'bg-white dark:bg-slate-900 border-slate-150 dark:border-slate-800'
                                                }`}
                                              >
                                                <div className="flex items-start justify-between gap-1.5">
                                                  <div>
                                                    <span className="text-[10px] font-black uppercase text-slate-700 dark:text-zinc-200">
                                                      {ipc.paymentNo}
                                                    </span>
                                                    <span className="text-[9px] text-slate-400 dark:text-slate-500 block">
                                                      Contractor Submitted: {ipc.submissionDate || 'N/A'} {ipc.submissionDate && `(${ageDays}d elapsed)`}
                                                    </span>
                                                    {ipc.certificationDate && (
                                                      <span className="text-[9px] text-indigo-500 dark:text-indigo-400 block font-mono">
                                                        Engineer Certified: {ipc.certificationDate}
                                                      </span>
                                                    )}
                                                    {ipc.paymentDate && (
                                                      <span className="text-[9px] text-emerald-600 dark:text-emerald-400 block font-mono">
                                                        Disbursed / Paid: {ipc.paymentDate}
                                                      </span>
                                                    )}
                                                  </div>
                                                  <div className="flex flex-col items-end gap-1">
                                                    {isMaturedOverdue ? (
                                                      <span className="text-[8px] font-black bg-red-600 text-white px-1.5 py-0.5 rounded border border-red-700 animate-pulse">
                                                        ⚠️ OVERDUE MATURED CLAIM ({ageDays}d)
                                                      </span>
                                                    ) : isUnpaid ? (
                                                      <span className="text-[8px] font-black bg-amber-500 text-white px-1.5 py-0.5 rounded">
                                                        ⏳ PENDING PAYMENT ({ageDays}d)
                                                      </span>
                                                    ) : (
                                                      <span className="text-[8px] font-extrabold bg-emerald-500 text-white px-1.5 py-0.5 rounded">
                                                        ✓ PAID
                                                      </span>
                                                    )}
                                                  </div>
                                                </div>

                                                <div className="grid grid-cols-2 gap-2 border-t border-slate-100 dark:border-slate-800/80 pt-2 text-[10px]">
                                                  <div>
                                                    <span className="text-slate-400 block text-[8px] uppercase font-bold">Certified ETB</span>
                                                    <span className="font-mono font-extrabold text-slate-700 dark:text-zinc-300 font-sans">
                                                      {formatAccounting(ipc.certifiedEtb || 0, '')}
                                                    </span>
                                                    <span className={`text-[8px] font-bold block ${isEtbUnpaid ? 'text-amber-600' : 'text-emerald-600'}`}>
                                                      {isEtbUnpaid ? 'Unpaid' : 'Paid'}
                                                    </span>
                                                  </div>
                                                  {(ipc.certifiedUsd || 0) > 0 ? (
                                                    <div>
                                                      <span className="text-slate-400 block text-[8px] uppercase font-bold">Certified USD</span>
                                                      <span className="font-mono font-extrabold text-slate-700 dark:text-zinc-300 font-sans">
                                                        ${formatAccounting(ipc.certifiedUsd || 0, '')}
                                                      </span>
                                                      <span className={`text-[8px] font-bold block ${isUsdUnpaid ? 'text-amber-600' : 'text-emerald-600'}`}>
                                                        {isUsdUnpaid ? 'Unpaid' : 'Paid'}
                                                      </span>
                                                    </div>
                                                  ) : (
                                                    <div>
                                                      <span className="text-slate-400 block text-[8px] uppercase font-bold">Currency Mode</span>
                                                      <span className="font-mono font-bold text-slate-600 dark:text-zinc-400 text-[9px]">
                                                        ETB Local Only
                                                      </span>
                                                      <span className="text-[8px] text-emerald-600 font-bold block">
                                                        No USD Foreign Fee
                                                      </span>
                                                    </div>
                                                  )}
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>

                                    {/* SECTION 2: Supervision Consultant Fee Invoices & Unpaid Claims Ledger */}
                                    <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                                      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 border-b border-purple-200/60 dark:border-purple-900/40 pb-2">
                                        <div>
                                          <h4 className="text-xs font-black uppercase text-purple-700 dark:text-purple-400 flex items-center gap-1.5">
                                            <Award className="w-3.5 h-3.5" /> Supervision Consultant Fee & Unpaid Invoices Ledger
                                          </h4>
                                          <p className="text-[10px] text-slate-450 dark:text-slate-500 font-bold uppercase mt-0.5">
                                            Supervision Firm: <strong className="text-slate-700 dark:text-zinc-300">{cM.consultantFirm}</strong> • Invoices: {cM.totalInvoicesCount} Total ({cM.unpaidCount} Unpaid / Outstanding, {cM.paidInvoices.length} Paid)
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                          {cM.unpaidCount > 0 ? (
                                            <span className="text-[9px] bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 font-bold px-2 py-1 rounded">
                                              Total Consultant Unpaid: ETB {formatAccounting(cM.unpaidNetEtb, '')} {cM.unpaidUsd > 0 ? `+ USD $${formatAccounting(cM.unpaidUsd, '')}` : ''}
                                            </span>
                                          ) : (
                                            <span className="text-[9px] bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold px-2 py-1 rounded">
                                              All Consultant Invoices Settled
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      {cM.invoices.length === 0 ? (
                                        <div className="text-center py-4 text-slate-400 dark:text-slate-500 text-2xs font-medium">
                                          No supervision consultant fee invoices recorded for this project.
                                        </div>
                                      ) : (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                          {cM.invoices.map((inv, invIdx) => {
                                            const isUnpaid = inv.status !== 'Paid' && inv.status !== 'Rejected';
                                            const isCertified = inv.status === 'Certified';
                                            const isSubmitted = inv.status === 'Submitted' || inv.status === 'Pending';
                                            
                                            let ageDays = 0;
                                            let isMaturedOverdue = false;
                                            const refDateStr = inv.submissionDate || inv.certificationDate;
                                            if (refDateStr && isUnpaid) {
                                              const d = new Date(refDateStr);
                                              if (!isNaN(d.getTime())) {
                                                ageDays = Math.floor((today.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
                                                if (ageDays > 56) {
                                                  isMaturedOverdue = true;
                                                }
                                              }
                                            }

                                            return (
                                              <div
                                                key={`${p.id}_cinv_${inv.id || invIdx}_${invIdx}`}
                                                className={`p-3 rounded-xl border flex flex-col justify-between gap-2 transition-all ${
                                                  isMaturedOverdue
                                                    ? 'bg-rose-50/20 dark:bg-rose-950/15 border-rose-200 dark:border-rose-900/40'
                                                    : isCertified
                                                    ? 'bg-purple-50/20 dark:bg-purple-950/15 border-purple-200 dark:border-purple-800/40'
                                                    : isSubmitted
                                                    ? 'bg-amber-50/15 dark:bg-amber-950/10 border-amber-200 dark:border-amber-800/30'
                                                    : 'bg-white dark:bg-slate-900 border-slate-150 dark:border-slate-800'
                                                }`}
                                              >
                                                <div className="flex items-start justify-between gap-1.5">
                                                  <div>
                                                    <span className="text-[10px] font-black uppercase text-slate-700 dark:text-zinc-200">
                                                      {inv.invoiceNo}
                                                    </span>
                                                    <span className="text-[9px] text-slate-400 dark:text-slate-500 block">
                                                      Period: <strong className="text-slate-600 dark:text-slate-300">{inv.billingPeriod || 'N/A'}</strong> • Submitted: {inv.submissionDate || 'N/A'} {inv.submissionDate && isUnpaid && `(${ageDays}d elapsed)`}
                                                    </span>
                                                    {inv.certificationDate && (
                                                      <span className="text-[9px] text-purple-600 dark:text-purple-400 block font-mono">
                                                        Certified: {inv.certificationDate}
                                                      </span>
                                                    )}
                                                    {inv.paymentDate && (
                                                      <span className="text-[9px] text-emerald-600 dark:text-emerald-400 block font-mono">
                                                        Disbursed / Paid: {inv.paymentDate}
                                                      </span>
                                                    )}
                                                  </div>
                                                  <div className="flex flex-col items-end gap-1">
                                                    {isMaturedOverdue && (
                                                      <span className="text-[8px] font-black bg-red-600 text-white px-1.5 py-0.5 rounded border border-red-700 animate-pulse">
                                                        ⚠️ OVERDUE MATURED CLAIM ({ageDays}d)
                                                      </span>
                                                    )}
                                                    <span className={`text-[8.5px] font-black uppercase px-2 py-0.5 rounded-full border ${
                                                      inv.status === 'Paid'
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                                        : isMaturedOverdue
                                                        ? 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                                                        : inv.status === 'Certified'
                                                        ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800'
                                                        : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                                                    }`}>
                                                      {inv.status === 'Paid' ? '✓ Paid' : isMaturedOverdue ? '⚠️ Matured Overdue' : inv.status === 'Certified' ? '⏳ Certified (Unpaid)' : '⏳ Submitted (Unpaid)'}
                                                    </span>
                                                  </div>
                                                </div>

                                                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-2xs">
                                                  <div>
                                                    <span className="text-slate-400 block text-[8px]">Gross: ETB {(inv.grossAmountEtb || 0).toLocaleString()}</span>
                                                    <span className="font-extrabold text-slate-700 dark:text-zinc-200">
                                                      Net: ETB {(inv.netAmountEtb || 0).toLocaleString()}
                                                    </span>
                                                  </div>
                                                  {cM.hasUsdPayments && (inv.foreignCurrencyAmount || 0) > 0 ? (
                                                    <div className="text-right">
                                                      <span className="text-slate-400 block text-[8px]">Foreign Currency</span>
                                                      <span className="font-extrabold text-purple-600 dark:text-purple-400 font-mono">
                                                        ${(inv.foreignCurrencyAmount || 0).toLocaleString()} {inv.foreignCurrencyCode || 'USD'}
                                                      </span>
                                                    </div>
                                                  ) : (
                                                    <div className="text-right">
                                                      <span className="text-slate-400 block text-[8px]">Currency Mode</span>
                                                      <span className="font-mono font-bold text-slate-600 dark:text-zinc-400 text-[9px]">
                                                        ETB Local Only
                                                      </span>
                                                    </div>
                                                  )}
                                                </div>
                                                {inv.remarks && (
                                                  <p className="text-[8.5px] text-slate-500 dark:text-slate-400 italic bg-slate-50/80 dark:bg-slate-800/40 p-1.5 rounded">
                                                    "{inv.remarks}"
                                                  </p>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    ) : reportMode === 'bonds' ? (
                      processedProjects.map((p, pIdx) => {
                        const bonds = p.bonds || [];
                        const totalCount = bonds.length;
                        const totalVal = bonds.reduce((sum, b) => sum + (b.amount || 0), 0);
                        const validCount = bonds.filter(b => isBondValidOrRecovered(b.status)).length;
                        const validVal = bonds.filter(b => isBondValidOrRecovered(b.status)).reduce((sum, b) => sum + (b.amount || 0), 0);
                        const expiredCount = bonds.filter(b => getBondEvaluation(b).isExpired).length;
                        const expiredVal = bonds.filter(b => getBondEvaluation(b).isExpired).reduce((sum, b) => sum + (b.amount || 0), 0);
                        const isExpanded = expandedProjectId === p.id;

                        return (
                          <React.Fragment key={p.id ? `${p.id}_${pIdx}` : `proj_${pIdx}`}>
                            <tr 
                              onClick={() => setExpandedProjectId(isExpanded ? null : p.id)}
                              className="hover:bg-slate-50/40 dark:hover:bg-slate-800/25 transition cursor-pointer border-b border-slate-100 dark:border-slate-850"
                            >
                              <td className="px-3 py-2.5">
                                <div className="font-extrabold text-slate-700 dark:text-zinc-200 truncate max-w-[200px]">{p.name}</div>
                                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono flex items-center gap-1">
                                  <span>ID: {p.id.substring(0, 10).toUpperCase()}</span>
                                  <span className="text-indigo-500 text-[9px] font-bold">(Click for Bond Details)</span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="flex flex-col gap-0.5">
                                  <div className="text-[10px] font-black text-slate-700 dark:text-zinc-200">
                                    {totalCount} Guarantees
                                  </div>
                                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 font-mono">
                                    ETB {totalVal.toLocaleString()}
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono">
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
                                    {validCount} Active / Valid
                                  </span>
                                  <span className="text-[9px] text-slate-400 font-medium font-sans">
                                    ETB {validVal.toLocaleString()}
                                  </span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono">
                                {expiredCount > 0 ? (
                                  <div className="flex flex-col items-end gap-0.5">
                                    <span className="text-[10px] font-black text-red-600 dark:text-rose-400 bg-red-50 dark:bg-rose-950/20 px-1.5 py-0.5 rounded">
                                      ⚠️ {expiredCount} EXPIRED
                                    </span>
                                    <span className="text-[9px] text-red-600 dark:text-rose-400 font-medium font-sans">
                                      ETB {expiredVal.toLocaleString()}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-[10px] font-bold text-slate-400 font-sans">
                                    0 Expired
                                  </span>
                                )}
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr className="bg-slate-50/70 dark:bg-slate-900/60">
                                <td colSpan={4} className="p-4 border-t border-b border-slate-200 dark:border-slate-800">
                                  <div className="space-y-4">
                                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 border-b border-slate-250 dark:border-slate-800 pb-2">
                                      <div>
                                        <h4 className="text-xs font-black uppercase text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                                          <CheckCircle2 className="w-3.5 h-3.5" /> Securities & Bank Guarantees Tracker Ledger
                                        </h4>
                                        <p className="text-[10px] text-slate-450 dark:text-slate-500 font-bold uppercase mt-0.5">
                                          Contractor: {p.contractor || 'N/A'} • Consultant: {p.consultant || 'N/A'}
                                        </p>
                                      </div>
                                      <span className="text-[9px] bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold px-2 py-1 rounded">
                                        Total Securities: {totalCount} ({validCount} Valid, {expiredCount} Expired)
                                      </span>
                                    </div>

                                    {bonds.length === 0 ? (
                                      <div className="text-center py-4 text-slate-400 dark:text-slate-500 text-2xs font-medium">
                                        No securities or bank guarantees have been tracked for this project.
                                      </div>
                                    ) : (
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        {bonds.map((bond, bIdx) => {
                                          const evalRes = getBondEvaluation(bond);
                                          const isExpired = evalRes.isExpired;
                                          const isRecOrRet = isBondRecoveredOrReturned(bond.status);
                                          
                                          return (
                                            <div 
                                              key={`${p.id}_bond_${bond.policyOrBondRefNo || bond.sno || bIdx}_${bIdx}`} 
                                              className={`p-3 rounded-xl border flex flex-col justify-between gap-2 transition-all bg-white dark:bg-slate-900 ${
                                                isExpired 
                                                  ? 'border-rose-150 dark:border-rose-900/30 bg-rose-50/5 dark:bg-rose-950/5' 
                                                  : 'border-slate-150 dark:border-slate-800'
                                              }`}
                                            >
                                              <div className="flex items-start justify-between gap-1.5">
                                                <div>
                                                  <span className="text-[10px] font-black uppercase text-slate-700 dark:text-zinc-200">
                                                    {bond.type}
                                                  </span>
                                                  <span className="text-[9px] text-slate-400 dark:text-slate-500 block">
                                                    Ref: {bond.policyOrBondRefNo || `SEC-${bond.sno}`} | Bank: {bond.bank}
                                                  </span>
                                                </div>
                                                <div>
                                                  {isExpired ? (
                                                    <span className="text-[8px] font-black bg-red-600 text-white px-1.5 py-0.5 rounded">
                                                      ⚠️ EXPIRED
                                                    </span>
                                                  ) : isRecOrRet ? (
                                                    <span className="text-[8px] font-extrabold bg-emerald-600 text-white px-1.5 py-0.5 rounded">
                                                      ✓ {String(bond.status).toUpperCase()} / VALID
                                                    </span>
                                                  ) : (
                                                    <span className="text-[8px] font-extrabold bg-emerald-500 text-white px-1.5 py-0.5 rounded">
                                                      ✓ ACTIVE / VALID
                                                    </span>
                                                  )}
                                                </div>
                                              </div>

                                              <div className="grid grid-cols-2 gap-2 border-t border-slate-100 dark:border-slate-800/80 pt-2 text-[10px]">
                                                <div>
                                                  <span className="text-slate-400 block text-[8px] uppercase font-bold">Guarantee Amount</span>
                                                  <span className="font-mono font-extrabold text-slate-700 dark:text-zinc-300">
                                                    ETB {bond.amount.toLocaleString()}
                                                  </span>
                                                </div>
                                                <div>
                                                  <span className="text-slate-400 block text-[8px] uppercase font-bold">Expiry Date</span>
                                                  <span className={`font-semibold font-mono ${isExpired ? 'text-red-500 font-bold' : 'text-slate-700 dark:text-zinc-300'}`}>
                                                    {bond.expireDate}
                                                  </span>
                                                </div>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    ) : (
                      processedProjects.map((p, pIdx) => {
                        const m = getProjectSupervisionStaffMetrics(p);
                        const isExpanded = expandedProjectId === p.id;
                        const sc = p.supervisionConsultant;
                        const personnel = sc?.personnel || [];
                        const invoices = sc?.invoices || [];

                        return (
                          <React.Fragment key={p.id ? `${p.id}_${pIdx}` : `proj_${pIdx}`}>
                            <tr 
                              onClick={() => setExpandedProjectId(isExpanded ? null : p.id)}
                              className="hover:bg-slate-50/40 dark:hover:bg-slate-800/25 transition cursor-pointer border-b border-slate-100 dark:border-slate-850"
                            >
                              <td className="px-3 py-2.5">
                                <div className="font-extrabold text-slate-700 dark:text-zinc-200 truncate max-w-[200px]">{p.name}</div>
                                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono flex items-center gap-1">
                                  <span>ID: {p.id.substring(0, 10).toUpperCase()}</span>
                                  <span className="text-purple-600 dark:text-purple-400 text-[9px] font-bold">(Click for Staff Roster)</span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="flex flex-col gap-0.5">
                                  <div className="text-[10px] font-black text-slate-700 dark:text-zinc-200 truncate max-w-[200px]">
                                    🎓 {sc?.firmName || p.consultant || 'N/A'}
                                  </div>
                                  <div className="text-[9px] font-semibold text-slate-500 dark:text-slate-400">
                                    RE: <span className="font-bold text-slate-700 dark:text-slate-300">{sc?.residentEngineerName || 'Assigned in Field'}</span>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono">
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
                                    {m.activeStaff} Active Staff
                                  </span>
                                  <span className="text-[9px] text-slate-400 font-medium font-sans">
                                    {m.totalStaff} assigned ({m.demobilizedStaff} demob)
                                  </span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono">
                                <div className="flex flex-col items-end gap-1">
                                  <span className="text-[10px] font-black text-cyan-600 dark:text-cyan-400">
                                    {m.expendedMM.toFixed(1)} / {m.allocatedMM.toFixed(1)} MM
                                  </span>
                                  <div className="w-16 bg-slate-100 dark:bg-slate-800 h-1 rounded overflow-hidden">
                                    <div 
                                      className={`h-full ${
                                        m.workloadPct > 100 ? 'bg-red-500' :
                                        m.workloadPct > 80 ? 'bg-amber-500' : 'bg-cyan-500'
                                      }`}
                                      style={{ width: `${Math.min(100, m.workloadPct)}%` }}
                                    />
                                  </div>
                                  <span className="text-[8.5px] text-slate-400 font-sans font-bold">
                                    {m.workloadPct.toFixed(0)}% utilized
                                  </span>
                                </div>
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr className="bg-slate-50/70 dark:bg-slate-900/60">
                                <td colSpan={4} className="p-4 border-t border-b border-slate-200 dark:border-slate-800">
                                  <div className="space-y-4">
                                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 border-b border-slate-250 dark:border-slate-800 pb-2">
                                      <div>
                                        <h4 className="text-xs font-black uppercase text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                                          <Users className="w-3.5 h-3.5" /> Supervision Consultant Staff Roster & Workload Ledger
                                        </h4>
                                        <p className="text-[10px] text-slate-450 dark:text-slate-500 font-bold uppercase mt-0.5">
                                          Firm: {sc?.firmName || p.consultant || 'N/A'} • Contract Ref: {sc?.contractRef || 'Standard FIDIC White Book'}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="text-[9px] bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/50 text-purple-700 dark:text-purple-300 font-bold px-2 py-1 rounded">
                                          Staff: {m.activeStaff} Active / {m.totalStaff} Total
                                        </span>
                                        <span className="text-[9px] bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-800/50 text-cyan-700 dark:text-cyan-300 font-bold px-2 py-1 rounded">
                                          Total Workload: {m.expendedMM.toFixed(1)} / {m.allocatedMM.toFixed(1)} MM ({m.workloadPct.toFixed(0)}%)
                                        </span>
                                      </div>
                                    </div>

                                    {personnel.length === 0 ? (
                                      <div className="text-center py-4 text-slate-400 dark:text-slate-500 text-2xs font-medium">
                                        No supervision consultant personnel have been registered for this project yet.
                                      </div>
                                    ) : (
                                       <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        {personnel.map((person, perIdx) => {
                                          const isActive = person.status === 'Active';
                                          const allocatedMM = person.manMonthsAllocated || 0;
                                          const expendedMM = person.manMonthsInput ?? (person as any).manMonthsExpended ?? 0;
                                          const personWorkloadPct = allocatedMM > 0
                                            ? Math.min(100, Math.round((expendedMM / allocatedMM) * 100))
                                            : 0;

                                          return (
                                            <div 
                                              key={`${p.id}_pers_${person.id || perIdx}_${perIdx}`} 
                                              className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 transition-all bg-white dark:bg-slate-900 ${
                                                isActive 
                                                  ? 'border-slate-200 dark:border-slate-800' 
                                                  : 'border-slate-150 dark:border-slate-850 opacity-75'
                                              }`}
                                            >
                                              <div className="flex items-start justify-between gap-2">
                                                <div>
                                                  <div className="flex items-center gap-1.5">
                                                    <span className="text-[11px] font-black text-slate-800 dark:text-zinc-100">
                                                      {person.name}
                                                    </span>
                                                    {(person.category === 'Key Personnel' || (person.category as any) === 'Key') && (
                                                      <span className="text-[8px] font-extrabold bg-purple-100 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 px-1.5 py-0.5 rounded">
                                                        KEY EXPERT
                                                      </span>
                                                    )}
                                                  </div>
                                                  <span className="text-[9.5px] font-bold text-indigo-600 dark:text-indigo-400 block">
                                                    {person.position}
                                                  </span>
                                                  {person.qualification && (
                                                    <span className="text-[8.5px] text-slate-400 block">
                                                      🎓 {person.qualification}
                                                    </span>
                                                  )}
                                                </div>
                                                <div>
                                                  <span className={`text-[8px] font-extrabold px-2 py-0.5 rounded-full ${
                                                    isActive 
                                                      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800' 
                                                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                                                  }`}>
                                                    ● {person.status || 'Active'}
                                                  </span>
                                                </div>
                                              </div>

                                              <div className="border-t border-slate-100 dark:border-slate-800/80 pt-2 space-y-1.5">
                                                <div className="flex justify-between items-center text-[9px]">
                                                  <span className="text-slate-400 font-bold uppercase">Man-Month Workload Input</span>
                                                  <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                                                    {expendedMM} / {allocatedMM} MM ({personWorkloadPct}%)
                                                  </span>
                                                </div>
                                                <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                                                  <div 
                                                    className={`h-full ${
                                                      personWorkloadPct > 100 ? 'bg-red-500' :
                                                      personWorkloadPct > 80 ? 'bg-amber-500' : 'bg-purple-500'
                                                    }`}
                                                    style={{ width: `${personWorkloadPct}%` }}
                                                  />
                                                </div>
                                                <div className="grid grid-cols-2 gap-2 text-[8.5px] text-slate-500 dark:text-slate-400 pt-0.5">
                                                  <div>
                                                    <span className="text-slate-400">Assigned:</span>{' '}
                                                    <span className="font-bold text-slate-600 dark:text-slate-300 font-mono">{person.assignmentDate || 'N/A'}</span>
                                                  </div>
                                                  <div>
                                                    <span className="text-slate-400">Station:</span>{' '}
                                                    <span className="font-bold text-slate-600 dark:text-slate-300">{person.siteStation || 'Site'}</span>
                                                  </div>
                                                </div>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {/* Supervision Invoices / Financial Summary if available */}
                                    {invoices.length > 0 && (
                                      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[9.5px]">
                                        <div className="text-slate-500 dark:text-slate-400 font-bold flex items-center gap-1.5">
                                          <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
                                          <span>Consultant Invoices Tracked: <strong className="text-slate-700 dark:text-slate-200">{invoices.length} IPC/Invoices</strong></span>
                                        </div>
                                        <div className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                                          Total Billed: ETB {invoices.reduce((s, inv) => s + (inv.grossAmountEtb || 0), 0).toLocaleString()}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            )}
          </div>

        </div>

      </div>
      )}

      {/* Cross-Project Supervision Personnel Workload & Commitments Modal */}
      <WorkloadReportModal
        isOpen={isPrintWorkloadModalOpen}
        onClose={() => setIsPrintWorkloadModalOpen(false)}
        projects={processedProjects}
        currentUser={currentUserObj}
        title="Supervision Personnel Workload & Project Commitments Summary"
      />

      {/* Financial Institutes & Guarantee Policy Categories Registry Modal */}
      <FinancialInstitutesAndGuarantiesModal
        isOpen={isInstitutesModalOpen}
        onClose={() => setIsInstitutesModalOpen(false)}
        initialTab={institutesModalTab}
        currentUser={currentUserObj}
      />

      {weightsSaveToast && (
        <div className="fixed bottom-5 right-5 z-[60] max-w-md bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-xl border border-emerald-400 flex items-start gap-2.5 text-xs">
          <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 font-semibold leading-snug">{weightsSaveToast}</div>
          <button
            type="button"
            onClick={() => setWeightsSaveToast(null)}
            className="text-emerald-100 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* MASTER ADMIN ONLY: Compliance & Grade Scoring Model Weight Distribution Modal */}
      {isEditingWeightsModalOpen && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-4xl w-full overflow-hidden flex flex-col max-h-[92vh]"
          >
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30">
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-black tracking-tight">Master Admin: Scoring Model Weight Distribution</h3>
                    <span className="text-[9px] font-black uppercase px-2 py-0.5 bg-amber-500 text-slate-950 rounded font-mono">
                      Master Admin Full Control
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Customize criteria names, descriptions, and percentage weightages. Add or remove criteria and auto-balance to 100%.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditingWeightsModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto space-y-6 text-slate-800 dark:text-zinc-100 text-xs">
              
              {/* Domain Perspective Selector */}
              <div className="flex items-center justify-between bg-slate-100 dark:bg-slate-800/60 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setAuditPerspective('contractor')}
                  className={`flex-1 py-2.5 rounded-lg font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer ${
                    auditPerspective === 'contractor'
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Building className="w-4 h-4" />
                  <span>Project Contractor Scoring Model</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuditPerspective('consultant')}
                  className={`flex-1 py-2.5 rounded-lg font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer ${
                    auditPerspective === 'consultant'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Supervision Consultant Scoring Model</span>
                </button>
              </div>

              {/* Total Weight Balance Meter & Quick Actions */}
              {(() => {
                const currentSum = auditPerspective === 'contractor'
                  ? (
                      Number(tempContractorWeights.scheduleProgress ?? 20) +
                      Number(tempContractorWeights.evmPerformance ?? 15) +
                      Number(tempContractorWeights.resourceRisk ?? 15) +
                      Number(tempContractorWeights.qaQc ?? 15) +
                      Number(tempContractorWeights.costTimeCompliance ?? 20) +
                      Number(tempContractorWeights.kpisGovernance ?? 15) +
                      (tempContractorWeights.customCriteria || []).reduce((s, c) => s + (Number(c.weight) || 0), 0)
                    )
                  : (
                      Number(tempConsultantWeights.sla ?? 15) +
                      Number(tempConsultantWeights.staff ?? 15) +
                      Number(tempConsultantWeights.ipc ?? 10) +
                      Number(tempConsultantWeights.claims ?? 10) +
                      Number(tempConsultantWeights.quality ?? 10) +
                      Number(tempConsultantWeights.costOverrun ?? 10) +
                      Number(tempConsultantWeights.timeOverrun ?? 10) +
                      Number(tempConsultantWeights.elapsedTime ?? 5) +
                      Number(tempConsultantWeights.fidicCompliance ?? 15) +
                      (tempConsultantWeights.customCriteria || []).reduce((s, c) => s + (Number(c.weight) || 0), 0)
                    );
                const isBalanced = currentSum === 100;

                const autoBalance = () => {
                  if (auditPerspective === 'contractor') {
                    const keys = ['scheduleProgress', 'evmPerformance', 'resourceRisk', 'qaQc', 'costTimeCompliance', 'kpisGovernance'] as const;
                    const customList = tempContractorWeights.customCriteria || [];
                    const items: { key?: string; customIndex?: number; val: number }[] = [];
                    keys.forEach((k) => items.push({ key: k, val: Number(tempContractorWeights[k] ?? (DEFAULT_CONTRACTOR_SCORING_WEIGHTS as any)[k] ?? 0) }));
                    customList.forEach((c, idx) => items.push({ customIndex: idx, val: Number(c.weight) || 0 }));
                    
                    const totalRaw = items.reduce((s, it) => s + it.val, 0);
                    const count = items.length;
                    if (count === 0) return;
                    let accumulated = 0;
                    const balanced = items.map((it, i) => {
                      if (i === count - 1) return Math.max(0, 100 - accumulated);
                      const pct = totalRaw > 0 ? (it.val / totalRaw) * 100 : 100 / count;
                      const rounded = Math.round(pct);
                      accumulated += rounded;
                      return rounded;
                    });
                    const updated: any = { ...tempContractorWeights };
                    const updatedCustom = [...customList];
                    items.forEach((it, i) => {
                      if (it.key) updated[it.key] = balanced[i];
                      else if (it.customIndex !== undefined && updatedCustom[it.customIndex]) {
                        updatedCustom[it.customIndex] = { ...updatedCustom[it.customIndex], weight: balanced[i] };
                      }
                    });
                    updated.customCriteria = updatedCustom;
                    setTempContractorWeights(updated);
                  } else {
                    const keys = ['sla', 'staff', 'ipc', 'claims', 'quality', 'costOverrun', 'timeOverrun', 'elapsedTime', 'fidicCompliance'] as const;
                    const customList = tempConsultantWeights.customCriteria || [];
                    const items: { key?: string; customIndex?: number; val: number }[] = [];
                    keys.forEach((k) => items.push({ key: k, val: Number(tempConsultantWeights[k] ?? (DEFAULT_CONSULTANT_SCORING_WEIGHTS as any)[k] ?? 0) }));
                    customList.forEach((c, idx) => items.push({ customIndex: idx, val: Number(c.weight) || 0 }));
                    
                    const totalRaw = items.reduce((s, it) => s + it.val, 0);
                    const count = items.length;
                    if (count === 0) return;
                    let accumulated = 0;
                    const balanced = items.map((it, i) => {
                      if (i === count - 1) return Math.max(0, 100 - accumulated);
                      const pct = totalRaw > 0 ? (it.val / totalRaw) * 100 : 100 / count;
                      const rounded = Math.round(pct);
                      accumulated += rounded;
                      return rounded;
                    });
                    const updated: any = { ...tempConsultantWeights };
                    const updatedCustom = [...customList];
                    items.forEach((it, i) => {
                      if (it.key) updated[it.key] = balanced[i];
                      else if (it.customIndex !== undefined && updatedCustom[it.customIndex]) {
                        updatedCustom[it.customIndex] = { ...updatedCustom[it.customIndex], weight: balanced[i] };
                      }
                    });
                    updated.customCriteria = updatedCustom;
                    setTempConsultantWeights(updated);
                  }
                };

                return (
                  <div className={`p-4 rounded-xl border transition-all ${
                    isBalanced
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800/60 text-rose-900 dark:text-rose-200'
                  }`}>
                    <div className="flex flex-wrap items-center justify-between gap-3 font-extrabold text-xs mb-2">
                      <span className="flex items-center gap-1.5">
                        {isBalanced ? (
                          <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        )}
                        <span>Total Model Weight Distribution Balance</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={autoBalance}
                          className="px-2.5 py-1 text-[11px] font-bold bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 rounded-lg transition flex items-center gap-1 cursor-pointer shadow-2xs"
                        >
                          <RefreshCcw className="w-3 h-3 text-amber-500" />
                          <span>⚡ Auto-Balance to 100%</span>
                        </button>
                        <span className={`font-mono text-sm px-2.5 py-0.5 rounded-lg border font-black ${
                          isBalanced 
                            ? 'bg-emerald-500 text-white border-emerald-600' 
                            : 'bg-rose-600 text-white border-rose-700'
                        }`}>
                          {currentSum}% / 100%
                        </span>
                      </div>
                    </div>

                    <div className="w-full bg-slate-200 dark:bg-slate-700 h-2.5 rounded-full overflow-hidden my-2">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isBalanced ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.min(100, currentSum)}%` }}
                      />
                    </div>

                    <p className="text-[11px] font-medium leading-relaxed">
                      {isBalanced ? (
                        <span>✅ Perfect model balance. All weights sum to exactly 100%. Ready to save and deploy.</span>
                      ) : (
                        <span>
                          ⚠️ Model weights sum to <strong>{currentSum}%</strong> (must equal 100%).{' '}
                          {currentSum < 100 ? `Allocate remaining ${100 - currentSum}% or click Auto-Balance.` : `Reduce ${currentSum - 100}% or click Auto-Balance.`}
                        </span>
                      )}
                    </p>
                  </div>
                );
              })()}

              {/* Weight Fields Grid */}
              {auditPerspective === 'contractor' ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-[11px] flex items-center gap-2">
                      <span>PROJECT CONTRACTOR EVALUATION GROUPS (ALIGNED WITH COMPLIANCE &amp; PERFORMANCE AUDIT)</span>
                    </h4>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const newCustom: CustomScoringCriterion = {
                            id: `custom_${Date.now()}`,
                            label: `Custom Contractor Criterion ${(tempContractorWeights.customCriteria?.length || 0) + 1}`,
                            description: 'Enter evaluation notes and criteria explanation',
                            weight: 5
                          };
                          setTempContractorWeights({
                            ...tempContractorWeights,
                            customCriteria: [...(tempContractorWeights.customCriteria || []), newCustom]
                          });
                        }}
                        className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 text-xs font-bold flex items-center gap-1 cursor-pointer bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Custom Criteria</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTempContractorWeights(normalizeContractorScoringWeights())}
                        className="text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 font-bold text-xs cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Defaults</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {CONTRACTOR_AUDIT_GROUP_META.map((item) => {
                      const currentLabel = tempContractorWeights.labels?.[item.key] ?? item.defaultLabel;
                      const currentDesc = tempContractorWeights.descriptions?.[item.key] ?? item.defaultDesc;
                      const currentWeight = tempContractorWeights[item.key] ?? item.defaultWeight;

                      return (
                        <div key={item.key} className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={currentLabel}
                              onChange={(e) => {
                                setTempContractorWeights({
                                  ...tempContractorWeights,
                                  labels: {
                                    ...(tempContractorWeights.labels || DEFAULT_CONTRACTOR_SCORING_WEIGHTS.labels),
                                    [item.key]: e.target.value
                                  }
                                });
                              }}
                              className="font-bold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-indigo-500 outline-none w-full text-xs py-0.5"
                              title="Click to edit criterion title"
                            />
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-400 text-xs px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/50 rounded border border-indigo-200 dark:border-indigo-800">
                                {currentWeight}%
                              </span>
                            </div>
                          </div>

                          <input
                            type="text"
                            value={currentDesc}
                            onChange={(e) => {
                              setTempContractorWeights({
                                ...tempContractorWeights,
                                descriptions: {
                                  ...(tempContractorWeights.descriptions || DEFAULT_CONTRACTOR_SCORING_WEIGHTS.descriptions),
                                  [item.key]: e.target.value
                                }
                              });
                            }}
                            className="text-[10.5px] text-slate-600 dark:text-slate-400 bg-white/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/80 rounded px-2 py-1 w-full outline-none focus:border-indigo-500"
                            placeholder="Criteria description..."
                          />

                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">Weight (%):</span>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={currentWeight}
                              onChange={(e) => {
                                const val = Math.max(0, Math.min(100, parseInt(e.target.value) || 0));
                                setTempContractorWeights({
                                  ...tempContractorWeights,
                                  [item.key]: val
                                });
                              }}
                              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-1 font-mono font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                            />
                          </div>
                        </div>
                      );
                    })}

                    {/* Custom Contractor Criteria */}
                    {(tempContractorWeights.customCriteria || []).map((custom, index) => (
                      <div key={custom.id || index} className="bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={custom.label}
                            onChange={(e) => {
                              const updatedCustom = [...(tempContractorWeights.customCriteria || [])];
                              updatedCustom[index] = { ...updatedCustom[index], label: e.target.value };
                              setTempContractorWeights({ ...tempContractorWeights, customCriteria: updatedCustom });
                            }}
                            className="font-bold text-indigo-900 dark:text-indigo-200 bg-transparent border-b border-transparent hover:border-indigo-300 dark:hover:border-indigo-700 focus:border-indigo-500 outline-none w-full text-xs py-0.5"
                            placeholder="Custom Criterion Name"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const updatedCustom = (tempContractorWeights.customCriteria || []).filter((_, i) => i !== index);
                              setTempContractorWeights({ ...tempContractorWeights, customCriteria: updatedCustom });
                            }}
                            className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-400 p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                            title="Delete custom criterion"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <input
                          type="text"
                          value={custom.description || ''}
                          onChange={(e) => {
                            const updatedCustom = [...(tempContractorWeights.customCriteria || [])];
                            updatedCustom[index] = { ...updatedCustom[index], description: e.target.value };
                            setTempContractorWeights({ ...tempContractorWeights, customCriteria: updatedCustom });
                          }}
                          className="text-[10.5px] text-slate-600 dark:text-slate-400 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 w-full outline-none focus:border-indigo-500"
                          placeholder="Custom criterion notes or description..."
                        />

                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">Weight (%):</span>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={custom.weight}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(100, parseInt(e.target.value) || 0));
                              const updatedCustom = [...(tempContractorWeights.customCriteria || [])];
                              updatedCustom[index] = { ...updatedCustom[index], weight: val };
                              setTempContractorWeights({ ...tempContractorWeights, customCriteria: updatedCustom });
                            }}
                            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-1 font-mono font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Group 5: Performance Overrun Criteria Weights (% of Group 5) */}
                  {(() => {
                    const g3Sub = normalizeContractorGroup3SubWeights(tempContractorWeights.group3SubWeights);
                    const g3SubSum = g3Sub.timeOverrun + g3Sub.costOverrun + g3Sub.elapsedTime;
                    const g3Items: Array<{ key: 'timeOverrun' | 'costOverrun' | 'elapsedTime'; label: string; hint: string }> = [
                      { key: 'timeOverrun', label: 'Time Overrun', hint: 'Excl. approved EOT' },
                      { key: 'costOverrun', label: 'Cost Overrun', hint: 'Excl. VAT, PA & VOs' },
                      { key: 'elapsedTime', label: 'Progress vs. Elapsed Time', hint: 'PT-1 / rev. duration' }
                    ];
                    return (
                      <div className="bg-indigo-50/40 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/70 rounded-xl p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h5 className="text-[11px] font-black uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
                              Group 5: Performance Overrun Criteria Weights (% of Group 5)
                            </h5>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              Allocate Group 5 ({tempContractorWeights.costTimeCompliance ?? 20}% of total score) across Time Overrun, Cost Overrun &amp; Progress vs. Elapsed Time.
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`font-mono text-[10.5px] font-black px-2 py-0.5 rounded border ${
                              g3SubSum === 100
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                            }`}>
                              Sum: {g3SubSum}%
                            </span>
                            <button
                              type="button"
                              onClick={() => setTempContractorWeights({
                                ...tempContractorWeights,
                                group3SubWeights: { ...DEFAULT_CONTRACTOR_GROUP3_SUBWEIGHTS }
                              })}
                              className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {g3Items.map((gi) => (
                            <div key={gi.key} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2 space-y-1">
                              <span className="text-[10px] font-bold text-slate-800 dark:text-slate-100 block leading-tight">{gi.label}</span>
                              <span className="text-[9px] text-slate-400 block">{gi.hint}</span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={g3Sub[gi.key]}
                                  onChange={(e) => {
                                    const val = Math.max(0, Math.min(100, parseInt(e.target.value) || 0));
                                    setTempContractorWeights({
                                      ...tempContractorWeights,
                                      group3SubWeights: {
                                        ...g3Sub,
                                        [gi.key]: val
                                      }
                                    });
                                  }}
                                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-0.5 font-mono font-bold text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                                />
                                <span className="text-[10px] font-bold text-slate-500">%</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                /* Supervision Consultant Weights Grid */
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-[11px] flex items-center gap-2">
                      <span>SUPERVISION CONSULTANT EVALUATION DIMENSIONS & CRITERIA</span>
                    </h4>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const newCustom: CustomScoringCriterion = {
                            id: `custom_cons_${Date.now()}`,
                            label: `Custom Consultant Criterion ${(tempConsultantWeights.customCriteria?.length || 0) + 1}`,
                            description: 'Enter evaluation notes and criteria explanation',
                            weight: 5
                          };
                          setTempConsultantWeights({
                            ...tempConsultantWeights,
                            customCriteria: [...(tempConsultantWeights.customCriteria || []), newCustom]
                          });
                        }}
                        className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 text-xs font-bold flex items-center gap-1 cursor-pointer bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Custom Criteria</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTempConsultantWeights(normalizeConsultantScoringWeights(DEFAULT_CONSULTANT_SCORING_WEIGHTS))}
                        className="text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 font-bold text-xs cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Defaults</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {CONSULTANT_AUDIT_GROUP_META.map((item) => {
                      const currentLabel = tempConsultantWeights.labels?.[item.key] ?? item.defaultLabel;
                      const currentDesc = tempConsultantWeights.descriptions?.[item.key] ?? item.defaultDesc;
                      const currentWeight = tempConsultantWeights[item.key] ?? item.defaultWeight;

                      return (
                        <div key={item.key} className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={currentLabel}
                              onChange={(e) => {
                                setTempConsultantWeights({
                                  ...tempConsultantWeights,
                                  labels: {
                                    ...(tempConsultantWeights.labels || DEFAULT_CONSULTANT_SCORING_WEIGHTS.labels),
                                    [item.key]: e.target.value
                                  }
                                });
                              }}
                              className="font-bold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-indigo-500 outline-none w-full text-xs py-0.5"
                              title="Click to edit criterion title"
                            />
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-400 text-xs px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/50 rounded border border-indigo-200 dark:border-indigo-800">
                                {currentWeight}%
                              </span>
                            </div>
                          </div>

                          <input
                            type="text"
                            value={currentDesc}
                            onChange={(e) => {
                              setTempConsultantWeights({
                                ...tempConsultantWeights,
                                descriptions: {
                                  ...(tempConsultantWeights.descriptions || DEFAULT_CONSULTANT_SCORING_WEIGHTS.descriptions),
                                  [item.key]: e.target.value
                                }
                              });
                            }}
                            className="text-[10.5px] text-slate-600 dark:text-slate-400 bg-white/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/80 rounded px-2 py-1 w-full outline-none focus:border-indigo-500"
                            placeholder="Criteria description..."
                          />

                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">Weight (%):</span>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={currentWeight}
                              onChange={(e) => {
                                const val = Math.max(0, Math.min(100, parseInt(e.target.value) || 0));
                                setTempConsultantWeights({
                                  ...tempConsultantWeights,
                                  [item.key]: val
                                });
                              }}
                              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-1 font-mono font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                            />
                          </div>
                        </div>
                      );
                    })}

                    {/* Custom Consultant Criteria */}
                    {(tempConsultantWeights.customCriteria || []).map((custom, index) => (
                      <div key={custom.id || index} className="bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={custom.label}
                            onChange={(e) => {
                              const updatedCustom = [...(tempConsultantWeights.customCriteria || [])];
                              updatedCustom[index] = { ...updatedCustom[index], label: e.target.value };
                              setTempConsultantWeights({ ...tempConsultantWeights, customCriteria: updatedCustom });
                            }}
                            className="font-bold text-indigo-900 dark:text-indigo-200 bg-transparent border-b border-transparent hover:border-indigo-300 dark:hover:border-indigo-700 focus:border-indigo-500 outline-none w-full text-xs py-0.5"
                            placeholder="Custom Criterion Name"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const updatedCustom = (tempConsultantWeights.customCriteria || []).filter((_, i) => i !== index);
                              setTempConsultantWeights({ ...tempConsultantWeights, customCriteria: updatedCustom });
                            }}
                            className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-400 p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                            title="Delete custom criterion"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <input
                          type="text"
                          value={custom.description || ''}
                          onChange={(e) => {
                            const updatedCustom = [...(tempConsultantWeights.customCriteria || [])];
                            updatedCustom[index] = { ...updatedCustom[index], description: e.target.value };
                            setTempConsultantWeights({ ...tempConsultantWeights, customCriteria: updatedCustom });
                          }}
                          className="text-[10.5px] text-slate-600 dark:text-slate-400 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 w-full outline-none focus:border-indigo-500"
                          placeholder="Custom criterion notes or description..."
                        />

                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">Weight (%):</span>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={custom.weight}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(100, parseInt(e.target.value) || 0));
                              const updatedCustom = [...(tempConsultantWeights.customCriteria || [])];
                              updatedCustom[index] = { ...updatedCustom[index], weight: val };
                              setTempConsultantWeights({ ...tempConsultantWeights, customCriteria: updatedCustom });
                            }}
                            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-1 font-mono font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>

            {/* Modal Actions Footer */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  if (auditPerspective === 'contractor') {
                    setTempContractorWeights(normalizeContractorScoringWeights());
                  } else {
                    setTempConsultantWeights(normalizeConsultantScoringWeights(DEFAULT_CONSULTANT_SCORING_WEIGHTS));
                  }
                }}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-200/80 dark:bg-slate-700/80 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingWeightsModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>

                {(() => {
                  const currentSum = auditPerspective === 'contractor'
                    ? (
                        Number(tempContractorWeights.scheduleProgress ?? 20) +
                        Number(tempContractorWeights.evmPerformance ?? 15) +
                        Number(tempContractorWeights.resourceRisk ?? 15) +
                        Number(tempContractorWeights.qaQc ?? 15) +
                        Number(tempContractorWeights.costTimeCompliance ?? 20) +
                        Number(tempContractorWeights.kpisGovernance ?? 15) +
                        (tempContractorWeights.customCriteria || []).reduce((s, c) => s + (Number(c.weight) || 0), 0)
                      )
                    : (
                        Number(tempConsultantWeights.sla ?? 15) +
                        Number(tempConsultantWeights.staff ?? 15) +
                        Number(tempConsultantWeights.ipc ?? 10) +
                        Number(tempConsultantWeights.claims ?? 10) +
                        Number(tempConsultantWeights.quality ?? 10) +
                        Number(tempConsultantWeights.costOverrun ?? 10) +
                        Number(tempConsultantWeights.timeOverrun ?? 10) +
                        Number(tempConsultantWeights.elapsedTime ?? 5) +
                        Number(tempConsultantWeights.fidicCompliance ?? 15) +
                        (tempConsultantWeights.customCriteria || []).reduce((s, c) => s + (Number(c.weight) || 0), 0)
                      );
                  const isValid = currentSum === 100;

                  return (
                    <button
                      type="button"
                      disabled={!isValid}
                      onClick={async () => {
                        if (!isValid) return;
                        const cleanContractor = normalizeContractorScoringWeights(tempContractorWeights);
                        const cleanConsultant = normalizeConsultantScoringWeights(tempConsultantWeights);
                        safeSetSmallItem('era_contractor_scoring_weights', JSON.stringify(cleanContractor));
                        safeSetSmallItem('era_consultant_scoring_weights', JSON.stringify(cleanConsultant));
                        setContractorWeights(cleanContractor);
                        setConsultantWeights(cleanConsultant);
                        await safeSyncScoringWeights(cleanContractor, cleanConsultant, currentUserObj?.username);
                        setIsEditingWeightsModalOpen(false);
                        setWeightsSaveToast(
                          `Master Admin update saved: ${auditPerspective === 'contractor' ? 'Project Contractor' : 'Supervision Consultant'} scoring model weight distribution applied across all reports.`
                        );
                        setTimeout(() => setWeightsSaveToast(null), 5000);
                      }}
                      className={`px-5 py-2 text-xs font-black rounded-xl transition flex items-center gap-2 cursor-pointer shadow-sm ${
                        isValid
                          ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 active:scale-98'
                          : 'bg-slate-300 dark:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <Save className="w-4 h-4" />
                      <span>Save & Apply Scoring Model</span>
                    </button>
                  );
                })()}
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Real-Time A4 Print Preview Modal Overlay */}
      {isPrintPreviewOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex flex-col p-2 sm:p-6 overflow-y-auto">
          {/* Top Modal Control Bar */}
          <div className="max-w-[1100px] w-full mx-auto bg-slate-900 text-white rounded-2xl p-4 mb-4 border border-slate-700/80 shadow-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/20 border border-emerald-500/40 rounded-xl text-emerald-400">
                <Printer className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black tracking-tight text-white flex items-center gap-2">
                  <span>A4 Landscape Real-Time Print Preview</span>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Fit Guaranteed
                  </span>
                </h3>
                <p className="text-xs text-slate-400 font-medium mt-0.5">
                  Simulated A4 Page (297mm × 210mm) • Margins & Table Alignment Verified Before Browser Print
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Trigger Browser Print</span>
              </button>

              <button
                type="button"
                onClick={() => handleExportDirectoratePmoSummaryPDF()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Summary PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setIsPrintPreviewOpen(false)}
                className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer"
                title="Close Print Preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Simulated A4 Paper Card */}
          <div className="max-w-[1100px] w-full mx-auto bg-white text-slate-900 rounded-xl shadow-2xl p-6 sm:p-8 border border-slate-300 font-sans space-y-6 printable-area">
            {/* ERA Header Block */}
            <div className="flex items-center justify-between gap-4 border-b-2 border-slate-900 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-slate-900 text-white flex items-center justify-center font-black rounded-lg text-lg">
                  ERA
                </div>
                <div>
                  <h1 className="text-base font-black text-slate-900 uppercase tracking-tight">
                    ETHIOPIAN ROADS ADMINISTRATION (ERA)
                  </h1>
                  <h2 className="text-xs font-bold text-slate-700 uppercase">
                    {currentUserObj.role === 'pmo_admin' || currentUserObj.assignedPmo
                      ? `DIRECTORATE & PMO PERFORMANCE SUMMARY • PMO: ${(currentUserObj.assignedPmo || 'PMO 1').toUpperCase()}`
                      : currentUserObj.role === 'directorate_admin' || currentUserObj.assignedDirectorate
                      ? `DIRECTORATE & PMO PERFORMANCE SUMMARY • DIRECTORATE: ${(currentUserObj.assignedDirectorate || 'Southern').toUpperCase()}`
                      : "PROGRAM DIRECTORATE & PMO GROUP PERFORMANCE SUMMARY REPORT"}
                  </h2>
                  <p className="text-[10px] text-slate-500 font-medium">
                    Aggregated ERA Baseline Plan vs Actual Accomplishment (Group Total Sum)
                  </p>
                </div>
              </div>

              <div className="text-right border border-slate-300 bg-slate-50 p-2.5 rounded-lg space-y-0.5">
                <div className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                  OFFICIAL SUMMARY REPORT
                </div>
                <div className="text-xs font-black text-slate-900">
                  {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                </div>
                <div className="text-[9px] font-bold text-slate-600 uppercase">
                  BY: {currentUserObj.username.toUpperCase()} • ERA CMS
                </div>
              </div>
            </div>

            {/* Metadata Ribbon */}
            <div className="bg-slate-100 p-2.5 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <div>
                <span className="text-slate-500">GROUPS: </span>
                <span className="text-slate-900">{directorateComparisonSummary.length} Directorates • {pmoComparisonSummary.length} PMO Offices</span>
              </div>
              <div>
                <span className="text-slate-500">TARGET MILESTONE: </span>
                <span className="text-indigo-700 font-black">{activeMilestone?.monthLabel} ({activeMilestone?.quarterLabel} • EFY {activeMilestone?.efyLabel})</span>
              </div>
              <div>
                <span className="text-slate-500">METRIC BASIS: </span>
                <span className="text-slate-900 font-black">GROUP TOTAL SUM (KM)</span>
              </div>
            </div>

            {/* Print Preview Table */}
            <div className="overflow-x-auto rounded-lg border border-slate-300">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white text-[10px] font-extrabold uppercase">
                    <th className="p-2.5 border-r border-slate-700 min-w-[180px]">Group Entity (Directorate / PMO)</th>
                    <th className="p-2.5 border-r border-slate-700 text-center min-w-[90px]">Projects & Scope</th>
                    <th className="p-2.5 border-r border-slate-700 text-center min-w-[150px]">
                      Month: {activeMilestone?.monthLabel} (ERA vs Act)
                    </th>
                    <th className="p-2.5 border-r border-slate-700 text-center min-w-[150px]">
                      Quarter: {activeMilestone?.quarterLabel} (ERA vs Act)
                    </th>
                    <th className="p-2.5 border-r border-slate-700 text-center min-w-[150px]">
                      EFY {activeMilestone?.efyLabel} (ERA vs Act)
                    </th>
                    <th className="p-2.5 text-center min-w-[90px]">Health</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px]">
                  {/* Directorate Rows */}
                  {directorateComparisonSummary.map((grp, idx) => (
                    <tr key={`prev_dir_${grp.name}`} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                      <td className="p-2.5 border-r border-slate-200 font-extrabold text-slate-900">
                        <div>{grp.name} Directorate</div>
                        <div className="text-[10px] font-normal text-slate-500">Program Directorate • {grp.projectCount} Proj</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-200 text-center font-mono">
                        <div className="font-bold">{grp.totalLengthKm.toFixed(1)} Km</div>
                        <div className="text-[10px] text-slate-500">{grp.projectCount} proj • {grp.totalLengthKm.toFixed(0)} Km tot</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-200 font-mono">
                        <div className="text-slate-600">ERA Plan: <strong className="text-purple-700">{grp.totalEraMonth.toFixed(2)} Km</strong></div>
                        <div className="text-slate-900 font-bold">Actual: <strong className="text-emerald-700">{grp.totalActMonth.toFixed(2)} Km</strong></div>
                        <div className="text-[10px] font-black text-blue-700">% vs ERA: {grp.monthRatio.toFixed(1)}%</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-200 font-mono">
                        <div className="text-slate-600">ERA Plan: <strong className="text-purple-700">{grp.totalEraQuarter.toFixed(2)} Km</strong></div>
                        <div className="text-slate-900 font-bold">Actual: <strong className="text-emerald-700">{grp.totalActQuarter.toFixed(2)} Km</strong></div>
                        <div className="text-[10px] font-black text-indigo-700">% vs ERA: {grp.quarterRatio.toFixed(1)}%</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-200 font-mono">
                        <div className="text-slate-600">ERA Plan: <strong className="text-purple-700">{grp.totalEraEfy.toFixed(2)} Km</strong></div>
                        <div className="text-slate-900 font-bold">Actual: <strong className="text-emerald-700">{grp.totalActEfy.toFixed(2)} Km</strong></div>
                        <div className="text-[10px] font-black text-purple-700">% vs ERA: {grp.efyRatio.toFixed(1)}%</div>
                      </td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold border ${
                          grp.healthStatus === 'Ahead' ? 'bg-emerald-100 text-emerald-800 border-emerald-300' :
                          grp.healthStatus === 'On Track' ? 'bg-blue-100 text-blue-800 border-blue-300' :
                          grp.healthStatus === 'Lagging' ? 'bg-amber-100 text-amber-800 border-amber-300' :
                          'bg-rose-100 text-rose-800 border-rose-300'
                        }`}>
                          {grp.healthStatus}
                        </span>
                      </td>
                    </tr>
                  ))}

                  {/* PMO Rows */}
                  {pmoComparisonSummary.map((grp, idx) => (
                    <tr key={`prev_pmo_${grp.name}`} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                      <td className="p-2.5 border-r border-slate-200 font-extrabold text-slate-900">
                        <div>{grp.name}</div>
                        <div className="text-[10px] font-normal text-slate-500">Project Management Office • {grp.projectCount} Proj</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-200 text-center font-mono">
                        <div className="font-bold">{grp.totalLengthKm.toFixed(1)} Km</div>
                        <div className="text-[10px] text-slate-500">{grp.projectCount} proj • {grp.totalLengthKm.toFixed(0)} Km tot</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-200 font-mono">
                        <div className="text-slate-600">ERA Plan: <strong className="text-purple-700">{grp.totalEraMonth.toFixed(2)} Km</strong></div>
                        <div className="text-slate-900 font-bold">Actual: <strong className="text-emerald-700">{grp.totalActMonth.toFixed(2)} Km</strong></div>
                        <div className="text-[10px] font-black text-blue-700">% vs ERA: {grp.monthRatio.toFixed(1)}%</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-200 font-mono">
                        <div className="text-slate-600">ERA Plan: <strong className="text-purple-700">{grp.totalEraQuarter.toFixed(2)} Km</strong></div>
                        <div className="text-slate-900 font-bold">Actual: <strong className="text-emerald-700">{grp.totalActQuarter.toFixed(2)} Km</strong></div>
                        <div className="text-[10px] font-black text-indigo-700">% vs ERA: {grp.quarterRatio.toFixed(1)}%</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-200 font-mono">
                        <div className="text-slate-600">ERA Plan: <strong className="text-purple-700">{grp.totalEraEfy.toFixed(2)} Km</strong></div>
                        <div className="text-slate-900 font-bold">Actual: <strong className="text-emerald-700">{grp.totalActEfy.toFixed(2)} Km</strong></div>
                        <div className="text-[10px] font-black text-purple-700">% vs ERA: {grp.efyRatio.toFixed(1)}%</div>
                      </td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold border ${
                          grp.healthStatus === 'Ahead' ? 'bg-emerald-100 text-emerald-800 border-emerald-300' :
                          grp.healthStatus === 'On Track' ? 'bg-blue-100 text-blue-800 border-blue-300' :
                          grp.healthStatus === 'Lagging' ? 'bg-amber-100 text-amber-800 border-amber-300' :
                          'bg-rose-100 text-rose-800 border-rose-300'
                        }`}>
                          {grp.healthStatus}
                        </span>
                      </td>
                    </tr>
                  ))}

                  {/* PORTFOLIO OVERALL TOTAL Footer Row */}
                  {overallPortfolioAverages && (
                    <tr className="bg-slate-100 font-black text-slate-900 border-t-2 border-indigo-500">
                      <td className="p-2.5 border-r border-slate-300">
                        <div className="flex items-center gap-1.5 text-indigo-950 font-black">
                          <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>PORTFOLIO OVERALL TOTAL</span>
                        </div>
                        <div className="text-[10px] font-medium text-slate-500">
                          All {overallPortfolioAverages.projectCount} Projects Combined
                        </div>
                      </td>
                      <td className="p-2.5 border-r border-slate-300 text-center font-mono">
                        <div className="font-bold">{overallPortfolioAverages.totalLengthKm.toFixed(1)} Km</div>
                        <div className="text-[10px] font-normal text-slate-500">{overallPortfolioAverages.projectCount} Projects</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-300 font-mono bg-blue-50/60">
                        <div className="text-slate-700 font-bold">ERA: {overallPortfolioAverages.totalEraMonth.toFixed(2)} Km</div>
                        <div className="text-emerald-800 font-extrabold">Act: {overallPortfolioAverages.totalActMonth.toFixed(2)} Km</div>
                        <div className="text-[10px] text-blue-800 font-black">% vs ERA: {overallPortfolioAverages.monthRatio.toFixed(1)}%</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-300 font-mono bg-indigo-50/60">
                        <div className="text-slate-700 font-bold">ERA: {overallPortfolioAverages.totalEraQuarter.toFixed(2)} Km</div>
                        <div className="text-emerald-800 font-extrabold">Act: {overallPortfolioAverages.totalActQuarter.toFixed(2)} Km</div>
                        <div className="text-[10px] text-indigo-800 font-black">% vs ERA: {overallPortfolioAverages.quarterRatio.toFixed(1)}%</div>
                      </td>
                      <td className="p-2.5 border-r border-slate-300 font-mono bg-purple-50/60">
                        <div className="text-slate-700 font-bold">ERA: {overallPortfolioAverages.totalEraEfy.toFixed(2)} Km</div>
                        <div className="text-emerald-800 font-extrabold">Act: {overallPortfolioAverages.totalActEfy.toFixed(2)} Km</div>
                        <div className="text-[10px] text-purple-800 font-black">% vs ERA: {overallPortfolioAverages.efyRatio.toFixed(1)}%</div>
                      </td>
                      <td className="p-2.5 text-center">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-indigo-600 text-white">
                          Portfolio
                        </span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Executive Review & Sign-off Block */}
            <div className="pt-4 border-t border-slate-300 space-y-4">
              <div className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                EXECUTIVE REVIEW & SIGN-OFF
              </div>
              <div className="grid grid-cols-3 gap-6 pt-2 text-xs">
                <div className="border-t border-slate-400 pt-1.5 space-y-0.5">
                  <div className="font-bold text-slate-800">
                    Printed By: {currentUserObj.role === 'pmo_admin' ? 'PMO Admin' : currentUserObj.role === 'directorate_admin' ? 'Directorate Admin' : 'System Administrator'}
                  </div>
                  <div className="text-[10px] text-slate-500">Signature / Timestamp</div>
                </div>
                <div className="border-t border-slate-400 pt-1.5 space-y-0.5">
                  <div className="font-bold text-slate-800">Verified By: Program Director</div>
                  <div className="text-[10px] text-slate-500">Signature / Timestamp</div>
                </div>
                <div className="border-t border-slate-400 pt-1.5 space-y-0.5">
                  <div className="font-bold text-slate-800">Approved By: CPM DDG</div>
                  <div className="text-[10px] text-slate-500">Signature / Official Seal</div>
                </div>
              </div>
            </div>

            {/* Simulated Page Footer */}
            <div className="text-[10px] text-slate-500 text-center pt-4 border-t border-slate-200">
              Page 1 of 1 • Ethiopian Roads Administration CMS • Program Directorate & PMO Performance Briefing
            </div>
          </div>
        </div>
      )}

      {/* Compliance Audit PDF Section Selector Modal */}
      {isAuditPdfModalOpen && (() => {
        const isConsultantMode = groupType === 'consultant' || auditPerspective === 'consultant';
        const sectionOptions: Array<{
          key: keyof typeof auditPdfSections;
          title: string;
          desc: string;
        }> = isConsultantMode
          ? [
              { key: 'kpiSummary', title: 'KPI Summary Cards', desc: 'Supervised contracts, avg score, SLA rate, and staff mobilization.' },
              { key: 'methodology', title: 'Scoring Weights & Rating Scale', desc: '50% SLA / 50% technical audit methodology and A–F grading scale.' },
              { key: 'summaryMatrix', title: 'Consultant Summary Matrix Table', desc: 'Side-by-side overview table of all evaluated consultants.' },
              { key: 'consultantDossier', title: 'Part II: Evaluation Criteria Matrix', desc: 'Detailed 5-dimension audit, FIDIC clauses, and directives per project.' },
              { key: 'signatureBlock', title: 'Review & Signature Block', desc: 'Official sign-off lines at the end of the report.' }
            ]
          : [
              { key: 'kpiSummary', title: 'KPI Summary Cards', desc: 'Audited projects, avg score, schedule slippage, and guarantee/risk counts.' },
              { key: 'methodology', title: 'Scoring Weights & Rating Scale', desc: '6-group weight distribution and A–F performance scale.' },
              { key: 'summaryMatrix', title: 'Contractor Summary Matrix Table', desc: 'Part I overview table comparing all audited projects.' },
              { key: 'dossierExecutiveSummary', title: 'Dossier: Executive Summary', desc: 'Overall rating, narrative, highlights, and red flags per project.' },
              { key: 'dossierMonthlyPlan', title: 'Dossier: Monthly Physical Plan vs. Actual', desc: 'Contractor monthly plan accomplishment and weighted score box.' },
              { key: 'dossierLinearLayers', title: 'Dossier: Specific Pavement Layers (km)', desc: 'Layer-by-layer linear execution vs. planned kilometres.' },
              { key: 'dossierCriteriaBreakdown', title: 'Dossier: 6-Group Criteria & Deductions', desc: 'Itemized sub-criteria weights, deductions, and supporting metrics.' },
              { key: 'dossierActionPlan', title: 'Dossier: Final Score & Action Plan', desc: 'Final weighted classification box with prioritized corrective actions.' },
              { key: 'signatureBlock', title: 'Review & Signature Block', desc: 'Official sign-off lines at the end of the report.' }
            ];

        const selectedCount = sectionOptions.filter(opt => auditPdfSections[opt.key]).length;
        const setAllVisible = (checked: boolean) => {
          setAuditPdfSections(prev => {
            const next = { ...prev };
            sectionOptions.forEach(opt => { next[opt.key] = checked; });
            return next;
          });
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Download className="w-4 h-4 text-red-600" />
                    Select Compliance Audit PDF Sections
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Choose which sections to include in the {isConsultantMode ? 'Consultant' : 'Contractor'} audit PDF.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAuditPdfModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 dark:hover:text-white dark:hover:bg-slate-700 transition cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-3 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 text-[11px]">
                <span className="font-bold text-slate-600 dark:text-slate-300">
                  {selectedCount} of {sectionOptions.length} sections selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAllVisible(true)}
                    className="font-bold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 cursor-pointer"
                  >
                    Select All
                  </button>
                  <span className="text-slate-300 dark:text-slate-600">|</span>
                  <button
                    type="button"
                    onClick={() => setAllVisible(false)}
                    className="font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="px-5 py-3 max-h-[55vh] overflow-y-auto space-y-2">
                {sectionOptions.map(opt => {
                  const checked = auditPdfSections[opt.key];
                  return (
                    <label
                      key={opt.key}
                      className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer transition ${
                        checked
                          ? 'bg-red-50/40 dark:bg-red-950/20 border-red-200 dark:border-red-900/60'
                          : 'bg-slate-50/50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setAuditPdfSections(prev => ({ ...prev, [opt.key]: !prev[opt.key] }))
                        }
                        className="mt-0.5 w-4 h-4 rounded accent-red-600 cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {opt.title}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAuditPdfModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => {
                    const chosen = { ...auditPdfSections };
                    setIsAuditPdfModalOpen(false);
                    handleExportAuditPDF(chosen);
                  }}
                  className="px-4 py-2 rounded-lg text-xs font-extrabold bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Audit PDF
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </motion.div>
  );
}
