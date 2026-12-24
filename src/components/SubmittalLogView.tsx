import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Search,
  Plus,
  ArrowUp,
  ArrowDown,
  Edit3,
  Trash2,
  Copy,
  Save,
  Download,
  RotateCcw,
  X,
  Paperclip,
  MessageSquare,
  Printer,
  ChevronDown,
  ChevronRight,
  ChevronUp
} from 'lucide-react';
import RfiLogComponent from './RfiLogComponent';
import SubmittalPrintModal from './SubmittalPrintModal';
import {
  SubmittalEditModal,
  SubmittalAttachmentsModal,
  SubmittalConfirmModal,
  ConfirmDialogState
} from './SubmittalModals';
import { exportSubmittalsPdf } from '../lib/submittalPdfExport';
import { isRfiRecord, deduplicateSubmittals } from '../lib/submittalHelpers';
import {
  Project,
  SupervisionConsultantInfo,
  ConsultantSubmittalKpi,
  User
} from '../types';
import {
  DEFAULT_SUBMITTAL_KPIS,
  DEFAULT_SLA_TARGETS,
  checkSubmittalDelay
} from './ConsultantPerformanceKpiWidget';
import {
  autoEvaluateAllCriteria,
  getProjectConsultantEvaluation
} from '../data/consultantEvaluationMatrix';

export { isRfiRecord, deduplicateSubmittals };

interface SubmittalLogViewProps {
  project: Project;
  projects?: Project[];
  onSelectProject?: (proj: Project) => void;
  onProjectUpdate?: (updatedFields: Partial<Project>, actionDescription?: string) => void;
  isReadonly?: boolean;
  currentUserObj?: User | null;
}

type SortField =
  | 'submittedDate'
  | 'respondedDate'
  | 'submittalNo'
  | 'type'
  | 'actualDays'
  | 'status'
  | 'attachmentsCount';
type SortDirection = 'asc' | 'desc';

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
  onProjectUpdate,
  isReadonly = false,
  currentUserObj
}: SubmittalLogViewProps) {
  const isAuthorizedAuditAdmin =
    currentUserObj?.role === 'master_admin' ||
    currentUserObj?.role === 'admin' ||
    currentUserObj?.role === 'directorate_admin' ||
    currentUserObj?.role === 'cpm_admin';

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

  const isStrictAdmin =
    currentUserObj?.role === 'admin' ||
    currentUserObj?.role === 'master_admin' ||
    currentUserObj?.role === 'cpm_admin' ||
    currentUserObj?.username === 'proj_1781786415663';

  const consultant: SupervisionConsultantInfo = useMemo(() => {
    if (project.supervisionConsultant) {
      return {
        ...project.supervisionConsultant,
        firmName: project.supervisionConsultant.firmName || project.consultant || 'Supervision Consultant JV',
        submittalKpis:
          project.supervisionConsultant.submittalKpis !== undefined
            ? project.supervisionConsultant.submittalKpis
            : project.id === 'proj_default'
            ? DEFAULT_SUBMITTAL_KPIS
            : [],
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
  }, [project.supervisionConsultant, project.consultant, project.id, project.signDate, project.startDate]);

  const targetOverrides = useMemo(
    () => ({
      ...DEFAULT_SLA_TARGETS,
      ...(consultant.targetOverrides || {})
    }),
    [consultant.targetOverrides]
  );

  const submittalsList: ConsultantSubmittalKpi[] = useMemo(() => {
    let baseList: ConsultantSubmittalKpi[] = [];
    if (consultant.submittalKpis !== undefined) {
      baseList = [...consultant.submittalKpis];
    } else if (project?.id === 'proj_default') {
      baseList = [...DEFAULT_SUBMITTAL_KPIS];
    }

    if (project?.ipcTracker && project.ipcTracker.length > 0) {
      const ipcSubmittals: ConsultantSubmittalKpi[] = project.ipcTracker.map(ipc => {
        let actualDays: number | undefined = undefined;
        if (ipc.submissionDate && ipc.certificationDate) {
          const subTime = new Date(ipc.submissionDate).getTime();
          const certTime = new Date(ipc.certificationDate).getTime();
          if (!isNaN(subTime) && !isNaN(certTime) && certTime >= subTime) {
            actualDays = Math.max(0, Math.round((certTime - subTime) / (1000 * 60 * 60 * 24)));
          }
        }
        const target = targetOverrides['IPC Review'] || 7;
        const existing = baseList.find(
          s => !isRfiRecord(s) && (s.id === `ipc_kpi_${ipc.id}` || s.submittalNo === ipc.paymentNo)
        );

        return {
          id: `ipc_kpi_${ipc.id}`,
          submittalNo: ipc.paymentNo || 'IPC',
          type: 'IPC Review',
          title: `Interim Payment Certificate (${ipc.paymentNo || 'IPC'}) - Period: ${ipc.period || 'Monthly'}`,
          submittedDate: ipc.submissionDate || '',
          respondedDate: ipc.certificationDate || undefined,
          targetDays: target,
          actualDays,
          status: ipc.certificationDate ? 'Approved / Closed' : 'Under Review',
          priority: 'High',
          assignedEngineer:
            existing?.assignedEngineer ||
            consultant.residentEngineerName ||
            'Resident Engineer / Quantity Surveyor',
          notes:
            existing?.notes ||
            ipc.remarks ||
            `Financial IPC submitted by Contractor on ${ipc.submissionDate || 'N/A'}${
              ipc.certificationDate
                ? ` and certified on ${ipc.certificationDate} (${actualDays} days)`
                : ' (pending Engineer certification)'
            }.`,
          attachments: existing?.attachments,
          attachmentsCount: existing?.attachmentsCount
        };
      });

      const nonIpcItems = baseList.filter(
        s => isRfiRecord(s) || (s.type !== 'IPC Review' && !s.id.startsWith('ipc_kpi_'))
      );
      return deduplicateSubmittals([...nonIpcItems, ...ipcSubmittals]);
    }

    return deduplicateSubmittals(baseList);
  }, [
    consultant.submittalKpis,
    project?.id,
    project?.ipcTracker,
    consultant.residentEngineerName,
    targetOverrides
  ]);

  const [activeViewTab, setActiveViewTab] = useState<'submittals' | 'rfi_log'>('submittals');

  const technicalSubmittalsList = useMemo(
    () => submittalsList.filter(s => !isRfiRecord(s)),
    [submittalsList]
  );

  const rfiSubmittalsList = useMemo(
    () => submittalsList.filter(s => isRfiRecord(s)),
    [submittalsList]
  );

  const rfiCount = rfiSubmittalsList.length;
  const pendingRfiCount = useMemo(
    () =>
      rfiSubmittalsList.filter(
        s => s.status !== 'Approved / Closed' && s.status !== 'Closed' && s.status !== 'Approved'
      ).length,
    [rfiSubmittalsList]
  );

  // Filters & sorting
  const [submittalSearch, setSubmittalSearch] = useState('');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('ALL');
  const [sortField, setSortField] = useState<SortField>('submittedDate');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // Export menu popover
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [pdfWatermark, setPdfWatermark] = useState<'NONE' | 'DRAFT' | 'CONFIDENTIAL'>('NONE');

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [exportMenuOpen]);

  // Notices & confirmation dialog
  const [notice, setNotice] = useState<{ type: 'error' | 'info' | 'success'; message: string } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const showNotice = (message: string, type: 'error' | 'info' | 'success' = 'error') => {
    setNotice({ type, message });
  };

  useEffect(() => {
    if (!notice || notice.type !== 'success') return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Categories & statuses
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

  const submittalStatuses = useMemo<string[]>(() => {
    return (
      consultant.submittalStatuses || [
        'Approved',
        'Closed',
        'Approved with Comment',
        'Under Review',
        'Rejected',
        'Resubmit',
        'Overdue'
      ]
    );
  }, [consultant.submittalStatuses]);

  // Selection, print modal, edit modal, attachments modal, expansion
  const [selectedSubmittalNos, setSelectedSubmittalNos] = useState<string[]>([]);
  const [selectedRfiIds, setSelectedRfiIds] = useState<string[]>([]);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printModalInitialScope, setPrintModalInitialScope] = useState<
    'all' | 'selected' | 'technical' | 'rfi'
  >('technical');

  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [modalDraft, setModalDraft] = useState<Partial<ConsultantSubmittalKpi> | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [activeAttachmentSubmittal, setActiveAttachmentSubmittal] =
    useState<ConsultantSubmittalKpi | null>(null);
  const [attachmentUploadError, setAttachmentUploadError] = useState<string | null>(null);

  const [expandedRowIds, setExpandedRowIds] = useState<string[]>([]);
  const [editingCommentSubmittalId, setEditingCommentSubmittalId] = useState<string | null>(null);
  const [editingCommentDraft, setEditingCommentDraft] = useState<string>('');

  // Metrics summary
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
      if (delayInfo.isDelayed) delayedCount++;
      if (delayInfo.isResolved) closedCount++;
      else pendingCount++;

      if (delayInfo.elapsedDays !== undefined && !isNaN(delayInfo.elapsedDays)) {
        totalDays += delayInfo.elapsedDays;
        daysCount++;
      }
    });

    const avgDays = daysCount > 0 ? (totalDays / daysCount).toFixed(1) : '0.0';
    const onTimeCount = Math.max(0, total - delayedCount);
    const complianceRate = total > 0 ? Math.round((onTimeCount / total) * 100) : 100;

    return { total, closedCount, pendingCount, delayedCount, onTimeCount, complianceRate, avgDays };
  }, [technicalSubmittalsList, targetOverrides]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    technicalSubmittalsList.forEach(item => {
      const key = item.type || 'Other';
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }, [technicalSubmittalsList]);

  // Central commit with evaluation & bidirectional IPC sync
  const commitSubmittals = (updatedList: ConsultantSubmittalKpi[], actionDesc: string) => {
    if (!onProjectUpdate) return;
    const deduplicatedList = deduplicateSubmittals(updatedList);
    const tempConsultant: SupervisionConsultantInfo = {
      ...consultant,
      submittalKpis: deduplicatedList
    };

    const autoEvaluations = autoEvaluateAllCriteria(project, tempConsultant, deduplicatedList);
    const evalSummary = getProjectConsultantEvaluation(project, tempConsultant);
    const dimensionScores = {
      A: {
        earnedScore: evalSummary.dimensionBreakdown.A.earned,
        maxScore: evalSummary.dimensionBreakdown.A.maxWeight,
        scorePct: evalSummary.dimensionBreakdown.A.percentage
      },
      B: {
        earnedScore: evalSummary.dimensionBreakdown.B.earned,
        maxScore: evalSummary.dimensionBreakdown.B.maxWeight,
        scorePct: evalSummary.dimensionBreakdown.B.percentage
      },
      C: {
        earnedScore: evalSummary.dimensionBreakdown.C.earned,
        maxScore: evalSummary.dimensionBreakdown.C.maxWeight,
        scorePct: evalSummary.dimensionBreakdown.C.percentage
      },
      D: {
        earnedScore: evalSummary.dimensionBreakdown.D.earned,
        maxScore: evalSummary.dimensionBreakdown.D.maxWeight,
        scorePct: evalSummary.dimensionBreakdown.D.percentage
      },
      E: {
        earnedScore: evalSummary.dimensionBreakdown.E.earned,
        maxScore: evalSummary.dimensionBreakdown.E.maxWeight,
        scorePct: evalSummary.dimensionBreakdown.E.percentage
      }
    };

    const performanceRatingLabel: 'Outstanding' | 'Satisfactory' | 'Needs Improvement' | 'Critical' =
      evalSummary.overallScore >= 90
        ? 'Outstanding'
        : evalSummary.overallScore >= 75
        ? 'Satisfactory'
        : evalSummary.overallScore >= 60
        ? 'Needs Improvement'
        : 'Critical';

    const updatedConsultant: SupervisionConsultantInfo = {
      ...tempConsultant,
      submittalKpis: deduplicatedList,
      detailedEvaluations: autoEvaluations,
      dimensionScores,
      overallEvaluationScore: evalSummary.overallScore,
      officialEvaluationGrade: evalSummary.officialGrade as SupervisionConsultantInfo['officialEvaluationGrade'],
      performanceRating: performanceRatingLabel
    };

    let updatedIpcTracker = project.ipcTracker;
    if (project.ipcTracker && project.ipcTracker.length > 0) {
      let trackerChanged = false;
      const newTracker = project.ipcTracker.map(ipc => {
        const matchingSub = deduplicatedList.find(
          s => !isRfiRecord(s) && (s.id === `ipc_kpi_${ipc.id}` || s.submittalNo === ipc.paymentNo)
        );
        if (matchingSub) {
          const newSubDate = matchingSub.submittedDate || '';
          const newCertDate = matchingSub.respondedDate || '';
          if (
            (ipc.submissionDate || '') !== newSubDate ||
            (ipc.certificationDate || '') !== newCertDate
          ) {
            trackerChanged = true;
            return { ...ipc, submissionDate: newSubDate, certificationDate: newCertDate };
          }
        }
        return ipc;
      });

      const addedIpcSubs = deduplicatedList.filter(
        s =>
          !isRfiRecord(s) &&
          (s.type === 'IPC Review' || s.id.startsWith('ipc_kpi_')) &&
          !project.ipcTracker!.some(
            ipc => `ipc_kpi_${ipc.id}` === s.id || ipc.paymentNo === s.submittalNo
          )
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

    const updatePayload: Partial<Project> = { supervisionConsultant: updatedConsultant };
    if (updatedIpcTracker !== project.ipcTracker) {
      updatePayload.ipcTracker = updatedIpcTracker;
    }

    onProjectUpdate(
      updatePayload,
      `Submittal Log: ${actionDesc} (Pillar I SLA: ${evalSummary.slaTurnaroundScore.toFixed(1)}% | 5-Dim: ${evalSummary.fiveDimScore.toFixed(1)}% | Grade: ${evalSummary.officialGrade})`
    );
  };

  // Handlers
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

  const handleOpenAddSubmittalModal = () => {
    const defaultCategory = submittalCategories[0] || 'Material Approval';
    setModalDraft({
      submittalNo: getNextUniqueSubmittalNo(submittalsList),
      type: defaultCategory as ConsultantSubmittalKpi['type'],
      title: '',
      submittedDate: new Date().toISOString().split('T')[0],
      respondedDate: '',
      targetDays: targetOverrides[defaultCategory] || 7,
      actualDays: undefined,
      status: 'Under Review',
      priority: 'Medium',
      assignedEngineer: consultant.residentEngineerName || 'Resident Engineer',
      notes: '',
      attachments: [],
      attachmentsCount: 0
    });
    setModalError(null);
    setModalMode('add');
  };

  const handleStartRowEdit = (item: ConsultantSubmittalKpi) => {
    setModalDraft({ ...item });
    setModalError(null);
    setModalMode('edit');
  };

  const handleCloseModal = () => {
    setModalMode(null);
    setModalDraft(null);
    setModalError(null);
  };

  const handleSaveModal = () => {
    if (!modalDraft || !modalMode) return;

    const trimmedNo = (modalDraft.submittalNo || '').trim();
    const trimmedTitle = (modalDraft.title || '').trim();

    if (!trimmedNo) {
      setModalError('Reference # is required.');
      return;
    }
    if (!trimmedTitle) {
      setModalError('Subject / Description is required.');
      return;
    }
    if (/^rfi[-_\s#0-9]/i.test(trimmedNo) || /^rfi$/i.test(trimmedNo)) {
      setModalError('RFI reference numbers must be logged on the RFI Correspondence Log tab.');
      return;
    }

    const normNo = trimmedNo.toUpperCase();
    const isDuplicateNo = technicalSubmittalsList.some(
      s =>
        (modalMode === 'add' || s.id !== modalDraft.id) &&
        String(s.submittalNo || '').trim().toUpperCase() === normNo
    );
    if (isDuplicateNo) {
      setModalError(`Reference "${trimmedNo}" already exists.`);
      return;
    }

    // Recalculate actualDays cleanly and clear if respondedDate is removed
    let actualDays: number | undefined = undefined;
    if (modalDraft.respondedDate && modalDraft.submittedDate) {
      const subTime = new Date(modalDraft.submittedDate).getTime();
      const resTime = new Date(modalDraft.respondedDate).getTime();
      if (!isNaN(subTime) && !isNaN(resTime) && resTime >= subTime) {
        actualDays = Math.max(0, Math.round((resTime - subTime) / (1000 * 60 * 60 * 24)));
      }
    }

    const submittalType =
      modalDraft.type && String(modalDraft.type).trim().toLowerCase() !== 'rfi'
        ? modalDraft.type
        : submittalCategories[0] || 'Material Approval';
    const target = Math.max(1, Number(modalDraft.targetDays) || targetOverrides[submittalType] || 7);
    const attachments = modalDraft.attachments || [];
    const derivedCount =
      attachments.length > 0 ? attachments.length : modalDraft.attachmentsCount || 0;

    if (modalMode === 'add') {
      const newRecord: ConsultantSubmittalKpi = {
        id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        submittalNo: trimmedNo,
        type: submittalType as ConsultantSubmittalKpi['type'],
        title: trimmedTitle,
        submittedDate: modalDraft.submittedDate || new Date().toISOString().split('T')[0],
        respondedDate: modalDraft.respondedDate || undefined,
        targetDays: target,
        actualDays,
        status: (modalDraft.status as ConsultantSubmittalKpi['status']) || 'Under Review',
        priority: (modalDraft.priority as ConsultantSubmittalKpi['priority']) || 'Medium',
        assignedEngineer: modalDraft.assignedEngineer || consultant.residentEngineerName || '',
        notes: modalDraft.notes || '',
        attachments,
        attachmentsCount: derivedCount
      };
      commitSubmittals([newRecord, ...submittalsList], `Added technical submittal ${newRecord.submittalNo}`);
      showNotice(`Created submittal ${newRecord.submittalNo}.`, 'success');
    } else {
      const finalDraft: ConsultantSubmittalKpi = {
        ...(modalDraft as ConsultantSubmittalKpi),
        submittalNo: trimmedNo,
        title: trimmedTitle,
        type: submittalType as ConsultantSubmittalKpi['type'],
        respondedDate: modalDraft.respondedDate || undefined,
        targetDays: target,
        actualDays,
        attachments,
        attachmentsCount: derivedCount
      };
      const updatedList = submittalsList.map(item =>
        item.id === finalDraft.id ? finalDraft : item
      );
      commitSubmittals(updatedList, `Updated submittal ${finalDraft.submittalNo}`);
      showNotice(`Saved changes to ${finalDraft.submittalNo}.`, 'success');
    }

    handleCloseModal();
  };

  const handleAddCategory = (name: string): string | null => {
    const trimmed = name.trim();
    if (!trimmed) return 'Enter a category name.';
    const lower = trimmed.toLowerCase();
    if (lower === 'rfi' || lower === 'request for information') {
      return 'RFIs are managed on the RFI Log tab.';
    }
    if (submittalCategories.some(c => c.toLowerCase() === lower)) {
      return 'Category already exists.';
    }
    onProjectUpdate?.(
      {
        supervisionConsultant: {
          ...consultant,
          submittalCategories: [...submittalCategories, trimmed]
        }
      },
      `Added custom category: "${trimmed}"`
    );
    return null;
  };

  const handleRemoveCategory = (cat: string): string | null => {
    if (submittalCategories.length <= 1) return 'At least one category is required.';
    const updated = submittalCategories.filter(c => c !== cat);
    if (modalDraft && modalDraft.type === cat) {
      setModalDraft({ ...modalDraft, type: updated[0] as ConsultantSubmittalKpi['type'] });
    }
    onProjectUpdate?.(
      { supervisionConsultant: { ...consultant, submittalCategories: updated } },
      `Deleted category: "${cat}"`
    );
    return null;
  };

  const handleAddStatus = (name: string): string | null => {
    const trimmed = name.trim();
    if (!trimmed) return 'Enter a status name.';
    if (submittalStatuses.some(s => s.toLowerCase() === trimmed.toLowerCase())) {
      return 'Status already exists.';
    }
    onProjectUpdate?.(
      {
        supervisionConsultant: {
          ...consultant,
          submittalStatuses: [...submittalStatuses, trimmed]
        }
      },
      `Added custom status: "${trimmed}"`
    );
    return null;
  };

  const handleRemoveStatus = (st: string): string | null => {
    if (submittalStatuses.length <= 1) return 'At least one status is required.';
    const updated = submittalStatuses.filter(s => s !== st);
    if (modalDraft && modalDraft.status === st) {
      setModalDraft({ ...modalDraft, status: updated[0] as ConsultantSubmittalKpi['status'] });
    }
    onProjectUpdate?.(
      { supervisionConsultant: { ...consultant, submittalStatuses: updated } },
      `Deleted status: "${st}"`
    );
    return null;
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
            status: newStatus as ConsultantSubmittalKpi['status'],
            respondedDate: nextRespondedDate,
            actualDays: nextActualDays
          }
        : s
    );
    commitSubmittals(updatedList, `Updated status for ${item.submittalNo} to "${newStatus}"`);
  };

  const toggleRowExpanded = (id: string) => {
    setExpandedRowIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const handleStartEditingComment = (submittal: ConsultantSubmittalKpi) => {
    setEditingCommentSubmittalId(submittal.id);
    setEditingCommentDraft(submittal.consultantResponse || submittal.notes || '');
  };

  const handleSaveInlineReviewerComment = (submittalId: string) => {
    const updatedList = submittalsList.map(s =>
      s.id === submittalId
        ? {
            ...s,
            consultantResponse: editingCommentDraft,
            notes: editingCommentDraft,
            consultantResponder:
              s.consultantResponder ||
              currentUserObj?.fullName ||
              currentUserObj?.username ||
              consultant.residentEngineerName ||
              'Supervision Consultant'
          }
        : s
    );
    commitSubmittals(updatedList, `Updated reviewer comments for ${submittalId}`);
    setEditingCommentSubmittalId(null);
    setEditingCommentDraft('');
    showNotice('Reviewer comments saved.', 'success');
  };

  const handleOpenAttachmentModal = (submittal: ConsultantSubmittalKpi) => {
    setActiveAttachmentSubmittal(submittal);
    setAttachmentUploadError(null);
  };

  const handleDirectPdfUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    targetSubmittal: Partial<ConsultantSubmittalKpi>
  ) => {
    if (!e.target.files || e.target.files.length === 0) return;

    const pdfFiles: File[] = [];
    let invalidCount = 0;
    Array.from(e.target.files).forEach(file => {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        pdfFiles.push(file);
      } else {
        invalidCount++;
      }
    });

    if (invalidCount > 0) {
      setAttachmentUploadError(`${invalidCount} file(s) skipped. Only PDF files are allowed.`);
    } else {
      setAttachmentUploadError(null);
    }

    if (pdfFiles.length === 0) {
      e.target.value = '';
      return;
    }

    const newAttachments = pdfFiles.map(file => {
      const sizeMb = file.size / (1024 * 1024);
      const formattedSize =
        sizeMb >= 0.1 ? `${sizeMb.toFixed(1)} MB` : `${Math.round(file.size / 1024)} KB`;
      return {
        id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        name: file.name,
        size: formattedSize,
        url: URL.createObjectURL(file),
        uploadedAt: new Date().toISOString().split('T')[0]
      };
    });

    const updatedAtts = [...(targetSubmittal.attachments || []), ...newAttachments];

    if (modalMode === 'add' && modalDraft) {
      setModalDraft({ ...modalDraft, attachments: updatedAtts, attachmentsCount: updatedAtts.length });
      e.target.value = '';
      return;
    }

    if (!targetSubmittal.id) {
      e.target.value = '';
      return;
    }

    const updatedSubmittal: ConsultantSubmittalKpi = {
      ...(targetSubmittal as ConsultantSubmittalKpi),
      attachments: updatedAtts,
      attachmentsCount: updatedAtts.length
    };
    const updatedList = submittalsList.map(s =>
      s.id === updatedSubmittal.id ? updatedSubmittal : s
    );
    commitSubmittals(
      updatedList,
      `Uploaded ${pdfFiles.length} PDF attachment(s) to submittal ${targetSubmittal.submittalNo}`
    );

    if (activeAttachmentSubmittal && activeAttachmentSubmittal.id === targetSubmittal.id) {
      setActiveAttachmentSubmittal(updatedSubmittal);
    }
    if (modalDraft && modalDraft.id === targetSubmittal.id) {
      setModalDraft(updatedSubmittal);
    }

    e.target.value = '';
  };

  const handleRemoveAttachment = (
    targetSubmittal: Partial<ConsultantSubmittalKpi>,
    attachmentId: string
  ) => {
    const updatedAtts = (targetSubmittal.attachments || []).filter(a => a.id !== attachmentId);

    if (modalMode === 'add' && modalDraft) {
      setModalDraft({ ...modalDraft, attachments: updatedAtts, attachmentsCount: updatedAtts.length });
      return;
    }

    if (!targetSubmittal.id) return;

    const updatedSubmittal: ConsultantSubmittalKpi = {
      ...(targetSubmittal as ConsultantSubmittalKpi),
      attachments: updatedAtts,
      attachmentsCount: updatedAtts.length
    };
    const updatedList = submittalsList.map(s =>
      s.id === updatedSubmittal.id ? updatedSubmittal : s
    );
    commitSubmittals(
      updatedList,
      `Removed attachment from submittal ${targetSubmittal.submittalNo}`
    );

    if (activeAttachmentSubmittal && activeAttachmentSubmittal.id === targetSubmittal.id) {
      setActiveAttachmentSubmittal(updatedSubmittal);
    }
    if (modalDraft && modalDraft.id === targetSubmittal.id) {
      setModalDraft(updatedSubmittal);
    }
  };

  const handleDeleteRow = (id: string) => {
    const deletedItem = submittalsList.find(s => s.id === id);
    if (!deletedItem) return;

    const isApproved =
      deletedItem.status === 'Approved' ||
      deletedItem.status === 'Approved / Closed' ||
      deletedItem.status === 'Approved with Comment' ||
      deletedItem.status === 'Approved with Comments' ||
      deletedItem.status.toLowerCase().includes('approved');

    if (isApproved && !isStrictAdmin) {
      showNotice('Only Administrators can delete an approved submittal record.', 'error');
      return;
    }

    setConfirmDialog({
      title: 'Delete Submittal Record',
      message: `Remove technical submittal "${deletedItem.submittalNo || id}" from the project register?`,
      confirmLabel: 'Delete Submittal',
      onConfirm: () => {
        const updatedList = submittalsList.filter(item => item.id !== id);
        setSelectedSubmittalNos(prev => prev.filter(no => no !== deletedItem.submittalNo));
        setExpandedRowIds(prev => prev.filter(rowId => rowId !== id));
        commitSubmittals(updatedList, `Deleted submittal ${deletedItem.submittalNo || id}`);
        setConfirmDialog(null);
        showNotice(`Deleted submittal ${deletedItem.submittalNo || id}.`, 'success');
      }
    });
  };

  const handleDuplicateRow = (item: ConsultantSubmittalKpi) => {
    const usedNos = new Set(
      submittalsList.map(s => String(s.submittalNo || '').trim().toUpperCase())
    );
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

    commitSubmittals([newRecord, ...submittalsList], `Duplicated submittal to create ${newRecord.submittalNo}`);
    showNotice(`Duplicated as ${newRecord.submittalNo}.`, 'success');
  };

  // Filtering & sorting
  const filteredSubmittals = useMemo(() => {
    const q = submittalSearch.trim().toLowerCase();
    return technicalSubmittalsList.filter(item => {
      const matchesSearch =
        q === '' ||
        item.submittalNo.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        (item.assignedEngineer && item.assignedEngineer.toLowerCase().includes(q)) ||
        (item.notes && item.notes.toLowerCase().includes(q));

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
        matchesStatus =
          item.status === selectedStatusFilter ||
          (selectedStatusFilter === 'Approved' &&
            (item.status === 'Approved' || item.status === 'Approved / Closed')) ||
          (selectedStatusFilter === 'Approved with Comment' &&
            (item.status === 'Approved with Comment' || item.status === 'Approved with Comments')) ||
          (selectedStatusFilter === 'Rejected' &&
            (item.status === 'Rejected' || item.status === 'Rejected / Resubmit')) ||
          (selectedStatusFilter === 'Resubmit' &&
            (item.status === 'Resubmit' || item.status === 'Rejected / Resubmit'));
      }

      return matchesSearch && matchesType && matchesStatus;
    });
  }, [technicalSubmittalsList, submittalSearch, selectedTypeFilter, selectedStatusFilter, targetOverrides]);

  const sortedSubmittals = useMemo(() => {
    return [...filteredSubmittals].sort((a, b) => {
      let comparison = 0;

      if (sortField === 'submittedDate') {
        comparison =
          (a.submittedDate ? new Date(a.submittedDate).getTime() : 0) -
          (b.submittedDate ? new Date(b.submittedDate).getTime() : 0);
      } else if (sortField === 'respondedDate') {
        comparison =
          (a.respondedDate ? new Date(a.respondedDate).getTime() : 0) -
          (b.respondedDate ? new Date(b.respondedDate).getTime() : 0);
      } else if (sortField === 'submittalNo') {
        comparison = a.submittalNo.localeCompare(b.submittalNo, undefined, {
          numeric: true,
          sensitivity: 'base'
        });
      } else if (sortField === 'type') {
        comparison = a.type.localeCompare(b.type);
      } else if (sortField === 'actualDays') {
        const delayA = checkSubmittalDelay(a, a.targetDays || targetOverrides[a.type] || 7);
        const delayB = checkSubmittalDelay(b, b.targetDays || targetOverrides[b.type] || 7);
        comparison = (delayA.elapsedDays ?? 0) - (delayB.elapsedDays ?? 0);
      } else if (sortField === 'status') {
        comparison = a.status.localeCompare(b.status);
      } else if (sortField === 'attachmentsCount') {
        const countA = a.attachmentsCount ?? a.attachments?.length ?? 0;
        const countB = b.attachmentsCount ?? b.attachments?.length ?? 0;
        comparison = countA - countB;
      }

      if (comparison === 0) {
        const timeA = a.submittedDate ? new Date(a.submittedDate).getTime() : 0;
        const timeB = b.submittedDate ? new Date(b.submittedDate).getTime() : 0;
        if (timeA !== timeB) return timeB - timeA;
        return b.submittalNo.localeCompare(a.submittalNo, undefined, {
          numeric: true,
          sensitivity: 'base'
        });
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [filteredSubmittals, sortField, sortDirection, targetOverrides]);

  const handleToggleHeaderSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(
        field === 'submittedDate' ||
          field === 'respondedDate' ||
          field === 'actualDays' ||
          field === 'attachmentsCount'
          ? 'desc'
          : 'asc'
      );
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Submittal No',
      'Type',
      'Title / Subject',
      'Attachments Count',
      'Submitted Date',
      'Responded Date',
      'Target Days',
      'Actual Days',
      'Status',
      'Priority',
      'Assigned Engineer',
      'Notes'
    ];
    const escapeCell = (val: string | number | undefined) =>
      `"${String(val ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;

    const rows = sortedSubmittals.map(s => [
      escapeCell(s.submittalNo),
      escapeCell(s.type),
      escapeCell(s.title),
      s.attachmentsCount ?? s.attachments?.length ?? 0,
      escapeCell(s.submittedDate),
      escapeCell(s.respondedDate || ''),
      s.targetDays,
      s.actualDays !== undefined ? s.actualDays : '',
      escapeCell(s.status),
      escapeCell(s.priority),
      escapeCell(s.assignedEngineer || ''),
      escapeCell(s.notes || '')
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Submittal_Log_${project.id || 'export'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setExportMenuOpen(false);
  };

  const handleExportPdf = (forcedScope?: 'selected' | 'all') => {
    if (!isAuthorizedAuditAdmin) return;
    setExportMenuOpen(false);

    const isRfiTab = activeViewTab === 'rfi_log';
    const hasTabSelection = isRfiTab ? selectedRfiIds.length > 0 : selectedSubmittalNos.length > 0;
    const isSelectionExport =
      forcedScope === 'selected' || (hasTabSelection && forcedScope !== 'all');

    const records = isRfiTab
      ? isSelectionExport
        ? rfiSubmittalsList.filter(
            s => (s.id && selectedRfiIds.includes(s.id)) || selectedRfiIds.includes(s.submittalNo)
          )
        : rfiSubmittalsList
      : isSelectionExport
      ? technicalSubmittalsList.filter(
          s =>
            selectedSubmittalNos.includes(s.submittalNo) ||
            (s.id && selectedSubmittalNos.includes(s.id))
        )
      : technicalSubmittalsList;

    if (records.length === 0) {
      showNotice('No records available to export for the current selection.', 'info');
      return;
    }

    exportSubmittalsPdf({
      project,
      consultant,
      records,
      isRfiTab,
      isSelectionExport,
      watermark: pdfWatermark
    });
  };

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
    sortedSubmittals.length > 0 && sortedSubmittals.every(item => expandedRowIds.includes(item.id));

  const handleToggleExpandAll = () => {
    setExpandedRowIds(allVisibleExpanded ? [] : sortedSubmittals.map(item => item.id));
  };

  const columnCount = isContractorEditor ? 7 : 8;

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
    );
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto px-3 sm:px-4 py-4">
      {/* Inline Notice Banner */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
              notice.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                : notice.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{notice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Unified Header + Segmented Workspace Switcher */}
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
              Submittal &amp; RFI Log
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {project.name || 'Current Project'}
              </span>
              <span aria-hidden="true"> · </span>
              <span>{consultant.firmName}</span>
            </p>
          </div>

          {activeViewTab === 'submittals' && (
            <div className="flex items-center gap-2 shrink-0">
              {/* Single Unified Export Menu */}
              <div className="relative" ref={exportMenuRef}>
                <button
                  type="button"
                  onClick={() => setExportMenuOpen(prev => !prev)}
                  aria-expanded={exportMenuOpen}
                  className="px-3.5 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Export</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                <AnimatePresence>
                  {exportMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.12 }}
                      className="absolute right-0 mt-1.5 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg py-1.5 z-30 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          handleOpenPrintModal();
                        }}
                        className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span className="font-medium">Print / Custom PDF</span>
                      </button>

                      {isAuthorizedAuditAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            handleExportPdf(selectedSubmittalNos.length > 0 ? 'selected' : 'all')
                          }
                          className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          <span className="font-medium">
                            {selectedSubmittalNos.length > 0
                              ? `Quick PDF (${selectedSubmittalNos.length} selected)`
                              : 'Quick PDF Register'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="font-medium">Export CSV ({sortedSubmittals.length})</span>
                      </button>

                      {isAuthorizedAuditAdmin && (
                        <div className="mt-1 pt-2 px-3.5 pb-1 border-t border-slate-100 dark:border-slate-800">
                          <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1">
                            PDF Watermark
                          </label>
                          <select
                            value={pdfWatermark}
                            onChange={e =>
                              setPdfWatermark(e.target.value as 'NONE' | 'DRAFT' | 'CONFIDENTIAL')
                            }
                            aria-label="PDF Watermark"
                            className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                          >
                            <option value="NONE">None</option>
                            <option value="DRAFT">DRAFT</option>
                            <option value="CONFIDENTIAL">CONFIDENTIAL</option>
                          </select>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {!isReadonly && !isContractorEditor && (
                <button
                  type="button"
                  onClick={handleOpenAddSubmittalModal}
                  className="px-4 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Submittal</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Segmented Workspace Switcher */}
        <div className="inline-flex self-start items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveViewTab('submittals')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeViewTab === 'submittals'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Technical Submittals</span>
            <span className="font-mono tabular-nums text-[11px] opacity-70">
              {technicalSubmittalsList.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveViewTab('rfi_log')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeViewTab === 'rfi_log'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>RFI Log</span>
            <span className="font-mono tabular-nums text-[11px] opacity-70">
              {rfiCount}
              {pendingRfiCount > 0 ? ` · ${pendingRfiCount} open` : ''}
            </span>
          </button>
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
          onOpenPrintModal={ids => {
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
          {/* Compact Clickable 4-Metric Hairline Strip */}
          {!isContractorEditor && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setSelectedStatusFilter('ALL')}
                className={`text-left px-4 py-2 transition cursor-pointer flex items-center justify-between gap-2 ${
                  selectedStatusFilter === 'ALL'
                    ? 'bg-indigo-50/50 dark:bg-indigo-950/25'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    All submittals
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums truncate">
                    {metricsSummary.closedCount} resolved
                  </div>
                </div>
                <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white shrink-0">
                  {metricsSummary.total}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setSelectedStatusFilter(prev => (prev === 'PENDING' ? 'ALL' : 'PENDING'))
                }
                className={`text-left px-4 py-2 transition cursor-pointer flex items-center justify-between gap-2 ${
                  selectedStatusFilter === 'PENDING'
                    ? 'bg-amber-50/70 dark:bg-amber-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Awaiting review
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                    {selectedStatusFilter === 'PENDING' ? 'Filter active' : 'Click to filter'}
                  </div>
                </div>
                <span className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                  {metricsSummary.pendingCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setSelectedStatusFilter(prev => (prev === 'OVERDUE' ? 'ALL' : 'OVERDUE'))
                }
                className={`text-left px-4 py-2 transition cursor-pointer flex items-center justify-between gap-2 ${
                  selectedStatusFilter === 'OVERDUE'
                    ? 'bg-rose-50/70 dark:bg-rose-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Overdue SLA
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                    {selectedStatusFilter === 'OVERDUE' ? 'Filter active' : 'Past target days'}
                  </div>
                </div>
                <span
                  className={`text-lg font-bold font-mono tabular-nums shrink-0 ${
                    metricsSummary.delayedCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {metricsSummary.delayedCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setSelectedStatusFilter(prev => (prev === 'ON_TIME' ? 'ALL' : 'ON_TIME'))
                }
                className={`text-left px-4 py-2 transition cursor-pointer flex items-center justify-between gap-2 ${
                  selectedStatusFilter === 'ON_TIME'
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    SLA compliance
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums truncate">
                    {metricsSummary.avgDays}d avg · {metricsSummary.onTimeCount} on time
                  </div>
                </div>
                <span className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                  {metricsSummary.complianceRate}%
                </span>
              </button>
            </div>
          )}

          {/* Main Table Container */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
            {/* Single-Row Consolidated Toolbar */}
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={submittalSearch}
                  onChange={e => setSubmittalSearch(e.target.value)}
                  placeholder="Search #, subject, engineer, or comments..."
                  className="w-full pl-9 pr-8 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {submittalSearch && (
                  <button
                    type="button"
                    onClick={() => setSubmittalSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  value={selectedTypeFilter}
                  onChange={e => setSelectedTypeFilter(e.target.value)}
                  aria-label="Filter by category"
                  className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-medium cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All categories ({technicalSubmittalsList.length})</option>
                  {submittalCategories.map(cat => (
                    <option key={cat} value={cat}>
                      {cat} ({categoryCounts[cat] || 0})
                    </option>
                  ))}
                </select>

                <select
                  value={selectedStatusFilter}
                  onChange={e => setSelectedStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-medium cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All statuses</option>
                  <optgroup label="SLA States">
                    <option value="PENDING">Awaiting Review</option>
                    <option value="OVERDUE">Overdue SLA</option>
                    <option value="PENDING_OVERDUE">Pending &amp; Overdue</option>
                    <option value="ON_TIME">Within SLA Target</option>
                  </optgroup>
                  <optgroup label="Workflow Statuses">
                    {submittalStatuses.map(st => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </optgroup>
                </select>

                <select
                  value={`${sortField}-${sortDirection}`}
                  onChange={e => {
                    const [f, d] = e.target.value.split('-') as [SortField, SortDirection];
                    setSortField(f);
                    setSortDirection(d);
                  }}
                  aria-label="Sort submittals"
                  className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="submittedDate-desc">Newest first</option>
                  <option value="submittedDate-asc">Oldest first</option>
                  <option value="respondedDate-desc">Recently responded</option>
                  <option value="submittalNo-asc">Ref # (A–Z)</option>
                  <option value="submittalNo-desc">Ref # (Z–A)</option>
                  <option value="actualDays-desc">Longest turnaround</option>
                  <option value="actualDays-asc">Shortest turnaround</option>
                  <option value="attachmentsCount-desc">Most PDFs</option>
                  <option value="status-asc">Status (A–Z)</option>
                </select>

                {sortedSubmittals.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleExpandAll}
                    title={allVisibleExpanded ? 'Collapse all details' : 'Expand all details'}
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-medium transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    {allVisibleExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>{allVisibleExpanded ? 'Collapse' : 'Expand'}</span>
                  </button>
                )}

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="px-2.5 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl text-xs font-semibold transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            {/* Bulk Selection Bar */}
            {selectedSubmittalNos.length > 0 && (
              <div className="bg-slate-900 dark:bg-slate-800 text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-700">
                <div className="text-xs font-medium flex items-center gap-2">
                  <span className="font-mono tabular-nums font-bold px-2 py-0.5 rounded-md bg-indigo-600 text-white">
                    {selectedSubmittalNos.length}
                  </span>
                  <span>selected</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenPrintModal('selected')}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSubmittalNos([])}
                    className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-medium transition cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            {/* Main Register Table */}
            <div className="w-full overflow-x-auto">
              <table className="w-full table-fixed min-w-[820px] text-left border-collapse text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-semibold select-none">
                  <tr>
                    <th className="py-2.5 px-2 w-10 text-center">
                      <input
                        type="checkbox"
                        aria-label="Select all visible submittals"
                        checked={
                          sortedSubmittals.length > 0 &&
                          selectedSubmittalNos.length === sortedSubmittals.length
                        }
                        onChange={e =>
                          setSelectedSubmittalNos(
                            e.target.checked ? sortedSubmittals.map(s => s.submittalNo) : []
                          )
                        }
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                      />
                    </th>
                    <th
                      onClick={() => handleToggleHeaderSort('submittalNo')}
                      className="py-2.5 px-2.5 w-[16%] cursor-pointer hover:text-slate-900 dark:hover:text-white transition"
                    >
                      <div className="flex items-center gap-1">
                        <span>Submittal</span>
                        {renderSortIcon('submittalNo')}
                      </div>
                    </th>
                    <th className="py-2.5 px-2.5 w-[27%]">Subject &amp; Reviewer</th>
                    <th
                      onClick={() => handleToggleHeaderSort('submittedDate')}
                      className="py-2.5 px-2.5 w-[14%] cursor-pointer hover:text-slate-900 dark:hover:text-white transition"
                    >
                      <div className="flex items-center gap-1">
                        <span>Dates</span>
                        {renderSortIcon('submittedDate')}
                      </div>
                    </th>
                    {!isContractorEditor && (
                      <th
                        onClick={() => handleToggleHeaderSort('actualDays')}
                        className="py-2.5 px-2.5 w-[11%] cursor-pointer hover:text-slate-900 dark:hover:text-white transition"
                      >
                        <div className="flex items-center gap-1">
                          <span>Turnaround</span>
                          {renderSortIcon('actualDays')}
                        </div>
                      </th>
                    )}
                    <th
                      onClick={() => handleToggleHeaderSort('status')}
                      className="py-2.5 px-2.5 w-[15%] cursor-pointer hover:text-slate-900 dark:hover:text-white transition"
                    >
                      <div className="flex items-center gap-1">
                        <span>Status</span>
                        {renderSortIcon('status')}
                      </div>
                    </th>
                    <th
                      onClick={() => handleToggleHeaderSort('attachmentsCount')}
                      className="py-2.5 px-2 w-[8%] text-center cursor-pointer hover:text-slate-900 dark:hover:text-white transition"
                    >
                      PDF
                    </th>
                    <th className="py-2.5 px-3 w-[9%] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sortedSubmittals.length === 0 ? (
                    <tr>
                      <td colSpan={columnCount} className="py-12 px-4 text-center space-y-3">
                        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                          {technicalSubmittalsList.length === 0
                            ? 'No technical submittals logged yet.'
                            : 'No submittals match your active filters.'}
                        </p>
                        <div className="flex items-center justify-center gap-2">
                          {hasActiveFilters && (
                            <button
                              type="button"
                              onClick={handleResetFilters}
                              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              Clear filters
                            </button>
                          )}
                          {!isReadonly && !isContractorEditor && (
                            <button
                              type="button"
                              onClick={handleOpenAddSubmittalModal}
                              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white cursor-pointer"
                            >
                              + New Submittal
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    sortedSubmittals.map((item, idx) => {
                      const target = item.targetDays || targetOverrides[item.type] || 7;
                      const delayInfo = checkSubmittalDelay(item, target);
                      const fileCount = item.attachments?.length || item.attachmentsCount || 0;
                      const isExpanded = expandedRowIds.includes(item.id);
                      const isSelected = selectedSubmittalNos.includes(item.submittalNo);
                      const hasNotes = Boolean((item.consultantResponse || item.notes || '').trim());
                      const isApproved =
                        item.status === 'Approved' ||
                        item.status === 'Approved / Closed' ||
                        item.status === 'Approved with Comment' ||
                        item.status === 'Approved with Comments' ||
                        item.status.toLowerCase().includes('approved');

                      const statusClass =
                        item.status === 'Approved' || item.status === 'Approved / Closed'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
                          : item.status === 'Closed'
                          ? 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                          : item.status === 'Approved with Comment' ||
                            item.status === 'Approved with Comments'
                          ? 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70'
                          : item.status === 'Rejected' ||
                            item.status === 'Rejected / Resubmit' ||
                            item.status === 'Resubmit' ||
                            item.status === 'Overdue'
                          ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70'
                          : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70';

                      return (
                        <React.Fragment key={`sublog-frag-${item.id}-${idx}`}>
                          <tr
                            onClick={e => {
                              const el = e.target as HTMLElement;
                              if (
                                el.closest('button') ||
                                el.closest('input') ||
                                el.closest('a') ||
                                el.closest('select')
                              ) {
                                return;
                              }
                              toggleRowExpanded(item.id);
                            }}
                            className={`transition-colors cursor-pointer align-top ${
                              isSelected
                                ? 'bg-indigo-50/70 dark:bg-indigo-950/35'
                                : isExpanded
                                ? 'bg-slate-50 dark:bg-slate-800/50'
                                : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                            }`}
                          >
                            <td className="py-3 px-2 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                aria-label={`Select ${item.submittalNo}`}
                                onChange={e =>
                                  setSelectedSubmittalNos(prev =>
                                    e.target.checked
                                      ? [...prev, item.submittalNo]
                                      : prev.filter(no => no !== item.submittalNo)
                                  )
                                }
                                onClick={e => e.stopPropagation()}
                                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                              />
                            </td>

                            <td className="py-3 px-2.5 min-w-0">
                              <div className="flex items-start gap-1.5">
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  aria-label={isExpanded ? 'Collapse details' : 'Expand details'}
                                  onClick={e => {
                                    e.stopPropagation();
                                    toggleRowExpanded(item.id);
                                  }}
                                  className="mt-0.5 p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <div className="min-w-0">
                                  <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white truncate">
                                    {item.submittalNo}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    {item.type}
                                    {item.type === 'IPC Review' ? ' · IPC' : ''}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-2.5 min-w-0">
                              <div
                                className="font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug"
                                title={item.title}
                              >
                                {item.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-1 min-w-0">
                                <span className="truncate">
                                  {item.assignedEngineer || 'Unassigned'}
                                </span>
                                {hasNotes && (
                                  <span
                                    title="Has reviewer comments — click row to view"
                                    className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 shrink-0"
                                  >
                                    <MessageSquare className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-2.5 font-mono tabular-nums text-[11px] min-w-0">
                              <div className="text-slate-700 dark:text-slate-300 truncate">
                                <span className="text-slate-400 font-sans">In: </span>
                                {item.submittedDate || '—'}
                              </div>
                              <div className="mt-0.5 truncate">
                                <span className="text-slate-400 font-sans">Out: </span>
                                {item.respondedDate ? (
                                  <span className="text-slate-700 dark:text-slate-300">
                                    {item.respondedDate}
                                  </span>
                                ) : (
                                  <span className="text-amber-600 dark:text-amber-400 font-sans font-semibold">
                                    Pending
                                  </span>
                                )}
                              </div>
                            </td>

                            {!isContractorEditor && (
                              <td className="py-3 px-2.5 font-mono tabular-nums min-w-0">
                                <div
                                  className={`font-bold ${
                                    delayInfo.isDelayed
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : delayInfo.isResolved
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {delayInfo.elapsedDays ?? 0}d{' '}
                                  <span className="text-slate-400 font-normal">/ {target}d</span>
                                </div>
                                <div
                                  className={`text-[11px] font-sans mt-0.5 ${
                                    delayInfo.isDelayed
                                      ? 'text-rose-600 dark:text-rose-400 font-medium'
                                      : delayInfo.isResolved
                                      ? 'text-slate-500 dark:text-slate-400'
                                      : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {delayInfo.isDelayed
                                    ? `+${delayInfo.delayDays}d late`
                                    : delayInfo.isResolved
                                    ? 'On time'
                                    : 'Active'}
                                </div>
                              </td>
                            )}

                            <td className="py-3 px-2.5 min-w-0">
                              {!isReadonly && isConsultantApproverOrMasterAdmin ? (
                                <select
                                  value={item.status}
                                  onClick={e => e.stopPropagation()}
                                  onChange={e => handleQuickStatusChange(item, e.target.value)}
                                  aria-label={`Change status for ${item.submittalNo}`}
                                  className={`w-full px-2 py-1 rounded-lg border text-[11px] font-semibold outline-none cursor-pointer ${statusClass}`}
                                >
                                  {!submittalStatuses.includes(item.status) && (
                                    <option value={item.status}>{item.status}</option>
                                  )}
                                  {submittalStatuses.map(st => (
                                    <option key={st} value={st}>
                                      {st}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span
                                  className={`inline-block px-2 py-1 rounded-lg border text-[11px] font-semibold truncate max-w-full ${statusClass}`}
                                >
                                  {item.status}
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-2 text-center">
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  handleOpenAttachmentModal(item);
                                }}
                                title={fileCount > 0 ? `${fileCount} attached PDF(s)` : 'Attach PDF'}
                                className={`inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                                  fileCount > 0
                                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100'
                                    : 'border-dashed border-slate-300 dark:border-slate-700 text-slate-400 hover:text-indigo-600 hover:border-indigo-400'
                                }`}
                              >
                                <Paperclip className="w-3 h-3 shrink-0" />
                                <span className="font-mono tabular-nums">
                                  {fileCount > 0 ? fileCount : '+'}
                                </span>
                              </button>
                            </td>

                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1">
                                {isConsultantApproverOrMasterAdmin ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={e => {
                                        e.stopPropagation();
                                        handleStartRowEdit(item);
                                      }}
                                      title="Edit Submittal"
                                      aria-label={`Edit ${item.submittalNo}`}
                                      className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    {!isReadonly &&
                                      (isApproved && !isStrictAdmin ? (
                                        <span
                                          title="Approved submittals can only be deleted by Administrators"
                                          className="p-1.5 text-slate-300 dark:text-slate-700 cursor-not-allowed"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={e => {
                                            e.stopPropagation();
                                            handleDeleteRow(item.id);
                                          }}
                                          title="Delete Submittal"
                                          aria-label={`Delete ${item.submittalNo}`}
                                          className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 transition cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      ))}
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      toggleRowExpanded(item.id);
                                    }}
                                    className="px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                                  >
                                    {isExpanded ? 'Hide' : 'View'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* Expanded Detail Row */}
                          {isExpanded && (
                            <tr className="bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                              <td colSpan={columnCount} className="p-0">
                                {/* Quick Action Bar inside Detail View */}
                                <div className="px-4 sm:px-5 py-2 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-100/50 dark:bg-slate-800/30">
                                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                    Priority:{' '}
                                    <strong className="text-slate-700 dark:text-slate-200">
                                      {item.priority || 'Medium'}
                                    </strong>
                                  </span>
                                  <div className="flex items-center gap-3 text-[11px] font-semibold">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenAttachmentModal(item)}
                                      className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                                    >
                                      <Paperclip className="w-3 h-3" />
                                      <span>Manage PDFs ({fileCount})</span>
                                    </button>
                                    {isConsultantApproverOrMasterAdmin && !isReadonly && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => handleDuplicateRow(item)}
                                          className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                                        >
                                          <Copy className="w-3 h-3" />
                                          <span>Duplicate</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleStartRowEdit(item)}
                                          className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                        >
                                          <Edit3 className="w-3 h-3" />
                                          <span>Edit Record</span>
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
                                  {/* Left: Review Timeline */}
                                  <div className="lg:col-span-5 p-4 sm:p-5 space-y-3">
                                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                                      <Clock className="w-3.5 h-3.5 text-indigo-500" />
                                      <span>Review Timeline</span>
                                    </div>

                                    <div className="relative pl-6 space-y-3.5 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                                      <div className="relative">
                                        <div className="absolute -left-6 top-0.5 w-4 h-4 rounded-full bg-indigo-600 border-2 border-slate-50 dark:border-slate-900" />
                                        <div className="flex items-center justify-between text-xs gap-2">
                                          <span className="font-semibold text-slate-900 dark:text-white">
                                            Submitted
                                          </span>
                                          <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400 font-semibold">
                                            {item.submittedDate || '—'}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                          {item.contractorCompany || project.contractor || 'Contractor'}
                                          {item.contractorContact ? ` (${item.contractorContact})` : ''}
                                        </p>
                                      </div>

                                      <div className="relative">
                                        <div className="absolute -left-6 top-0.5 w-4 h-4 rounded-full bg-slate-600 border-2 border-slate-50 dark:border-slate-900" />
                                        <div className="flex items-center justify-between text-xs gap-2">
                                          <span className="font-semibold text-slate-900 dark:text-white">
                                            Engineer Review
                                          </span>
                                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 font-semibold">
                                            Target {target}d
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                          {item.assignedEngineer ||
                                            consultant.residentEngineerName ||
                                            'Resident Engineer'}
                                          {' · '}
                                          <span
                                            className={`font-mono font-semibold ${
                                              delayInfo.isDelayed
                                                ? 'text-rose-600 dark:text-rose-400'
                                                : 'text-emerald-600 dark:text-emerald-400'
                                            }`}
                                          >
                                            {delayInfo.elapsedDays}d{' '}
                                            {delayInfo.isResolved ? 'completed' : 'elapsed'}
                                          </span>
                                        </p>
                                      </div>

                                      <div className="relative">
                                        <div
                                          className={`absolute -left-6 top-0.5 w-4 h-4 rounded-full border-2 border-slate-50 dark:border-slate-900 ${
                                            item.respondedDate ? 'bg-emerald-600' : 'bg-amber-500'
                                          }`}
                                        />
                                        <div className="flex items-center justify-between text-xs gap-2">
                                          <span className="font-semibold text-slate-900 dark:text-white">
                                            Determination
                                          </span>
                                          <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                                            {item.respondedDate || 'Pending'}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                          {item.respondedDate
                                            ? `By ${
                                                item.consultantResponder ||
                                                item.assignedEngineer ||
                                                'Supervision Consultant'
                                              }`
                                            : 'Awaiting engineering review.'}
                                        </p>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Right: Reviewer Comments, Metadata & PDFs */}
                                  <div className="lg:col-span-7 p-4 sm:p-5 space-y-4">
                                    <div className="space-y-2">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                                          <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
                                          <span>Reviewer Comments</span>
                                        </span>
                                        {isConsultantApproverOrMasterAdmin &&
                                          !isReadonly &&
                                          editingCommentSubmittalId !== item.id && (
                                            <button
                                              type="button"
                                              onClick={() => handleStartEditingComment(item)}
                                              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                            >
                                              Edit comment
                                            </button>
                                          )}
                                      </div>

                                      {editingCommentSubmittalId === item.id ? (
                                        <div className="space-y-2">
                                          <textarea
                                            rows={3}
                                            value={editingCommentDraft}
                                            onChange={e => setEditingCommentDraft(e.target.value)}
                                            placeholder="Enter engineering review comments or compliance instructions..."
                                            className="w-full p-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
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
                                              <span>Save</span>
                                            </button>
                                          </div>
                                        </div>
                                      ) : (
                                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                                          {item.consultantResponse || item.notes || (
                                            <span className="text-slate-400 italic">
                                              No reviewer comments recorded yet.
                                            </span>
                                          )}
                                        </p>
                                      )}
                                    </div>

                                    {/* Metadata Grid (only shown cleanly when populated or compact dashes) */}
                                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-xs">
                                      <div>
                                        <span className="text-[11px] text-slate-400 block">
                                          Station / Chainage
                                        </span>
                                        <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                                          {item.stationKm || '—'}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-[11px] text-slate-400 block">
                                          Discipline
                                        </span>
                                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate block">
                                          {item.discipline || '—'}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-[11px] text-slate-400 block">
                                          Drawing / Spec Ref
                                        </span>
                                        <span className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate block">
                                          {item.drawingRef || item.specificationRef || '—'}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-[11px] text-slate-400 block">
                                          Schedule Impact
                                        </span>
                                        <span
                                          className={`font-medium ${
                                            item.scheduleImpact?.includes('Delay')
                                              ? 'text-rose-600 dark:text-rose-400'
                                              : 'text-slate-700 dark:text-slate-300'
                                          }`}
                                        >
                                          {item.scheduleImpact || 'None'}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-[11px] text-slate-400 block">
                                          Cost Impact
                                        </span>
                                        <span
                                          className={`font-medium ${
                                            item.costImpact?.includes('Additional')
                                              ? 'text-rose-600 dark:text-rose-400'
                                              : 'text-slate-700 dark:text-slate-300'
                                          }`}
                                        >
                                          {item.costImpact || 'None'}
                                        </span>
                                      </div>
                                    </div>

                                    {item.attachments && item.attachments.length > 0 && (
                                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                                          Attached PDFs ({item.attachments.length})
                                        </span>
                                        <div className="flex flex-wrap gap-2">
                                          {item.attachments.map((att, aIdx) => (
                                            <a
                                              key={att.id || aIdx}
                                              href={att.url || '#'}
                                              target={att.url ? '_blank' : undefined}
                                              rel="noopener noreferrer"
                                              onClick={e => {
                                                if (!att.url) e.preventDefault();
                                              }}
                                              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition"
                                            >
                                              <Paperclip className="w-3 h-3 text-indigo-500 shrink-0" />
                                              <span className="truncate max-w-[200px]">{att.name}</span>
                                              {att.size && (
                                                <span className="text-[10px] font-mono text-slate-400">
                                                  {att.size}
                                                </span>
                                              )}
                                            </a>
                                          ))}
                                        </div>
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
                  )}
                </tbody>
              </table>
            </div>

            {/* Clean Footer */}
            <div className="bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 px-4 py-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                Showing{' '}
                <strong className="text-slate-800 dark:text-slate-200 font-mono tabular-nums">
                  {sortedSubmittals.length}
                </strong>{' '}
                of{' '}
                <span className="font-mono tabular-nums">{technicalSubmittalsList.length}</span>{' '}
                submittals
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                >
                  Show all
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* Extracted Modals */}
      <SubmittalEditModal
        mode={modalMode}
        draft={modalDraft}
        error={modalError}
        categories={submittalCategories}
        statuses={submittalStatuses}
        targetOverrides={targetOverrides}
        onChangeDraft={setModalDraft}
        onClearError={() => setModalError(null)}
        onSave={handleSaveModal}
        onClose={handleCloseModal}
        onUploadPdf={handleDirectPdfUpload}
        onRemoveAttachment={handleRemoveAttachment}
        onAddCategory={handleAddCategory}
        onRemoveCategory={handleRemoveCategory}
        onAddStatus={handleAddStatus}
        onRemoveStatus={handleRemoveStatus}
      />

      <SubmittalAttachmentsModal
        submittal={activeAttachmentSubmittal}
        uploadError={attachmentUploadError}
        canEdit={!isContractorEditor && !isReadonly}
        onClose={() => setActiveAttachmentSubmittal(null)}
        onUploadPdf={handleDirectPdfUpload}
        onRemoveAttachment={handleRemoveAttachment}
      />

      <SubmittalConfirmModal
        dialog={confirmDialog}
        onCancel={() => setConfirmDialog(null)}
      />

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
