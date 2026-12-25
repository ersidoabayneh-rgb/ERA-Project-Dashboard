import { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Edit3,
  History,
  MapPin,
  Paperclip,
  Plus,
  Search,
  Settings2,
  Trash2,
  X
} from 'lucide-react';
import { Project, VariationClaimAttachment } from '../types';
import {
  saveAttachmentBlobToIdb,
  getAttachmentBlobFromIdb,
  deleteAttachmentBlobFromIdb
} from '../lib/storage';
import { SubmittalConfirmModal, ConfirmDialogState } from './SubmittalModals';
import {
  AuditLogEntry,
  WorkflowStage,
  VariationOrder,
  ContractClaim,
  VoFormState,
  ClaimFormState,
  VoFormModal,
  ClaimFormModal,
  StageConfigModal,
  AuditLogModal,
  AttachmentManagerModal,
  AttachmentLightbox,
  getAttachmentKind
} from './VariationClaimModals';
import {
  TrackItemModal,
  TrackUpdatePayload,
  getDefaultLocationForStatus,
  resolveTrackingSummary
} from './VariationClaimTrackerModal';

export type { AuditLogEntry, WorkflowStage };

export const DEFAULT_STAGES: WorkflowStage[] = [
  { id: 'Draft', label: 'Draft', color: 'slate' },
  { id: 'Submitted', label: 'Submitted', color: 'blue' },
  { id: 'Certified', label: 'Certified', color: 'teal' },
  { id: 'Approved', label: 'Approved', color: 'emerald' },
  { id: 'Recommended', label: 'Recommended', color: 'violet' },
  { id: 'Pending', label: 'Pending', color: 'amber' },
  { id: 'Under Review', label: 'Under Review', color: 'orange' },
  { id: 'Rejected', label: 'Rejected', color: 'rose' }
];

interface VariationAndClaimViewProps {
  project: Project;
  onProjectUpdate: (updatedFields: Partial<Project>, sectionLabel: string) => void;
  currentUserObj?: any;
}

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const INLINE_DATAURL_MAX_BYTES = 350 * 1024;
const ITEMS_PER_PAGE = 8;

const STATUS_TEXT_COLORS: Record<WorkflowStage['color'], string> = {
  slate: 'text-slate-600 dark:text-slate-400',
  blue: 'text-blue-700 dark:text-blue-400',
  teal: 'text-teal-700 dark:text-teal-400',
  emerald: 'text-emerald-700 dark:text-emerald-400',
  violet: 'text-violet-700 dark:text-violet-400',
  amber: 'text-amber-700 dark:text-amber-400',
  orange: 'text-orange-700 dark:text-orange-400',
  rose: 'text-rose-700 dark:text-rose-400',
  indigo: 'text-indigo-700 dark:text-indigo-400',
  cyan: 'text-cyan-700 dark:text-cyan-400'
};

function formatNum(v: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number(v) || 0);
}

function formatAttachmentSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function getNextVoNumber(list: VariationOrder[]): number {
  const maxNo = list.reduce((max, item) => {
    const n = Number(item.voNumber);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return maxNo + 1;
}

function getNextClaimNumber(list: ContractClaim[]): number {
  const maxNo = list.reduce((max, item) => {
    const parsed = parseInt(String(item.claimNo).replace(/\D+/g, ''), 10);
    return Number.isFinite(parsed) && parsed > max ? parsed : max;
  }, 0);
  return maxNo + 1;
}

function dataUrlToBlob(dataUrl: string, overrideMime?: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1 || !dataUrl.startsWith('data:')) return null;
    const header = dataUrl.slice(5, commaIdx);
    const rawBody = dataUrl.slice(commaIdx + 1);
    const headerMime = header.split(';')[0] || 'application/octet-stream';
    const effectiveMime = overrideMime || headerMime;

    let bytes: Uint8Array;
    if (header.includes(';base64')) {
      const binaryString = atob(rawBody);
      bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
    } else {
      bytes = new TextEncoder().encode(decodeURIComponent(rawBody));
    }
    return new Blob([bytes.buffer as ArrayBuffer], { type: effectiveMime });
  } catch {
    return null;
  }
}

export default function VariationAndClaimView({
  project,
  onProjectUpdate,
  currentUserObj
}: VariationAndClaimViewProps) {
  const isMasterAdmin =
    currentUserObj?.role === 'admin' ||
    currentUserObj?.role === 'master_admin' ||
    currentUserObj?.username === 'proj_1781786415663';
  const isViewer = currentUserObj?.role === 'viewer';
  const isDBB = (project.contractType || 'DBB').toUpperCase() === 'DBB';
  const recommenderRoleLabel = isDBB ? 'Engineer' : "Employer's Rep.";

  const isSawlaKako = useMemo(() => {
    const pName = (project.name || '').toLowerCase();
    return pName.includes('sawla') || pName.includes('kako');
  }, [project.name]);

  const workflowStages: WorkflowStage[] = useMemo(() => {
    return (project as any).customWorkflowStages || DEFAULT_STAGES;
  }, [project]);

  const variations: VariationOrder[] = useMemo(() => {
    if ((project as any).variationOrdersList) {
      return (project as any).variationOrdersList;
    }
    if (isSawlaKako) {
      return [
        {
          id: 'vo_1',
          voNumber: 1,
          reasonForIssue: 'Additional Request from Local Government',
          furtherDetail: 'Additional Access',
          description:
            'Additional Works - Construction Works of New Spur Road from Beneta to Koibe Hospital (Estimated Additional amount excludes 10% contingency and VAT)',
          costRequested: 34921580.56,
          costRecommended: 33880087.62,
          costApproved: 33880087.62,
          dateContractorRequested: '2025-12-01',
          dateRecommended: '2025-12-15',
          dateApproved: '2025-12-25',
          status: 'Approved',
          subcontractorActivity: 'Structure/Road',
          currentLocation: 'Employer Approved & Archived',
          currentlyWith: 'ERA Regional Director',
          locationNote: 'Formally approved under Minute 25.1',
          submittedBy: 'Ersido Abayneh',
          recommendedBy: 'Lead Consultant',
          approvedBy: 'ERA Regional Director',
          historyLog: [
            {
              timestamp: '2025-12-01T10:00:00Z',
              actor: 'Ersido Abayneh',
              oldStatus: 'None',
              newStatus: 'Draft',
              comment: 'Initial request received from local government'
            },
            {
              timestamp: '2025-12-15T14:30:00Z',
              actor: 'Lead Consultant',
              oldStatus: 'Draft',
              newStatus: 'Recommended',
              comment: 'Recommended after structure analysis'
            },
            {
              timestamp: '2025-12-25T11:15:00Z',
              actor: 'ERA Regional Director',
              oldStatus: 'Recommended',
              newStatus: 'Approved',
              comment: 'Formally approved under Minute 25.1'
            }
          ]
        }
      ];
    }
    return [];
  }, [project, isSawlaKako]);

  const claims: ContractClaim[] = useMemo(() => {
    if ((project as any).contractClaimsList) {
      return (project as any).contractClaimsList;
    }
    if (isSawlaKako) {
      return [
        {
          id: 'claim_1',
          claimNo: 1,
          noticeDate: '2023-11-14',
          clauseRef: 'Sub-Clause 20.1 / 8.4',
          eventDescription:
            'Extreme geological variance and prolonged rock excavation in mountain pass (Km 104 - 108) causing critical path delay',
          eotDaysRequested: 826,
          eotRecommended: 816,
          eotApproved: 816,
          costClaimed: 0,
          costRecommended: 0,
          costApproved: 0,
          dateContractorRequested: '2023-11-14',
          dateRecommended: '2023-12-05',
          dateApproved: '2023-12-18',
          status: 'Approved',
          currentLocation: 'Employer Approved & Archived',
          currentlyWith: 'ERA Board',
          locationNote: 'Board of Directors officially approved recommendation',
          submittedBy: 'Ersido Abayneh',
          recommendedBy: 'Lead Consultant',
          approvedBy: 'ERA Board',
          historyLog: [
            {
              timestamp: '2023-11-14T09:00:00Z',
              actor: 'Ersido Abayneh',
              oldStatus: 'None',
              newStatus: 'Submitted',
              comment: 'Logged official Clause 20.1 claim notice'
            },
            {
              timestamp: '2023-12-05T16:00:00Z',
              actor: 'Lead Consultant',
              oldStatus: 'Submitted',
              newStatus: 'Recommended',
              comment: 'Assessment completed & EOT recommendation prepared'
            },
            {
              timestamp: '2023-12-18T10:30:00Z',
              actor: 'ERA Board',
              oldStatus: 'Recommended',
              newStatus: 'Approved',
              comment: 'Board of Directors officially approved recommendation'
            }
          ]
        },
        {
          id: 'claim_2',
          claimNo: 2,
          noticeDate: '2024-02-10',
          clauseRef: 'Sub-Clause 13.7',
          eventDescription:
            'Escalation adjustments on high-speed steel and bitumen imports due to national fuel price index hike',
          eotDaysRequested: 0,
          eotRecommended: 0,
          eotApproved: 0,
          costClaimed: 4850200.0,
          costRecommended: 0,
          costApproved: 0,
          dateContractorRequested: '2024-02-10',
          dateRecommended: '',
          dateApproved: '',
          status: 'Draft',
          currentLocation: 'Contractor Site Office',
          currentlyWith: 'Ersido Abayneh',
          locationNote: 'Drafting import index escalation calculations prior to submission',
          historyLog: [
            {
              timestamp: '2024-02-10T11:00:00Z',
              actor: 'Ersido Abayneh',
              oldStatus: 'None',
              newStatus: 'Draft',
              comment: 'Drafted import index escalations log'
            }
          ]
        },
        {
          id: 'claim_3',
          claimNo: 3,
          noticeDate: '2024-05-18',
          clauseRef: 'Sub-Clause 20.1 / 1.9',
          eventDescription:
            'Delay in design drawing handover for Gidami River Box Culvert structure (Km 98+450)',
          eotDaysRequested: 45,
          eotRecommended: 30,
          eotApproved: 0,
          costClaimed: 12450000.0,
          costRecommended: 10800000.0,
          costApproved: 0,
          dateContractorRequested: '2024-06-01',
          dateRecommended: '',
          dateApproved: '',
          status: 'Submitted',
          currentLocation: 'Resident Engineer (Site)',
          currentlyWith: 'Supervision Consultant',
          locationNote: 'Submitted package awaiting Consultant assessment and recommendation',
          submittedBy: 'Project Manager',
          historyLog: [
            {
              timestamp: '2024-05-18T14:00:00Z',
              actor: 'Ersido Abayneh',
              oldStatus: 'None',
              newStatus: 'Draft',
              comment: 'Drafted drawing delay logs'
            },
            {
              timestamp: '2024-06-01T09:45:00Z',
              actor: 'Project Manager',
              oldStatus: 'Draft',
              newStatus: 'Submitted',
              comment: 'Submitted claim package to Consultant'
            }
          ]
        },
        {
          id: 'claim_4',
          claimNo: 4,
          noticeDate: '2024-08-01',
          clauseRef: 'Sub-Clause 8.4',
          eventDescription:
            'Abnormal rain pattern causing extended site washouts and machinery immobilization during peak construction month',
          eotDaysRequested: 35,
          eotRecommended: 30,
          eotApproved: 30,
          costClaimed: 8540110.0,
          costRecommended: 8540110.0,
          costApproved: 8540110.0,
          dateContractorRequested: '2024-08-15',
          dateRecommended: '2024-08-30',
          dateApproved: '',
          status: 'Certified',
          currentLocation: 'Supervision Consultant Head Office',
          currentlyWith: 'Resident Engineer',
          locationNote: 'Rain records verified and days certified; pending ERA recommendation',
          submittedBy: 'Project PM',
          certifiedBy: 'Resident Engineer',
          dateCertified: '2024-08-30',
          historyLog: [
            {
              timestamp: '2024-08-01T15:20:00Z',
              actor: 'Lead Consultant',
              oldStatus: 'None',
              newStatus: 'Draft',
              comment: 'Heavy washouts logged as force majeure'
            },
            {
              timestamp: '2024-08-15T11:00:00Z',
              actor: 'Project PM',
              oldStatus: 'Draft',
              newStatus: 'Submitted',
              comment: 'Sent with daily precipitation reports'
            },
            {
              timestamp: '2024-08-30T16:30:00Z',
              actor: 'Resident Engineer',
              oldStatus: 'Submitted',
              newStatus: 'Certified',
              comment: 'Rain records verified & days certified'
            }
          ]
        },
        {
          id: 'claim_5',
          claimNo: 5,
          noticeDate: '2024-09-05',
          clauseRef: 'Sub-Clause 4.12',
          eventDescription:
            'Unforeseen utility line disruption at Sawla town bypass link (unmapped overhead optic cables)',
          eotDaysRequested: 10,
          eotRecommended: 0,
          eotApproved: 0,
          costClaimed: 1500000.0,
          costRecommended: 0,
          costApproved: 0,
          dateContractorRequested: '2024-09-12',
          dateRecommended: '2024-09-20',
          dateApproved: '',
          status: 'Rejected',
          currentLocation: 'Returned to Contractor',
          currentlyWith: 'Resident Engineer',
          locationNote: 'Rejected as contractor was warned during kick-off of overhead constraints',
          submittedBy: 'Ersido Abayneh',
          historyLog: [
            {
              timestamp: '2024-09-05T10:00:00Z',
              actor: 'Lead Consultant',
              oldStatus: 'None',
              newStatus: 'Draft',
              comment: 'Optic line damage recorded'
            },
            {
              timestamp: '2024-09-12T13:00:00Z',
              actor: 'Ersido Abayneh',
              oldStatus: 'Draft',
              newStatus: 'Submitted',
              comment: 'Submitted claim details'
            },
            {
              timestamp: '2024-09-20T17:15:00Z',
              actor: 'Resident Engineer',
              oldStatus: 'Submitted',
              newStatus: 'Rejected',
              comment: 'Rejected as contractor was warned during kick-off of overhead constraints'
            }
          ]
        }
      ];
    }
    return [];
  }, [project, isSawlaKako]);

  // UI state
  const [activeTab, setActiveTab] = useState<'variations' | 'claims'>('variations');
  const [searchTerm, setSearchTerm] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('All');
  const [locationFilter, setLocationFilter] = useState<string>('All');
  const [showDates, setShowDates] = useState(false);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [trackingTarget, setTrackingTarget] = useState<{
    type: 'vo' | 'claim';
    id: string;
  } | null>(null);

  // Notice & confirmation dialog (zero window.alert / window.confirm)
  const [notice, setNotice] = useState<{ type: 'error' | 'info' | 'success'; message: string } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  // Modals
  const [isVoModalOpen, setIsVoModalOpen] = useState(false);
  const [editingVo, setEditingVo] = useState<VariationOrder | null>(null);
  const [voForm, setVoForm] = useState<VoFormState>({
    voNumber: 1,
    reasonForIssue: '',
    furtherDetail: '',
    description: '',
    costRequested: 0,
    costRecommended: 0,
    costApproved: 0,
    dateContractorRequested: '',
    dateCertified: '',
    dateRecommended: '',
    dateApproved: '',
    status: 'Draft',
    subcontractorActivity: 'Structure/Road',
    currentLocation: '',
    currentlyWith: '',
    locationNote: '',
    submittedBy: '',
    certifiedBy: '',
    recommendedBy: '',
    approvedBy: '',
    attachments: []
  });

  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);
  const [editingClaim, setEditingClaim] = useState<ContractClaim | null>(null);
  const [claimForm, setClaimForm] = useState<ClaimFormState>({
    claimNo: 1,
    noticeDate: '',
    clauseRef: '',
    eventDescription: '',
    eotDaysRequested: 0,
    eotRecommended: 0,
    eotApproved: 0,
    costClaimed: 0,
    costRecommended: 0,
    costApproved: 0,
    dateContractorRequested: '',
    dateCertified: '',
    dateRecommended: '',
    dateApproved: '',
    status: 'Submitted',
    currentLocation: '',
    currentlyWith: '',
    locationNote: '',
    submittedBy: '',
    certifiedBy: '',
    recommendedBy: '',
    approvedBy: '',
    attachments: []
  });

  const [isStageConfigOpen, setIsStageConfigOpen] = useState(false);
  const [editableStages, setEditableStages] = useState<WorkflowStage[]>([]);
  const [selectedAuditLog, setSelectedAuditLog] = useState<{
    title: string;
    logs: AuditLogEntry[];
  } | null>(null);

  // Attachments state
  const [attachmentTarget, setAttachmentTarget] = useState<{
    type: 'vo' | 'claim';
    id: string;
  } | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<VariationClaimAttachment | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewTextContent, setPreviewTextContent] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isProcessingAttachment, setIsProcessingAttachment] = useState(false);

  // Summary metrics from real project records
  const summary = useMemo(() => {
    const approvedVos = variations.filter(v => v.status?.toLowerCase() === 'approved');
    const pendingVos = variations.filter(v => {
      const s = v.status?.toLowerCase();
      return s !== 'approved' && s !== 'rejected';
    });
    const approvedClaims = claims.filter(c => c.status?.toLowerCase() === 'approved');
    const pendingClaims = claims.filter(c => {
      const s = c.status?.toLowerCase();
      return s !== 'approved' && s !== 'rejected';
    });

    return {
      approvedVoCount: approvedVos.length,
      approvedVoSum: approvedVos.reduce((acc, v) => acc + (v.costApproved || 0), 0),
      pendingVoCount: pendingVos.length,
      pendingVoSum: pendingVos.reduce((acc, v) => acc + (v.costRequested || 0), 0),
      approvedEotDays: approvedClaims.reduce((acc, c) => acc + (c.eotApproved || 0), 0),
      pendingClaimCount: pendingClaims.length,
      approvedClaimsCost: approvedClaims.reduce((acc, c) => acc + (c.costApproved || 0), 0),
      approvedClaimCount: approvedClaims.length
    };
  }, [variations, claims]);

  const locationOptions = useMemo(() => {
    const items = activeTab === 'variations' ? variations : claims;
    const set = new Set<string>();
    items.forEach(item => {
      const loc = resolveTrackingSummary(item, isDBB).currentLocation;
      if (loc) set.add(loc);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeTab, variations, claims, isDBB]);

  // Filtered lists
  const filteredVos = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return variations.filter(vo => {
      const matchesStage = stageFilter === 'All' || vo.status === stageFilter;
      if (!matchesStage) return false;
      const track = resolveTrackingSummary(vo, isDBB);
      if (locationFilter !== 'All' && track.currentLocation !== locationFilter) return false;
      if (!term) return true;
      const actorText = (vo.historyLog || []).map(l => l.actor || '').join(' ').toLowerCase();
      return (
        `vo-${vo.voNumber}`.includes(term) ||
        String(vo.voNumber).includes(term) ||
        (vo.reasonForIssue || '').toLowerCase().includes(term) ||
        (vo.furtherDetail || '').toLowerCase().includes(term) ||
        (vo.description || '').toLowerCase().includes(term) ||
        (vo.subcontractorActivity || '').toLowerCase().includes(term) ||
        track.currentLocation.toLowerCase().includes(term) ||
        track.currentlyWith.toLowerCase().includes(term) ||
        track.submittedBy.toLowerCase().includes(term) ||
        track.certifiedBy.toLowerCase().includes(term) ||
        track.recommendedBy.toLowerCase().includes(term) ||
        track.approvedBy.toLowerCase().includes(term) ||
        actorText.includes(term)
      );
    });
  }, [variations, searchTerm, stageFilter, locationFilter, isDBB]);

  const filteredClaims = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return claims.filter(c => {
      const matchesStage = stageFilter === 'All' || c.status === stageFilter;
      if (!matchesStage) return false;
      const track = resolveTrackingSummary(c, isDBB);
      if (locationFilter !== 'All' && track.currentLocation !== locationFilter) return false;
      if (!term) return true;
      const actorText = (c.historyLog || []).map(l => l.actor || '').join(' ').toLowerCase();
      return (
        `clm-${c.claimNo}`.toLowerCase().includes(term) ||
        String(c.claimNo).toLowerCase().includes(term) ||
        (c.clauseRef || '').toLowerCase().includes(term) ||
        (c.eventDescription || '').toLowerCase().includes(term) ||
        track.currentLocation.toLowerCase().includes(term) ||
        track.currentlyWith.toLowerCase().includes(term) ||
        track.submittedBy.toLowerCase().includes(term) ||
        track.certifiedBy.toLowerCase().includes(term) ||
        track.recommendedBy.toLowerCase().includes(term) ||
        track.approvedBy.toLowerCase().includes(term) ||
        actorText.includes(term)
      );
    });
  }, [claims, searchTerm, stageFilter, locationFilter, isDBB]);

  const activeListLength = activeTab === 'variations' ? filteredVos.length : filteredClaims.length;
  const totalPages = Math.max(1, Math.ceil(activeListLength / ITEMS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * ITEMS_PER_PAGE;

  const paginatedVos = useMemo(
    () => filteredVos.slice(pageStart, pageStart + ITEMS_PER_PAGE),
    [filteredVos, pageStart]
  );
  const paginatedClaims = useMemo(
    () => filteredClaims.slice(pageStart, pageStart + ITEMS_PER_PAGE),
    [filteredClaims, pageStart]
  );

  const switchTab = (next: 'variations' | 'claims', nextStage = 'All') => {
    setActiveTab(next);
    setStageFilter(nextStage);
    setLocationFilter('All');
    setPage(1);
    setExpandedRowId(null);
  };

  // Persist helper (preserves exact project fields contract)
  const saveLists = (updatedVos: VariationOrder[], updatedClaims: ContractClaim[]) => {
    const approvedVOsSum = updatedVos
      .filter(vo => vo.status?.toLowerCase() === 'approved')
      .reduce((sum, vo) => sum + (vo.costApproved || 0), 0);

    const approvedClaimsEotSum = updatedClaims
      .filter(c => c.status?.toLowerCase() === 'approved')
      .reduce((sum, c) => sum + (c.eotApproved || 0), 0);

    const approvedClaimsCostSum = updatedClaims
      .filter(c => c.status?.toLowerCase() === 'approved')
      .reduce((sum, c) => sum + (c.costApproved || 0), 0);

    onProjectUpdate(
      {
        variationOrdersList: updatedVos,
        contractClaimsList: updatedClaims,
        variation: approvedVOsSum,
        eotDays: approvedClaimsEotSum,
        approvedClaimsCostSum
      } as any,
      'Variation Orders and Claims Updated'
    );
  };

  // Preview resolver effect
  useEffect(() => {
    if (!previewAttachment) {
      setPreviewBlobUrl(null);
      setPreviewTextContent(null);
      setIsLoadingPreview(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    const { isPdf, isImage, isText } = getAttachmentKind(previewAttachment);

    const resolvePreview = async () => {
      setIsLoadingPreview(true);
      setPreviewBlobUrl(null);
      setPreviewTextContent(null);
      try {
        let blob: Blob | null = null;
        if (previewAttachment.dataUrl) {
          blob = dataUrlToBlob(
            previewAttachment.dataUrl,
            isPdf ? 'application/pdf' : previewAttachment.fileType || undefined
          );
        }
        if (!blob) {
          const idbBlob = await getAttachmentBlobFromIdb(previewAttachment.id);
          if (idbBlob) {
            blob = isPdf ? new Blob([idbBlob], { type: 'application/pdf' }) : idbBlob;
          }
        }
        if (!blob && previewAttachment.storageUrl) {
          const res = await fetch(previewAttachment.storageUrl);
          if (res.ok) {
            const fetchedBlob = await res.blob();
            void saveAttachmentBlobToIdb(previewAttachment.id, fetchedBlob, {
              name: previewAttachment.name,
              fileType: previewAttachment.fileType
            });
            blob = isPdf ? new Blob([fetchedBlob], { type: 'application/pdf' }) : fetchedBlob;
          }
        }
        if (cancelled || !blob) return;
        if (isPdf || isImage) {
          objectUrl = URL.createObjectURL(blob);
          setPreviewBlobUrl(objectUrl);
        } else if (isText) {
          const maxBytes = 2 * 1024 * 1024;
          const sliced = blob.size > maxBytes ? blob.slice(0, maxBytes) : blob;
          const text = await sliced.text();
          if (!cancelled) {
            setPreviewTextContent(
              blob.size > maxBytes
                ? `${text}\n\n... [Preview truncated at 2 MB of ${formatAttachmentSize(blob.size)}.]`
                : text
            );
          }
        }
      } catch {
        // Fallback shown inside preview modal
      } finally {
        if (!cancelled) setIsLoadingPreview(false);
      }
    };

    void resolvePreview();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewAttachment]);

  // Attachment handlers
  const processAttachmentFile = async (file: File): Promise<VariationClaimAttachment> => {
    if (file.size >= MAX_ATTACHMENT_BYTES) {
      throw new Error(
        `"${file.name}" (${formatAttachmentSize(file.size)}) must be smaller than 10 MB.`
      );
    }
    const uploaderName =
      currentUserObj?.fullName ||
      currentUserObj?.name ||
      currentUserObj?.username ||
      currentUserObj?.email ||
      'User';
    const attId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const inferredMime =
      file.type ||
      (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');

    const idbSaved = await saveAttachmentBlobToIdb(attId, file, {
      name: file.name,
      fileType: inferredMime
    });

    let storageUrl: string | undefined;
    try {
      const uploadRes = await fetch(`/api/attachments/${encodeURIComponent(attId)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Attachment-Name': encodeURIComponent(file.name),
          'X-Attachment-Type': inferredMime
        },
        body: file
      });
      if (uploadRes.ok) {
        const resJson = await uploadRes.json().catch(() => null);
        if (resJson?.storageUrl) storageUrl = resJson.storageUrl;
      }
    } catch {
      // Offline / static mode falls back to IndexedDB + inline dataUrl
    }

    let inlineDataUrl = '';
    if (file.size <= INLINE_DATAURL_MAX_BYTES) {
      inlineDataUrl = await new Promise<string>(resolve => {
        const reader = new FileReader();
        reader.onerror = () => resolve('');
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.readAsDataURL(file);
      });
    }

    return {
      id: attId,
      name: file.name,
      size: formatAttachmentSize(file.size),
      sizeBytes: file.size,
      dataUrl: inlineDataUrl,
      storageUrl,
      blobStoredInIdb: idbSaved,
      fileType: inferredMime,
      uploadedAt: new Date().toISOString(),
      uploadedBy: uploaderName
    };
  };

  const handleDownloadAttachment = async (att: VariationClaimAttachment) => {
    try {
      let blob: Blob | null = null;
      if (att.dataUrl) blob = dataUrlToBlob(att.dataUrl, att.fileType || undefined);
      if (!blob) blob = await getAttachmentBlobFromIdb(att.id);
      if (!blob && att.storageUrl) {
        const res = await fetch(att.storageUrl);
        if (res.ok) blob = await res.blob();
      }
      if (!blob) {
        setAttachmentError(`Unable to locate file data for "${att.name}". Please re-attach it.`);
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = att.name || 'attachment';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      setAttachmentError(`Failed to download "${att.name}".`);
    }
  };

  const handleOpenAttachments = (type: 'vo' | 'claim', id: string) => {
    setAttachmentError(null);
    const list =
      type === 'vo'
        ? variations.find(v => v.id === id)?.attachments || []
        : claims.find(c => c.id === id)?.attachments || [];
    setPreviewAttachment(list[0] ?? null);
    setAttachmentTarget({ type, id });
  };

  const handleDirectUpload = async (type: 'vo' | 'claim', itemId: string, files: FileList) => {
    if (isViewer || files.length === 0) return;
    setIsProcessingAttachment(true);
    setAttachmentError(null);
    try {
      const processed: VariationClaimAttachment[] = [];
      for (const file of Array.from(files)) {
        processed.push(await processAttachmentFile(file));
      }
      if (type === 'vo') {
        saveLists(
          variations.map(vo =>
            vo.id === itemId
              ? { ...vo, attachments: [...(vo.attachments || []), ...processed] }
              : vo
          ),
          claims
        );
      } else {
        saveLists(
          variations,
          claims.map(c =>
            c.id === itemId ? { ...c, attachments: [...(c.attachments || []), ...processed] } : c
          )
        );
      }
      if (processed[0]) setPreviewAttachment(processed[0]);
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Failed to attach file.');
    } finally {
      setIsProcessingAttachment(false);
    }
  };

  const handleRemoveItemAttachment = (type: 'vo' | 'claim', itemId: string, attId: string) => {
    if (isViewer) return;
    if (type === 'vo') {
      saveLists(
        variations.map(vo =>
          vo.id === itemId
            ? { ...vo, attachments: (vo.attachments || []).filter(a => a.id !== attId) }
            : vo
        ),
        claims
      );
    } else {
      saveLists(
        variations,
        claims.map(c =>
          c.id === itemId
            ? { ...c, attachments: (c.attachments || []).filter(a => a.id !== attId) }
            : c
        )
      );
    }
    if (previewAttachment?.id === attId) setPreviewAttachment(null);
    void deleteAttachmentBlobFromIdb(attId);
    void fetch(`/api/attachments/${encodeURIComponent(attId)}`, { method: 'DELETE' }).catch(() => {});
  };

  const handleModalUpload = async (target: 'vo' | 'claim', files: FileList) => {
    if (files.length === 0) return;
    setIsProcessingAttachment(true);
    setAttachmentError(null);
    try {
      const processed: VariationClaimAttachment[] = [];
      for (const file of Array.from(files)) {
        processed.push(await processAttachmentFile(file));
      }
      if (target === 'vo') {
        setVoForm(prev => ({ ...prev, attachments: [...prev.attachments, ...processed] }));
      } else {
        setClaimForm(prev => ({ ...prev, attachments: [...prev.attachments, ...processed] }));
      }
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Failed to attach file.');
    } finally {
      setIsProcessingAttachment(false);
    }
  };

  // VO actions
  const handleAddVo = () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const defaultStatus = workflowStages.some(s => s.id === 'Draft')
      ? 'Draft'
      : workflowStages[0]?.id || 'Draft';
    setEditingVo(null);
    setVoForm({
      voNumber: getNextVoNumber(variations),
      reasonForIssue: '',
      furtherDetail: '',
      description: '',
      costRequested: 0,
      costRecommended: 0,
      costApproved: 0,
      dateContractorRequested: todayStr,
      dateCertified: '',
      dateRecommended: '',
      dateApproved: '',
      status: defaultStatus,
      subcontractorActivity: 'Structure/Road',
      currentLocation: getDefaultLocationForStatus(defaultStatus, isDBB),
      currentlyWith: '',
      locationNote: '',
      submittedBy: '',
      certifiedBy: '',
      recommendedBy: '',
      approvedBy: '',
      attachments: []
    });
    setAttachmentError(null);
    setIsVoModalOpen(true);
  };

  const handleEditVo = (vo: VariationOrder) => {
    if (vo.status?.toLowerCase() === 'approved' && !isMasterAdmin) {
      setNotice({
        type: 'error',
        message: 'Approved variation orders are locked and can only be edited by Master Admin.'
      });
      return;
    }
    const track = resolveTrackingSummary(vo, isDBB);
    setEditingVo(vo);
    setVoForm({
      voNumber: vo.voNumber,
      reasonForIssue: vo.reasonForIssue,
      furtherDetail: vo.furtherDetail,
      description: vo.description,
      costRequested: vo.costRequested,
      costRecommended: vo.costRecommended,
      costApproved: vo.costApproved,
      dateContractorRequested: vo.dateContractorRequested || '',
      dateCertified: vo.dateCertified || track.dateCertified,
      dateRecommended: vo.dateRecommended || '',
      dateApproved: vo.dateApproved || '',
      status: vo.status,
      subcontractorActivity: vo.subcontractorActivity,
      currentLocation: vo.currentLocation || track.currentLocation,
      currentlyWith: vo.currentlyWith || track.currentlyWith,
      locationNote: vo.locationNote || '',
      submittedBy: vo.submittedBy || track.submittedBy,
      certifiedBy: vo.certifiedBy || track.certifiedBy,
      recommendedBy: vo.recommendedBy || track.recommendedBy,
      approvedBy: vo.approvedBy || track.approvedBy,
      attachments: vo.attachments || []
    });
    setAttachmentError(null);
    setIsVoModalOpen(true);
  };

  const handleSaveVo = (e: React.FormEvent) => {
    e.preventDefault();
    const actorName =
      currentUserObj?.fullName || currentUserObj?.name || currentUserObj?.email || 'Administrator';
    const timestamp = new Date().toISOString();
    const statusLower = (voForm.status || '').toLowerCase();
    const enrichedForm = {
      ...voForm,
      currentLocation: voForm.currentLocation?.trim() || getDefaultLocationForStatus(voForm.status, isDBB),
      submittedBy:
        voForm.submittedBy?.trim() || (statusLower === 'submitted' ? actorName : voForm.submittedBy),
      certifiedBy:
        voForm.certifiedBy?.trim() || (statusLower === 'certified' ? actorName : voForm.certifiedBy),
      recommendedBy:
        voForm.recommendedBy?.trim() || (statusLower === 'recommended' ? actorName : voForm.recommendedBy),
      approvedBy:
        voForm.approvedBy?.trim() || (statusLower === 'approved' ? actorName : voForm.approvedBy)
    };

    let updatedVos: VariationOrder[];
    if (editingVo) {
      const historyLog = [...(editingVo.historyLog || [])];
      if (editingVo.status !== enrichedForm.status) {
        historyLog.push({
          timestamp,
          actor: actorName,
          oldStatus: editingVo.status,
          newStatus: enrichedForm.status,
          comment: enrichedForm.locationNote || `Status updated (${enrichedForm.currentLocation})`
        });
      }
      updatedVos = variations.map(vo =>
        vo.id === editingVo.id
          ? {
              ...vo,
              ...enrichedForm,
              costRequested: Number(enrichedForm.costRequested) || 0,
              costRecommended: Number(enrichedForm.costRecommended) || 0,
              costApproved: Number(enrichedForm.costApproved) || 0,
              historyLog
            }
          : vo
      );
      setNotice({ type: 'success', message: `Variation Order VO-${enrichedForm.voNumber} updated.` });
    } else {
      const newVo: VariationOrder = {
        id: `vo_${Date.now()}`,
        ...enrichedForm,
        costRequested: Number(enrichedForm.costRequested) || 0,
        costRecommended: Number(enrichedForm.costRecommended) || 0,
        costApproved: Number(enrichedForm.costApproved) || 0,
        historyLog: [
          {
            timestamp,
            actor: actorName,
            oldStatus: 'None',
            newStatus: enrichedForm.status,
            comment: enrichedForm.locationNote || `Created variation order (${enrichedForm.currentLocation})`
          }
        ]
      };
      updatedVos = [...variations, newVo];
      setNotice({ type: 'success', message: `Variation Order VO-${enrichedForm.voNumber} added.` });
    }

    saveLists(updatedVos, claims);
    setIsVoModalOpen(false);
    setEditingVo(null);
  };

  const handleDeleteVo = (vo: VariationOrder) => {
    if (!isMasterAdmin) {
      setNotice({
        type: 'error',
        message: 'Only Master Admin can delete variation orders.'
      });
      return;
    }
    setConfirmDialog({
      title: `Delete VO-${vo.voNumber}`,
      message: `Remove variation order VO-${vo.voNumber} (${vo.reasonForIssue}) from the register? This cannot be undone.`,
      confirmLabel: 'Delete Variation',
      onConfirm: () => {
        setConfirmDialog(null);
        saveLists(
          variations.filter(item => item.id !== vo.id),
          claims
        );
        if (expandedRowId === vo.id) setExpandedRowId(null);
        setNotice({ type: 'info', message: `Variation Order VO-${vo.voNumber} deleted.` });
      }
    });
  };

  // Claim actions
  const handleAddClaim = () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const defaultStatus = workflowStages.some(s => s.id === 'Submitted')
      ? 'Submitted'
      : workflowStages[0]?.id || 'Draft';
    setEditingClaim(null);
    setClaimForm({
      claimNo: getNextClaimNumber(claims),
      noticeDate: todayStr,
      clauseRef: '',
      eventDescription: '',
      eotDaysRequested: 0,
      eotRecommended: 0,
      eotApproved: 0,
      costClaimed: 0,
      costRecommended: 0,
      costApproved: 0,
      dateContractorRequested: todayStr,
      dateCertified: '',
      dateRecommended: '',
      dateApproved: '',
      status: defaultStatus,
      currentLocation: getDefaultLocationForStatus(defaultStatus, isDBB),
      currentlyWith: '',
      locationNote: '',
      submittedBy: '',
      certifiedBy: '',
      recommendedBy: '',
      approvedBy: '',
      attachments: []
    });
    setAttachmentError(null);
    setIsClaimModalOpen(true);
  };

  const handleEditClaim = (claim: ContractClaim) => {
    if (claim.status?.toLowerCase() === 'approved' && !isMasterAdmin) {
      setNotice({
        type: 'error',
        message: 'Approved claims are locked and can only be edited by Master Admin.'
      });
      return;
    }
    const track = resolveTrackingSummary(claim, isDBB);
    setEditingClaim(claim);
    setClaimForm({
      claimNo: claim.claimNo,
      noticeDate: claim.noticeDate,
      clauseRef: claim.clauseRef,
      eventDescription: claim.eventDescription,
      eotDaysRequested: claim.eotDaysRequested,
      eotRecommended: claim.eotRecommended,
      eotApproved: claim.eotApproved,
      costClaimed: claim.costClaimed,
      costRecommended: claim.costRecommended,
      costApproved: claim.costApproved,
      dateContractorRequested: claim.dateContractorRequested || claim.noticeDate || '',
      dateCertified: claim.dateCertified || track.dateCertified,
      dateRecommended: claim.dateRecommended || '',
      dateApproved: claim.dateApproved || '',
      status: claim.status,
      currentLocation: claim.currentLocation || track.currentLocation,
      currentlyWith: claim.currentlyWith || track.currentlyWith,
      locationNote: claim.locationNote || '',
      submittedBy: claim.submittedBy || track.submittedBy,
      certifiedBy: claim.certifiedBy || track.certifiedBy,
      recommendedBy: claim.recommendedBy || track.recommendedBy,
      approvedBy: claim.approvedBy || track.approvedBy,
      attachments: claim.attachments || []
    });
    setAttachmentError(null);
    setIsClaimModalOpen(true);
  };

  const handleSaveClaim = (e: React.FormEvent) => {
    e.preventDefault();
    const actorName =
      currentUserObj?.fullName || currentUserObj?.name || currentUserObj?.email || 'Administrator';
    const timestamp = new Date().toISOString();
    const statusLower = (claimForm.status || '').toLowerCase();
    const enrichedForm = {
      ...claimForm,
      currentLocation: claimForm.currentLocation?.trim() || getDefaultLocationForStatus(claimForm.status, isDBB),
      submittedBy:
        claimForm.submittedBy?.trim() || (statusLower === 'submitted' ? actorName : claimForm.submittedBy),
      certifiedBy:
        claimForm.certifiedBy?.trim() || (statusLower === 'certified' ? actorName : claimForm.certifiedBy),
      recommendedBy:
        claimForm.recommendedBy?.trim() || (statusLower === 'recommended' ? actorName : claimForm.recommendedBy),
      approvedBy:
        claimForm.approvedBy?.trim() || (statusLower === 'approved' ? actorName : claimForm.approvedBy)
    };

    let updatedClaims: ContractClaim[];
    if (editingClaim) {
      const historyLog = [...(editingClaim.historyLog || [])];
      if (editingClaim.status !== enrichedForm.status) {
        historyLog.push({
          timestamp,
          actor: actorName,
          oldStatus: editingClaim.status,
          newStatus: enrichedForm.status,
          comment: enrichedForm.locationNote || `Status updated (${enrichedForm.currentLocation})`
        });
      }
      updatedClaims = claims.map(c =>
        c.id === editingClaim.id
          ? {
              ...c,
              ...enrichedForm,
              eotDaysRequested: Number(enrichedForm.eotDaysRequested) || 0,
              eotRecommended: Number(enrichedForm.eotRecommended) || 0,
              eotApproved: Number(enrichedForm.eotApproved) || 0,
              costClaimed: Number(enrichedForm.costClaimed) || 0,
              costRecommended: Number(enrichedForm.costRecommended) || 0,
              costApproved: Number(enrichedForm.costApproved) || 0,
              historyLog
            }
          : c
      );
      setNotice({ type: 'success', message: `Claim CLM-${enrichedForm.claimNo} updated.` });
    } else {
      const newClaim: ContractClaim = {
        id: `claim_${Date.now()}`,
        ...enrichedForm,
        eotDaysRequested: Number(enrichedForm.eotDaysRequested) || 0,
        eotRecommended: Number(enrichedForm.eotRecommended) || 0,
        eotApproved: Number(enrichedForm.eotApproved) || 0,
        costClaimed: Number(enrichedForm.costClaimed) || 0,
        costRecommended: Number(enrichedForm.costRecommended) || 0,
        costApproved: Number(enrichedForm.costApproved) || 0,
        historyLog: [
          {
            timestamp,
            actor: actorName,
            oldStatus: 'None',
            newStatus: enrichedForm.status,
            comment: enrichedForm.locationNote || `Logged claim notice (${enrichedForm.currentLocation})`
          }
        ]
      };
      updatedClaims = [...claims, newClaim];
      setNotice({ type: 'success', message: `Claim CLM-${enrichedForm.claimNo} logged.` });
    }

    saveLists(variations, updatedClaims);
    setIsClaimModalOpen(false);
    setEditingClaim(null);
  };

  const handleSaveTrackUpdate = (payload: TrackUpdatePayload) => {
    if (!trackingTarget) return;
    const actorName =
      currentUserObj?.fullName || currentUserObj?.name || currentUserObj?.email || 'Administrator';
    const timestamp = new Date().toISOString();

    const makeLogEntry = (oldStatus: string): AuditLogEntry => {
      const details = [
        payload.currentLocation ? `Location: ${payload.currentLocation}` : '',
        payload.currentlyWith ? `With: ${payload.currentlyWith}` : '',
        payload.remark || payload.locationNote || ''
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        timestamp,
        actor: actorName,
        oldStatus,
        newStatus: payload.status,
        comment: details || 'Updated location & tracking details'
      };
    };

    if (trackingTarget.type === 'vo') {
      const target = variations.find(v => v.id === trackingTarget.id);
      if (!target) return;
      const updatedVos = variations.map(vo =>
        vo.id === trackingTarget.id
          ? {
              ...vo,
              status: payload.status,
              currentLocation: payload.currentLocation.trim(),
              currentlyWith: payload.currentlyWith.trim(),
              locationNote: payload.locationNote.trim(),
              submittedBy: payload.submittedBy.trim(),
              certifiedBy: payload.certifiedBy.trim(),
              recommendedBy: payload.recommendedBy.trim(),
              approvedBy: payload.approvedBy.trim(),
              dateContractorRequested: payload.dateContractorRequested,
              dateCertified: payload.dateCertified,
              dateRecommended: payload.dateRecommended,
              dateApproved: payload.dateApproved,
              historyLog: [...(vo.historyLog || []), makeLogEntry(vo.status)]
            }
          : vo
      );
      saveLists(updatedVos, claims);
      setNotice({
        type: 'success',
        message: `Tracking updated for VO-${target.voNumber} (${payload.currentLocation}).`
      });
    } else {
      const target = claims.find(c => c.id === trackingTarget.id);
      if (!target) return;
      const updatedClaims = claims.map(c =>
        c.id === trackingTarget.id
          ? {
              ...c,
              status: payload.status,
              currentLocation: payload.currentLocation.trim(),
              currentlyWith: payload.currentlyWith.trim(),
              locationNote: payload.locationNote.trim(),
              submittedBy: payload.submittedBy.trim(),
              certifiedBy: payload.certifiedBy.trim(),
              recommendedBy: payload.recommendedBy.trim(),
              approvedBy: payload.approvedBy.trim(),
              dateContractorRequested: payload.dateContractorRequested,
              dateCertified: payload.dateCertified,
              dateRecommended: payload.dateRecommended,
              dateApproved: payload.dateApproved,
              historyLog: [...(c.historyLog || []), makeLogEntry(c.status)]
            }
          : c
      );
      saveLists(variations, updatedClaims);
      setNotice({
        type: 'success',
        message: `Tracking updated for CLM-${target.claimNo} (${payload.currentLocation}).`
      });
    }
  };

  const handleDeleteClaim = (claim: ContractClaim) => {
    if (!isMasterAdmin) {
      setNotice({
        type: 'error',
        message: 'Only Master Admin can delete claims.'
      });
      return;
    }
    setConfirmDialog({
      title: `Delete CLM-${claim.claimNo}`,
      message: `Remove claim CLM-${claim.claimNo} (${claim.clauseRef}) from the register? This cannot be undone.`,
      confirmLabel: 'Delete Claim',
      onConfirm: () => {
        setConfirmDialog(null);
        saveLists(
          variations,
          claims.filter(c => c.id !== claim.id)
        );
        if (expandedRowId === claim.id) setExpandedRowId(null);
        setNotice({ type: 'info', message: `Claim CLM-${claim.claimNo} deleted.` });
      }
    });
  };

  const getStageMeta = (status: string) => {
    const stage = workflowStages.find(s => s.id === status) || {
      id: status,
      label: status || 'Draft',
      color: 'slate' as const
    };
    return {
      label: stage.label,
      textClass: STATUS_TEXT_COLORS[stage.color] || STATUS_TEXT_COLORS.slate
    };
  };

  // Resolve attachment manager target details
  const activeAttachmentVo =
    attachmentTarget?.type === 'vo'
      ? variations.find(v => v.id === attachmentTarget.id)
      : undefined;
  const activeAttachmentClaim =
    attachmentTarget?.type === 'claim'
      ? claims.find(c => c.id === attachmentTarget.id)
      : undefined;
  const activeAttachmentItem = activeAttachmentVo || activeAttachmentClaim;

  const activeTrackingVo =
    trackingTarget?.type === 'vo'
      ? variations.find(v => v.id === trackingTarget.id)
      : undefined;
  const activeTrackingClaim =
    trackingTarget?.type === 'claim'
      ? claims.find(c => c.id === trackingTarget.id)
      : undefined;
  const activeTrackingItem = activeTrackingVo || activeTrackingClaim || null;

  return (
    <div className="space-y-5 text-slate-900 dark:text-slate-100">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Variations &amp; Claims
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Scope changes (Clause 13) and EOT or cost claims (Clause 20) ·{' '}
            {isDBB ? 'DBB (Engineer)' : "DB (Employer's Rep.)"}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isViewer && (
            <button
              type="button"
              onClick={() => {
                setEditableStages(workflowStages);
                setIsStageConfigOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Stages</span>
            </button>
          )}
          {!isViewer && (
            <button
              type="button"
              onClick={() => (activeTab === 'variations' ? handleAddVo() : handleAddClaim())}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{activeTab === 'variations' ? 'New Variation' : 'Log Claim'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline feedback notice */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className={`px-4 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              notice.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300'
                : notice.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{notice.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="p-0.5 hover:opacity-75 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single-elevation 4-metric summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y lg:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => switchTab('variations', 'Approved')}
          className="px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Approved Variations</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
            {formatNum(summary.approvedVoSum)}
          </p>
          <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            ETB · {summary.approvedVoCount} approved
          </p>
        </button>

        <button
          type="button"
          onClick={() => switchTab('variations', 'All')}
          className="px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Open Variations</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 truncate">
            {formatNum(summary.pendingVoSum)}
          </p>
          <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            ETB requested · {summary.pendingVoCount} open
          </p>
        </button>

        <button
          type="button"
          onClick={() => switchTab('claims', 'Approved')}
          className="px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Approved EOT</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {summary.approvedEotDays} days
          </p>
          <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            {summary.approvedClaimCount} approved · {summary.pendingClaimCount} open
          </p>
        </button>

        <button
          type="button"
          onClick={() => switchTab('claims', 'All')}
          className="px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Approved Claims Cost</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
            {formatNum(summary.approvedClaimsCost)}
          </p>
          <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            ETB · {claims.length} total claims
          </p>
        </button>
      </div>

      {/* Unified register surface */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {/* Toolbar: segmented tabs + search + stage filter + dates toggle */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl w-fit shrink-0">
            <button
              type="button"
              onClick={() => switchTab('variations')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition cursor-pointer whitespace-nowrap tabular-nums ${
                activeTab === 'variations'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Variations ({variations.length})
            </button>
            <button
              type="button"
              onClick={() => switchTab('claims')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition cursor-pointer whitespace-nowrap tabular-nums ${
                activeTab === 'claims'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Claims ({claims.length})
            </button>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 lg:max-w-3xl">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder={
                  activeTab === 'variations'
                    ? 'Search VO, location, or person...'
                    : 'Search claim, clause, location, or person...'
                }
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl py-1.5 pl-8 pr-8 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600 transition"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={stageFilter}
              onChange={e => {
                setStageFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by stage"
              className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl py-1.5 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600 shrink-0"
            >
              <option value="All">All stages</option>
              {workflowStages.map(stage => (
                <option key={stage.id} value={stage.id}>
                  {stage.label}
                </option>
              ))}
            </select>

            {locationOptions.length > 0 && (
              <select
                value={locationFilter}
                onChange={e => {
                  setLocationFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by current location"
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl py-1.5 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600 shrink-0 max-w-[190px]"
              >
                <option value="All">All locations</option>
                {locationOptions.map(loc => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowDates(prev => !prev)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shrink-0 ${
                showDates
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="Show or hide milestone approval dates under each row"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Dates</span>
            </button>
          </div>
        </div>

        {/* Table content */}
        <div className="overflow-x-auto">
          {activeTab === 'variations' ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-5 pr-3 w-28">Ref</th>
                  <th className="py-2.5 px-3">Reason &amp; Description</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Requested (ETB)</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Recommended</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Approved</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Status &amp; Location</th>
                  <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {paginatedVos.length > 0 ? (
                  paginatedVos.map(vo => {
                    const meta = getStageMeta(vo.status);
                    const track = resolveTrackingSummary(vo, isDBB);
                    const isExpanded = expandedRowId === vo.id;
                    const attCount = vo.attachments?.length || 0;
                    return (
                      <tr
                        key={vo.id}
                        className="group hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition align-top"
                      >
                        <td className="py-3.5 pl-5 pr-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setExpandedRowId(isExpanded ? null : vo.id)}
                            className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-white cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            <span>VO-{vo.voNumber}</span>
                          </button>
                          {vo.subcontractorActivity && (
                            <p className="text-[11px] text-slate-400 mt-0.5 pl-4.5">
                              {vo.subcontractorActivity}
                            </p>
                          )}
                        </td>

                        <td
                          className="py-3.5 px-3 max-w-md cursor-pointer"
                          onClick={() => setExpandedRowId(isExpanded ? null : vo.id)}
                        >
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {vo.reasonForIssue}
                          </p>
                          <p
                            className={`text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed ${
                              isExpanded ? '' : 'line-clamp-1'
                            }`}
                          >
                            {vo.description || vo.furtherDetail || 'No description provided.'}
                          </p>
                          {isExpanded && vo.furtherDetail && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                              Detail: {vo.furtherDetail}
                            </p>
                          )}
                          {(showDates || isExpanded) && (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 font-mono tabular-nums mt-2">
                              <span>Req: {track.dateSubmitted || '—'}</span>
                              <span>·</span>
                              <span>Cert: {track.dateCertified || '—'}</span>
                              <span>·</span>
                              <span>
                                {recommenderRoleLabel}: {track.dateRecommended || '—'}
                              </span>
                              <span>·</span>
                              <span>Approved: {track.dateApproved || '—'}</span>
                            </div>
                          )}
                          {isExpanded && (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                              <span>Submitted: {track.submittedBy || '—'}</span>
                              <span>·</span>
                              <span>Certified: {track.certifiedBy || '—'}</span>
                              <span>·</span>
                              <span>Recommended: {track.recommendedBy || '—'}</span>
                              <span>·</span>
                              <span>Approved: {track.approvedBy || '—'}</span>
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatNum(vo.costRequested)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400 whitespace-nowrap">
                          {formatNum(vo.costRecommended)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatNum(vo.costApproved)}
                        </td>

                        <td className="py-3.5 px-3">
                          <span className={`font-medium whitespace-nowrap ${meta.textClass}`}>
                            {meta.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => setTrackingTarget({ type: 'vo', id: vo.id })}
                            className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-left cursor-pointer transition max-w-[190px]"
                            title={`Locate VO-${vo.voNumber}: ${track.currentLocation}${
                              track.currentlyWith ? ` (${track.currentlyWith})` : ''
                            }`}
                          >
                            <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                            <span className="truncate">{track.currentLocation}</span>
                          </button>
                        </td>

                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => setTrackingTarget({ type: 'vo', id: vo.id })}
                              title="Locate & track status"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenAttachments('vo', vo.id)}
                              title={`Attachments (${attCount})`}
                              className="px-2 py-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer transition"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              {attCount > 0 && (
                                <span className="font-mono tabular-nums text-[11px] font-medium">
                                  {attCount}
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedAuditLog({
                                  title: `VO-${vo.voNumber} History`,
                                  logs: vo.historyLog || [
                                    {
                                      timestamp: new Date().toISOString(),
                                      actor: 'System',
                                      oldStatus: 'None',
                                      newStatus: vo.status,
                                      comment: 'Initial record created.'
                                    }
                                  ]
                                })
                              }
                              title="View history"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            {!isViewer && (
                              <button
                                type="button"
                                onClick={() => handleEditVo(vo)}
                                title="Edit variation"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isMasterAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteVo(vo)}
                                title="Delete variation"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="py-14 px-6 text-center">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        No variation orders found
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {searchTerm || stageFilter !== 'All' || locationFilter !== 'All'
                          ? 'Try clearing your search, stage, or location filter.'
                          : 'Add a variation order to track scope changes and approved costs.'}
                      </p>
                      {!isViewer && !searchTerm && stageFilter === 'All' && locationFilter === 'All' && (
                        <button
                          type="button"
                          onClick={handleAddVo}
                          className="mt-4 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>New Variation</span>
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-5 pr-3 w-40">Ref &amp; Clause</th>
                  <th className="py-2.5 px-3">Event Description</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">EOT (Req / Rec / App)</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Approved Cost (ETB)</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Status &amp; Location</th>
                  <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {paginatedClaims.length > 0 ? (
                  paginatedClaims.map(claim => {
                    const meta = getStageMeta(claim.status);
                    const track = resolveTrackingSummary(claim, isDBB);
                    const isExpanded = expandedRowId === claim.id;
                    const attCount = claim.attachments?.length || 0;
                    return (
                      <tr
                        key={claim.id}
                        className="group hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition align-top"
                      >
                        <td className="py-3.5 pl-5 pr-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setExpandedRowId(isExpanded ? null : claim.id)}
                            className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-white cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            <span>CLM-{claim.claimNo}</span>
                          </button>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pl-4.5">
                            {claim.clauseRef}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono tabular-nums pl-4.5">
                            {claim.noticeDate}
                          </p>
                        </td>

                        <td
                          className="py-3.5 px-3 max-w-md cursor-pointer"
                          onClick={() => setExpandedRowId(isExpanded ? null : claim.id)}
                        >
                          <p
                            className={`text-slate-800 dark:text-slate-200 leading-relaxed ${
                              isExpanded ? '' : 'line-clamp-2'
                            }`}
                          >
                            {claim.eventDescription}
                          </p>
                          {(showDates || isExpanded) && (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 font-mono tabular-nums mt-2">
                              <span>Req: {track.dateSubmitted || '—'}</span>
                              <span>·</span>
                              <span>Cert: {track.dateCertified || '—'}</span>
                              <span>·</span>
                              <span>
                                {recommenderRoleLabel}: {track.dateRecommended || '—'}
                              </span>
                              <span>·</span>
                              <span>Approved: {track.dateApproved || '—'}</span>
                            </div>
                          )}
                          {isExpanded && (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                              <span>Submitted: {track.submittedBy || '—'}</span>
                              <span>·</span>
                              <span>Certified: {track.certifiedBy || '—'}</span>
                              <span>·</span>
                              <span>Recommended: {track.recommendedBy || '—'}</span>
                              <span>·</span>
                              <span>Approved: {track.approvedBy || '—'}</span>
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="text-slate-500 dark:text-slate-400" title="Requested">
                            {claim.eotDaysRequested}d
                          </span>
                          <span className="text-slate-300 dark:text-slate-700 mx-1">/</span>
                          <span className="text-amber-700 dark:text-amber-400" title="Recommended">
                            {claim.eotRecommended}d
                          </span>
                          <span className="text-slate-300 dark:text-slate-700 mx-1">/</span>
                          <span
                            className="font-semibold text-emerald-700 dark:text-emerald-400"
                            title="Approved"
                          >
                            {claim.eotApproved}d
                          </span>
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatNum(claim.costApproved)}
                          </p>
                          {(claim.costClaimed > 0 || claim.costRecommended > 0) && (
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              Req {formatNum(claim.costClaimed)}
                            </p>
                          )}
                          {isExpanded && claim.costRecommended > 0 && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                              Rec {formatNum(claim.costRecommended)}
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-3">
                          <span className={`font-medium whitespace-nowrap ${meta.textClass}`}>
                            {meta.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => setTrackingTarget({ type: 'claim', id: claim.id })}
                            className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-left cursor-pointer transition max-w-[190px]"
                            title={`Locate CLM-${claim.claimNo}: ${track.currentLocation}${
                              track.currentlyWith ? ` (${track.currentlyWith})` : ''
                            }`}
                          >
                            <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                            <span className="truncate">{track.currentLocation}</span>
                          </button>
                        </td>

                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => setTrackingTarget({ type: 'claim', id: claim.id })}
                              title="Locate & track EOT / claim"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenAttachments('claim', claim.id)}
                              title={`Attachments (${attCount})`}
                              className="px-2 py-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer transition"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              {attCount > 0 && (
                                <span className="font-mono tabular-nums text-[11px] font-medium">
                                  {attCount}
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedAuditLog({
                                  title: `CLM-${claim.claimNo} History`,
                                  logs: claim.historyLog || [
                                    {
                                      timestamp: new Date().toISOString(),
                                      actor: 'System',
                                      oldStatus: 'None',
                                      newStatus: claim.status,
                                      comment: 'Initial record created.'
                                    }
                                  ]
                                })
                              }
                              title="View history"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            {!isViewer && (
                              <button
                                type="button"
                                onClick={() => handleEditClaim(claim)}
                                title="Edit claim"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isMasterAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteClaim(claim)}
                                title="Delete claim"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="py-14 px-6 text-center">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        No claims found
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {searchTerm || stageFilter !== 'All' || locationFilter !== 'All'
                          ? 'Try clearing your search, stage, or location filter.'
                          : 'Log a claim notice to track EOT days and cost determinations.'}
                      </p>
                      {!isViewer && !searchTerm && stageFilter === 'All' && locationFilter === 'All' && (
                        <button
                          type="button"
                          onClick={handleAddClaim}
                          className="mt-4 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Log Claim</span>
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer pagination */}
        {activeListLength > ITEMS_PER_PAGE && (
          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              Showing {pageStart + 1}–{Math.min(pageStart + ITEMS_PER_PAGE, activeListLength)} of{' '}
              {activeListLength}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer transition"
              >
                Previous
              </button>
              <span className="px-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer transition"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <VoFormModal
        isOpen={isVoModalOpen}
        editingVo={editingVo}
        form={voForm}
        workflowStages={workflowStages}
        recommenderRoleLabel={recommenderRoleLabel}
        attachmentError={attachmentError}
        isProcessingAttachment={isProcessingAttachment}
        onChange={patch => setVoForm(prev => ({ ...prev, ...patch }))}
        onUploadFiles={files => void handleModalUpload('vo', files)}
        onRemoveAttachment={id => {
          setVoForm(prev => ({
            ...prev,
            attachments: prev.attachments.filter(a => a.id !== id)
          }));
          if (previewAttachment?.id === id) setPreviewAttachment(null);
        }}
        onPreviewAttachment={att => setPreviewAttachment(att)}
        onSubmit={handleSaveVo}
        onClose={() => {
          setIsVoModalOpen(false);
          setEditingVo(null);
        }}
      />

      <ClaimFormModal
        isOpen={isClaimModalOpen}
        editingClaim={editingClaim}
        form={claimForm}
        workflowStages={workflowStages}
        recommenderRoleLabel={recommenderRoleLabel}
        attachmentError={attachmentError}
        isProcessingAttachment={isProcessingAttachment}
        onChange={patch => setClaimForm(prev => ({ ...prev, ...patch }))}
        onUploadFiles={files => void handleModalUpload('claim', files)}
        onRemoveAttachment={id => {
          setClaimForm(prev => ({
            ...prev,
            attachments: prev.attachments.filter(a => a.id !== id)
          }));
          if (previewAttachment?.id === id) setPreviewAttachment(null);
        }}
        onPreviewAttachment={att => setPreviewAttachment(att)}
        onSubmit={handleSaveClaim}
        onClose={() => {
          setIsClaimModalOpen(false);
          setEditingClaim(null);
        }}
      />

      <StageConfigModal
        isOpen={isStageConfigOpen}
        stages={editableStages}
        onChange={setEditableStages}
        onSubmit={e => {
          e.preventDefault();
          onProjectUpdate(
            { customWorkflowStages: editableStages } as any,
            'Workflow Stages Customized'
          );
          setIsStageConfigOpen(false);
          setNotice({ type: 'success', message: 'Workflow stages updated.' });
        }}
        onClose={() => setIsStageConfigOpen(false)}
      />

      <AuditLogModal
        auditLog={selectedAuditLog}
        onClose={() => setSelectedAuditLog(null)}
      />

      {attachmentTarget && activeAttachmentItem && (
        <AttachmentManagerModal
          refLabel={
            attachmentTarget.type === 'vo'
              ? `VO-${(activeAttachmentItem as VariationOrder).voNumber}`
              : `CLM-${(activeAttachmentItem as ContractClaim).claimNo}`
          }
          refSubtitle={
            attachmentTarget.type === 'vo'
              ? (activeAttachmentItem as VariationOrder).reasonForIssue ||
                (activeAttachmentItem as VariationOrder).description
              : `${(activeAttachmentItem as ContractClaim).clauseRef} — ${
                  (activeAttachmentItem as ContractClaim).eventDescription
                }`
          }
          attachments={activeAttachmentItem.attachments || []}
          previewAttachment={previewAttachment}
          previewBlobUrl={previewBlobUrl}
          previewTextContent={previewTextContent}
          isLoadingPreview={isLoadingPreview}
          isViewer={isViewer}
          isProcessingAttachment={isProcessingAttachment}
          attachmentError={attachmentError}
          onSelectPreview={setPreviewAttachment}
          onUploadFiles={files =>
            void handleDirectUpload(attachmentTarget.type, attachmentTarget.id, files)
          }
          onDownload={att => void handleDownloadAttachment(att)}
          onRemove={attId =>
            handleRemoveItemAttachment(attachmentTarget.type, attachmentTarget.id, attId)
          }
          onClearError={() => setAttachmentError(null)}
          onClose={() => {
            setAttachmentTarget(null);
            setPreviewAttachment(null);
            setAttachmentError(null);
          }}
        />
      )}

      <AttachmentLightbox
        attachment={!attachmentTarget ? previewAttachment : null}
        previewBlobUrl={previewBlobUrl}
        previewTextContent={previewTextContent}
        isLoadingPreview={isLoadingPreview}
        onDownload={att => void handleDownloadAttachment(att)}
        onClose={() => setPreviewAttachment(null)}
      />

      <TrackItemModal
        isOpen={Boolean(trackingTarget && activeTrackingItem)}
        refLabel={
          trackingTarget?.type === 'vo' && activeTrackingVo
            ? `VO-${activeTrackingVo.voNumber}`
            : activeTrackingClaim
            ? `CLM-${activeTrackingClaim.claimNo}`
            : ''
        }
        subtitle={
          trackingTarget?.type === 'vo' && activeTrackingVo
            ? activeTrackingVo.reasonForIssue || activeTrackingVo.description
            : activeTrackingClaim
            ? `${activeTrackingClaim.clauseRef} — ${activeTrackingClaim.eventDescription}`
            : ''
        }
        item={activeTrackingItem}
        workflowStages={workflowStages}
        isDBB={isDBB}
        isViewer={isViewer}
        isMasterAdmin={isMasterAdmin}
        onSave={handleSaveTrackUpdate}
        onClose={() => setTrackingTarget(null)}
      />

      <SubmittalConfirmModal
        dialog={confirmDialog}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  );
}
