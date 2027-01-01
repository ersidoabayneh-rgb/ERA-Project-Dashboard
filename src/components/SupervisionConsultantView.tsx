import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Users,
  Receipt,
  Plus,
  Edit3,
  Trash2,
  Search,
  Download,
  CheckCircle2,
  Clock,
  Calendar,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  UserCheck,
  UserX,
  FileCheck,
  ExternalLink,
  Info,
  Layers,
  X,
  Printer,
  ArrowRightLeft,
  History,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  Calculator,
  Table,
  ArrowUpDown,
  Lock
} from 'lucide-react';
import {
  Project,
  SupervisionConsultantInfo,
  ConsultantPersonnel,
  ConsultantInvoice,
  HistoricalSupervisionConsultant,
  PersonnelAuditLogEntry,
  formatAccounting,
  User,
  ContractCondition1Data
} from '../types';
import {
  DEFAULT_CONDITION_1_DATA,
  DEFAULT_CONDITION_1_STAFF
} from '../data/defaultContractAmount';
import { getProjectDlpInfo } from '../lib/dlpUtils';
import WorkloadReportModal from './WorkloadReportModal';
import { DuplicatePersonnelModal } from './DuplicatePersonnelModal';
import ConsultantPerformanceKpiWidget, {
  DEFAULT_SUBMITTAL_KPIS,
  DEFAULT_SLA_TARGETS
} from './ConsultantPerformanceKpiWidget';
import { MonthlyInvoiceCalculationTable } from './MonthlyInvoiceCalculationTable';
import { ContractAmountTab } from './ContractAmountTab';
import {
  exportConsultantAuditCSV,
  exportConsultantAuditPDF
} from './ConsultantPdfExport';
import {
  AssignNewConsultantModal,
  ConfirmDialogState,
  ConsultantConfirmModal,
  EditConsultantModal,
  HistoricalDossierModal,
  NewConsultantFormState,
  PersonnelDetailModal,
  PersonnelFormModal,
  QuickHeadOfficeModal,
  ReplacePersonnelFormState,
  ReplacePersonnelModal
} from './ConsultantModals';

export const DEFAULT_OFFICIAL_DKS_INVOICE: ConsultantInvoice = {
  id: 'inv_dks_01',
  invoiceNo: 'INV-DKS-01',
  billingPeriod: 'October.14 2020 - October.31 2020',
  submissionDate: '2020-10-31',
  certificationDate: '2020-12-28',
  grossAmountEtb: 438775.0,
  vatAmountEtb: 65816.25,
  advanceDeductionEtb: 0,
  taxDeductionEtb: 0,
  netAmountEtb: 504591.25,
  totalDueEtb: 504591.25,
  feesAmountEtb: 21725.0,
  reimbursableAmountEtb: 417050.0,
  status: 'Submitted',
  paymentReference: 'CBE-FT-1000001814226',
  remarks:
    'Official Ethiopian Roads Authority Supervision Fee Invoice computed from Personnel Attendance Record (Resident Engineer Mulualem Ergogo 17 Days = 0.55 MM) x Contract Rates + Reimbursables + 15% VAT per PDF format.',
  attachmentName: 'INV-DKS-01_Certified_Breakdown.pdf',
  attendanceRecords: [
    { id: 'pos_1', daysWorked: 17, name: 'Mulualem Ergogo', position: 'Resident Engineer', rate: 39500.0 }
  ],
  reimbursableRecords: [
    { id: 'reimb_1', thisInvoiceQty: 0.55, thisInvoiceAmount: 10450.0 },
    { id: 'reimb_2', thisInvoiceQty: 0.55, thisInvoiceAmount: 6600.0 },
    { id: 'reimb_3', thisInvoiceQty: 1.0, thisInvoiceAmount: 400000.0 }
  ]
};

interface SupervisionConsultantViewProps {
  project: Project;
  projects?: Project[];
  onUpdateProject?: (updates: Partial<Project>, section?: string) => void;
  isReadonly?: boolean;
  currentUser?: User | null;
}

const getAssignmentDuration = (assignmentDateStr: string, demobDateStr?: string): string => {
  if (!assignmentDateStr) return 'N/A';
  const start = new Date(assignmentDateStr);
  const end = demobDateStr ? new Date(demobDateStr) : new Date();
  if (isNaN(start.getTime())) return assignmentDateStr;

  const diffDays = Math.ceil(Math.abs(end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  const months = Math.floor(diffDays / 30.4);
  if (months < 1) return `${diffDays} days`;
  if (months < 12) return `${months} mos`;
  return `${(months / 12).toFixed(1)} yrs (${months} mos)`;
};

const syncTable11SummaryAndSubTables = (scheduleData: ContractCondition1Data): ContractCondition1Data => {
  const constrFees = (scheduleData.staffFees || []).reduce(
    (sum, r) => sum + ((Number(r.mmConstr) || 0) * (Number(r.rateEtb) || 0)),
    0
  );
  const dlpList = (scheduleData.dlpStaffFees || []).filter(
    (s) => s.category !== 'Head Office' && !s.position?.toLowerCase().includes('project coordinator')
  );
  const dlpFees = dlpList.reduce(
    (sum, r) => sum + ((Number(r.mmDlp) || 0) * (Number(r.rateEtb) || 0)),
    0
  );
  const fees = constrFees + dlpFees;
  const isReimbEnabled = scheduleData.reimbursableEnabled !== false;
  const reimb = isReimbEnabled
    ? (scheduleData.reimbursableList && scheduleData.reimbursableList.length > 0
      ? scheduleData.reimbursableList.reduce((sum, r) => sum + (Number(r.amountEtb ?? r.contractAmount) || 0), 0)
      : (scheduleData.reimbursableTotal ?? 0))
    : 0;
  const contingencyPct = Number(scheduleData.contingencyPct ?? 15);
  const vatPct = Number(scheduleData.vatPct ?? 15);

  const contingency = (fees + reimb) * (contingencyPct / 100);
  const baseBeforeVat = fees + reimb + contingency;
  const vat = baseBeforeVat * (vatPct / 100);
  const grandTotal = baseBeforeVat + vat;

  const constrFeesUsd = (scheduleData.staffFees || []).reduce(
    (sum, r) => sum + ((Number(r.mmConstr) || 0) * (Number(r.rateUsd) || 0)),
    0
  );
  const dlpFeesUsd = dlpList.reduce(
    (sum, r) => sum + ((Number(r.mmDlp) || 0) * (Number(r.rateUsd) || 0)),
    0
  );
  const feesUsd = constrFeesUsd + dlpFeesUsd;
  const reimbUsd = isReimbEnabled
    ? (scheduleData.reimbursableList || []).reduce((sum, r) => sum + (Number(r.amountUsd) || 0), 0)
    : 0;
  const contingencyUsd = (feesUsd + reimbUsd) * (contingencyPct / 100);
  const baseBeforeVatUsd = feesUsd + reimbUsd + contingencyUsd;
  const vatUsd = baseBeforeVatUsd * (vatPct / 100);
  const grandTotalUsd = baseBeforeVatUsd + vatUsd;
  const totalManMonths =
    (scheduleData.staffFees || []).reduce((sum, r) => sum + (Number(r.mmConstr) || 0), 0) +
    dlpList.reduce((sum, r) => sum + (Number(r.mmDlp) || 0), 0);

  return {
    ...scheduleData,
    reimbursableEnabled: isReimbEnabled,
    totalManMonths,
    feesTimeBased: fees,
    reimbursableTotal: reimb,
    summary: {
      ...(scheduleData.summary || {}),
      fees,
      feesUsd,
      feesConstruction: constrFees,
      feesConstructionUsd: constrFeesUsd,
      feesDlp: dlpFees,
      feesDlpUsd: dlpFeesUsd,
      reimbursableExpenses: reimb,
      reimbursableUsd: reimbUsd,
      contingency,
      contingencyUsd,
      vat,
      vatUsd,
      subTotal: grandTotal,
      subTotalUsd: grandTotalUsd
    }
  };
};

export default function SupervisionConsultantView({
  project,
  projects = [],
  onUpdateProject,
  isReadonly = false,
  currentUser
}: SupervisionConsultantViewProps) {
  const isAdmin = useMemo(() => {
    if (!currentUser) return false;
    return (
      currentUser.role === 'master_admin' ||
      currentUser.role === 'cpm_admin' ||
      currentUser.role === 'admin' ||
      currentUser.role === 'directorate_admin' ||
      currentUser.role === 'pmo_admin' ||
      currentUser.username === 'proj_1781786415663' ||
      Boolean(currentUser.username && currentUser.username.toLowerCase().includes('ersido'))
    );
  }, [currentUser]);

  const isAuthorizedAuditAdmin = useMemo(() => {
    if (!currentUser) return false;
    return (
      currentUser.role === 'master_admin' ||
      currentUser.role === 'admin' ||
      currentUser.role === 'directorate_admin' ||
      currentUser.role === 'cpm_admin'
    );
  }, [currentUser]);

  const isEraUser = useMemo(() => {
    if (!currentUser) return false;
    const r = (currentUser.role || '').toLowerCase();
    return r === 'era_editor' || r === 'era_approver' || r === 'era editor' || r === 'era approver';
  }, [currentUser]);

  const isContractorUser = useMemo(() => {
    if (!currentUser) return false;
    return (currentUser.role || '').toLowerCase().includes('contractor');
  }, [currentUser]);

  const isMasterAdmin = useMemo(() => {
    if (!currentUser) return false;
    const r = (currentUser.role || '').toLowerCase().trim();
    return (
      r === 'master_admin' ||
      r === 'master admin' ||
      (r === 'admin' && !r.includes('cpm') && !r.includes('pmo') && !r.includes('directorate')) ||
      currentUser.username === 'proj_1781786415663' ||
      Boolean(currentUser.username && currentUser.username.toLowerCase().includes('ersido'))
    );
  }, [currentUser]);

  const isMasterDirectorOrCpmAdmin = useMemo(() => {
    if (!currentUser) return false;
    const role = (currentUser.role || '').toLowerCase().trim();
    const username = (currentUser.username || '').toLowerCase().trim();
    const email = (currentUser.email || '').toLowerCase().trim();
    return (
      role === 'master_admin' ||
      role === 'master admin' ||
      role === 'cpm_admin' ||
      role === 'cpm admin' ||
      role === 'director_general' ||
      role === 'directorgeneral' ||
      username === 'proj_1781786415663' ||
      username.includes('ersido') ||
      email.includes('ersido')
    );
  }, [currentUser]);

  const isConsultantUser =
    currentUser?.role === 'consultant_approver' || currentUser?.role === 'consultant_editor';

  const consultant: SupervisionConsultantInfo = useMemo(() => {
    const linkedFirmName = project.supervisionConsultant?.firmName || project.consultant || 'Supervision Consultant JV';
    if (project.supervisionConsultant) {
      return {
        ...project.supervisionConsultant,
        firmName: linkedFirmName,
        enableUsdPayments:
          project.supervisionConsultant.enableUsdPayments !== undefined
            ? project.supervisionConsultant.enableUsdPayments
            : Boolean(project.enableUsdPayments),
        headOfficeAddress: project.supervisionConsultant.headOfficeAddress || '',
        headOfficePhone: project.supervisionConsultant.headOfficePhone || '',
        headOfficeEmail: project.supervisionConsultant.headOfficeEmail || '',
        headOfficeContactPerson: project.supervisionConsultant.headOfficeContactPerson || '',
        personnel: project.supervisionConsultant.personnel || [],
        personnelHistory:
          project.supervisionConsultant.personnelHistory || project.supervisionConsultant.personnel || [],
        invoices:
          project.supervisionConsultant.invoices && project.supervisionConsultant.invoices.length > 0
            ? project.supervisionConsultant.invoices
            : [DEFAULT_OFFICIAL_DKS_INVOICE],
        previousConsultants: project.supervisionConsultant.previousConsultants || [],
        submittalKpis:
          project.supervisionConsultant.submittalKpis !== undefined
            ? project.supervisionConsultant.submittalKpis
            : project.id === 'proj_default'
            ? DEFAULT_SUBMITTAL_KPIS
            : [],
        targetOverrides: project.supervisionConsultant.targetOverrides || {}
      };
    }
    return {
      firmName: project.consultant || 'Supervision Consultant JV',
      associationType: 'Joint Venture (JV)',
      jvPartners: '',
      contractRefNo: `ERA/SC/${project.id || '01'}/2020`,
      contractSignDate: project.signDate || '',
      commencementDate: project.startDate || '',
      originalCompletionDate: '',
      revisedCompletionDate: '',
      originalFeeEtb: 45000000,
      revisedFeeEtb: 55000000,
      enableUsdPayments: false,
      originalFeeUsd: 0,
      revisedFeeUsd: 0,
      contractType: 'Time-Based',
      residentEngineerName: '',
      residentEngineerPhone: '',
      residentEngineerEmail: '',
      headOfficeAddress: '',
      headOfficePhone: '',
      headOfficeEmail: '',
      headOfficeContactPerson: '',
      siteOfficeLocation: '',
      scopeOfServices:
        'Full construction supervision, quality control, materials testing, and measurement of works.',
      performanceRating: 'Satisfactory',
      personnel: [],
      invoices: [DEFAULT_OFFICIAL_DKS_INVOICE],
      previousConsultants: [],
      submittalKpis: project.id === 'proj_default' ? DEFAULT_SUBMITTAL_KPIS : [],
      targetOverrides: {}
    };
  }, [project.supervisionConsultant, project.consultant, project.signDate, project.startDate, project.id, project.enableUsdPayments]);

  const [activeTab, setActiveTab] = useState<
    'contract_terms' | 'remuneration' | 'personnel' | 'invoices' | 'kpis' | 'history' | 'personnel_audit'
  >(() => ((currentUser?.role || '').toLowerCase().includes('contractor') ? 'kpis' : 'contract_terms'));

  const [viewCurrency, setViewCurrency] = useState<'ETB' | 'USD'>('ETB');
  const rawExchangeRate = Number(consultant.exchangeRate ?? project.usdExchangeRate ?? 125.0);
  const activeExchangeRate = Number.isFinite(rawExchangeRate) && rawExchangeRate > 0 ? rawExchangeRate : 125.0;
  const [rateInputTerms, setRateInputTerms] = useState<number>(activeExchangeRate);

  useEffect(() => {
    setRateInputTerms(activeExchangeRate);
  }, [activeExchangeRate]);

  const [inAppNotification, setInAppNotification] = useState<{
    message: string;
    type: 'success' | 'info' | 'warning';
  } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (!inAppNotification) return undefined;
    const timer = setTimeout(() => setInAppNotification(null), 5000);
    return () => clearTimeout(timer);
  }, [inAppNotification]);

  useEffect(() => {
    if (isContractorUser && activeTab !== 'kpis') {
      setActiveTab('kpis');
      return;
    }
    const canAccessKpis = isAdmin || isEraUser || isContractorUser;
    if ((!canAccessKpis || isConsultantUser) && (activeTab === 'personnel_audit' || activeTab === 'kpis' || activeTab === 'history')) {
      setActiveTab('personnel');
    }
  }, [isAdmin, isEraUser, isContractorUser, isConsultantUser, activeTab]);

  // Personnel & Invoice filters and sort states
  const [personnelSortField, setPersonnelSortField] = useState<
    'name' | 'position' | 'assignmentDate' | 'manMonthsInput' | 'status'
  >('name');
  const [personnelSortOrder, setPersonnelSortOrder] = useState<'asc' | 'desc'>('asc');
  const [personnelViewMode, setPersonnelViewMode] = useState<'table' | 'cards'>('table');
  const [personnelSearch, setPersonnelSearch] = useState('');
  const [personnelCategoryFilter, setPersonnelCategoryFilter] = useState('ALL');
  const [personnelStatusFilter, setPersonnelStatusFilter] = useState('ALL');

  const [invoiceSortField, setInvoiceSortField] = useState<
    'invoiceNo' | 'submissionDate' | 'grossAmountEtb' | 'netAmountEtb' | 'status' | 'foreignCurrencyAmount'
  >('submissionDate');
  const [invoiceSortOrder, setInvoiceSortOrder] = useState<'asc' | 'desc'>('desc');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState('ALL');
  const [invoiceStartDate, setInvoiceStartDate] = useState('');
  const [invoiceEndDate, setInvoiceEndDate] = useState('');
  const [invoiceDatePreset, setInvoiceDatePreset] = useState<
    'ALL' | 'THIS_YEAR' | 'LAST_6_MONTHS' | 'THIS_QUARTER' | 'CUSTOM'
  >('ALL');
  const [invoiceViewMode, setInvoiceViewMode] = useState<'table' | 'cards' | 'calculationTables'>(
    'calculationTables'
  );
  const [selectedInvoiceForPdfModal, setSelectedInvoiceForPdfModal] = useState<ConsultantInvoice | null>(null);
  const [isInlineTableEdit, setIsInlineTableEdit] = useState(false);

  const [auditSearchQuery, setAuditSearchQuery] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('ALL');
  const [auditStartDate, setAuditStartDate] = useState('');
  const [auditEndDate, setAuditEndDate] = useState('');

  // Modal states
  const [isEditConsultantOpen, setIsEditConsultantOpen] = useState(false);
  const [editModalSection, setEditModalSection] = useState<
    'all' | 'firm' | 'financial' | 'dates' | 'headOffice' | 'residentEngineer' | 'scope'
  >('all');
  const [isPersonnelModalOpen, setIsPersonnelModalOpen] = useState(false);
  const [isReplaceModalOpen, setIsReplaceModalOpen] = useState(false);
  const [isWorkloadReportOpen, setIsWorkloadReportOpen] = useState(false);
  const [isAssignNewConsultantOpen, setIsAssignNewConsultantOpen] = useState(false);
  const [isEditHeadOfficeQuickOpen, setIsEditHeadOfficeQuickOpen] = useState(false);
  const [selectedPersonnel, setSelectedPersonnel] = useState<ConsultantPersonnel | null>(null);
  const [personnelToReplace, setPersonnelToReplace] = useState<ConsultantPersonnel | null>(null);
  const [viewDetailPersonnel, setViewDetailPersonnel] = useState<ConsultantPersonnel | null>(null);
  const [selectedHistoricalConsultant, setSelectedHistoricalConsultant] =
    useState<HistoricalSupervisionConsultant | null>(null);

  const [consultantForm, setConsultantForm] = useState<SupervisionConsultantInfo>(consultant);
  const [headOfficeForm, setHeadOfficeForm] = useState({
    headOfficeAddress: consultant.headOfficeAddress || '',
    headOfficePhone: consultant.headOfficePhone || '',
    headOfficeEmail: consultant.headOfficeEmail || '',
    headOfficeContactPerson: consultant.headOfficeContactPerson || ''
  });

  useEffect(() => {
    setConsultantForm(consultant);
    setHeadOfficeForm({
      headOfficeAddress: consultant.headOfficeAddress || '',
      headOfficePhone: consultant.headOfficePhone || '',
      headOfficeEmail: consultant.headOfficeEmail || '',
      headOfficeContactPerson: consultant.headOfficeContactPerson || ''
    });
  }, [consultant, project.id]);

  const [newConsultantForm, setNewConsultantForm] = useState<NewConsultantFormState>({
    firmName: '',
    associationType: 'Joint Venture (JV)',
    jvPartners: '',
    contractRefNo: `ERA/SC/${project.id || '01'}/PHASE-2`,
    contractSignDate: new Date().toISOString().split('T')[0],
    commencementDate: new Date().toISOString().split('T')[0],
    originalCompletionDate: '',
    revisedCompletionDate: '',
    originalFeeEtb: consultant.revisedFeeEtb || consultant.originalFeeEtb || 45000000,
    revisedFeeEtb: consultant.revisedFeeEtb || consultant.originalFeeEtb || 45000000,
    enableUsdPayments: Boolean(consultant.enableUsdPayments),
    originalFeeUsd: consultant.revisedFeeUsd || consultant.originalFeeUsd || 0,
    revisedFeeUsd: consultant.revisedFeeUsd || consultant.originalFeeUsd || 0,
    contractType: consultant.contractType || 'Time-Based',
    residentEngineerName: consultant.residentEngineerName || '',
    residentEngineerPhone: consultant.residentEngineerPhone || '',
    residentEngineerEmail: consultant.residentEngineerEmail || '',
    headOfficeAddress: '',
    headOfficePhone: '',
    headOfficeEmail: '',
    headOfficeContactPerson: '',
    siteOfficeLocation: consultant.siteOfficeLocation || 'Main Project Camp',
    scopeOfServices:
      consultant.scopeOfServices || 'Continuous engineering construction supervision and contract administration.',
    handoverDate: new Date().toISOString().split('T')[0],
    transitionReason: 'Completion of Assigned Service Duration (including approved extensions)',
    transitionNotes:
      'Continuation of supervision services under new consultant agreement upon expiration of previous contract duration.',
    retainPersonnelMode: 'key_only'
  });

  const [personnelForm, setPersonnelForm] = useState<Partial<ConsultantPersonnel>>({
    gender: 'Mr.',
    firstName: '',
    fatherName: '',
    grandfatherName: '',
    name: '',
    position: '',
    category: 'Key Personnel',
    assignmentDate: new Date().toISOString().split('T')[0],
    qualification: '',
    yearsExperience: 10,
    status: 'Active',
    manMonthsAllocated: 36,
    manMonthsInput: 0,
    contactPhone: '',
    contactEmail: '',
    siteStation: '',
    remarks: ''
  });

  const [pendingDuplicateMatches, setPendingDuplicateMatches] = useState<ConsultantPersonnel[] | null>(null);
  const [pendingPersonnelPayload, setPendingPersonnelPayload] = useState<Partial<ConsultantPersonnel> | null>(null);

  const [replaceForm, setReplaceForm] = useState<ReplacePersonnelFormState>({
    replacementDate: new Date().toISOString().split('T')[0],
    reason: 'Contractual personnel replacement and site demobilization approved by Employer',
    successorName: '',
    successorPosition: '',
    successorCategory: 'Key Personnel',
    successorQualification: '',
    successorExperience: 10,
    successorAllocatedMM: 24,
    successorInputMM: 0,
    successorPhone: '',
    successorEmail: '',
    successorSiteStation: '',
    successorRemarks: ''
  });

  const saveConsultantData = useCallback(
    (updatedConsultant: SupervisionConsultantInfo, actionDescription = 'Updated consultant record') => {
      if (!onUpdateProject) return;
      const cleanFirmName = (updatedConsultant.firmName || '').trim();
      onUpdateProject(
        {
          supervisionConsultant: {
            ...updatedConsultant,
            firmName: cleanFirmName
          },
          consultant: cleanFirmName
        },
        `Supervision Consultant: ${actionDescription}`
      );
    },
    [onUpdateProject]
  );

  // Sync ContractAmountTab condition1 totals upward cleanly
  const lastSyncedScheduleRef = useRef<string>('');
  const syncSubTableTotalsIfChanged = useCallback(
    (scheduleData: ContractCondition1Data | undefined) => {
      if (!scheduleData) return;
      const constrFees = (scheduleData.staffFees || []).reduce((sum, r) => sum + ((Number(r.mmConstr) || 0) * (Number(r.rateEtb) || 0)), 0);
      const mm = (scheduleData.staffFees || []).reduce((sum, r) => sum + (Number(r.mmConstr) || 0), 0);
      const dlpList = (scheduleData.dlpStaffFees || []).filter(
        (s) => s.category !== 'Head Office' && !s.position?.toLowerCase().includes('project coordinator')
      );
      const dlpMm = dlpList.reduce((sum, r) => sum + (Number(r.mmDlp) || 0), 0);
      const dlpFees = dlpList.reduce((sum, r) => sum + ((Number(r.mmDlp) || 0) * (Number(r.rateEtb) || 0)), 0);
      const isReimbEnabled = scheduleData.reimbursableEnabled !== false;
      const reimb = isReimbEnabled
        ? (scheduleData.reimbursableList && scheduleData.reimbursableList.length > 0
          ? scheduleData.reimbursableList.reduce((sum, r) => sum + (Number(r.amountEtb ?? r.contractAmount) || 0), 0)
          : (scheduleData.reimbursableTotal ?? 0))
        : 0;
      const fingerprint = `${constrFees}|${dlpFees}|${mm}|${dlpMm}|${isReimbEnabled}|${reimb}|${scheduleData.reimbursableList?.length ?? 0}|${scheduleData.staffFees?.length ?? 0}|${dlpList.length}|${scheduleData.contingencyPct}|${scheduleData.vatPct}`;

      if (fingerprint !== lastSyncedScheduleRef.current) {
        lastSyncedScheduleRef.current = fingerprint;
        if (onUpdateProject && consultant) {
          const syncedSchedule = syncTable11SummaryAndSubTables(scheduleData);
          const grandTotal = syncedSchedule.summary?.subTotal || 0;
          const grandTotalUsd = syncedSchedule.summary?.subTotalUsd || 0;
          onUpdateProject(
            {
              supervisionConsultant: {
                ...consultant,
                originalFeeEtb: grandTotal > 0 ? grandTotal : consultant.originalFeeEtb,
                revisedFeeEtb: grandTotal > 0 ? grandTotal : consultant.revisedFeeEtb,
                originalFeeUsd: grandTotalUsd > 0 ? grandTotalUsd : consultant.originalFeeUsd,
                revisedFeeUsd: grandTotalUsd > 0 ? grandTotalUsd : consultant.revisedFeeUsd,
                contractAmountSchedule: {
                  ...consultant.contractAmountSchedule,
                  condition1: syncedSchedule
                }
              }
            },
            'contract_amount_sync'
          );
        }
      }
    },
    [consultant, onUpdateProject]
  );

  useEffect(() => {
    if (!isReadonly && consultant.contractAmountSchedule?.condition1) {
      syncSubTableTotalsIfChanged(consultant.contractAmountSchedule.condition1);
    }
  }, [isReadonly, consultant.contractAmountSchedule?.condition1, syncSubTableTotalsIfChanged]);

  const scheduleStatus = useMemo(() => {
    const effectiveCompletionDate = consultant.revisedCompletionDate || consultant.originalCompletionDate || '';
    let isTimeExpired = false;
    let daysRemaining = 0;
    let daysOverdue = 0;
    let timeElapsedPct = 0;

    if (consultant.commencementDate && effectiveCompletionDate) {
      const start = new Date(consultant.commencementDate).getTime();
      const end = new Date(effectiveCompletionDate).getTime();
      const now = Date.now();

      if (!isNaN(start) && !isNaN(end) && end > start) {
        const totalContractDays = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
        const elapsedDays = Math.ceil((now - start) / (1000 * 60 * 60 * 24));
        timeElapsedPct = Math.min(150, Math.max(0, (elapsedDays / totalContractDays) * 100));
        if (now > end) {
          isTimeExpired = true;
          daysOverdue = Math.ceil((now - end) / (1000 * 60 * 60 * 24));
        } else {
          daysRemaining = Math.ceil((end - now) / (1000 * 60 * 60 * 24));
        }
      }
    }
    return { effectiveCompletionDate, isTimeExpired, daysRemaining, daysOverdue, timeElapsedPct };
  }, [consultant.commencementDate, consultant.originalCompletionDate, consultant.revisedCompletionDate]);

  const resolvedUsdEnabled = useMemo(
    () =>
      consultant.enableUsdPayments !== undefined
        ? Boolean(consultant.enableUsdPayments)
        : Boolean(project.enableUsdPayments),
    [consultant.enableUsdPayments, project.enableUsdPayments]
  );

  const hasUsdPayments = resolvedUsdEnabled;

  const [isUsdColumnsVisible, setIsUsdColumnsVisible] = useState<boolean>(resolvedUsdEnabled);

  useEffect(() => {
    setIsUsdColumnsVisible(resolvedUsdEnabled);
  }, [resolvedUsdEnabled]);

  useEffect(() => {
    if (!hasUsdPayments && viewCurrency === 'USD') {
      setViewCurrency('ETB');
    }
  }, [hasUsdPayments, viewCurrency]);

  const isContractLocked = Boolean(
    project.isAmountLocked || consultant.isContractLocked || consultant.contractAmountSchedule?.condition1?.isLocked
  );

  const totalContractPriceE = useMemo(() => {
    const usdMultiplier = isUsdColumnsVisible ? activeExchangeRate : 0;
    const c1 = consultant.contractAmountSchedule?.condition1;
    if (c1?.summary?.subTotal && c1.summary.subTotal > 0) {
      const etb = c1.summary.subTotal;
      const usd = c1.summary.subTotalUsd || consultant.revisedFeeUsd || consultant.originalFeeUsd || 0;
      return {
        etb,
        usd,
        combinedEtb: etb + usd * usdMultiplier
      };
    }
    if (c1) {
      const constrStaff = c1.staffFees || [];
      const dlpStaff = (c1.dlpStaffFees || []).filter(
        (s) => s.category !== 'Head Office' && !s.position?.toLowerCase().includes('project coordinator')
      );
      const isReimbEnabled = c1.reimbursableEnabled !== false;
      const reimbList = isReimbEnabled ? (c1.reimbursableList || []) : [];

      const constrEtb = constrStaff.reduce((s, r) => s + (Number(r.mmConstr) || 0) * (Number(r.rateEtb) || 0), 0);
      const constrUsd = constrStaff.reduce((s, r) => s + (Number(r.mmConstr) || 0) * (Number(r.rateUsd) || 0), 0);
      const dlpEtb = dlpStaff.reduce((s, r) => s + (Number(r.mmDlp) || 0) * (Number(r.rateEtb) || 0), 0);
      const dlpUsd = dlpStaff.reduce((s, r) => s + (Number(r.mmDlp) || 0) * (Number(r.rateUsd) || 0), 0);

      const reimbEtb = isReimbEnabled
        ? (reimbList.length > 0
          ? reimbList.reduce((s, r) => s + (Number(r.amountEtb ?? r.contractAmount) || 0), 0)
          : (c1.reimbursableTotal ?? 0))
        : 0;
      const reimbUsd = isReimbEnabled ? reimbList.reduce((s, r) => s + (Number(r.amountUsd) || 0), 0) : 0;

      const directEtb = constrEtb + dlpEtb + reimbEtb;
      const directUsd = constrUsd + dlpUsd + reimbUsd;
      const contPct = Number(c1.contingencyPct ?? 10);
      const vatPct = Number(c1.vatPct ?? 15);

      const grandEtb = directEtb * (1 + contPct / 100) * (1 + vatPct / 100);
      const grandUsd = directUsd * (1 + contPct / 100) * (1 + vatPct / 100);

      if (grandEtb > 0 || (isUsdColumnsVisible && grandUsd > 0)) {
        return {
          etb: grandEtb,
          usd: grandUsd,
          combinedEtb: grandEtb + grandUsd * usdMultiplier
        };
      }
    }
    const fallbackEtb = consultant.revisedFeeEtb || consultant.originalFeeEtb || 0;
    const fallbackUsd = consultant.revisedFeeUsd || consultant.originalFeeUsd || 0;
    return {
      etb: fallbackEtb,
      usd: fallbackUsd,
      combinedEtb: fallbackEtb + fallbackUsd * usdMultiplier
    };
  }, [consultant, isUsdColumnsVisible, activeExchangeRate]);

  const financialSummary = useMemo(() => {
    const usdMultiplier = isUsdColumnsVisible ? activeExchangeRate : 0;
    const invoices = consultant.invoices || [];
    const totalGrossInvoiced = invoices.reduce(
      (acc, inv) => acc + (inv.grossAmountEtb || 0) + ((inv.grossAmountUsd || 0) * usdMultiplier),
      0
    );
    const totalNetInvoiced = invoices.reduce(
      (acc, inv) => acc + (inv.netAmountEtb || 0) + ((inv.netAmountUsd || inv.foreignCurrencyAmount || 0) * usdMultiplier),
      0
    );
    const paidInvoices = invoices.filter((inv) => inv.status === 'Paid');
    const totalPaidEtb = paidInvoices.reduce(
      (acc, inv) => acc + (inv.netAmountEtb || 0) + ((inv.netAmountUsd || inv.foreignCurrencyAmount || 0) * usdMultiplier),
      0
    );
    const fallbackBudget =
      (consultant.revisedFeeEtb || consultant.originalFeeEtb || 0) +
      ((consultant.revisedFeeUsd || consultant.originalFeeUsd || 0) * usdMultiplier);
    const contractBudgetEtb =
      totalContractPriceE.combinedEtb > 0
        ? totalContractPriceE.combinedEtb
        : fallbackBudget || 1;
    return {
      totalGrossInvoiced,
      totalNetInvoiced,
      totalPaidEtb,
      contractBudgetEtb,
      financialUtilizationPct: (totalGrossInvoiced / contractBudgetEtb) * 100
    };
  }, [consultant, totalContractPriceE, isUsdColumnsVisible, activeExchangeRate]);

  const invoiceTotals = useMemo(() => {
    const usdMultiplier = isUsdColumnsVisible ? activeExchangeRate : 0;
    const invs = consultant.invoices || [];
    const totalGross = invs.reduce(
      (sum, inv) => sum + (inv.grossAmountEtb || (inv.feesAmountEtb || 0) + (inv.reimbursableAmountEtb || 0)),
      0
    );
    const totalDeductions = invs.reduce(
      (sum, inv) => sum + ((inv.advanceDeductionEtb || 0) + (inv.taxDeductionEtb || 0)),
      0
    );
    const totalNet = invs.reduce((sum, inv) => sum + (inv.netAmountEtb || 0), 0);
    const totalGrossUsd = isUsdColumnsVisible ? invs.reduce((sum, inv) => sum + (inv.grossAmountUsd || 0), 0) : 0;
    const totalDeductionsUsd = isUsdColumnsVisible
      ? invs.reduce((sum, inv) => sum + ((inv.advanceDeductionUsd || 0) + (inv.taxDeductionUsd || 0)), 0)
      : 0;
    const totalNetUsd = isUsdColumnsVisible
      ? invs.reduce((sum, inv) => sum + (inv.netAmountUsd || inv.foreignCurrencyAmount || 0), 0)
      : 0;
    const contractFee =
      totalContractPriceE.etb > 0
        ? totalContractPriceE.etb
        : consultant.revisedFeeEtb || consultant.originalFeeEtb || 0;
    const contractFeeUsd =
      totalContractPriceE.usd > 0
        ? totalContractPriceE.usd
        : consultant.revisedFeeUsd || consultant.originalFeeUsd || 0;
    const combinedGross = totalGross + (totalGrossUsd * usdMultiplier);
    const combinedContractFee = contractFee + (contractFeeUsd * usdMultiplier);
    const utilization = combinedContractFee > 0 ? (combinedGross / combinedContractFee) * 100 : 0;
    return {
      totalGross,
      totalDeductions,
      totalNet,
      totalGrossUsd,
      totalDeductionsUsd,
      totalNetUsd,
      contractFee,
      contractFeeUsd,
      combinedGross,
      combinedContractFee,
      utilization
    };
  }, [
    consultant.invoices,
    consultant.revisedFeeEtb,
    consultant.originalFeeEtb,
    consultant.revisedFeeUsd,
    consultant.originalFeeUsd,
    isUsdColumnsVisible,
    activeExchangeRate,
    totalContractPriceE
  ]);

  const personnelSummary = useMemo(() => {
    const list = consultant.personnel || [];
    return {
      totalCount: list.length,
      activeCount: list.filter((p) => p.status === 'Active').length,
      demobilizedCount: list.filter((p) => p.status === 'Demobilized').length,
      replacedCount: list.filter((p) => p.status === 'Replaced').length,
      keyStaffCount: list.filter((p) => p.category === 'Key Personnel').length
    };
  }, [consultant.personnel]);

  const staffAttendanceStats = useMemo(() => {
    const stats: Record<string, { count: number; totalMM: number; latestInvoice: string }> = {};
    (consultant.invoices || []).forEach((inv) => {
      (inv.attendanceRecords || []).forEach((rec: any) => {
        const mm =
          rec.thisInvoiceQty !== undefined
            ? Number(rec.thisInvoiceQty)
            : Number(rec.daysWorked || rec.days || 0) / 30;
        const keys = [rec.personnelId, rec.id, rec.name?.toLowerCase().trim()].filter(Boolean);
        keys.forEach((k) => {
          if (!stats[k]) {
            stats[k] = { count: 1, totalMM: mm, latestInvoice: inv.invoiceNo };
          } else {
            stats[k].count += 1;
            stats[k].totalMM += mm;
            stats[k].latestInvoice = inv.invoiceNo;
          }
        });
      });
    });
    return stats;
  }, [consultant.invoices]);

  const contractRatesMap = useMemo(() => {
    const map: Record<string, number> = {};
    const savedC1 = consultant.contractAmountSchedule?.condition1;
    const staffList = savedC1?.staffFees && savedC1.staffFees.length > 0 ? savedC1.staffFees : DEFAULT_CONDITION_1_STAFF;
    staffList.forEach((s) => {
      const rate = Number(s.rateEtb) || 0;
      if (s.position) map[s.position.toLowerCase().trim()] = rate;
      if (s.name && s.name !== 'To be nominated' && s.name !== 'TBN') {
        map[s.name.toLowerCase().trim()] = rate;
      }
    });
    return map;
  }, [consultant.contractAmountSchedule]);

  const contractRatesUsdMap = useMemo(() => {
    const map: Record<string, number> = {};
    const savedC1 = consultant.contractAmountSchedule?.condition1;
    const staffList = savedC1?.staffFees && savedC1.staffFees.length > 0 ? savedC1.staffFees : DEFAULT_CONDITION_1_STAFF;
    staffList.forEach((s) => {
      const rateUsd = Number(s.rateUsd) || (s.fixedUsdRate ? Number(s.fixedUsdRate) : 0);
      if (rateUsd > 0) {
        if (s.position) map[s.position.toLowerCase().trim()] = rateUsd;
        if (s.name && s.name !== 'To be nominated' && s.name !== 'TBN') {
          map[s.name.toLowerCase().trim()] = rateUsd;
        }
      }
    });
    const savedC2 = consultant.contractAmountSchedule?.condition2;
    if (savedC2?.staffFees) {
      savedC2.staffFees.forEach((s) => {
        const rateUsd = Number(s.rateUsd) || 0;
        if (rateUsd > 0) {
          if (s.position) map[s.position.toLowerCase().trim()] = rateUsd;
          if (s.name && s.name !== 'To be nominated' && s.name !== 'TBN') {
            map[s.name.toLowerCase().trim()] = rateUsd;
          }
        }
      });
    }
    return map;
  }, [consultant.contractAmountSchedule]);

  const filteredPersonnel = useMemo(() => {
    let list = [...(consultant.personnel || [])];
    if (personnelCategoryFilter !== 'ALL') {
      list = list.filter((p) => p.category === personnelCategoryFilter);
    }
    if (personnelStatusFilter !== 'ALL') {
      list = list.filter((p) => p.status === personnelStatusFilter);
    }
    if (personnelSearch.trim()) {
      const q = personnelSearch.toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.position.toLowerCase().includes(q) ||
          (p.qualification && p.qualification.toLowerCase().includes(q)) ||
          (p.siteStation && p.siteStation.toLowerCase().includes(q)) ||
          (p.contactEmail && p.contactEmail.toLowerCase().includes(q)) ||
          (p.contactPhone && p.contactPhone.toLowerCase().includes(q))
      );
    }

    const getPriority = (p: ConsultantPersonnel) => {
      const pos = (p.position || '').toLowerCase();
      if (pos.includes('resident engineer') || pos.includes('team leader')) return 0;
      if (pos.includes('assistant') || pos.includes('deputy')) return 1;
      if (pos.includes('material') || pos.includes('pavement')) return 2;
      if (
        p.category === 'Key Personnel' ||
        pos.includes('senior') ||
        pos.includes('highway') ||
        pos.includes('structural') ||
        pos.includes('geotechnical') ||
        pos.includes('surveyor')
      )
        return 3;
      if (p.category === 'Intermediate Personnel' || pos.includes('intermediate')) return 4;
      if (
        p.category === 'Support Staff' ||
        pos.includes('inspector') ||
        pos.includes('draft') ||
        pos.includes('secretary') ||
        pos.includes('chainman') ||
        pos.includes('lab') ||
        pos.includes('support')
      )
        return 5;
      return 6;
    };

    list.sort((a, b) => {
      const isInactiveA = a.status === 'Demobilized' || a.status === 'Replaced';
      const isInactiveB = b.status === 'Demobilized' || b.status === 'Replaced';
      if (!isInactiveA && isInactiveB) return -1;
      if (isInactiveA && !isInactiveB) return 1;

      const pA = getPriority(a);
      const pB = getPriority(b);
      if (pA !== pB) return pA - pB;

      let cmp = 0;
      if (personnelSortField === 'position') cmp = (a.position || '').localeCompare(b.position || '');
      else if (personnelSortField === 'assignmentDate')
        cmp = (a.assignmentDate || '').localeCompare(b.assignmentDate || '');
      else if (personnelSortField === 'manMonthsInput')
        cmp = (Number(a.manMonthsInput) || 0) - (Number(b.manMonthsInput) || 0);
      else if (personnelSortField === 'status') cmp = (a.status || '').localeCompare(b.status || '');
      else cmp = (a.name || '').localeCompare(b.name || '');

      return personnelSortOrder === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [
    consultant.personnel,
    personnelCategoryFilter,
    personnelStatusFilter,
    personnelSearch,
    personnelSortField,
    personnelSortOrder
  ]);

  const filteredInvoices = useMemo(() => {
    let list = consultant.invoices || [];
    if (invoiceStatusFilter !== 'ALL') {
      list = list.filter((inv) => inv.status === invoiceStatusFilter);
    }
    if (invoiceSearch.trim()) {
      const q = invoiceSearch.toLowerCase();
      list = list.filter(
        (inv) =>
          inv.invoiceNo.toLowerCase().includes(q) ||
          inv.billingPeriod.toLowerCase().includes(q) ||
          (inv.paymentReference && inv.paymentReference.toLowerCase().includes(q)) ||
          (inv.remarks && inv.remarks.toLowerCase().includes(q))
      );
    }
    if (invoiceStartDate) {
      list = list.filter((inv) => {
        const d = inv.submissionDate || inv.paymentDate || inv.certificationDate || '';
        return !d || d.substring(0, 10) >= invoiceStartDate;
      });
    }
    if (invoiceEndDate) {
      list = list.filter((inv) => {
        const d = inv.submissionDate || inv.paymentDate || inv.certificationDate || '';
        return !d || d.substring(0, 10) <= invoiceEndDate;
      });
    }

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (invoiceSortField === 'invoiceNo') cmp = (a.invoiceNo || '').localeCompare(b.invoiceNo || '');
      else if (invoiceSortField === 'submissionDate') {
        const da = a.submissionDate || a.certificationDate || '';
        const db = b.submissionDate || b.certificationDate || '';
        cmp = da.localeCompare(db);
      } else if (invoiceSortField === 'grossAmountEtb')
        cmp = (a.grossAmountEtb || 0) - (b.grossAmountEtb || 0);
      else if (invoiceSortField === 'netAmountEtb') cmp = (a.netAmountEtb || 0) - (b.netAmountEtb || 0);
      else if (invoiceSortField === 'foreignCurrencyAmount')
        cmp = (a.foreignCurrencyAmount || 0) - (b.foreignCurrencyAmount || 0);
      else if (invoiceSortField === 'status') cmp = (a.status || '').localeCompare(b.status || '');
      return invoiceSortOrder === 'asc' ? cmp : -cmp;
    });
  }, [
    consultant.invoices,
    invoiceStatusFilter,
    invoiceSearch,
    invoiceStartDate,
    invoiceEndDate,
    invoiceSortField,
    invoiceSortOrder
  ]);

  const filteredAuditLogs = useMemo(() => {
    return (consultant.personnelAuditLog || []).filter((log) => {
      const q = auditSearchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        log.adminUser.toLowerCase().includes(q) ||
        log.personnelName.toLowerCase().includes(q) ||
        log.position.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q) ||
        log.category.toLowerCase().includes(q);
      const matchesAction = auditActionFilter === 'ALL' || log.actionType === auditActionFilter;
      const logDateOnly = log.timestamp.substring(0, 10);
      if (auditStartDate && logDateOnly < auditStartDate) return false;
      if (auditEndDate && logDateOnly > auditEndDate) return false;
      return matchesSearch && matchesAction;
    });
  }, [consultant.personnelAuditLog, auditSearchQuery, auditActionFilter, auditStartDate, auditEndDate]);

  // Handlers
  const handleSaveExchangeRate = (newRate: number) => {
    if (isReadonly || isContractLocked) {
      setInAppNotification({
        type: 'warning',
        message: 'Contract amount is locked. Exchange rate cannot be modified until unlocked.'
      });
      return;
    }
    const safeRate = Number(newRate);
    if (!Number.isFinite(safeRate) || safeRate <= 0) return;
    const msg = `Updated operational exchange rate to 1 USD = ${safeRate.toFixed(2)} ETB`;
    if (onUpdateProject) {
      onUpdateProject(
        {
          usdExchangeRate: safeRate,
          supervisionConsultant: { ...consultant, exchangeRate: safeRate }
        },
        msg
      );
    } else {
      saveConsultantData({ ...consultant, exchangeRate: safeRate }, msg);
    }
    setInAppNotification({
      type: 'success',
      message: `Exchange rate updated to 1 USD = ${safeRate.toFixed(2)} ETB.`
    });
  };

  const handleToggleUsdColumns = useCallback(
    (nextVal?: boolean) => {
      if (isReadonly || isContractLocked) {
        setInAppNotification({
          type: 'warning',
          message: 'Contract amount is locked. USD ON/OFF option cannot be changed until the contract is unlocked.'
        });
        return;
      }
      const newVal = nextVal !== undefined ? nextVal : !isUsdColumnsVisible;
      setIsUsdColumnsVisible(newVal);
      if (onUpdateProject) {
        onUpdateProject(
          {
            enableUsdPayments: newVal,
            supervisionConsultant: { ...consultant, enableUsdPayments: newVal }
          },
          `${newVal ? 'Enabled' : 'Disabled'} USD foreign currency remuneration option`
        );
      } else {
        saveConsultantData(
          { ...consultant, enableUsdPayments: newVal },
          `${newVal ? 'Enabled' : 'Disabled'} USD foreign currency remuneration option`
        );
      }
      setInAppNotification({
        type: 'success',
        message: newVal
          ? 'Dual-currency (ETB + USD) columns enabled.'
          : 'Switched contract cost display to local ETB only.'
      });
    },
    [isReadonly, isContractLocked, isUsdColumnsVisible, consultant, onUpdateProject, saveConsultantData]
  );

  const handleSelectDatePreset = (
    preset: 'ALL' | 'THIS_YEAR' | 'LAST_6_MONTHS' | 'THIS_QUARTER' | 'CUSTOM'
  ) => {
    setInvoiceDatePreset(preset);
    const now = new Date();
    const y = now.getFullYear();
    if (preset === 'ALL') {
      setInvoiceStartDate('');
      setInvoiceEndDate('');
    } else if (preset === 'THIS_YEAR') {
      setInvoiceStartDate(`${y}-01-01`);
      setInvoiceEndDate(`${y}-12-31`);
    } else if (preset === 'LAST_6_MONTHS') {
      const sixMonthsAgo = new Date();
      sixMonthsAgo.setMonth(now.getMonth() - 6);
      setInvoiceStartDate(sixMonthsAgo.toISOString().split('T')[0]);
      setInvoiceEndDate(now.toISOString().split('T')[0]);
    } else if (preset === 'THIS_QUARTER') {
      const q = Math.floor(now.getMonth() / 3);
      const qStart = String(q * 3 + 1).padStart(2, '0');
      const qEnd = String(q * 3 + 3).padStart(2, '0');
      const lastDay = new Date(y, q * 3 + 3, 0).getDate();
      setInvoiceStartDate(`${y}-${qStart}-01`);
      setInvoiceEndDate(`${y}-${qEnd}-${lastDay}`);
    }
  };

  const handleSaveConsultantProfile = () => {
    if (isReadonly || isContractLocked) {
      setModalError('Contract amount is locked. Contract profile and USD option cannot be modified until unlocked.');
      return;
    }
    if (Boolean(consultantForm.enableUsdPayments) && (!consultantForm.exchangeRate || consultantForm.exchangeRate <= 0)) {
      setModalError(
        'Dual-Currency (USD) is enabled, but USD Exchange Rate is missing or zero. Please enter a valid exchange rate.'
      );
      return;
    }
    const updatedConsultant: SupervisionConsultantInfo = {
      ...consultant,
      ...consultantForm,
      jvPartners: consultantForm.associationType === 'Sole Consultant' ? '' : consultantForm.jvPartners,
      originalFeeEtb: Number(consultantForm.originalFeeEtb) || 0,
      revisedFeeEtb: Number(consultantForm.revisedFeeEtb) || Number(consultantForm.originalFeeEtb) || 0,
      enableUsdPayments: Boolean(consultantForm.enableUsdPayments),
      originalFeeUsd: consultantForm.enableUsdPayments ? Number(consultantForm.originalFeeUsd) || 0 : 0,
      revisedFeeUsd: consultantForm.enableUsdPayments
        ? Number(consultantForm.revisedFeeUsd) || Number(consultantForm.originalFeeUsd) || 0
        : 0
    };
    saveConsultantData(updatedConsultant, 'Updated supervision consultant contract details');
    setModalError(null);
    setIsEditConsultantOpen(false);
    setInAppNotification({ type: 'success', message: 'Consultant contract profile saved.' });
  };

  const handleSaveHeadOfficeQuick = () => {
    saveConsultantData(
      {
        ...consultant,
        headOfficeAddress: headOfficeForm.headOfficeAddress,
        headOfficePhone: headOfficeForm.headOfficePhone,
        headOfficeEmail: headOfficeForm.headOfficeEmail,
        headOfficeContactPerson: headOfficeForm.headOfficeContactPerson
      },
      'Updated head office contact information'
    );
    setIsEditHeadOfficeQuickOpen(false);
    setInAppNotification({ type: 'success', message: 'Head office contact details updated.' });
  };

  const handleOpenAssignNewConsultant = () => {
    const defaultCommence = scheduleStatus.effectiveCompletionDate
      ? new Date(new Date(scheduleStatus.effectiveCompletionDate).getTime() + 86400000).toISOString().split('T')[0]
      : new Date().toISOString().split('T')[0];
    const prevCount = (consultant.previousConsultants?.length || 0) + 2;

    setNewConsultantForm({
      firmName: '',
      associationType: 'Joint Venture (JV)',
      jvPartners: '',
      contractRefNo: `ERA/SC/${project.id || '01'}/PHASE-${prevCount}`,
      contractSignDate: new Date().toISOString().split('T')[0],
      commencementDate: defaultCommence,
      originalCompletionDate: '',
      revisedCompletionDate: '',
      originalFeeEtb: consultant.revisedFeeEtb || consultant.originalFeeEtb || 45000000,
      revisedFeeEtb: consultant.revisedFeeEtb || consultant.originalFeeEtb || 45000000,
      enableUsdPayments: Boolean(consultant.enableUsdPayments),
      originalFeeUsd: consultant.revisedFeeUsd || consultant.originalFeeUsd || 0,
      revisedFeeUsd: consultant.revisedFeeUsd || consultant.originalFeeUsd || 0,
      contractType: consultant.contractType || 'Time-Based',
      residentEngineerName: consultant.residentEngineerName || '',
      residentEngineerPhone: consultant.residentEngineerPhone || '',
      residentEngineerEmail: consultant.residentEngineerEmail || '',
      headOfficeAddress: '',
      headOfficePhone: '',
      headOfficeEmail: '',
      headOfficeContactPerson: '',
      siteOfficeLocation: consultant.siteOfficeLocation || 'Main Project Camp',
      scopeOfServices:
        consultant.scopeOfServices || 'Continuous engineering construction supervision and contract administration.',
      handoverDate: new Date().toISOString().split('T')[0],
      transitionReason: 'Completion of Assigned Service Duration (including approved extensions)',
      transitionNotes:
        'Continuation of supervision services under new consultant agreement upon completion of predecessor contract tenure.',
      retainPersonnelMode: 'key_only'
    });
    setModalError(null);
    setIsAssignNewConsultantOpen(true);
  };

  const handleConfirmAssignNewConsultant = () => {
    if (!newConsultantForm.firmName?.trim()) {
      setModalError('Please enter the new consulting firm name.');
      return;
    }
    if (!newConsultantForm.contractRefNo?.trim()) {
      setModalError('Please enter the new supervision contract reference number.');
      return;
    }
    if (!newConsultantForm.commencementDate) {
      setModalError('Please enter the commencement date for the new consultant service.');
      return;
    }

    const currentSubmittals =
      consultant.submittalKpis !== undefined
        ? consultant.submittalKpis
        : project.id === 'proj_default'
        ? DEFAULT_SUBMITTAL_KPIS
        : [];
    const resolvedSubmittals = currentSubmittals.filter((s) => s.actualDays !== undefined && s.actualDays !== null);
    const targetMap = { ...DEFAULT_SLA_TARGETS, ...(consultant.targetOverrides || {}) };
    const onTimeCount = resolvedSubmittals.filter(
      (s) => (s.actualDays || 0) <= (targetMap[s.type] || s.targetDays || 7)
    ).length;
    const slaRate = resolvedSubmittals.length > 0 ? Math.round((onTimeCount / resolvedSubmittals.length) * 100) : 90;
    const avgTurnaround =
      resolvedSubmittals.length > 0
        ? Number((resolvedSubmittals.reduce((sum, s) => sum + (s.actualDays || 0), 0) / resolvedSubmittals.length).toFixed(1))
        : 5.0;

    let evalGrade: 'A' | 'B' | 'C' | 'D' | 'F' = 'B';
    let evalScore = 80;
    if (slaRate >= 90) {
      evalGrade = 'A';
      evalScore = 92;
    } else if (slaRate >= 75) {
      evalGrade = 'B';
      evalScore = 82;
    } else if (slaRate >= 60) {
      evalGrade = 'C';
      evalScore = 68;
    } else {
      evalGrade = 'D';
      evalScore = 52;
    }

    const archivedPredecessor: HistoricalSupervisionConsultant = {
      id: 'hist_sc_' + Date.now(),
      firmName: consultant.firmName,
      associationType: consultant.associationType,
      jvPartners: consultant.jvPartners,
      contractRefNo: consultant.contractRefNo,
      commencementDate: consultant.commencementDate,
      originalCompletionDate: consultant.originalCompletionDate,
      revisedCompletionDate: consultant.revisedCompletionDate,
      handoverDate: newConsultantForm.handoverDate || new Date().toISOString().split('T')[0],
      transitionReason: newConsultantForm.transitionReason,
      transitionNotes: newConsultantForm.transitionNotes,
      originalFeeEtb: consultant.originalFeeEtb,
      revisedFeeEtb: consultant.revisedFeeEtb,
      enableUsdPayments: consultant.enableUsdPayments,
      originalFeeUsd: consultant.originalFeeUsd,
      revisedFeeUsd: consultant.revisedFeeUsd,
      totalInvoicedEtb: financialSummary.totalGrossInvoiced,
      totalPaidEtb: financialSummary.totalPaidEtb,
      residentEngineerName: consultant.residentEngineerName,
      residentEngineerPhone: consultant.residentEngineerPhone,
      residentEngineerEmail: consultant.residentEngineerEmail,
      headOfficeAddress: consultant.headOfficeAddress,
      headOfficePhone: consultant.headOfficePhone,
      headOfficeEmail: consultant.headOfficeEmail,
      headOfficeContactPerson: consultant.headOfficeContactPerson,
      siteOfficeLocation: consultant.siteOfficeLocation,
      scopeOfServices: consultant.scopeOfServices,
      personnelSnapshotCount: (consultant.personnel || []).length,
      invoicesSnapshotCount: (consultant.invoices || []).length,
      archivedAt: new Date().toISOString(),
      archivedBy: currentUser?.username || 'ERA Project Admin',
      personnel: [...(consultant.personnel || [])],
      invoices: [...(consultant.invoices || [])],
      contractAmountSchedule: consultant.contractAmountSchedule
        ? JSON.parse(JSON.stringify(consultant.contractAmountSchedule))
        : undefined,
      isContractLocked: Boolean(isContractLocked),
      performanceRating: consultant.performanceRating || (evalScore >= 85 ? 'Outstanding' : 'Satisfactory'),
      officialGrade: evalGrade,
      evaluationScore: evalScore,
      slaComplianceRatePct: slaRate,
      submittalKpis: [...currentSubmittals],
      targetOverrides: consultant.targetOverrides ? { ...consultant.targetOverrides } : undefined,
      evaluationCriteria: consultant.evaluationCriteria ? [...consultant.evaluationCriteria] : undefined,
      evaluationSummary: {
        slaScore: slaRate,
        staffingScore: 16,
        ipcScore: 18,
        contractAdminScore: 18,
        qualityScore: 13,
        totalWeightedScore: evalScore,
        grade: `Grade ${evalGrade}`,
        avgTurnaroundDays: avgTurnaround,
        submittalsCount: currentSubmittals.length,
        onTimePct: slaRate
      }
    };

    let newPersonnelList: ConsultantPersonnel[] = [];
    if (newConsultantForm.retainPersonnelMode === 'all') {
      newPersonnelList = (consultant.personnel || []).map((p) => ({
        ...p,
        id: 'pers_' + Math.random().toString(36).substring(2, 9),
        assignmentDate: newConsultantForm.commencementDate,
        status: 'Active' as const,
        manMonthsInput: 0
      }));
    } else if (newConsultantForm.retainPersonnelMode === 'key_only') {
      newPersonnelList = (consultant.personnel || [])
        .filter((p) => p.category === 'Key Personnel')
        .map((p) => ({
          ...p,
          id: 'pers_' + Math.random().toString(36).substring(2, 9),
          assignmentDate: newConsultantForm.commencementDate,
          status: 'Active' as const,
          manMonthsInput: 0
        }));
    }

    const updatedConsultantInfo: SupervisionConsultantInfo = {
      firmName: newConsultantForm.firmName.trim(),
      associationType: (newConsultantForm.associationType as SupervisionConsultantInfo['associationType']) || 'Joint Venture (JV)',
      jvPartners: newConsultantForm.jvPartners || '',
      contractRefNo: newConsultantForm.contractRefNo.trim(),
      contractSignDate: newConsultantForm.contractSignDate || new Date().toISOString().split('T')[0],
      commencementDate: newConsultantForm.commencementDate,
      originalCompletionDate: newConsultantForm.originalCompletionDate || '',
      revisedCompletionDate: newConsultantForm.revisedCompletionDate || '',
      originalFeeEtb: Number(newConsultantForm.originalFeeEtb) || 0,
      revisedFeeEtb: Number(newConsultantForm.revisedFeeEtb) || Number(newConsultantForm.originalFeeEtb) || 0,
      enableUsdPayments: Boolean(newConsultantForm.enableUsdPayments),
      originalFeeUsd: newConsultantForm.enableUsdPayments ? Number(newConsultantForm.originalFeeUsd) || 0 : 0,
      revisedFeeUsd: newConsultantForm.enableUsdPayments
        ? Number(newConsultantForm.revisedFeeUsd) || Number(newConsultantForm.originalFeeUsd) || 0
        : 0,
      contractType: (newConsultantForm.contractType as SupervisionConsultantInfo['contractType']) || 'Time-Based',
      residentEngineerName: newConsultantForm.residentEngineerName || '',
      residentEngineerPhone: newConsultantForm.residentEngineerPhone || '',
      residentEngineerEmail: newConsultantForm.residentEngineerEmail || '',
      headOfficeAddress: newConsultantForm.headOfficeAddress || '',
      headOfficePhone: newConsultantForm.headOfficePhone || '',
      headOfficeEmail: newConsultantForm.headOfficeEmail || '',
      headOfficeContactPerson: newConsultantForm.headOfficeContactPerson || '',
      siteOfficeLocation: newConsultantForm.siteOfficeLocation || 'Main Project Camp',
      scopeOfServices:
        newConsultantForm.scopeOfServices ||
        'Continuous engineering construction supervision and contract administration.',
      performanceRating: 'Satisfactory',
      personnel: newPersonnelList,
      invoices: [],
      submittalKpis: [],
      isContractLocked: false,
      isAmountLocked: false,
      contractAmountSchedule: {
        condition1: {
          ...DEFAULT_CONDITION_1_DATA,
          contingencyPct: 10,
          isLocked: false
        }
      },
      previousConsultants: [archivedPredecessor, ...(consultant.previousConsultants || [])]
    };

    if (onUpdateProject) {
      onUpdateProject(
        {
          supervisionConsultant: updatedConsultantInfo,
          consultant: updatedConsultantInfo.firmName,
          isAmountLocked: false
        },
        `Assigned new supervision consultant: ${updatedConsultantInfo.firmName} (Continuation of Service)`
      );
    } else {
      saveConsultantData(
        updatedConsultantInfo,
        `Assigned new supervision consultant: ${updatedConsultantInfo.firmName} (Continuation of Service)`
      );
    }
    setModalError(null);
    setIsAssignNewConsultantOpen(false);
    setActiveTab('contract_terms');
    setInAppNotification({
      type: 'success',
      message: `Assigned ${updatedConsultantInfo.firmName}. Predecessor records archived under Service History.`
    });
  };

  const recordPersonnelAuditLog = (
    currentLog: PersonnelAuditLogEntry[] = [],
    actionType: 'ASSIGNED' | 'REMOVED' | 'PERMANENT_DELETION' | 'STATUS_CHANGE',
    personnelName: string,
    position: string,
    category: string,
    details: string
  ): PersonnelAuditLogEntry[] => {
    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const adminUser = currentUser?.username || 'ERA System Administrator';
    const entry: PersonnelAuditLogEntry = {
      id: 'paudit_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      timestamp,
      adminUser,
      actionType,
      personnelName,
      position,
      category,
      details
    };
    return [entry, ...currentLog];
  };

  const handleOpenAddPersonnel = () => {
    setPersonnelForm({
      gender: 'Mr.',
      firstName: '',
      fatherName: '',
      grandfatherName: '',
      name: '',
      position: '',
      category: 'Key Personnel',
      assignmentDate: new Date().toISOString().split('T')[0],
      qualification: '',
      yearsExperience: 10,
      status: 'Active',
      manMonthsAllocated: 36,
      manMonthsInput: 0,
      contactPhone: '',
      contactEmail: '',
      siteStation: 'Main Camp',
      remarks: ''
    });
    setSelectedPersonnel(null);
    setModalError(null);
    setIsPersonnelModalOpen(true);
  };

  const handleOpenEditPersonnel = (p: ConsultantPersonnel) => {
    const stripped = (p.name || '').replace(/^(Mr\.|Miss)\s+/i, '').trim();
    const parts = stripped ? stripped.split(/\s+/) : [];
    setPersonnelForm({
      ...p,
      gender: p.gender || (p.name?.startsWith('Miss') ? 'Miss' : 'Mr.'),
      firstName: p.firstName || parts[0] || '',
      fatherName: p.fatherName || parts[1] || '',
      grandfatherName: p.grandfatherName || parts.slice(2).join(' ') || ''
    });
    setSelectedPersonnel(p);
    setModalError(null);
    setIsPersonnelModalOpen(true);
  };

  const executeSavePersonnel = (resolvedPayload: Partial<ConsultantPersonnel>, matchedExistingPersonId?: string) => {
    const currentList = consultant.personnel || [];
    const currentHistory = consultant.personnelHistory || currentList;
    const currentAuditLog = consultant.personnelAuditLog || [];
    let updatedList: ConsultantPersonnel[];
    let updatedHistory: ConsultantPersonnel[];

    const isDemobOrReplaced = resolvedPayload.status === 'Demobilized' || resolvedPayload.status === 'Replaced';
    const todayDate = new Date().toISOString().split('T')[0];
    const effectiveDemobDate = isDemobOrReplaced
      ? resolvedPayload.demobilizationDate || todayDate
      : resolvedPayload.demobilizationDate || '';

    const prefix = resolvedPayload.gender === 'Miss' ? 'Miss' : 'Mr.';
    const formattedName = `${prefix} ${resolvedPayload.firstName?.trim() || ''} ${resolvedPayload.fatherName?.trim() || ''} ${resolvedPayload.grandfatherName?.trim() || ''}`
      .replace(/\s+/g, ' ')
      .trim();

    const assignedPersonId =
      matchedExistingPersonId || resolvedPayload.personId || `PERS-ID-${Math.floor(100000 + Math.random() * 900000)}`;

    const finalResolvedForm = {
      ...resolvedPayload,
      gender: prefix as 'Mr.' | 'Miss',
      name: formattedName,
      personId: assignedPersonId,
      demobilizationDate: effectiveDemobDate
    };

    const actionDesc = selectedPersonnel
      ? `Updated staff assignment record for ${finalResolvedForm.name} (${finalResolvedForm.position}) [ID: ${assignedPersonId}]`
      : `Assigned staff member ${finalResolvedForm.name} as ${finalResolvedForm.position} [ID: ${assignedPersonId}]`;

    const updatedAuditLog = recordPersonnelAuditLog(
      currentAuditLog,
      isDemobOrReplaced ? 'STATUS_CHANGE' : 'ASSIGNED',
      finalResolvedForm.name || '',
      finalResolvedForm.position || '',
      finalResolvedForm.category || 'Key Personnel',
      actionDesc
    );

    if (selectedPersonnel) {
      updatedList = currentList.map((item) =>
        item.id === selectedPersonnel.id ? ({ ...item, ...finalResolvedForm } as ConsultantPersonnel) : item
      );
      updatedHistory = currentHistory.map((item) =>
        item.id === selectedPersonnel.id ? ({ ...item, ...finalResolvedForm } as ConsultantPersonnel) : item
      );
    } else {
      const newItem: ConsultantPersonnel = {
        id: 'pers_' + Date.now(),
        personId: assignedPersonId,
        gender: finalResolvedForm.gender,
        firstName: finalResolvedForm.firstName || '',
        fatherName: finalResolvedForm.fatherName || '',
        grandfatherName: finalResolvedForm.grandfatherName || '',
        name: finalResolvedForm.name,
        position: finalResolvedForm.position || '',
        category: finalResolvedForm.category || 'Key Personnel',
        assignmentDate: finalResolvedForm.assignmentDate || todayDate,
        demobilizationDate: finalResolvedForm.demobilizationDate || '',
        qualification: finalResolvedForm.qualification || '',
        yearsExperience: Number(finalResolvedForm.yearsExperience) || 0,
        status: (finalResolvedForm.status as ConsultantPersonnel['status']) || 'Active',
        manMonthsAllocated: Number(finalResolvedForm.manMonthsAllocated) || 0,
        manMonthsInput: Number(finalResolvedForm.manMonthsInput) || 0,
        contactPhone: finalResolvedForm.contactPhone || '',
        contactEmail: finalResolvedForm.contactEmail || '',
        siteStation: finalResolvedForm.siteStation || '',
        remarks: finalResolvedForm.remarks || ''
      };
      updatedList = [newItem, ...currentList];
      updatedHistory = [
        newItem,
        ...currentHistory.filter((h) => h.id !== newItem.id && h.personId !== assignedPersonId)
      ];
    }

    saveConsultantData(
      {
        ...consultant,
        personnel: updatedList,
        personnelHistory: updatedHistory,
        personnelAuditLog: updatedAuditLog
      },
      selectedPersonnel ? `Updated staff: ${finalResolvedForm.name}` : `Assigned staff: ${finalResolvedForm.name}`
    );
    setModalError(null);
    setIsPersonnelModalOpen(false);
    setPendingDuplicateMatches(null);
    setPendingPersonnelPayload(null);
  };

  const handleSavePersonnel = () => {
    const fName = personnelForm.firstName?.trim() || '';
    const faName = personnelForm.fatherName?.trim() || '';
    const gName = personnelForm.grandfatherName?.trim() || '';
    const pos = personnelForm.position?.trim() || '';

    if (!fName || !faName || !gName || !pos) {
      setModalError('Please enter First Name, Father Name, Grand Father Name, and Specific Position.');
      return;
    }
    if (!personnelForm.assignmentDate) {
      setModalError('Please specify the assignment date.');
      return;
    }

    const allKnownPersonnel = consultant.personnelHistory || consultant.personnel || [];
    const normalizedF = fName.toLowerCase();
    const normalizedFa = faName.toLowerCase();
    const normalizedG = gName.toLowerCase();

    const similarMatches = allKnownPersonnel.filter((p) => {
      if (selectedPersonnel && p.id === selectedPersonnel.id) return false;
      const pF = (p.firstName || '').toLowerCase().trim();
      const pFa = (p.fatherName || '').toLowerCase().trim();
      const pG = (p.grandfatherName || '').toLowerCase().trim();
      return (pF === normalizedF && pFa === normalizedFa && pG === normalizedG) || (pF === normalizedF && pFa === normalizedFa);
    });

    if (similarMatches.length > 0 && !selectedPersonnel) {
      setPendingPersonnelPayload(personnelForm);
      setPendingDuplicateMatches(similarMatches);
      return;
    }

    executeSavePersonnel(personnelForm);
  };

  const handleDeletePersonnel = (pId: string, pName: string) => {
    if (!isAdmin) {
      setInAppNotification({ type: 'warning', message: 'Only administrators can remove assigned personnel.' });
      return;
    }
    setConfirmDialog({
      title: 'Remove Personnel Record',
      message: `Remove "${pName}" from the assigned personnel directory? Historical logs will remain preserved.`,
      confirmLabel: 'Remove Staff',
      onConfirm: () => {
        const targetP = (consultant.personnel || []).find((item) => item.id === pId);
        const updatedAuditLog = recordPersonnelAuditLog(
          consultant.personnelAuditLog || [],
          'REMOVED',
          pName,
          targetP?.position || 'Staff Member',
          targetP?.category || 'Personnel',
          `Removed staff member "${pName}" from active project register`
        );
        saveConsultantData(
          {
            ...consultant,
            personnel: (consultant.personnel || []).filter((item) => item.id !== pId),
            personnelAuditLog: updatedAuditLog
          },
          `Removed staff: ${pName}`
        );
        setInAppNotification({ type: 'info', message: `Removed ${pName} from personnel directory.` });
      }
    });
  };

  const handleDeletePersonnelHistory = (pId: string, pName: string) => {
    if (!isMasterAdmin) {
      setInAppNotification({
        type: 'warning',
        message: 'Only Master Administrators can permanently purge historical personnel records.'
      });
      return;
    }
    setConfirmDialog({
      title: 'Permanently Delete Historical Record',
      message: `Permanently delete historical assignment record for "${pName}"? This action cannot be undone.`,
      confirmLabel: 'Permanently Delete',
      onConfirm: () => {
        const updatedAuditLog = recordPersonnelAuditLog(
          consultant.personnelAuditLog || [],
          'PERMANENT_DELETION',
          pName,
          'Historical Record',
          'Audit Trail',
          `Permanently purged historical personnel record for "${pName}" from audit history`
        );
        saveConsultantData(
          {
            ...consultant,
            personnelHistory: (consultant.personnelHistory || []).filter((item) => item.id !== pId),
            personnelAuditLog: updatedAuditLog
          },
          `Permanently deleted historical staff record: ${pName}`
        );
      }
    });
  };

  const handleDeletePersonnelAuditLog = (logId: string) => {
    if (!isMasterAdmin) {
      setInAppNotification({ type: 'warning', message: 'Only Master Administrators can delete audit log entries.' });
      return;
    }
    const targetLog = (consultant.personnelAuditLog || []).find((l) => l.id === logId);
    setConfirmDialog({
      title: 'Delete Audit Log Entry',
      message: targetLog
        ? `Permanently delete audit log for "${targetLog.personnelName}" (${targetLog.actionType}) dated ${targetLog.timestamp}?`
        : 'Permanently delete this audit log entry?',
      confirmLabel: 'Delete Entry',
      onConfirm: () => {
        saveConsultantData(
          {
            ...consultant,
            personnelAuditLog: (consultant.personnelAuditLog || []).filter((l) => l.id !== logId)
          },
          '[Master Admin] Deleted personnel audit log entry'
        );
      }
    });
  };

  const handleClearAllAuditLogs = () => {
    if (!isMasterAdmin) {
      setInAppNotification({ type: 'warning', message: 'Only Master Administrators can purge audit logs.' });
      return;
    }
    const logCount = consultant.personnelAuditLog?.length || 0;
    if (logCount === 0) return;
    setConfirmDialog({
      title: 'Purge All Personnel Audit Logs',
      message: `Permanently purge all ${logCount} personnel audit log records from this project? This cannot be undone.`,
      confirmLabel: 'Purge All Logs',
      onConfirm: () => {
        saveConsultantData(
          { ...consultant, personnelAuditLog: [] },
          `[Master Admin] Cleared all ${logCount} personnel audit log records`
        );
      }
    });
  };

  const handleDeleteHistoricalPersonnelFromDossier = (histArchivedAt: string, pId: string, pName: string) => {
    if (!isMasterAdmin) {
      setInAppNotification({
        type: 'warning',
        message: 'Only Master Administrators can delete personnel from historical dossiers.'
      });
      return;
    }
    setConfirmDialog({
      title: 'Delete Historical Dossier Staff',
      message: `Permanently delete "${pName}" from this archived consultant dossier?`,
      confirmLabel: 'Delete Staff',
      onConfirm: () => {
        const updatedAuditLog = recordPersonnelAuditLog(
          consultant.personnelAuditLog || [],
          'PERMANENT_DELETION',
          pName,
          'Dossier Archive',
          'Predecessor Dossier',
          `Permanently deleted staff member "${pName}" from archived predecessor dossier (${histArchivedAt})`
        );
        const updatedPrevious = (consultant.previousConsultants || []).map((prev) =>
          prev.archivedAt === histArchivedAt
            ? { ...prev, personnel: (prev.personnel || []).filter((p) => p.id !== pId) }
            : prev
        );
        saveConsultantData(
          { ...consultant, previousConsultants: updatedPrevious, personnelAuditLog: updatedAuditLog },
          `Permanently deleted historical personnel ${pName} from archived dossier`
        );
        if (selectedHistoricalConsultant && selectedHistoricalConsultant.archivedAt === histArchivedAt) {
          setSelectedHistoricalConsultant({
            ...selectedHistoricalConsultant,
            personnel: (selectedHistoricalConsultant.personnel || []).filter((p) => p.id !== pId)
          });
        }
      }
    });
  };

  const handleTogglePersonnelStatus = (p: ConsultantPersonnel) => {
    const newStatus: 'Active' | 'Demobilized' = p.status === 'Active' ? 'Demobilized' : 'Active';
    const todayDate = new Date().toISOString().split('T')[0];
    const demobDate = newStatus === 'Demobilized' ? p.demobilizationDate || todayDate : '';

    const updatedAuditLog = recordPersonnelAuditLog(
      consultant.personnelAuditLog || [],
      'STATUS_CHANGE',
      p.name,
      p.position,
      p.category,
      `Changed status of "${p.name}" from ${p.status} to ${newStatus}${
        newStatus === 'Demobilized' ? ` (Completion date: ${demobDate})` : ''
      }`
    );

    const updatedItem: ConsultantPersonnel = { ...p, status: newStatus, demobilizationDate: demobDate };
    const updatedList = (consultant.personnel || []).map((item) => (item.id === p.id ? updatedItem : item));
    const currentHistory = consultant.personnelHistory || consultant.personnel || [];
    const updatedHistory = currentHistory.some((h) => h.id === p.id)
      ? currentHistory.map((h) => (h.id === p.id ? updatedItem : h))
      : [updatedItem, ...currentHistory];

    saveConsultantData(
      { ...consultant, personnel: updatedList, personnelHistory: updatedHistory, personnelAuditLog: updatedAuditLog },
      `Changed status of ${p.name} to ${newStatus}`
    );
  };

  const handleOpenReplacePersonnel = (p: ConsultantPersonnel) => {
    setPersonnelToReplace(p);
    const remainingMM = Math.max(0, (p.manMonthsAllocated || 0) - (p.manMonthsInput || 0));
    setReplaceForm({
      replacementDate: new Date().toISOString().split('T')[0],
      reason: 'Contractual personnel replacement and site demobilization approved by Employer',
      successorName: '',
      successorPosition: p.position || '',
      successorCategory: p.category || 'Key Personnel',
      successorQualification: '',
      successorExperience: p.yearsExperience || 10,
      successorAllocatedMM: remainingMM > 0 ? remainingMM : p.manMonthsAllocated || 24,
      successorInputMM: 0,
      successorPhone: '',
      successorEmail: '',
      successorSiteStation: p.siteStation || '',
      successorRemarks: `Replacement successor for ${p.name} (${p.position}).`
    });
    setModalError(null);
    setIsReplaceModalOpen(true);
  };

  const handleConfirmReplacePersonnel = () => {
    if (!personnelToReplace) return;
    if (!replaceForm.successorName?.trim()) {
      setModalError('Please enter the incoming replacement personnel full name.');
      return;
    }
    if (!replaceForm.replacementDate) {
      setModalError('Please specify the effective replacement date.');
      return;
    }

    const currentList = consultant.personnel || [];
    const currentHistory = consultant.personnelHistory || currentList;
    const successorId = 'pers_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);

    const updatedOutgoing: ConsultantPersonnel = {
      ...personnelToReplace,
      status: 'Replaced',
      demobilizationDate: replaceForm.replacementDate,
      replacedById: successorId,
      replacedByName: replaceForm.successorName.trim(),
      replacementDate: replaceForm.replacementDate,
      remarks: `${personnelToReplace.remarks ? personnelToReplace.remarks + ' | ' : ''}Replaced by ${replaceForm.successorName.trim()} on ${replaceForm.replacementDate}. Reason: ${replaceForm.reason}`
    };

    const newSuccessor: ConsultantPersonnel = {
      id: successorId,
      name: replaceForm.successorName.trim(),
      position: replaceForm.successorPosition.trim() || personnelToReplace.position,
      category: (replaceForm.successorCategory as ConsultantPersonnel['category']) || personnelToReplace.category,
      assignmentDate: replaceForm.replacementDate,
      demobilizationDate: '',
      qualification: replaceForm.successorQualification.trim() || '',
      yearsExperience: Number(replaceForm.successorExperience) || 0,
      status: 'Active',
      manMonthsAllocated: Number(replaceForm.successorAllocatedMM) || 0,
      manMonthsInput: Number(replaceForm.successorInputMM) || 0,
      monthlyBillingRate: personnelToReplace.monthlyBillingRate,
      dailyReimbursableRate: personnelToReplace.dailyReimbursableRate,
      predecessorId: personnelToReplace.id,
      predecessorName: personnelToReplace.name,
      replacementDate: replaceForm.replacementDate,
      contactPhone: replaceForm.successorPhone.trim() || '',
      contactEmail: replaceForm.successorEmail.trim() || '',
      siteStation: replaceForm.successorSiteStation.trim() || personnelToReplace.siteStation || '',
      remarks: replaceForm.successorRemarks.trim() || `Successor replacing ${personnelToReplace.name}`
    };

    const updatedList = [newSuccessor, ...currentList.map((item) => (item.id === personnelToReplace.id ? updatedOutgoing : item))];
    const updatedHistory = [
      newSuccessor,
      updatedOutgoing,
      ...currentHistory.filter((h) => h.id !== personnelToReplace.id && h.id !== newSuccessor.id)
    ];
    const updatedAuditLog = recordPersonnelAuditLog(
      consultant.personnelAuditLog || [],
      'STATUS_CHANGE',
      personnelToReplace.name,
      personnelToReplace.position,
      personnelToReplace.category,
      `Replaced "${personnelToReplace.name}" with successor "${newSuccessor.name}" (${newSuccessor.position}) effective ${replaceForm.replacementDate}`
    );

    saveConsultantData(
      { ...consultant, personnel: updatedList, personnelHistory: updatedHistory, personnelAuditLog: updatedAuditLog },
      `Replaced staff: ${personnelToReplace.name} with ${newSuccessor.name}`
    );
    setModalError(null);
    setIsReplaceModalOpen(false);
    setPersonnelToReplace(null);
  };

  const handleOpenAddInvoice = () => {
    setSelectedInvoiceForPdfModal(null);
    setInvoiceViewMode('calculationTables');
  };

  const handleOpenEditInvoice = (inv: ConsultantInvoice) => {
    setSelectedInvoiceForPdfModal(inv);
    setInvoiceViewMode('calculationTables');
  };

  const handleUpdateInlineInvoiceField = (invId: string, field: keyof ConsultantInvoice, value: any) => {
    const currentList = consultant.invoices || [];
    const target = currentList.find((i) => i.id === invId);
    if (target && (target.isPreviousInvoiceLocked || (target.isPaymentSaved && target.paymentLocked))) {
      const allowedMeta =
        field === 'paymentReference' ||
        field === 'paymentDate' ||
        (field === 'status' && (value === 'Paid' || value === 'Certified'));
      if (!allowedMeta) {
        setInAppNotification({
          type: 'warning',
          message: 'Previous month invoice is frozen after rolling forward; only payment reference/status updates are permitted.'
        });
        return;
      }
    }

    const updatedList = currentList.map((inv) => {
      if (inv.id !== invId) return inv;
      const updated = { ...inv, [field]: value };
      if (field === 'status' && value === 'Paid') {
        updated.isPaymentSaved = true;
        updated.paymentLocked = true;
        updated.savedPaymentAmount = inv.savedPaymentAmount ?? inv.netAmountEtb;
      }

      if (inv.isPaymentSaved || inv.paymentLocked || inv.status === 'Paid') {
        updated.netAmountEtb = inv.savedPaymentAmount ?? inv.netAmountEtb;
        updated.totalDueEtb = updated.netAmountEtb;
      } else if (
        field === 'feesAmountEtb' ||
        field === 'reimbursableAmountEtb' ||
        field === 'feesAmountUsd' ||
        field === 'reimbursableAmountUsd'
      ) {
        const feesEtb = field === 'feesAmountEtb' ? Number(value) || 0 : inv.feesAmountEtb || 0;
        const reimbEtb = field === 'reimbursableAmountEtb' ? Number(value) || 0 : inv.reimbursableAmountEtb || 0;
        const feesUsd = field === 'feesAmountUsd' ? Number(value) || 0 : inv.feesAmountUsd || 0;
        const reimbUsd = field === 'reimbursableAmountUsd' ? Number(value) || 0 : inv.reimbursableAmountUsd || 0;

        const baseSubtotalEtb = feesEtb + reimbEtb;
        const baseSubtotalUsd = feesUsd + reimbUsd;
        updated.grossAmountEtb = Math.round(baseSubtotalEtb * 1.15 * 100) / 100;
        updated.grossAmountUsd = Math.round(baseSubtotalUsd * 1.15 * 100) / 100;
        updated.netAmountEtb = Math.max(0, baseSubtotalEtb - ((inv.advanceDeductionEtb || 0) + (inv.taxDeductionEtb || 0)));
        updated.netAmountUsd = Math.max(0, baseSubtotalUsd - ((inv.advanceDeductionUsd || 0) + (inv.taxDeductionUsd || 0)));
        updated.totalDueEtb = updated.netAmountEtb;
        updated.totalDueUsd = updated.netAmountUsd;
      } else if (
        field === 'grossAmountEtb' ||
        field === 'advanceDeductionEtb' ||
        field === 'taxDeductionEtb' ||
        field === 'grossAmountUsd' ||
        field === 'advanceDeductionUsd' ||
        field === 'taxDeductionUsd'
      ) {
        const grossEtb = field === 'grossAmountEtb' ? Number(value) || 0 : inv.grossAmountEtb || 0;
        const advEtb = field === 'advanceDeductionEtb' ? Number(value) || 0 : inv.advanceDeductionEtb || 0;
        const taxEtb = field === 'taxDeductionEtb' ? Number(value) || 0 : inv.taxDeductionEtb || 0;
        const grossUsd = field === 'grossAmountUsd' ? Number(value) || 0 : inv.grossAmountUsd || 0;
        const advUsd = field === 'advanceDeductionUsd' ? Number(value) || 0 : inv.advanceDeductionUsd || 0;
        const taxUsd = field === 'taxDeductionUsd' ? Number(value) || 0 : inv.taxDeductionUsd || 0;

        const baseSubtotalEtb =
          inv.feesAmountEtb !== undefined && inv.reimbursableAmountEtb !== undefined
            ? (inv.feesAmountEtb || 0) + (inv.reimbursableAmountEtb || 0)
            : grossEtb / 1.15;
        const baseSubtotalUsd =
          inv.feesAmountUsd !== undefined && inv.reimbursableAmountUsd !== undefined
            ? (inv.feesAmountUsd || 0) + (inv.reimbursableAmountUsd || 0)
            : grossUsd / 1.15;

        updated.netAmountEtb = Math.max(0, baseSubtotalEtb - (advEtb + taxEtb));
        updated.netAmountUsd = Math.max(0, baseSubtotalUsd - (advUsd + taxUsd));
        updated.totalDueEtb = updated.netAmountEtb;
        updated.totalDueUsd = updated.netAmountUsd;
      }
      return updated;
    });
    saveConsultantData({ ...consultant, invoices: updatedList }, `Updated invoice ${invId} via inline table edit`);
  };

  const handleCrossModuleSyncAll = () => {
    const invoices = consultant.invoices || [];
    const personnel = consultant.personnel || [];
    const savedC1 = consultant.contractAmountSchedule?.condition1;
    const staffSchedule = savedC1?.staffFees && savedC1.staffFees.length > 0 ? savedC1.staffFees : DEFAULT_CONDITION_1_STAFF;

    const toDateMMMap: Record<string, number> = {};
    invoices.forEach((inv) => {
      (inv.attendanceRecords || []).forEach((rec: any) => {
        const id = rec.personnelId || rec.id;
        const mm =
          rec.thisInvoiceQty !== undefined ? Number(rec.thisInvoiceQty) : Number(rec.daysWorked || rec.days || 0) / 30;
        if (id) toDateMMMap[id] = (toDateMMMap[id] || 0) + mm;
        if (rec.name) {
          const key = rec.name.toLowerCase().trim();
          toDateMMMap[key] = (toDateMMMap[key] || 0) + mm;
        }
      });
    });

    const rateMap: Record<string, number> = {};
    staffSchedule.forEach((sf: any) => {
      if (sf.position) rateMap[sf.position.toLowerCase().trim()] = Number(sf.rateEtb) || 0;
      if (sf.name && sf.name !== 'To be nominated' && sf.name !== 'TBN') {
        rateMap[sf.name.toLowerCase().trim()] = Number(sf.rateEtb) || 0;
      }
    });

    let updatedMMCount = 0;
    let verifiedRateCount = 0;

    const updatedPersonnel = personnel.map((p) => {
      const calcMM = toDateMMMap[p.id] ?? toDateMMMap[p.name.toLowerCase().trim()];
      const contractRate = rateMap[p.position.toLowerCase().trim()] ?? rateMap[p.name.toLowerCase().trim()];
      const updated = { ...p };
      if (calcMM !== undefined) {
        updated.manMonthsInput = Number(calcMM.toFixed(2));
        updatedMMCount++;
      }
      if (contractRate !== undefined && contractRate > 0) {
        updated.rateEtb = contractRate;
        verifiedRateCount++;
      }
      return updated;
    });

    saveConsultantData(
      { ...consultant, personnel: updatedPersonnel },
      `Cross-synced ${updatedMMCount} man-months and ${verifiedRateCount} contract rates`
    );
    setInAppNotification({
      type: 'success',
      message: `Synced ${updatedMMCount} staff man-month totals from invoices and verified ${verifiedRateCount} rates from Condition 1.`
    });
  };

  const handleDeleteInvoice = (invId: string, invNo: string) => {
    if (!isAdmin) {
      setInAppNotification({ type: 'warning', message: 'Only administrators can delete invoices.' });
      return;
    }
    const target = (consultant.invoices || []).find((item) => item.id === invId);
    if (target && (target.isPreviousInvoiceLocked || target.paymentLocked || target.isPaymentSaved)) {
      setInAppNotification({
        type: 'warning',
        message: `Invoice "${invNo}" is frozen after ledger synchronization and cannot be deleted.`
      });
      return;
    }
    setConfirmDialog({
      title: 'Delete Invoice',
      message: `Delete invoice "${invNo}" from the ledger?`,
      confirmLabel: 'Delete Invoice',
      onConfirm: () => {
        saveConsultantData(
          { ...consultant, invoices: (consultant.invoices || []).filter((item) => item.id !== invId) },
          `Deleted invoice ${invNo}`
        );
        setInAppNotification({ type: 'info', message: `Deleted invoice ${invNo}.` });
      }
    });
  };

  const handleExportPDF = () => {
    if (!isAuthorizedAuditAdmin) return;
    try {
      exportConsultantAuditPDF(project, consultant, hasUsdPayments);
    } catch {
      setInAppNotification({ type: 'warning', message: 'Failed to export Consultant PDF dossier.' });
    }
  };

  const handleExportCSV = () => {
    exportConsultantAuditCSV(project, consultant, hasUsdPayments);
  };

  const projectDlpInfo = useMemo(() => getProjectDlpInfo(project), [project]);
  const isProjectInDlp = projectDlpInfo.isCountingDown && projectDlpInfo.hasDlp;

  return (
    <div className="space-y-5 pb-12">
      {/* Header Surface */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Supervision Consultant
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className={isProjectInDlp ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : ''}>
                {isProjectInDlp ? projectDlpInfo.statusLabel : `Construction Phase (${project.status || 'In Progress'})`}
              </span>
            </p>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white tracking-tight text-balance">
              {consultant.firmName || 'Supervision Consultant Information'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-mono text-slate-800 dark:text-slate-200">{consultant.contractRefNo || 'N/A'}</span>
              <span aria-hidden="true">·</span>
              <span>{consultant.associationType || 'Joint Venture'}</span>
              <span aria-hidden="true">·</span>
              <span>{consultant.contractType || 'Time-Based'}</span>
              {consultant.performanceRating && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    {consultant.performanceRating}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsWorkloadReportOpen(true)}
              aria-label="Open workload report"
              className="min-h-[36px] px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Table className="w-3.5 h-3.5" aria-hidden="true" />
              Workload
            </button>

            {isAuthorizedAuditAdmin && (
              <button
                type="button"
                onClick={handleExportPDF}
                aria-label="Export consultant report as PDF"
                className="min-h-[36px] px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                PDF
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCSV}
              aria-label="Export consultant report as CSV"
              className="min-h-[36px] px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              CSV
            </button>
          </div>
        </div>

        {/* Unboxed 4-Metric Hairline Strip */}
        {!isContractorUser && (
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="pb-3 lg:pb-0 lg:pr-5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                Total Contract Price
              </span>
              <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {formatAccounting(totalContractPriceE.combinedEtb, 'ETB')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                {isUsdColumnsVisible && totalContractPriceE.combinedEtb > 0
                  ? `${((totalContractPriceE.etb / totalContractPriceE.combinedEtb) * 100).toFixed(1)}% ETB · ${(((totalContractPriceE.usd * activeExchangeRate) / totalContractPriceE.combinedEtb) * 100).toFixed(1)}% USD${totalContractPriceE.usd > 0 ? ` ($${formatAccounting(totalContractPriceE.usd, '')})` : ''}`
                  : 'ETB only'}
              </div>
            </div>

            <div className="py-3 lg:py-0 lg:px-5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                Invoiced to Date
              </span>
              <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {formatAccounting(financialSummary.totalGrossInvoiced, 'ETB')}
              </div>
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono tabular-nums mt-0.5">
                Paid {formatAccounting(financialSummary.totalPaidEtb, 'ETB')} · {financialSummary.financialUtilizationPct.toFixed(1)}%
              </div>
            </div>

            <div className="pt-3 lg:pt-0 lg:px-5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                Active Staff
              </span>
              <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {personnelSummary.activeCount}{' '}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/ {personnelSummary.totalCount}</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {personnelSummary.keyStaffCount} key experts
              </div>
            </div>

            <div className="pt-3 lg:pt-0 lg:pl-5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                {isProjectInDlp ? 'DLP Window' : 'Completion Date'}
              </span>
              <div className="text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {isProjectInDlp ? projectDlpInfo.endDateStr : (scheduleStatus.effectiveCompletionDate || 'Not set')}
              </div>
              <div
                className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                  isProjectInDlp
                    ? projectDlpInfo.isExpired
                      ? 'text-slate-600 dark:text-slate-400'
                      : projectDlpInfo.isNearExpiry
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                    : scheduleStatus.isTimeExpired
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {isProjectInDlp
                  ? projectDlpInfo.countdownText
                  : scheduleStatus.effectiveCompletionDate
                  ? scheduleStatus.isTimeExpired
                    ? `${scheduleStatus.daysOverdue}d past completion`
                    : `${scheduleStatus.daysRemaining}d remaining`
                  : `Started ${consultant.commencementDate || 'N/A'}`}
              </div>
            </div>
          </div>
        )}

        {/* Schedule Expiry Notice */}
        {!isProjectInDlp && scheduleStatus.effectiveCompletionDate && (scheduleStatus.isTimeExpired || scheduleStatus.daysRemaining <= 180) && (
          <div
            role="status"
            className={`px-4 py-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
              scheduleStatus.isTimeExpired
                ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <span className="font-semibold">
                  {scheduleStatus.isTimeExpired
                    ? `Contract duration expired (${scheduleStatus.daysOverdue} days past ${scheduleStatus.effectiveCompletionDate}).`
                    : `Contract concludes in ${scheduleStatus.daysRemaining} days (${scheduleStatus.effectiveCompletionDate}).`}
                </span>{' '}
                <span className="opacity-90">
                  Extend or assign a continuation consultant to keep supervision active.
                </span>
              </div>
            </div>
            {!isReadonly && !isContractorUser && (
              <button
                type="button"
                onClick={handleOpenAssignNewConsultant}
                className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                Assign Continuation
              </button>
            )}
          </div>
        )}

        {/* Single-Row Accessible Section Navigation */}
        <nav
          role="tablist"
          aria-label="Supervision consultant sections"
          className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl overflow-x-auto"
        >
          {!isContractorUser && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'contract_terms'}
              onClick={() => setActiveTab('contract_terms')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                activeTab === 'contract_terms'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
              Contract Terms
            </button>
          )}

          {!isContractorUser && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'remuneration'}
              onClick={() => setActiveTab('remuneration')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                activeTab === 'remuneration'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
              Contract Schedule
            </button>
          )}

          {!isContractorUser && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'invoices'}
              onClick={() => setActiveTab('invoices')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                activeTab === 'invoices'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
              Fee Invoices ({consultant.invoices?.length || 0})
            </button>
          )}

          {!isContractorUser && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'personnel'}
              onClick={() => setActiveTab('personnel')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                activeTab === 'personnel'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Personnel ({consultant.personnel?.length || 0})
            </button>
          )}

          {(isAdmin || isEraUser || isContractorUser) && !isConsultantUser && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'kpis'}
              onClick={() => setActiveTab('kpis')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                activeTab === 'kpis'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              Evaluations
            </button>
          )}

          {!isConsultantUser && !isContractorUser && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'history'}
              onClick={() => setActiveTab('history')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                activeTab === 'history'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              History
              {(consultant.previousConsultants?.length || 0) > 0 && ` (${consultant.previousConsultants?.length})`}
            </button>
          )}

          {isAdmin && !isConsultantUser && !isContractorUser && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'personnel_audit'}
              onClick={() => setActiveTab('personnel_audit')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                activeTab === 'personnel_audit'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Audit Log
              {(consultant.personnelAuditLog?.length || 0) > 0 && ` (${consultant.personnelAuditLog?.length})`}
            </button>
          )}
        </nav>
      </div>

      {/* In-App Toast */}
      {inAppNotification && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border flex items-center gap-3 max-w-md text-xs font-medium ${
            inAppNotification.type === 'success'
              ? 'bg-emerald-950 text-emerald-100 border-emerald-700'
              : inAppNotification.type === 'warning'
              ? 'bg-amber-950 text-amber-100 border-amber-700'
              : 'bg-slate-900 text-slate-100 border-slate-700'
          }`}
        >
          {inAppNotification.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : inAppNotification.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-blue-400 shrink-0" />
          )}
          <span className="flex-1">{inAppNotification.message}</span>
          <button
            type="button"
            onClick={() => setInAppNotification(null)}
            className="text-white/70 hover:text-white p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB: AGREEMENT & CONTRACT TERMS */}
      {activeTab === 'contract_terms' && (
        <div className="space-y-6">
          {isContractLocked && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 px-4 py-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 dark:text-amber-200">
              <div className="flex items-start gap-2.5 text-xs">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                <div>
                  <div className="font-semibold">Contract Data Locked by Admin</div>
                  <div className="opacity-85 mt-0.5">
                    Contract profile, remuneration terms, staff fees, and reimbursables remain locked until a continuation consultant is assigned.
                  </div>
                </div>
              </div>
              {!isReadonly && (
                <button
                  type="button"
                  onClick={handleOpenAssignNewConsultant}
                  className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-center"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Assign Continuation
                </button>
              )}
            </div>
          )}

          {/* Unified Contract Profile Surface */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
              {/* Agreement & Contractual Terms */}
              <div className="lg:col-span-2 p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Agreement & Contractual Terms
                    </h3>
                    <p className="text-xs text-slate-500">Consultancy particulars and baseline dates</p>
                  </div>
                  {!isReadonly && !isContractLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setConsultantForm(consultant);
                        setEditModalSection('all');
                        setModalError(null);
                        setIsEditConsultantOpen(true);
                      }}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Contract
                    </button>
                  )}
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-xs">
                  <div>
                    <dt className="text-[11px] font-medium text-slate-500">Consulting Firm</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">{consultant.firmName || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-slate-500">Association Arrangement</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {consultant.associationType || 'Sole Consultant'}
                    </dd>
                    {consultant.associationType !== 'Sole Consultant' && consultant.jvPartners && (
                      <dd className="text-[11px] text-slate-500 mt-0.5">{consultant.jvPartners}</dd>
                    )}
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-slate-500">Contract Reference</dt>
                    <dd className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                      {consultant.contractRefNo || 'N/A'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-slate-500">Remuneration Model</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {consultant.contractType || 'Time-Based'} ({isUsdColumnsVisible ? 'ETB + USD' : 'ETB Only'})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-slate-500">Contract Signing Date</dt>
                    <dd className="font-mono font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                      {consultant.contractSignDate || 'N/A'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-slate-500">Commencement Date</dt>
                    <dd className="font-mono font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                      {consultant.commencementDate || 'N/A'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-slate-500">Original Completion Date</dt>
                    <dd className="font-mono font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                      {consultant.originalCompletionDate || 'N/A'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-slate-500">Revised / Approved Completion</dt>
                    <dd className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {consultant.revisedCompletionDate || consultant.originalCompletionDate || 'N/A'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <dt className="text-[11px] font-medium text-slate-500 flex items-center gap-2 flex-wrap">
                        <span>USD Payment Option</span>
                        {isContractLocked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>Locked with contract amount</span>
                          </span>
                        )}
                      </dt>
                      <dd className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                        {isUsdColumnsVisible
                          ? `Dual-currency active across all sub-pages: Total = (USD × ${activeExchangeRate.toFixed(2)}) + ETB`
                          : 'ETB-only mode across Contract Data Entry, Fee Invoices, Personnel, and Summary'}
                      </dd>
                    </div>
                    <div
                      className="flex flex-wrap items-center gap-2 shrink-0"
                      title={
                        isContractLocked
                          ? 'USD option and exchange rate are locked while the contract amount is locked'
                          : isReadonly
                            ? 'Read-only access'
                            : undefined
                      }
                    >
                      <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
                        <button
                          type="button"
                          disabled={isReadonly || isContractLocked}
                          onClick={() => {
                            if (isUsdColumnsVisible) handleToggleUsdColumns(false);
                          }}
                          className={`px-3 py-1.5 rounded-md font-semibold transition whitespace-nowrap shrink-0 ${
                            !isUsdColumnsVisible
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          } ${isReadonly || isContractLocked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          USD: OFF
                        </button>
                        <button
                          type="button"
                          disabled={isReadonly || isContractLocked}
                          onClick={() => {
                            if (!isUsdColumnsVisible) handleToggleUsdColumns(true);
                          }}
                          className={`px-3 py-1.5 rounded-md font-semibold transition whitespace-nowrap shrink-0 ${
                            isUsdColumnsVisible
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          } ${isReadonly || isContractLocked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          USD: ON
                        </button>
                      </div>

                      {isUsdColumnsVisible && (
                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
                          <span className="text-slate-500 font-medium whitespace-nowrap">1 USD =</span>
                          <input
                            type="number"
                            step="0.01"
                            disabled={isReadonly || isContractLocked}
                            value={rateInputTerms}
                            onChange={(e) => setRateInputTerms(parseFloat(e.target.value) || 0)}
                            className={`w-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                              isReadonly || isContractLocked ? 'opacity-60 cursor-not-allowed' : ''
                            }`}
                          />
                          <span className="text-slate-500 font-mono">ETB</span>
                          {!isReadonly && !isContractLocked && (
                            <button
                              type="button"
                              onClick={() => handleSaveExchangeRate(rateInputTerms)}
                              className="px-2 py-0.5 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold rounded cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Apply
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  {consultant.scopeOfServices && (
                    <div className="sm:col-span-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Scope of Services</dt>
                      <dd className="text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                        {consultant.scopeOfServices}
                      </dd>
                    </div>
                  )}
                </dl>

                {/* Quick workflow jumps */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setActiveTab('remuneration')}
                    className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                  >
                    <span>Open Contract Schedule</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('invoices')}
                    className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                  >
                    <span>Open Fee Invoices</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('personnel')}
                    className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                  >
                    <span>Manage Personnel</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Head Office, Resident Engineer & Continuation */}
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">Head Office</h4>
                    {!isReadonly && !isContractLocked && (
                      <button
                        type="button"
                        onClick={() => {
                          setHeadOfficeForm({
                            headOfficeAddress: consultant.headOfficeAddress || '',
                            headOfficePhone: consultant.headOfficePhone || '',
                            headOfficeEmail: consultant.headOfficeEmail || '',
                            headOfficeContactPerson: consultant.headOfficeContactPerson || ''
                          });
                          setIsEditHeadOfficeQuickOpen(true);
                        }}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                      >
                        <Edit3 className="w-3 h-3" aria-hidden="true" />
                        Edit
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5 text-slate-700 dark:text-slate-300">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {consultant.headOfficeContactPerson || 'Corporate Liaison Not Specified'}
                    </div>
                    <div className="flex items-start gap-1.5 text-slate-600 dark:text-slate-400">
                      <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{consultant.headOfficeAddress || 'Address not specified'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-slate-700 dark:text-slate-300">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span>{consultant.headOfficePhone || 'N/A'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 truncate">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">{consultant.headOfficeEmail || 'N/A'}</span>
                    </div>
                  </div>
                </div>

                <div className="p-5 space-y-2">
                  <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">Resident Engineer</h4>
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    {consultant.residentEngineerName || 'Not assigned'}
                  </div>
                  <div className="space-y-1 text-slate-600 dark:text-slate-300">
                    {consultant.residentEngineerPhone && (
                      <div className="flex items-center gap-1.5 font-mono">
                        <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        <span>{consultant.residentEngineerPhone}</span>
                      </div>
                    )}
                    {consultant.residentEngineerEmail && (
                      <div className="flex items-center gap-1.5 truncate">
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="truncate">{consultant.residentEngineerEmail}</span>
                      </div>
                    )}
                    {consultant.siteOfficeLocation && (
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{consultant.siteOfficeLocation}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">Service Continuation</h4>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                      Archived: {consultant.previousConsultants?.length || 0}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('history')}
                      className="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:underline flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                    >
                      <History className="w-3.5 h-3.5" aria-hidden="true" />
                      History
                    </button>
                    {!isReadonly && (
                      <button
                        type="button"
                        onClick={handleOpenAssignNewConsultant}
                        className="ml-auto min-h-[34px] px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        Assign Continuation
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: CONTRACT DATA ENTRY & REMUNERATION */}
      {activeTab === 'remuneration' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <ContractAmountTab
            project={project}
            consultant={consultant}
            isReadonly={isReadonly || isContractLocked}
            currentUser={currentUser}
            onUpdateProject={onUpdateProject}
            viewCurrency={viewCurrency}
            exchangeRate={activeExchangeRate}
            onCurrencyToggle={setViewCurrency}
            onSaveExchangeRate={handleSaveExchangeRate}
            isUsdEnabled={isUsdColumnsVisible}
            onNavigateToInvoices={() => {
              setActiveTab('invoices');
              setInvoiceViewMode('table');
            }}
            onNavigateToPersonnel={() => setActiveTab('personnel')}
            onNavigateToHistory={() => setActiveTab('history')}
          />
        </div>
      )}

      {/* TAB: FEE INVOICES & PAYMENTS */}
      {activeTab === 'invoices' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <Receipt className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                <span className="font-semibold text-slate-900 dark:text-white">Fee Invoices</span>
                <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">({filteredInvoices.length})</span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span className={isProjectInDlp ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                  {isProjectInDlp ? 'DLP billing active' : 'DLP table activates when project is Completed'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div role="tablist" aria-label="Invoice view mode" className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg text-xs font-medium">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={invoiceViewMode === 'calculationTables'}
                    onClick={() => setInvoiceViewMode('calculationTables')}
                    className={`min-h-[32px] px-2.5 py-1 rounded-md whitespace-nowrap shrink-0 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      invoiceViewMode === 'calculationTables'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Calculator
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={invoiceViewMode === 'table'}
                    onClick={() => setInvoiceViewMode('table')}
                    className={`min-h-[32px] px-2.5 py-1 rounded-md whitespace-nowrap shrink-0 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      invoiceViewMode === 'table'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    All Invoices
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={invoiceViewMode === 'cards'}
                    onClick={() => setInvoiceViewMode('cards')}
                    className={`min-h-[32px] px-2.5 py-1 rounded-md whitespace-nowrap shrink-0 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      invoiceViewMode === 'cards'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Cards
                  </button>
                </div>

                {!isReadonly && (
                  <button
                    type="button"
                    onClick={handleOpenAddInvoice}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    New Invoice
                  </button>
                )}
              </div>
            </div>

            {invoiceViewMode !== 'calculationTables' && (
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="text"
                    aria-label="Search invoices"
                    placeholder="Search invoice #, billing period, payment reference..."
                    value={invoiceSearch}
                    onChange={(e) => setInvoiceSearch(e.target.value)}
                    className="w-full min-h-[36px] pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 text-slate-900 dark:text-white"
                  />
                </div>

                <select
                  aria-label="Filter invoices by status"
                  value={invoiceStatusFilter}
                  onChange={(e) => setInvoiceStatusFilter(e.target.value)}
                  className="min-h-[36px] text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Submitted">Submitted</option>
                  <option value="Certified">Certified</option>
                  <option value="Paid">Paid</option>
                  <option value="Pending">Pending</option>
                  <option value="Rejected">Rejected</option>
                </select>

                <select
                  aria-label="Filter invoices by date period"
                  value={invoiceDatePreset}
                  onChange={(e) => handleSelectDatePreset(e.target.value as typeof invoiceDatePreset)}
                  className="min-h-[36px] text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <option value="ALL">All Periods</option>
                  <option value="THIS_YEAR">This Year</option>
                  <option value="LAST_6_MONTHS">Last 6 Months</option>
                  <option value="THIS_QUARTER">This Quarter</option>
                  <option value="CUSTOM">Custom Range</option>
                </select>

                {invoiceDatePreset === 'CUSTOM' && (
                  <>
                    <input
                      type="date"
                      value={invoiceStartDate}
                      onChange={(e) => setInvoiceStartDate(e.target.value)}
                      className="text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5"
                    />
                    <input
                      type="date"
                      value={invoiceEndDate}
                      onChange={(e) => setInvoiceEndDate(e.target.value)}
                      className="text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5"
                    />
                  </>
                )}

                {invoiceViewMode === 'table' && !isReadonly && (
                  <button
                    type="button"
                    onClick={() => setIsInlineTableEdit(!isInlineTableEdit)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1 cursor-pointer ${
                      isInlineTableEdit
                        ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
                        : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {isInlineTableEdit ? 'Done Editing' : 'Inline Edit'}
                  </button>
                )}
              </div>
            )}
          </div>

          {invoiceViewMode === 'calculationTables' ? (
            <MonthlyInvoiceCalculationTable
              project={project}
              consultant={consultant}
              activeInvoice={selectedInvoiceForPdfModal}
              viewCurrency={viewCurrency}
              exchangeRate={activeExchangeRate}
              onSaveInvoice={(computedInvoice) => {
                const currentList = consultant.invoices || [];
                const existingIdx = currentList.findIndex(
                  (i) => i.invoiceNo === computedInvoice.invoiceNo || i.id === computedInvoice.id
                );
                const updatedList =
                  existingIdx >= 0
                    ? currentList.map((item, idx) => (idx === existingIdx ? computedInvoice : item))
                    : [computedInvoice, ...currentList];
                saveConsultantData(
                  { ...consultant, invoices: updatedList },
                  `Saved Monthly Supervision Invoice ${computedInvoice.invoiceNo}`
                );
                setSelectedInvoiceForPdfModal(computedInvoice);
              }}
              onProceedToNextMonth={(currentLockedInvoice, newMonthInvoice) => {
                const currentList = consultant.invoices || [];
                const updatedList = currentList.map((inv) =>
                  inv.invoiceNo === currentLockedInvoice.invoiceNo || inv.id === currentLockedInvoice.id
                    ? { ...currentLockedInvoice, isPreviousInvoiceLocked: true, isPaymentSaved: true, paymentLocked: true }
                    : { ...inv, isPreviousInvoiceLocked: true, paymentLocked: true, isPaymentSaved: true }
                );
                if (!updatedList.some((inv) => inv.id === currentLockedInvoice.id || inv.invoiceNo === currentLockedInvoice.invoiceNo)) {
                  updatedList.unshift({
                    ...currentLockedInvoice,
                    isPreviousInvoiceLocked: true,
                    isPaymentSaved: true,
                    paymentLocked: true
                  });
                }
                saveConsultantData(
                  { ...consultant, invoices: [newMonthInvoice, ...updatedList] },
                  `Processed next month invoice ${newMonthInvoice.invoiceNo} and locked ${currentLockedInvoice.invoiceNo}`
                );
                setSelectedInvoiceForPdfModal(newMonthInvoice);
              }}
              onUpdateConsultantPersonnel={(updatedPersonnel) => {
                saveConsultantData(
                  { ...consultant, personnel: updatedPersonnel },
                  'Updated personnel man-months from invoice calculation table'
                );
              }}
              onUpdateContractReimbursables={(reimbursables) => {
                const c1 = consultant.contractAmountSchedule?.condition1;
                if (c1?.reimbursableEnabled === false) return;
                const newTotal = reimbursables.reduce(
                  (s, r) => s + (Number(r.amountEtb ?? r.contractAmount) || 0),
                  0
                );
                saveConsultantData(
                  {
                    ...consultant,
                    contractAmountSchedule: {
                      ...consultant.contractAmountSchedule,
                      condition1: {
                        ...(c1 || {}),
                        reimbursableList: reimbursables,
                        reimbursableTotal: newTotal,
                        summary: { ...(c1?.summary || {}), reimbursableExpenses: newTotal }
                      } as ContractCondition1Data
                    }
                  },
                  'Synced reimbursables from invoice calculation table to Contract Amount'
                );
              }}
              onBackToLedger={() => setInvoiceViewMode('table')}
              onSelectInvoice={(inv) => setSelectedInvoiceForPdfModal(inv)}
              onNavigateToContractAmount={() => setActiveTab('remuneration')}
            />
          ) : invoiceViewMode === 'cards' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredInvoices.length === 0 ? (
                <div className="col-span-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-slate-400">
                  <Receipt className="w-7 h-7 mx-auto mb-2 opacity-40" />
                  <p className="text-sm font-semibold">No invoices match the current filter.</p>
                </div>
              ) : (
                filteredInvoices.map((inv) => {
                  const totalDeductions = (inv.advanceDeductionEtb || 0) + (inv.taxDeductionEtb || 0);
                  const isUnpaid = inv.status !== 'Paid' && inv.status !== 'Rejected';
                  let ageDays = 0;
                  let isMaturedOverdue = false;
                  const refDateStr = inv.submissionDate || inv.certificationDate;
                  if (refDateStr && isUnpaid) {
                    const d = new Date(refDateStr);
                    if (!isNaN(d.getTime())) {
                      ageDays = Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
                      if (ageDays > 56) isMaturedOverdue = true;
                    }
                  }
                  const isLocked = Boolean(inv.isPreviousInvoiceLocked || inv.paymentLocked || inv.isPaymentSaved);

                  return (
                    <div
                      key={inv.id}
                      className={`bg-white dark:bg-slate-900 border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                        isMaturedOverdue ? 'border-rose-300 dark:border-rose-800' : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEditInvoice(inv)}
                            className="text-sm font-bold font-mono text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            {inv.invoiceNo}
                          </button>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                              inv.status === 'Paid'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : inv.status === 'Certified'
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                : isMaturedOverdue
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                : 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                            }`}
                          >
                            {isMaturedOverdue ? `Overdue (${ageDays}d)` : inv.status}
                          </span>
                        </div>

                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          <div>{inv.billingPeriod}</div>
                          <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                            Submitted: {inv.submissionDate || '-'}
                          </div>
                        </div>

                        <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono tabular-nums">
                          <div className="py-1.5 flex justify-between">
                            <dt className="font-sans text-slate-500">Gross Claim</dt>
                            <dd className="font-semibold text-slate-900 dark:text-white">
                              {formatAccounting(inv.grossAmountEtb || 0, 'ETB')}
                            </dd>
                          </div>
                          <div className="py-1.5 flex justify-between">
                            <dt className="font-sans text-slate-500">Net Payable</dt>
                            <dd className="font-bold text-emerald-600 dark:text-emerald-400">
                              {formatAccounting(inv.netAmountEtb || 0, 'ETB')}
                            </dd>
                          </div>
                          {totalDeductions > 0 && (
                            <div className="py-1.5 flex justify-between text-rose-600 dark:text-rose-400">
                              <dt className="font-sans">Deductions</dt>
                              <dd>-{formatAccounting(totalDeductions, 'ETB')}</dd>
                            </div>
                          )}
                        </dl>
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                        <button
                          type="button"
                          onClick={() => handleOpenEditInvoice(inv)}
                          className="font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          Open Invoice
                        </button>
                        {!isReadonly && (
                          isLocked ? (
                            <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDeleteInvoice(inv.id, inv.invoiceNo)}
                              className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded cursor-pointer"
                              title="Delete invoice"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                    <tr>
                      <th
                        onClick={() => {
                          if (invoiceSortField === 'invoiceNo') setInvoiceSortOrder(invoiceSortOrder === 'asc' ? 'desc' : 'asc');
                          else {
                            setInvoiceSortField('invoiceNo');
                            setInvoiceSortOrder('asc');
                          }
                        }}
                        className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                      >
                        <div className="flex items-center gap-1">
                          <span>Invoice #</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </div>
                      </th>
                      <th className="py-3 px-3">Billing Period</th>
                      <th
                        onClick={() => {
                          if (invoiceSortField === 'submissionDate')
                            setInvoiceSortOrder(invoiceSortOrder === 'asc' ? 'desc' : 'asc');
                          else {
                            setInvoiceSortField('submissionDate');
                            setInvoiceSortOrder('desc');
                          }
                        }}
                        className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                      >
                        <div className="flex items-center gap-1">
                          <span>Submitted</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </div>
                      </th>
                      <th className="py-3 px-3 text-center">Payment Due (56d)</th>
                      <th
                        onClick={() => {
                          if (invoiceSortField === 'grossAmountEtb')
                            setInvoiceSortOrder(invoiceSortOrder === 'asc' ? 'desc' : 'asc');
                          else {
                            setInvoiceSortField('grossAmountEtb');
                            setInvoiceSortOrder('desc');
                          }
                        }}
                        className="py-3 px-3 text-right cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                      >
                        <div className="flex items-center justify-end gap-1">
                          <span>Gross (ETB)</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </div>
                      </th>
                      {hasUsdPayments && <th className="py-3 px-3 text-right">Gross (USD)</th>}
                      <th className="py-3 px-3 text-right">Deductions</th>
                      {hasUsdPayments && <th className="py-3 px-3 text-right">Deductions (USD)</th>}
                      <th
                        onClick={() => {
                          if (invoiceSortField === 'netAmountEtb')
                            setInvoiceSortOrder(invoiceSortOrder === 'asc' ? 'desc' : 'asc');
                          else {
                            setInvoiceSortField('netAmountEtb');
                            setInvoiceSortOrder('desc');
                          }
                        }}
                        className="py-3 px-3 text-right cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                      >
                        <div className="flex items-center justify-end gap-1">
                          <span>Net Payable (ETB)</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </div>
                      </th>
                      {hasUsdPayments && (
                        <th
                          onClick={() => {
                            if (invoiceSortField === 'foreignCurrencyAmount')
                              setInvoiceSortOrder(invoiceSortOrder === 'asc' ? 'desc' : 'asc');
                            else {
                              setInvoiceSortField('foreignCurrencyAmount');
                              setInvoiceSortOrder('desc');
                            }
                          }}
                          className="py-3 px-3 text-right cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Net (USD)</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </div>
                        </th>
                      )}
                      <th
                        onClick={() => {
                          if (invoiceSortField === 'status') setInvoiceSortOrder(invoiceSortOrder === 'asc' ? 'desc' : 'asc');
                          else {
                            setInvoiceSortField('status');
                            setInvoiceSortOrder('asc');
                          }
                        }}
                        className="py-3 px-3 text-center cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                      >
                        <div className="flex items-center justify-center gap-1">
                          <span>Status</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </div>
                      </th>
                      <th className="py-3 px-3">Payment Ref</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={hasUsdPayments ? 13 : 10} className="py-10 text-center text-slate-400">
                          No invoices match the current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredInvoices.map((inv) => {
                        const totalDeductions = (inv.advanceDeductionEtb || 0) + (inv.taxDeductionEtb || 0);
                        const isUnpaid = inv.status !== 'Paid' && inv.status !== 'Rejected';
                        const refDateStr = inv.submissionDate || inv.certificationDate;
                        let ageDays = 0;
                        let dueDateStr = '';
                        let isMaturedOverdue = false;
                        if (refDateStr) {
                          const d = new Date(refDateStr);
                          if (!isNaN(d.getTime())) {
                            ageDays = Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
                            dueDateStr = new Date(d.getTime() + 56 * 86400000).toISOString().split('T')[0];
                            if (ageDays > 56 && isUnpaid) isMaturedOverdue = true;
                          }
                        }
                        const isRowLocked = Boolean(
                          inv.isPreviousInvoiceLocked || inv.paymentLocked || inv.isPaymentSaved || inv.status === 'Paid'
                        );

                        if (isInlineTableEdit && !isReadonly) {
                          return (
                            <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={inv.invoiceNo}
                                  disabled={isRowLocked}
                                  onChange={(e) => handleUpdateInlineInvoiceField(inv.id, 'invoiceNo', e.target.value)}
                                  className="w-28 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs disabled:opacity-60"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={inv.billingPeriod}
                                  disabled={isRowLocked}
                                  onChange={(e) => handleUpdateInlineInvoiceField(inv.id, 'billingPeriod', e.target.value)}
                                  className="w-40 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs disabled:opacity-60"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="date"
                                  value={inv.submissionDate || ''}
                                  disabled={isRowLocked}
                                  onChange={(e) => handleUpdateInlineInvoiceField(inv.id, 'submissionDate', e.target.value)}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs disabled:opacity-60"
                                />
                              </td>
                              <td className="py-2 px-3 text-center font-mono text-[11px] text-slate-500">
                                {dueDateStr || '-'}
                              </td>
                              <td className="py-2 px-3 text-right">
                                <input
                                  type="number"
                                  value={inv.grossAmountEtb || 0}
                                  disabled={isRowLocked}
                                  onChange={(e) =>
                                    handleUpdateInlineInvoiceField(inv.id, 'grossAmountEtb', parseFloat(e.target.value) || 0)
                                  }
                                  className="w-28 text-right px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs disabled:opacity-60"
                                />
                              </td>
                              {hasUsdPayments && (
                                <td className="py-2 px-3 text-right">
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={inv.grossAmountUsd || 0}
                                    disabled={isRowLocked}
                                    onChange={(e) =>
                                      handleUpdateInlineInvoiceField(inv.id, 'grossAmountUsd', parseFloat(e.target.value) || 0)
                                    }
                                    className="w-24 text-right px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs disabled:opacity-60"
                                  />
                                </td>
                              )}
                              <td className="py-2 px-3 text-right">
                                <input
                                  type="number"
                                  value={inv.advanceDeductionEtb || 0}
                                  disabled={isRowLocked}
                                  onChange={(e) =>
                                    handleUpdateInlineInvoiceField(inv.id, 'advanceDeductionEtb', parseFloat(e.target.value) || 0)
                                  }
                                  className="w-24 text-right px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs disabled:opacity-60"
                                />
                              </td>
                              {hasUsdPayments && (
                                <td className="py-2 px-3 text-right">
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={inv.advanceDeductionUsd || 0}
                                    disabled={isRowLocked}
                                    onChange={(e) =>
                                      handleUpdateInlineInvoiceField(inv.id, 'advanceDeductionUsd', parseFloat(e.target.value) || 0)
                                    }
                                    className="w-24 text-right px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs disabled:opacity-60"
                                  />
                                </td>
                              )}
                              <td className="py-2 px-3 text-right">
                                <input
                                  type="number"
                                  value={inv.netAmountEtb || 0}
                                  disabled={isRowLocked}
                                  onChange={(e) =>
                                    handleUpdateInlineInvoiceField(inv.id, 'netAmountEtb', parseFloat(e.target.value) || 0)
                                  }
                                  className="w-28 text-right px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs font-semibold disabled:opacity-60"
                                />
                              </td>
                              {hasUsdPayments && (
                                <td className="py-2 px-3 text-right">
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={inv.netAmountUsd || inv.foreignCurrencyAmount || 0}
                                    disabled={isRowLocked}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      handleUpdateInlineInvoiceField(inv.id, 'netAmountUsd', val);
                                      handleUpdateInlineInvoiceField(inv.id, 'foreignCurrencyAmount', val);
                                    }}
                                    className="w-24 text-right px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs disabled:opacity-60"
                                  />
                                </td>
                              )}
                              <td className="py-2 px-3 text-center">
                                <select
                                  value={inv.status}
                                  disabled={isRowLocked && inv.status === 'Paid'}
                                  onChange={(e) => handleUpdateInlineInvoiceField(inv.id, 'status', e.target.value)}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                                >
                                  <option value="Submitted">Submitted</option>
                                  <option value="Certified">Certified</option>
                                  <option value="Paid">Paid</option>
                                  <option value="Pending">Pending</option>
                                  <option value="Rejected">Rejected</option>
                                </select>
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={inv.paymentReference || ''}
                                  onChange={(e) => handleUpdateInlineInvoiceField(inv.id, 'paymentReference', e.target.value)}
                                  className="w-32 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                                />
                              </td>
                              <td className="py-2 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditInvoice(inv)}
                                  className="text-blue-600 hover:underline text-xs font-semibold cursor-pointer"
                                >
                                  Open
                                </button>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={inv.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                            <td className="py-3 px-3 font-mono font-semibold">
                              <button
                                type="button"
                                onClick={() => handleOpenEditInvoice(inv)}
                                className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                {inv.invoiceNo}
                              </button>
                            </td>
                            <td className="py-3 px-3 text-slate-700 dark:text-slate-200">
                              <div>{inv.billingPeriod}</div>
                              {inv.attendanceRecords && inv.attendanceRecords.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('personnel')}
                                  className="text-[11px] text-slate-500 hover:text-blue-600 cursor-pointer"
                                >
                                  {inv.attendanceRecords.length} staff billed
                                </button>
                              )}
                            </td>
                            <td className="py-3 px-3 font-mono text-slate-500">{inv.submissionDate || '-'}</td>
                            <td className="py-3 px-3 text-center font-mono text-[11px]">
                              {inv.status === 'Paid' ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">Settled</span>
                              ) : isMaturedOverdue ? (
                                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                  +{ageDays - 56}d overdue
                                </span>
                              ) : dueDateStr ? (
                                <span className="text-slate-500">{56 - ageDays}d left</span>
                              ) : (
                                '-'
                              )}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {formatAccounting(inv.grossAmountEtb || 0, '')}
                            </td>
                            {hasUsdPayments && (
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {formatAccounting(inv.grossAmountUsd || 0, '')}
                              </td>
                            )}
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                              {totalDeductions > 0 ? `-${formatAccounting(totalDeductions, '')}` : '-'}
                            </td>
                            {hasUsdPayments && (
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                                {inv.advanceDeductionUsd || inv.taxDeductionUsd
                                  ? `-${formatAccounting((inv.advanceDeductionUsd || 0) + (inv.taxDeductionUsd || 0), '')}`
                                  : '-'}
                              </td>
                            )}
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                              {formatAccounting(inv.netAmountEtb || 0, '')}
                            </td>
                            {hasUsdPayments && (
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                {formatAccounting(inv.netAmountUsd || 0, '')}
                              </td>
                            )}
                            <td className="py-3 px-3 text-center">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                                  inv.status === 'Paid'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : inv.status === 'Certified'
                                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                    : isMaturedOverdue
                                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {inv.status === 'Paid' && <CheckCircle2 className="w-3 h-3" />}
                                {inv.status === 'Certified' && <FileCheck className="w-3 h-3" />}
                                {isMaturedOverdue ? 'Overdue' : inv.status}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              <div className="truncate max-w-[140px]">{inv.paymentReference || '-'}</div>
                            </td>
                            <td className="py-3 px-3 text-right">
                              {!isReadonly ? (
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditInvoice(inv)}
                                    title="Open invoice calculation tables"
                                    className="p-1.5 rounded hover:bg-blue-50 dark:hover:bg-blue-950/30 text-blue-600 dark:text-blue-400 cursor-pointer"
                                  >
                                    <Calculator className="w-3.5 h-3.5" />
                                  </button>
                                  {inv.isPreviousInvoiceLocked || inv.paymentLocked || inv.isPaymentSaved ? (
                                    <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteInvoice(inv.id, inv.invoiceNo)}
                                      title="Delete invoice"
                                      className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ) : (
                                '-'
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot className="bg-slate-50 dark:bg-slate-800/80 font-bold border-t border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums">
                    <tr>
                      <td colSpan={4} className="py-3 px-3 font-sans text-right text-slate-600 dark:text-slate-300">
                        Total Certified / Claimed:
                      </td>
                      <td className="py-3 px-3 text-right text-slate-900 dark:text-white">
                        {formatAccounting(invoiceTotals.totalGross, '')} ETB
                      </td>
                      {hasUsdPayments && (
                        <td className="py-3 px-3 text-right text-slate-900 dark:text-white">
                          ${formatAccounting(invoiceTotals.totalGrossUsd, '')}
                        </td>
                      )}
                      <td className="py-3 px-3 text-right text-rose-600 dark:text-rose-400">
                        -{formatAccounting(invoiceTotals.totalDeductions, '')} ETB
                      </td>
                      {hasUsdPayments && (
                        <td className="py-3 px-3 text-right text-rose-600 dark:text-rose-400">
                          {invoiceTotals.totalDeductionsUsd > 0 ? `-$${formatAccounting(invoiceTotals.totalDeductionsUsd, '')}` : '-'}
                        </td>
                      )}
                      <td className="py-3 px-3 text-right text-emerald-600 dark:text-emerald-400">
                        {formatAccounting(invoiceTotals.totalNet, '')} ETB
                      </td>
                      {hasUsdPayments && (
                        <td className="py-3 px-3 text-right text-emerald-600 dark:text-emerald-400">
                          ${formatAccounting(invoiceTotals.totalNetUsd, '')}
                        </td>
                      )}
                      <td colSpan={3} className="py-3 px-3 font-sans text-xs font-medium text-slate-600 dark:text-slate-300">
                        Contract Fee: {formatAccounting(invoiceTotals.combinedContractFee, 'ETB')} ({invoiceTotals.utilization.toFixed(1)}% used)
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: ASSIGNED PERSONNEL DIRECTORY */}
      {activeTab === 'personnel' && (
        <div className="space-y-4">
          {/* Unified Filter & Toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg text-xs font-medium">
                {[
                  { id: 'ALL', label: `All (${personnelSummary.totalCount})`, active: personnelStatusFilter === 'ALL' && personnelCategoryFilter === 'ALL' },
                  { id: 'Active', label: `Active (${personnelSummary.activeCount})`, active: personnelStatusFilter === 'Active' && personnelCategoryFilter === 'ALL' },
                  { id: 'KEY', label: `Key Experts (${personnelSummary.keyStaffCount})`, active: personnelCategoryFilter === 'Key Personnel' },
                  { id: 'Demobilized', label: `Demobilized (${personnelSummary.demobilizedCount})`, active: personnelStatusFilter === 'Demobilized' && personnelCategoryFilter === 'ALL' },
                  { id: 'Replaced', label: `Replaced (${personnelSummary.replacedCount})`, active: personnelStatusFilter === 'Replaced' && personnelCategoryFilter === 'ALL' }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={f.active}
                    onClick={() => {
                      if (f.id === 'ALL') {
                        setPersonnelStatusFilter('ALL');
                        setPersonnelCategoryFilter('ALL');
                      } else if (f.id === 'KEY') {
                        setPersonnelStatusFilter('ALL');
                        setPersonnelCategoryFilter(personnelCategoryFilter === 'Key Personnel' ? 'ALL' : 'Key Personnel');
                      } else {
                        setPersonnelCategoryFilter('ALL');
                        setPersonnelStatusFilter(f.id);
                      }
                    }}
                    className={`min-h-[32px] px-2.5 py-1 rounded-md whitespace-nowrap shrink-0 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      f.active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCrossModuleSyncAll}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Sync Rates & MM
                </button>

                <div role="tablist" aria-label="Personnel view mode" className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg text-xs font-medium">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={personnelViewMode === 'table'}
                    onClick={() => setPersonnelViewMode('table')}
                    className={`min-h-[32px] px-2.5 py-1 rounded-md whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      personnelViewMode === 'table'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Table className="w-3.5 h-3.5" aria-hidden="true" />
                    Table
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={personnelViewMode === 'cards'}
                    onClick={() => setPersonnelViewMode('cards')}
                    className={`min-h-[32px] px-2.5 py-1 rounded-md whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      personnelViewMode === 'cards'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    Cards
                  </button>
                </div>

                {!isReadonly && (
                  <button
                    type="button"
                    onClick={handleOpenAddPersonnel}
                    className="min-h-[36px] px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    New Staff
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Search personnel"
                  placeholder="Search staff by name, position, qualification, station, or email..."
                  value={personnelSearch}
                  onChange={(e) => setPersonnelSearch(e.target.value)}
                  className="w-full min-h-[36px] pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 text-slate-900 dark:text-white"
                />
              </div>
              <select
                aria-label="Filter personnel by category"
                value={personnelCategoryFilter}
                onChange={(e) => setPersonnelCategoryFilter(e.target.value)}
                className="min-h-[36px] text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <option value="ALL">All Categories</option>
                <option value="Key Personnel">Key Personnel</option>
                <option value="Non-Key Professional">Non-Key Professional</option>
                <option value="Sub-Professional">Sub-Professional</option>
                <option value="Technical Support">Technical Support</option>
                <option value="Administrative Support">Administrative Support</option>
              </select>
            </div>
          </div>

          {personnelViewMode === 'cards' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPersonnel.length === 0 ? (
                <div className="col-span-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-slate-400">
                  <Users className="w-7 h-7 mx-auto mb-2 opacity-40" />
                  <p className="text-sm font-semibold">No assigned personnel matching your criteria.</p>
                </div>
              ) : (
                filteredPersonnel.map((p, idx) => {
                  const isActive = p.status === 'Active';
                  const rate =
                    p.rateEtb || contractRatesMap[p.position?.toLowerCase().trim()] || contractRatesMap[p.name?.toLowerCase().trim()] || 0;
                  const rateUsd =
                    p.rateUsd || contractRatesUsdMap[p.position?.toLowerCase().trim()] || contractRatesUsdMap[p.name?.toLowerCase().trim()] || 0;
                  const invStat = staffAttendanceStats[p.id] || staffAttendanceStats[p.name?.toLowerCase().trim()];
                  const mmPct = p.manMonthsAllocated ? Math.min(100, ((p.manMonthsInput || 0) / p.manMonthsAllocated) * 100) : 0;

                  return (
                    <div
                      key={p.id ? `${p.id}_${idx}` : `pers_card_${idx}`}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[11px] text-slate-400">{p.category}</span>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white">{p.name}</h4>
                            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">{p.position}</p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                              isActive
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                            }`}
                          >
                            {p.status}
                          </span>
                        </div>

                        <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                          <div className="py-1.5 flex justify-between">
                            <dt className="text-slate-500">Rate (ETB/mo)</dt>
                            <dd>
                              <button
                                type="button"
                                onClick={() => setActiveTab('remuneration')}
                                className="font-mono font-semibold text-slate-900 dark:text-white hover:underline cursor-pointer"
                              >
                                {rate > 0 ? formatAccounting(rate, 'ETB') : 'Unlinked'}
                              </button>
                            </dd>
                          </div>
                          {hasUsdPayments && (
                            <div className="py-1.5 flex justify-between">
                              <dt className="text-slate-500">Rate (USD/mo)</dt>
                              <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                                {rateUsd > 0 ? `$${formatAccounting(rateUsd, '')}` : '-'}
                              </dd>
                            </div>
                          )}
                          <div className="py-1.5 flex justify-between">
                            <dt className="text-slate-500">Invoices Billed</dt>
                            <dd>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('invoices');
                                  setInvoiceSearch(p.name);
                                  setInvoiceViewMode('table');
                                }}
                                className="font-mono text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                {invStat ? `${invStat.count} inv (${invStat.totalMM.toFixed(2)} MM)` : '0 recorded'}
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            </dd>
                          </div>
                        </dl>

                        <div>
                          <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500 mb-1">
                            <span>Man-Months</span>
                            <span>
                              {Number(p.manMonthsInput || 0).toFixed(2)} / {Number(p.manMonthsAllocated || 0).toFixed(2)} MM
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                mmPct >= 100 ? 'bg-purple-600' : mmPct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.min(100, mmPct)}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setViewDetailPersonnel(p)}
                          className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                        >
                          Details
                        </button>
                        {!isReadonly && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEditPersonnel(p)}
                              title="Edit Staff"
                              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTogglePersonnelStatus(p)}
                              title={isActive ? 'Demobilize staff' : 'Reactivate staff'}
                              className={`p-1.5 rounded cursor-pointer ${
                                isActive ? 'text-rose-600 hover:bg-rose-50' : 'text-emerald-600 hover:bg-emerald-50'
                              }`}
                            >
                              {isActive ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="py-3 px-3 w-10 text-center">#</th>
                      <th
                        onClick={() => {
                          if (personnelSortField === 'name') setPersonnelSortOrder(personnelSortOrder === 'asc' ? 'desc' : 'asc');
                          else {
                            setPersonnelSortField('name');
                            setPersonnelSortOrder('asc');
                          }
                        }}
                        className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                      >
                        <div className="flex items-center gap-1">
                          <span>Personnel Name</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </div>
                      </th>
                      <th
                        onClick={() => {
                          if (personnelSortField === 'position')
                            setPersonnelSortOrder(personnelSortOrder === 'asc' ? 'desc' : 'asc');
                          else {
                            setPersonnelSortField('position');
                            setPersonnelSortOrder('asc');
                          }
                        }}
                        className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                      >
                        <div className="flex items-center gap-1">
                          <span>Position</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </div>
                      </th>
                      <th className="py-3 px-3 text-right">Rate (ETB)</th>
                      {hasUsdPayments && <th className="py-3 px-3 text-right">Rate (USD)</th>}
                      <th
                        onClick={() => {
                          if (personnelSortField === 'assignmentDate')
                            setPersonnelSortOrder(personnelSortOrder === 'asc' ? 'desc' : 'asc');
                          else {
                            setPersonnelSortField('assignmentDate');
                            setPersonnelSortOrder('asc');
                          }
                        }}
                        className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                      >
                        <div className="flex items-center gap-1">
                          <span>Assignment</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </div>
                      </th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3 text-center">Invoices</th>
                      <th
                        onClick={() => {
                          if (personnelSortField === 'manMonthsInput')
                            setPersonnelSortOrder(personnelSortOrder === 'asc' ? 'desc' : 'asc');
                          else {
                            setPersonnelSortField('manMonthsInput');
                            setPersonnelSortOrder('desc');
                          }
                        }}
                        className="py-3 px-3 text-center cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                      >
                        <div className="flex items-center justify-center gap-1">
                          <span>Man-Months</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </div>
                      </th>
                      <th
                        onClick={() => {
                          if (personnelSortField === 'status') setPersonnelSortOrder(personnelSortOrder === 'asc' ? 'desc' : 'asc');
                          else {
                            setPersonnelSortField('status');
                            setPersonnelSortOrder('asc');
                          }
                        }}
                        className="py-3 px-3 text-center cursor-pointer hover:text-slate-900 dark:hover:text-white select-none"
                      >
                        <div className="flex items-center justify-center gap-1">
                          <span>Status</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </div>
                      </th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredPersonnel.length === 0 ? (
                      <tr>
                        <td colSpan={hasUsdPayments ? 11 : 10} className="py-10 text-center text-slate-400">
                          No assigned personnel matching your criteria.
                        </td>
                      </tr>
                    ) : (
                      filteredPersonnel.map((p, idx) => {
                        const durationStr = getAssignmentDuration(p.assignmentDate, p.demobilizationDate);
                        const isActive = p.status === 'Active';
                        const isDemobOrReplaced = p.status === 'Demobilized' || p.status === 'Replaced';
                        const rate =
                          p.rateEtb || contractRatesMap[p.position?.toLowerCase().trim()] || contractRatesMap[p.name?.toLowerCase().trim()] || 0;
                        const rateUsd =
                          p.rateUsd || contractRatesUsdMap[p.position?.toLowerCase().trim()] || contractRatesUsdMap[p.name?.toLowerCase().trim()] || 0;
                        const invStat = staffAttendanceStats[p.id] || staffAttendanceStats[p.name?.toLowerCase().trim()];
                        const mmPct = p.manMonthsAllocated ? Math.min(100, ((p.manMonthsInput || 0) / p.manMonthsAllocated) * 100) : 0;

                        return (
                          <tr
                            key={p.id ? `${p.id}_${idx}` : `pers_${idx}`}
                            className={`transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                              isDemobOrReplaced ? 'opacity-65 hover:opacity-100' : ''
                            }`}
                          >
                            <td className="py-3 px-3 text-center text-slate-400 font-mono tabular-nums">{idx + 1}</td>
                            <td className="py-3 px-3">
                              <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                              {(p.contactPhone || p.contactEmail) && (
                                <div className="text-[11px] text-slate-400 truncate max-w-[180px]">
                                  {[p.contactPhone, p.contactEmail].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-medium text-slate-800 dark:text-slate-200">{p.position}</div>
                              {p.siteStation && <div className="text-[11px] text-slate-400">{p.siteStation}</div>}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums">
                              <button
                                type="button"
                                onClick={() => setActiveTab('remuneration')}
                                className="text-slate-900 dark:text-white hover:underline cursor-pointer"
                              >
                                {rate > 0 ? formatAccounting(rate, '') : '-'}
                              </button>
                            </td>
                            {hasUsdPayments && (
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {rateUsd > 0 ? `$${formatAccounting(rateUsd, '')}` : '-'}
                              </td>
                            )}
                            <td className="py-3 px-3 font-mono">
                              <div className="text-slate-800 dark:text-slate-200 flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-slate-400" />
                                <span>{p.assignmentDate || '-'}</span>
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {p.demobilizationDate ? `Ended: ${p.demobilizationDate}` : durationStr}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{p.category}</td>
                            <td className="py-3 px-3 text-center">
                              {invStat ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveTab('invoices');
                                    setInvoiceSearch(p.name);
                                    setInvoiceViewMode('table');
                                  }}
                                  className="text-blue-600 dark:text-blue-400 hover:underline font-mono text-[11px] cursor-pointer"
                                >
                                  {invStat.count} inv ({invStat.totalMM.toFixed(2)})
                                </button>
                              ) : (
                                <span className="text-slate-400 text-[11px]">-</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center font-mono tabular-nums">
                              <div className="text-slate-900 dark:text-white font-semibold">
                                {Number(p.manMonthsInput || 0).toFixed(2)} / {Number(p.manMonthsAllocated || 0).toFixed(2)}
                              </div>
                              <div className="w-16 mx-auto bg-slate-100 dark:bg-slate-800 rounded-full h-1 mt-1 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    mmPct >= 100 ? 'bg-purple-600' : mmPct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${Math.min(100, mmPct)}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                                  isActive
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : p.status === 'Replaced'
                                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                }`}
                              >
                                {p.status}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setViewDetailPersonnel(p)}
                                  title="Details"
                                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                                >
                                  <Info className="w-3.5 h-3.5" />
                                </button>
                                {!isReadonly && (
                                  <>
                                    {isActive && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenReplacePersonnel(p)}
                                        title="Replace staff"
                                        className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 cursor-pointer"
                                      >
                                        <ArrowRightLeft className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleTogglePersonnelStatus(p)}
                                      title={isActive ? 'Demobilize' : 'Reactivate'}
                                      className={`p-1.5 rounded cursor-pointer ${
                                        isActive ? 'text-rose-600 hover:bg-rose-50' : 'text-emerald-600 hover:bg-emerald-50'
                                      }`}
                                    >
                                      {isActive ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditPersonnel(p)}
                                      title="Edit"
                                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePersonnel(p.id, p.name)}
                                      title="Delete"
                                      className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: EVALUATION MATRIX */}
      {(isAdmin || isEraUser || isContractorUser) && activeTab === 'kpis' && (
        <ConsultantPerformanceKpiWidget
          project={project}
          consultant={consultant}
          onUpdateConsultant={saveConsultantData}
          onUpdateProject={onUpdateProject}
          isReadonly={isReadonly}
          isAdmin={isAdmin || isEraUser || isContractorUser}
          isMasterAdmin={isMasterAdmin}
          currentUser={currentUser}
        />
      )}

      {/* TAB: SERVICE HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-amber-600" />
                  Supervision Service History & Predecessors
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Previous supervision consultant engagements and contract transitions.
                </p>
              </div>
              {!isReadonly && (
                <button
                  type="button"
                  onClick={handleOpenAssignNewConsultant}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Assign Continuation Consultant
                </button>
              )}
            </div>

            {!consultant.previousConsultants || consultant.previousConsultants.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs">
                <strong className="text-slate-700 dark:text-slate-200">{consultant.firmName}</strong> is the initial supervision consultant on this contract.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {consultant.previousConsultants.map((hist, idx) => (
                  <div key={hist.archivedAt || idx} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono text-amber-700 dark:text-amber-400 font-semibold">
                          Term #{(consultant.previousConsultants?.length ?? 0) - idx}
                        </span>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">{hist.firmName}</h4>
                        <span className="text-xs text-slate-500">({hist.associationType || 'Sole Consultant'})</span>
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
                        <span>Ref: <strong className="font-mono text-slate-700 dark:text-slate-300">{hist.contractRefNo || 'N/A'}</strong></span>
                        <span>Commenced: <strong className="font-mono text-slate-700 dark:text-slate-300">{hist.commencementDate || 'N/A'}</strong></span>
                        <span>Handover: <strong className="font-mono text-slate-700 dark:text-slate-300">{hist.handoverDate || hist.archivedAt?.slice(0, 10)}</strong></span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {hist.transitionReason || hist.reasonForTransition || 'Service duration completed.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs text-slate-500 font-mono">
                        {hist.personnel?.length || 0} staff · {hist.invoices?.length || 0} invoices
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedHistoricalConsultant(hist)}
                        className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg cursor-pointer"
                      >
                        View Dossier
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Personnel Assignment History
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Permanent roster archive ({consultant.personnelHistory?.length || 0} records)
                </p>
              </div>
            </div>

            {!consultant.personnelHistory || consultant.personnelHistory.length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs">No historical personnel records found.</div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {consultant.personnelHistory.map((histP, hIdx) => (
                  <div key={histP.id || hIdx} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {histP.name} <span className="font-normal text-slate-500">({histP.position})</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-x-3">
                        <span>{histP.category}</span>
                        <span className="font-mono">Assigned: {histP.assignmentDate || 'N/A'}</span>
                        {histP.demobilizationDate && (
                          <span className="font-mono text-rose-600 dark:text-rose-400">
                            Ended: {histP.demobilizationDate}
                          </span>
                        )}
                        <span>Status: {histP.status}</span>
                      </div>
                      {histP.remarks && <p className="text-[11px] text-slate-500 mt-1">{histP.remarks}</p>}
                    </div>
                    {isMasterAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDeletePersonnelHistory(histP.id, histP.name)}
                        className="px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg flex items-center gap-1 cursor-pointer self-start sm:self-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Permanently Delete
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: PERSONNEL ACTION AUDIT LOG */}
      {isAdmin && activeTab === 'personnel_audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-rose-600" />
                Personnel Action Audit Log
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Showing {filteredAuditLogs.length} of {consultant.personnelAuditLog?.length || 0} recorded events.
              </p>
            </div>
            {isMasterAdmin && (consultant.personnelAuditLog?.length || 0) > 0 && (
              <button
                type="button"
                onClick={handleClearAllAuditLogs}
                className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-lg font-semibold text-xs flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Purge All Logs
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="lg:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search user, personnel, position, or details..."
                value={auditSearchQuery}
                onChange={(e) => setAuditSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
              />
            </div>
            <select
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
            >
              <option value="ALL">All Action Types</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="STATUS_CHANGE">Status Change</option>
              <option value="REMOVED">Removed</option>
              <option value="PERMANENT_DELETION">Permanent Deletion</option>
            </select>
            <input
              type="date"
              value={auditStartDate}
              onChange={(e) => setAuditStartDate(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={auditEndDate}
                onChange={(e) => setAuditEndDate(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono"
              />
              {(auditSearchQuery || auditActionFilter !== 'ALL' || auditStartDate || auditEndDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setAuditSearchQuery('');
                    setAuditActionFilter('ALL');
                    setAuditStartDate('');
                    setAuditEndDate('');
                  }}
                  className="p-1.5 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                  title="Clear filters"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {filteredAuditLogs.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs">No audit log entries match your filter.</div>
          ) : (
            <div className="overflow-x-auto max-h-[500px] overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-semibold text-[11px] border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3">Timestamp</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">User</th>
                    <th className="py-2.5 px-3">Personnel</th>
                    <th className="py-2.5 px-3">Details</th>
                    {isMasterAdmin && <th className="py-2.5 px-3 text-right">Remove</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">{log.timestamp}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] font-semibold">
                        {log.actionType.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">{log.adminUser}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{log.personnelName}</div>
                        <div className="text-[11px] text-slate-500">{log.position}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{log.details}</td>
                      {isMasterAdmin && (
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeletePersonnelAuditLog(log.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODALS */}
      <EditConsultantModal
        isOpen={isEditConsultantOpen}
        onClose={() => {
          setIsEditConsultantOpen(false);
          setModalError(null);
        }}
        consultantForm={consultantForm}
        setConsultantForm={setConsultantForm}
        editModalSection={editModalSection}
        setEditModalSection={setEditModalSection}
        totalContractPriceE={totalContractPriceE}
        formError={modalError}
        onSave={handleSaveConsultantProfile}
        isContractLocked={isContractLocked}
      />

      <PersonnelFormModal
        isOpen={isPersonnelModalOpen}
        onClose={() => {
          setIsPersonnelModalOpen(false);
          setModalError(null);
        }}
        selectedPersonnel={selectedPersonnel}
        personnelForm={personnelForm}
        setPersonnelForm={setPersonnelForm}
        formError={modalError}
        onSave={handleSavePersonnel}
      />

      <PersonnelDetailModal
        person={viewDetailPersonnel}
        onClose={() => setViewDetailPersonnel(null)}
        getAssignmentDuration={getAssignmentDuration}
      />

      <QuickHeadOfficeModal
        isOpen={isEditHeadOfficeQuickOpen}
        onClose={() => setIsEditHeadOfficeQuickOpen(false)}
        headOfficeForm={headOfficeForm}
        setHeadOfficeForm={setHeadOfficeForm}
        onSave={handleSaveHeadOfficeQuick}
      />

      <AssignNewConsultantModal
        isOpen={isAssignNewConsultantOpen}
        onClose={() => {
          setIsAssignNewConsultantOpen(false);
          setModalError(null);
        }}
        consultant={consultant}
        newConsultantForm={newConsultantForm}
        setNewConsultantForm={setNewConsultantForm}
        formError={modalError}
        onConfirm={handleConfirmAssignNewConsultant}
      />

      <HistoricalDossierModal
        historical={selectedHistoricalConsultant}
        onClose={() => setSelectedHistoricalConsultant(null)}
        isAdmin={isAdmin}
        isMasterAdmin={isMasterAdmin}
        isMasterDirectorOrCpmAdmin={isMasterDirectorOrCpmAdmin}
        onDeletePersonnelFromDossier={handleDeleteHistoricalPersonnelFromDossier}
      />

      <ReplacePersonnelModal
        isOpen={isReplaceModalOpen}
        onClose={() => {
          setIsReplaceModalOpen(false);
          setPersonnelToReplace(null);
          setModalError(null);
        }}
        personnelToReplace={personnelToReplace}
        replaceForm={replaceForm}
        setReplaceForm={setReplaceForm}
        formError={modalError}
        onConfirm={handleConfirmReplacePersonnel}
      />

      <ConsultantConfirmModal dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />

      <WorkloadReportModal
        isOpen={isWorkloadReportOpen}
        onClose={() => setIsWorkloadReportOpen(false)}
        projects={projects && projects.length > 0 ? projects : [project]}
        currentProject={project}
        currentUser={currentUser}
        title="Supervision Personnel Workload & Project Commitments Report"
      />

      <DuplicatePersonnelModal
        pendingDuplicateMatches={pendingDuplicateMatches}
        onClose={() => {
          setPendingDuplicateMatches(null);
          setPendingPersonnelPayload(null);
        }}
        onSelectExisting={(matchedP) => {
          executeSavePersonnel(
            { ...pendingPersonnelPayload, personId: matchedP.personId || matchedP.id },
            matchedP.personId || matchedP.id
          );
        }}
        onCreateNew={() => {
          const payload = pendingPersonnelPayload;
          setPendingDuplicateMatches(null);
          setPendingPersonnelPayload(null);
          if (payload) executeSavePersonnel(payload);
        }}
      />
    </div>
  );
}
