import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Paperclip,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { ConsultantSubmittalKpi } from '../types';
import { getSafeAttachmentUrl } from '../lib/submittalHelpers';

interface SubmittalEditModalProps {
  mode: 'add' | 'edit' | null;
  draft: Partial<ConsultantSubmittalKpi> | null;
  error: string | null;
  categories: string[];
  statuses: string[];
  targetOverrides: Record<string, number>;
  onChangeDraft: (next: Partial<ConsultantSubmittalKpi>) => void;
  onClearError: () => void;
  onSave: () => void;
  onClose: () => void;
  onUploadPdf: (
    e: React.ChangeEvent<HTMLInputElement>,
    target: Partial<ConsultantSubmittalKpi>
  ) => void;
  onRemoveAttachment: (
    target: Partial<ConsultantSubmittalKpi>,
    attachmentId: string
  ) => void;
  onAddCategory: (name: string) => string | null;
  onRemoveCategory: (name: string) => string | null;
  onAddStatus: (name: string) => string | null;
  onRemoveStatus: (name: string) => string | null;
}

export function SubmittalEditModal({
  mode,
  draft,
  error,
  categories,
  statuses,
  targetOverrides,
  onChangeDraft,
  onClearError,
  onSave,
  onClose,
  onUploadPdf,
  onRemoveAttachment,
  onAddCategory,
  onRemoveCategory,
  onAddStatus,
  onRemoveStatus
}: SubmittalEditModalProps) {
  const [showCustomize, setShowCustomize] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newStatusName, setNewStatusName] = useState('');
  const [customizeError, setCustomizeError] = useState<string | null>(null);

  useEffect(() => {
    if (!mode) {
      setShowCustomize(false);
      setNewCategoryName('');
      setNewStatusName('');
      setCustomizeError(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onClose]);

  const attachments = draft?.attachments || [];
  const legacyCount =
    draft && attachments.length === 0 && (draft.attachmentsCount || 0) > 0
      ? draft.attachmentsCount || 0
      : 0;

  return (
    <AnimatePresence>
      {mode && draft && (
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
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl shadow-2xl my-8 max-h-[90vh] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                {mode === 'add' ? (
                  <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                ) : (
                  <Edit3 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                )}
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {mode === 'add' ? 'New Technical Submittal' : `Edit ${draft.submittalNo || 'Submittal'}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-4 text-xs overflow-y-auto flex-1">
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Row 1: Reference # + Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Reference #
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.submittalNo || ''}
                    onChange={e => {
                      onClearError();
                      onChangeDraft({ ...draft, submittalNo: e.target.value });
                    }}
                    placeholder="e.g., SUB-012"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono tabular-nums font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={draft.type || categories[0] || 'Material Approval'}
                    onChange={e => {
                      const cat = e.target.value;
                      onChangeDraft({
                        ...draft,
                        type: cat as ConsultantSubmittalKpi['type'],
                        targetDays:
                          mode === 'add'
                            ? targetOverrides[cat] || draft.targetDays || 7
                            : draft.targetDays
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    {categories.map(cat => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 2: Subject */}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Subject / Description
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Asphalt Concrete Wearing Course Marshall Mix Design"
                  value={draft.title || ''}
                  onChange={e => {
                    onClearError();
                    onChangeDraft({ ...draft, title: e.target.value });
                  }}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Row 3: Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Submitted Date
                    {draft.type === 'IPC Review' && (
                      <span className="ml-1.5 text-[10px] font-normal text-indigo-600 dark:text-indigo-400">
                        · Synced with IPC
                      </span>
                    )}
                  </label>
                  <input
                    type="date"
                    value={draft.submittedDate || ''}
                    onChange={e => onChangeDraft({ ...draft, submittedDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Responded Date
                    {draft.type === 'IPC Review' && (
                      <span className="ml-1.5 text-[10px] font-normal text-emerald-600 dark:text-emerald-400">
                        · IPC certification
                      </span>
                    )}
                  </label>
                  <input
                    type="date"
                    value={draft.respondedDate || ''}
                    onChange={e => onChangeDraft({ ...draft, respondedDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Row 4: Status + Priority */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={draft.status || 'Under Review'}
                    onChange={e =>
                      onChangeDraft({
                        ...draft,
                        status: e.target.value as ConsultantSubmittalKpi['status']
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    {!statuses.includes(draft.status || '') && draft.status && (
                      <option value={draft.status}>{draft.status}</option>
                    )}
                    {statuses.map(st => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    value={draft.priority || 'Medium'}
                    onChange={e =>
                      onChangeDraft({
                        ...draft,
                        priority: e.target.value as ConsultantSubmittalKpi['priority']
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              {/* Row 5: Reviewing Engineer + Target SLA */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Reviewing Engineer
                  </label>
                  <input
                    type="text"
                    value={draft.assignedEngineer || ''}
                    onChange={e => onChangeDraft({ ...draft, assignedEngineer: e.target.value })}
                    placeholder="e.g., Resident Engineer"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target SLA (Days)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={draft.targetDays || 7}
                    onChange={e =>
                      onChangeDraft({
                        ...draft,
                        targetDays: Math.max(1, parseInt(e.target.value, 10) || 7)
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono tabular-nums text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Reviewer Comments / Notes
                </label>
                <textarea
                  rows={3}
                  value={draft.notes || ''}
                  onChange={e => onChangeDraft({ ...draft, notes: e.target.value })}
                  placeholder="Optional technical verdict, conditions, or follow-up instructions..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* PDF Documents (auto-derived count, no confusing duplicate number input) */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <Paperclip className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      PDF Documents{' '}
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        ({attachments.length})
                      </span>
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold text-xs cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Attach PDF</span>
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      multiple
                      className="hidden"
                      onChange={e => onUploadPdf(e, draft)}
                    />
                  </label>
                </div>

                {legacyCount > 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Previously recorded count: <span className="font-mono tabular-nums">{legacyCount}</span> file(s). Uploading a PDF updates the count automatically.
                  </p>
                )}

                {attachments.length > 0 && (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                    {attachments.map(att => (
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
                          {getSafeAttachmentUrl(att.url) && (
                            <a
                              href={getSafeAttachmentUrl(att.url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-500 hover:text-indigo-600"
                              title="Preview PDF"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemoveAttachment(draft, att.id)}
                            className="p-1 hover:bg-rose-50 dark:hover:bg-rose-950 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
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

              {/* Single collapsible customize list toggle */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setCustomizeError(null);
                    setShowCustomize(prev => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 cursor-pointer transition"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{showCustomize ? 'Hide list customization' : 'Customize categories & statuses'}</span>
                </button>

                {showCustomize && (
                  <div className="mt-2.5 p-3.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl space-y-3.5">
                    {customizeError && (
                      <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {customizeError}
                      </p>
                    )}

                    {/* Categories */}
                    <div className="space-y-2">
                      <div className="font-semibold text-slate-700 dark:text-slate-300">
                        Categories
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="Add category..."
                          value={newCategoryName}
                          onChange={e => {
                            setCustomizeError(null);
                            setNewCategoryName(e.target.value);
                          }}
                          className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const err = onAddCategory(newCategoryName);
                            if (err) {
                              setCustomizeError(err);
                            } else {
                              setNewCategoryName('');
                              setCustomizeError(null);
                            }
                          }}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                        {categories.map(cat => (
                          <span
                            key={cat}
                            className="inline-flex items-center gap-1 text-[11px] text-slate-700 dark:text-slate-300"
                          >
                            <span>{cat}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const err = onRemoveCategory(cat);
                                setCustomizeError(err);
                              }}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              title={`Remove ${cat}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Statuses */}
                    <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-700">
                      <div className="font-semibold text-slate-700 dark:text-slate-300">
                        Statuses
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="Add status..."
                          value={newStatusName}
                          onChange={e => {
                            setCustomizeError(null);
                            setNewStatusName(e.target.value);
                          }}
                          className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const err = onAddStatus(newStatusName);
                            if (err) {
                              setCustomizeError(err);
                            } else {
                              setNewStatusName('');
                              setCustomizeError(null);
                            }
                          }}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                        {statuses.map(st => (
                          <span
                            key={st}
                            className="inline-flex items-center gap-1 text-[11px] text-slate-700 dark:text-slate-300"
                          >
                            <span>{st}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const err = onRemoveStatus(st);
                                setCustomizeError(err);
                              }}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              title={`Remove ${st}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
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
                <Save className="w-3.5 h-3.5" />
                <span>{mode === 'add' ? 'Create Submittal' : 'Save Changes'}</span>
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}

interface SubmittalAttachmentsModalProps {
  submittal: ConsultantSubmittalKpi | null;
  uploadError: string | null;
  canEdit: boolean;
  onClose: () => void;
  onUploadPdf: (
    e: React.ChangeEvent<HTMLInputElement>,
    target: Partial<ConsultantSubmittalKpi>
  ) => void;
  onRemoveAttachment: (
    target: Partial<ConsultantSubmittalKpi>,
    attachmentId: string
  ) => void;
}

export function SubmittalAttachmentsModal({
  submittal,
  uploadError,
  canEdit,
  onClose,
  onUploadPdf,
  onRemoveAttachment
}: SubmittalAttachmentsModalProps) {
  useEffect(() => {
    if (!submittal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [submittal, onClose]);

  return (
    <AnimatePresence>
      {submittal && (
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
                  PDF Attachments
                </h3>
                <p className="text-xs font-mono tabular-nums text-indigo-600 dark:text-indigo-400 font-semibold mt-0.5 truncate">
                  {submittal.submittalNo} · {submittal.type}
                </p>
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

            <div className="p-6 space-y-4">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300 line-clamp-2">
                {submittal.title}
              </p>

              {uploadError && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs rounded-xl flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              {canEdit && (
                <label className="flex flex-col items-center justify-center gap-2 p-4 border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-xl bg-slate-50/60 dark:bg-slate-800/40 cursor-pointer transition text-center">
                  <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Click to attach PDF documents
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Multiple .pdf files supported
                  </span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    multiple
                    className="hidden"
                    onChange={e => onUploadPdf(e, submittal)}
                  />
                </label>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Attached Files ({submittal.attachments?.length || 0})
                </h4>

                {submittal.attachments && submittal.attachments.length > 0 ? (
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {submittal.attachments.map(att => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                          <div className="min-w-0">
                            <p
                              className="font-semibold text-slate-800 dark:text-slate-200 truncate"
                              title={att.name}
                            >
                              {att.name}
                            </p>
                            {att.size && (
                              <p className="text-[11px] font-mono text-slate-400">
                                {att.size}
                                {att.uploadedAt ? ` · ${att.uploadedAt}` : ''}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-2">
                          {getSafeAttachmentUrl(att.url) ? (
                            <a
                              href={getSafeAttachmentUrl(att.url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-950 rounded-lg text-indigo-600 dark:text-indigo-400 font-semibold text-xs flex items-center gap-1"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Open</span>
                            </a>
                          ) : (
                            <span className="text-[11px] text-slate-400 px-2">Logged</span>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => onRemoveAttachment(submittal, att.id)}
                              className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Remove PDF"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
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

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

interface SubmittalConfirmModalProps {
  dialog: ConfirmDialogState | null;
  onCancel: () => void;
}

export function SubmittalConfirmModal({ dialog, onCancel }: SubmittalConfirmModalProps) {
  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, onCancel]);

  return (
    <AnimatePresence>
      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget) onCancel();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {dialog.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {dialog.message}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={dialog.onConfirm}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-xl cursor-pointer transition"
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
