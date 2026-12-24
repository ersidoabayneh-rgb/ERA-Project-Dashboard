import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  List,
  ListChecks,
  MapPin,
  MessageSquare,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  X
} from 'lucide-react';
import {
  Project,
  SupervisionConsultantInfo,
  ConsultantSubmittalKpi,
  RfiCorrespondenceMessage,
  User
} from '../types';
import { checkSubmittalDelay } from './ConsultantPerformanceKpiWidget';
import { isRfiRecord, deduplicateSubmittals } from '../lib/submittalHelpers';
import { exportRfiRegister } from '../lib/rfiExport';
import { SubmittalConfirmModal, ConfirmDialogState } from './SubmittalModals';
import {
  RFI_INSPECTION_CATEGORY_OPTIONS,
  RFI_INFORMATION_CATEGORY_OPTIONS,
  RFI_DISCIPLINE_OPTIONS,
  RfiThreadModal,
  RfiNewModal,
  RfiRespondModal,
  RfiEditModal,
  RfiBulkStatusModal,
  RfiAttachmentsModal,
  RfiPdfPreviewModal,
  RfiResponseFormState
} from './RfiModals';

export const RFI_INSPECTION_CATEGORIES = RFI_INSPECTION_CATEGORY_OPTIONS;
export const RFI_INFORMATION_CATEGORIES = RFI_INFORMATION_CATEGORY_OPTIONS;

interface RfiLogComponentProps {
  project: Project;
  consultant: SupervisionConsultantInfo;
  allSubmittals: ConsultantSubmittalKpi[];
  onUpdateSubmittals: (updatedList: ConsultantSubmittalKpi[], actionDesc: string) => void;
  isReadonly?: boolean;
  currentUserObj?: User | null;
  targetOverrides?: Record<string, number>;
  onOpenPrintModal?: (selectedIds?: string[]) => void;
  selectedRfiIds?: string[];
  onSelectedRfiIdsChange?: (ids: string[]) => void;
  onExportPdfSelected?: () => void;
}

type RfiSortField =
  | 'submittalNo'
  | 'submittedDate'
  | 'respondedDate'
  | 'actualDays'
  | 'priority'
  | 'status'
  | 'attachmentsCount';

function getNextUniqueRfiNo(existingList: ConsultantSubmittalKpi[]): string {
  const usedNos = new Set(
    existingList.map(item => String(item.submittalNo || '').trim().toUpperCase()).filter(Boolean)
  );
  let maxNum = 0;
  existingList.forEach(item => {
    if (!isRfiRecord(item)) return;
    const match = String(item.submittalNo || '').trim().match(/^rfi[-_\s#]*(\d+)$/i);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (!isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  });
  let candidateNum = maxNum + 1;
  while (true) {
    const candidate = `RFI-${String(candidateNum).padStart(3, '0')}`;
    if (!usedNos.has(candidate.toUpperCase())) {
      return candidate;
    }
    candidateNum++;
  }
}

function getStatusBadgeClass(status: string, isDelayed: boolean): string {
  const lower = status.toLowerCase();
  if (lower === 'approved' || lower === 'closed / agreed' || lower === 'approved / closed' || lower === 'closed') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70';
  }
  if (lower.includes('comment')) {
    return 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70';
  }
  if (lower.includes('clarification')) {
    return 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/70';
  }
  if (lower.includes('resubmit') || lower.includes('reject') || isDelayed) {
    return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70';
  }
  return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70';
}

function getDisplayStatus(rfi: ConsultantSubmittalKpi, isDelayed: boolean): string {
  const cur = rfi.rfiStatus || rfi.status || 'Under Review';
  const lower = cur.toLowerCase();
  if (lower === 'resubmit / revision required' || lower === 'rejected / resubmit') {
    return 'Resubmit Required';
  }
  if (isDelayed && !lower.includes('approved') && !lower.includes('closed') && !lower.includes('clarification')) {
    return 'Overdue SLA';
  }
  return cur;
}

export default function RfiLogComponent({
  project,
  consultant,
  allSubmittals,
  onUpdateSubmittals,
  isReadonly = false,
  currentUserObj,
  targetOverrides = {},
  onOpenPrintModal,
  selectedRfiIds: propSelectedRfiIds,
  onSelectedRfiIdsChange,
  onExportPdfSelected
}: RfiLogComponentProps) {
  // Permissions
  const isContractorUser = Boolean(
    (currentUserObj?.role as string) === 'contractor_editor' ||
      (currentUserObj?.role as string) === 'contractor' ||
      (typeof currentUserObj?.role === 'string' &&
        currentUserObj.role.toLowerCase().includes('contractor')) ||
      (typeof currentUserObj?.username === 'string' &&
        currentUserObj.username.toLowerCase().includes('contractor'))
  );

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

  const canContractorAddOrEdit = useMemo(() => {
    const r = (currentUserObj?.role as string) || '';
    return r === 'contractor_editor' || r === 'contractor' || r.toLowerCase().includes('contractor');
  }, [currentUserObj]);

  const isSupervisionConsultantApprover = useMemo(() => {
    if (!currentUserObj) return false;
    const r = (currentUserObj.role || '').toLowerCase();
    const u = (currentUserObj.username || '').toLowerCase();
    return (
      r === 'consultant_approver' ||
      r === 'approver' ||
      r === 'era_approver' ||
      r === 'master_admin' ||
      r === 'cpm_admin' ||
      r === 'admin' ||
      r === 'director_general' ||
      r === 'department_head' ||
      currentUserObj.hasApprovalCredential === true ||
      r.includes('consultant_approver') ||
      u.includes('consultant_approver')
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
      u.includes('ersido') ||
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
    currentUserObj?.role === 'cpm_admin';

  // Isolated deduplicated RFIs
  const rfiItems = useMemo(
    () => deduplicateSubmittals(allSubmittals.filter(isRfiRecord)),
    [allSubmittals]
  );

  // Filters & view states
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDiscipline, setSelectedDiscipline] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedPriority, setSelectedPriority] = useState<string>('ALL');
  const [selectedImpact, setSelectedImpact] = useState<string>('ALL');
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [sortField, setSortField] = useState<RfiSortField>('submittedDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [viewLayout, setViewLayout] = useState<'table' | 'cards'>('table');

  // Export dropdown popover
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [exportMenuOpen]);

  // In-app notice & confirmation dialog (zero window.alert / window.confirm)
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

  // Multi-select
  const [internalSelectedRfiIds, setInternalSelectedRfiIds] = useState<string[]>([]);
  const selectedRfiIds = propSelectedRfiIds !== undefined ? propSelectedRfiIds : internalSelectedRfiIds;
  const setSelectedRfiIds = (updater: string[] | ((prev: string[]) => string[])) => {
    if (onSelectedRfiIdsChange) {
      onSelectedRfiIdsChange(typeof updater === 'function' ? updater(selectedRfiIds) : updater);
    } else {
      setInternalSelectedRfiIds(updater);
    }
  };

  // Modals state
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkTargetStatus, setBulkTargetStatus] = useState('Approved');
  const [bulkDirectiveNote, setBulkDirectiveNote] = useState('');
  const [bulkCostImpact, setBulkCostImpact] = useState('keep');
  const [bulkScheduleImpact, setBulkScheduleImpact] = useState('keep');

  const [activeRfi, setActiveRfi] = useState<ConsultantSubmittalKpi | null>(null);
  const [replyMessage, setReplyMessage] = useState('');
  const [replySender, setReplySender] = useState<'Contractor' | 'Consultant' | 'Employer / ERA'>('Consultant');
  const [replyAuthor, setReplyAuthor] = useState('');
  const [replyRole, setReplyRole] = useState('');
  const [replyStatusUpdate, setReplyStatusUpdate] = useState('no_change');

  const [activeAttachmentModalRfi, setActiveAttachmentModalRfi] =
    useState<ConsultantSubmittalKpi | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPreviewTitle, setPdfPreviewTitle] = useState('');

  const createDefaultRfiForm = (): Partial<ConsultantSubmittalKpi> => ({
    submittalNo: getNextUniqueRfiNo(allSubmittals),
    type: 'RFI',
    title: '',
    discipline: RFI_INSPECTION_CATEGORY_OPTIONS[0],
    stationKm: '',
    drawingRef: '',
    specificationRef: '',
    contractorContact: '',
    contractorInquiry: '',
    submittedDate: new Date().toISOString().split('T')[0],
    inspectionTime: '10:00',
    targetDays: 7,
    priority: 'High',
    status: 'Under Review',
    rfiStatus: 'Awaiting Consultant Response',
    costImpact: 'None',
    scheduleImpact: 'None',
    assignedEngineer: consultant.residentEngineerName || 'Resident Engineer',
    attachmentsCount: 0,
    attachments: []
  });

  const [isNewRfiModalOpen, setIsNewRfiModalOpen] = useState(false);
  const [newRfiError, setNewRfiError] = useState<string | null>(null);
  const [newRfiForm, setNewRfiForm] = useState<Partial<ConsultantSubmittalKpi>>(() =>
    createDefaultRfiForm()
  );

  const [respondingRfi, setRespondingRfi] = useState<ConsultantSubmittalKpi | null>(null);
  const [responseForm, setResponseForm] = useState<RfiResponseFormState>({
    responderName: consultant.residentEngineerName || 'Resident Engineer',
    respondedDate: new Date().toISOString().split('T')[0],
    consultantResponse: '',
    newStatus: 'Approved / Closed',
    newRfiStatus: 'Clarification Issued',
    costImpact: 'None',
    scheduleImpact: 'None'
  });

  const [editingRfiDraft, setEditingRfiDraft] = useState<ConsultantSubmittalKpi | null>(null);
  const [editRfiError, setEditRfiError] = useState<string | null>(null);

  // Include custom disciplines/categories found on existing records so none are unfilterable
  const customCategories = useMemo(() => {
    const known = new Set<string>([
      ...RFI_INSPECTION_CATEGORY_OPTIONS,
      ...RFI_INFORMATION_CATEGORY_OPTIONS,
      ...RFI_DISCIPLINE_OPTIONS
    ]);
    const extras = new Set<string>();
    rfiItems.forEach(item => {
      if (item.discipline && !known.has(item.discipline)) {
        extras.add(item.discipline);
      }
    });
    return Array.from(extras);
  }, [rfiItems]);

  // Metrics summary
  const rfiMetrics = useMemo(() => {
    const total = rfiItems.length;
    let closedCount = 0;
    let awaitingResponseCount = 0;
    let delayedCount = 0;
    let costImpactCount = 0;
    let totalElapsedDays = 0;
    let daysWithDuration = 0;

    rfiItems.forEach(rfi => {
      const isApprovedOrClosed =
        rfi.status === 'Approved' ||
        rfi.status === 'Approved / Closed' ||
        rfi.status === 'Approved with Comments' ||
        rfi.status === 'Approved with Comment' ||
        rfi.status === 'Closed' ||
        rfi.rfiStatus === 'Approved' ||
        rfi.rfiStatus === 'Approved with Comments' ||
        rfi.rfiStatus === 'Closed / Agreed';
      if (isApprovedOrClosed) {
        closedCount++;
      } else if (rfi.rfiStatus === 'Awaiting Consultant Response' || !rfi.respondedDate) {
        awaitingResponseCount++;
      }

      const target = rfi.targetDays || targetOverrides['RFI'] || 7;
      const delayInfo = checkSubmittalDelay(rfi, target);
      if (delayInfo.isDelayed) delayedCount++;
      if (delayInfo.elapsedDays !== undefined && !isNaN(delayInfo.elapsedDays)) {
        totalElapsedDays += delayInfo.elapsedDays;
        daysWithDuration++;
      }
      if (rfi.costImpact && rfi.costImpact !== 'None' && rfi.costImpact !== 'Cost Saving') {
        costImpactCount++;
      }
    });

    const avgTurnaround = daysWithDuration > 0 ? (totalElapsedDays / daysWithDuration).toFixed(1) : '0.0';
    const complianceRate = total > 0 ? Math.round(((total - delayedCount) / total) * 100) : 100;

    return { total, closedCount, awaitingResponseCount, delayedCount, costImpactCount, avgTurnaround, complianceRate };
  }, [rfiItems, targetOverrides]);

  // Filtering & sorting
  const filteredRfis = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rfiItems.filter(rfi => {
      const matchesSearch =
        !q ||
        rfi.submittalNo.toLowerCase().includes(q) ||
        rfi.title.toLowerCase().includes(q) ||
        (rfi.discipline && rfi.discipline.toLowerCase().includes(q)) ||
        (rfi.stationKm && rfi.stationKm.toLowerCase().includes(q)) ||
        (rfi.drawingRef && rfi.drawingRef.toLowerCase().includes(q)) ||
        (rfi.specificationRef && rfi.specificationRef.toLowerCase().includes(q)) ||
        (rfi.contractorInquiry && rfi.contractorInquiry.toLowerCase().includes(q)) ||
        (rfi.consultantResponse && rfi.consultantResponse.toLowerCase().includes(q)) ||
        (rfi.assignedEngineer && rfi.assignedEngineer.toLowerCase().includes(q)) ||
        (rfi.notes && rfi.notes.toLowerCase().includes(q));

      const matchesDiscipline = selectedDiscipline === 'ALL' || rfi.discipline === selectedDiscipline;
      const target = rfi.targetDays || targetOverrides['RFI'] || 7;
      const delayInfo = checkSubmittalDelay(rfi, target);

      let matchesStatus = true;
      if (selectedStatus === 'ALL') {
        matchesStatus = true;
      } else if (selectedStatus === 'PENDING') {
        matchesStatus =
          rfi.status === 'Under Review' ||
          rfi.status === 'Pending' ||
          rfi.rfiStatus === 'Awaiting Consultant Response' ||
          rfi.rfiStatus === 'Under Technical Review' ||
          (!rfi.respondedDate &&
            rfi.status !== 'Approved' &&
            rfi.status !== 'Approved / Closed' &&
            rfi.status !== 'Closed' &&
            rfi.status !== 'Approved with Comments');
      } else if (selectedStatus === 'Approved') {
        matchesStatus =
          rfi.status === 'Approved' ||
          rfi.rfiStatus === 'Approved' ||
          (rfi.status === 'Approved / Closed' && !rfi.rfiStatus?.includes('Comment'));
      } else if (selectedStatus === 'Approved with Comments') {
        matchesStatus =
          rfi.status === 'Approved with Comments' ||
          rfi.status === 'Approved with Comment' ||
          rfi.rfiStatus === 'Approved with Comments' ||
          rfi.rfiStatus === 'Approved with Comment';
      } else if (selectedStatus === 'REJECTED') {
        matchesStatus =
          rfi.status === 'Rejected' ||
          rfi.status === 'Rejected / Resubmit' ||
          rfi.status === 'Resubmit' ||
          Boolean(
            rfi.rfiStatus &&
              (rfi.rfiStatus.toLowerCase().includes('resubmit') ||
                rfi.rfiStatus.toLowerCase().includes('reject'))
          );
      } else if (selectedStatus === 'CLOSED') {
        matchesStatus =
          rfi.status === 'Approved / Closed' ||
          rfi.status === 'Closed' ||
          rfi.rfiStatus === 'Closed / Agreed';
      } else if (selectedStatus === 'Clarification Issued') {
        matchesStatus =
          rfi.rfiStatus === 'Clarification Issued' || rfi.status === 'Clarification Issued';
      } else if (selectedStatus === 'OVERDUE') {
        matchesStatus = delayInfo.isDelayed;
      } else if (selectedStatus === 'ON_TIME') {
        matchesStatus = !delayInfo.isDelayed;
      } else {
        matchesStatus = rfi.rfiStatus === selectedStatus || rfi.status === selectedStatus;
      }

      const matchesPriority = selectedPriority === 'ALL' || rfi.priority === selectedPriority;

      let matchesImpact = true;
      if (selectedImpact === 'COST') {
        matchesImpact = Boolean(rfi.costImpact && rfi.costImpact !== 'None');
      } else if (selectedImpact === 'SCHEDULE') {
        matchesImpact = Boolean(rfi.scheduleImpact && rfi.scheduleImpact !== 'None');
      } else if (selectedImpact === 'NEUTRAL') {
        matchesImpact =
          (!rfi.costImpact || rfi.costImpact === 'None') &&
          (!rfi.scheduleImpact || rfi.scheduleImpact === 'None');
      }

      return matchesSearch && matchesDiscipline && matchesStatus && matchesPriority && matchesImpact;
    });
  }, [rfiItems, searchTerm, selectedDiscipline, selectedStatus, selectedPriority, selectedImpact, targetOverrides]);

  const sortedRfis = useMemo(() => {
    const pOrder: Record<string, number> = { Critical: 4, High: 3, Medium: 2, Low: 1 };
    return [...filteredRfis].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'submittalNo') {
        cmp = a.submittalNo.localeCompare(b.submittalNo, undefined, { numeric: true });
      } else if (sortField === 'submittedDate') {
        cmp = (a.submittedDate || '').localeCompare(b.submittedDate || '');
      } else if (sortField === 'respondedDate') {
        cmp = (a.respondedDate || '').localeCompare(b.respondedDate || '');
      } else if (sortField === 'actualDays') {
        const delayA = checkSubmittalDelay(a, a.targetDays || 7).elapsedDays ?? 0;
        const delayB = checkSubmittalDelay(b, b.targetDays || 7).elapsedDays ?? 0;
        cmp = delayA - delayB;
      } else if (sortField === 'priority') {
        cmp = (pOrder[a.priority] || 0) - (pOrder[b.priority] || 0);
      } else if (sortField === 'status') {
        cmp = (a.rfiStatus || a.status).localeCompare(b.rfiStatus || b.status);
      } else if (sortField === 'attachmentsCount') {
        const countA = a.attachments?.length || a.attachmentsCount || 0;
        const countB = b.attachments?.length || b.attachmentsCount || 0;
        cmp = countA - countB;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }, [filteredRfis, sortField, sortDirection]);

  const extraFiltersCount =
    (selectedPriority !== 'ALL' ? 1 : 0) + (selectedImpact !== 'ALL' ? 1 : 0);

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    selectedDiscipline !== 'ALL' ||
    selectedStatus !== 'ALL' ||
    selectedPriority !== 'ALL' ||
    selectedImpact !== 'ALL';

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedDiscipline('ALL');
    setSelectedStatus('ALL');
    setSelectedPriority('ALL');
    setSelectedImpact('ALL');
  };

  const handleToggleSort = (field: RfiSortField) => {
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

  const renderSortIcon = (field: RfiSortField) => {
    if (sortField !== field) return null;
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
    );
  };

  // Multi-select helpers
  const isAllSelected =
    sortedRfis.length > 0 && sortedRfis.every(rfi => selectedRfiIds.includes(rfi.id));
  const isSomeSelected =
    sortedRfis.some(rfi => selectedRfiIds.includes(rfi.id)) && !isAllSelected;

  const toggleSelectAll = () => {
    if (isAllSelected) {
      const visibleSet = new Set(sortedRfis.map(r => r.id));
      setSelectedRfiIds(prev => prev.filter(id => !visibleSet.has(id)));
    } else {
      setSelectedRfiIds(prev => Array.from(new Set([...prev, ...sortedRfis.map(r => r.id)])));
    }
  };

  const toggleSelectRfi = (id: string) => {
    setSelectedRfiIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const selectedRfiObjects = useMemo(
    () => allSubmittals.filter(s => selectedRfiIds.includes(s.id)),
    [allSubmittals, selectedRfiIds]
  );

  // File helpers (in-app notice instead of alert)
  const validateFiles = (files: FileList | null, pdfOnly: boolean): File[] => {
    if (!files || files.length === 0) return [];
    const valid: File[] = [];
    let skipped = 0;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const isPdf = file.type === 'application/pdf' || ext === 'pdf';
      const isImage =
        file.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext);
      const isDoc = ['doc', 'docx', 'xls', 'xlsx'].includes(ext);
      if (pdfOnly ? isPdf : isPdf || isImage || isDoc) {
        valid.push(file);
      } else {
        skipped++;
      }
    }
    if (skipped > 0) {
      showNotice(
        pdfOnly
          ? `${skipped} file(s) skipped. Please upload PDF documents only.`
          : `${skipped} file(s) skipped. Supported formats: PDF, images, Word, Excel.`,
        'error'
      );
    }
    return valid;
  };

  const buildAttachments = (files: File[]) =>
    files.map(f => ({
      id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name: f.name,
      size:
        f.size >= 1024 * 1024 ? `${(f.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(f.size / 1024)} KB`,
      url: URL.createObjectURL(f),
      uploadedAt: new Date().toISOString().split('T')[0]
    }));

  const handleDirectPdfUpload = (
    targetRfi: ConsultantSubmittalKpi,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const validPdfs = validateFiles(e.target.files, true);
    e.target.value = '';
    if (validPdfs.length === 0) return;

    const updatedAtts = [...(targetRfi.attachments || []), ...buildAttachments(validPdfs)];
    const updatedRfi: ConsultantSubmittalKpi = {
      ...targetRfi,
      attachments: updatedAtts,
      attachmentsCount: updatedAtts.length
    };
    const updatedList = allSubmittals.map(s => (s.id === updatedRfi.id ? updatedRfi : s));
    onUpdateSubmittals(
      updatedList,
      `Uploaded ${validPdfs.length} PDF attachment(s) to RFI ${targetRfi.submittalNo}`
    );
    if (activeRfi?.id === targetRfi.id) setActiveRfi(updatedRfi);
    if (activeAttachmentModalRfi?.id === targetRfi.id) setActiveAttachmentModalRfi(updatedRfi);
    if (editingRfiDraft?.id === targetRfi.id) setEditingRfiDraft(updatedRfi);
    showNotice(`Attached ${validPdfs.length} PDF(s) to ${targetRfi.submittalNo}.`, 'success');
  };

  const handleRemoveAttachment = (targetRfi: ConsultantSubmittalKpi, attachmentId: string) => {
    const updatedAtts = (targetRfi.attachments || []).filter(a => a.id !== attachmentId);
    const updatedRfi: ConsultantSubmittalKpi = {
      ...targetRfi,
      attachments: updatedAtts,
      attachmentsCount: updatedAtts.length
    };
    onUpdateSubmittals(
      allSubmittals.map(s => (s.id === updatedRfi.id ? updatedRfi : s)),
      `Removed attachment from RFI ${targetRfi.submittalNo}`
    );
    if (activeRfi?.id === targetRfi.id) setActiveRfi(updatedRfi);
    if (activeAttachmentModalRfi?.id === targetRfi.id) setActiveAttachmentModalRfi(updatedRfi);
    if (editingRfiDraft?.id === targetRfi.id) setEditingRfiDraft(updatedRfi);
  };

  // Actions
  const handleOpenThread = (rfi: ConsultantSubmittalKpi) => {
    setActiveRfi(rfi);
    setReplyAuthor(consultant.residentEngineerName || 'Resident Engineer');
    setReplyRole('Resident Engineer');
    setReplySender('Consultant');
    setReplyMessage('');
    setReplyStatusUpdate('no_change');
  };

  const handleReplySenderChange = (s: 'Contractor' | 'Consultant' | 'Employer / ERA') => {
    setReplySender(s);
    if (s === 'Contractor') {
      setReplyAuthor(activeRfi?.contractorContact || 'Contractor Technical Lead');
      setReplyRole('Contractor Technical Lead');
    } else {
      setReplyAuthor(consultant.residentEngineerName || 'Resident Engineer');
      setReplyRole('Resident Engineer');
    }
  };

  const handleAddThreadMessage = () => {
    if (!activeRfi || !replyMessage.trim()) return;

    const newMessage: RfiCorrespondenceMessage = {
      id: `msg_${Date.now()}`,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
      sender: replySender,
      authorName:
        replyAuthor.trim() ||
        (replySender === 'Contractor' ? 'Contractor Representative' : 'Supervision Consultant'),
      role: replyRole.trim() || undefined,
      message: replyMessage.trim()
    };

    const updatedThread = [...(activeRfi.correspondenceThread || []), newMessage];
    let updatedStatus = activeRfi.status;
    let updatedRfiStatus = activeRfi.rfiStatus;
    let updatedRespondedDate = activeRfi.respondedDate;
    let updatedConsultantResponse = activeRfi.consultantResponse;
    let updatedConsultantResponder = activeRfi.consultantResponder;
    const today = new Date().toISOString().split('T')[0];

    if (replyStatusUpdate !== 'no_change') {
      if (replyStatusUpdate === 'Approved') {
        updatedStatus = 'Approved';
        updatedRfiStatus = 'Approved';
        if (!updatedRespondedDate) updatedRespondedDate = today;
        if (replySender === 'Consultant') {
          updatedConsultantResponse = replyMessage.trim();
          updatedConsultantResponder = replyAuthor.trim() || consultant.residentEngineerName;
        }
      } else if (replyStatusUpdate === 'Approved with Comments') {
        updatedStatus = 'Approved with Comments';
        updatedRfiStatus = 'Approved with Comments';
        if (!updatedRespondedDate) updatedRespondedDate = today;
        if (replySender === 'Consultant') {
          updatedConsultantResponse = replyMessage.trim();
          updatedConsultantResponder = replyAuthor.trim() || consultant.residentEngineerName;
        }
      } else if (replyStatusUpdate === 'Clarification Issued') {
        updatedStatus = 'Approved / Closed';
        updatedRfiStatus = 'Clarification Issued';
        if (!updatedRespondedDate) updatedRespondedDate = today;
        if (replySender === 'Consultant') {
          updatedConsultantResponse = replyMessage.trim();
          updatedConsultantResponder = replyAuthor.trim() || consultant.residentEngineerName;
        }
      } else if (replyStatusUpdate === 'Closed / Agreed') {
        updatedStatus = 'Approved / Closed';
        updatedRfiStatus = 'Closed / Agreed';
        if (!updatedRespondedDate) updatedRespondedDate = today;
      } else if (replyStatusUpdate === 'Under Technical Review') {
        updatedStatus = 'Under Review';
        updatedRfiStatus = 'Under Technical Review';
      } else if (replyStatusUpdate === 'Resubmit / Revision Required') {
        updatedStatus = 'Rejected / Resubmit';
        updatedRfiStatus = 'Resubmit / Revision Required';
      }
    } else if (replySender === 'Consultant' && !updatedConsultantResponse) {
      updatedConsultantResponse = replyMessage.trim();
      updatedConsultantResponder = replyAuthor.trim();
      if (!updatedRespondedDate) updatedRespondedDate = today;
    }

    let actualDays = activeRfi.actualDays;
    if (updatedRespondedDate && activeRfi.submittedDate) {
      const sTime = new Date(activeRfi.submittedDate).getTime();
      const rTime = new Date(updatedRespondedDate).getTime();
      if (!isNaN(sTime) && !isNaN(rTime) && rTime >= sTime) {
        actualDays = Math.round((rTime - sTime) / (1000 * 60 * 60 * 24));
      }
    }

    const updatedRfiObj: ConsultantSubmittalKpi = {
      ...activeRfi,
      correspondenceThread: updatedThread,
      status: updatedStatus,
      rfiStatus: updatedRfiStatus,
      respondedDate: updatedRespondedDate,
      actualDays,
      consultantResponse: updatedConsultantResponse,
      consultantResponder: updatedConsultantResponder
    };

    onUpdateSubmittals(
      allSubmittals.map(item => (item.id === updatedRfiObj.id ? updatedRfiObj : item)),
      `Added correspondence entry to ${updatedRfiObj.submittalNo}`
    );
    setActiveRfi(updatedRfiObj);
    setReplyMessage('');
    setReplyStatusUpdate('no_change');
    showNotice('Reply posted.', 'success');
  };

  const handleOpenRespondModal = (rfi: ConsultantSubmittalKpi) => {
    setRespondingRfi(rfi);
    setResponseForm({
      responderName: rfi.consultantResponder || consultant.residentEngineerName || 'Resident Engineer',
      respondedDate: rfi.respondedDate || new Date().toISOString().split('T')[0],
      consultantResponse: rfi.consultantResponse || '',
      newStatus: 'Approved / Closed',
      newRfiStatus: 'Clarification Issued',
      costImpact: rfi.costImpact || 'None',
      scheduleImpact: rfi.scheduleImpact || 'None'
    });
  };

  const handleSubmitResponse = () => {
    if (!respondingRfi || !responseForm.consultantResponse.trim()) return;

    let actualDays = respondingRfi.actualDays;
    if (responseForm.respondedDate && respondingRfi.submittedDate) {
      const sTime = new Date(respondingRfi.submittedDate).getTime();
      const rTime = new Date(responseForm.respondedDate).getTime();
      if (!isNaN(sTime) && !isNaN(rTime) && rTime >= sTime) {
        actualDays = Math.round((rTime - sTime) / (1000 * 60 * 60 * 24));
      }
    }

    const responseMsg: RfiCorrespondenceMessage = {
      id: `msg_${Date.now()}`,
      timestamp: `${responseForm.respondedDate} 14:00`,
      sender: 'Consultant',
      authorName: responseForm.responderName,
      role: 'Supervision Consultant / Resident Engineer',
      message: `Formal Design Clarification Directive: ${responseForm.consultantResponse.trim()}`
    };

    const updatedRfiObj: ConsultantSubmittalKpi = {
      ...respondingRfi,
      respondedDate: responseForm.respondedDate,
      actualDays,
      consultantResponse: responseForm.consultantResponse.trim(),
      consultantResponder: responseForm.responderName,
      status: responseForm.newStatus,
      rfiStatus: responseForm.newRfiStatus,
      costImpact: responseForm.costImpact,
      scheduleImpact: responseForm.scheduleImpact,
      correspondenceThread: [...(respondingRfi.correspondenceThread || []), responseMsg]
    };

    onUpdateSubmittals(
      allSubmittals.map(item => (item.id === updatedRfiObj.id ? updatedRfiObj : item)),
      `Issued consultant design clarification response for ${updatedRfiObj.submittalNo}`
    );
    setRespondingRfi(null);
    if (activeRfi?.id === updatedRfiObj.id) setActiveRfi(updatedRfiObj);
    showNotice(`Directive issued for ${updatedRfiObj.submittalNo}.`, 'success');
  };

  const handleSaveNewRfi = () => {
    const trimmedNo = (newRfiForm.submittalNo || '').trim();
    const trimmedTitle = (newRfiForm.title || '').trim();
    if (!trimmedNo || !trimmedTitle) {
      setNewRfiError('RFI Reference # and Subject / Title are required.');
      return;
    }
    const duplicateExists = allSubmittals.some(
      item => String(item.submittalNo || '').trim().toUpperCase() === trimmedNo.toUpperCase()
    );
    if (duplicateExists) {
      setNewRfiError(`Reference "${trimmedNo}" already exists.`);
      return;
    }

    const initialThread: RfiCorrespondenceMessage[] = [];
    if (newRfiForm.contractorInquiry) {
      initialThread.push({
        id: `msg_${Date.now()}`,
        timestamp: `${newRfiForm.submittedDate || new Date().toISOString().split('T')[0]} 09:00`,
        sender: 'Contractor',
        authorName: newRfiForm.contractorContact || `${project.contractor || 'Contractor'} Representative`,
        role: 'Contractor Technical Lead',
        message: newRfiForm.contractorInquiry
      });
    }

    const atts = newRfiForm.attachments || [];
    const newRecord: ConsultantSubmittalKpi = {
      id: `rfi_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      submittalNo: trimmedNo,
      type: 'RFI',
      title: trimmedTitle,
      discipline: newRfiForm.discipline || RFI_INSPECTION_CATEGORY_OPTIONS[0],
      stationKm: newRfiForm.stationKm || undefined,
      drawingRef: newRfiForm.drawingRef || undefined,
      specificationRef: newRfiForm.specificationRef || undefined,
      contractorContact: newRfiForm.contractorContact || undefined,
      contractorCompany: project.contractor || undefined,
      contractorInquiry: newRfiForm.contractorInquiry || undefined,
      submittedDate: newRfiForm.submittedDate || new Date().toISOString().split('T')[0],
      inspectionTime: newRfiForm.inspectionTime || undefined,
      targetDays: Math.max(1, Number(newRfiForm.targetDays) || 7),
      status: newRfiForm.status || 'Under Review',
      rfiStatus: newRfiForm.rfiStatus || 'Awaiting Consultant Response',
      priority: newRfiForm.priority || 'High',
      costImpact: newRfiForm.costImpact || 'None',
      scheduleImpact: newRfiForm.scheduleImpact || 'None',
      assignedEngineer: newRfiForm.assignedEngineer || consultant.residentEngineerName || '',
      notes: newRfiForm.notes || '',
      attachments: atts,
      attachmentsCount: atts.length,
      correspondenceThread: initialThread
    };

    onUpdateSubmittals(
      deduplicateSubmittals([newRecord, ...allSubmittals]),
      `Created RFI ${newRecord.submittalNo} - ${newRecord.title}`
    );
    setNewRfiError(null);
    setIsNewRfiModalOpen(false);
    showNotice(`Registered ${newRecord.submittalNo}.`, 'success');
  };

  const handleSaveEditDraft = () => {
    if (!editingRfiDraft) return;
    const trimmedNo = (editingRfiDraft.submittalNo || '').trim();
    const trimmedTitle = (editingRfiDraft.title || '').trim();
    if (!trimmedNo || !trimmedTitle) {
      setEditRfiError('RFI Reference # and Title are required.');
      return;
    }
    const duplicateExists = allSubmittals.some(
      item =>
        item.id !== editingRfiDraft.id &&
        String(item.submittalNo || '').trim().toUpperCase() === trimmedNo.toUpperCase()
    );
    if (duplicateExists) {
      setEditRfiError(`Reference "${trimmedNo}" already exists.`);
      return;
    }

    // Properly recalculate or clear actualDays when respondedDate changes
    let actualDays: number | undefined = undefined;
    if (editingRfiDraft.respondedDate && editingRfiDraft.submittedDate) {
      const sTime = new Date(editingRfiDraft.submittedDate).getTime();
      const rTime = new Date(editingRfiDraft.respondedDate).getTime();
      if (!isNaN(sTime) && !isNaN(rTime) && rTime >= sTime) {
        actualDays = Math.round((rTime - sTime) / (1000 * 60 * 60 * 24));
      }
    }

    const atts = editingRfiDraft.attachments || [];
    const finalDraft: ConsultantSubmittalKpi = {
      ...editingRfiDraft,
      submittalNo: trimmedNo,
      title: trimmedTitle,
      type: 'RFI',
      actualDays,
      attachments: atts,
      attachmentsCount: atts.length > 0 ? atts.length : editingRfiDraft.attachmentsCount || 0
    };

    onUpdateSubmittals(
      deduplicateSubmittals(allSubmittals.map(item => (item.id === finalDraft.id ? finalDraft : item))),
      `Updated RFI ${finalDraft.submittalNo}`
    );
    setEditRfiError(null);
    setEditingRfiDraft(null);
    if (activeRfi?.id === finalDraft.id) setActiveRfi(finalDraft);
    showNotice(`Saved changes to ${finalDraft.submittalNo}.`, 'success');
  };

  const handleDeleteRfi = (rfi: ConsultantSubmittalKpi) => {
    const isApproved =
      rfi.status === 'Approved' ||
      rfi.status === 'Approved / Closed' ||
      rfi.status === 'Approved with Comments' ||
      rfi.status === 'Approved with Comment' ||
      rfi.status === 'Closed' ||
      rfi.rfiStatus === 'Approved' ||
      rfi.rfiStatus === 'Approved with Comments' ||
      rfi.rfiStatus === 'Closed / Agreed';

    if (isApproved && !isStrictAdmin) {
      showNotice('Only Administrators can delete an approved or closed RFI.', 'error');
      return;
    }

    setConfirmDialog({
      title: 'Delete RFI Record',
      message: `Remove "${rfi.submittalNo}" (${rfi.title}) from the RFI register?`,
      confirmLabel: 'Delete RFI',
      onConfirm: () => {
        onUpdateSubmittals(
          allSubmittals.filter(item => item.id !== rfi.id),
          `Deleted RFI ${rfi.submittalNo}`
        );
        setSelectedRfiIds(prev => prev.filter(id => id !== rfi.id));
        if (activeRfi?.id === rfi.id) setActiveRfi(null);
        setConfirmDialog(null);
        showNotice(`Deleted ${rfi.submittalNo}.`, 'success');
      }
    });
  };

  const executeBulkStatusChange = (
    status: string,
    customNote?: string,
    cost?: string,
    sched?: string
  ) => {
    if (selectedRfiIds.length === 0) return;

    let overallStatus = 'Under Review';
    if (status === 'Approved') overallStatus = 'Approved';
    else if (status === 'Approved with Comments') overallStatus = 'Approved with Comments';
    else if (
      status === 'Clarification Issued' ||
      status === 'Closed / Agreed' ||
      status === 'Approved as Proposed'
    ) {
      overallStatus = 'Approved / Closed';
    } else if (status.includes('Resubmit') || status.includes('Revision')) {
      overallStatus = 'Rejected / Resubmit';
    } else if (status === 'Void / Withdrawn') {
      overallStatus = 'Closed';
    }

    const today = new Date().toISOString().split('T')[0];
    const responder =
      currentUserObj?.fullName ||
      currentUserObj?.username ||
      consultant.residentEngineerName ||
      'Resident Engineer';
    const shouldSetRespondedDate =
      status === 'Approved' ||
      status === 'Approved with Comments' ||
      status === 'Clarification Issued' ||
      status === 'Closed / Agreed';

    const updatedList = allSubmittals.map(item => {
      if (!selectedRfiIds.includes(item.id)) return item;
      let updatedThread = item.correspondenceThread ? [...item.correspondenceThread] : [];
      if (customNote && customNote.trim()) {
        updatedThread = [
          ...updatedThread,
          {
            id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            sender: 'Consultant' as const,
            authorName: responder,
            role: 'Supervision Consultant Approver',
            message: customNote.trim(),
            timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16)
          }
        ];
      }
      return {
        ...item,
        status: overallStatus,
        rfiStatus: status,
        respondedDate: shouldSetRespondedDate ? item.respondedDate || today : item.respondedDate,
        consultantResponder: item.consultantResponder || responder,
        consultantResponse:
          customNote && customNote.trim()
            ? customNote.trim()
            : item.consultantResponse || `Status certified to "${status}" by Approver`,
        costImpact: cost && cost !== 'keep' ? cost : item.costImpact,
        scheduleImpact: sched && sched !== 'keep' ? sched : item.scheduleImpact,
        correspondenceThread: updatedThread
      };
    });

    const count = selectedRfiIds.length;
    onUpdateSubmittals(updatedList, `Bulk updated ${count} RFI(s) to status "${status}"`);
    setSelectedRfiIds([]);
    setIsBulkModalOpen(false);
    setBulkDirectiveNote('');
    showNotice(`Updated ${count} RFI(s) to "${status}".`, 'success');
  };

  const handleExport = (format: 'csv' | 'excel') => {
    setExportMenuOpen(false);
    if (sortedRfis.length === 0) {
      showNotice('No RFI records match your active filters to export.', 'info');
      return;
    }
    exportRfiRegister({
      format,
      project,
      consultant,
      records: sortedRfis,
      totalCount: rfiItems.length,
      targetOverrides,
      activeFiltersLabel: `Status: ${selectedStatus} | Category: ${selectedDiscipline} | Priority: ${selectedPriority}`
    });
  };

  const canManageAttachments = !isReadonly && (!isContractorUser || canContractorAddOrEdit);

  return (
    <div className="space-y-4">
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
              aria-label="Dismiss notification"
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clean Single-Row Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Contractor–Consultant design clarifications &amp; inspection requests
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
              {rfiItems.length} total
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Unified Export Menu */}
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
                  {onOpenPrintModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onOpenPrintModal(selectedRfiIds.length > 0 ? selectedRfiIds : undefined);
                      }}
                      className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="font-medium">Print / Custom PDF</span>
                    </button>
                  )}
                  {onExportPdfSelected && (
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportPdfSelected();
                      }}
                      className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="font-medium">
                        {selectedRfiIds.length > 0
                          ? `Quick PDF (${selectedRfiIds.length} selected)`
                          : 'Quick PDF Register'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleExport('csv')}
                    className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="font-medium">Export CSV ({sortedRfis.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('excel')}
                    className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="font-medium">Excel Report (.xls)</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {!isReadonly && (
            <button
              type="button"
              onClick={() => {
                setNewRfiError(null);
                setNewRfiForm(createDefaultRfiForm());
                setIsNewRfiModalOpen(true);
              }}
              className="px-4 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New RFI</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Clickable 4-Metric Hairline Strip */}
      {!isContractorEditor && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
          <button
            type="button"
            onClick={() => setSelectedStatus('ALL')}
            className={`text-left px-4 py-2 transition cursor-pointer flex items-center justify-between gap-2 ${
              selectedStatus === 'ALL'
                ? 'bg-indigo-50/50 dark:bg-indigo-950/25'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                All RFIs
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums truncate">
                {rfiMetrics.closedCount} resolved
              </div>
            </div>
            <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white shrink-0">
              {rfiMetrics.total}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedStatus(prev => (prev === 'PENDING' ? 'ALL' : 'PENDING'))}
            className={`text-left px-4 py-2 transition cursor-pointer flex items-center justify-between gap-2 ${
              selectedStatus === 'PENDING'
                ? 'bg-amber-50/70 dark:bg-amber-950/30'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Awaiting reply
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                {selectedStatus === 'PENDING' ? 'Filter active' : 'Click to filter'}
              </div>
            </div>
            <span className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
              {rfiMetrics.awaitingResponseCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedStatus(prev => (prev === 'OVERDUE' ? 'ALL' : 'OVERDUE'))}
            className={`text-left px-4 py-2 transition cursor-pointer flex items-center justify-between gap-2 ${
              selectedStatus === 'OVERDUE'
                ? 'bg-rose-50/70 dark:bg-rose-950/30'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Overdue SLA
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                {selectedStatus === 'OVERDUE' ? 'Filter active' : 'Past target days'}
              </div>
            </div>
            <span
              className={`text-lg font-bold font-mono tabular-nums shrink-0 ${
                rfiMetrics.delayedCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {rfiMetrics.delayedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedStatus(prev => (prev === 'ON_TIME' ? 'ALL' : 'ON_TIME'))}
            className={`text-left px-4 py-2 transition cursor-pointer flex items-center justify-between gap-2 ${
              selectedStatus === 'ON_TIME'
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                SLA compliance
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums truncate">
                {rfiMetrics.avgTurnaround}d avg · {rfiMetrics.costImpactCount} cost risk
              </div>
            </div>
            <span className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
              {rfiMetrics.complianceRate}%
            </span>
          </button>
        </div>
      )}

      {/* Register Container */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
        {/* Consolidated Single-Row Toolbar */}
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-col xl:flex-row xl:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search RFI #, subject, station Km, drawing #, or text..."
                className="w-full pl-9 pr-8 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                value={selectedDiscipline}
                onChange={e => setSelectedDiscipline(e.target.value)}
                aria-label="Filter by category"
                className="max-w-[200px] px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-medium cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">All categories</option>
                <optgroup label="Inspection (RFI / IRB)">
                  {RFI_INSPECTION_CATEGORY_OPTIONS.map(cat => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Information (Design / Material)">
                  {RFI_INFORMATION_CATEGORY_OPTIONS.map(cat => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Engineering Disciplines">
                  {RFI_DISCIPLINE_OPTIONS.map(d => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </optgroup>
                {customCategories.length > 0 && (
                  <optgroup label="Other">
                    {customCategories.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <select
                value={selectedStatus}
                onChange={e => setSelectedStatus(e.target.value)}
                aria-label="Filter by status"
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white font-medium cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">All statuses</option>
                <option value="PENDING">Awaiting reply</option>
                <option value="OVERDUE">Overdue SLA</option>
                <option value="ON_TIME">Within SLA</option>
                <option value="Approved">Approved</option>
                <option value="Approved with Comments">Approved w/ Comments</option>
                <option value="Clarification Issued">Clarification Issued</option>
                <option value="CLOSED">Closed / Agreed</option>
                <option value="REJECTED">Resubmit Required</option>
              </select>

              <button
                type="button"
                onClick={() => setShowMoreFilters(prev => !prev)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1.5 cursor-pointer border ${
                  showMoreFilters || extraFiltersCount > 0
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filters{extraFiltersCount > 0 ? ` (${extraFiltersCount})` : ''}</span>
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-2 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}

              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setViewLayout('table')}
                  title="Table view"
                  aria-label="Table view"
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    viewLayout === 'table'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewLayout('cards')}
                  title="Card view"
                  aria-label="Card view"
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    viewLayout === 'cards'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Expandable secondary filters (Priority & Impact) */}
          {showMoreFilters && (
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Priority:</span>
                <select
                  value={selectedPriority}
                  onChange={e => setSelectedPriority(e.target.value)}
                  className="px-2.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium cursor-pointer outline-none"
                >
                  <option value="ALL">All</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Impact:</span>
                <select
                  value={selectedImpact}
                  onChange={e => setSelectedImpact(e.target.value)}
                  className="px-2.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium cursor-pointer outline-none"
                >
                  <option value="ALL">All</option>
                  <option value="COST">Cost impact</option>
                  <option value="SCHEDULE">Schedule risk</option>
                  <option value="NEUTRAL">No impact</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Clean Bulk Selection Bar */}
        {selectedRfiIds.length > 0 && (
          <div className="bg-slate-900 dark:bg-slate-800 text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-700">
            <div className="text-xs font-medium flex items-center gap-2">
              <span className="font-mono tabular-nums font-bold px-2 py-0.5 rounded-md bg-indigo-600">
                {selectedRfiIds.length}
              </span>
              <span>selected</span>
            </div>

            <div className="flex items-center flex-wrap gap-2">
              {onOpenPrintModal && (
                <button
                  type="button"
                  onClick={() => onOpenPrintModal(selectedRfiIds)}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / PDF</span>
                </button>
              )}
              {isSupervisionConsultantApprover && (
                <>
                  <button
                    type="button"
                    onClick={() => executeBulkStatusChange('Approved')}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkTargetStatus('Approved with Comments');
                      setIsBulkModalOpen(true);
                    }}
                    className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-medium transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    <span>Update status…</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setSelectedRfiIds([])}
                className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-medium transition cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Table View (8 Scannable Columns) */}
        {viewLayout === 'table' ? (
          <div className="w-full overflow-x-auto">
            <table className="w-full table-fixed min-w-[820px] text-left border-collapse text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-semibold select-none">
                <tr>
                  <th className="py-2.5 px-2 w-10 text-center">
                    <input
                      type="checkbox"
                      aria-label="Select all visible RFIs"
                      checked={isAllSelected}
                      ref={el => {
                        if (el) el.indeterminate = isSomeSelected;
                      }}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                    />
                  </th>
                  <th
                    onClick={() => handleToggleSort('submittalNo')}
                    className="py-2.5 px-2.5 w-[13%] cursor-pointer hover:text-slate-900 dark:hover:text-white transition"
                  >
                    <div className="flex items-center gap-1">
                      <span>RFI #</span>
                      {renderSortIcon('submittalNo')}
                    </div>
                  </th>
                  <th className="py-2.5 px-2.5 w-[31%]">Subject &amp; Location</th>
                  <th
                    onClick={() => handleToggleSort('submittedDate')}
                    className="py-2.5 px-2.5 w-[13%] cursor-pointer hover:text-slate-900 dark:hover:text-white transition"
                  >
                    <div className="flex items-center gap-1">
                      <span>Dates</span>
                      {renderSortIcon('submittedDate')}
                    </div>
                  </th>
                  {!isContractorEditor && (
                    <th
                      onClick={() => handleToggleSort('actualDays')}
                      className="py-2.5 px-2.5 w-[10%] cursor-pointer hover:text-slate-900 dark:hover:text-white transition"
                    >
                      <div className="flex items-center gap-1">
                        <span>SLA</span>
                        {renderSortIcon('actualDays')}
                      </div>
                    </th>
                  )}
                  <th
                    onClick={() => handleToggleSort('status')}
                    className="py-2.5 px-2.5 w-[14%] cursor-pointer hover:text-slate-900 dark:hover:text-white transition"
                  >
                    <div className="flex items-center gap-1">
                      <span>Status</span>
                      {renderSortIcon('status')}
                    </div>
                  </th>
                  <th
                    onClick={() => handleToggleSort('attachmentsCount')}
                    className="py-2.5 px-2 w-[9%] text-center cursor-pointer hover:text-slate-900 dark:hover:text-white transition"
                  >
                    Files / Log
                  </th>
                  <th className="py-2.5 px-3 w-[10%] text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sortedRfis.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isContractorEditor ? 7 : 8}
                      className="py-12 px-4 text-center space-y-3"
                    >
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                        {rfiItems.length === 0
                          ? 'No RFIs have been logged yet.'
                          : 'No RFIs match your active filters.'}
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
                        {!isReadonly && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewRfiError(null);
                              setNewRfiForm(createDefaultRfiForm());
                              setIsNewRfiModalOpen(true);
                            }}
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white cursor-pointer"
                          >
                            + New RFI
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  sortedRfis.map((rfi, idx) => {
                    const isSelected = selectedRfiIds.includes(rfi.id);
                    const target = rfi.targetDays || targetOverrides['RFI'] || 7;
                    const delayInfo = checkSubmittalDelay(rfi, target);
                    const msgCount = rfi.correspondenceThread?.length || 0;
                    const pdfCount = rfi.attachments?.length || rfi.attachmentsCount || 0;
                    const displayStatus = getDisplayStatus(rfi, delayInfo.isDelayed);
                    const statusClass = getStatusBadgeClass(rfi.rfiStatus || rfi.status, delayInfo.isDelayed);
                    const hasRisk =
                      (rfi.costImpact && rfi.costImpact !== 'None') ||
                      (rfi.scheduleImpact && rfi.scheduleImpact !== 'None');

                    return (
                      <tr
                        key={`rfi-row-${rfi.id}-${idx}`}
                        onClick={e => {
                          const el = e.target as HTMLElement;
                          if (el.closest('button') || el.closest('input') || el.closest('label')) {
                            return;
                          }
                          handleOpenThread(rfi);
                        }}
                        className={`transition-colors cursor-pointer align-top ${
                          isSelected
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/35'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-3 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            aria-label={`Select ${rfi.submittalNo}`}
                            onChange={() => toggleSelectRfi(rfi.id)}
                            onClick={e => e.stopPropagation()}
                            className="w-4 h-4 mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                          />
                        </td>

                        <td className="py-3 px-2.5 min-w-0">
                          <div className="font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400 truncate">
                            {rfi.submittalNo}
                          </div>
                          <div
                            className={`text-[11px] font-medium mt-0.5 ${
                              rfi.priority === 'Critical'
                                ? 'text-rose-600 dark:text-rose-400'
                                : rfi.priority === 'High'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {rfi.priority || 'Medium'}
                          </div>
                        </td>

                        <td className="py-3 px-2.5 min-w-0">
                          <div
                            className="font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug"
                            title={rfi.title}
                          >
                            {rfi.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1">
                            <span className="truncate max-w-[200px]">
                              {rfi.discipline || 'General'}
                            </span>
                            {rfi.stationKm && (
                              <span className="inline-flex items-center gap-0.5 font-mono text-slate-500 dark:text-slate-400">
                                <MapPin className="w-3 h-3 shrink-0" />
                                {rfi.stationKm}
                              </span>
                            )}
                            {hasRisk && (
                              <span className="text-amber-600 dark:text-amber-400 font-medium">
                                · Impact flagged
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-2.5 font-mono tabular-nums text-[11px] min-w-0">
                          <div className="text-slate-700 dark:text-slate-300 truncate">
                            <span className="text-slate-400 font-sans">In: </span>
                            {rfi.submittedDate || '—'}
                          </div>
                          <div className="mt-0.5 truncate">
                            <span className="text-slate-400 font-sans">Out: </span>
                            {rfi.respondedDate ? (
                              <span className="text-slate-700 dark:text-slate-300">
                                {rfi.respondedDate}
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
                            <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400 mt-0.5">
                              {delayInfo.isDelayed
                                ? 'Late'
                                : delayInfo.isResolved
                                ? 'On time'
                                : 'Active'}
                            </div>
                          </td>
                        )}

                        <td className="py-3 px-2.5 min-w-0">
                          <span
                            title={displayStatus}
                            className={`inline-block px-2 py-1 rounded-lg border text-[11px] font-semibold truncate max-w-full ${statusClass}`}
                          >
                            {displayStatus}
                          </span>
                        </td>

                        <td className="py-3 px-2 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setActiveAttachmentModalRfi(rfi);
                              }}
                              title={pdfCount > 0 ? `${pdfCount} PDF(s)` : 'Attach PDF'}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded-lg border text-[11px] font-mono tabular-nums transition cursor-pointer ${
                                pdfCount > 0
                                  ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                                  : 'border-dashed border-slate-300 dark:border-slate-700 text-slate-400 hover:text-indigo-600'
                              }`}
                            >
                              <Paperclip className="w-3 h-3" />
                              <span>{pdfCount}</span>
                            </button>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                handleOpenThread(rfi);
                              }}
                              title={`${msgCount} thread message(s)`}
                              className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-600 dark:text-slate-300 hover:text-indigo-600 text-[11px] font-mono tabular-nums transition cursor-pointer"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>{msgCount}</span>
                            </button>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-0.5">
                            {isConsultantApproverOrMasterAdmin && !isReadonly && !rfi.consultantResponse && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  handleOpenRespondModal(rfi);
                                }}
                                title="Issue clarification directive"
                                aria-label={`Respond to ${rfi.submittalNo}`}
                                className="p-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950 text-emerald-600 dark:text-emerald-400 cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                handleOpenThread(rfi);
                              }}
                              title="Open details & thread"
                              aria-label={`View ${rfi.submittalNo}`}
                              className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {isConsultantApproverOrMasterAdmin && !isReadonly && (
                              <>
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    setEditRfiError(null);
                                    setEditingRfiDraft({ ...rfi, type: 'RFI' });
                                  }}
                                  title="Edit RFI"
                                  aria-label={`Edit ${rfi.submittalNo}`}
                                  className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    handleDeleteRfi(rfi);
                                  }}
                                  title="Delete RFI"
                                  aria-label={`Delete ${rfi.submittalNo}`}
                                  className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 cursor-pointer"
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
        ) : (
          /* Clean Single-Elevation Card View */
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {sortedRfis.length === 0 ? (
              <div className="md:col-span-2 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                No RFIs match your active filters.
              </div>
            ) : (
              sortedRfis.map(rfi => {
                const target = rfi.targetDays || targetOverrides['RFI'] || 7;
                const delayInfo = checkSubmittalDelay(rfi, target);
                const msgCount = rfi.correspondenceThread?.length || 0;
                const pdfCount = rfi.attachments?.length || rfi.attachmentsCount || 0;
                const displayStatus = getDisplayStatus(rfi, delayInfo.isDelayed);
                const statusClass = getStatusBadgeClass(rfi.rfiStatus || rfi.status, delayInfo.isDelayed);

                return (
                  <div
                    key={`rfi-card-${rfi.id}`}
                    className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-indigo-300 dark:hover:border-indigo-700 transition"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                              {rfi.submittalNo}
                            </span>
                            {rfi.stationKm && (
                              <span className="text-[11px] font-mono text-slate-400 truncate">
                                {rfi.stationKm}
                              </span>
                            )}
                          </div>
                          <h4
                            onClick={() => handleOpenThread(rfi)}
                            className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5 line-clamp-2 cursor-pointer hover:text-indigo-600 dark:hover:text-indigo-400"
                          >
                            {rfi.title}
                          </h4>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 ${statusClass}`}
                        >
                          {displayStatus}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {rfi.contractorInquiry || rfi.notes || 'No inquiry details recorded.'}
                      </p>

                      {rfi.consultantResponse ? (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-emerald-700 dark:text-emerald-300 line-clamp-2">
                          <span className="font-semibold">Directive: </span>
                          {rfi.consultantResponse}
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                          <span className="text-amber-600 dark:text-amber-400 font-medium inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> Awaiting reply
                          </span>
                          {!isReadonly && isSupervisionConsultantApprover && (
                            <button
                              type="button"
                              onClick={() => handleOpenRespondModal(rfi)}
                              className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                            >
                              Respond now
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {rfi.submittedDate || '—'} · {pdfCount} PDF · {msgCount} msg
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenThread(rfi)}
                        className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        Open thread
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Clean Footer */}
        <div className="bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 px-4 py-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing{' '}
            <strong className="text-slate-800 dark:text-slate-200 font-mono tabular-nums">
              {sortedRfis.length}
            </strong>{' '}
            of <span className="font-mono tabular-nums">{rfiItems.length}</span> RFIs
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

      {/* Extracted Modals */}
      <RfiThreadModal
        rfi={activeRfi}
        project={project}
        consultant={consultant}
        isReadonly={isReadonly}
        canApprove={isSupervisionConsultantApprover}
        replySender={replySender}
        replyAuthor={replyAuthor}
        replyMessage={replyMessage}
        replyStatusUpdate={replyStatusUpdate}
        onReplySenderChange={handleReplySenderChange}
        onReplyAuthorChange={setReplyAuthor}
        onReplyMessageChange={setReplyMessage}
        onReplyStatusUpdateChange={setReplyStatusUpdate}
        onSubmitReply={handleAddThreadMessage}
        onOpenRespond={rfi => {
          setActiveRfi(null);
          handleOpenRespondModal(rfi);
        }}
        onOpenEdit={rfi => {
          setActiveRfi(null);
          setEditRfiError(null);
          setEditingRfiDraft({ ...rfi, type: 'RFI' });
        }}
        onPreviewPdf={(url, name) => {
          setPdfPreviewUrl(url);
          setPdfPreviewTitle(name);
        }}
        onClose={() => setActiveRfi(null)}
      />

      <RfiNewModal
        isOpen={isNewRfiModalOpen}
        form={newRfiForm}
        error={newRfiError}
        onChange={setNewRfiForm}
        onClearError={() => setNewRfiError(null)}
        onAttachFiles={e => {
          const valid = validateFiles(e.target.files, false);
          e.target.value = '';
          if (valid.length === 0) return;
          const added = buildAttachments(valid);
          setNewRfiForm(prev => {
            const nextAtts = [...(prev.attachments || []), ...added];
            return { ...prev, attachments: nextAtts, attachmentsCount: nextAtts.length };
          });
        }}
        onRemoveAttachment={id =>
          setNewRfiForm(prev => {
            const next = (prev.attachments || []).filter(a => a.id !== id);
            return { ...prev, attachments: next, attachmentsCount: next.length };
          })
        }
        onSave={handleSaveNewRfi}
        onClose={() => setIsNewRfiModalOpen(false)}
      />

      <RfiRespondModal
        rfi={respondingRfi}
        form={responseForm}
        onChange={setResponseForm}
        onSubmit={handleSubmitResponse}
        onClose={() => setRespondingRfi(null)}
      />

      <RfiEditModal
        draft={editingRfiDraft}
        error={editRfiError}
        canApprove={isSupervisionConsultantApprover}
        currentUserObj={currentUserObj}
        consultant={consultant}
        onChange={setEditingRfiDraft}
        onClearError={() => setEditRfiError(null)}
        onAddPdf={e => {
          const valid = validateFiles(e.target.files, true);
          e.target.value = '';
          if (valid.length === 0) return;
          const added = buildAttachments(valid);
          setEditingRfiDraft(prev => {
            if (!prev) return null;
            const nextAtts = [...(prev.attachments || []), ...added];
            return { ...prev, attachments: nextAtts, attachmentsCount: nextAtts.length };
          });
        }}
        onRemovePdf={attId =>
          setEditingRfiDraft(prev => {
            if (!prev) return null;
            const nextAtts = (prev.attachments || []).filter(a => a.id !== attId);
            return { ...prev, attachments: nextAtts, attachmentsCount: nextAtts.length };
          })
        }
        onPreviewPdf={(url, name) => {
          setPdfPreviewUrl(url);
          setPdfPreviewTitle(name);
        }}
        onSave={handleSaveEditDraft}
        onClose={() => setEditingRfiDraft(null)}
      />

      <RfiBulkStatusModal
        isOpen={isBulkModalOpen}
        selectedRfis={selectedRfiObjects}
        targetStatus={bulkTargetStatus}
        directiveNote={bulkDirectiveNote}
        costImpact={bulkCostImpact}
        scheduleImpact={bulkScheduleImpact}
        onTargetStatusChange={setBulkTargetStatus}
        onDirectiveNoteChange={setBulkDirectiveNote}
        onCostImpactChange={setBulkCostImpact}
        onScheduleImpactChange={setBulkScheduleImpact}
        onRemoveFromSelection={toggleSelectRfi}
        onApply={() =>
          executeBulkStatusChange(bulkTargetStatus, bulkDirectiveNote, bulkCostImpact, bulkScheduleImpact)
        }
        onClose={() => setIsBulkModalOpen(false)}
      />

      <RfiAttachmentsModal
        rfi={activeAttachmentModalRfi}
        canEdit={canManageAttachments}
        onUploadPdf={handleDirectPdfUpload}
        onRemoveAttachment={handleRemoveAttachment}
        onPreviewPdf={(url, name) => {
          setPdfPreviewUrl(url);
          setPdfPreviewTitle(name);
        }}
        onClose={() => setActiveAttachmentModalRfi(null)}
      />

      <RfiPdfPreviewModal
        url={pdfPreviewUrl}
        title={pdfPreviewTitle}
        onClose={() => {
          setPdfPreviewUrl(null);
          setPdfPreviewTitle('');
        }}
      />

      <SubmittalConfirmModal dialog={confirmDialog} onCancel={() => setConfirmDialog(null)} />
    </div>
  );
}
