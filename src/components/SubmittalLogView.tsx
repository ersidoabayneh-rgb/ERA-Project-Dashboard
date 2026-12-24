import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Filter,
  Search,
  Plus,
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  RefreshCw,
  Edit2,
  Edit3,
  Trash2,
  Copy,
  Save,
  Download,
  RotateCcw,
  CheckSquare,
  Square,
  ShieldCheck,
  Table as TableIcon,
  Users,
  X,
  Check,
  Building2,
  Paperclip,
  File,
  Upload,
  Eye,
  ExternalLink,
  MoveVertical,
  MessageSquare,
  Printer,
  ShieldAlert,
  Link as LinkIcon,
  Receipt,
  ChevronDown,
  ChevronRight,
  ChevronUp
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { drawEraLogo, drawStandardDocumentHeader, STRICT_1_INCH_MARGIN, drawDocumentWatermark, safeSplitText } from '../lib/pdfReportEngine';
import { formatPdfDate } from '../lib/dateUtils';
import RfiLogComponent from './RfiLogComponent';
import SubmittalPrintModal from './SubmittalPrintModal';
import {
  Project,
  SupervisionConsultantInfo,
  ConsultantSubmittalKpi,
  User
} from '../types';
import { DEFAULT_SUBMITTAL_KPIS, DEFAULT_SLA_TARGETS, calculateElapsedDays, checkSubmittalDelay } from './ConsultantPerformanceKpiWidget';
import {
  autoEvaluateAllCriteria,
  calculateComprehensiveEvaluationScore,
  getProjectConsultantEvaluation
} from '../data/consultantEvaluationMatrix';

interface SubmittalLogViewProps {
  project: Project;
  projects?: Project[];
  onSelectProject?: (proj: Project) => void;
  onProjectUpdate?: (updatedFields: Partial<Project>, actionDescription?: string) => void;
  isReadonly?: boolean;
  currentUserObj?: User | null;
}

export function isRfiRecord(item: Partial<ConsultantSubmittalKpi> | null | undefined): boolean {
  if (!item) return false;
  const normalizedType = String(item.type || '').trim().toLowerCase();
  if (normalizedType === 'rfi' || normalizedType === 'request for information') {
    return true;
  }
  const normalizedId = String(item.id || '').trim().toLowerCase();
  if (normalizedId.startsWith('rfi_')) {
    return true;
  }
  const normalizedNo = String(item.submittalNo || '').trim();
  if (/^rfi[-_\s#0-9]/i.test(normalizedNo) || /^rfi$/i.test(normalizedNo)) {
    return true;
  }
  if (
    Boolean(item.rfiStatus && String(item.rfiStatus).trim().length > 0) ||
    Boolean(item.contractorInquiry && String(item.contractorInquiry).trim().length > 0) ||
    Boolean(item.correspondenceThread && item.correspondenceThread.length > 0)
  ) {
    return true;
  }
  return false;
}

export function deduplicateSubmittals(list: ConsultantSubmittalKpi[]): ConsultantSubmittalKpi[] {
  const seenIds = new Set<string>();
  const seenScopeNos = new Set<string>();
  const result: ConsultantSubmittalKpi[] = [];

  for (const item of list) {
    if (!item) continue;
    const normId = String(item.id || '').trim();
    if (normId && seenIds.has(normId)) {
      continue;
    }

    const isRfi = isRfiRecord(item);
    const normNo = String(item.submittalNo || '').trim().toUpperCase();
    const scopeKey = normNo ? `${isRfi ? 'RFI' : 'TECH'}::${normNo}` : '';
    if (scopeKey && seenScopeNos.has(scopeKey)) {
      continue;
    }

    if (normId) seenIds.add(normId);
    if (scopeKey) seenScopeNos.add(scopeKey);

    result.push(isRfi && item.type !== 'RFI' ? { ...item, type: 'RFI' } : item);
  }

  return result;
}

function getNextUniqueSubmittalNo(existingList: ConsultantSubmittalKpi[]): string {
  const usedNos = new Set(
    existingList.map(item => String(item.submittalNo || '').trim().toUpperCase()).filter(Boolean)
  );
  let maxNum = 0;
  existingList.forEach(item => {
    const match = String(item.submittalNo || '').trim().match(/^sub[-_\s#]*(\d+)$/i);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (!isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  });
  let candidateNum = maxNum + 1;
  while (true) {
    const candidate = `SUB-${String(candidateNum).padStart(3, '0')}`;
    if (!usedNos.has(candidate.toUpperCase())) {
      return candidate;
    }
    candidateNum++;
  }
}

export default function SubmittalLogView({
  project,
  projects = [],
  onSelectProject,
  onProjectUpdate,
  isReadonly = false,
  currentUserObj
}: SubmittalLogViewProps) {
  const isAuthorizedAuditAdmin = 
    currentUserObj?.role === 'master_admin' || 
    currentUserObj?.role === 'admin' || 
    currentUserObj?.role === 'directorate_admin' || 
    currentUserObj?.role === 'cpm_admin';
  const consultant: SupervisionConsultantInfo = useMemo(() => {
    if (project.supervisionConsultant) {
      return {
        ...project.supervisionConsultant,
        firmName: project.supervisionConsultant.firmName || project.consultant || 'Supervision Consultant JV',
        submittalKpis: project.supervisionConsultant.submittalKpis !== undefined ? project.supervisionConsultant.submittalKpis : (project.id === 'proj_default' ? DEFAULT_SUBMITTAL_KPIS : []),
        targetOverrides: project.supervisionConsultant.targetOverrides || DEFAULT_SLA_TARGETS
      };
    }
    return {
      firmName: project.consultant || 'Supervision Consultant JV',
      contractRefNo: 'ERA/SC/01',
      contractSignDate: project.signDate || '',
      commencementDate: project.startDate || '',
      originalCompletionDate: '',
      originalFeeEtb: 0,
      personnel: [],
      invoices: [],
      submittalKpis: project.id === 'proj_default' ? DEFAULT_SUBMITTAL_KPIS : [],
      targetOverrides: DEFAULT_SLA_TARGETS
    };
  }, [project.supervisionConsultant, project.consultant, project.id]);

  const targetOverrides = useMemo(() => {
    return {
      ...DEFAULT_SLA_TARGETS,
      ...(consultant.targetOverrides || {})
    };
  }, [consultant.targetOverrides]);

  const submittalsList: ConsultantSubmittalKpi[] = useMemo(() => {
    let baseList: ConsultantSubmittalKpi[] = [];
    if (consultant.submittalKpis !== undefined) {
      baseList = [...consultant.submittalKpis];
    } else if (project?.id === 'proj_default') {
      baseList = [...DEFAULT_SUBMITTAL_KPIS];
    }

    const commencementTime = consultant.commencementDate ? new Date(consultant.commencementDate).getTime() : null;

    if (project?.ipcTracker && project.ipcTracker.length > 0) {
      const ipcSubmittals: ConsultantSubmittalKpi[] = project.ipcTracker
        .map(ipc => {
          let actualDays: number | undefined = undefined;
          if (ipc.submissionDate && ipc.certificationDate) {
            const subTime = new Date(ipc.submissionDate).getTime();
            const certTime = new Date(ipc.certificationDate).getTime();
            if (!isNaN(subTime) && !isNaN(certTime) && certTime >= subTime) {
              actualDays = Math.max(0, Math.round((certTime - subTime) / (1000 * 60 * 60 * 24)));
            }
          }
          const target = targetOverrides['IPC Review'] || 7;
          const existing = baseList.find(s => !isRfiRecord(s) && (s.id === `ipc_kpi_${ipc.id}` || s.submittalNo === ipc.paymentNo));

          return {
            id: `ipc_kpi_${ipc.id}`,
            submittalNo: ipc.paymentNo || 'IPC',
            type: 'IPC Review',
            title: `Interim Payment Certificate (${ipc.paymentNo || 'IPC'}) - Period: ${ipc.period || 'Monthly'}`,
            submittedDate: ipc.submissionDate || '',
            respondedDate: ipc.certificationDate || undefined,
            targetDays: target,
            actualDays: actualDays,
            status: ipc.certificationDate ? 'Approved / Closed' : 'Under Review',
            priority: 'High',
            assignedEngineer: existing?.assignedEngineer || consultant.residentEngineerName || 'Resident Engineer / Quantity Surveyor',
            notes: existing?.notes || ipc.remarks || `Financial IPC submitted by Contractor on ${ipc.submissionDate || 'N/A'}${ipc.certificationDate ? ` and certified on ${ipc.certificationDate} (${actualDays} days)` : ' (pending Engineer certification)'}.`,
            attachments: existing?.attachments,
            attachmentsCount: existing?.attachmentsCount
          };
        });

      const nonIpcItems = baseList.filter(s => isRfiRecord(s) || (s.type !== 'IPC Review' && !s.id.startsWith('ipc_kpi_')));
      return deduplicateSubmittals([...nonIpcItems, ...ipcSubmittals]);
    }

    return deduplicateSubmittals(baseList);
  }, [consultant.submittalKpis, project?.id, project?.ipcTracker, consultant.residentEngineerName, targetOverrides]);

  // View mode: 'submittals' (technical submittals register) vs 'rfi_log' (dedicated RFI correspondence log)
  const [activeViewTab, setActiveViewTab] = useState<'submittals' | 'rfi_log'>('submittals');

  // Strict partition: RFIs live ONLY on RFI Log; Technical Submittals live ONLY on Technical Submittals Register
  const technicalSubmittalsList = useMemo(() => {
    return submittalsList.filter(s => !isRfiRecord(s));
  }, [submittalsList]);

  const rfiSubmittalsList = useMemo(() => {
    return submittalsList.filter(s => isRfiRecord(s));
  }, [submittalsList]);

  const rfiCount = rfiSubmittalsList.length;
  const pendingRfiCount = useMemo(
    () => rfiSubmittalsList.filter(s => s.status !== 'Approved / Closed' && s.status !== 'Closed' && s.status !== 'Approved').length,
    [rfiSubmittalsList]
  );

  // Search & filter states
  const [submittalSearch, setSubmittalSearch] = useState('');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('ALL');

  // Sorting states (default: submittedDate descending = newest date first)
  type SortField = 'submittedDate' | 'respondedDate' | 'submittalNo' | 'type' | 'actualDays' | 'status' | 'attachmentsCount';
  type SortDirection = 'asc' | 'desc';

  const [sortField, setSortField] = useState<SortField>('submittedDate');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [addSubmittalError, setAddSubmittalError] = useState<string | null>(null);

  // Metrics summary for Technical Submittals tab (excludes RFIs)
  const metricsSummary = useMemo(() => {
    const total = technicalSubmittalsList.length;
    let totalDays = 0;
    let daysCount = 0;
    let delayedCount = 0;
    let pendingCount = 0;
    let closedCount = 0;

    technicalSubmittalsList.forEach(s => {
      const target = s.targetDays || targetOverrides[s.type] || 7;
      const delayInfo = checkSubmittalDelay(s, target);
      if (delayInfo.isDelayed) {
        delayedCount++;
      }
      if (delayInfo.isResolved) {
        closedCount++;
      } else {
        pendingCount++;
      }
      if (delayInfo.elapsedDays !== undefined && !isNaN(delayInfo.elapsedDays)) {
        totalDays += delayInfo.elapsedDays;
        daysCount++;
      }
    });

    const avgDays = daysCount > 0 ? (totalDays / daysCount).toFixed(1) : '0.0';
    const onTimeCount = Math.max(0, total - delayedCount);
    const complianceRate = total > 0 ? Math.round((onTimeCount / total) * 100) : 100;

    return {
      total,
      closedCount,
      pendingCount,
      delayedCount,
      onTimeCount,
      complianceRate,
      avgDays
    };
  }, [technicalSubmittalsList, targetOverrides]);

  // Contractor role detection
  const isContractorUser = useMemo(() => {
    if (!currentUserObj) return false;
    const r = (currentUserObj.role || '').toLowerCase();
    const u = (currentUserObj.username || '').toLowerCase();
    return r === 'contractor' || r.includes('contractor') || u.includes('contractor');
  }, [currentUserObj]);

  const isContractorEditor = useMemo(() => {
    if (!currentUserObj) return false;
    const r = (currentUserObj.role || '').toLowerCase();
    const u = (currentUserObj.username || '').toLowerCase();
    return (
      r === 'contractor_editor' ||
      u === 'contractor_editor' ||
      r.includes('contractor_editor') ||
      u.includes('contractor_editor')
    );
  }, [currentUserObj]);

  // Credentials Check: Consultant Approver and Master Admin credentials only
  const isConsultantApproverOrMasterAdmin = useMemo(() => {
    if (!currentUserObj) return false;
    const r = (currentUserObj.role || '').toLowerCase();
    const u = (currentUserObj.username || '').toLowerCase();
    const isMasterAdmin = 
      r === 'master_admin' || 
      r === 'admin' || 
      r === 'cpm_admin' || 
      u === 'admin' || 
      u === 'master_admin' || 
      u === 'proj_1781786415663';
    const isConsultantApprover = 
      r === 'consultant_approver' || 
      r === 'approver' || 
      r === 'era_approver' || 
      Boolean(currentUserObj.hasApprovalCredential) || 
      u === 'consultant_approver' || 
      r.includes('consultant_approver');
    return isMasterAdmin || isConsultantApprover;
  }, [currentUserObj]);

  // Watermark state for exported PDFs ('NONE' | 'DRAFT' | 'CONFIDENTIAL')
  const [pdfWatermark, setPdfWatermark] = useState<'NONE' | 'DRAFT' | 'CONFIDENTIAL'>('NONE');

  // Dynamic custom categories list (RFIs are strictly excluded from Technical Submittal categories)
  const submittalCategories = useMemo<string[]>(() => {
    const raw = consultant.submittalCategories || [
      'Material Approval',
      'IPC Review',
      'Work Inspection (WIR)',
      'Variation Order',
      'Design Review',
      'Claim / Notice'
    ];
    return raw.filter(cat => {
      const norm = cat.trim().toLowerCase();
      return norm !== 'rfi' && norm !== 'request for information';
    });
  }, [consultant.submittalCategories]);

  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryManagerError, setCategoryManagerError] = useState<string | null>(null);

  // Dynamic custom statuses list
  const submittalStatuses = useMemo<string[]>(() => {
    return consultant.submittalStatuses || [
      'Approved',
      'Closed',
      'Approved with Comment',
      'Under Review',
      'Rejected',
      'Resubmit',
      'Overdue'
    ];
  }, [consultant.submittalStatuses]);

  const [showStatusManager, setShowStatusManager] = useState(false);
  const [newStatusName, setNewStatusName] = useState('');
  const [statusManagerError, setStatusManagerError] = useState<string | null>(null);

  // Selected submittals for export (Technical Submittals & RFIs)
  const [selectedSubmittalNos, setSelectedSubmittalNos] = useState<string[]>([]);
  const [selectedRfiIds, setSelectedRfiIds] = useState<string[]>([]);

  // Print Submittals & RFI Register Modal
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printModalInitialScope, setPrintModalInitialScope] = useState<'all' | 'selected' | 'technical' | 'rfi'>('technical');

  const handleOpenPrintModal = (preferredScope?: 'all' | 'selected' | 'technical' | 'rfi') => {
    if (preferredScope) {
      setPrintModalInitialScope(preferredScope);
    } else if (activeViewTab === 'rfi_log') {
      setPrintModalInitialScope(selectedRfiIds.length > 0 ? 'selected' : 'rfi');
    } else {
      setPrintModalInitialScope(selectedSubmittalNos.length > 0 ? 'selected' : 'technical');
    }
    setIsPrintModalOpen(true);
  };

  // Modal states
  const [isAddSubmittalModalOpen, setIsAddSubmittalModalOpen] = useState(false);
  const [isEditSubmittalModalOpen, setIsEditSubmittalModalOpen] = useState(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingRowDraft, setEditingRowDraft] = useState<ConsultantSubmittalKpi | null>(null);
  const [editSubmittalError, setEditSubmittalError] = useState<string | null>(null);

  // Row expansion state for detailed status history & reviewer comments
  const [expandedRowIds, setExpandedRowIds] = useState<string[]>([]);
  const [editingCommentSubmittalId, setEditingCommentSubmittalId] = useState<string | null>(null);
  const [editingCommentDraft, setEditingCommentDraft] = useState<string>('');

  const toggleRowExpanded = (id: string) => {
    setExpandedRowIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleStartEditingComment = (submittal: ConsultantSubmittalKpi) => {
    setEditingCommentSubmittalId(submittal.id);
    setEditingCommentDraft(submittal.consultantResponse || submittal.notes || '');
  };

  const handleSaveInlineReviewerComment = (submittalId: string) => {
    const updatedList = submittalsList.map(s => {
      if (s.id === submittalId) {
        return {
          ...s,
          consultantResponse: editingCommentDraft,
          notes: editingCommentDraft,
          consultantResponder: s.consultantResponder || currentUserObj?.fullName || currentUserObj?.username || consultant.residentEngineerName || 'Supervision Consultant'
        };
      }
      return s;
    });
    commitSubmittals(updatedList, `Updated reviewer comments for ${submittalId}`);
    setEditingCommentSubmittalId(null);
    setEditingCommentDraft('');
  };

  // New submittal form (Technical Submittals)
  const [newSubmittalForm, setNewSubmittalForm] = useState<Partial<ConsultantSubmittalKpi>>({
    submittalNo: `SUB-0${technicalSubmittalsList.length + 1}`,
    type: 'Material Approval',
    title: '',
    submittedDate: new Date().toISOString().split('T')[0],
    respondedDate: new Date().toISOString().split('T')[0],
    targetDays: 7,
    actualDays: 4,
    status: 'Approved / Closed',
    priority: 'High',
    assignedEngineer: consultant.residentEngineerName || 'Resident Engineer',
    notes: ''
  });

  const commitSubmittals = (updatedList: ConsultantSubmittalKpi[], actionDesc: string) => {
    if (!onProjectUpdate) return;
    const deduplicatedList = deduplicateSubmittals(updatedList);
    const tempConsultant: SupervisionConsultantInfo = {
      ...consultant,
      submittalKpis: deduplicatedList
    };
    
    // Auto-evaluate 105 criteria and calculate 5-dimension & Pillar I composite performance
    const autoEvaluations = autoEvaluateAllCriteria(project, tempConsultant, deduplicatedList);
    const evalSummary = getProjectConsultantEvaluation(project, tempConsultant);
    const dimensionScores = {
      A: { earnedScore: evalSummary.dimensionBreakdown.A.earned, maxScore: evalSummary.dimensionBreakdown.A.maxWeight, scorePct: evalSummary.dimensionBreakdown.A.percentage },
      B: { earnedScore: evalSummary.dimensionBreakdown.B.earned, maxScore: evalSummary.dimensionBreakdown.B.maxWeight, scorePct: evalSummary.dimensionBreakdown.B.percentage },
      C: { earnedScore: evalSummary.dimensionBreakdown.C.earned, maxScore: evalSummary.dimensionBreakdown.C.maxWeight, scorePct: evalSummary.dimensionBreakdown.C.percentage },
      D: { earnedScore: evalSummary.dimensionBreakdown.D.earned, maxScore: evalSummary.dimensionBreakdown.D.maxWeight, scorePct: evalSummary.dimensionBreakdown.D.percentage },
      E: { earnedScore: evalSummary.dimensionBreakdown.E.earned, maxScore: evalSummary.dimensionBreakdown.E.maxWeight, scorePct: evalSummary.dimensionBreakdown.E.percentage },
    };

    const performanceRatingLabel: 'Outstanding' | 'Satisfactory' | 'Needs Improvement' | 'Critical' = 
      evalSummary.overallScore >= 90 ? 'Outstanding' : evalSummary.overallScore >= 75 ? 'Satisfactory' : evalSummary.overallScore >= 60 ? 'Needs Improvement' : 'Critical';

    const updatedConsultant: SupervisionConsultantInfo = {
      ...tempConsultant,
      submittalKpis: deduplicatedList,
      detailedEvaluations: autoEvaluations,
      dimensionScores: dimensionScores,
      overallEvaluationScore: evalSummary.overallScore,
      officialEvaluationGrade: evalSummary.officialGrade as any,
      performanceRating: performanceRatingLabel
    };

    // Bidirectional sync: If any IPC submittal was edited or added, sync its submissionDate to project.ipcTracker
    let updatedIpcTracker = project.ipcTracker;
    if (project.ipcTracker && project.ipcTracker.length > 0) {
      let trackerChanged = false;
      const newTracker = project.ipcTracker.map(ipc => {
        const matchingSub = deduplicatedList.find(s => !isRfiRecord(s) && (s.id === `ipc_kpi_${ipc.id}` || s.submittalNo === ipc.paymentNo));
        if (matchingSub) {
          const newSubDate = matchingSub.submittedDate || '';
          const newCertDate = matchingSub.respondedDate || '';
          if ((ipc.submissionDate || '') !== newSubDate || (ipc.certificationDate || '') !== newCertDate) {
            trackerChanged = true;
            return {
              ...ipc,
              submissionDate: newSubDate,
              certificationDate: newCertDate
            };
          }
        }
        return ipc;
      });

      // Also add newly created IPC Review items to ipcTracker if not already present
      const addedIpcSubs = deduplicatedList.filter(s => 
        !isRfiRecord(s) &&
        (s.type === 'IPC Review' || s.id.startsWith('ipc_kpi_')) &&
        !project.ipcTracker!.some(ipc => `ipc_kpi_${ipc.id}` === s.id || ipc.paymentNo === s.submittalNo)
      );
      if (addedIpcSubs.length > 0) {
        trackerChanged = true;
        addedIpcSubs.forEach(s => {
          newTracker.push({
            id: s.id.replace('ipc_kpi_', ''),
            paymentNo: s.submittalNo,
            period: 'Monthly',
            grossBillEtb: 0,
            grossBillUsd: 0,
            priceAdjustmentEtb: 0,
            advanceRepaymentEtb: 0,
            retentionEtb: 0,
            certifiedEtb: 0,
            certifiedUsd: 0,
            status: s.status === 'Approved / Closed' || s.status === 'Closed' ? 'Paid' : 'Unpaid',
            statusEtb: s.status === 'Approved / Closed' || s.status === 'Closed' ? 'Paid' : 'Unpaid',
            statusUsd: 'Unpaid',
            submissionDate: s.submittedDate,
            certificationDate: s.respondedDate,
            remarks: s.notes || 'Created via Technical Submittal Log'
          });
        });
      }

      if (trackerChanged) {
        updatedIpcTracker = newTracker;
      }
    }

    const updatePayload: Partial<Project> = {
      supervisionConsultant: updatedConsultant
    };
    if (updatedIpcTracker !== project.ipcTracker) {
      updatePayload.ipcTracker = updatedIpcTracker;
    }

    onProjectUpdate(updatePayload, `Submittal Log: ${actionDesc} (Pillar I SLA: ${evalSummary.slaTurnaroundScore.toFixed(1)}% | 5-Dim: ${evalSummary.fiveDimScore.toFixed(1)}% | Grade: ${evalSummary.officialGrade})`);
  };

  const handleOpenAddSubmittalModal = () => {
    const defaultCategory = submittalCategories[0] || 'Material Approval';
    const nextNo = getNextUniqueSubmittalNo(submittalsList);
    setNewSubmittalForm({
      submittalNo: nextNo,
      type: defaultCategory as ConsultantSubmittalKpi['type'],
      title: '',
      submittedDate: new Date().toISOString().split('T')[0],
      respondedDate: '',
      targetDays: targetOverrides[defaultCategory] || 7,
      actualDays: undefined,
      status: 'Under Review',
      priority: 'Medium',
      assignedEngineer: consultant.residentEngineerName || 'Resident Engineer',
      notes: ''
    });
    setAddSubmittalError(null);
    setIsAddSubmittalModalOpen(true);
  };

  const handleSaveNewSubmittal = () => {
    const trimmedTitle = (newSubmittalForm.title || '').trim();
    const trimmedNo = (newSubmittalForm.submittalNo || '').trim();
    if (!trimmedNo) {
      setAddSubmittalError('Submittal Reference # is required.');
      return;
    }
    if (!trimmedTitle) {
      setAddSubmittalError('Subject / Description is required.');
      return;
    }
    if (/^rfi[-_\s#0-9]/i.test(trimmedNo) || /^rfi$/i.test(trimmedNo)) {
      setAddSubmittalError('RFI reference numbers must be logged on the RFI Correspondence Log tab.');
      return;
    }

    const normNo = trimmedNo.toUpperCase();
    const isDuplicateNo = technicalSubmittalsList.some(
      s => String(s.submittalNo || '').trim().toUpperCase() === normNo
    );
    if (isDuplicateNo) {
      setAddSubmittalError(`Submittal Reference "${trimmedNo}" already exists.`);
      return;
    }

    let actualDays: number | undefined = undefined;
    if (newSubmittalForm.respondedDate && newSubmittalForm.submittedDate) {
      const diff = Math.round((new Date(newSubmittalForm.respondedDate).getTime() - new Date(newSubmittalForm.submittedDate).getTime()) / (1000 * 60 * 60 * 24));
      if (!isNaN(diff) && diff >= 0) {
        actualDays = diff;
      }
    }

    const submittalType = newSubmittalForm.type && String(newSubmittalForm.type).trim().toLowerCase() !== 'rfi'
      ? newSubmittalForm.type
      : (submittalCategories[0] || 'Material Approval');
    const target = Number(newSubmittalForm.targetDays) || targetOverrides[submittalType] || 7;

    const newRecord: ConsultantSubmittalKpi = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      submittalNo: trimmedNo,
      type: submittalType as any,
      title: trimmedTitle,
      submittedDate: newSubmittalForm.submittedDate || new Date().toISOString().split('T')[0],
      respondedDate: newSubmittalForm.respondedDate || undefined,
      targetDays: target,
      actualDays,
      status: (newSubmittalForm.status as any) || 'Under Review',
      priority: (newSubmittalForm.priority as any) || 'Medium',
      assignedEngineer: newSubmittalForm.assignedEngineer || consultant.residentEngineerName || '',
      notes: newSubmittalForm.notes || ''
    };

    const updatedList = [newRecord, ...submittalsList];
    commitSubmittals(updatedList, `Added technical submittal ${newRecord.submittalNo}`);
    setAddSubmittalError(null);
    setIsAddSubmittalModalOpen(false);
  };

  const handleQuickStatusChange = (item: ConsultantSubmittalKpi, newStatus: string) => {
    const todayStr = new Date().toISOString().split('T')[0];
    const isPendingStatus = newStatus === 'Under Review';
    let nextRespondedDate = item.respondedDate;
    let nextActualDays = item.actualDays;

    if (isPendingStatus) {
      nextRespondedDate = undefined;
      nextActualDays = undefined;
    } else if (!nextRespondedDate) {
      nextRespondedDate = todayStr;
      if (item.submittedDate) {
        const subTime = new Date(item.submittedDate).getTime();
        const resTime = new Date(todayStr).getTime();
        if (!isNaN(subTime) && !isNaN(resTime)) {
          nextActualDays = Math.max(0, Math.round((resTime - subTime) / (1000 * 60 * 60 * 24)));
        }
      }
    }

    const updatedList = submittalsList.map(s =>
      s.id === item.id
        ? {
            ...s,
            status: newStatus as any,
            respondedDate: nextRespondedDate,
            actualDays: nextActualDays
          }
        : s
    );
    commitSubmittals(updatedList, `Updated status for ${item.submittalNo} to "${newStatus}"`);
  };

  // Attachment upload modal state
  const [activeAttachmentSubmittal, setActiveAttachmentSubmittal] = useState<ConsultantSubmittalKpi | null>(null);
  const [isAttachmentModalOpen, setIsAttachmentModalOpen] = useState(false);
  const [attachmentUploadError, setAttachmentUploadError] = useState<string | null>(null);

  const handleOpenAttachmentModal = (submittal: ConsultantSubmittalKpi) => {
    setActiveAttachmentSubmittal(submittal);
    setAttachmentUploadError(null);
    setIsAttachmentModalOpen(true);
  };

  const processPdfFiles = (files: FileList | File[]) => {
    const pdfFiles: File[] = [];
    let invalidCount = 0;

    Array.from(files).forEach(file => {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        pdfFiles.push(file);
      } else {
        invalidCount++;
      }
    });

    if (invalidCount > 0) {
      setAttachmentUploadError(`${invalidCount} file(s) skipped. Only PDF documents (.pdf) are allowed.`);
    } else {
      setAttachmentUploadError(null);
    }

    return pdfFiles;
  };

  const handleDirectPdfUpload = (e: React.ChangeEvent<HTMLInputElement>, targetSubmittal: ConsultantSubmittalKpi) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const validPdfs = processPdfFiles(e.target.files);
    if (validPdfs.length === 0) return;

    const newAttachments = validPdfs.map(file => {
      const sizeMb = file.size / (1024 * 1024);
      const formattedSize = sizeMb >= 0.1 ? `${sizeMb.toFixed(1)} MB` : `${Math.round(file.size / 1024)} KB`;
      return {
        id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        name: file.name,
        size: formattedSize,
        url: URL.createObjectURL(file),
        uploadedAt: new Date().toISOString().split('T')[0]
      };
    });

    const existingAtts = targetSubmittal.attachments || [];
    const updatedAtts = [...existingAtts, ...newAttachments];

    const updatedSubmittal: ConsultantSubmittalKpi = {
      ...targetSubmittal,
      attachments: updatedAtts,
      attachmentsCount: updatedAtts.length
    };

    const updatedList = submittalsList.map(s => s.id === updatedSubmittal.id ? updatedSubmittal : s);
    commitSubmittals(updatedList, `Uploaded ${validPdfs.length} PDF attachment(s) to submittal ${targetSubmittal.submittalNo}`);
    
    if (activeAttachmentSubmittal && activeAttachmentSubmittal.id === targetSubmittal.id) {
      setActiveAttachmentSubmittal(updatedSubmittal);
    }
    if (editingRowDraft && editingRowDraft.id === targetSubmittal.id) {
      setEditingRowDraft(updatedSubmittal);
    }

    e.target.value = '';
  };

  const handleRemoveAttachment = (targetSubmittal: ConsultantSubmittalKpi, attachmentId: string) => {
    const existingAtts = targetSubmittal.attachments || [];
    const updatedAtts = existingAtts.filter(a => a.id !== attachmentId);

    const updatedSubmittal: ConsultantSubmittalKpi = {
      ...targetSubmittal,
      attachments: updatedAtts,
      attachmentsCount: updatedAtts.length
    };

    const updatedList = submittalsList.map(s => s.id === updatedSubmittal.id ? updatedSubmittal : s);
    commitSubmittals(updatedList, `Removed attachment from submittal ${targetSubmittal.submittalNo}`);

    if (activeAttachmentSubmittal && activeAttachmentSubmittal.id === targetSubmittal.id) {
      setActiveAttachmentSubmittal(updatedSubmittal);
    }
    if (editingRowDraft && editingRowDraft.id === targetSubmittal.id) {
      setEditingRowDraft(updatedSubmittal);
    }
  };

  const handleStartRowEdit = (item: ConsultantSubmittalKpi) => {
    setEditingRowId(item.id);
    setEditingRowDraft({ ...item });
    setEditSubmittalError(null);
    setIsEditSubmittalModalOpen(true);
  };

  const handleSaveRowEdit = () => {
    if (!editingRowDraft) return;

    const trimmedNo = (editingRowDraft.submittalNo || '').trim();
    if (!trimmedNo) {
      setEditSubmittalError('Submittal Reference # is required.');
      return;
    }
    if (/^rfi[-_\s#0-9]/i.test(trimmedNo) || /^rfi$/i.test(trimmedNo)) {
      setEditSubmittalError('RFI reference numbers must be registered on the RFI Log tab, not Technical Submittals.');
      return;
    }
    const isDuplicateNo = technicalSubmittalsList.some(
      s => s.id !== editingRowDraft.id && String(s.submittalNo || '').trim().toUpperCase() === trimmedNo.toUpperCase()
    );
    if (isDuplicateNo) {
      setEditSubmittalError(`Submittal Reference "${trimmedNo}" already exists in the Technical Submittals register.`);
      return;
    }

    let actualDays = editingRowDraft.actualDays;
    if (editingRowDraft.respondedDate && editingRowDraft.submittedDate) {
      const subTime = new Date(editingRowDraft.submittedDate).getTime();
      const resTime = new Date(editingRowDraft.respondedDate).getTime();
      if (!isNaN(subTime) && !isNaN(resTime)) {
        actualDays = Math.max(0, Math.round((resTime - subTime) / (1000 * 60 * 60 * 24)));
      }
    }

    const safeType = String(editingRowDraft.type || '').trim().toLowerCase() === 'rfi'
      ? (submittalCategories[0] || 'Material Approval')
      : editingRowDraft.type;

    const finalDraft: ConsultantSubmittalKpi = {
      ...editingRowDraft,
      submittalNo: trimmedNo,
      type: safeType as any,
      actualDays
    };

    const updatedList = submittalsList.map(item => 
      item.id === finalDraft.id ? finalDraft : item
    );

    commitSubmittals(updatedList, `Updated submittal ${finalDraft.submittalNo}`);
    setEditingRowId(null);
    setEditingRowDraft(null);
    setEditSubmittalError(null);
    setIsEditSubmittalModalOpen(false);
  };

  const handleDeleteRow = (id: string) => {
    const deletedItem = submittalsList.find(s => s.id === id);
    if (!deletedItem) return;

    const isApproved = deletedItem.status === 'Approved' || deletedItem.status === 'Approved / Closed' || deletedItem.status === 'Approved with Comment' || deletedItem.status === 'Approved with Comments' || deletedItem.status.toLowerCase().includes('approved');
    const isAdminUser = currentUserObj?.role === 'admin' || currentUserObj?.role === 'master_admin' || currentUserObj?.role === 'cpm_admin' || currentUserObj?.username === 'proj_1781786415663';

    if (isApproved && !isAdminUser) {
      alert('Access Denied: Once a submittal is approved, only users with Administrator credentials can delete it.');
      return;
    }

    if (!window.confirm(`Are you sure you want to delete submittal record ${deletedItem.submittalNo || id}?`)) return;
    const updatedList = submittalsList.filter(item => item.id !== id);
    commitSubmittals(updatedList, `Deleted submittal ${deletedItem.submittalNo || id}`);
  };

  const handleDuplicateRow = (item: ConsultantSubmittalKpi) => {
    const usedNos = new Set(submittalsList.map(s => String(s.submittalNo || '').trim().toUpperCase()));
    let copyCandidate = `${item.submittalNo}-COPY`;
    let suffix = 2;
    while (usedNos.has(copyCandidate.toUpperCase())) {
      copyCandidate = `${item.submittalNo}-COPY-${suffix}`;
      suffix++;
    }

    const newRecord: ConsultantSubmittalKpi = {
      ...item,
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      submittalNo: copyCandidate,
      title: `${item.title} (Copy)`,
      submittedDate: new Date().toISOString().split('T')[0],
      respondedDate: undefined,
      actualDays: undefined,
      status: 'Under Review'
    };

    const updatedList = [newRecord, ...submittalsList];
    commitSubmittals(updatedList, `Duplicated submittal to create ${newRecord.submittalNo}`);
  };

  const handleInsertQuickRow = () => {
    const nextSubNo = getNextUniqueSubmittalNo(submittalsList);
    const newRecord: ConsultantSubmittalKpi = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      submittalNo: nextSubNo,
      type: 'Material Approval',
      title: 'New Technical Material Submittal / Method Statement',
      submittedDate: new Date().toISOString().split('T')[0],
      respondedDate: undefined,
      targetDays: targetOverrides['Material Approval'] || 7,
      actualDays: undefined,
      status: 'Under Review',
      priority: 'High',
      assignedEngineer: consultant.residentEngineerName || 'Resident Engineer',
      notes: ''
    };

    const updatedList = [newRecord, ...submittalsList];
    commitSubmittals(updatedList, `Inserted quick submittal row ${newRecord.submittalNo}`);
    handleStartRowEdit(newRecord);
  };

  const filteredSubmittals = useMemo(() => {
    return technicalSubmittalsList.filter(item => {
      const matchesSearch = submittalSearch === '' || 
        item.submittalNo.toLowerCase().includes(submittalSearch.toLowerCase()) ||
        item.title.toLowerCase().includes(submittalSearch.toLowerCase()) ||
        (item.assignedEngineer && item.assignedEngineer.toLowerCase().includes(submittalSearch.toLowerCase())) ||
        (item.notes && item.notes.toLowerCase().includes(submittalSearch.toLowerCase()));

      const matchesType = selectedTypeFilter === 'ALL' || item.type === selectedTypeFilter;
      
      const target = item.targetDays || targetOverrides[item.type] || 7;
      const delayInfo = checkSubmittalDelay(item, target);
      let matchesStatus = true;

      if (selectedStatusFilter === 'ALL') {
        matchesStatus = true;
      } else if (selectedStatusFilter === 'PENDING' || selectedStatusFilter === 'Under Review') {
        matchesStatus = delayInfo.isPending || item.status === 'Under Review';
      } else if (selectedStatusFilter === 'PENDING_OVERDUE') {
        matchesStatus = delayInfo.isPending && delayInfo.isOverdue;
      } else if (selectedStatusFilter === 'CLOSED') {
        matchesStatus = item.status === 'Closed' || item.status === 'Approved / Closed';
      } else if (selectedStatusFilter === 'OVERDUE' || selectedStatusFilter === 'Overdue') {
        matchesStatus = delayInfo.isOverdue || item.status === 'Overdue';
      } else if (selectedStatusFilter === 'ON_TIME') {
        matchesStatus = !delayInfo.isOverdue;
      } else {
        matchesStatus = item.status === selectedStatusFilter ||
          (selectedStatusFilter === 'Approved' && (item.status === 'Approved' || item.status === 'Approved / Closed')) ||
          (selectedStatusFilter === 'Approved with Comment' && (item.status === 'Approved with Comment' || item.status === 'Approved with Comments')) ||
          (selectedStatusFilter === 'Rejected' && (item.status === 'Rejected' || item.status === 'Rejected / Resubmit')) ||
          (selectedStatusFilter === 'Resubmit' && (item.status === 'Resubmit' || item.status === 'Rejected / Resubmit'));
      }

      return matchesSearch && matchesType && matchesStatus;
    });
  }, [technicalSubmittalsList, submittalSearch, selectedTypeFilter, selectedStatusFilter, targetOverrides]);

  // Order/sort filtered submittals dynamically
  const sortedSubmittals = useMemo(() => {
    return [...filteredSubmittals].sort((a, b) => {
      let comparison = 0;

      if (sortField === 'submittedDate') {
        const timeA = a.submittedDate ? new Date(a.submittedDate).getTime() : 0;
        const timeB = b.submittedDate ? new Date(b.submittedDate).getTime() : 0;
        comparison = timeA - timeB;
      } else if (sortField === 'respondedDate') {
        const timeA = a.respondedDate ? new Date(a.respondedDate).getTime() : 0;
        const timeB = b.respondedDate ? new Date(b.respondedDate).getTime() : 0;
        comparison = timeA - timeB;
      } else if (sortField === 'submittalNo') {
        comparison = a.submittalNo.localeCompare(b.submittalNo, undefined, { numeric: true, sensitivity: 'base' });
      } else if (sortField === 'type') {
        comparison = a.type.localeCompare(b.type);
      } else if (sortField === 'actualDays') {
        const targetA = a.targetDays || targetOverrides[a.type] || 7;
        const delayInfoA = checkSubmittalDelay(a, targetA);
        const targetB = b.targetDays || targetOverrides[b.type] || 7;
        const delayInfoB = checkSubmittalDelay(b, targetB);
        const daysA = delayInfoA.elapsedDays ?? 0;
        const daysB = delayInfoB.elapsedDays ?? 0;
        comparison = daysA - daysB;
      } else if (sortField === 'status') {
        comparison = a.status.localeCompare(b.status);
      } else if (sortField === 'attachmentsCount') {
        const countA = a.attachmentsCount ?? a.attachments?.length ?? 0;
        const countB = b.attachmentsCount ?? b.attachments?.length ?? 0;
        comparison = countA - countB;
      }

      if (comparison === 0) {
        // Fallback secondary sort: submittedDate desc, then submittalNo
        const timeA = a.submittedDate ? new Date(a.submittedDate).getTime() : 0;
        const timeB = b.submittedDate ? new Date(b.submittedDate).getTime() : 0;
        if (timeA !== timeB) {
          return timeB - timeA;
        }
        return b.submittalNo.localeCompare(a.submittalNo, undefined, { numeric: true, sensitivity: 'base' });
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [filteredSubmittals, sortField, sortDirection, targetOverrides]);

  const handleToggleHeaderSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      if (field === 'submittedDate' || field === 'respondedDate' || field === 'actualDays' || field === 'attachmentsCount') {
        setSortDirection('desc');
      } else {
        setSortDirection('asc');
      }
    }
  };

  const handleExportCsv = () => {
    const headers = ['Submittal No', 'Type', 'Title / Subject', 'Attachments Count', 'Submitted Date', 'Responded Date', 'Target Days', 'Actual Days', 'Status', 'Priority', 'Assigned Engineer', 'Notes'];
    const rows = sortedSubmittals.map(s => [
      `"${s.submittalNo}"`,
      `"${s.type}"`,
      `"${s.title.replace(/"/g, '""')}"`,
      s.attachmentsCount ?? s.attachments?.length ?? 0,
      `"${s.submittedDate}"`,
      `"${s.respondedDate || ''}"`,
      s.targetDays,
      s.actualDays !== undefined ? s.actualDays : '',
      `"${s.status}"`,
      `"${s.priority}"`,
      `"${(s.assignedEngineer || '').replace(/"/g, '""')}"`,
      `"${(s.notes || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Submittal_Log_${project.id || 'export'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportPdf = (forcedScope?: 'selected' | 'all') => {
    if (!isAuthorizedAuditAdmin) return;

    const isRfiTab = activeViewTab === 'rfi_log';
    const hasTabSelection = isRfiTab ? selectedRfiIds.length > 0 : selectedSubmittalNos.length > 0;
    const isSelectionExport = forcedScope === 'selected' || (hasTabSelection && forcedScope !== 'all');

    let recordsToExport: ConsultantSubmittalKpi[] = [];

    if (isRfiTab) {
      recordsToExport = isSelectionExport
        ? rfiSubmittalsList.filter(
            s =>
              (s.id && selectedRfiIds.includes(s.id)) ||
              selectedRfiIds.includes(s.submittalNo)
          )
        : [...rfiSubmittalsList];
    } else {
      recordsToExport = isSelectionExport
        ? technicalSubmittalsList.filter(
            s =>
              selectedSubmittalNos.includes(s.submittalNo) ||
              (s.id && selectedSubmittalNos.includes(s.id))
          )
        : [...technicalSubmittalsList];
    }

    if (recordsToExport.length === 0) {
      return;
    }

    // Chronological order by submitted date
    recordsToExport.sort((a, b) => {
      const timeA = a.submittedDate ? new Date(a.submittedDate).getTime() : 0;
      const timeB = b.submittedDate ? new Date(b.submittedDate).getTime() : 0;
      if (timeA !== timeB) return timeA - timeB;
      return (a.submittalNo || '').localeCompare(b.submittalNo || '', undefined, { numeric: true });
    });

    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'pt',
      format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.getWidth(); // 841.89 pt
    const pageHeight = doc.internal.pageSize.getHeight(); // 595.28 pt
    const margin = STRICT_1_INCH_MARGIN; // Standard border padding (36 pt)
    const contentWidth = pageWidth - (margin * 2); // 769.89 pt
    let curY = margin + 14;
    let pageCount = 0;

    const drawSignatureBlocksOnPage = () => {
      const sigBoxY = pageHeight - margin - 56;
      const sigBoxH = 38;

      // Card container for signatures at bottom of each page
      doc.setFillColor(250, 250, 252);
      doc.setDrawColor(203, 213, 225); // slate-300
      doc.setLineWidth(0.6);
      doc.roundedRect(margin + 2, sigBoxY, contentWidth - 4, sigBoxH, 2, 2, 'DF');

      const personnelList = project.supervisionConsultant?.personnel || [];
      const findPerson = (keywords: string[]) => {
        const match = personnelList.find(p => {
          const pos = (p.position || '').toLowerCase();
          return keywords.some(k => pos.includes(k.toLowerCase()));
        });
        return match?.name || '';
      };

      const sigRoles = [
        { title: 'SENIOR SURVEYER', defaultName: findPerson(['surveyer', 'surveyor']) },
        { title: 'QUANTITY SURVEYOR', defaultName: findPerson(['quantity', 'qs']) },
        { title: 'MATERIAL ENGINEER', defaultName: findPerson(['material', 'laboratory']) },
        { title: 'ASSISSTANCE RESIDENT ENGINEER', defaultName: findPerson(['assistant resident', 'are']) },
        { title: 'RESIDENT ENGINEER', defaultName: consultant.residentEngineerName || findPerson(['resident engineer', 'team leader']) || '' }
      ];

      const colW = (contentWidth - 4) / 5;

      sigRoles.forEach((role, idx) => {
        const rx = margin + 2 + (idx * colW);

        // Vertical divider between signature columns
        if (idx > 0) {
          doc.setDrawColor(226, 232, 240); // slate-200
          doc.setLineWidth(0.5);
          doc.line(rx, sigBoxY, rx, sigBoxY + sigBoxH);
        }

        // Role title header strip
        doc.setFillColor(241, 245, 249); // slate-100
        doc.rect(rx + 0.5, sigBoxY + 0.5, colW - 1, 9.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.8);
        doc.setTextColor(30, 41, 59); // slate-800
        doc.text(role.title, rx + (colW / 2), sigBoxY + 7, { align: 'center' });

        // Name, Sign, Date lines
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.2);
        doc.setTextColor(100, 116, 139); // slate-500

        // Name
        doc.text("Name:", rx + 3, sigBoxY + 16.5);
        if (role.defaultName) {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(15, 23, 42);
          doc.text(role.defaultName.substring(0, 24), rx + 22, sigBoxY + 16.5);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(100, 116, 139);
        } else {
          doc.setDrawColor(203, 213, 225);
          doc.setLineDashPattern([1.5, 1.5], 0);
          doc.line(rx + 22, sigBoxY + 16.5, rx + colW - 4, sigBoxY + 16.5);
        }

        // Sign
        doc.text("Sign:", rx + 3, sigBoxY + 24.5);
        doc.setDrawColor(203, 213, 225);
        doc.setLineDashPattern([1.5, 1.5], 0);
        doc.line(rx + 20, sigBoxY + 24.5, rx + colW - 4, sigBoxY + 24.5);

        // Date
        doc.text("Date:", rx + 3, sigBoxY + 32.5);
        doc.line(rx + 20, sigBoxY + 32.5, rx + colW - 4, sigBoxY + 32.5);

        doc.setLineDashPattern([], 0); // reset dash pattern
      });
    };

    const drawPageDecorations = () => {
      pageCount++;

      // Standard Page Border Frame
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(margin, margin, contentWidth, pageHeight - (margin * 2), 4, 4, 'S');

      // Top colored border strip (Royal Indigo style)
      doc.setFillColor(79, 70, 229);
      doc.rect(margin + 2, margin + 1, contentWidth - 4, 3, 'F');

      // Semi-transparent background watermark (DRAFT / CONFIDENTIAL) if configured
      if (pdfWatermark !== 'NONE') {
        drawDocumentWatermark(doc, pdfWatermark);
      }

      // 5 Mandatory Engineering Signatures at the bottom of each page
      drawSignatureBlocksOnPage();

      // Bottom footer line
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(148, 163, 184); // slate-400
      doc.setDrawColor(226, 232, 240); // slate-200
      doc.line(margin + 2, pageHeight - margin - 15, pageWidth - margin - 2, pageHeight - margin - 15);

      // Footer texts with safe width to avoid text overlap
      const leftFooter = `ETHIOPIAN ROADS ADMINISTRATION • TECHNICAL SUBMITTAL & RFI REGISTER • ${project.name || 'ERA PROJECT'}`;
      const splitLeftFooter = doc.splitTextToSize(leftFooter, contentWidth - 140);
      doc.text(
        splitLeftFooter[0] || leftFooter,
        margin + 6,
        pageHeight - margin - 6
      );
      doc.text(
        `OFFICIAL PROJECT DOCUMENTATION • Page ${pageCount}`,
        pageWidth - margin - 6,
        pageHeight - margin - 6,
        { align: 'right' }
      );
    };

    let drawTableHeader = () => {};

    const checkSpace = (needed: number, isTableContext: boolean = false) => {
      if (curY + needed > pageHeight - margin - 62) {
        doc.addPage();
        curY = margin + 16;
        drawPageDecorations();
        if (isTableContext) {
          drawTableHeader();
        }
      }
    };

    // Draw page 1 decorations
    drawPageDecorations();

    const techCount = recordsToExport.filter(s => !isRfiRecord(s)).length;
    const rfiCountInExport = recordsToExport.filter(s => isRfiRecord(s)).length;

    let scopeText = "ALL ACTIVE REGISTER RECORDS";
    if (isSelectionExport) {
      scopeText = activeViewTab === 'rfi_log'
        ? `SELECTED RFI RECORDS (${rfiCountInExport} TOTAL)`
        : `SELECTED TECHNICAL SUBMITTALS (${techCount} TOTAL)`;
    } else if (activeViewTab === 'rfi_log') {
      scopeText = `ALL RFI CORRESPONDENCE RECORDS (${rfiCountInExport} TOTAL)`;
    } else {
      scopeText = `ALL TECHNICAL SUBMITTAL RECORDS (${techCount} TOTAL)`;
    }

    const supervisionConsultantName = project.supervisionConsultant?.firmName || consultant?.firmName || project.consultant || 'N/A';
    const contractorName = project.contractor || 'N/A';

    // Standard Document Header: Official ERA Logo, Standard Title & Aligned Date Stamp
    curY = drawStandardDocumentHeader(doc, {
      margin,
      curY,
      contentWidth,
      documentTitle: activeViewTab === 'rfi_log'
        ? "OFFICIAL TECHNICAL RFI CORRESPONDENCE REGISTER"
        : "OFFICIAL TECHNICAL SUBMITTALS REGISTER",
      projectName: project.name || 'CURRENT PROJECT',
      consultantName: supervisionConsultantName,
      contractorName: contractorName,
      scopeText: scopeText,
      titleColor: [79, 70, 229], // Indigo
      referenceNo: project.id || (activeViewTab === 'rfi_log' ? 'RFI-LOG' : 'SUBMITTAL-LOG'),
      statusBadge: isSelectionExport ? 'SELECTED EXPORT' : 'REGISTER AUDIT',
    });

    // Mini Executive Stats Summary Bar inside PDF
    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.roundedRect(margin, curY, contentWidth, 34, 4, 4, 'DF');

    const totalCount = recordsToExport.length;
    const closedCount = recordsToExport.filter(s => s.status === 'Closed' || s.status === 'Approved / Closed' || s.status === 'Approved').length;
    const pendingCount = totalCount - closedCount;

    const colWidthKpi = contentWidth / 5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text("EXPORTED RECORDS", margin + 12, curY + 12);
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`${totalCount} Total`, margin + 12, curY + 25);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text("TECH SUBMITTALS", margin + colWidthKpi + 12, curY + 12);
    doc.setFontSize(9);
    doc.setTextColor(79, 70, 229);
    doc.text(`${techCount} Records`, margin + colWidthKpi + 12, curY + 25);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text("REQUESTS FOR INFO (RFIs)", margin + (colWidthKpi * 2) + 12, curY + 12);
    doc.setFontSize(9);
    doc.setTextColor(147, 51, 234);
    doc.text(`${rfiCountInExport} Records`, margin + (colWidthKpi * 2) + 12, curY + 25);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text("RESOLVED / CLOSED", margin + (colWidthKpi * 3) + 12, curY + 12);
    doc.setFontSize(9);
    doc.setTextColor(16, 185, 129); // emerald-500
    doc.text(`${closedCount} Records`, margin + (colWidthKpi * 3) + 12, curY + 25);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text("UNDER REVIEW", margin + (colWidthKpi * 4) + 12, curY + 12);
    doc.setFontSize(9);
    doc.setTextColor(245, 158, 11); // amber-500
    doc.text(`${pendingCount} Records`, margin + (colWidthKpi * 4) + 12, curY + 25);

    curY += 46;

    // Table Column Widths (SLA and Assigned RE removed as requested)
    const baseTableCols = [
      { id: 'subNo', title: "SUBMITTAL / RFI #", width: 90 },
      { id: 'category', title: "TYPE / DISCIPLINE", width: 110 },
      { id: 'title', title: "SUBJECT / DESCRIPTION", width: 280 },
      { id: 'submitted', title: "SUBMITTED", width: 80 },
      { id: 'responded', title: "RESPONDED", width: 80 },
      { id: 'status', title: "STATUS", width: 110 }
    ];
    const totalBaseColWidth = baseTableCols.reduce((sum, c) => sum + c.width, 0);
    const tableCols = baseTableCols.map(c => ({
      ...c,
      width: (c.width / totalBaseColWidth) * contentWidth
    }));

    drawTableHeader = () => {
      doc.setFillColor(15, 23, 42); // slate-900
      doc.rect(margin, curY, contentWidth, 18, 'F');

      let tx = margin;
      tableCols.forEach((col, cIdx) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(255, 255, 255);
        const headerLines = safeSplitText(doc, col.title, col.width - 6, 6.8, true);
        headerLines.forEach((hline: string, hli: number) => {
          doc.text(hline, tx + 4, curY + 11 + (hli * 7.5));
        });
        tx += col.width;
        if (cIdx < tableCols.length - 1) {
          doc.setDrawColor(51, 65, 85);
          doc.setLineWidth(0.5);
          doc.line(tx, curY, tx, curY + 18);
        }
      });

      doc.setDrawColor(15, 23, 42);
      doc.rect(margin, curY, contentWidth, 18, 'S');

      curY += 18;
    };

    drawTableHeader();

    // Table rows rendering loop with robust wrapping and strict DD MMM YYYY dates
    recordsToExport.forEach((item, index) => {
      const itemIsRfi = isRfiRecord(item);
      const subNoLines = safeSplitText(doc, item.submittalNo || item.id || '-', tableCols[0].width - 8, 7, true);
      const catText = itemIsRfi ? (item.discipline ? `RFI (${item.discipline})` : 'RFI') : (item.type || '-');
      const catLines = safeSplitText(doc, catText, tableCols[1].width - 8, 6.5, false);
      const titleLines = safeSplitText(doc, item.title || '-', tableCols[2].width - 8, 7, true);
      
      // Strict Date Format in DD MMM YYYY order (Day, Month, Year)
      const formattedSubDate = item.submittedDate ? formatPdfDate(item.submittedDate) : '-';
      const subDateLines = safeSplitText(doc, formattedSubDate, tableCols[3].width - 8, 6.5, false);

      const formattedRespDate = item.respondedDate ? formatPdfDate(item.respondedDate) : 'Awaiting';
      const respDateLines = safeSplitText(doc, formattedRespDate, tableCols[4].width - 8, 6.5, false);
      
      const statusLines = safeSplitText(doc, item.status || '-', tableCols[5].width - 14, 6.5, true);

      const maxLines = Math.max(
        subNoLines.length,
        catLines.length,
        titleLines.length,
        subDateLines.length,
        respDateLines.length,
        statusLines.length
      );
      const rowHeight = Math.max(22, (maxLines * 8.5) + 8);

      checkSpace(rowHeight + 4, true);

      // Alternating row background
      if (index % 2 === 0) {
        doc.setFillColor(248, 250, 252);
      } else {
        doc.setFillColor(255, 255, 255);
      }
      doc.rect(margin, curY, contentWidth, rowHeight, 'F');

      // Grid lines
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.line(margin, curY + rowHeight, margin + contentWidth, curY + rowHeight);
      doc.line(margin, curY, margin, curY + rowHeight);
      doc.line(margin + contentWidth, curY, margin + contentWidth, curY + rowHeight);

      let divX = margin;
      tableCols.slice(0, -1).forEach(col => {
        divX += col.width;
        doc.line(divX, curY, divX, curY + rowHeight);
      });

      let rx = margin;

      // Col 0: Submittal #
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      if (itemIsRfi) {
        doc.setTextColor(147, 51, 234); // Purple for RFI
      } else {
        doc.setTextColor(15, 23, 42);
      }
      subNoLines.forEach((line: string, li: number) => {
        doc.text(line, rx + 4, curY + 10 + (li * 8.5));
      });
      rx += tableCols[0].width;

      // Col 1: Category
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      catLines.forEach((line: string, li: number) => {
        doc.text(line, rx + 4, curY + 10 + (li * 8.5));
      });
      rx += tableCols[1].width;

      // Col 2: Subject / Description
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(15, 23, 42);
      titleLines.forEach((line: string, li: number) => {
        doc.text(line, rx + 4, curY + 10 + (li * 8.5));
      });
      rx += tableCols[2].width;

      // Col 3: Submitted Date
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      subDateLines.forEach((line: string, li: number) => {
        doc.text(line, rx + 4, curY + 10 + (li * 8.5));
      });
      rx += tableCols[3].width;

      // Col 4: Responded Date
      respDateLines.forEach((line: string, li: number) => {
        doc.text(line, rx + 4, curY + 10 + (li * 8.5));
      });
      rx += tableCols[4].width;

      // Col 5: Status Badges
      const lowerStatus = (item.status || '').toLowerCase();
      let badgeColor = { r: 100, g: 116, b: 139 };
      let badgeBg = { r: 241, g: 245, b: 249 };
      if (lowerStatus.includes('approved') || lowerStatus.includes('closed')) {
        badgeColor = { r: 16, g: 124, b: 65 };
        badgeBg = { r: 209, g: 250, b: 229 };
      } else if (lowerStatus.includes('review')) {
        badgeColor = { r: 180, g: 83, b: 9 };
        badgeBg = { r: 254, g: 243, b: 199 };
      } else if (lowerStatus.includes('reject') || lowerStatus.includes('resubmit')) {
        badgeColor = { r: 190, g: 24, b: 74 };
        badgeBg = { r: 255, g: 228, b: 230 };
      } else if (lowerStatus.includes('overdue')) {
        badgeColor = { r: 109, g: 40, b: 217 };
        badgeBg = { r: 243, g: 232, b: 255 };
      }

      const badgeBoxH = Math.max(14, (statusLines.length * 8) + 4);
      doc.setFillColor(badgeBg.r, badgeBg.g, badgeBg.b);
      doc.roundedRect(rx + 4, curY + 3, tableCols[5].width - 8, badgeBoxH, 2, 2, 'F');
      
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(badgeColor.r, badgeColor.g, badgeColor.b);
      statusLines.forEach((line: string, li: number) => {
        doc.text(line, rx + 7, curY + 10 + (li * 8));
      });
      rx += tableCols[5].width;

      curY += rowHeight;
    });

    // Save generated PDF
    const dateSlug = new Date().toISOString().split('T')[0];
    const filename = activeViewTab === 'rfi_log'
      ? (isSelectionExport ? `ERA_Selected_RFIs_${dateSlug}.pdf` : `ERA_Complete_RFI_Log_${dateSlug}.pdf`)
      : (isSelectionExport ? `ERA_Selected_Technical_Submittals_${dateSlug}.pdf` : `ERA_Technical_Submittals_Register_${dateSlug}.pdf`);
    doc.save(filename);
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    technicalSubmittalsList.forEach(item => {
      const key = item.type || 'Other';
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }, [technicalSubmittalsList]);

  const hasActiveFilters =
    submittalSearch.trim() !== '' ||
    selectedTypeFilter !== 'ALL' ||
    selectedStatusFilter !== 'ALL';

  const handleResetFilters = () => {
    setSubmittalSearch('');
    setSelectedTypeFilter('ALL');
    setSelectedStatusFilter('ALL');
  };

  const allVisibleExpanded =
    sortedSubmittals.length > 0 &&
    sortedSubmittals.every(item => expandedRowIds.includes(item.id));

  const handleToggleExpandAll = () => {
    if (allVisibleExpanded) {
      setExpandedRowIds([]);
    } else {
      setExpandedRowIds(sortedSubmittals.map(item => item.id));
    }
  };

  return (
    <div id="submittal-log-top" className="space-y-5 max-w-7xl mx-auto px-3 sm:px-4 py-5">
      {/* Unified Header & Workspace Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              Submittal &amp; RFI Control Log
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-300">{project.name || 'Current Project'}</span>
              <span aria-hidden="true">·</span>
              <span>{consultant.firmName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{technicalSubmittalsList.length} Technical Submittals</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{rfiCount} RFIs</span>
            </div>
          </div>

          {activeViewTab === 'submittals' && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isReadonly && !isContractorEditor && (
                <button
                  type="button"
                  onClick={handleOpenAddSubmittalModal}
                  className="px-4 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Submittal</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleOpenPrintModal()}
                className="px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                title="Print or export technical submittals by date and month"
              >
                <Printer className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Print Register</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Export CSV</span>
              </button>
              {isAuthorizedAuditAdmin && (
                <>
                  <select
                    value={pdfWatermark}
                    onChange={(e) => setPdfWatermark(e.target.value as 'NONE' | 'DRAFT' | 'CONFIDENTIAL')}
                    aria-label="PDF Watermark"
                    className="px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 rounded-xl outline-none cursor-pointer"
                    title="PDF Watermark setting"
                  >
                    <option value="NONE">Watermark: None</option>
                    <option value="DRAFT">Watermark: DRAFT</option>
                    <option value="CONFIDENTIAL">Watermark: CONFIDENTIAL</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleExportPdf(selectedSubmittalNos.length > 0 ? 'selected' : 'all')}
                    className="px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                    title="Export technical submittals to official PDF"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      {selectedSubmittalNos.length > 0
                        ? `Export Selected (${selectedSubmittalNos.length})`
                        : 'Export PDF'}
                    </span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Workspace Switcher Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveViewTab('submittals')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                activeViewTab === 'submittals'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Technical Submittals</span>
              <span className="font-mono tabular-nums text-[11px] opacity-75">
                ({technicalSubmittalsList.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveViewTab('rfi_log')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
                activeViewTab === 'rfi_log'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>RFI Correspondence Log</span>
              <span className="font-mono tabular-nums text-[11px] opacity-75">
                ({rfiCount}{pendingRfiCount > 0 ? ` · ${pendingRfiCount} open` : ''})
              </span>
            </button>
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400">
            {activeViewTab === 'submittals'
              ? 'Click any summary card or category below to filter, or click a row to inspect timeline and comments.'
              : 'Contractor to Supervision Consultant formal requests for information and clarifications.'}
          </span>
        </div>
      </div>

      {activeViewTab === 'rfi_log' ? (
        <RfiLogComponent
          project={project}
          consultant={consultant}
          allSubmittals={submittalsList}
          onUpdateSubmittals={(updatedList, desc) => commitSubmittals(updatedList, desc)}
          isReadonly={isReadonly}
          currentUserObj={currentUserObj}
          targetOverrides={targetOverrides}
          selectedRfiIds={selectedRfiIds}
          onSelectedRfiIdsChange={setSelectedRfiIds}
          onExportPdfSelected={() => handleExportPdf('selected')}
          onOpenPrintModal={(ids) => {
            if (ids && ids.length > 0) {
              setSelectedRfiIds(ids);
              setPrintModalInitialScope('selected');
            } else {
              setPrintModalInitialScope('rfi');
            }
            setIsPrintModalOpen(true);
          }}
        />
      ) : (
        <>
          {/* Interactive KPI Quick-Filter Strip */}
          {!isContractorEditor && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => setSelectedStatusFilter('ALL')}
                className={`text-left bg-white dark:bg-slate-900 border p-4 rounded-2xl transition cursor-pointer ${
                  selectedStatusFilter === 'ALL'
                    ? 'border-indigo-500 ring-1 ring-indigo-500/30'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>All Submittals</span>
                  <FileText className="w-4 h-4 text-indigo-500" />
                </div>
                <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-1">
                  {metricsSummary.total}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  {metricsSummary.closedCount} resolved / closed
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedStatusFilter(prev => (prev === 'PENDING' ? 'ALL' : 'PENDING'))}
                className={`text-left bg-white dark:bg-slate-900 border p-4 rounded-2xl transition cursor-pointer ${
                  selectedStatusFilter === 'PENDING'
                    ? 'border-amber-500 ring-1 ring-amber-500/30'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Awaiting Review</span>
                  <Clock className="w-4 h-4 text-amber-500" />
                </div>
                <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 font-mono tabular-nums mt-1">
                  {metricsSummary.pendingCount}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedStatusFilter === 'PENDING' ? 'Showing open items · Click to clear' : 'Click to filter open items'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedStatusFilter(prev => (prev === 'OVERDUE' ? 'ALL' : 'OVERDUE'))}
                className={`text-left bg-white dark:bg-slate-900 border p-4 rounded-2xl transition cursor-pointer ${
                  selectedStatusFilter === 'OVERDUE'
                    ? 'border-rose-500 ring-1 ring-rose-500/30'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Overdue SLA</span>
                  <AlertTriangle className="w-4 h-4 text-rose-500" />
                </div>
                <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                  metricsSummary.delayedCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
                }`}>
                  {metricsSummary.delayedCount}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedStatusFilter === 'OVERDUE' ? 'Showing overdue · Click to clear' : 'Click to filter overdue'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedStatusFilter(prev => (prev === 'ON_TIME' ? 'ALL' : 'ON_TIME'))}
                className={`text-left bg-white dark:bg-slate-900 border p-4 rounded-2xl transition cursor-pointer ${
                  selectedStatusFilter === 'ON_TIME'
                    ? 'border-emerald-500 ring-1 ring-emerald-500/30'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>SLA Compliance</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-1 flex items-baseline gap-2">
                  <span>{metricsSummary.complianceRate}%</span>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    ({metricsSummary.avgDays}d avg)
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedStatusFilter === 'ON_TIME' ? 'Showing on-time · Click to clear' : `${metricsSummary.onTimeCount} on-time · Click to filter`}
                </div>
              </button>
            </div>
          )}

          {/* Category Tabs & Search/Filter Toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl space-y-3">
            {/* Interactive Category Quick-Filter Bar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedTypeFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedTypeFilter === 'ALL'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                All Categories ({technicalSubmittalsList.length})
              </button>
              {submittalCategories.map(cat => {
                const count = categoryCounts[cat] || 0;
                const isActive = selectedTypeFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedTypeFilter(prev => (prev === cat ? 'ALL' : cat))}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {cat} <span className="font-mono tabular-nums opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>

            {/* Search, Sort, Status & Expand All Controls */}
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={submittalSearch}
                  onChange={(e) => setSubmittalSearch(e.target.value)}
                  placeholder="Search by submittal #, subject, engineer, or notes..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedStatusFilter}
                  onChange={(e) => setSelectedStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-semibold cursor-pointer outline-none"
                >
                  <option value="ALL">Status: All</option>
                  {submittalStatuses.map(st => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                  <option value="PENDING">Pending Review</option>
                  <option value="OVERDUE">Overdue SLA</option>
                  <option value="PENDING_OVERDUE">Pending Overdue</option>
                  <option value="ON_TIME">On-Time SLA</option>
                </select>

                <select
                  value={`${sortField}-${sortDirection}`}
                  onChange={(e) => {
                    const [f, d] = e.target.value.split('-') as [SortField, SortDirection];
                    setSortField(f);
                    setSortDirection(d);
                  }}
                  aria-label="Sort submittals"
                  className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white outline-none cursor-pointer"
                >
                  <option value="submittedDate-desc">Sort: Submitted (Newest)</option>
                  <option value="submittedDate-asc">Sort: Submitted (Oldest)</option>
                  <option value="respondedDate-desc">Sort: Responded (Newest)</option>
                  <option value="submittalNo-asc">Sort: Submittal # (A-Z)</option>
                  <option value="submittalNo-desc">Sort: Submittal # (Z-A)</option>
                  <option value="actualDays-desc">Sort: Turnaround (Longest)</option>
                  <option value="actualDays-asc">Sort: Turnaround (Shortest)</option>
                  <option value="attachmentsCount-desc">Sort: Most Attachments</option>
                  <option value="status-asc">Sort: Status</option>
                </select>

                {sortedSubmittals.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleExpandAll}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {allVisibleExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    <span>{allVisibleExpanded ? 'Collapse All' : 'Expand All'}</span>
                  </button>
                )}

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="px-3 py-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-semibold transition flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Selection Action Bar */}
          {selectedSubmittalNos.length > 0 && (
            <div className="bg-slate-900 dark:bg-slate-800 text-white px-4 py-3 rounded-2xl border border-slate-700 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-semibold flex items-center gap-2">
                <span className="font-mono tabular-nums font-bold px-2 py-0.5 rounded-md bg-indigo-600 text-white">
                  {selectedSubmittalNos.length}
                </span>
                <span>
                  technical submittal{selectedSubmittalNos.length > 1 ? 's' : ''} selected for print or PDF export
                </span>
              </div>

              <div className="flex items-center flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenPrintModal('selected')}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Selected</span>
                </button>
                {isAuthorizedAuditAdmin && (
                  <button
                    type="button"
                    onClick={() => handleExportPdf('selected')}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Export PDF</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedSubmittalNos([])}
                  className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  Clear Selection
                </button>
              </div>
            </div>
          )}

          {/* Horizontal-Fit Submittals Register Table (Zero Horizontal Scroll) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
            <div id="submittals-table-scroll-container" className="w-full">
              <table className="w-full table-fixed text-left border-collapse text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold select-none">
                  <tr>
                    <th className="py-3 px-2 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={sortedSubmittals.length > 0 && selectedSubmittalNos.length === sortedSubmittals.length}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedSubmittalNos(sortedSubmittals.map(s => s.submittalNo));
                          } else {
                            setSelectedSubmittalNos([]);
                          }
                        }}
                        className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                        title={selectedSubmittalNos.length === sortedSubmittals.length ? 'Deselect All' : 'Select All'}
                      />
                    </th>
                    <th
                      onClick={() => handleToggleHeaderSort('submittalNo')}
                      className="py-3 px-2.5 w-[16%] cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/50 transition"
                      title="Sort by Submittal #"
                    >
                      <div className="flex items-center gap-1">
                        <span>Submittal &amp; Type</span>
                        {sortField === 'submittalNo' && (
                          sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-indigo-600" /> : <ArrowDown className="w-3 h-3 text-indigo-600" />
                        )}
                      </div>
                    </th>
                    <th className="py-3 px-2.5 w-[26%]">Subject &amp; Engineer</th>
                    <th
                      onClick={() => handleToggleHeaderSort('submittedDate')}
                      className="py-3 px-2.5 w-[15%] cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/50 transition"
                      title="Sort by Contractor Submitted Date"
                    >
                      <div className="flex items-center gap-1">
                        <span>Dates (In / Out)</span>
                        {sortField === 'submittedDate' && (
                          sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-indigo-600" /> : <ArrowDown className="w-3 h-3 text-indigo-600" />
                        )}
                      </div>
                    </th>
                    {!isContractorEditor && (
                      <th
                        onClick={() => handleToggleHeaderSort('actualDays')}
                        className="py-3 px-2.5 w-[12%] cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/50 transition"
                        title="Sort by Turnaround Time"
                      >
                        <div className="flex items-center gap-1">
                          <span>Turnaround</span>
                          {sortField === 'actualDays' && (
                            sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-indigo-600" /> : <ArrowDown className="w-3 h-3 text-indigo-600" />
                          )}
                        </div>
                      </th>
                    )}
                    <th
                      onClick={() => handleToggleHeaderSort('status')}
                      className="py-3 px-2.5 w-[15%] cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/50 transition"
                      title="Sort by Status"
                    >
                      <div className="flex items-center gap-1">
                        <span>Status</span>
                        {sortField === 'status' && (
                          sortDirection === 'asc' ? <ArrowUp className="w-3 h-3 text-indigo-600" /> : <ArrowDown className="w-3 h-3 text-indigo-600" />
                        )}
                      </div>
                    </th>
                    <th
                      onClick={() => handleToggleHeaderSort('attachmentsCount')}
                      className="py-3 px-2 w-[8%] text-center cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/50 transition"
                      title="Sort by Attachments"
                    >
                      <span>Files</span>
                    </th>
                    <th className="py-3 px-2.5 w-[8%] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sortedSubmittals.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isContractorEditor ? 7 : 8}
                        className="py-12 px-4 text-center space-y-3"
                      >
                        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                          {technicalSubmittalsList.length === 0
                            ? 'No technical submittals have been logged yet.'
                            : 'No submittals match your active search or filter criteria.'}
                        </p>
                        <div className="flex items-center justify-center gap-2">
                          {hasActiveFilters && (
                            <button
                              type="button"
                              onClick={handleResetFilters}
                              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              Clear Filters
                            </button>
                          )}
                          {!isReadonly && !isContractorEditor && (
                            <button
                              type="button"
                              onClick={handleOpenAddSubmittalModal}
                              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white cursor-pointer"
                            >
                              + Log First Submittal
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    sortedSubmittals.map((item, idx) => {
                      const target = item.targetDays || targetOverrides[item.type] || 7;
                      const delayInfo = checkSubmittalDelay(item, target);
                      const fileCount = item.attachmentsCount ?? item.attachments?.length ?? 0;
                      const isExpanded = expandedRowIds.includes(item.id);
                      const isSelected = selectedSubmittalNos.includes(item.submittalNo);

                      const statusSelectClass =
                        item.status === 'Approved' || item.status === 'Approved / Closed'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
                          : item.status === 'Closed'
                          ? 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                          : item.status === 'Approved with Comment' || item.status === 'Approved with Comments'
                          ? 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70'
                          : item.status === 'Rejected' || item.status === 'Rejected / Resubmit' || item.status === 'Resubmit' || item.status === 'Overdue'
                          ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70'
                          : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70';

                      return (
                        <React.Fragment key={`sublog-frag-${item.id}-${idx}`}>
                          <tr
                            onClick={(e) => {
                              const targetEl = e.target as HTMLElement;
                              if (targetEl.closest('button') || targetEl.closest('input') || targetEl.closest('a') || targetEl.closest('select')) {
                                return;
                              }
                              toggleRowExpanded(item.id);
                            }}
                            className={`transition-colors cursor-pointer align-top ${
                              isSelected
                                ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                                : isExpanded
                                ? 'bg-slate-50 dark:bg-slate-800/50'
                                : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                            }`}
                            title="Click row to expand timeline, specs, and reviewer comments"
                          >
                            {/* Checkbox */}
                            <td className="py-3 px-2 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedSubmittalNos(prev => [...prev, item.submittalNo]);
                                  } else {
                                    setSelectedSubmittalNos(prev => prev.filter(no => no !== item.submittalNo));
                                  }
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="w-4 h-4 mt-0.5 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                              />
                            </td>

                            {/* Submittal # & Category */}
                            <td className="py-3 px-2.5 min-w-0">
                              <div className="flex items-start gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleRowExpanded(item.id);
                                  }}
                                  className="mt-0.5 p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                                  title={isExpanded ? 'Collapse details' : 'Expand details'}
                                >
                                  {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                </button>
                                <div className="min-w-0">
                                  <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white truncate">
                                    {item.submittalNo}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    {item.type}
                                    {item.type === 'IPC Review' && ' · Financial Link'}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Subject & Assigned Engineer */}
                            <td className="py-3 px-2.5 min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug" title={item.title}>
                                {item.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1">
                                <span>Eng: {item.assignedEngineer || 'Unassigned'}</span>
                                {item.notes && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span title={item.notes}>{item.notes}</span>
                                  </>
                                )}
                              </div>
                            </td>

                            {/* Dates (Submitted / Responded) */}
                            <td className="py-3 px-2.5 font-mono tabular-nums text-[11px] min-w-0">
                              <div className="text-slate-700 dark:text-slate-300 truncate">
                                <span className="text-slate-400 font-sans">In: </span>
                                {item.submittedDate || '-'}
                              </div>
                              <div className="mt-0.5 truncate">
                                <span className="text-slate-400 font-sans">Out: </span>
                                {item.respondedDate ? (
                                  <span className="text-slate-700 dark:text-slate-300">{item.respondedDate}</span>
                                ) : (
                                  <span className="text-amber-600 dark:text-amber-400 font-sans font-semibold">Pending</span>
                                )}
                              </div>
                            </td>

                            {/* Turnaround vs SLA */}
                            {!isContractorEditor && (
                              <td className="py-3 px-2.5 font-mono tabular-nums min-w-0">
                                <div className={`font-bold ${
                                  delayInfo.isDelayed
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : delayInfo.isResolved
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}>
                                  {delayInfo.elapsedDays ?? 0}d <span className="text-slate-400 font-normal">/ {target}d</span>
                                </div>
                                <div className={`text-[11px] font-sans font-medium mt-0.5 ${
                                  delayInfo.isDelayed
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : delayInfo.isResolved
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}>
                                  {delayInfo.isDelayed
                                    ? `+${delayInfo.delayDays}d overdue`
                                    : delayInfo.isResolved
                                    ? 'On time'
                                    : 'In progress'}
                                </div>
                              </td>
                            )}

                            {/* Status (Interactive for Authorized Users) */}
                            <td className="py-3 px-2.5 min-w-0">
                              {!isReadonly && isConsultantApproverOrMasterAdmin ? (
                                <select
                                  value={item.status}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => handleQuickStatusChange(item, e.target.value)}
                                  aria-label={`Change status for ${item.submittalNo}`}
                                  className={`w-full px-2 py-1 rounded-lg border text-[11px] font-semibold outline-none cursor-pointer ${statusSelectClass}`}
                                >
                                  {!submittalStatuses.includes(item.status) && (
                                    <option value={item.status}>{item.status}</option>
                                  )}
                                  {submittalStatuses.map(st => (
                                    <option key={st} value={st}>{st}</option>
                                  ))}
                                </select>
                              ) : (
                                <span className={`inline-block px-2 py-1 rounded-lg border text-[11px] font-semibold truncate max-w-full ${statusSelectClass}`}>
                                  {item.status}
                                </span>
                              )}
                            </td>

                            {/* Attachments */}
                            <td className="py-3 px-2 text-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenAttachmentModal(item);
                                }}
                                className={`inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                                  fileCount > 0
                                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100'
                                    : 'border-dashed border-slate-300 dark:border-slate-700 text-slate-400 hover:text-indigo-600 hover:border-indigo-400'
                                }`}
                                title={fileCount > 0 ? `${fileCount} attached PDF(s) — click to view or upload` : 'Attach PDF'}
                              >
                                <Paperclip className="w-3 h-3 shrink-0" />
                                <span className="font-mono tabular-nums">{fileCount > 0 ? fileCount : '+'}</span>
                              </button>
                            </td>

                            {/* Actions */}
                            <td className="py-3 px-2.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-0.5">
                                {isConsultantApproverOrMasterAdmin ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleStartRowEdit(item);
                                      }}
                                      title="Edit Submittal"
                                      className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDuplicateRow(item);
                                      }}
                                      title="Duplicate Submittal"
                                      className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    {!isReadonly && (() => {
                                      const isApproved =
                                        item.status === 'Approved' ||
                                        item.status === 'Approved / Closed' ||
                                        item.status === 'Approved with Comment' ||
                                        item.status === 'Approved with Comments' ||
                                        item.status.toLowerCase().includes('approved');
                                      const isAdminUser =
                                        currentUserObj?.role === 'admin' ||
                                        currentUserObj?.role === 'master_admin' ||
                                        currentUserObj?.role === 'cpm_admin' ||
                                        currentUserObj?.username === 'proj_1781786415663';
                                      if (isApproved && !isAdminUser) {
                                        return (
                                          <span title="Approved submittals can only be deleted by Administrators" className="p-1.5 text-slate-300 dark:text-slate-700 cursor-not-allowed">
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </span>
                                        );
                                      }
                                      return (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDeleteRow(item.id);
                                          }}
                                          title="Delete Submittal"
                                          className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 transition cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      );
                                    })()}
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleRowExpanded(item.id);
                                    }}
                                    className="px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                                  >
                                    {isExpanded ? 'Hide' : 'Details'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* Expandable Detail Panel: Timeline, Reviewer Comments, Specs & Files */}
                          {isExpanded && (
                            <tr
                              key={`expanded-row-${item.id}`}
                              className="bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-700"
                            >
                              <td colSpan={isContractorEditor ? 7 : 8} className="p-4 sm:p-5">
                                <div className="space-y-4">
                                  {/* Detail Header Bar */}
                                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                                    <div className="space-y-0.5 min-w-0">
                                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{item.submittalNo}</span>
                                        <span aria-hidden="true">·</span>
                                        <span>{item.type}</span>
                                        <span aria-hidden="true">·</span>
                                        <span>Priority: {item.priority || 'Medium'}</span>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-semibold text-slate-700 dark:text-slate-200">Status: {item.status}</span>
                                      </div>
                                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                                        {item.title}
                                      </h4>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                      {isConsultantApproverOrMasterAdmin && (
                                        <button
                                          type="button"
                                          onClick={() => handleStartRowEdit(item)}
                                          className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                          <span>Edit Record</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenAttachmentModal(item)}
                                        className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                                      >
                                        <Paperclip className="w-3.5 h-3.5" />
                                        <span>Manage PDFs ({fileCount})</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => toggleRowExpanded(item.id)}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition cursor-pointer"
                                        title="Collapse details"
                                      >
                                        <ChevronUp className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* 2-Column Content: Workflow Timeline | Reviewer Comments & Specs */}
                                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                                    {/* Left: 3-Step Workflow Timeline */}
                                    <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 space-y-4">
                                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 pb-2 border-b border-slate-100 dark:border-slate-800">
                                        <Clock className="w-4 h-4 text-indigo-500" />
                                        <span>Submittal Review Timeline</span>
                                      </div>

                                      <div className="relative pl-6 space-y-5 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                                        <div className="relative">
                                          <div className="absolute -left-6 top-0.5 w-4 h-4 rounded-full bg-indigo-600 border-2 border-white dark:border-slate-900" />
                                          <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold text-slate-900 dark:text-white">1. Contractor Submission</span>
                                            <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400 font-semibold">{item.submittedDate || 'N/A'}</span>
                                          </div>
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                            {item.contractorCompany || project.contractor || 'Contractor'}
                                            {item.contractorContact ? ` (${item.contractorContact})` : ''}
                                          </p>
                                        </div>

                                        <div className="relative">
                                          <div className="absolute -left-6 top-0.5 w-4 h-4 rounded-full bg-slate-600 border-2 border-white dark:border-slate-900" />
                                          <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold text-slate-900 dark:text-white">2. Consultant Review SLA</span>
                                            <span className="font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300">Target: {target}d</span>
                                          </div>
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                            Assigned: <strong className="text-slate-700 dark:text-slate-300">{item.assignedEngineer || consultant.residentEngineerName || 'Resident Engineer'}</strong>
                                            {' · '}
                                            <span className={`font-mono font-semibold ${delayInfo.isDelayed ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                              {delayInfo.elapsedDays}d {delayInfo.isResolved ? 'completed' : 'elapsed'}
                                            </span>
                                          </p>
                                        </div>

                                        <div className="relative">
                                          <div className={`absolute -left-6 top-0.5 w-4 h-4 rounded-full border-2 border-white dark:border-slate-900 ${
                                            item.respondedDate ? 'bg-emerald-600' : 'bg-amber-500'
                                          }`} />
                                          <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold text-slate-900 dark:text-white">3. Determination &amp; Employer</span>
                                            <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                                              {item.respondedDate || 'Pending Review'}
                                            </span>
                                          </div>
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                            {item.respondedDate
                                              ? `Issued on ${item.respondedDate} by ${item.consultantResponder || item.assignedEngineer || 'Supervision Consultant'}.`
                                              : 'Awaiting engineering review and submission to Employer.'}
                                          </p>
                                        </div>
                                      </div>
                                    </div>

                                    {/* Right: Reviewer Comments, Technical Specs & Attachments */}
                                    <div className="lg:col-span-7 space-y-3">
                                      <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 space-y-2.5">
                                        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                                            <MessageSquare className="w-4 h-4 text-blue-500" />
                                            <span>Reviewer Comments &amp; Technical Notes</span>
                                          </span>
                                          {isConsultantApproverOrMasterAdmin && editingCommentSubmittalId !== item.id && (
                                            <button
                                              type="button"
                                              onClick={() => handleStartEditingComment(item)}
                                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer"
                                            >
                                              <Edit2 className="w-3 h-3" />
                                              <span>Edit Comments</span>
                                            </button>
                                          )}
                                        </div>

                                        {editingCommentSubmittalId === item.id ? (
                                          <div className="space-y-2">
                                            <textarea
                                              rows={3}
                                              value={editingCommentDraft}
                                              onChange={(e) => setEditingCommentDraft(e.target.value)}
                                              placeholder="Enter engineering review comments or compliance instructions..."
                                              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                                            />
                                            <div className="flex items-center justify-end gap-2">
                                              <button
                                                type="button"
                                                onClick={() => setEditingCommentSubmittalId(null)}
                                                className="px-3 py-1 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
                                              >
                                                Cancel
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleSaveInlineReviewerComment(item.id)}
                                                className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition cursor-pointer flex items-center gap-1"
                                              >
                                                <Save className="w-3.5 h-3.5" />
                                                <span>Save Comments</span>
                                              </button>
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                            {item.consultantResponse || item.notes ? (
                                              <p className="whitespace-pre-wrap">{item.consultantResponse || item.notes}</p>
                                            ) : (
                                              <p className="text-slate-400 italic">
                                                No reviewer comments recorded yet.
                                              </p>
                                            )}
                                          </div>
                                        )}
                                      </div>

                                      {/* Technical Specs Strip */}
                                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                                        <div>
                                          <span className="text-[10px] text-slate-400 block">Chainage / Station</span>
                                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{item.stationKm || 'KM 0+000 - Alignment'}</span>
                                        </div>
                                        <div>
                                          <span className="text-[10px] text-slate-400 block">Discipline</span>
                                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate block">{item.discipline || 'General Civil Works'}</span>
                                        </div>
                                        <div>
                                          <span className="text-[10px] text-slate-400 block">Drawing Ref</span>
                                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate block">{item.drawingRef || 'Standard Drawings'}</span>
                                        </div>
                                        <div>
                                          <span className="text-[10px] text-slate-400 block">Spec Ref</span>
                                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate block">{item.specificationRef || 'ERA Standard Specs'}</span>
                                        </div>
                                        <div>
                                          <span className="text-[10px] text-slate-400 block">Schedule Impact</span>
                                          <span className={`font-semibold ${item.scheduleImpact?.includes('Delay') ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
                                            {item.scheduleImpact || 'None'}
                                          </span>
                                        </div>
                                        <div>
                                          <span className="text-[10px] text-slate-400 block">Cost Impact</span>
                                          <span className={`font-semibold ${item.costImpact?.includes('Additional') ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
                                            {item.costImpact || 'None'}
                                          </span>
                                        </div>
                                      </div>

                                      {/* Attached Documents */}
                                      {item.attachments && item.attachments.length > 0 && (
                                        <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                                            <Paperclip className="w-3.5 h-3.5 text-indigo-500" />
                                            <span>Attached Documents ({item.attachments.length})</span>
                                          </div>
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            {item.attachments.map((att, aIdx) => (
                                              <div
                                                key={att.id || aIdx}
                                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                                              >
                                                <span className="font-medium text-slate-800 dark:text-slate-200 truncate" title={att.name}>
                                                  {att.name}
                                                </span>
                                                <span className="text-[10px] font-mono text-slate-400 shrink-0">{att.size || 'PDF'}</span>
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>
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

            {/* Clean Table Footer */}
            <div className="bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <div>
                Showing <span className="font-bold text-slate-800 dark:text-slate-200 font-mono tabular-nums">{sortedSubmittals.length}</span> of{' '}
                <span className="font-mono tabular-nums">{technicalSubmittalsList.length}</span> technical submittals
              </div>
              <button
                type="button"
                onClick={() => {
                  const topEl = document.getElementById('submittal-log-top');
                  if (topEl) topEl.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-indigo-600 font-semibold transition cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span>Back to Top</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* ADD NEW SUBMITTAL MODAL */}
      <AnimatePresence>
        {isAddSubmittalModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-lg shadow-2xl space-y-4 my-8"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Plus className="w-4 h-4 text-indigo-600" />
                  <span>Log New Technical Submittal</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAddSubmittalModalOpen(false)}
                  className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {addSubmittalError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{addSubmittalError}</span>
                </div>
              )}

              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Submittal Reference #</label>
                    <input
                      type="text"
                      value={newSubmittalForm.submittalNo || ''}
                      onChange={(e) => {
                        setAddSubmittalError(null);
                        setNewSubmittalForm(prev => ({ ...prev, submittalNo: e.target.value }));
                      }}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Category</label>
                    <select
                      value={newSubmittalForm.type || (submittalCategories[0] || 'Material Approval')}
                      onChange={(e) => {
                        const cat = e.target.value;
                        setNewSubmittalForm(prev => ({
                          ...prev,
                          type: cat as any,
                          targetDays: targetOverrides[cat] || prev.targetDays || 7
                        }));
                      }}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold outline-none"
                    >
                      {submittalCategories.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Subject / Description</label>
                  <input
                    type="text"
                    placeholder="e.g., Asphalt Concrete Wearing Course Marshall Mix Design"
                    value={newSubmittalForm.title || ''}
                    onChange={(e) => {
                      setAddSubmittalError(null);
                      setNewSubmittalForm(prev => ({ ...prev, title: e.target.value }));
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Submitted Date (Contractor)</label>
                    <input
                      type="date"
                      value={newSubmittalForm.submittedDate || ''}
                      onChange={(e) => setNewSubmittalForm(prev => ({ ...prev, submittedDate: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Responded Date (Optional)</label>
                    <input
                      type="date"
                      value={newSubmittalForm.respondedDate || ''}
                      onChange={(e) => setNewSubmittalForm(prev => ({ ...prev, respondedDate: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Target SLA (Days)</label>
                    <input
                      type="number"
                      min="1"
                      value={newSubmittalForm.targetDays || 7}
                      onChange={(e) => setNewSubmittalForm(prev => ({ ...prev, targetDays: parseInt(e.target.value, 10) || 7 }))}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Status</label>
                    <select
                      value={newSubmittalForm.status || 'Under Review'}
                      onChange={(e) => setNewSubmittalForm(prev => ({ ...prev, status: e.target.value as any }))}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
                    >
                      {submittalStatuses.map(st => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Priority</label>
                    <select
                      value={newSubmittalForm.priority || 'Medium'}
                      onChange={(e) => setNewSubmittalForm(prev => ({ ...prev, priority: e.target.value as any }))}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
                    >
                      <option value="Critical">Critical</option>
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Assigned Engineer</label>
                  <input
                    type="text"
                    value={newSubmittalForm.assignedEngineer || ''}
                    onChange={(e) => setNewSubmittalForm(prev => ({ ...prev, assignedEngineer: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={newSubmittalForm.notes || ''}
                    onChange={(e) => setNewSubmittalForm(prev => ({ ...prev, notes: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddSubmittalModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveNewSubmittal}
                  className="px-5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Create Submittal</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* EDIT / ADD MODAL */}
      <AnimatePresence>
        {isEditSubmittalModalOpen && editingRowDraft && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-5 my-8 max-h-[90vh] flex flex-col"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-indigo-600" />
                  Edit Submittal Record
                </h3>
                <button
                  onClick={() => setIsEditSubmittalModalOpen(false)}
                  className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs overflow-y-auto max-h-[60vh] pr-1">
                {editSubmittalError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{editSubmittalError}</span>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Submittal Reference #</label>
                    <input
                      type="text"
                      value={editingRowDraft.submittalNo}
                      onChange={(e) => {
                        setEditSubmittalError(null);
                        setEditingRowDraft({ ...editingRowDraft, submittalNo: e.target.value });
                      }}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white font-bold"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block font-semibold text-slate-700 dark:text-slate-300">Category</label>
                      <button
                        type="button"
                        onClick={() => {
                          setCategoryManagerError(null);
                          setShowCategoryManager(!showCategoryManager);
                        }}
                        className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                      >
                        ⚙️ {showCategoryManager ? 'Hide List' : 'Manage'}
                      </button>
                    </div>
                    <select
                      value={editingRowDraft.type}
                      onChange={(e) => setEditingRowDraft({ ...editingRowDraft, type: e.target.value as any })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {submittalCategories.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>

                    {showCategoryManager && (
                      <div className="mt-2 p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 rounded-xl space-y-2.5">
                        {categoryManagerError && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                            {categoryManagerError}
                          </div>
                        )}
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="New category..."
                            value={newCategoryName}
                            onChange={(e) => {
                              setCategoryManagerError(null);
                              setNewCategoryName(e.target.value);
                            }}
                            className="flex-1 px-2.5 py-1 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const trimmed = newCategoryName.trim();
                              if (!trimmed) return;
                              const lower = trimmed.toLowerCase();
                              if (lower === 'rfi' || lower === 'request for information') {
                                setCategoryManagerError('RFIs are managed exclusively on the RFI Log tab.');
                                return;
                              }
                              if (submittalCategories.some(c => c.toLowerCase() === lower)) {
                                setCategoryManagerError('Category already exists.');
                                return;
                              }
                              const updated = [...submittalCategories, trimmed];
                              onProjectUpdate?.({
                                supervisionConsultant: {
                                  ...consultant,
                                  submittalCategories: updated
                                }
                              }, `Added custom category: "${trimmed}"`);
                              setNewCategoryName('');
                              setCategoryManagerError(null);
                            }}
                            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer transition"
                          >
                            <Plus className="w-3 h-3" /> Add
                          </button>
                        </div>

                        {submittalCategories.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider mb-1">Current Categories (Click ✕ to Delete):</p>
                            <div className="flex flex-wrap gap-1">
                              {submittalCategories.map(cat => (
                                <span
                                  key={cat}
                                  className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-md text-[10px] font-semibold border border-slate-200 dark:border-slate-700"
                                >
                                  {cat}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (submittalCategories.length <= 1) {
                                        alert('You must have at least one category!');
                                        return;
                                      }
                                      if (confirm(`Are you sure you want to delete category "${cat}"?`)) {
                                        const updated = submittalCategories.filter(c => c !== cat);
                                        // If deleted currently active category, shift to the first remaining one
                                        if (editingRowDraft.type === cat) {
                                          setEditingRowDraft({ ...editingRowDraft, type: updated[0] as any });
                                        }
                                        onProjectUpdate?.({
                                          supervisionConsultant: {
                                            ...consultant,
                                            submittalCategories: updated
                                          }
                                        }, `Deleted category: "${cat}"`);
                                      }
                                    }}
                                    className="p-0.5 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer"
                                    title={`Delete "${cat}"`}
                                  >
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Subject / Description</label>
                  <input
                    type="text"
                    value={editingRowDraft.title}
                    onChange={(e) => setEditingRowDraft({ ...editingRowDraft, title: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Submitted Date (Contractor)
                      {editingRowDraft.type === 'IPC Review' && (
                        <span className="ml-2 text-[10px] text-indigo-600 dark:text-indigo-400 font-normal">
                          (🔗 Linked with Financial Data IPC Submission Date)
                        </span>
                      )}
                    </label>
                    <input
                      type="date"
                      value={editingRowDraft.submittedDate || ''}
                      onChange={(e) => setEditingRowDraft({ ...editingRowDraft, submittedDate: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Responded Date (Submit to Employer)
                      {editingRowDraft.type === 'IPC Review' && (
                        <span className="ml-2 text-[10px] text-emerald-600 dark:text-emerald-400 font-normal">
                          (🔗 Linked with Financial Data Certification / Submit to Employer Date)
                        </span>
                      )}
                    </label>
                    <input
                      type="date"
                      value={editingRowDraft.respondedDate || ''}
                      onChange={(e) => setEditingRowDraft({ ...editingRowDraft, respondedDate: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Target SLA (Days)</label>
                    <input
                      type="number"
                      min="1"
                      value={editingRowDraft.targetDays || 7}
                      onChange={(e) => setEditingRowDraft({ ...editingRowDraft, targetDays: parseInt(e.target.value) || 7 })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block font-semibold text-slate-700 dark:text-slate-300">Status</label>
                      <button
                        type="button"
                        onClick={() => setShowStatusManager(!showStatusManager)}
                        className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                      >
                        ⚙️ {showStatusManager ? 'Hide List' : 'Manage'}
                      </button>
                    </div>
                    <select
                      value={editingRowDraft.status}
                      onChange={(e) => setEditingRowDraft({ ...editingRowDraft, status: e.target.value as any })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {submittalStatuses.map(st => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>

                    {showStatusManager && (
                      <div className="mt-2 p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 rounded-xl space-y-2.5">
                        {statusManagerError && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                            {statusManagerError}
                          </div>
                        )}
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="New status..."
                            value={newStatusName}
                            onChange={(e) => {
                              setStatusManagerError(null);
                              setNewStatusName(e.target.value);
                            }}
                            className="flex-1 px-2.5 py-1 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const trimmed = newStatusName.trim();
                              if (!trimmed) return;
                              if (submittalStatuses.some(s => s.toLowerCase() === trimmed.toLowerCase())) {
                                setStatusManagerError('Status already exists.');
                                return;
                              }
                              const updated = [...submittalStatuses, trimmed];
                              onProjectUpdate?.({
                                supervisionConsultant: {
                                  ...consultant,
                                  submittalStatuses: updated
                                }
                              }, `Added custom status: "${trimmed}"`);
                              setNewStatusName('');
                              setStatusManagerError(null);
                            }}
                            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer transition"
                          >
                            <Plus className="w-3 h-3" /> Add
                          </button>
                        </div>

                        {submittalStatuses.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider mb-1">Current Statuses (Click ✕ to Delete):</p>
                            <div className="flex flex-wrap gap-1">
                              {submittalStatuses.map(st => (
                                <span
                                  key={st}
                                  className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-md text-[10px] font-semibold border border-slate-200 dark:border-slate-700"
                                >
                                  {st}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (submittalStatuses.length <= 1) {
                                        alert('You must have at least one status!');
                                        return;
                                      }
                                      if (confirm(`Are you sure you want to delete status "${st}"?`)) {
                                        const updated = submittalStatuses.filter(s => s !== st);
                                        // If deleted currently active status, shift to the first remaining one
                                        if (editingRowDraft.status === st) {
                                          setEditingRowDraft({ ...editingRowDraft, status: updated[0] as any });
                                        }
                                        onProjectUpdate?.({
                                          supervisionConsultant: {
                                            ...consultant,
                                            submittalStatuses: updated
                                          }
                                        }, `Deleted status: "${st}"`);
                                      }
                                    }}
                                    className="p-0.5 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer"
                                    title={`Delete "${st}"`}
                                  >
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Reviewing Engineer</label>
                    <input
                      type="text"
                      value={editingRowDraft.assignedEngineer || ''}
                      onChange={(e) => setEditingRowDraft({ ...editingRowDraft, assignedEngineer: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                      <Paperclip className="w-3.5 h-3.5 text-indigo-500" />
                      Attached Files Count
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={editingRowDraft.attachmentsCount ?? editingRowDraft.attachments?.length ?? 0}
                      onChange={(e) => {
                        const count = Math.max(0, parseInt(e.target.value) || 0);
                        setEditingRowDraft({
                          ...editingRowDraft,
                          attachmentsCount: count
                        });
                      }}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white font-bold"
                    />
                  </div>
                </div>

                {/* PDF Attachments Upload Section in Edit Modal */}
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      PDF Documents Attached ({editingRowDraft.attachments?.length || editingRowDraft.attachmentsCount || 0})
                    </label>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs cursor-pointer shadow-2xs transition">
                      <Upload className="w-3.5 h-3.5" />
                      Upload PDF
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        multiple
                        className="hidden"
                        onChange={(e) => handleDirectPdfUpload(e, editingRowDraft)}
                      />
                    </label>
                  </div>

                  {editingRowDraft.attachments && editingRowDraft.attachments.length > 0 ? (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {editingRowDraft.attachments.map((att) => (
                        <div key={att.id} className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                          <div className="flex items-center gap-2 truncate">
                            <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate" title={att.name}>{att.name}</span>
                            {att.size && <span className="text-[10px] font-mono text-slate-400 shrink-0">({att.size})</span>}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {att.url && (
                              <a
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400"
                                title="View PDF Document"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              onClick={() => handleRemoveAttachment(editingRowDraft, att.id)}
                              className="p-1 hover:bg-rose-50 dark:hover:bg-rose-950 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                              title="Delete Attachment"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center p-3 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl text-slate-400 text-xs">
                      No PDF files attached yet. Click <strong>Upload PDF</strong> to attach submittal documents.
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Notes & Technical Verdict</label>
                  <textarea
                    rows={3}
                    value={editingRowDraft.notes || ''}
                    onChange={(e) => setEditingRowDraft({ ...editingRowDraft, notes: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  onClick={() => setIsEditSubmittalModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveRowEdit}
                  className="px-5 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Changes
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Standalone Attachment PDF Manager Modal */}
      <AnimatePresence>
        {isAttachmentModalOpen && activeAttachmentSubmittal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 w-full max-w-lg space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <Paperclip className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Submittal PDF Attachments
                    </h3>
                    <p className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 font-semibold">
                      {activeAttachmentSubmittal.submittalNo} • {activeAttachmentSubmittal.type}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setIsAttachmentModalOpen(false)}
                  className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Submittal Title Banner */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200/80 dark:border-slate-700/60">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200 line-clamp-2">
                  {activeAttachmentSubmittal.title}
                </p>
              </div>

              {attachmentUploadError && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs rounded-xl flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{attachmentUploadError}</span>
                </div>
              )}

              {/* PDF Drag & Drop Upload Zone */}
              {!isContractorEditor && (
                <div className="p-4 border-2 border-dashed border-indigo-200 dark:border-indigo-800/80 rounded-2xl bg-indigo-50/40 dark:bg-indigo-950/20 text-center space-y-2">
                  <div className="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Upload Submittal Documents
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Select one or more PDF (.pdf) files requested for this submittal
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs cursor-pointer shadow-xs transition">
                    <FileText className="w-3.5 h-3.5" />
                    Browse PDF Files
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      multiple
                      className="hidden"
                      onChange={(e) => handleDirectPdfUpload(e, activeAttachmentSubmittal)}
                    />
                  </label>
                </div>
              )}

              {/* List of Attached PDF Files */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>Attached PDF Files ({activeAttachmentSubmittal.attachments?.length || 0})</span>
                </h4>

                {activeAttachmentSubmittal.attachments && activeAttachmentSubmittal.attachments.length > 0 ? (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {activeAttachmentSubmittal.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700/80 text-xs hover:border-indigo-300 dark:hover:border-indigo-700 transition"
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <div className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-950/80 text-rose-600 dark:text-rose-400 shrink-0 font-bold text-[10px]">
                            PDF
                          </div>
                          <div className="truncate">
                            <p className="font-bold text-slate-800 dark:text-slate-200 truncate" title={att.name}>
                              {att.name}
                            </p>
                            {att.size && (
                              <p className="text-[10px] font-mono text-slate-400">
                                {att.size} {att.uploadedAt ? `• Uploaded ${att.uploadedAt}` : ''}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-2">
                          {att.url ? (
                            <a
                              href={att.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-950 rounded-xl text-indigo-600 dark:text-indigo-400 font-bold text-[11px] flex items-center gap-1"
                              title="Open PDF File"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>View</span>
                            </a>
                          ) : (
                            <span className="text-[10px] text-slate-400 italic px-2">Document Logged</span>
                          )}
                          {!isContractorEditor && (
                            <button
                              onClick={() => handleRemoveAttachment(activeAttachmentSubmittal, att.id)}
                              className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                              title="Remove PDF File"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200/60 dark:border-slate-800">
                    No PDF documents currently attached.
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end border-t border-slate-100 dark:border-slate-800">
                <button
                  onClick={() => setIsAttachmentModalOpen(false)}
                  className="px-5 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 rounded-xl"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SUBMITTAL & RFI PRINT & EXPORT MODAL */}
      <SubmittalPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        project={project}
        consultant={consultant}
        allSubmittals={activeViewTab === 'rfi_log' ? rfiSubmittalsList : technicalSubmittalsList}
        selectedSubmittalNos={activeViewTab === 'rfi_log' ? [] : selectedSubmittalNos}
        selectedRfiIds={activeViewTab === 'rfi_log' ? selectedRfiIds : []}
        initialScope={printModalInitialScope}
        targetOverrides={targetOverrides}
        watermark={pdfWatermark}
        onWatermarkChange={setPdfWatermark}
      />

    </div>
  );
}
