import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Download,
  Eye,
  FileCheck,
  FileText,
  History,
  Image as ImageIcon,
  MapPin,
  Paperclip,
  Settings2,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { VariationClaimAttachment } from '../types';
import { getSafeAttachmentUrl } from '../lib/submittalHelpers';
import { LOCATION_PRESETS, TrackingFields } from './VariationClaimTrackerModal';

export interface AuditLogEntry {
  timestamp: string;
  actor: string;
  oldStatus: string;
  newStatus: string;
  comment?: string;
}

export interface WorkflowStage {
  id: string;
  label: string;
  color:
    | 'slate'
    | 'blue'
    | 'teal'
    | 'emerald'
    | 'violet'
    | 'amber'
    | 'orange'
    | 'rose'
    | 'indigo'
    | 'cyan';
}

export interface VariationOrder extends TrackingFields {
  id: string;
  voNumber: number;
  reasonForIssue: string;
  furtherDetail: string;
  description: string;
  costRequested: number;
  costRecommended: number;
  costApproved: number;
  dateContractorRequested?: string;
  dateRecommended?: string;
  dateApproved: string;
  status: string;
  subcontractorActivity: string;
  historyLog?: AuditLogEntry[];
  attachments?: VariationClaimAttachment[];
}

export interface ContractClaim extends TrackingFields {
  id: string;
  claimNo: string | number;
  noticeDate: string;
  clauseRef: string;
  eventDescription: string;
  eotDaysRequested: number;
  eotRecommended: number;
  eotApproved: number;
  costClaimed: number;
  costRecommended: number;
  costApproved: number;
  dateContractorRequested?: string;
  dateRecommended?: string;
  dateApproved?: string;
  status: string;
  historyLog?: AuditLogEntry[];
  attachments?: VariationClaimAttachment[];
}

export function getAttachmentKind(att: VariationClaimAttachment) {
  const lowerName = (att.name || '').toLowerCase();
  const mime = (att.fileType || '').toLowerCase();
  const dataPrefix = (att.dataUrl || '').slice(0, 64).toLowerCase();
  const isImage =
    mime.startsWith('image/') ||
    dataPrefix.startsWith('data:image/') ||
    /\.(png|jpe?g|gif|webp|bmp)$/.test(lowerName);
  const isPdf =
    mime === 'application/pdf' ||
    dataPrefix.startsWith('data:application/pdf') ||
    lowerName.endsWith('.pdf');
  const isCsv = mime === 'text/csv' || lowerName.endsWith('.csv');
  const isText =
    isCsv ||
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    dataPrefix.startsWith('data:text/') ||
    /\.(txt|csv|json|log|md|xml)$/.test(lowerName);
  return { isImage, isPdf, isCsv, isText };
}

function useEscapeClose(isOpen: boolean, onClose: () => void) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);
}

const INPUT_CLASS =
  'w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl py-2 px-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:border-slate-400 dark:focus:border-slate-600 focus:outline-none transition';

const LABEL_CLASS = 'block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1';

/* ---------- 1. Variation Order Form Modal ---------- */

export interface VoFormState extends TrackingFields {
  voNumber: number;
  reasonForIssue: string;
  furtherDetail: string;
  description: string;
  costRequested: number;
  costRecommended: number;
  costApproved: number;
  dateContractorRequested: string;
  dateRecommended: string;
  dateApproved: string;
  status: string;
  subcontractorActivity: string;
  attachments: VariationClaimAttachment[];
}

interface VoFormModalProps {
  isOpen: boolean;
  editingVo: VariationOrder | null;
  form: VoFormState;
  workflowStages: WorkflowStage[];
  recommenderRoleLabel: string;
  attachmentError: string | null;
  isProcessingAttachment: boolean;
  onChange: (patch: Partial<VoFormState>) => void;
  onUploadFiles: (files: FileList) => void;
  onRemoveAttachment: (id: string) => void;
  onPreviewAttachment: (att: VariationClaimAttachment) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function VoFormModal({
  isOpen,
  editingVo,
  form,
  workflowStages,
  recommenderRoleLabel,
  attachmentError,
  isProcessingAttachment,
  onChange,
  onUploadFiles,
  onRemoveAttachment,
  onPreviewAttachment,
  onSubmit,
  onClose
}: VoFormModalProps) {
  useEscapeClose(isOpen, onClose);

  return (
    <AnimatePresence>
      {isOpen && (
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
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {editingVo ? `Edit Variation Order VO-${editingVo.voNumber}` : 'New Variation Order'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Scope change record under FIDIC Clause 13.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={onSubmit} className="overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={LABEL_CLASS}>VO Number *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.voNumber}
                    onChange={e => onChange({ voNumber: Number(e.target.value) })}
                    className={`${INPUT_CLASS} font-mono tabular-nums font-semibold`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Status</label>
                  <select
                    value={form.status}
                    onChange={e => onChange({ status: e.target.value })}
                    className={`${INPUT_CLASS} font-medium`}
                  >
                    {workflowStages.map(stage => (
                      <option key={stage.id} value={stage.id}>
                        {stage.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Work Category</label>
                  <input
                    type="text"
                    required
                    value={form.subcontractorActivity}
                    onChange={e => onChange({ subcontractorActivity: e.target.value })}
                    placeholder="e.g. Structure / Road"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Reason for Issue *</label>
                  <input
                    type="text"
                    required
                    value={form.reasonForIssue}
                    onChange={e => onChange({ reasonForIssue: e.target.value })}
                    placeholder="e.g. Local government request"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Further Detail</label>
                  <input
                    type="text"
                    value={form.furtherDetail}
                    onChange={e => onChange({ furtherDetail: e.target.value })}
                    placeholder="e.g. Additional access road"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label className={LABEL_CLASS}>Description</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={e => onChange({ description: e.target.value })}
                  placeholder="Describe scope changes, quantities, and justification..."
                  className={INPUT_CLASS}
                />
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2.5">
                  Cost Amounts (ETB)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Requested</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      required
                      value={form.costRequested}
                      onChange={e => onChange({ costRequested: Number(e.target.value) })}
                      className={`${INPUT_CLASS} font-mono tabular-nums text-right`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Recommended</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      required
                      value={form.costRecommended}
                      onChange={e => onChange({ costRecommended: Number(e.target.value) })}
                      className={`${INPUT_CLASS} font-mono tabular-nums text-right`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Approved</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      required
                      value={form.costApproved}
                      onChange={e => onChange({ costApproved: Number(e.target.value) })}
                      className={`${INPUT_CLASS} font-mono tabular-nums text-right`}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>Milestone Dates</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Requested</label>
                    <input
                      type="date"
                      value={form.dateContractorRequested}
                      onChange={e => onChange({ dateContractorRequested: e.target.value })}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Certified</label>
                    <input
                      type="date"
                      value={form.dateCertified || ''}
                      onChange={e => onChange({ dateCertified: e.target.value })}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>{recommenderRoleLabel} Rec.</label>
                    <input
                      type="date"
                      value={form.dateRecommended}
                      onChange={e => onChange({ dateRecommended: e.target.value })}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Approved</label>
                    <input
                      type="date"
                      value={form.dateApproved}
                      onChange={e => onChange({ dateApproved: e.target.value })}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>Current Location &amp; Sign-Off Track</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Current Office / Location</label>
                    <input
                      type="text"
                      list="vo-location-presets"
                      value={form.currentLocation || ''}
                      onChange={e => onChange({ currentLocation: e.target.value })}
                      placeholder="e.g. Resident Engineer (Site)"
                      className={INPUT_CLASS}
                    />
                    <datalist id="vo-location-presets">
                      {LOCATION_PRESETS.map(loc => (
                        <option key={loc} value={loc} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Currently With (Person / Team)</label>
                    <input
                      type="text"
                      value={form.currentlyWith || ''}
                      onChange={e => onChange({ currentlyWith: e.target.value })}
                      placeholder="e.g. Lead Consultant"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Submitted By</label>
                    <input
                      type="text"
                      value={form.submittedBy || ''}
                      onChange={e => onChange({ submittedBy: e.target.value })}
                      placeholder="Name / role"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Certified By</label>
                    <input
                      type="text"
                      value={form.certifiedBy || ''}
                      onChange={e => onChange({ certifiedBy: e.target.value })}
                      placeholder="Resident Eng."
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Recommended By</label>
                    <input
                      type="text"
                      value={form.recommendedBy || ''}
                      onChange={e => onChange({ recommendedBy: e.target.value })}
                      placeholder={recommenderRoleLabel}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Approved By</label>
                    <input
                      type="text"
                      value={form.approvedBy || ''}
                      onChange={e => onChange({ approvedBy: e.target.value })}
                      placeholder="ERA / Employer"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Location Note / Next Action</label>
                  <input
                    type="text"
                    value={form.locationNote || ''}
                    onChange={e => onChange({ locationNote: e.target.value })}
                    placeholder="e.g. Pending quantity verification at regional office"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                    <span>Attachments (under 10 MB each)</span>
                  </span>
                  <label className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isProcessingAttachment ? 'Uploading...' : 'Add File'}</span>
                    <input
                      type="file"
                      multiple
                      disabled={isProcessingAttachment}
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,image/*"
                      className="hidden"
                      onChange={e => {
                        if (e.target.files) onUploadFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {attachmentError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{attachmentError}</p>
                )}

                {form.attachments.length > 0 ? (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {form.attachments.map(att => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => onPreviewAttachment(att)}
                          className="flex items-center gap-2 min-w-0 text-left hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                        >
                          <FileCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate font-medium">{att.name}</span>
                          <span className="text-slate-400 shrink-0 tabular-nums">{att.size}</span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPreviewAttachment(att)}
                            className="p-1 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                            title="Preview file"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveAttachment(att.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Remove file"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    No files attached yet. Add signed approvals, letters, or BOQ schedules.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer transition whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl cursor-pointer transition whitespace-nowrap"
                >
                  Save Variation
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ---------- 2. Contract Claim Form Modal ---------- */

export interface ClaimFormState extends TrackingFields {
  claimNo: string | number;
  noticeDate: string;
  clauseRef: string;
  eventDescription: string;
  eotDaysRequested: number;
  eotRecommended: number;
  eotApproved: number;
  costClaimed: number;
  costRecommended: number;
  costApproved: number;
  dateContractorRequested: string;
  dateRecommended: string;
  dateApproved: string;
  status: string;
  attachments: VariationClaimAttachment[];
}

interface ClaimFormModalProps {
  isOpen: boolean;
  editingClaim: ContractClaim | null;
  form: ClaimFormState;
  workflowStages: WorkflowStage[];
  recommenderRoleLabel: string;
  attachmentError: string | null;
  isProcessingAttachment: boolean;
  onChange: (patch: Partial<ClaimFormState>) => void;
  onUploadFiles: (files: FileList) => void;
  onRemoveAttachment: (id: string) => void;
  onPreviewAttachment: (att: VariationClaimAttachment) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function ClaimFormModal({
  isOpen,
  editingClaim,
  form,
  workflowStages,
  recommenderRoleLabel,
  attachmentError,
  isProcessingAttachment,
  onChange,
  onUploadFiles,
  onRemoveAttachment,
  onPreviewAttachment,
  onSubmit,
  onClose
}: ClaimFormModalProps) {
  useEscapeClose(isOpen, onClose);

  return (
    <AnimatePresence>
      {isOpen && (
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
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {editingClaim ? `Edit Claim CLM-${editingClaim.claimNo}` : 'Log Claim Notice'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Extension of time or cost claim under FIDIC Clause 20.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={onSubmit} className="overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Claim Number *</label>
                  <input
                    type="text"
                    required
                    value={form.claimNo}
                    onChange={e => onChange({ claimNo: e.target.value })}
                    placeholder="e.g. 1, 2, or 20.1"
                    className={`${INPUT_CLASS} font-mono tabular-nums font-semibold`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Clause Reference *</label>
                  <input
                    type="text"
                    required
                    value={form.clauseRef}
                    onChange={e => onChange({ clauseRef: e.target.value })}
                    placeholder="e.g. Sub-Clause 20.1 / 8.4"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Notice Date *</label>
                  <input
                    type="date"
                    required
                    value={form.noticeDate}
                    onChange={e => onChange({ noticeDate: e.target.value })}
                    className={`${INPUT_CLASS} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Status</label>
                  <select
                    value={form.status}
                    onChange={e => onChange({ status: e.target.value })}
                    className={`${INPUT_CLASS} font-medium`}
                  >
                    {workflowStages.map(stage => (
                      <option key={stage.id} value={stage.id}>
                        {stage.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={LABEL_CLASS}>Event Description *</label>
                <textarea
                  rows={3}
                  required
                  value={form.eventDescription}
                  onChange={e => onChange({ eventDescription: e.target.value })}
                  placeholder="Describe the delay event, weather, geological condition, or design issue..."
                  className={INPUT_CLASS}
                />
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2.5">
                  Extension of Time (Days)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Requested</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={form.eotDaysRequested}
                      onChange={e => onChange({ eotDaysRequested: Number(e.target.value) })}
                      className={`${INPUT_CLASS} font-mono tabular-nums text-right`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Recommended</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={form.eotRecommended}
                      onChange={e => onChange({ eotRecommended: Number(e.target.value) })}
                      className={`${INPUT_CLASS} font-mono tabular-nums text-right`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Approved</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={form.eotApproved}
                      onChange={e => onChange({ eotApproved: Number(e.target.value) })}
                      className={`${INPUT_CLASS} font-mono tabular-nums text-right`}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2.5">
                  Cost Claim (ETB)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Claimed</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      required
                      value={form.costClaimed}
                      onChange={e => onChange({ costClaimed: Number(e.target.value) })}
                      className={`${INPUT_CLASS} font-mono tabular-nums text-right`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Recommended</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      required
                      value={form.costRecommended}
                      onChange={e => onChange({ costRecommended: Number(e.target.value) })}
                      className={`${INPUT_CLASS} font-mono tabular-nums text-right`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Approved</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      required
                      value={form.costApproved}
                      onChange={e => onChange({ costApproved: Number(e.target.value) })}
                      className={`${INPUT_CLASS} font-mono tabular-nums text-right`}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>Milestone Dates</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Requested</label>
                    <input
                      type="date"
                      value={form.dateContractorRequested}
                      onChange={e => onChange({ dateContractorRequested: e.target.value })}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Certified</label>
                    <input
                      type="date"
                      value={form.dateCertified || ''}
                      onChange={e => onChange({ dateCertified: e.target.value })}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>{recommenderRoleLabel} Rec.</label>
                    <input
                      type="date"
                      value={form.dateRecommended}
                      onChange={e => onChange({ dateRecommended: e.target.value })}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Approved</label>
                    <input
                      type="date"
                      value={form.dateApproved}
                      onChange={e => onChange({ dateApproved: e.target.value })}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>Current Location &amp; Sign-Off Track</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Current Office / Location</label>
                    <input
                      type="text"
                      list="claim-location-presets"
                      value={form.currentLocation || ''}
                      onChange={e => onChange({ currentLocation: e.target.value })}
                      placeholder="e.g. ERA Head Office / Board"
                      className={INPUT_CLASS}
                    />
                    <datalist id="claim-location-presets">
                      {LOCATION_PRESETS.map(loc => (
                        <option key={loc} value={loc} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Currently With (Person / Team)</label>
                    <input
                      type="text"
                      value={form.currentlyWith || ''}
                      onChange={e => onChange({ currentlyWith: e.target.value })}
                      placeholder="e.g. Resident Engineer"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Submitted By</label>
                    <input
                      type="text"
                      value={form.submittedBy || ''}
                      onChange={e => onChange({ submittedBy: e.target.value })}
                      placeholder="Name / role"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Certified By</label>
                    <input
                      type="text"
                      value={form.certifiedBy || ''}
                      onChange={e => onChange({ certifiedBy: e.target.value })}
                      placeholder="Resident Eng."
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Recommended By</label>
                    <input
                      type="text"
                      value={form.recommendedBy || ''}
                      onChange={e => onChange({ recommendedBy: e.target.value })}
                      placeholder={recommenderRoleLabel}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Approved By</label>
                    <input
                      type="text"
                      value={form.approvedBy || ''}
                      onChange={e => onChange({ approvedBy: e.target.value })}
                      placeholder="ERA / Employer"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Location Note / Next Action</label>
                  <input
                    type="text"
                    value={form.locationNote || ''}
                    onChange={e => onChange({ locationNote: e.target.value })}
                    placeholder="e.g. Awaiting ERA Board determination on EOT"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                    <span>Attachments (under 10 MB each)</span>
                  </span>
                  <label className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isProcessingAttachment ? 'Uploading...' : 'Add File'}</span>
                    <input
                      type="file"
                      multiple
                      disabled={isProcessingAttachment}
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,image/*"
                      className="hidden"
                      onChange={e => {
                        if (e.target.files) onUploadFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {attachmentError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{attachmentError}</p>
                )}

                {form.attachments.length > 0 ? (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {form.attachments.map(att => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => onPreviewAttachment(att)}
                          className="flex items-center gap-2 min-w-0 text-left hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                        >
                          <FileCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate font-medium">{att.name}</span>
                          <span className="text-slate-400 shrink-0 tabular-nums">{att.size}</span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPreviewAttachment(att)}
                            className="p-1 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                            title="Preview file"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveAttachment(att.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Remove file"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    No files attached yet. Add Clause 20.1 notices or supporting records.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer transition whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl cursor-pointer transition whitespace-nowrap"
                >
                  Save Claim
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ---------- 3. Workflow Stages Modal ---------- */

interface StageConfigModalProps {
  isOpen: boolean;
  stages: WorkflowStage[];
  onChange: (stages: WorkflowStage[]) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function StageConfigModal({
  isOpen,
  stages,
  onChange,
  onSubmit,
  onClose
}: StageConfigModalProps) {
  useEscapeClose(isOpen, onClose);

  return (
    <AnimatePresence>
      {isOpen && (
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
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden my-6"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-slate-500" />
                  <span>Workflow Stages</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Customize status labels and colors for this project.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={onSubmit} className="p-6 space-y-4">
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {stages.map((stage, idx) => (
                  <div
                    key={stage.id}
                    className="flex items-center gap-3 pb-2.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                  >
                    <span className="w-5 text-xs font-mono tabular-nums text-slate-400 shrink-0">
                      {idx + 1}.
                    </span>
                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        required
                        value={stage.label}
                        onChange={e => {
                          const next = [...stages];
                          next[idx] = { ...stage, label: e.target.value };
                          onChange(next);
                        }}
                        className={`${INPUT_CLASS} font-medium`}
                        aria-label={`Label for ${stage.id}`}
                      />
                    </div>
                    <select
                      value={stage.color}
                      onChange={e => {
                        const next = [...stages];
                        next[idx] = { ...stage, color: e.target.value as WorkflowStage['color'] };
                        onChange(next);
                      }}
                      className="w-28 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl py-2 px-2.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
                      aria-label={`Color for ${stage.id}`}
                    >
                      <option value="slate">Slate</option>
                      <option value="blue">Blue</option>
                      <option value="teal">Teal</option>
                      <option value="emerald">Emerald</option>
                      <option value="violet">Violet</option>
                      <option value="amber">Amber</option>
                      <option value="orange">Orange</option>
                      <option value="rose">Rose</option>
                      <option value="indigo">Indigo</option>
                      <option value="cyan">Cyan</option>
                    </select>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl cursor-pointer transition"
                >
                  Save Stages
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ---------- 4. Audit History Modal ---------- */

interface AuditLogModalProps {
  auditLog: { title: string; logs: AuditLogEntry[] } | null;
  onClose: () => void;
}

export function AuditLogModal({ auditLog, onClose }: AuditLogModalProps) {
  useEscapeClose(Boolean(auditLog), onClose);

  return (
    <AnimatePresence>
      {auditLog && (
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
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden my-6"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2 truncate">
                  <History className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="truncate">{auditLog.title}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Chronological status changes and remarks.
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

            <div className="p-6 space-y-4">
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto pr-1">
                {auditLog.logs.map((log, idx) => (
                  <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        {log.oldStatus === 'None' ? (
                          <span>Created as {log.newStatus}</span>
                        ) : (
                          <>
                            <span className="text-slate-500 dark:text-slate-400 font-normal">
                              {log.oldStatus}
                            </span>
                            <ArrowRight className="w-3 h-3 text-slate-400" />
                            <span>{log.newStatus}</span>
                          </>
                        )}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {log.comment || 'No comment recorded.'}
                    </p>
                    <p className="text-[11px] text-slate-400">By {log.actor}</p>
                  </div>
                ))}
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl cursor-pointer transition"
                >
                  Close
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ---------- 5. Attachment Manager & Preview Modals ---------- */

export function InlinePreviewBody({
  attachment,
  previewBlobUrl,
  previewTextContent,
  isLoadingPreview,
  onDownload,
  heightClass = 'h-[420px]'
}: {
  attachment: VariationClaimAttachment;
  previewBlobUrl: string | null;
  previewTextContent: string | null;
  isLoadingPreview: boolean;
  onDownload: (att: VariationClaimAttachment) => void;
  heightClass?: string;
}) {
  const { isImage, isPdf, isCsv, isText } = getAttachmentKind(attachment);

  if (isLoadingPreview) {
    return (
      <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
        Loading preview for {attachment.name}...
      </div>
    );
  }

  const safeMediaSrc = getSafeAttachmentUrl(previewBlobUrl || attachment.dataUrl || null);

  if (isImage && safeMediaSrc) {
    return (
      <div className="flex items-center justify-center p-2 bg-slate-100/70 dark:bg-slate-950 rounded-xl">
        <img
          src={safeMediaSrc}
          alt={attachment.name}
          referrerPolicy="no-referrer"
          className="max-w-full max-h-[420px] object-contain rounded-lg"
        />
      </div>
    );
  }

  if (isPdf && safeMediaSrc) {
    return (
      <iframe
        src={safeMediaSrc}
        title={attachment.name}
        className={`w-full ${heightClass} rounded-xl bg-white border border-slate-200 dark:border-slate-800`}
      />
    );
  }

  if (isText && previewTextContent !== null) {
    if (isCsv) {
      const rows = previewTextContent
        .split(/\r?\n/)
        .filter(line => line.trim().length > 0)
        .slice(0, 120)
        .map(line => line.split(',').map(cell => cell.replace(/^"|"$/g, '').trim()));
      return (
        <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-left border-collapse text-[11px]">
            <tbody>
              {rows.map((cells, rIdx) => (
                <tr
                  key={rIdx}
                  className={
                    rIdx === 0
                      ? 'bg-slate-100 dark:bg-slate-800 font-semibold text-slate-800 dark:text-slate-100 sticky top-0'
                      : 'border-t border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }
                >
                  {cells.map((cell, cIdx) => (
                    <td key={cIdx} className="px-2.5 py-1.5 whitespace-nowrap">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    return (
      <pre className="w-full max-h-[420px] overflow-auto p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
        {previewTextContent}
      </pre>
    );
  }

  const hasSource = Boolean(
    attachment.dataUrl || attachment.blobStoredInIdb || attachment.storageUrl
  );

  if (!hasSource) {
    return (
      <div className="p-8 text-center space-y-2">
        <FileText className="w-8 h-8 mx-auto text-slate-400" />
        <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
          Preview unavailable from local cache
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
          Re-attach this file to preview or download it from this device.
        </p>
      </div>
    );
  }

  return (
    <div className="p-8 text-center space-y-3">
      <FileText className="w-8 h-8 mx-auto text-slate-400" />
      <div className="space-y-1">
        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate max-w-md mx-auto">
          {attachment.name}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {attachment.size} · {attachment.fileType || 'Document'}
        </p>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
        Download this file to view Office documents on your device.
      </p>
      <button
        type="button"
        onClick={() => onDownload(attachment)}
        className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Download</span>
      </button>
    </div>
  );
}

interface AttachmentManagerModalProps {
  refLabel: string;
  refSubtitle: string;
  attachments: VariationClaimAttachment[];
  previewAttachment: VariationClaimAttachment | null;
  previewBlobUrl: string | null;
  previewTextContent: string | null;
  isLoadingPreview: boolean;
  isViewer: boolean;
  isProcessingAttachment: boolean;
  attachmentError: string | null;
  onSelectPreview: (att: VariationClaimAttachment | null) => void;
  onUploadFiles: (files: FileList) => void;
  onDownload: (att: VariationClaimAttachment) => void;
  onRemove: (attachmentId: string) => void;
  onClearError: () => void;
  onClose: () => void;
}

export function AttachmentManagerModal({
  refLabel,
  refSubtitle,
  attachments,
  previewAttachment,
  previewBlobUrl,
  previewTextContent,
  isLoadingPreview,
  isViewer,
  isProcessingAttachment,
  attachmentError,
  onSelectPreview,
  onUploadFiles,
  onDownload,
  onRemove,
  onClearError,
  onClose
}: AttachmentManagerModalProps) {
  useEscapeClose(true, onClose);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full shadow-2xl overflow-hidden my-6 max-h-[90vh] flex flex-col ${
          previewAttachment ? 'max-w-4xl' : 'max-w-2xl'
        }`}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
              {refLabel} · Attachments
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {refSubtitle}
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

        <div className="p-6 space-y-4 overflow-y-auto">
          {previewAttachment && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-950">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
                <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                  {previewAttachment.name}
                  <span className="text-slate-400 font-normal ml-2 tabular-nums">
                    {previewAttachment.size}
                  </span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onDownload(previewAttachment)}
                    className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectPreview(null)}
                    aria-label="Close preview"
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-3">
                <InlinePreviewBody
                  attachment={previewAttachment}
                  previewBlobUrl={previewBlobUrl}
                  previewTextContent={previewTextContent}
                  isLoadingPreview={isLoadingPreview}
                  onDownload={onDownload}
                />
              </div>
            </div>
          )}

          {!isViewer && (
            <label
              onDragOver={e => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={e => {
                e.preventDefault();
                e.stopPropagation();
                if (e.dataTransfer.files?.length) {
                  onUploadFiles(e.dataTransfer.files);
                }
              }}
              className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 bg-slate-50/70 dark:bg-slate-950/40 cursor-pointer transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {isProcessingAttachment ? 'Uploading attachment...' : 'Upload reference files'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    PDFs, images, letters, or spreadsheets (under 10 MB each).
                  </p>
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold shrink-0 whitespace-nowrap">
                Select Files
              </span>
              <input
                type="file"
                multiple
                disabled={isProcessingAttachment}
                accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,image/*"
                className="hidden"
                onChange={e => {
                  if (e.target.files) onUploadFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          )}

          {attachmentError && (
            <div className="px-3.5 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{attachmentError}</span>
              </span>
              <button type="button" onClick={onClearError} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
            {attachments.length > 0 ? (
              attachments.map(att => {
                const { isImage } = getAttachmentKind(att);
                const isSelected = previewAttachment?.id === att.id;
                return (
                  <div
                    key={att.id}
                    className={`py-3 flex flex-wrap items-center justify-between gap-3 ${
                      isSelected ? 'text-slate-900 dark:text-white' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPreview(isSelected ? null : att)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                    >
                      {isImage ? (
                        <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-100 group-hover:underline truncate">
                          {att.name}
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {att.size} · {new Date(att.uploadedAt).toLocaleDateString()}
                          {att.uploadedBy ? ` · ${att.uploadedBy}` : ''}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelectPreview(isSelected ? null : att)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer transition whitespace-nowrap"
                      >
                        {isSelected ? 'Hide' : 'Preview'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownload(att)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
                        title="Download"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {!isViewer && (
                        <button
                          type="button"
                          onClick={() => onRemove(att.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer transition"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="py-8 text-center text-xs text-slate-400">
                No files attached to {refLabel} yet.
              </p>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl cursor-pointer transition"
          >
            Done
          </button>
        </div>
      </motion.div>
    </div>
  );
}

interface AttachmentLightboxProps {
  attachment: VariationClaimAttachment | null;
  previewBlobUrl: string | null;
  previewTextContent: string | null;
  isLoadingPreview: boolean;
  onDownload: (att: VariationClaimAttachment) => void;
  onClose: () => void;
}

export function AttachmentLightbox({
  attachment,
  previewBlobUrl,
  previewTextContent,
  isLoadingPreview,
  onDownload,
  onClose
}: AttachmentLightboxProps) {
  useEscapeClose(Boolean(attachment), onClose);

  return (
    <AnimatePresence>
      {attachment && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
          onClick={e => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full shadow-2xl overflow-hidden my-6"
          >
            <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {attachment.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {attachment.size}
                  {attachment.uploadedBy ? ` · ${attachment.uploadedBy}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onDownload(attachment)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close preview"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 max-h-[78vh] overflow-y-auto bg-slate-50 dark:bg-slate-950">
              <InlinePreviewBody
                attachment={attachment}
                previewBlobUrl={previewBlobUrl}
                previewTextContent={previewTextContent}
                isLoadingPreview={isLoadingPreview}
                onDownload={onDownload}
                heightClass="h-[520px]"
              />
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
