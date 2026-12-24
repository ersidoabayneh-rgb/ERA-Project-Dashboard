import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  Building2,
  Check,
  Edit2,
  ExternalLink,
  Eye,
  FileCode,
  FileText,
  ListChecks,
  MapPin,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { ConsultantSubmittalKpi, Project, SupervisionConsultantInfo, User } from '../types';
import { getSafeAttachmentUrl } from '../lib/submittalHelpers';

export const RFI_INSPECTION_CATEGORY_OPTIONS = [
  '1.1) Horizontal and Vertical Alignment Check',
  '1.2) Subgrade Preparation',
  '1.3) Compaction and Moisture Content Verification',
  '1.4) Structural Formwork and Reinforcement Fixing',
  '1.5) Concrete / Asphalt Material Temperature and Workability',
  '1.6) Drainage and Structural Invert Level Compliance',
  '1.7) Surface Protection',
  '1.8) Traffic Management Integrity'
] as const;

export const RFI_INFORMATION_CATEGORY_OPTIONS = [
  '2.1) Original Ground Line (OGL) Cross-Section & Topographical',
  '2.2) Right-of-Way (ROW) Obstruction & Public Utility interferences',
  '2.3) Material Suitability & Alternative Quarry/Borrow Pit approval',
  '2.4) Variation Order (VO) Scope & Bill of Quantities (BOQ) Discrepancies'
] as const;

export const RFI_DISCIPLINE_OPTIONS = [
  'Structures & Bridges',
  'Highway Alignment & Geometry',
  'Drainage & Culverts',
  'Geotechnical & Earthworks',
  'Pavement & Materials',
  'Traffic & Road Safety',
  'Right-of-Way & Utilities',
  'General & Specifications'
] as const;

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

function CategoryOptGroups() {
  return (
    <>
      <optgroup label="Request for Inspection (RFI / IRB)">
        {RFI_INSPECTION_CATEGORY_OPTIONS.map(cat => (
          <option key={cat} value={cat}>
            {cat}
          </option>
        ))}
      </optgroup>
      <optgroup label="Request for Information (Material / Design)">
        {RFI_INFORMATION_CATEGORY_OPTIONS.map(cat => (
          <option key={cat} value={cat}>
            {cat}
          </option>
        ))}
      </optgroup>
      <optgroup label="Standard Engineering Disciplines">
        {RFI_DISCIPLINE_OPTIONS.map(d => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </optgroup>
    </>
  );
}

/* ---------- 1. Thread & Detail Modal ---------- */

interface RfiThreadModalProps {
  rfi: ConsultantSubmittalKpi | null;
  project: Project;
  consultant: SupervisionConsultantInfo;
  isReadonly: boolean;
  canApprove: boolean;
  replySender: 'Contractor' | 'Consultant' | 'Employer / ERA';
  replyAuthor: string;
  replyMessage: string;
  replyStatusUpdate: string;
  onReplySenderChange: (s: 'Contractor' | 'Consultant' | 'Employer / ERA') => void;
  onReplyAuthorChange: (val: string) => void;
  onReplyMessageChange: (val: string) => void;
  onReplyStatusUpdateChange: (val: string) => void;
  onSubmitReply: () => void;
  onOpenRespond: (rfi: ConsultantSubmittalKpi) => void;
  onOpenEdit: (rfi: ConsultantSubmittalKpi) => void;
  onPreviewPdf: (url: string, name: string) => void;
  onClose: () => void;
}

export function RfiThreadModal({
  rfi,
  project,
  consultant,
  isReadonly,
  canApprove,
  replySender,
  replyAuthor,
  replyMessage,
  replyStatusUpdate,
  onReplySenderChange,
  onReplyAuthorChange,
  onReplyMessageChange,
  onReplyStatusUpdateChange,
  onSubmitReply,
  onOpenRespond,
  onOpenEdit,
  onPreviewPdf,
  onClose
}: RfiThreadModalProps) {
  useEscapeClose(Boolean(rfi), onClose);

  return (
    <AnimatePresence>
      {rfi && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.16 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                    {rfi.submittalNo}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-600 dark:text-slate-300 font-medium truncate">
                    {rfi.discipline || 'General'}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {rfi.rfiStatus || rfi.status}
                  </span>
                  {rfi.priority && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {rfi.priority} priority
                      </span>
                    </>
                  )}
                </div>

                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                  {rfi.title}
                </h3>

                {(rfi.stationKm || rfi.drawingRef || rfi.specificationRef) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {rfi.stationKm && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {rfi.stationKm}
                      </span>
                    )}
                    {rfi.drawingRef && (
                      <span className="inline-flex items-center gap-1">
                        <FileCode className="w-3 h-3" /> {rfi.drawingRef}
                      </span>
                    )}
                    {rfi.specificationRef && <span>Spec: {rfi.specificationRef}</span>}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {!isReadonly && canApprove && (
                  <button
                    type="button"
                    onClick={() => onOpenEdit(rfi)}
                    title="Edit RFI"
                    className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-lg cursor-pointer"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Two-column inquiry & directive summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 border border-slate-200 dark:border-slate-800 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
                <div className="p-4 space-y-2 bg-slate-50/50 dark:bg-slate-800/30">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                      Contractor inquiry
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">
                      {rfi.submittedDate || '—'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {rfi.contractorInquiry || 'No formal question text recorded.'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    By {rfi.contractorContact || project.contractor || 'Contractor'}
                  </p>
                </div>

                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      Consultant directive
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">
                      {rfi.respondedDate || 'Pending'}
                    </span>
                  </div>

                  {rfi.consultantResponse ? (
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                      {rfi.consultantResponse}
                    </p>
                  ) : (
                    <div className="py-2 space-y-2">
                      <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                        Awaiting clarification directive from the Resident Engineer.
                      </p>
                      {!isReadonly && canApprove && (
                        <button
                          type="button"
                          onClick={() => onOpenRespond(rfi)}
                          className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer transition"
                        >
                          Issue directive
                        </button>
                      )}
                    </div>
                  )}

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    {rfi.consultantResponder ||
                      rfi.assignedEngineer ||
                      consultant.residentEngineerName ||
                      'Resident Engineer'}
                    {rfi.actualDays !== undefined ? ` · ${rfi.actualDays}d turnaround` : ''}
                  </p>
                </div>
              </div>

              {/* Quiet impact summary line */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs py-2.5 border-y border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                  <span>
                    Cost impact:{' '}
                    <strong
                      className={
                        rfi.costImpact && rfi.costImpact !== 'None'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }
                    >
                      {rfi.costImpact || 'None'}
                    </strong>
                  </span>
                  <span>
                    Schedule impact:{' '}
                    <strong
                      className={
                        rfi.scheduleImpact && rfi.scheduleImpact !== 'None'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }
                    >
                      {rfi.scheduleImpact || 'None'}
                    </strong>
                  </span>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-slate-500">
                  Target SLA: {rfi.targetDays || 7}d
                </span>
              </div>

              {/* Attachments */}
              {rfi.attachments && rfi.attachments.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Attachments ({rfi.attachments.length})
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {rfi.attachments.map(att => (
                      <div
                        key={att.id}
                        className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                      >
                        <Paperclip className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[200px]">
                          {att.name}
                        </span>
                        {att.size && (
                          <span className="text-[10px] font-mono text-slate-400">{att.size}</span>
                        )}
                        {att.url && (
                          <button
                            type="button"
                            onClick={() => onPreviewPdf(att.url || '', att.name)}
                            className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                          >
                            View
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Correspondence thread */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Correspondence history</span>
                  </h4>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {rfi.correspondenceThread?.length || 0} entries
                  </span>
                </div>

                {rfi.correspondenceThread && rfi.correspondenceThread.length > 0 ? (
                  <div className="space-y-2.5">
                    {rfi.correspondenceThread.map((msg, mIdx) => {
                      const isContractor = msg.sender === 'Contractor';
                      const isConsultant = msg.sender === 'Consultant';
                      return (
                        <div
                          key={msg.id || `msg-${mIdx}`}
                          className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                            isContractor
                              ? 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-200/70 dark:border-blue-900/50 mr-0 sm:mr-8'
                              : isConsultant
                              ? 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 ml-0 sm:ml-8'
                              : 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200/70 dark:border-emerald-900/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-[10px] font-bold uppercase tracking-wide ${
                                  isContractor
                                    ? 'text-blue-700 dark:text-blue-300'
                                    : isConsultant
                                    ? 'text-indigo-700 dark:text-indigo-300'
                                    : 'text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {msg.sender}
                              </span>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {msg.authorName}
                              </span>
                              {msg.role && (
                                <span className="text-[11px] text-slate-400">({msg.role})</span>
                              )}
                            </div>
                            <span className="text-[10px] font-mono tabular-nums text-slate-400">
                              {msg.timestamp}
                            </span>
                          </div>
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                            {msg.message}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic py-3">
                    No correspondence entries yet. Add a reply below to start the thread.
                  </p>
                )}
              </div>

              {/* Add reply form */}
              {!isReadonly && (
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    onSubmitReply();
                  }}
                  className="p-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Party
                      </label>
                      <select
                        value={replySender}
                        onChange={e =>
                          onReplySenderChange(
                            e.target.value as 'Contractor' | 'Consultant' | 'Employer / ERA'
                          )
                        }
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      >
                        <option value="Consultant">Supervision Consultant</option>
                        <option value="Contractor">Works Contractor</option>
                        <option value="Employer / ERA">Employer / ERA</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Author
                      </label>
                      <input
                        type="text"
                        value={replyAuthor}
                        onChange={e => onReplyAuthorChange(e.target.value)}
                        placeholder="Resident Engineer"
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Update status (optional)
                      </label>
                      <select
                        value={replyStatusUpdate}
                        onChange={e => onReplyStatusUpdateChange(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                      >
                        <option value="no_change">Keep current status</option>
                        <optgroup label="Approvals">
                          <option value="Approved">Approved</option>
                          <option value="Approved with Comments">Approved with Comments</option>
                        </optgroup>
                        <optgroup label="Clarification & Workflow">
                          <option value="Clarification Issued">Clarification Issued</option>
                          <option value="Closed / Agreed">Closed / Agreed</option>
                          <option value="Under Technical Review">Under Technical Review</option>
                          <option value="Resubmit / Revision Required">Resubmit Required</option>
                        </optgroup>
                      </select>
                    </div>
                  </div>

                  <textarea
                    rows={3}
                    value={replyMessage}
                    onChange={e => onReplyMessageChange(e.target.value)}
                    placeholder="Write a clarification reply, engineering directive, or follow-up note..."
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!replyMessage.trim()}
                      className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Post reply</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex items-center justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl cursor-pointer transition"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ---------- 2. New RFI Modal ---------- */

interface RfiNewModalProps {
  isOpen: boolean;
  form: Partial<ConsultantSubmittalKpi>;
  error: string | null;
  onChange: (next: Partial<ConsultantSubmittalKpi>) => void;
  onClearError: () => void;
  onAttachFiles: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAttachment: (id: string) => void;
  onSave: () => void;
  onClose: () => void;
}

export function RfiNewModal({
  isOpen,
  form,
  error,
  onChange,
  onClearError,
  onAttachFiles,
  onRemoveAttachment,
  onSave,
  onClose
}: RfiNewModalProps) {
  useEscapeClose(isOpen, onClose);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto"
          onClick={e => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.form
            onSubmit={e => {
              e.preventDefault();
              onSave();
            }}
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.16 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl my-8 max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  New Request for Information (RFI)
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4 text-xs overflow-y-auto flex-1">
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    RFI Reference #
                  </label>
                  <input
                    type="text"
                    required
                    value={form.submittalNo || ''}
                    onChange={e => {
                      onClearError();
                      onChange({ ...form, submittalNo: e.target.value });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono tabular-nums font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={form.discipline || RFI_INSPECTION_CATEGORY_OPTIONS[0]}
                    onChange={e => onChange({ ...form, discipline: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <CategoryOptGroups />
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Subject / Title
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title || ''}
                    onChange={e => {
                      onClearError();
                      onChange({ ...form, title: e.target.value });
                    }}
                    placeholder="e.g., Box Culvert Invert Level Conflict at Km 32+180"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Technical Inquiry / Clarification Request
                  </label>
                  <textarea
                    rows={3}
                    value={form.contractorInquiry || ''}
                    onChange={e => onChange({ ...form, contractorInquiry: e.target.value })}
                    placeholder="Describe the discrepancy, site condition, or requested clarification..."
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Station / Chainage
                  </label>
                  <input
                    type="text"
                    value={form.stationKm || ''}
                    onChange={e => onChange({ ...form, stationKm: e.target.value })}
                    placeholder="e.g., Km 18+450"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Drawing Reference
                  </label>
                  <input
                    type="text"
                    value={form.drawingRef || ''}
                    onChange={e => onChange({ ...form, drawingRef: e.target.value })}
                    placeholder="e.g., DWG-STR-BC-08"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Specification Clause
                  </label>
                  <input
                    type="text"
                    value={form.specificationRef || ''}
                    onChange={e => onChange({ ...form, specificationRef: e.target.value })}
                    placeholder="e.g., ERA Specs Clause 3204"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Contractor Contact
                  </label>
                  <input
                    type="text"
                    value={form.contractorContact || ''}
                    onChange={e => onChange({ ...form, contractorContact: e.target.value })}
                    placeholder="Submitter name"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Submitted Date
                  </label>
                  <input
                    type="date"
                    value={form.submittedDate || ''}
                    onChange={e => onChange({ ...form, submittedDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Inspection Time
                  </label>
                  <input
                    type="time"
                    value={form.inspectionTime || '10:00'}
                    onChange={e => onChange({ ...form, inspectionTime: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    value={form.priority || 'High'}
                    onChange={e =>
                      onChange({
                        ...form,
                        priority: e.target.value as ConsultantSubmittalKpi['priority']
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="Critical">Critical (Work Stoppage Risk)</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target SLA (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.targetDays || 7}
                    onChange={e =>
                      onChange({ ...form, targetDays: Math.max(1, Number(e.target.value) || 7) })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Assigned Engineer
                  </label>
                  <input
                    type="text"
                    value={form.assignedEngineer || ''}
                    onChange={e => onChange({ ...form, assignedEngineer: e.target.value })}
                    placeholder="Resident Engineer"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Cost Impact
                  </label>
                  <select
                    value={form.costImpact || 'None'}
                    onChange={e => onChange({ ...form, costImpact: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="None">None</option>
                    <option value="Potential Additional Cost">Potential Additional Cost</option>
                    <option value="Cost Saving">Cost Saving</option>
                    <option value="Pending Assessment">Pending Assessment</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Schedule Impact
                  </label>
                  <select
                    value={form.scheduleImpact || 'None'}
                    onChange={e => onChange({ ...form, scheduleImpact: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="None">None (Float Available)</option>
                    <option value="Potential Delay (Critical Path)">
                      Potential Delay (Critical Path / EOT Risk)
                    </option>
                    <option value="Minor Float Used">Minor Float Used</option>
                    <option value="Pending Assessment">Pending Assessment</option>
                  </select>
                </div>
              </div>

              {/* Attachments */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-indigo-500" />
                    Attachments ({form.attachments?.length || 0})
                  </span>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer transition">
                    <Upload className="w-3 h-3" />
                    <span>Attach files</span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                      multiple
                      onChange={onAttachFiles}
                      className="hidden"
                    />
                  </label>
                </div>
                {form.attachments && form.attachments.length > 0 ? (
                  <div className="space-y-1.5">
                    {form.attachments.map(att => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Paperclip className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {att.name}
                          </span>
                          {att.size && (
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              {att.size}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveAttachment(att.id)}
                          className="p-1 hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    Optional: PDF drawings, site photos, or Office documents.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-6 py-3.5 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 rounded-xl cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl flex items-center gap-1.5 cursor-pointer transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Register RFI</span>
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ---------- 3. Issue Clarification Response Modal ---------- */

export interface RfiResponseFormState {
  responderName: string;
  respondedDate: string;
  consultantResponse: string;
  newStatus: string;
  newRfiStatus: string;
  costImpact: string;
  scheduleImpact: string;
}

interface RfiRespondModalProps {
  rfi: ConsultantSubmittalKpi | null;
  form: RfiResponseFormState;
  onChange: (next: RfiResponseFormState) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export function RfiRespondModal({ rfi, form, onChange, onSubmit, onClose }: RfiRespondModalProps) {
  useEscapeClose(Boolean(rfi), onClose);

  return (
    <AnimatePresence>
      {rfi && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.form
            onSubmit={e => {
              e.preventDefault();
              onSubmit();
            }}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Issue Clarification Directive
                </h3>
                <p className="text-xs font-mono text-indigo-600 dark:text-indigo-400 font-semibold truncate mt-0.5">
                  {rfi.submittalNo} · {rfi.title}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {rfi.contractorInquiry && (
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                    Contractor inquiry
                  </span>
                  <p className="text-slate-700 dark:text-slate-300 line-clamp-3">
                    {rfi.contractorInquiry}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Responder
                  </label>
                  <input
                    type="text"
                    value={form.responderName}
                    onChange={e => onChange({ ...form, responderName: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Response Date
                  </label>
                  <input
                    type="date"
                    value={form.respondedDate}
                    onChange={e => onChange({ ...form, respondedDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Clarification Directive
                </label>
                <textarea
                  rows={4}
                  required
                  value={form.consultantResponse}
                  onChange={e => onChange({ ...form, consultantResponse: e.target.value })}
                  placeholder="Enter official engineering instruction or drawing resolution..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Outcome
                  </label>
                  <select
                    value={form.newRfiStatus}
                    onChange={e => {
                      const val = e.target.value;
                      let finalStatus = 'Approved / Closed';
                      if (val === 'Approved') finalStatus = 'Approved';
                      else if (val === 'Approved with Comments') finalStatus = 'Approved with Comments';
                      else if (val.includes('Resubmit')) finalStatus = 'Rejected / Resubmit';
                      onChange({ ...form, newRfiStatus: val, newStatus: finalStatus });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <optgroup label="Approvals">
                      <option value="Approved">Approved</option>
                      <option value="Approved with Comments">Approved with Comments</option>
                    </optgroup>
                    <optgroup label="Clarification Outcomes">
                      <option value="Clarification Issued">Clarification Issued</option>
                      <option value="Closed / Agreed">Closed / Agreed</option>
                      <option value="Approved as Proposed">Approved as Proposed</option>
                      <option value="Resubmit / Revision Required">Resubmit Required</option>
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Confirmed Cost Impact
                  </label>
                  <select
                    value={form.costImpact}
                    onChange={e => onChange({ ...form, costImpact: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="None">None</option>
                    <option value="Potential Additional Cost">Potential Additional Cost</option>
                    <option value="Cost Saving">Cost Saving</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-6 py-3.5 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 rounded-xl cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!form.consultantResponse.trim()}
                className="px-5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl flex items-center gap-1.5 cursor-pointer transition"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Issue directive</span>
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ---------- 4. Edit RFI Modal ---------- */

interface RfiEditModalProps {
  draft: ConsultantSubmittalKpi | null;
  error: string | null;
  canApprove: boolean;
  currentUserObj?: User | null;
  consultant: SupervisionConsultantInfo;
  onChange: (next: ConsultantSubmittalKpi) => void;
  onClearError: () => void;
  onAddPdf: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemovePdf: (attId: string) => void;
  onPreviewPdf: (url: string, name: string) => void;
  onSave: () => void;
  onClose: () => void;
}

export function RfiEditModal({
  draft,
  error,
  canApprove,
  currentUserObj,
  consultant,
  onChange,
  onClearError,
  onAddPdf,
  onRemovePdf,
  onPreviewPdf,
  onSave,
  onClose
}: RfiEditModalProps) {
  useEscapeClose(Boolean(draft), onClose);

  const setQuickApproval = (status: 'Approved' | 'Approved with Comments') => {
    if (!draft) return;
    const today = new Date().toISOString().split('T')[0];
    onChange({
      ...draft,
      status,
      rfiStatus: status,
      respondedDate: draft.respondedDate || today,
      consultantResponder:
        draft.consultantResponder ||
        currentUserObj?.fullName ||
        currentUserObj?.username ||
        consultant.residentEngineerName ||
        'Resident Engineer'
    });
  };

  return (
    <AnimatePresence>
      {draft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto"
          onClick={e => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.form
            onSubmit={e => {
              e.preventDefault();
              onSave();
            }}
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.16 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-xl my-8 max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Edit {draft.submittalNo}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4 text-xs overflow-y-auto flex-1">
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {canApprove && (
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Quick certification
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setQuickApproval('Approved')}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition flex items-center gap-1 cursor-pointer ${
                        draft.rfiStatus === 'Approved' || draft.status === 'Approved'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickApproval('Approved with Comments')}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition flex items-center gap-1 cursor-pointer ${
                        draft.rfiStatus === 'Approved with Comments' ||
                        draft.status === 'Approved with Comments'
                          ? 'bg-blue-600 text-white'
                          : 'bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      With comments
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Subject / Title
                </label>
                <input
                  type="text"
                  required
                  value={draft.title}
                  onChange={e => {
                    onClearError();
                    onChange({ ...draft, title: e.target.value });
                  }}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={draft.discipline || RFI_INSPECTION_CATEGORY_OPTIONS[0]}
                    onChange={e => onChange({ ...draft, discipline: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <CategoryOptGroups />
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Station (Km)
                  </label>
                  <input
                    type="text"
                    value={draft.stationKm || ''}
                    onChange={e => onChange({ ...draft, stationKm: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Drawing Ref
                  </label>
                  <input
                    type="text"
                    value={draft.drawingRef || ''}
                    onChange={e => onChange({ ...draft, drawingRef: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Specification Ref
                  </label>
                  <input
                    type="text"
                    value={draft.specificationRef || ''}
                    onChange={e => onChange({ ...draft, specificationRef: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Contractor Inquiry
                </label>
                <textarea
                  rows={2}
                  value={draft.contractorInquiry || ''}
                  onChange={e => onChange({ ...draft, contractorInquiry: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Consultant Directive
                </label>
                <textarea
                  rows={2}
                  value={draft.consultantResponse || ''}
                  onChange={e => onChange({ ...draft, consultantResponse: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Submitted Date
                  </label>
                  <input
                    type="date"
                    value={draft.submittedDate}
                    onChange={e => onChange({ ...draft, submittedDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Responded Date
                  </label>
                  <input
                    type="date"
                    value={draft.respondedDate || ''}
                    onChange={e =>
                      onChange({ ...draft, respondedDate: e.target.value || undefined })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={draft.rfiStatus || draft.status}
                    onChange={e => {
                      const val = e.target.value;
                      let finalStatus = 'Under Review';
                      if (val === 'Approved') finalStatus = 'Approved';
                      else if (val === 'Approved with Comments' || val === 'Approved with Comment')
                        finalStatus = 'Approved with Comments';
                      else if (
                        val.includes('Closed') ||
                        val.includes('Issued') ||
                        val === 'Approved as Proposed'
                      )
                        finalStatus = 'Approved / Closed';
                      else if (val.includes('Resubmit') || val.includes('Revision'))
                        finalStatus = 'Rejected / Resubmit';

                      const today = new Date().toISOString().split('T')[0];
                      const nextResponded =
                        (val === 'Approved' ||
                          val === 'Approved with Comments' ||
                          val === 'Clarification Issued' ||
                          val === 'Closed / Agreed') &&
                        !draft.respondedDate
                          ? today
                          : draft.respondedDate;

                      onChange({
                        ...draft,
                        rfiStatus: val,
                        status: finalStatus,
                        respondedDate: nextResponded,
                        consultantResponder:
                          draft.consultantResponder ||
                          (canApprove
                            ? currentUserObj?.fullName ||
                              currentUserObj?.username ||
                              consultant.residentEngineerName
                            : draft.consultantResponder)
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <optgroup label="Approvals">
                      <option value="Approved">Approved</option>
                      <option value="Approved with Comments">Approved with Comments</option>
                    </optgroup>
                    <optgroup label="Directives">
                      <option value="Clarification Issued">Clarification Issued</option>
                      <option value="Closed / Agreed">Closed / Agreed</option>
                      <option value="Resubmit / Revision Required">Resubmit Required</option>
                    </optgroup>
                    <optgroup label="Workflow">
                      <option value="Awaiting Consultant Response">
                        Awaiting Consultant Response
                      </option>
                      <option value="Under Technical Review">Under Technical Review</option>
                      <option value="Void / Withdrawn">Void / Withdrawn</option>
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Cost Impact
                  </label>
                  <select
                    value={draft.costImpact || 'None'}
                    onChange={e => onChange({ ...draft, costImpact: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="None">None</option>
                    <option value="Potential Additional Cost">Potential Additional Cost</option>
                    <option value="Cost Saving">Cost Saving</option>
                    <option value="Pending Assessment">Pending Assessment</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Schedule Impact
                  </label>
                  <select
                    value={draft.scheduleImpact || 'None'}
                    onChange={e => onChange({ ...draft, scheduleImpact: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="None">None</option>
                    <option value="Potential Delay (Critical Path)">Critical Path Delay</option>
                    <option value="Minor Float Used">Minor Float Used</option>
                    <option value="Pending Assessment">Pending Assessment</option>
                  </select>
                </div>
              </div>

              {/* PDF Documents */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-indigo-500" />
                    PDF Documents ({draft.attachments?.length || 0})
                  </span>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer transition">
                    <Upload className="w-3 h-3" />
                    <span>Add PDF</span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      multiple
                      onChange={onAddPdf}
                      className="hidden"
                    />
                  </label>
                </div>
                {draft.attachments && draft.attachments.length > 0 && (
                  <div className="space-y-1.5">
                    {draft.attachments.map(att => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <FileText className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {att.name}
                          </span>
                          {att.size && (
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              {att.size}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {att.url && (
                            <button
                              type="button"
                              onClick={() => onPreviewPdf(att.url || '', att.name)}
                              className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 text-indigo-600 rounded cursor-pointer"
                              title="Preview PDF"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemovePdf(att.id)}
                            className="p-1 hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                            title="Remove PDF"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-6 py-3.5 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 rounded-xl cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl cursor-pointer transition"
              >
                Save changes
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ---------- 5. Bulk Status Update Modal ---------- */

interface RfiBulkStatusModalProps {
  isOpen: boolean;
  selectedRfis: ConsultantSubmittalKpi[];
  targetStatus: string;
  directiveNote: string;
  costImpact: string;
  scheduleImpact: string;
  onTargetStatusChange: (val: string) => void;
  onDirectiveNoteChange: (val: string) => void;
  onCostImpactChange: (val: string) => void;
  onScheduleImpactChange: (val: string) => void;
  onRemoveFromSelection: (id: string) => void;
  onApply: () => void;
  onClose: () => void;
}

export function RfiBulkStatusModal({
  isOpen,
  selectedRfis,
  targetStatus,
  directiveNote,
  costImpact,
  scheduleImpact,
  onTargetStatusChange,
  onDirectiveNoteChange,
  onCostImpactChange,
  onScheduleImpactChange,
  onRemoveFromSelection,
  onApply,
  onClose
}: RfiBulkStatusModalProps) {
  useEscapeClose(isOpen, onClose);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.form
            onSubmit={e => {
              e.preventDefault();
              onApply();
            }}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ListChecks className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Bulk update {selectedRfis.length} RFI{selectedRfis.length === 1 ? '' : 's'}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {selectedRfis.map(item => (
                  <span
                    key={item.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-md font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <span>{item.submittalNo}</span>
                    <button
                      type="button"
                      onClick={() => onRemoveFromSelection(item.id)}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  New Status
                </label>
                <select
                  value={targetStatus}
                  onChange={e => onTargetStatusChange(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  <optgroup label="Approvals">
                    <option value="Approved">Approved</option>
                    <option value="Approved with Comments">Approved with Comments</option>
                  </optgroup>
                  <optgroup label="Directives">
                    <option value="Clarification Issued">Clarification Issued</option>
                    <option value="Closed / Agreed">Closed / Agreed</option>
                    <option value="Resubmit / Revision Required">Resubmit Required</option>
                  </optgroup>
                  <optgroup label="Workflow">
                    <option value="Under Technical Review">Under Technical Review</option>
                    <option value="Awaiting Consultant Response">
                      Awaiting Consultant Response
                    </option>
                    <option value="Void / Withdrawn">Void / Withdrawn</option>
                  </optgroup>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Directive / Remarks (Optional)
                </label>
                <textarea
                  rows={3}
                  value={directiveNote}
                  onChange={e => onDirectiveNoteChange(e.target.value)}
                  placeholder="Common remark applied to all selected RFIs..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Cost Impact
                  </label>
                  <select
                    value={costImpact}
                    onChange={e => onCostImpactChange(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium cursor-pointer"
                  >
                    <option value="keep">Keep existing</option>
                    <option value="None">None</option>
                    <option value="Potential Additional Cost">Potential Additional Cost</option>
                    <option value="Cost Saving">Cost Saving</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Schedule Impact
                  </label>
                  <select
                    value={scheduleImpact}
                    onChange={e => onScheduleImpactChange(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium cursor-pointer"
                  >
                    <option value="keep">Keep existing</option>
                    <option value="None">None</option>
                    <option value="Critical Path Delay Risk">Critical Path Delay Risk</option>
                    <option value="Minor Float Consumption">Minor Float Consumption</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-6 py-3.5 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 rounded-xl cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl flex items-center gap-1.5 cursor-pointer transition"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Apply update</span>
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ---------- 6. Attachments Modal & PDF Preview Modal ---------- */

interface RfiAttachmentsModalProps {
  rfi: ConsultantSubmittalKpi | null;
  canEdit: boolean;
  onUploadPdf: (rfi: ConsultantSubmittalKpi, e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAttachment: (rfi: ConsultantSubmittalKpi, attId: string) => void;
  onPreviewPdf: (url: string, name: string) => void;
  onClose: () => void;
}

export function RfiAttachmentsModal({
  rfi,
  canEdit,
  onUploadPdf,
  onRemoveAttachment,
  onPreviewPdf,
  onClose
}: RfiAttachmentsModalProps) {
  useEscapeClose(Boolean(rfi), onClose);

  return (
    <AnimatePresence>
      {rfi && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  RFI PDF Attachments
                </h3>
                <p className="text-xs font-mono text-indigo-600 dark:text-indigo-400 font-semibold truncate mt-0.5">
                  {rfi.submittalNo} · {rfi.title}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {canEdit && (
                <label className="flex flex-col items-center justify-center gap-1.5 p-4 border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 rounded-xl bg-slate-50/60 dark:bg-slate-800/40 cursor-pointer transition text-center">
                  <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Click to attach PDF documents
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    multiple
                    onChange={e => onUploadPdf(rfi, e)}
                    className="hidden"
                  />
                </label>
              )}

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {rfi.attachments && rfi.attachments.length > 0 ? (
                  rfi.attachments.map(att => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {att.name}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400">
                            {att.size || ''}
                            {att.uploadedAt ? ` · ${att.uploadedAt}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 ml-2">
                        {att.url && (
                          <button
                            type="button"
                            onClick={() => onPreviewPdf(att.url || '', att.name)}
                            className="px-2.5 py-1 hover:bg-indigo-50 dark:hover:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onRemoveAttachment(rfi, att.id)}
                            className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                            title="Remove PDF"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="p-4 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800">
                    No PDF documents attached yet.
                  </p>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 flex justify-end bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl cursor-pointer transition"
              >
                Done
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

interface RfiPdfPreviewModalProps {
  url: string | null;
  title: string;
  onClose: () => void;
}

export function RfiPdfPreviewModal({ url, title, onClose }: RfiPdfPreviewModalProps) {
  const safeUrl = getSafeAttachmentUrl(url);
  useEscapeClose(Boolean(safeUrl), onClose);

  return (
    <AnimatePresence>
      {safeUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-4 w-full max-w-4xl h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 shrink-0 gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {title || 'PDF Preview'}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open tab</span>
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close preview"
                  className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 mt-3 bg-slate-100 dark:bg-slate-950 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
              <iframe src={safeUrl} title={title || 'PDF Preview'} className="w-full h-full" />
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
