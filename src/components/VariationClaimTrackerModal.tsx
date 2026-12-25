import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Clock,
  MapPin,
  PauseCircle,
  UserCheck,
  X,
  XCircle
} from 'lucide-react';
import type { AuditLogEntry, WorkflowStage } from './VariationClaimModals';

export interface TrackingFields {
  currentLocation?: string;
  currentlyWith?: string;
  locationNote?: string;
  submittedBy?: string;
  certifiedBy?: string;
  recommendedBy?: string;
  approvedBy?: string;
  dateCertified?: string;
}

export interface TrackableItem extends TrackingFields {
  id: string;
  status: string;
  dateContractorRequested?: string;
  dateRecommended?: string;
  dateApproved?: string;
  noticeDate?: string;
  historyLog?: AuditLogEntry[];
}

export interface TrackingMilestone {
  key: 'draft' | 'submitted' | 'certified' | 'recommended' | 'approved';
  label: string;
  roleHint: string;
  actor: string;
  date: string;
  comment: string;
  state: 'done' | 'current' | 'upcoming' | 'skipped';
}

export interface ResolvedTrackingSummary {
  currentLocation: string;
  currentlyWith: string;
  locationNote: string;
  submittedBy: string;
  certifiedBy: string;
  recommendedBy: string;
  approvedBy: string;
  dateSubmitted: string;
  dateCertified: string;
  dateRecommended: string;
  dateApproved: string;
  lastUpdated: string;
  daysAtStage: number | null;
  milestones: TrackingMilestone[];
}

export const LOCATION_PRESETS = [
  'Contractor Site Office',
  'Contractor Head Office',
  'Resident Engineer (Site)',
  'Supervision Consultant Head Office',
  'ERA Regional Office',
  'ERA Contract Administration',
  'ERA Head Office / Board',
  'Employer Approved & Archived'
];

const INPUT_CLASS =
  'w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl py-2 px-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:border-slate-400 dark:focus:border-slate-600 focus:outline-none transition';

const LABEL_CLASS = 'block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1';

function toShortDate(iso?: string): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
}

function findLatestLog(logs: AuditLogEntry[], matcher: (s: string) => boolean): AuditLogEntry | undefined {
  for (let i = logs.length - 1; i >= 0; i--) {
    const statusLower = (logs[i].newStatus || '').toLowerCase();
    if (matcher(statusLower)) return logs[i];
  }
  return undefined;
}

export function getDefaultLocationForStatus(status: string, isDBB: boolean): string {
  const s = (status || '').toLowerCase();
  const consultantLabel = isDBB ? 'Resident Engineer (Site)' : 'Supervision Consultant Head Office';
  if (s === 'draft') return 'Contractor Site Office';
  if (s === 'submitted') return consultantLabel;
  if (s === 'under review') return consultantLabel;
  if (s === 'certified') return isDBB ? 'Supervision Consultant Head Office' : 'ERA Contract Administration';
  if (s === 'recommended') return 'ERA Head Office / Board';
  if (s === 'pending') return 'ERA Contract Administration';
  if (s === 'approved') return 'Employer Approved & Archived';
  if (s === 'rejected') return 'Returned to Contractor';
  return consultantLabel;
}

export function resolveTrackingSummary(
  item: TrackableItem,
  isDBB: boolean
): ResolvedTrackingSummary {
  const logs = item.historyLog || [];
  const recommenderLabel = isDBB ? 'Engineer' : "Employer's Rep.";
  const statusLower = (item.status || 'draft').toLowerCase();

  const draftLog = findLatestLog(logs, s => s === 'draft');
  const submittedLog = findLatestLog(logs, s => s.includes('submit'));
  const certifiedLog = findLatestLog(logs, s => s.includes('certif'));
  const recommendedLog = findLatestLog(logs, s => s.includes('recommend'));
  const approvedLog = findLatestLog(logs, s => s === 'approved');
  const latestLog = logs.length > 0 ? logs[logs.length - 1] : undefined;

  const submittedBy = item.submittedBy?.trim() || submittedLog?.actor || '';
  const certifiedBy = item.certifiedBy?.trim() || certifiedLog?.actor || '';
  const recommendedBy = item.recommendedBy?.trim() || recommendedLog?.actor || '';
  const approvedBy = item.approvedBy?.trim() || approvedLog?.actor || '';

  const dateSubmitted =
    item.dateContractorRequested || item.noticeDate || toShortDate(submittedLog?.timestamp) || '';
  const dateCertified = item.dateCertified || toShortDate(certifiedLog?.timestamp) || '';
  const dateRecommended = item.dateRecommended || toShortDate(recommendedLog?.timestamp) || '';
  const dateApproved = item.dateApproved || toShortDate(approvedLog?.timestamp) || '';

  const currentLocation =
    item.currentLocation?.trim() || getDefaultLocationForStatus(item.status, isDBB);

  const currentlyWith =
    item.currentlyWith?.trim() ||
    latestLog?.actor ||
    (statusLower === 'approved'
      ? approvedBy
      : statusLower === 'recommended'
      ? 'Employer / ERA Board'
      : statusLower === 'certified'
      ? recommenderLabel
      : statusLower === 'submitted' || statusLower === 'under review'
      ? recommenderLabel
      : statusLower === 'draft'
      ? 'Contractor'
      : '');

  const locationNote = item.locationNote?.trim() || latestLog?.comment || '';

  const lastUpdated =
    latestLog?.timestamp ||
    dateApproved ||
    dateRecommended ||
    dateCertified ||
    dateSubmitted ||
    '';

  let daysAtStage: number | null = null;
  if (lastUpdated && statusLower !== 'approved' && statusLower !== 'rejected') {
    const dt = new Date(lastUpdated);
    if (!Number.isNaN(dt.getTime())) {
      const diffMs = Date.now() - dt.getTime();
      daysAtStage = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    }
  }

  // Determine milestone progression
  const isApproved = statusLower === 'approved';
  const isRecommended = statusLower === 'recommended';
  const isCertified = statusLower === 'certified';
  const isSubmitted = statusLower === 'submitted';
  const isDraft = statusLower === 'draft';
  const isHoldOrReject = statusLower === 'pending' || statusLower === 'under review' || statusLower === 'rejected';

  const hasDraft = Boolean(draftLog || dateSubmitted || logs.length > 0);
  const hasSubmitted = Boolean(submittedBy || submittedLog || isSubmitted || isCertified || isRecommended || isApproved);
  const hasCertified = Boolean(certifiedBy || certifiedLog || isCertified);
  const hasRecommended = Boolean(recommendedBy || recommendedLog || dateRecommended || isRecommended || isApproved);
  const hasApproved = Boolean(approvedBy || approvedLog || dateApproved || isApproved);

  let highestRank = 0;
  if (isDraft) highestRank = 0;
  else if (isSubmitted) highestRank = 1;
  else if (isCertified) highestRank = 2;
  else if (isRecommended) highestRank = 3;
  else if (isApproved) highestRank = 4;
  else if (hasRecommended) highestRank = 3;
  else if (hasCertified) highestRank = 2;
  else if (hasSubmitted) highestRank = 1;

  const getState = (rank: number, explicitlyDone: boolean): TrackingMilestone['state'] => {
    if (isApproved) {
      if (rank === 2 && !explicitlyDone) return 'skipped';
      return 'done';
    }
    if (rank === highestRank && !isHoldOrReject) return 'current';
    if (rank < highestRank) {
      if (rank === 2 && !explicitlyDone) return 'skipped';
      return 'done';
    }
    if (explicitlyDone) return 'done';
    return 'upcoming';
  };

  const milestones: TrackingMilestone[] = [
    {
      key: 'draft',
      label: 'Prepared',
      roleHint: 'Contractor',
      actor: draftLog?.actor || (hasDraft ? 'Contractor' : ''),
      date: toShortDate(draftLog?.timestamp) || item.noticeDate || '',
      comment: draftLog?.comment || '',
      state: getState(0, hasDraft)
    },
    {
      key: 'submitted',
      label: 'Submitted',
      roleHint: 'Contractor',
      actor: submittedBy,
      date: dateSubmitted,
      comment: submittedLog?.comment || '',
      state: getState(1, hasSubmitted)
    },
    {
      key: 'certified',
      label: 'Certified',
      roleHint: 'Resident Engineer',
      actor: certifiedBy,
      date: dateCertified,
      comment: certifiedLog?.comment || '',
      state: getState(2, hasCertified)
    },
    {
      key: 'recommended',
      label: 'Recommended',
      roleHint: recommenderLabel,
      actor: recommendedBy,
      date: dateRecommended,
      comment: recommendedLog?.comment || '',
      state: getState(3, hasRecommended)
    },
    {
      key: 'approved',
      label: 'Approved',
      roleHint: 'Employer / ERA',
      actor: approvedBy,
      date: dateApproved,
      comment: approvedLog?.comment || '',
      state: isApproved ? 'done' : hasApproved ? 'done' : 'upcoming'
    }
  ];

  return {
    currentLocation,
    currentlyWith,
    locationNote,
    submittedBy,
    certifiedBy,
    recommendedBy,
    approvedBy,
    dateSubmitted,
    dateCertified,
    dateRecommended,
    dateApproved,
    lastUpdated,
    daysAtStage,
    milestones
  };
}

export interface TrackUpdatePayload {
  status: string;
  currentLocation: string;
  currentlyWith: string;
  locationNote: string;
  submittedBy: string;
  certifiedBy: string;
  recommendedBy: string;
  approvedBy: string;
  dateContractorRequested: string;
  dateCertified: string;
  dateRecommended: string;
  dateApproved: string;
  remark: string;
}

interface TrackItemModalProps {
  isOpen: boolean;
  refLabel: string;
  subtitle: string;
  item: TrackableItem | null;
  workflowStages: WorkflowStage[];
  isDBB: boolean;
  isViewer: boolean;
  isMasterAdmin: boolean;
  onSave: (payload: TrackUpdatePayload) => void;
  onClose: () => void;
}

export function TrackItemModal({
  isOpen,
  refLabel,
  subtitle,
  item,
  workflowStages,
  isDBB,
  isViewer,
  isMasterAdmin,
  onSave,
  onClose
}: TrackItemModalProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState<TrackUpdatePayload>({
    status: 'Draft',
    currentLocation: '',
    currentlyWith: '',
    locationNote: '',
    submittedBy: '',
    certifiedBy: '',
    recommendedBy: '',
    approvedBy: '',
    dateContractorRequested: '',
    dateCertified: '',
    dateRecommended: '',
    dateApproved: '',
    remark: ''
  });

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !item) return;
    const summary = resolveTrackingSummary(item, isDBB);
    setForm({
      status: item.status || 'Draft',
      currentLocation: item.currentLocation || summary.currentLocation,
      currentlyWith: item.currentlyWith || summary.currentlyWith,
      locationNote: item.locationNote || '',
      submittedBy: summary.submittedBy,
      certifiedBy: summary.certifiedBy,
      recommendedBy: summary.recommendedBy,
      approvedBy: summary.approvedBy,
      dateContractorRequested: summary.dateSubmitted,
      dateCertified: summary.dateCertified,
      dateRecommended: summary.dateRecommended,
      dateApproved: summary.dateApproved,
      remark: ''
    });
    setIsEditing(false);
  }, [isOpen, item, isDBB]);

  if (!isOpen || !item) return null;

  const summary = resolveTrackingSummary(item, isDBB);
  const statusLower = (item.status || '').toLowerCase();
  const isApproved = statusLower === 'approved';
  const isRejected = statusLower === 'rejected';
  const isPendingOrReview = statusLower === 'pending' || statusLower === 'under review';
  const canEdit = !isViewer && (!isApproved || isMasterAdmin);

  const stageLabel =
    workflowStages.find(s => s.id === item.status)?.label || item.status || 'Draft';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(form);
    setIsEditing(false);
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto"
        onClick={e => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 6 }}
          transition={{ duration: 0.16 }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-6 max-h-[90vh] flex flex-col"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate">Track {refLabel}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {subtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-y-auto p-6 space-y-5">
            {/* Current Situation / Location Summary */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Current Location / Situation
                  </p>
                  <p className="text-base font-semibold text-slate-900 dark:text-white">
                    {summary.currentLocation}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-medium">
                      Status:{' '}
                      <span
                        className={
                          isApproved
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isRejected
                            ? 'text-rose-700 dark:text-rose-400'
                            : isPendingOrReview
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-blue-700 dark:text-blue-400'
                        }
                      >
                        {stageLabel}
                      </span>
                    </span>
                    {summary.currentlyWith && (
                      <span>
                        · With: <strong className="font-medium">{summary.currentlyWith}</strong>
                      </span>
                    )}
                    {summary.daysAtStage !== null && (
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        · {summary.daysAtStage}d at current stage
                      </span>
                    )}
                  </div>
                  {summary.locationNote && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 pt-1 leading-relaxed">
                      {summary.locationNote}
                    </p>
                  )}
                </div>

                {canEdit && !isEditing && (
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer transition whitespace-nowrap shrink-0"
                  >
                    Update Location
                  </button>
                )}
              </div>
            </div>

            {isEditing ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Current Status</label>
                    <select
                      value={form.status}
                      onChange={e => {
                        const nextStatus = e.target.value;
                        setForm(prev => ({
                          ...prev,
                          status: nextStatus,
                          currentLocation:
                            prev.currentLocation === getDefaultLocationForStatus(item.status, isDBB)
                              ? getDefaultLocationForStatus(nextStatus, isDBB)
                              : prev.currentLocation
                        }));
                      }}
                      className={`${INPUT_CLASS} font-medium`}
                    >
                      {workflowStages.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Current Office / Location *</label>
                    <input
                      type="text"
                      required
                      list="vo-claim-location-presets"
                      value={form.currentLocation}
                      onChange={e => setForm(prev => ({ ...prev, currentLocation: e.target.value }))}
                      placeholder="e.g. Resident Engineer (Site)"
                      className={INPUT_CLASS}
                    />
                    <datalist id="vo-claim-location-presets">
                      {LOCATION_PRESETS.map(loc => (
                        <option key={loc} value={loc} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Currently With (Person / Team)</label>
                    <input
                      type="text"
                      value={form.currentlyWith}
                      onChange={e => setForm(prev => ({ ...prev, currentlyWith: e.target.value }))}
                      placeholder="e.g. Lead Consultant / Contract Engineer"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Current Note / Next Action</label>
                    <input
                      type="text"
                      value={form.locationNote}
                      onChange={e => setForm(prev => ({ ...prev, locationNote: e.target.value }))}
                      placeholder="e.g. Awaiting quantity check & ERA sign-off"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                    <span>Chain of Custody (Who &amp; When)</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLASS}>Submitted By</label>
                      <input
                        type="text"
                        value={form.submittedBy}
                        onChange={e => setForm(prev => ({ ...prev, submittedBy: e.target.value }))}
                        placeholder="Name or office"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Submitted Date</label>
                      <input
                        type="date"
                        value={form.dateContractorRequested}
                        onChange={e =>
                          setForm(prev => ({ ...prev, dateContractorRequested: e.target.value }))
                        }
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </div>

                    <div>
                      <label className={LABEL_CLASS}>Certified By</label>
                      <input
                        type="text"
                        value={form.certifiedBy}
                        onChange={e => setForm(prev => ({ ...prev, certifiedBy: e.target.value }))}
                        placeholder="e.g. Resident Engineer"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Certified Date</label>
                      <input
                        type="date"
                        value={form.dateCertified}
                        onChange={e => setForm(prev => ({ ...prev, dateCertified: e.target.value }))}
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </div>

                    <div>
                      <label className={LABEL_CLASS}>Recommended By</label>
                      <input
                        type="text"
                        value={form.recommendedBy}
                        onChange={e => setForm(prev => ({ ...prev, recommendedBy: e.target.value }))}
                        placeholder={isDBB ? 'e.g. Engineer / Consultant' : "e.g. Employer's Rep."}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Recommended Date</label>
                      <input
                        type="date"
                        value={form.dateRecommended}
                        onChange={e => setForm(prev => ({ ...prev, dateRecommended: e.target.value }))}
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </div>

                    <div>
                      <label className={LABEL_CLASS}>Approved By</label>
                      <input
                        type="text"
                        value={form.approvedBy}
                        onChange={e => setForm(prev => ({ ...prev, approvedBy: e.target.value }))}
                        placeholder="e.g. ERA Regional Director / Board"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Approved Date</label>
                      <input
                        type="date"
                        value={form.dateApproved}
                        onChange={e => setForm(prev => ({ ...prev, dateApproved: e.target.value }))}
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className={LABEL_CLASS}>Log Remark (Optional)</label>
                  <input
                    type="text"
                    value={form.remark}
                    onChange={e => setForm(prev => ({ ...prev, remark: e.target.value }))}
                    placeholder="Briefly note why location or status changed..."
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl cursor-pointer transition"
                  >
                    Save Location &amp; Track
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* Special hold / reject notice */}
                {(isPendingOrReview || isRejected) && (
                  <div
                    className={`px-4 py-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                      isRejected
                        ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300'
                        : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {isRejected ? (
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <PauseCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="font-semibold">
                        {isRejected
                          ? 'Returned / Rejected'
                          : statusLower === 'under review'
                          ? 'Currently Under Review'
                          : 'Currently Pending Action'}
                      </p>
                      <p className="mt-0.5 opacity-90">
                        {summary.locationNote ||
                          `Currently held at ${summary.currentLocation}${
                            summary.currentlyWith ? ` by ${summary.currentlyWith}` : ''
                          }.`}
                      </p>
                    </div>
                  </div>
                )}

                {/* Vertical Milestone Track */}
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-3">
                    Approval &amp; Custody Track
                  </p>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-100 dark:border-slate-800">
                    {summary.milestones.map(step => {
                      const isDone = step.state === 'done';
                      const isCurrent = step.state === 'current';
                      const isSkipped = step.state === 'skipped';
                      return (
                        <div
                          key={step.key}
                          className={`py-3 flex items-start justify-between gap-4 ${
                            step.state === 'upcoming' || isSkipped ? 'opacity-55' : ''
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 border text-[11px] font-semibold ${
                                isDone
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : isCurrent
                                  ? 'bg-blue-600 border-blue-600 text-white'
                                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-400'
                              }`}
                            >
                              {isDone ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : isCurrent ? (
                                <Clock className="w-3.5 h-3.5" />
                              ) : (
                                <span>·</span>
                              )}
                            </div>

                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                  {step.label}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {isCurrent
                                    ? 'Current step'
                                    : isSkipped
                                    ? 'Skipped'
                                    : step.roleHint}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-300">
                                {step.actor ? (
                                  <>
                                    By <span className="font-medium">{step.actor}</span>
                                  </>
                                ) : isDone ? (
                                  'Completed (person not recorded)'
                                ) : isSkipped ? (
                                  'Not recorded for this workflow'
                                ) : (
                                  'Not yet recorded'
                                )}
                              </p>
                              {step.comment && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                                  {step.comment}
                                </p>
                              )}
                            </div>
                          </div>

                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 mt-0.5">
                            {step.date || '—'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Recent Movement Log */}
                {item.historyLog && item.historyLog.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Recent Movement History
                    </p>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {[...item.historyLog].reverse().map((log, i) => (
                        <div
                          key={i}
                          className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-baseline justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800/70 last:border-b-0"
                        >
                          <span className="min-w-0">
                            <span className="font-semibold text-slate-800 dark:text-slate-100">
                              {log.newStatus}
                            </span>
                            {' · '}
                            <span>{log.actor}</span>
                            {log.comment ? ` — ${log.comment}` : ''}
                          </span>
                          <span className="font-mono tabular-nums text-slate-400 shrink-0">
                            {toShortDate(log.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-[11px] text-slate-400">
                    {isApproved && !isMasterAdmin
                      ? 'Approved records can only be updated by Master Admin.'
                      : 'Click Update Location to record who currently holds this item.'}
                  </span>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl cursor-pointer transition shrink-0"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
